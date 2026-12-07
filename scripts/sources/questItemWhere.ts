/**
 * Two things an item page states that items.json does not carry: who sells the item (`|soldby`)
 * and that it is a ground spawn. PURE parsers, plus the shape of the committed extract they fill
 * (`scripts/sources/cache/quest-pack/item-where.json`, written by build-quest-pack.mts from the
 * gitignored item cache so the pack itself rebuilds from committed files alone).
 *
 * `|soldby`, read on the item cache (2026-12-02): 1,276 of 11,783 item pages give vendors, 13,031
 * rows, 12,917 of them with a position and 199 with an area note, nearly all in one template:
 *
 *   {{ItemWhereTable|
 *   {{ItemWhereRow   | [[Freeport|East Freeport]] | [[Henna Treghost]] |  | (-246, -874) }}
 *   {{ItemWhereRowVel| [[Thurgadin]]              | [[Karey]]          |  | (-38, 84)  }}
 *
 * zone (the link's label is what the page calls it), vendor, an area note, the position in `/loc`
 * order. No price is stated. A bare `* [[Vendor]]` bullet is read too; the few prose lines
 * (`Zatok in Grobb at Gunthak's Belch - Loc: 154, -280`) are not.
 *
 * Ground spawns: 117 item pages use the words; 79 say it of their own item. Read only in the
 * page's `|dropsfrom` and `|notes` (an ingredient row's `- Dropped, Ground Spawn` is about the
 * ingredient, not the page's item).
 */
import { templateField } from '../../src/main/itemLookupParse'
import type { QuestLoc } from '../../src/shared/quests/types'
import { display, linksIn, locIn, normalizeLine, tokenize } from './questLine'

export interface SoldByRow {
  vendor: string
  zone?: string
  /** the row's area note, when it has one */
  area?: string
  loc?: QuestLoc
}

const ROW_RE = /\{\{\s*ItemWhereRow\w*\s*\|([^{}]*)\}\}/gi
const BULLET_RE = /^\s*\*?\s*\[\[[^\]]+\]\]\s*$/

function rowOf(body: string): SoldByRow | undefined {
  const tok = tokenize(body.replace(/\s+/g, ' '))
  const [zoneCell = '', vendorCell = '', areaCell = '', locCell = ''] = tok.t.split('|').map((c) => c.trim())
  const vendor = linksIn(vendorCell, tok.links)[0]?.target ?? display(vendorCell, tok.links)
  if (!vendor) return undefined
  const row: SoldByRow = { vendor }
  const zone = display(zoneCell, tok.links)
  if (zone) row.zone = zone
  const area = display(areaCell, tok.links)
  if (area) row.area = area
  const loc = locIn(locCell)
  if (loc) row.loc = loc
  return row
}

/** The vendors a `|soldby` block lists, in page order, each (vendor, zone) once. */
export function parseSoldBy(block: string): SoldByRow[] {
  const out: SoldByRow[] = []
  const seen = new Set<string>()
  const add = (row: SoldByRow | undefined): void => {
    const key = `${row?.vendor ?? ''}\n${row?.zone ?? ''}`.toLowerCase()
    if (!row || seen.has(key)) return
    seen.add(key)
    out.push(row)
  }
  for (const m of block.matchAll(ROW_RE)) add(rowOf(m[1]))
  for (const line of block.split('\n')) {
    if (BULLET_RE.test(line)) add({ vendor: tokenize(normalizeLine(line)).links[0].target })
  }
  return out
}

export interface GroundSpawn {
  /** the sentence that says so, markup off */
  text: string
  /** pages that sentence links (the zone is one of them, when it names one) */
  links?: string[]
  loc?: QuestLoc
}

const GROUND_RE = /\bground[\s-]*spawn(?:s|ed)?\b/i
/** The longest ground-spawn sentence kept. */
const MAX_GROUND = 160

const OTHER_SUBJECT_RE = /^\W*\[\[\s*([^\]|]+?)\s*(?:\|[^\]]*)?\]\]\s+(?:is|are)\b/i

/**
 * Is the sentence about the page's own item? Not when it denies it, when the words sit in a
 * bracketed aside (`Put in the [[Harpsichord Black Key]], ... (ground spawns in the castle)`), or
 * when its subject is another page (`[[Turgan's Note]] is a ground spawn ...`).
 */
