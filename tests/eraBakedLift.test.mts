// THE BAKED ERA FLAGS LIFT AT RUNTIME TOO (2026-12-08, Rulers of Kunark launch day). The data build flags every
// `{{Kunark Era}}` mob `outOfEra` against the fixed DATA_BUILD_ERA (classic); `mobOutOfEra` lifts a catalog row whose
// banner no longer overrules today's era. Rows COPIED off a mob (an item's drop source, a merchant, a quest pack row,
// the sole-dropper index) carry the banner beside the flag and ask the same predicate, so A Kunark rhino (Rhino Hoof's
// confirmed dropper) and Captain Rottgrime read in era after launch. One direction only, the log over it, the
// Expansions setting still applies; a Velious mob stays out. Every test puts the clock, prefs and evidence back.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import mobsJson from '../src/renderer/src/data/eqlegends/mobs.json'
import { setEraClock, setExpansionPrefs } from '../src/shared/eraScope'
import { setMet } from '../src/shared/metInLog'
import { mobOutOfEra } from '../src/shared/mobEra'
import { buildSourceIndex, itemSourceOutOfEra, sourceItemKey } from '../src/shared/itemSources'
import { catalogDrops } from '../src/shared/planner/bisObtainable'
import { soleDroppers, type SoleDropItem, type SoleDropMob } from '../src/shared/planner/soleDroppers'
import { itemSellers, type SellerIndex } from '../src/shared/tradeskillMerchant'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { packItems, unpackItems } from '../src/shared/quests/questPackItems'
import { questConfirmedDrops, questListedDrops } from '../src/shared/quests/questDropWitness'
import { questItemSourceGroups } from '../src/shared/quests/questPageView'
import { questRankRows, questRowOutOfEra } from '../src/shared/quests/questSourceEra'
import type { ExpansionId } from '../src/shared/expansions'
import { capPerEra } from '../scripts/sources/questItemPack'
import type { MobEntry } from '../src/shared/mobTypes'
import type { QuestItemInfo } from '../src/shared/quests/types'

/** Dec 8, after the launch instant (14:00 UTC) in every zone. */
const DEC_8 = new Date(Date.UTC(2026, 11, 8, 18, 0, 0))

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
const launched = <T,>(fn: () => T): T => on(DEC_8, [], fn)
/** Kunark unticked in Preferences > Expansions: the classic scope, the only way back to it since the date flag came out. */
const unticked = <T,>(fn: () => T): T => on(DEC_8, ['kunark'], fn)

const MOBS = (mobsJson as unknown as { mobs: MobEntry[] }).mobs
const mob = (name: string): MobEntry => {
  const m = MOBS.find((x) => x.name === name)
  assert.ok(m, name)
  return m
}
const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const HOOF_INFO = (): QuestItemInfo => {
  const info = hydrateQuestPack(REAL).items['Rhino Hoof']
  assert.ok(info)
  return info
}
const RHINO = 'A Kunark rhino'
const VELIOUS = 'a barbarian mercenary'

test('the shipped pack: the Rhino Hoof rhino row carries its Kunark banner beside the build flag, and round-trips', () => {
  const info = HOOF_INFO()
  const rhino = info.sources.find((r) => r.from === RHINO)
  assert.deepEqual([rhino?.outOfEra, rhino?.eraTag], [true, 'Kunark'])
  const back = unpackItems(packItems({ h: info })).h
  assert.deepEqual(back?.sources.map((r) => r.eraTag), info.sources.map((r) => r.eraTag))
})

test('Rhino Hoof: with Kunark unticked the rhino is out; by default it is in, ranked first, and the Expansions box still holds', () => {
  const info = HOOF_INFO()
  const rhino = info.sources.find((r) => r.from === RHINO)
  assert.ok(rhino)
  const dropped = (): (string | undefined)[] => questItemSourceGroups(info).find((g) => g.kind === 'dropped')?.rows.map((r) => r.from) ?? []

  unticked(() => {
    assert.equal(questRowOutOfEra(rhino), true, 'Kunark unticked: classic')
    assert.deepEqual(dropped(), ['a thorny succulent', RHINO], 'out of era last')
    assert.deepEqual(questListedDrops(info).filter((r) => !questRowOutOfEra(r)).map((r) => r.from), ['a thorny succulent'])
  })

  launched(() => {
    assert.equal(questRowOutOfEra(rhino), false, 'Dec 8: the Kunark banner no longer overrules')
    assert.deepEqual(dropped(), [RHINO, 'a thorny succulent'], 'in era, confirmed first')
    assert.deepEqual(questListedDrops(info).map((r) => r.from), [RHINO, 'a thorny succulent'])
    assert.ok(questListedDrops(info).every((r) => !questRowOutOfEra(r)), 'both droppers in era')
    assert.deepEqual(questConfirmedDrops(info)?.map((r) => r.from), [RHINO])
  })
  on(DEC_8, ['kunark'], () => assert.equal(questRowOutOfEra(rhino), true, 'Kunark unticked: out again'))
})

test('Captain Rottgrime: out with Kunark unticked, in by default, on the catalog row and on every row copied off it', () => {
  const rott = mob('Captain Rottgrime')
  assert.deepEqual([rott.outOfEra, rott.eraTag], [true, 'Kunark'])
  const source = (buildSourceIndex(MOBS).get(sourceItemKey('Tears of Erollisi')) ?? []).find((s) => s.mob === 'Captain Rottgrime')
  assert.ok(source)
  assert.equal(source.eraTag, 'Kunark', 'the drop source carries the banner')
  const sellers: SellerIndex = new Map([['tears of erollisi', [rott]]])
  const sold = itemSellers(sellers, ['Tears of Erollisi'])[0]
  assert.equal(sold?.eraTag, 'Kunark', 'and so does a merchant row')

  unticked(() => {
    assert.equal(mobOutOfEra(rott), true)
    assert.equal(itemSourceOutOfEra(source), true)
    assert.equal(catalogDrops([source], true), undefined, 'era-only: no dropper left')
  })
  launched(() => {
    assert.equal(mobOutOfEra(rott), false)
    assert.equal(itemSourceOutOfEra(source), false)
    assert.ok(sold !== undefined && !itemSourceOutOfEra(sold))
    // his mob page since the 2026-12-09 delta (owner: right)
    assert.deepEqual(catalogDrops([source], true)?.dropZones, ["Karnor's Castle"])
  })
})

