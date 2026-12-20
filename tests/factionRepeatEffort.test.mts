// A raise's effort and the ranking it drives (factionRepeatEffort.ts, factionRepeatRank.ts `rankRaises`). Owner,
// 2026-12-06, on the Eldritch Collective list (Series C Black Boxes below Minotaur Horns): "our factions should report
// this as best as it's easier than camping minos...". Made-up quests, then the real catalog's two.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFactionWorkIndex, type FactionQuestRef } from '../src/renderer/src/features/factions/factionQuests'
import { rankRaises } from '../src/renderer/src/features/factions/factionRepeatRank'
import {
  DIALOGUE_MIN,
  effortCostWords,
  effortHowWords,
  itemRateKey,
  itemRates,
  turnInEffort,
  wantedItems,
  type ItemRate
} from '../src/renderer/src/features/factions/factionRepeatEffort'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import detailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import type { QuestStep } from '../src/shared/quests/types'
import type { QuestData } from '../src/shared/types'

const ref = (name: string, items: string[], amount: number, extra: Partial<FactionQuestRef> = {}): FactionQuestRef => ({
  name,
  page: name,
  items,
  rewards: [],
  hits: [{ name: 'F', key: 'f', up: true, amount }],
  amount,
  ...extra
})
const st = (s: Partial<QuestStep> & Pick<QuestStep, 'kind' | 'text'>): QuestStep => ({ id: s.text, order: 0, ...s })
const giveF = (npc: string, item: string, amount: number, count?: number): QuestStep =>
  st({ kind: 'give', text: `Give ${item} to ${npc}`, npc, gives: [{ item, ...(count === undefined ? {} : { count }) }], factions: [{ faction: 'F', up: true, amount }] })
const noRates = (): ItemRate | undefined => undefined

test('an item a say line hands out is near free: the dialogue loop', () => {
  const steps = [st({ kind: 'talk', text: 'Say it', npc: 'Gnome', say: 'I am a new warrior', receives: ['Card'] }), giveF('Clockwork', 'Card', 5)]
  const e = turnInEffort(ref('Loop', ['Card'], 5), 'f', steps, noRates)
  assert.ok(e)
  assert.equal(e.gain, 5)
  assert.equal(e.minutes, DIALOGUE_MIN)
  assert.equal(e.to, 'Clockwork')
  assert.equal(effortCostWords(e), 'under a minute per +5')
  assert.equal(effortHowWords(e), "say 'I am a new warrior' to Gnome for Card · hand in to Clockwork · no kills")
})

test('a drop costs count ÷ chance kills, from the player\'s own drops and kills', () => {
  const steps = [giveF('Larkon', 'Horn', 20, 2)]
  const rate: ItemRate = { drops: 22, kills: 281, from: 'a minotaur slaver' }
  const e = turnInEffort(ref('Horns', ['Horn'], 20), 'f', steps, (i) => (itemRateKey(i) === 'horn' ? rate : undefined))
  assert.ok(e)
  assert.ok(Math.abs(e.minutes - 2 / (22 / 281)) < 1e-9)
  assert.equal(effortCostWords(e), '~26 min per +20')
  assert.match(effortHowWords(e), /^Horn drops 7\.8% from a minotaur slaver \(your log\)/)
})

test('too few kills, an unknown source, or more work on a dialogue item: no estimate', () => {
  const steps = [giveF('Larkon', 'Horn', 20)]
  assert.equal(turnInEffort(ref('Horns', ['Horn'], 20), 'f', steps, () => ({ drops: 1, kills: 5 })), undefined)
  assert.equal(turnInEffort(ref('Horns', ['Horn'], 20), 'f', steps, noRates), undefined)
  // Air Tight Box: the box comes from a say line, but must be filled by a combine before the turn-in
  const box = [
    st({ kind: 'talk', text: "Say 'Larkon sent me'", npc: 'Fodin', say: 'Larkon sent me', receives: ['Air Tight Box'] }),
    st({ kind: 'loot', text: 'Combine 10 Infected Rat Livers in the Air Tight Box' }),
    giveF('Larkon', 'Air Tight Box', 10)
  ]
  assert.equal(turnInEffort(ref('Box', ['Air Tight Box'], 10), 'f', box, noRates), undefined)
})

