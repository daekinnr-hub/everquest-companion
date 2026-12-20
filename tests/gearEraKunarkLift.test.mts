// THE GEAR TAB'S CURRENT ERA FILTER AFTER THE KUNARK LAUNCH (owner, 2026-12-08). Imbued Fighters Staff is a
// `{{Kunark Era}}` page whose droppers (a frenzied pox scarab, a pox scarab in Old Sebilis) the wiki's
// `eqlmetadata` answered `outOfEra: true` at ITS era (classic), so layer 3's definitive `drop-mob` edge kept the
// row hidden after launch. The edge now lifts a dropper whose own banner names an opened expansion (the
// `mobOutOfEra` rule): shown, Kunark unticked hidden, Velious still out.
// Asked through `buildGearIndex` and `eraHides`, the two calls the Gear tab makes. Every test puts the clock back.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { eraHides } from '../src/renderer/src/features/planner/plannerData'
import { setEraClock, setExpansionPrefs } from '../src/shared/eraScope'
import type { ExpansionId } from '../src/shared/expansions'
import type { GearRow } from '../src/shared/planner/gear'

const file = itemsJson as unknown as ItemDbFile
/** Dec 8, after the launch instant (14:00 UTC). */
const DEC_8 = new Date(Date.UTC(2026, 11, 8, 18, 0, 0))

/** One gear index per fixed day and excluded list: the tests ask 14 times for 2 states, at 1.5 to 1.8 s a
 *  build. The rows are only read. A null day is the real clock, which moves, so it is built every time. */
const built = new Map<string, Map<string, GearRow>>()
function rowsOn(day: Date | null, excluded: ExpansionId[] = []): Map<string, GearRow> {
  const key = day === null ? undefined : `${String(day.getTime())}|${excluded.join(',')}`
  const had = key === undefined ? undefined : built.get(key)
  if (had !== undefined) return had
  setEraClock(day === null ? null : () => new Date(day.getTime()))
  setExpansionPrefs({ excluded })
  try {
    const rows = new Map(buildGearIndex(file).rows.map((r) => [r.key, r]))
    if (key !== undefined) built.set(key, rows)
    return rows
  } finally {
    setExpansionPrefs({ excluded: [] })
    setEraClock(null)
  }
}

function hiddenOn(day: Date | null, key: string, excluded: ExpansionId[] = []): boolean {
  const row = rowsOn(day, excluded).get(key)
  assert.ok(row, `${key} left the gear index`)
  setEraClock(day === null ? null : () => new Date(day.getTime()))
  setExpansionPrefs({ excluded })
  try {
    return eraHides(row, true)
  } finally {
    setExpansionPrefs({ excluded: [] })
    setEraClock(null)
  }
}

test('Imbued Fighters Staff: shown under Current era, hidden with Kunark unticked', () => {
  const after = rowsOn(DEC_8).get('imbued fighters staff')
  assert.equal(after?.eraDerived, undefined, 'the scarab edge is lifted, so no derivation speaks')
  assert.equal(hiddenOn(DEC_8, 'imbued fighters staff'), false, 'Kunark is live: in era')
  assert.equal(hiddenOn(DEC_8, 'imbued fighters staff', ['kunark']), true, 'Preferences > Expansions still holds')
})

test('a Velious item stays hidden after the Kunark launch', () => {
  const rows = rowsOn(DEC_8)
  const giant = rows.get("a giant's broom")
  assert.equal(giant?.eraDerived?.basis, 'drop-mob', 'its storm giants are still walled')
  assert.equal(hiddenOn(DEC_8, "a giant's broom"), true)
})

test("Korocust's drops: a flagged dropper with no banner whose only zone is Kunark's (Chardok) is in era; unticked, out", () => {
  for (const key of ['incarnadine greaves', 'jade inlaid crescent axe', 'worn crescent axe']) {
    assert.equal(rowsOn(DEC_8).get(key)?.eraDerived?.basis === 'drop-mob', false, `${key}: the Korocust wall is lifted`)
    assert.equal(hiddenOn(DEC_8, key), false, `${key}: shown under Current era`)
    assert.equal(hiddenOn(DEC_8, key, ['kunark']), true, `${key}: Kunark unticked hides it`)
  }
})
