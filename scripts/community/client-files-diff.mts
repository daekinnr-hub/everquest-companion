// Diff two local client-file snapshots (client-files-snapshot.mjs): what a game patch changed in the
// files the app reads. The patch check's first step (docs/community/agent/CLIENT_FILES.md).
//
//   node --import tsx scripts/community/client-files-diff.mts                 the newest two snapshots
//   node --import tsx scripts/community/client-files-diff.mts <old> <new>     two named snapshots
//   node --import tsx scripts/community/client-files-diff.mts --old-cache <spell-resist-cache.json> [<new>]
//        spells only, against the app's saved parse (when no snapshot predates the patch)
//
// Spells go through the app's own reader (`parseSpellsUs`, the layout through `spellsUsLayout.ts`)
// so the diff is in the fields the app uses, keyed by the app's spell key. Message tables
// (eqstr_us, eqlsstr_us) and dbstr_us are diffed by id; everything else by line. The full report is
// written to `<new snapshot>/diff-from-<old>.md`; a summary is printed. Nothing is written to the
// repo: the files are Daybreak's and stay out of it.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { parseSpellsUs } from '../../src/main/resist/spellsUsParse'
import { spellsUsShift } from '../../src/main/resist/spellsUsLayout'

function nonEmpty(v: string | undefined): string | undefined {
  return v === undefined || v === '' ? undefined : v
}

const ROOT =
  nonEmpty(process.env.EQ_CLIENT_SNAPSHOTS) ??
  join(nonEmpty(process.env.LOCALAPPDATA) ?? join(nonEmpty(process.env.USERPROFILE) ?? '.', 'AppData', 'Local'), 'everquest-companion-client-files')

const argv = process.argv.slice(2)
const cacheAt = argv.indexOf('--old-cache')
const oldCache = cacheAt >= 0 ? argv.splice(cacheAt, 2)[1] : undefined
const all = existsSync(ROOT) ? readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'manifest.json'))).sort() : []
const newName = argv[oldCache ? 0 : 1] ?? all.at(-1)
const oldName = oldCache ? undefined : (argv[0] ?? all.at(-2))
if (!newName || (!oldName && !oldCache)) {
  console.error(`client-files-diff: need two snapshots in ${ROOT} (have ${all.length}), or --old-cache`)
  process.exit(1)
}

interface Manifest {
  files: Record<string, { size: number; mtimeMs: number; sha256: string }>
}
const manifest = (name: string): Manifest => JSON.parse(readFileSync(join(ROOT, name, 'manifest.json'), 'utf8')) as Manifest
const text = (name: string, file: string): string => gunzipSync(readFileSync(join(ROOT, name, `${file}.gz`))).toString('latin1')

const report: string[] = []
const summary: string[] = []
const say = (line: string): void => {
  summary.push(line)
  report.push(line)
}

// ---- spells ------------------------------------------------------------------------------------
type Table = Record<string, Record<string, unknown> & { id: number }>
function spellDiff(oldTable: Table, newText: string): void {
  const newTable = parseSpellsUs(newText) as unknown as Table
  const rows = newText.split('\n').filter(Boolean)
  say(`## spells_us.txt`)
  say(`- layout: ${rows[0]?.split('^').length} fields a row, shift ${spellsUsShift(newText)}; ${rows.length} rows; ${Object.keys(newTable).length} spell keys (was ${Object.keys(oldTable).length})`)
  const added: string[] = []
  const removed: string[] = []
  const changed: string[] = []
  const byField: Record<string, number> = {}
  for (const [key, row] of Object.entries(newTable)) {
    const was = oldTable[key]
    if (!was) {
      added.push(`${row.id}\t${key}`)
      continue
    }
    const diffs: string[] = []
    for (const f of new Set([...Object.keys(was), ...Object.keys(row)])) {
      const a = JSON.stringify(was[f])
      const b = JSON.stringify(row[f])
      if (a === b) continue
      diffs.push(`${f}: ${a} -> ${b}`)
      byField[f] = (byField[f] ?? 0) + 1
    }
    if (diffs.length) changed.push(`${row.id}\t${key}\n    ${diffs.join('\n    ')}`)
  }
  for (const key of Object.keys(oldTable)) if (!newTable[key]) removed.push(`${oldTable[key].id}\t${key}`)
  say(`- keys added ${added.length}, removed ${removed.length}, changed ${changed.length}; changed fields: ${JSON.stringify(byField)}`)
  if (removed.length) say(`- NOTE: removed keys can be a spell-key change in the app (a new rank word) rather than the game: check \`src/shared/spellKey.ts\` history first`)
  report.push('', '### added', '```', ...added, '```', '### removed', '```', ...removed, '```', '### changed', '```', ...changed, '```', '')
}

