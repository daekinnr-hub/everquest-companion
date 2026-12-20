// MAIN'S ERA JOINS FOLLOW A LIVE SCOPE CHANGE (2026-11-29, Kunark readiness plan item 7, "Left"):
// the spell marks and the gear index's layer 3 used to read `currentEra()` once, at build, so a box
// in Preferences > Expansions or the Dec 8 launch flip reached them only on the next app start.
//
// Spells: main marks the catalog at the fixed build era; `shared/spellEra.ts` lifts a mark whose
// banner names an expansion that has opened (the `mobOutOfEra` pattern). Gear: layer 3 and the two
// indexes over it are kept per `eraVersion()` (`shared/versionedMemo.ts`). Every test stands on an
// injected day and puts the clock and the prefs back before it ends (expansionsEra.test.mts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setEraClock, setExpansionPrefs } from '../src/shared/eraScope'
import { liftUnlockEra, liftedUnlocks, spellOutOfEra } from '../src/shared/spellEra'
import { versionedMemo } from '../src/shared/versionedMemo'
import type { LevelUnlockData, UnlockSpell } from '../src/shared/levelUnlocks'
import { applySpellEra } from '../src/main/data/spellEra'
import { loadSpellDb } from '../src/main/data/spellDb'
import { buildSpellDetail } from '../src/main/data/spellDetail'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import { eraDerivations, plannerIndex } from '../src/main/planner/indexCurrent'
import type { SpellEntry } from '../src/shared/types'
import type { ExpansionId } from '../src/shared/expansions'

/** Dec 8, after the launch instant (14:00 UTC) in every zone: 10:00 PST, 13:00 EST, 18:00 UTC. */
const DEC_8 = new Date(Date.UTC(2026, 11, 8, 18, 0, 0))

/** Run `fn` on `day` with these unticked releases, then put everything back. */
function on<T>(day: Date, excluded: ExpansionId[], fn: () => T): T {
  setEraClock(() => new Date(day.getTime()))
  setExpansionPrefs({ excluded })
  try {
    return fn()
  } finally {
    setExpansionPrefs({ excluded: [] })
    setEraClock(null)
  }
}

const row = (name: string, extra: Partial<UnlockSpell>): UnlockSpell => ({ name, at: [{ cls: 'SHM', level: 50 }], ...extra })

test('the lift: a Kunark-bannered mark is out at classic and in at Kunark, whichever witness marked it', () => {
  const kunark = { outOfEra: true, eraTag: 'Kunark' }
  assert.equal(spellOutOfEra(kunark, 'classic'), true)
  assert.equal(spellOutOfEra(kunark, 'kunark'), false)
  assert.equal(spellOutOfEra({ outOfEra: true, eraTag: 'Velious' }, 'kunark'), true, 'Velious has not opened')
})

test('the lift never moves a mark it has no banner for, and never marks an unmarked row', () => {
  assert.equal(spellOutOfEra({ outOfEra: true }, 'kunark'), true, 'no banner: the sidecar verdict stands')
  assert.equal(spellOutOfEra({ outOfEra: true, eraTag: 'Classic' }, 'kunark'), true, 'a banner that never overruled')
  assert.equal(spellOutOfEra({ eraTag: 'Velious' }, 'classic'), false, 'one direction only')
  assert.equal(spellOutOfEra({}, 'classic'), false)
})

test('liftUnlockEra: the same objects when nothing lifts, a copy without the mark when one does', () => {
  const sloths = row('Sloths Healing', { outOfEra: true, eraTag: 'Kunark' })
  const plain = row('Snails Healing', { eraTag: 'Classic' })
  const data: LevelUnlockData = { spells: [sloths, plain], skills: {} }
  assert.equal(liftUnlockEra(data, 'classic'), data)
  const lifted = liftUnlockEra(data, 'kunark')
  assert.notEqual(lifted, data)
  assert.equal('outOfEra' in lifted.spells[0], false)
  assert.equal(lifted.spells[1], plain, 'an unlifted row keeps its identity')
  assert.equal(sloths.outOfEra, true, 'the build mark is left as main sent it')
})