test('a Velious mob stays out after the Kunark launch, wherever its flag was copied', () => {
  const vel = mob(VELIOUS)
  assert.deepEqual([vel.outOfEra, vel.eraTag], [true, 'Velious'])
  const source = (buildSourceIndex([vel]).get(sourceItemKey(vel.drops?.[0] ?? '')) ?? [])[0]
  assert.ok(source)
  launched(() => {
    assert.equal(mobOutOfEra(vel), true)
    assert.equal(itemSourceOutOfEra(source), true)
    assert.equal(questRowOutOfEra({ from: vel.page, outOfEra: true, eraTag: 'Velious' }), true)
  })
})

test('one direction, and the log outranks: no banner flags an unflagged row; a met mob is in with Kunark unticked', () => {
  launched(() => {
    assert.equal(questRowOutOfEra({ from: 'a cave bat', eraTag: 'Velious' }), false, 'unflagged stays in')
    assert.equal(questRowOutOfEra({ from: 'a zone-flagged mob', outOfEra: true }), true, 'no banner: the flag stands')
  })
  try {
    setMet('mobs', ['a kunark rhino'])
    unticked(() => assert.equal(questRowOutOfEra({ from: RHINO, outOfEra: true, eraTag: 'Kunark' }), false, 'met in the log'))
  } finally {
    setMet('mobs', [])
  }
})

test('questRankRows: the build ranks on its raw flag; a reader re-ranks at today\'s era', () => {
  const rows = [
    { from: 'one-sided', witness: 'itemPage' as const },
    { from: 'kunark both', outOfEra: true as const, eraTag: 'Kunark', witness: 'both' as const },
    { from: 'velious both', outOfEra: true as const, eraTag: 'Velious', witness: 'both' as const }
  ]
  const raw = (r: { outOfEra?: true }): boolean => r.outOfEra === true
  unticked(() => assert.deepEqual(questRankRows(rows).map((r) => r.from), ['one-sided', 'kunark both', 'velious both']))
  launched(() => {
    assert.deepEqual(questRankRows(rows, raw).map((r) => r.from), ['one-sided', 'kunark both', 'velious both'], 'the build flag never moves')
    assert.deepEqual(questRankRows(rows).map((r) => r.from), ['kunark both', 'one-sided', 'velious both'])
  })
})

test('soleDroppers: a Kunark mob that alone drops a piece counts once Kunark is live; a Velious one never', () => {
  const item = (name: string, dropper: string): SoleDropItem => ({ name, slotted: true, crafted: false, gone: false, dropsFrom: [{ mob: dropper }] })
  const mobs: SoleDropMob[] = [
    { name: 'Kunark Lord', page: 'Kunark Lord', drops: ['Kunark Gem'], outOfEra: true, eraTag: 'Kunark' },
    { name: 'Velious Lord', page: 'Velious Lord', drops: ['Velious Gem'], outOfEra: true, eraTag: 'Velious' }
  ]
  const items = [item('Kunark Gem', 'Kunark Lord'), item('Velious Gem', 'Velious Lord')]
  unticked(() => assert.equal(soleDroppers(items, mobs).has('kunark lord'), false, 'classic: out of era, no sole dropper'))
  launched(() => {
    const set = soleDroppers(items, mobs)
    assert.equal(set.has('kunark lord'), true)
    assert.equal(set.has('velious lord'), false)
  })
})

test('the pack cut is per era: Amber keeps its Kunark dropper behind five classic ones, and it leads after launch', () => {
  // Before 2026-12-08 the flat cut kept Amber's five classic droppers and dropped A Skulking Brute (Kunark, both
  // witnesses), ranked last only because the build era is classic.
  const info = hydrateQuestPack(REAL).items.Amber
  assert.ok(info)
  const brute = info.sources.find((r) => r.from === 'A Skulking Brute')
  assert.deepEqual([brute?.outOfEra, brute?.eraTag, brute?.witness], [true, 'Kunark', 'both'])
  assert.equal(info.sources.filter((r) => r.kind === 'dropped' && r.outOfEra !== true).length, 5, 'the classic quota is full')
  unticked(() => assert.ok(brute !== undefined && questRowOutOfEra(brute), 'out with Kunark unticked'))
  launched(() => {
    assert.ok(!questRowOutOfEra(brute))
    assert.ok(questListedDrops(info).some((r) => r.from === 'A Skulking Brute'), 'in the Dropped by list')
    assert.ok(questConfirmedDrops(info)?.some((r) => r.from === 'A Skulking Brute'), 'a headline candidate')
  })
})

test('capPerEra: each era (in, each banner) gets its own quota, in the ranked order', () => {
  const r = (from: string, eraTag?: string) => (eraTag === undefined ? { from } : { from, outOfEra: true as const, eraTag })
  const rows = [r('c1'), r('c2'), r('c3'), r('k1', 'Kunark'), r('v1', 'Velious'), r('k2', 'Kunark'), r('k3', 'Kunark')]
  assert.deepEqual(capPerEra(rows, 2).map((x) => x.from), ['c1', 'c2', 'k1', 'v1', 'k2'])
})
