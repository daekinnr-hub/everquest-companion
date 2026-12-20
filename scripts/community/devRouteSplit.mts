// devRouteSplit.mts — dev-route.mts's reading side: the logs streamed into pieces, each piece folded
// once and kept, and a cursor so that the next run reads only what is new (owner, 2026-12-15: "the
// ONLY time we need to recalculate is if we changed a core formula").
//
// THE PIECES. Lines are streamed, oldest file first, into pieces of about `pieceXp` experience
// lines. Once a piece holds them it ends at the first line of a new second after a login (a play
// session is never cut), and every piece ends at the end of its file (the app's own archive cuts).
// A later file's lines stamped before the last stamp already written are skipped (two archives can
// overlap). The engine folds each piece (`fold`, injected); devRouteLib.mts joins the folds and
// reads them once.
//
// THE CACHE (`cache`, kept between runs; dev-route.mts keeps it outside the repo):
//   * `pieces/<key>.json.gz`: one piece's folded states. The key is sha256(version, the piece's
//     index, its text), so a piece with the same text at the same place is never folded twice;
//   * `cursor.json`: the version, and per source file in order: its name, the bytes read and their
//     sha256, the last stamp written before and after it, its pieces' keys, and `resume`, where its
//     last piece that began mid-file starts (byte offset, the last stamp before it, and how many of
//     the file's first bytes must be unchanged for that start to stand);
//   * `probe.txt.gz`: the text of the piece before the last, the newest one a later run reuses.
// A run walks the files against the cursor in order. A file with the same name, size and sha256 is
// not read at all: its pieces and its last stamp come from the cursor. The first file that differs,
// and every file after it, is read again, except that a plain file that only grew (the live log)
// resumes at its `resume` point when its bytes up to there are unchanged. A rewritten, added or
// removed file earlier in the list reads from there on; another version, `full`, or a cursor that
// cannot be read reads everything. The writer's whole state at a file's end, or where a piece
// begins mid-file, is the number of pieces and the last stamp written, so the pieces of a run that
// reuses are the pieces of a full run, by construction (tests/devRouteSplit.test.mts).
//
// THE PROBE. The version names the formula (dev-route.mts: the engine's parser and the three
// modules read, not the wiki data it embeds, which changes with every delta). Before reusing
// anything, the probe piece is folded again and must equal its cached fold; if it does not, the
// run is a full one.

import { createHash } from 'node:crypto'
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createGunzip, gunzipSync, gzipSync } from 'node:zlib'
import type { FoldedPiece } from './devRouteLib.mjs'

/** Experience lines per piece before it ends at the next login: every progression column stays
 *  under its cap (15,000 left the witness column over its 20,000 on the owner's September group
 *  play; dev-route.mts warns if any piece drops). */
export const PIECE_XP = 6_000
const STAMP = /^\[\w{3} (\w{3} \d\d \d\d:\d\d:\d\d \d{4})\] (.*)$/
const LOGIN = 'Welcome to EverQuest'
const LF = 0x0a
const CR = 0x0d

export const stampOf = (line: string): number | null => {
  const m = STAMP.exec(line)
  return m ? Date.parse(m[1] ?? '') : null
}

export interface LineRecord {
  text: string
  /** the byte offset of its first byte (in the unzipped stream for a .gz) */
  start: number
  /** the byte offset just past its terminator's first byte (its end when it has none) */
  end: number
  terminated: boolean
}

/** Joins the pending bytes of a line that crossed a chunk with its rest, and decodes it. */
const decode = (pending: Buffer[], buf: Buffer, from: number, to: number): string =>
  pending.length === 0 ? buf.toString('utf8', from, to) : Buffer.concat([...pending, buf.subarray(from, to)]).toString('utf8')

/** The next line break at or after a position, the `\n` and `\r` searches kept between calls. */
class Breaks {
  private lf = -2
  private cr = -2
  constructor(private readonly buf: Buffer) {}

