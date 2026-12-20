// LAYER 3 OF THE ERA JOIN, THROUGH THE SHIPPED RENDERER PATH (JOS-333, JOS-341).
//
// `tests/eraDerive.test.mts` proves the rules on hand-written records and
// `tests/plannerEraCorpus.test.mts` sweeps the committed corpus. What neither can see is the
// WIRING: that `buildGearIndex` actually attaches the field to the row, that the renderer's own
// verdict reads it, and that the chip says WHY. This is that seam, asked through `eraChip` and
// `eraHides` — the two functions `gearData` itself calls — over the real 6,814-row index.
//
// SPLIT OUT OF `tests/gearIndex.test.mts` by JOS-341, which pushed that file past the 400-line
// ceiling. Nothing here changed in the move except its home: the setup is four lines, and a
// topic-scoped sweep file is cheaper to read than a 460-line one anyway.
//
// The four rows the owner named are asserted BY NAME, because a census can go green while the one
// item somebody photographed is still wrong.
//
// No Electron, no fixtures, no game directory ⇒ this suite never skips.

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { assertCorpusFloor } from './corpusFloor.mts'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
// The SHIPPED era join, reached the way the Gear tab reaches it.
import { donorEra, eraChip, eraHides } from '../src/renderer/src/features/planner/plannerData'
import { setExpansionPrefs as setKunarkScope } from '../src/shared/eraScope'
import type { EraDerivation } from '../src/shared/planner/era'

// KUNARK_UNTICKED_SCOPE: these era rules are asked with Kunark unticked in Preferences > Expansions, the
// classic scope (the date flag came out on 2026-12-08, so the default is Kunark). The hooks make the unit
// runner give this file its own process.
before(() => setKunarkScope({ excluded: ['kunark'] }))
after(() => setKunarkScope({ excluded: [] }))

const file = itemsJson as unknown as ItemDbFile
const index = buildGearIndex(file)
const rows = index.rows
const byKey = new Map(rows.map((r) => [r.key, r]))

test('a derived out-of-era row is hidden by the filter and its chip names the edge', () => {
  const bp = byKey.get('dwarven breastplate (enchanted imbued)')
  assert.ok(bp, 'the owner example left the gear index')
  assert.equal(bp.eraTag, undefined, 'its own page states no era — that is what makes it layer 3')
  assert.deepEqual(bp.eraDerived, {
    basis: 'component',
    verdict: 'out-of-era',
    target: 'Small Breastplate Mold',
    detail: 'Epics'
  })

  const chip = eraChip(bp)
  assert.ok(chip, 'a derived out-of-era row must carry a chip')
  assert.equal(chip.unknown, false, 'it is no longer an era? row')
  assert.equal(chip.label, 'out of era', 'the derivation names no expansion, so neither may the chip')
  assert.match(chip.tooltip, /Small Breastplate Mold/, 'the tooltip must name the edge that decided')
  assert.match(chip.tooltip, /out of era \(Epics\)/, 'and say what made that target out of era')
  assert.equal(eraHides(bp, true), true, 'the default era filter must hide it')
  assert.equal(eraHides(bp, false), false, 'and it must still be there with the filter off')

  // THE QUEST EDGE says something different, because it is a different kind of claim: our zone
  // table applied to the quest's start zone, never "the wiki badged it".
  const smb = byKey.get('scaled mystic breastplate')
  assert.ok(smb, 'the second owner example left the gear index')
  assert.equal(smb.eraDerived?.basis, 'quest')
  assert.match(eraChip(smb)?.tooltip ?? '', /Scaled Mystic Armor Quests, a quest that starts in East Cabilis/)
})

test('SILVER FULL BREASTPLATE: the set page the item corpus could not hold now decides it', () => {
  // THE ROW JOS-333 PINNED AS A NAMED REFUSAL, and the reason this ticket exists. Its only
  // out-of-era reference is a link to an armour-SET page, which is not an `{{Itempage}}` and so is
  // nowhere in the item corpus; `scripts/scrape-page-era.ts` asked the wiki's own `eqlmetadata`
  // about it and committed the answer, so the row has a REASON now instead of a shrug. It was
  // already hidden (the era? escalation of 73ad7ec9 hides uncertainty too), and the difference is
  // the whole point: it is hidden for a stated reason the player can go and check.
  const sfb = byKey.get('silver full breastplate')
  assert.ok(sfb, 'the third owner example left the gear index')
  assert.equal(sfb.eraTag, undefined, 'its own page still states no era')
  assert.equal(sfb.eraDerived?.basis, 'page')
  assert.equal(sfb.eraDerived?.target, 'Cultural Tradeskills: Human')
  const chip = eraChip(sfb)
  assert.equal(chip?.unknown, false, 'it is no longer an era? row')
  assert.match(chip?.tooltip ?? '', /Cultural Tradeskills: Human/, 'the tooltip must name the page that decided')
  assert.equal(eraHides(sfb, true), true, 'and the era filter still hides it')
  assert.equal(eraHides(sfb, false), false, 'the filter OFF still shows it, chip and all')
})