test('a buy step prices its item as bought', () => {
  const steps = [st({ kind: 'buy', text: 'Buy an Ale', needs: [{ item: 'Ale' }] }), giveF('Barkeep', 'Ale', 5, 4)]
  const e = turnInEffort(ref('Ales', ['Ale'], 5), 'f', steps, noRates)
  assert.ok(e)
  assert.equal(e.sources[0]?.kind, 'bought')
  assert.match(effortHowWords(e), /buy Ale.*no kills/)
})

test('ranking: held-now first, then known effort by faction a minute, the rest in their order', () => {
  const grind = ref('Grind', ['Horn'], 20)
  const loop = ref('Loop', ['Card'], 5)
  const unknown = ref('Unknown', ['Mystery'], 50)
  const efforts = new Map<FactionQuestRef, ReturnType<typeof turnInEffort>>([
    [grind, { gain: 20, minutes: 25, perMinute: 0.8, sources: [] }],
    [loop, { gain: 5, minutes: 0.11, perMinute: 45, sources: [] }]
  ])
  const order = rankRaises([unknown, grind, loop], 'f', () => 0, (r) => efforts.get(r))
  assert.deepEqual(order.map((r) => r.name), ['Loop', 'Grind', 'Unknown'])
  // no effort source: the old order stands
  assert.deepEqual(rankRaises([unknown, grind, loop], 'f', () => 0).map((r) => r.name), ['Unknown', 'Grind', 'Loop'])
})

test('itemRates pools drops over the kills of the mobs that dropped the item; +N copies count as the item', () => {
  const loot = [
    { item: 'Horn', source: 'a slaver' },
    { item: 'Horn +4', source: 'a slaver' },
    { item: 'Horn', source: 'a guard' },
    { item: 'Horn', source: 'nobody killed' },
    { item: 'Other', source: 'a slaver' }
  ]
  const kills: Record<string, number> = { 'a slaver': 40, 'a guard': 10 }
  const rates = itemRates(new Set(['horn']), loot, (m) => kills[m])
  assert.deepEqual(rates.get('horn'), { drops: 3, kills: 50, from: 'a slaver' })
})

test("the real catalog: Series C Black Boxes outranks Minotaur Horns for Eldritch Collective", () => {
  const details = ((detailsJson as { details?: unknown }).details ?? detailsJson) as Record<string, { steps?: QuestStep[] }>
  const stepsOf = (page: string): QuestStep[] | undefined => details[page]?.steps
  const work = buildFactionWorkIndex((questsJson as QuestData).quests).get('eldritch collective')
  assert.ok(work)
  const raise = work.raise
  // the owner's log, Aug 12 to Dec 6: 22 Minotaur Horns from 281 minotaur slaver kills
  const rates = itemRates(wantedItems(raise, stepsOf), [...Array.from({ length: 22 }, () => ({ item: 'Minotaur Horn', source: 'a minotaur slaver' }))], (m) =>
    m === 'a minotaur slaver' ? 281 : undefined
  )
  const effortOf = (r: FactionQuestRef): ReturnType<typeof turnInEffort> => turnInEffort(r, 'eldritch collective', stepsOf(r.page), (i) => rates.get(itemRateKey(i)))
  const before = rankRaises(raise, 'eldritch collective', () => 0).map((r) => r.name)
  assert.ok(before.indexOf('Minotaur Horns') < before.indexOf('Series C Black Boxes'), 'by payout the +20 horns led')
  const after = rankRaises(raise, 'eldritch collective', () => 0, effortOf).map((r) => r.name)
  // The relation the test names, not the head of the list: by effort the boxes (a dialogue loop, no kills) outrank the
  // horns. What else ranks among them moves with the catalog (Tergon's Spellbook Quest has led since its page's
  // 2026-12-11 review gave its steps the page's amounts).
  assert.ok(after.includes('Series C Black Boxes') && after.includes('Minotaur Horns'), after.slice(0, 5).join(', '))
  assert.ok(after.indexOf('Series C Black Boxes') < after.indexOf('Minotaur Horns'), 'by effort the boxes outrank the horns')
  const boxes = raise.find((r) => r.name === 'Series C Black Boxes')
  assert.ok(boxes)
  const e = effortOf(boxes)
  assert.ok(e)
  assert.match(effortHowWords(e), /say 'I am a new warrior' to Manik Compolten for Shiny Card/)
  assert.match(effortHowWords(e), /no kills/)
})