  from(i: number): number {
    if (this.lf !== -1 && this.lf < i) this.lf = this.buf.indexOf(LF, i)
    if (this.cr !== -1 && this.cr < i) this.cr = this.buf.indexOf(CR, i)
    if (this.cr === -1) return this.lf
    return this.lf === -1 ? this.cr : Math.min(this.lf, this.cr)
  }
}

/** Bytes into lines as node's readline splits them: at `\r\n`, `\n` or a lone `\r`, a `\r\n`
 *  across two chunks being one break, and a last line with no terminator still a line; each line
 *  with its byte offsets. */
export class LineSplitter {
  private pending: Buffer[] = []
  private lineStart: number
  private lfAfterCr = false
  constructor(private at: number) {
    this.lineStart = at
  }

  /** The lines a chunk ends. */
  push(buf: Buffer): LineRecord[] {
    const out: LineRecord[] = []
    let i = this.skipLf(buf)
    const breaks = new Breaks(buf)
    for (let e = breaks.from(i); e !== -1; e = breaks.from(i)) {
      out.push({ text: decode(this.pending, buf, i, e), start: this.lineStart, end: this.at + e + 1, terminated: true })
      this.pending = []
      i = this.after(buf, e)
      this.lineStart = this.at + i
    }
    if (i < buf.length) this.pending.push(buf.subarray(i))
    this.at += buf.length
    return out
  }

  /** The line no terminator ended, if any. */
  end(): LineRecord | null {
    if (this.pending.length === 0) return null
    return { text: Buffer.concat(this.pending).toString('utf8'), start: this.lineStart, end: this.at, terminated: false }
  }

  /** A `\n` opening this chunk ends the `\r` that closed the last one. */
  private skipLf(buf: Buffer): number {
    if (!this.lfAfterCr || buf.length === 0) return 0
    this.lfAfterCr = false
    if (buf[0] !== LF) return 0
    this.lineStart = this.at + 1
    return 1
  }

  /** Where the next line starts after the break at `e`. */
  private after(buf: Buffer, e: number): number {
    const i = e + 1
    if (buf[e] !== CR) return i
    if (i === buf.length) {
      this.lfAfterCr = true
      return i
    }
    return buf[i] === LF ? i + 1 : i
  }
}

/** The lines of `path` from byte `from` to byte `to` (a .gz whole), a batch per chunk (LineSplitter). */
export async function* lineBatches(path: string, from = 0, to = Infinity, chunk = 1 << 20): AsyncGenerator<LineRecord[]> {
  const raw = createReadStream(path, { start: from, end: Number.isFinite(to) ? to - 1 : undefined, highWaterMark: chunk })
  const input: AsyncIterable<Buffer> = path.endsWith('.gz') ? raw.pipe(createGunzip({ chunkSize: chunk })) : raw
  const lines = new LineSplitter(from)
  for await (const buf of input) {
    const out = lines.push(buf)
    if (out.length > 0) yield out
  }
  const last = lines.end()
  if (last !== null) yield [last]
}

/** sha256 of a file's first `upTo` bytes and of its first `size` bytes, in one read. */
async function fileHashes(path: string, size: number, upTo: number | null): Promise<{ whole: string; prefix: string | null }> {
  const h = createHash('sha256')
  let prefix: string | null = null
  let at = 0
  if (size > 0) {
    for await (const buf of createReadStream(path, { start: 0, end: size - 1, highWaterMark: 1 << 20 }) as AsyncIterable<Buffer>) {
      if (upTo !== null && prefix === null && at + buf.length >= upTo) {
        h.update(buf.subarray(0, upTo - at))
        prefix = h.copy().digest('hex')
        h.update(buf.subarray(upTo - at))
      } else h.update(buf)
      at += buf.length
    }
  }
  if (upTo === 0) prefix = createHash('sha256').digest('hex')
  return { whole: h.digest('hex'), prefix }
}

/** JSON has no -Infinity: the stamp before the first line is kept as null. */
type Stamp = number | null
const toStamp = (n: number): Stamp => (Number.isFinite(n) ? n : null)
const fromStamp = (s: Stamp): number => s ?? -Infinity