function saysOwnItem(piece: string, title: string): boolean {
  const at = piece.search(GROUND_RE)
  if (at < 0 || /\b(?:not|no longer|isn't)\b[^.]{0,30}ground/i.test(piece)) return false
  const before = piece.slice(0, at)
  if (before.lastIndexOf('(') > before.lastIndexOf(')')) return false
  const subject = OTHER_SUBJECT_RE.exec(piece)?.[1]
  return subject === undefined || subject.replace(/_/g, ' ').toLowerCase() === title.toLowerCase()
}

const PIECE_RE = /\n|<br\s*\/?>|(?<=[.!?])\s+(?=[A-Z'[])/i
/** A list line's depth: `** x` is 2, `* x` 1, a plain line 0. */
const depthOf = (line: string): number => /^\s*([*#:]*)/.exec(line)?.[1].length ?? 0

/**
 * A `|dropsfrom` list line's context: the zone line above it (`[[Lake Rathetear]]` / `* Ground Spawn`)
 * and the deeper lines under it (`** {{Loc|Lake Rathetear|2513, 920|(+2513, +920)}}`), which hold the
 * place the bare `Ground Spawn` line does not (owner 2026-12-06, Unjeweled Dragon Head Hilt).
 */
function withListContext(lines: readonly string[], at: number): string {
  const depth = depthOf(lines[at])
  const under: string[] = []
  for (let i = at + 1; i < lines.length && depthOf(lines[i]) > depth; i++) under.push(lines[i].replace(/^[\s*:#-]+/, ''))
  let above = ''
  for (let i = at - 1; i >= 0; i--) {
    if (depthOf(lines[i]) < depth) {
      above = lines[i].includes('[[') ? lines[i].replace(/^[\s*:#-]+/, '') : ''
      break
    }
  }
  return [lines[at], ...(above ? [`in ${above}`] : []), ...under].join(' ')
}

/** Every piece of an item page that says the item is a ground spawn, in page order. */
function groundSpawnPieces(wikitext: string, title: string): GroundSpawn[] {
  const out: GroundSpawn[] = []
  for (const field of ['dropsfrom', 'notes']) {
    const block = templateField(wikitext, field) ?? ''
    const lines = block.split('\n')
    lines.forEach((line, at) => {
      for (const raw of line.split(PIECE_RE)) {
        if (!saysOwnItem(raw, title)) continue
        const piece = field === 'dropsfrom' && depthOf(line) > 0 && raw === line ? withListContext(lines, at) : raw
        const tok = tokenize(normalizeLine(piece.replace(/^[\s*:#-]+/, '')))
        // a `{{Loc}}` already written in brackets reads `((y, x))` once taken off: one pair is enough
        const shown = display(tok.t, tok.links).replace(/\(\(([^()]*)\)\)/g, '($1)')
        // The words can sit in markup the reader takes off (a comment, a template): then nothing was said.
        if (!GROUND_RE.test(shown)) continue
        const g: GroundSpawn = { text: shown.length <= MAX_GROUND ? shown : shown.slice(0, MAX_GROUND - 1).trimEnd() + '…' }
        if (tok.links.length > 0) g.links = tok.links.map((l) => l.target)
        const loc = locIn(shown)
        if (loc) g.loc = loc
        out.push(g)
      }
    })
  }
  return out
}

/**
 * What an item page says of its own item being a ground spawn, or undefined: the first such piece
 * that gives a place (`at +2513, +920`, a `{{Loc}}` under the list line), else the first piece. A bare
 * `* Ground Spawn` in `|dropsfrom` no longer hides the `|notes` sentence that says where.
 */
export function groundSpawnOf(wikitext: string, title: string): GroundSpawn | undefined {
  const pieces = groundSpawnPieces(wikitext, title)
  return pieces.find((p) => p.loc !== undefined) ?? pieces[0]
}

/** One vendor row as the extract stores it: vendor, zone, area, then y, x, z of the position. */
export type SoldByTuple = [vendor: string, zone: string, area: string, y?: number, x?: number, z?: number]

/** The committed extract of the item cache. */
export interface ItemWhereFile {
  note: string
  /** item pages read (those opening `{{Itempage`) */
  pages: number
  /** item page title -> its vendor rows */
  soldBy: Record<string, SoldByTuple[]>
  /** item page title -> its ground-spawn sentence */
  ground: Record<string, GroundSpawn>
}

export function toTuple(r: SoldByRow): SoldByTuple {
  const base: SoldByTuple = [r.vendor, r.zone ?? '', r.area ?? '']
  if (r.loc) base.push(r.loc.y, r.loc.x)
  if (r.loc?.z !== undefined) base.push(r.loc.z)
  return base
}

export function fromTuple(t: SoldByTuple): SoldByRow {
  const row: SoldByRow = { vendor: t[0] }
  if (t[1]) row.zone = t[1]
  if (t[2]) row.area = t[2]
  if (t[3] !== undefined && t[4] !== undefined) row.loc = t[5] === undefined ? { y: t[3], x: t[4] } : { y: t[3], x: t[4], z: t[5] }
  return row
}

interface CachedPage {
  title?: string
  revisions?: { slots?: { main?: { content?: string } } }[]
}

/** Fold one cached batch into the extract. */
export function addItemPages(file: ItemWhereFile, pages: readonly CachedPage[]): void {
  for (const p of pages) {
    const wt = p.revisions?.[0]?.slots?.main?.content
    if (p.title === undefined || wt === undefined || !/\{\{\s*Itempage/i.test(wt)) continue
    file.pages += 1
    const sold = parseSoldBy(templateField(wt, 'soldby') ?? '')
    if (sold.length > 0) file.soldBy[p.title] = sold.map(toTuple)
    const ground = groundSpawnOf(wt, p.title)
    if (ground) file.ground[p.title] = ground
  }
}
