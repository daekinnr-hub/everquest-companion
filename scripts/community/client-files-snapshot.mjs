#!/usr/bin/env node
// Keep a local, dated backup of the game client's data files after every patch, so the next patch
// can be diffed against the one before it (docs/community/agent/CLIENT_FILES.md).
//
// Owner, 2026-12-08: "we should always be getting a backup of this locally too". The files are
// Daybreak's and the player's: they are NEVER committed or shipped (owner ruling 2026-11-23, "dont
// shipt spells_us"). The backups live outside the repo, gzipped, one folder per client build.
//
//   node scripts/community/client-files-snapshot.mjs            take a snapshot if anything changed
//   node scripts/community/client-files-snapshot.mjs --list     list the snapshots
//   node scripts/community/client-files-snapshot.mjs --quiet    print only when a snapshot is taken
//
// The install is EQ_DIR, else the default Daybreak path. The backup root is EQ_CLIENT_SNAPSHOTS,
// else %LOCALAPPDATA%\everquest-companion-client-files. A snapshot is taken only when a file's
// size or modified time differs from the newest snapshot, so running it at every app launch
// (scripts/start_companion.ps1 does) costs a few stat calls.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const EQ_DIR =
  process.env.EQ_DIR || 'C:\\Users\\Public\\Daybreak Game Company\\Installed Games\\EverQuest Legends'
const ROOT =
  process.env.EQ_CLIENT_SNAPSHOTS ||
  join(process.env.LOCALAPPDATA || join(process.env.USERPROFILE || '.', 'AppData', 'Local'), 'everquest-companion-client-files')

const args = new Set(process.argv.slice(2))
const quiet = args.has('--quiet')

/** The `.txt` files of one Resources sub-folder, as install paths. */
function textFilesIn(res, sub) {
  const dir = join(res, sub)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .map((f) => `Resources/${sub}/${f}`)
}

/** The client's data files the app reads or the patch checks diff, as paths under the install. */
function clientFiles() {
  const top = ['spells_us.txt', 'spells_us_str.txt', 'dbstr_us.txt', 'eqstr_us.txt', 'eqlsstr_us.txt']
  const out = top.filter((f) => existsSync(join(EQ_DIR, f)))
  const res = join(EQ_DIR, 'Resources')
  if (existsSync(res)) {
    for (const f of readdirSync(res)) {
      // basedata (class HP, mana, endurance by level; Best in slot reads it), ACMitigation (AC soft caps), skillcaps
      if (/^(Collection\w*|ZoneNames|requirements|basedata|ACMitigation|skillcaps)\.txt$/.test(f)) out.push(`Resources/${f}`)
    }
    for (const sub of ['Faction', 'Achievements']) out.push(...textFilesIn(res, sub))
  }
  return out.sort()
}

function snapshots() {
  if (!existsSync(ROOT)) return []
  return readdirSync(ROOT)
    .filter((d) => existsSync(join(ROOT, d, 'manifest.json')))
    .sort()
}

function stamp(ms) {
  const d = new Date(ms)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`
}

if (args.has('--list')) {
  for (const s of snapshots()) {
    const m = JSON.parse(readFileSync(join(ROOT, s, 'manifest.json'), 'utf8'))
    console.log(`${s}  ${Object.keys(m.files).length} files  taken ${m.takenAt}`)
  }
  console.log(ROOT)
  process.exit(0)
}

if (!existsSync(EQ_DIR)) {
  if (!quiet) console.log(`client-files: no install at ${EQ_DIR} (set EQ_DIR); nothing to back up`)
  process.exit(0)
}

const files = clientFiles()
const stats = Object.fromEntries(
  files.map((f) => {
    const st = statSync(join(EQ_DIR, f))
    return [f, { size: st.size, mtimeMs: Math.round(st.mtimeMs) }]
  })
)

const prev = snapshots().at(-1)
const prevManifest = prev ? JSON.parse(readFileSync(join(ROOT, prev, 'manifest.json'), 'utf8')) : null
const changed = files.filter((f) => {
  const was = prevManifest?.files[f]
  return !was || was.size !== stats[f].size || was.mtimeMs !== stats[f].mtimeMs
})
const gone = prevManifest ? Object.keys(prevManifest.files).filter((f) => !stats[f]) : []

if (prevManifest && changed.length === 0 && gone.length === 0) {
  if (!quiet) console.log(`client-files: unchanged since ${prev} (${join(ROOT, prev)})`)
  process.exit(0)
}

const newest = Math.max(...files.map((f) => stats[f].mtimeMs))
let name = stamp(newest)
if (existsSync(join(ROOT, name))) name = `${name}_${stamp(Date.now()).slice(11)}`
const dir = join(ROOT, name)
const manifest = { takenAt: new Date().toISOString(), eqDir: EQ_DIR, previous: prev ?? null, changed, gone, files: {} }
for (const f of files) {
  const bytes = readFileSync(join(EQ_DIR, f))
  const target = join(dir, `${f}.gz`)
  mkdirSync(join(target, '..'), { recursive: true })
  writeFileSync(target, gzipSync(bytes, { level: 6 }))
  manifest.files[f] = { ...stats[f], sha256: createHash('sha256').update(bytes).digest('hex') }
}
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log(
  `client-files: snapshot ${name} taken (${changed.length} of ${files.length} files changed${prev ? ` since ${prev}` : ', first snapshot'}): ${dir}`
)
if (prev) console.log(`client-files: diff it with: node --import tsx scripts/community/client-files-diff.mts ${prev} ${name}`)