export interface ResumePoint {
  /** the byte offset of the piece's first line */
  at: number
  /** the first bytes that must be unchanged: through that line's terminator */
  hashedTo: number
  sha256: string
  /** the last stamp written before that line */
  last: Stamp
  /** the file's pieces before it */
  pieces: number
}

export interface FileCursor {
  name: string
  size: number
  sha256: string
  startLast: Stamp
  endLast: Stamp
  pieces: string[]
  resume: ResumePoint | null
}

export interface Cursor {
  v: 1
  version: string
  files: FileCursor[]
  /** the key of the piece `probe.txt.gz` holds */
  probe: string | null
}

export interface SplitOptions {
  logs: readonly string[]
  /** where the pieces are written while they wait to be folded */
  scratch: string
  /** the kept pieces and cursor; null keeps nothing */
  cache: string | null
  /** the formula: a change reads every file again */
  version: string
  /** `<Char>_<server>`, for the pieces' names (the engine reads the character from them) */
  who: string
  fold: (piecePath: string) => Promise<FoldedPiece>
  /** read everything, fold everything, reuse nothing */
  full?: boolean
  pieceXp?: number
  /** pieces folded at once */
  jobs?: number
}

export interface SplitStats {
  files: number
  /** files not read at all */
  reused: number
  /** a file that only grew, read from its last mid-file piece start: [name, byte offset] */
  resumed: [string, number] | null
  pieces: number
  folded: number
  /** 'ok', 'none' (nothing to check), or why the cache was dropped */
  probe: string
  /** bytes read and split */
  bytesRead: number
}

export interface SplitResult {
  pieces: FoldedPiece[]
  stats: SplitStats
}

/** A piece being written: its file, its text's hash, buffered text. */
interface OpenPiece {
  index: number
  path: string
  fd: number
  hash: ReturnType<typeof createHash>
  buf: string[]
  bufLen: number
}

export interface ClosedPiece {
  index: number
  path: string
  key: string
}

/** The pieces being written: once a piece holds `pieceXp` experience lines, the first line of a
 *  new second after a login starts the next one. */
class PieceWriter {
  readonly closed: ClosedPiece[] = []
  private open: OpenPiece | null = null
  private xp = 0
  private due = false
  last = -Infinity
  count = 0
  constructor(
    private readonly dir: string,
    private readonly who: string,
    private readonly version: string,
    private readonly pieceXp: number
  ) {}

  /** Writes a line; 'due' when it began a new piece mid-file, 'first' when it began one after a close. */
  write(line: string, ts: number): 'due' | 'first' | null {
    let began: 'due' | 'first' | null = null
    if (this.open === null) began = 'first'
    else if (this.due && ts > this.last) began = 'due'
    const o = began === null && this.open !== null ? this.open : this.next()
    const text = line + '\n'
    o.buf.push(text)
    o.bufLen += text.length
    if (o.bufLen > 1 << 22) this.flush(o)
    this.last = Math.max(this.last, ts)
    if (line.includes('] You gain ')) this.xp++
    if (this.xp >= this.pieceXp && line.includes(LOGIN)) this.due = true
    return began
  }

  private flush(o: OpenPiece): void {
    const text = o.buf.join('')
    o.hash.update(text)
    writeSync(o.fd, text)
    o.buf = []
    o.bufLen = 0
  }

  private next(): OpenPiece {
    this.close()
    const index = this.count++
    // the engine reads the character from `eqlog_<Char>_<server>.<x>.txt`
    const path = join(this.dir, `eqlog_${this.who}.p${String(index)}.txt`)
    const hash = createHash('sha256').update(`${this.version}\0${String(index)}\0`)
    this.open = { index, path, fd: openSync(path, 'w'), hash, buf: [], bufLen: 0 }
    this.xp = 0
    this.due = false
    return this.open
  }

  /** Ends the piece: the next line starts a new one. */
  close(): void {
    const o = this.open
    if (o === null) return
    this.flush(o)
    closeSync(o.fd)
    this.closed.push({ index: o.index, path: o.path, key: o.hash.digest('hex') })
    this.open = null
  }
}