// ---- message tables, by id ---------------------------------------------------------------------
function idMap(body: string, keyOf: (line: string) => [string, string] | null): Map<string, string> {
  const m = new Map<string, string>()
  for (const line of body.split(/\r?\n/)) {
    const kv = keyOf(line)
    if (kv) m.set(kv[0], kv[1])
  }
  return m
}
const eqstrKey = (line: string): [string, string] | null => {
  const m = /^(\d+) (.*)$/.exec(line)
  return m ? [m[1], m[2]] : null
}
const dbstrKey = (line: string): [string, string] | null => {
  const f = line.split('^')
  return f.length >= 3 ? [`${f[0]}^${f[1]}`, f[2]] : null
}
function tableDiff(file: string, pair: [string, string], keyOf: typeof eqstrKey, listCap: number): void {
  const before = idMap(pair[0], keyOf)
  const after = idMap(pair[1], keyOf)
  const added: string[] = []
  const removed: string[] = []
  const changed: string[] = []
  for (const [k, v] of after) {
    const was = before.get(k)
    if (was === undefined) added.push(`${k} ${v}`)
    else if (was !== v) changed.push(`${k}\n  - ${was}\n  + ${v}`)
  }
  for (const [k, v] of before) if (!after.has(k)) removed.push(`${k} ${v}`)
  say(`## ${file}`)
  say(`- ids added ${added.length}, removed ${removed.length}, changed ${changed.length}`)
  const cut = (xs: string[]): string[] => (xs.length > listCap ? [...xs.slice(0, listCap), `... ${xs.length - listCap} more`] : xs)
  report.push('', '### added', '```', ...cut(added), '```', '### removed', '```', ...cut(removed), '```', '### changed', '```', ...cut(changed), '```', '')
}

function lineDiff(file: string, a: string, b: string): void {
  const before = new Set(a.split(/\r?\n/))
  const after = new Set(b.split(/\r?\n/))
  const added = [...after].filter((l) => !before.has(l))
  const removed = [...before].filter((l) => !after.has(l))
  say(`## ${file}`)
  say(`- lines added ${added.length}, removed ${removed.length}`)
  report.push('', '```', ...added.slice(0, 400).map((l) => `+ ${l}`), ...removed.slice(0, 400).map((l) => `- ${l}`), '```', '')
}

// ---- run ---------------------------------------------------------------------------------------
const nm = manifest(newName)
report.push(`# Client files: ${oldName ?? `app cache ${oldCache}`} -> ${newName}`, '')
if (oldCache) {
  const cache = JSON.parse(readFileSync(oldCache, 'utf8')) as { table: Table }
  spellDiff(cache.table, text(newName, 'spells_us.txt'))
} else if (oldName !== undefined) {
  const om = manifest(oldName)
  const files = [...new Set([...Object.keys(om.files), ...Object.keys(nm.files)])].sort()
  const same = files.filter((f) => om.files[f]?.sha256 === nm.files[f]?.sha256)
  say(`unchanged: ${same.length} of ${files.length} files`)
  for (const f of files) {
    if (om.files[f]?.sha256 === nm.files[f]?.sha256) continue
    if (!om.files[f] || !nm.files[f]) {
      say(`## ${f}\n- ${om.files[f] ? 'gone' : 'new'} in ${newName}`)
      continue
    }
    const a = text(oldName, f)
    const b = text(newName, f)
    if (f === 'spells_us.txt') {
      spellDiff(parseSpellsUs(a) as unknown as Table, b)
      report.push(`- old layout: ${a.split('\n')[0]?.split('^').length} fields a row, shift ${spellsUsShift(a)}`)
    } else if (f === 'eqstr_us.txt' || f === 'eqlsstr_us.txt') tableDiff(f, [a, b], eqstrKey, 2000)
    else if (f === 'dbstr_us.txt' || f === 'spells_us_str.txt') tableDiff(f, [a, b], f === 'dbstr_us.txt' ? dbstrKey : eqstrKey, 1500)
    else lineDiff(f, a, b)
  }
}
const out = join(ROOT, newName, `diff-from-${oldName ?? 'app-cache'}.md`)
writeFileSync(out, report.join('\n'))
console.log(summary.join('\n'))
console.log(`\nfull report: ${out}`)