test('COLD STEEL BRACELET: the dropper edge overrules a page that says Classic, and the chip names the mob', () => {
  // Life's Guard was the example here until 2026-12-17, when the wiki listed it on a classic mob's page too
  // (tests/plannerEraCorpus.test.mts). This row's page opens `{{Classic Era}}` as well, and the wiki badges its
  // one dropper out, so the mob is the witness (`definitive`, the JOS-298 argument one link further out).
  const guard = byKey.get('cold steel bracelet')
  assert.ok(guard, 'the example left the gear index')
  assert.equal(guard.eraTag, 'Classic', 'its own page claims Classic — which is what gets overruled')
  assert.deepEqual(guard.eraDerived, {
    basis: 'drop-mob',
    verdict: 'out-of-era',
    definitive: true,
    target: 'Ular Icepaw',
    detail: 'Ular Icepaw'
  })
  const chip = eraChip(guard)
  assert.equal(chip?.unknown, false)
  assert.match(chip?.tooltip ?? '', /Ular Icepaw/, 'the tooltip must name the mob that decided')
  assert.equal(eraHides(guard, true), true, 'the default era filter must hide it now')
  assert.equal(eraHides(guard, false), false, 'and it must still be there with the filter off')
})

/** A quest-reward-only row whose every rewarding quest starts later may carry one over its banner (2026-12-12). */
const overTagQuest = (d: EraDerivation): boolean => d.overTag === true && d.basis === 'quest' && d.verdict === 'out-of-era'

test('layer 3 is counted in the build census, and only its two definitive edges overrule a row (an overTag quest edge, a banner)', () => {
  // Re-measured 2026-08-13 after JOS-341: 2,532 rows carry a derivation (was 361). FLOORS.
  assert.ok(index.stats.eraDerivedRows >= 2000, `only ${String(index.stats.eraDerivedRows)} derived rows`)
  assert.equal(index.stats.eraDerivedRows, rows.filter((r) => r.eraDerived !== undefined).length)

  // THE PROPERTY, restated for the two directions layer 3 now has. A row that already had an era
  // claim of its own may carry a derivation ONLY when that derivation is definitive (every dropper
  // badged, or every recipe walled by a drop-only material); everything else still speaks into
  // silence alone. And no row may carry a derivation and
  // still read `era?` — a derivation that resolved nothing is `null`, never a third verdict.
  let definitive = 0
  for (const row of rows) {
    const derived = row.eraDerived
    if (derived === undefined) continue
    if (derived.definitive ?? false) {
      definitive++
      assert.ok(derived.basis === 'drop-mob' || derived.basis === 'component-zone', `${row.name} claims a definitive ${derived.basis} edge`)
    } else {
      assert.ok(overTagQuest(derived) || row.eraTag === undefined, `${row.name} carries BOTH a banner and a non-definitive derivation`)
    }
    assert.notEqual(eraChip(row)?.unknown, true, `${row.name} derived an edge and still reads era?`)
  }
  // 1,409 measured 2026-12-09 (over 1,500 before): the 575 Kunark mobs in era since the launch (plannerEraCorpus.test.mts)
  // 1,267 since the 2026-12-12 delta: 111 more Kunark mobs filed in era (plannerEraCorpus.test.mts)
  assertCorpusFloor(definitive, 1267, 'definitive edges that reached the rows')

  // AND THE IN-ERA DIRECTION IS REAL AND SMALL: 40 rows are shown BECAUSE a page the wiki files as
  // classic content vouches for them. Each one carries no chip at all, which is what in-era means.
  // Counted where the derivation SPEAKS: a quest edge is computed off the page's own zones, and the
  // catalog can still place the row out (Targ Shield: Bandit Sisters hands it out in Felwithe, its
  // catalog droppers all stand in Kunark) — the overruled derivation is the safety valve, not a chip.
  const shown = rows.filter((r) => r.eraDerived?.verdict === 'in-era' && donorEra(r).by === 'derived')
  assert.ok(shown.length >= 30, `only ${String(shown.length)} rows are derived in-era`)
  for (const row of shown) {
    assert.ok(
      row.eraDerived?.basis === 'page' || row.eraDerived?.basis === 'quest',
      `${row.name} was derived in-era by a ${String(row.eraDerived?.basis)} edge`
    )
    assert.equal(eraChip(row), null, `${row.name} is in-era and still wears a chip`)
    assert.equal(eraHides(row, true), false, `${row.name} is in-era and the filter still hides it`)
  }
})