const piecePath = (cache: string, key: string): string => join(cache, 'pieces', `${key}.json.gz`)
function readPiece(cache: string | null, key: string): FoldedPiece {
  if (cache === null) throw new Error(`piece ${key} was neither folded nor kept`)
  return JSON.parse(gunzipSync(readFileSync(piecePath(cache, key))).toString('utf8')) as FoldedPiece
}
const isStamp = (s: unknown): s is Stamp => s === null || typeof s === 'number'

function validFile(f: unknown): f is FileCursor {
  if (typeof f !== 'object' || f === null) return false
  const x = f as Partial<FileCursor>
  const files = typeof x.name === 'string' && typeof x.size === 'number' && typeof x.sha256 === 'string'
  return files && isStamp(x.startLast) && isStamp(x.endLast) && Array.isArray(x.pieces) && x.pieces.every((k) => typeof k === 'string') && (x.resume === null || validResume(x.resume))
}

function validResume(r: unknown): r is ResumePoint {
  if (typeof r !== 'object' || r === null) return false
  const x = r as Partial<ResumePoint>
  return typeof x.at === 'number' && typeof x.hashedTo === 'number' && typeof x.sha256 === 'string' && isStamp(x.last) && typeof x.pieces === 'number'
}

/** The kept cursor, or null when there is none, it is torn, or it is for another version. */
export function readCursor(cache: string, version: string): Cursor | null {
  try {
    const c = JSON.parse(readFileSync(join(cache, 'cursor.json'), 'utf8')) as Partial<Cursor>
    if (c.v !== 1 || c.version !== version || !Array.isArray(c.files) || !c.files.every(validFile)) return null
    return { v: 1, version, files: c.files, probe: typeof c.probe === 'string' ? c.probe : null }
  } catch {
    return null
  }
}

/** What one file's cursor still vouches for: the whole file ('keep'), the file up to its resume
 *  point (a plain file that only grew), or nothing. Reads only hashes. */
async function vouch(log: string, old: FileCursor, cache: string): Promise<'keep' | ResumePoint | null> {
  const have = (keys: string[]): boolean => keys.every((k) => existsSync(piecePath(cache, k)))
  const size = statSync(log).size
  const r = old.resume
  const canResume = r !== null && !log.endsWith('.gz') && size > old.size && r.hashedTo <= old.size
  const h = await fileHashes(log, size, canResume ? r.hashedTo : null)
  if (size === old.size && h.whole === old.sha256 && have(old.pieces)) return 'keep'
  return canResume && h.prefix === r.sha256 && have(old.pieces.slice(0, r.pieces)) ? r : null
}

/** Everything from the cursor that can stand without reading: the files kept whole, in order, and
 *  where the first changed one can resume. */
async function plan(logs: readonly string[], prior: Cursor, cache: string): Promise<{ keep: FileCursor[]; resume: Resume | null }> {
  const keep: FileCursor[] = []
  for (const [i, log] of logs.entries()) {
    const old = prior.files[i]
    if (old?.name !== basename(log)) break
    const v = await vouch(log, old, cache)
    if (v === null) break
    if (v !== 'keep') return { keep, resume: { file: old, at: v } }
    keep.push(old)
  }
  return { keep, resume: null }
}

/** Folds the pieces not in the cache, `jobs` at a time, keeping each fold; the rest are read back. */
async function foldPieces(closed: readonly ClosedPiece[], o: SplitOptions, reuse: boolean): Promise<{ pieces: Map<string, FoldedPiece>; folded: number }> {
  const pieces = new Map<string, FoldedPiece>()
  const todo = closed.filter((p) => !(reuse && o.cache !== null && existsSync(piecePath(o.cache, p.key))))
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < todo.length) {
      const p = todo[next++]
      const f = await o.fold(p.path)
      pieces.set(p.key, f)
      if (o.cache !== null) {
        const dst = piecePath(o.cache, p.key)
        writeFileSync(`${dst}.tmp`, gzipSync(JSON.stringify(f)))
        renameSync(`${dst}.tmp`, dst)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.jobs ?? 1, todo.length)) }, worker))
  return { pieces, folded: todo.length }
}

