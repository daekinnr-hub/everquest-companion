// gen-penalty-items-before-kunark.mts — writes src/main/data/penalty-items-before-kunark.json: every item name
// (as the app keys items, `itemKey`) whose page stated a PENALTY (a negative AC, attribute, HP/Mana/End or save)
// in the committed items.json of the last commit before the Rulers of Kunark launch (522e695ed, the 2026-12-07
// delta). Owner, 2026-12-10: "the old stuff did shrink to 0, the new kunark stuff appears to do the opposite".
// An item stating a penalty under none of these names is NEW SINCE THE LAUNCH, and its penalties grow
// (src/main/itemLaunchClass.ts, shared/itemUpgrade.ts PENALTIES).
//
// Only items with a penalty are listed because the rule reads nothing else: every other item scales the same
// either way, and the full name list (about 285 KB) would cross the data-weight floor (tests/dataWeight.test.mts).
// The baseline is pinned, so a later delta needs no re-run: an item added after the launch is absent by
// construction. Re-run only to change the baseline:
//   node --import tsx scripts/community/gen-penalty-items-before-kunark.mts

import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { itemKey, knowledgeFromDb, type ItemDbEntry, type ItemDbFile } from '../../src/main/itemsDb'
import { statesPenalty } from '../../src/shared/itemUpgrade'

const BASELINE = '522e695ed'
const OUT = fileURLToPath(new URL('../../src/main/data/penalty-items-before-kunark.json', import.meta.url))

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30 })

const commit = git('rev-parse', BASELINE).trim()
const file = JSON.parse(git('show', `${commit}:src/main/data/items.json`)) as ItemDbFile
const keys = new Set<string>()
for (const [key, entry] of Object.entries<ItemDbEntry>(file.items)) {
  const stats = knowledgeFromDb(entry).stats
  if (stats === undefined || !statesPenalty(stats)) continue
  for (const name of [key, entry.page, entry.name, ...(entry.otherNames ?? [])]) {
    if (name !== undefined && itemKey(name) !== '') keys.add(itemKey(name))
  }
}
const sorted = [...keys].sort()
writeFileSync(
  OUT,
  `${JSON.stringify({ baseline: commit, baselineDate: '2026-12-07', generator: 'scripts/community/gen-penalty-items-before-kunark.mts', count: sorted.length, keys: sorted }, null, 1)}\n`
)
console.log(`${String(sorted.length)} names of items stating a penalty at ${commit.slice(0, 9)} -> ${OUT}`)