test('liftedUnlocks follows the scope: Kunark lifts, unticking Kunark marks again', () => {
  const data: LevelUnlockData = { spells: [row('Sloths Healing', { outOfEra: true, eraTag: 'Kunark' })], skills: {} }
  on(DEC_8, ['kunark'], () => {
    const unticked = liftedUnlocks(data)
    assert.equal(unticked, data, 'Kunark unticked: nothing lifts')
    assert.equal(liftedUnlocks(data), unticked, 'the same scope hands back the same object')
  })
  assert.equal(liftedUnlocks(data).spells[0].outOfEra, undefined, 'Kunark ticked by default')
  on(DEC_8, ['kunark'], () => assert.equal(liftedUnlocks(data).spells[0].outOfEra, true))
  assert.equal(liftedUnlocks(data).spells[0].outOfEra, undefined, 'back to the default')
})

test('main marks at the build era: the mark does not move with the clock, the lift does', () => {
  const rows: SpellEntry[] = [{ name: 'Bannered Kunark', eraTag: 'Kunark', durationMs: null, illusion: false }]
  const empty = { spells: {} }
  on(DEC_8, [], () => {
    const marked = applySpellEra(rows, empty).spells[0]
    assert.equal(marked.outOfEra, true, 'marked against DATA_BUILD_ERA even on Dec 8')
    assert.equal(spellOutOfEra(marked), false, 'and lifted at today\'s era')
  })
})

test('the real catalog: Sloths Healing on the card and in the unlock dataset follows the flip', () => {
  const db = loadSpellDb()
  const data = buildLevelUnlocks()
  const sloths = data.spells.find((s) => s.name === 'Sloths Healing')
  assert.equal(sloths?.eraTag, 'Kunark', 'the banner crosses the wire')
  on(DEC_8, ['kunark'], () => assert.equal(buildSpellDetail(db, 'Sloths Healing').outOfEra, true))
  on(DEC_8, [], () => {
    assert.equal('outOfEra' in buildSpellDetail(db, 'Sloths Healing'), false, 'the card is read per hover')
    assert.equal(liftedUnlocks(data).spells.find((s) => s.name === 'Sloths Healing')?.outOfEra, undefined)
  })
  on(DEC_8, ['kunark'], () => assert.equal(buildSpellDetail(db, 'Sloths Healing').outOfEra, true))
})

test('versionedMemo: one build per version, a rebuild when it moves, forget for a failed value', () => {
  let v = 1
  let builds = 0
  const memo = versionedMemo<{ n: number }>(() => v)
  const build = (): { n: number } => ({ n: ++builds })
  assert.equal(memo.peek(), undefined)
  const first = memo.get(build)
  assert.equal(memo.get(build), first)
  assert.equal(memo.peek(), first)
  v = 2
  assert.equal(memo.peek(), undefined, 'stale after the version moved')
  const second = memo.get(build)
  assert.notEqual(second, first)
  memo.forget(first)
  assert.equal(memo.get(build), second, 'forgetting an older value leaves the current one')
  memo.forget(second)
  assert.equal(memo.get(build).n, 3)
})

test('gear layer 3 rebuilds on a scope change: a Kunark start-zone quest edge leaves with Kunark ticked', () => {
  setExpansionPrefs({ excluded: ['kunark'] })
  let classic: ReturnType<typeof eraDerivations>
  let index: ReturnType<typeof plannerIndex>
  try {
    classic = eraDerivations()
    index = plannerIndex()
    assert.equal(eraDerivations(), classic, 'kept while the scope holds')
  } finally {
    setExpansionPrefs({ excluded: [] })
  }
  const walled = [...classic].filter(([, d]) => d.basis === 'quest' && d.verdict === 'out-of-era' && d.detail === 'East Cabilis')
  assert.ok(walled.length > 0, 'the corpus has East Cabilis quest walls')
  on(DEC_8, [], () => {
    const kunark = eraDerivations()
    assert.notEqual(kunark, classic, 'rebuilt for the new scope')
    assert.notEqual(plannerIndex(), index, 'the donor index spreads it, so it rebuilds too')
    for (const [key] of walled) {
      const d = kunark.get(key)
      assert.ok(!(d?.basis === 'quest' && d.verdict === 'out-of-era' && d.detail === 'East Cabilis'), key)
    }
  })
  on(DEC_8, ['kunark'], () => {
    const unticked = eraDerivations()
    assert.equal(unticked.get(walled[0][0])?.verdict, 'out-of-era', 'unticked Kunark walls it again')
  })
})