/** Fold the kept probe piece again: 'ok' when it equals its kept fold, 'none' when there is
 *  nothing to check, else why the cache cannot stand. */
async function checkProbe(o: SplitOptions, cache: string, prior: Cursor): Promise<string> {
  const key = prior.probe
  const text = join(cache, 'probe.txt.gz')
  if (key === null || !existsSync(text) || !existsSync(piecePath(cache, key))) return 'none'
  // under the same name the piece had, in a folder of its own beside the pieces being written
  const dir = join(o.scratch, 'probe')
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `eqlog_${o.who}.p${String(prior.files.flatMap((f) => f.pieces).indexOf(key))}.txt`)
  writeFileSync(path, gunzipSync(readFileSync(text)))
  try {
    const again = JSON.stringify(await o.fold(path))
    return again === JSON.stringify(readPiece(cache, key)) ? 'ok' : 'the probe piece folds differently now: the formula changed'
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}


/** Where a resumed file starts again: its kept cursor and the point. */
interface Resume {
  file: FileCursor
  at: ResumePoint
}

/** How one file is read: from byte `from`, `first` the global index of its first piece, `kept`
 *  the keys of its pieces before `from`, `startLast` the last stamp written before the file (lines
 *  stamped before it are skipped), `prev` the resume point that stands if no later one is found. */
interface FileRead {
  log: string
  from: number
  first: number
  kept: string[]
  startLast: number
  prev: ResumePoint | null
}

/** Reads one file into the writer and returns its cursor. */
async function readFile(w: PieceWriter, r: FileRead): Promise<FileCursor> {
  const size = statSync(r.log).size
  // an archive never grows, and its offsets are the unzipped stream's: only a plain file resumes
  const plain = !r.log.endsWith('.gz')
  let found: Omit<ResumePoint, 'sha256'> | null = r.prev
  for await (const batch of lineBatches(r.log, r.from, plain ? size : Infinity)) {
    for (const rec of batch) {
      const ts = stampOf(rec.text)
      if (ts === null || ts < r.startLast) continue
      const before = w.last
      // a mid-file start stands only when its whole line was read, terminator and all
      if (w.write(rec.text, ts) === 'due' && rec.terminated && plain) found = { at: rec.start, hashedTo: rec.end, last: toStamp(before), pieces: w.count - 1 - r.first }
    }
  }
  w.close()
  const h = await fileHashes(r.log, size, found?.hashedTo ?? null)
  const mine = w.closed.filter((p) => p.index >= r.first).map((p) => p.key)
  return {
    name: basename(r.log),
    size,
    sha256: h.whole,
    startLast: toStamp(r.startLast),
    endLast: toStamp(w.last),
    pieces: [...r.kept, ...mine],
    resume: found === null ? null : { ...found, sha256: h.prefix ?? '' }
  }
}

/** Streams every file not kept whole into the writer, the first one from its resume point. */
async function walk(o: SplitOptions, w: PieceWriter, keep: FileCursor[], resume: Resume | null): Promise<{ files: FileCursor[]; bytesRead: number }> {
  const files: FileCursor[] = [...keep]
  let bytesRead = 0
  for (const f of keep) w.last = fromStamp(f.endLast)
  w.count = keep.reduce((n, f) => n + f.pieces.length, 0)
  for (const [i, log] of o.logs.slice(keep.length).entries()) {
    const r = i === 0 ? resume : null
    const read: FileRead = { log, from: 0, first: w.count, kept: [], startLast: w.last, prev: null }
    if (r !== null) {
      // the writer as the kept run stood when it began the piece at the resume point
      Object.assign(read, { from: r.at.at, kept: r.file.pieces.slice(0, r.at.pieces), startLast: fromStamp(r.file.startLast), prev: r.at })
      w.last = fromStamp(r.at.last)
      w.count += read.kept.length
    }
    const file = await readFile(w, read)
    files.push(file)
    bytesRead += file.size - read.from
  }
  return { files, bytesRead }
}

