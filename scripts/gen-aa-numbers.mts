// gen-aa-numbers.mts — writes the committed AA numbers the Macros tab's Hotbars view names AA
// buttons with: `npx tsx scripts/gen-aa-numbers.mts <log or .log.gz> [...more]`.
//
// The game's `/alternateadv list` (`/alt list`) prints `Ability #<number>: <name>` for every AA the
// class combination can see (MEASURED.md, "Alternate advancement"). A hotbar AA button stores
// `E<120 + that number>` (MEASURED.md, "In-game macros"). The wiki's AA table names only the AAs
// whose description carries an activation id; the game's list also numbers the toggles and the
// Reincarnation AAs a bar can hold. Give it any game logs (plain or the app's .log.gz archives):
// every number found is added to src/shared/macros/aaNumbers.json, which is never shrunk, and a
// number whose name changed is printed and takes the log's newest name.
//
// It reads local files only and sends nothing anywhere.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'src', 'shared', 'macros', 'aaNumbers.json')
const LINE = /Ability #(\d+): (.+?)\s*$/

const inputs = process.argv.slice(2)
if (inputs.length === 0) throw new Error('give one or more game logs (.txt or .log.gz): nothing written')

const held: Record<string, string> = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')) as Record<string, string>) : {}
const found = new Map<number, string>()
for (const path of inputs) {
  const bytes = readFileSync(path)
  const text = (path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('latin1')
  for (const line of text.split(/\r?\n/)) {
    const m = LINE.exec(line)
    if (m) found.set(Number(m[1]), m[2])
  }
}
if (found.size === 0) throw new Error('no `Ability #` line in the given logs: nothing written')

const merged = new Map<number, string>(Object.entries(held).map(([id, name]) => [Number(id), name]))
for (const [id, name] of found) {
  const before = merged.get(id)
  if (before !== undefined && before !== name) console.log(`AA ${String(id)}: "${before}" is now "${name}"`)
  merged.set(id, name)
}
const out: Record<string, string> = {}
for (const id of [...merged.keys()].sort((a, b) => a - b)) out[String(id)] = merged.get(id) ?? ''
writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`)
console.log(`${String(merged.size)} AA numbers written (${String(found.size)} in the given logs)`)