/** After a run: the piece before the last (the newest one the next run is likely to reuse: the
 *  last is the live log's tail, read again once it grows) becomes the probe when this run wrote it;
 *  else the kept probe stays while the cursor still names it. */
function keepProbe(cache: string, closed: readonly ClosedPiece[], keys: readonly string[], prior: Cursor | null): string | null {
  const key = keys.at(-2) ?? keys.at(-1)
  const fresh = closed.find((p) => p.key === key)
  if (fresh !== undefined) {
    writeFileSync(join(cache, 'probe.txt.gz.tmp'), gzipSync(readFileSync(fresh.path)))
    renameSync(join(cache, 'probe.txt.gz.tmp'), join(cache, 'probe.txt.gz'))
    return fresh.key
  }
  return prior?.probe != null && keys.includes(prior.probe) ? prior.probe : null
}

/** Writes the cursor, then drops the kept pieces it no longer names. */
function saveCursor(cache: string, cursor: Cursor): void {
  writeFileSync(join(cache, 'cursor.json.tmp'), `${JSON.stringify(cursor, null, 1)}\n`)
  renameSync(join(cache, 'cursor.json.tmp'), join(cache, 'cursor.json'))
  const named = new Set(cursor.files.flatMap((f) => f.pieces))
  for (const f of readdirSync(join(cache, 'pieces'))) if (!named.has(f.replace(/\.json\.gz$/, ''))) rmSync(join(cache, 'pieces', f), { force: true })
}

/** The kept cursor this run may use, what it lets stand, and the probe started beside the reading. */
async function start(o: SplitOptions): Promise<{ prior: Cursor | null; keep: FileCursor[]; resume: Resume | null; probe: Promise<string> }> {
  const cache = o.cache
  const prior = cache === null || o.full === true ? null : readCursor(cache, o.version)
  if (cache === null || prior === null) return { prior, keep: [], resume: null, probe: Promise.resolve('none') }
  const { keep, resume } = await plan(o.logs, prior, cache)
  const reusing = keep.length > 0 || resume !== null
  return { prior, keep, resume, probe: reusing ? checkProbe(o, cache, prior) : Promise.resolve('none') }
}

/** One pass: what the cursor lets stand, the probe beside the reading, the folds, the new cursor.
 *  When the probe says the formula changed, why (the caller runs again with `full`). */
async function pass(o: SplitOptions): Promise<SplitResult | string> {
  const cache = o.cache
  const { prior, keep, resume, probe } = await start(o)
  mkdirSync(o.scratch, { recursive: true })
  const w = new PieceWriter(o.scratch, o.who, o.version, o.pieceXp ?? PIECE_XP)
  try {
    const { files, bytesRead } = await walk(o, w, keep, resume)
    const verdict = await probe
    if (verdict !== 'ok' && verdict !== 'none') return verdict
    const { pieces: fresh, folded } = await foldPieces(w.closed, o, o.full !== true)
    const keys = files.flatMap((f) => f.pieces)
    const pieces = keys.map((k) => fresh.get(k) ?? readPiece(cache, k))
    if (cache !== null) saveCursor(cache, { v: 1, version: o.version, files, probe: keepProbe(cache, w.closed, keys, prior) })
    const resumed: [string, number] | null = resume === null ? null : [resume.file.name, resume.at.at]
    return { pieces, stats: { files: o.logs.length, reused: keep.length, resumed, pieces: keys.length, folded, probe: verdict, bytesRead } }
  } finally {
    w.close()
    for (const p of w.closed) rmSync(p.path, { force: true })
  }
}

/** The logs' pieces, folded: only what the cache cannot vouch for is read and folded. */
export async function splitAndFold(o: SplitOptions): Promise<SplitResult> {
  if (o.cache !== null) mkdirSync(join(o.cache, 'pieces'), { recursive: true })
  const first = await pass(o)
  if (typeof first !== 'string') return first
  console.warn(`dev-route: the kept pieces are dropped and every log is read again: ${first}`)
  const again = (await pass({ ...o, full: true })) as SplitResult
  return { ...again, stats: { ...again.stats, probe: first } }
}
