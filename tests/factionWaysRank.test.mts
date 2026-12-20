// The Ways ranking (shared/factionWays.ts `byBestWay`), owner 2026-12-07 on Merchants of Rivervale: a quest whose
// turn-in items are all merchant-buyable ranks above every drop or kill ("Anything that's 100% merchant purchasable
// is always going to be the easiest way"), and inside each group the way that costs factions you care about less
// comes first ("we want to minimize faction loss also"). Also factionBuy.ts `itemBuy` (what makes an item buyable)
// and the effort estimate's buy path (factionRepeatEffort.ts).

import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { factionWays, lossWords, questBuy, runLoss, type WayKillIn, type WayQuestIn, type WayRank } from '../src/shared/factionWays'
import { careReader } from '../src/shared/factionKills'
import { factionPicks, plainWikiText, wikiPickFor } from '../src/shared/factionWikiPicks'
import { itemBuy } from '../src/renderer/src/features/factions/factionBuy'
import { effortHowWords, turnInEffort } from '../src/renderer/src/features/factions/factionRepeatEffort'
import type { FactionQuestRef } from '../src/renderer/src/features/factions/factionQuests'
import type { BoughtRow } from '../src/shared/crafting'

const MOR = 'Merchants of Rivervale'
const DUMP = [
  { name: MOR, key: 'merchants of rivervale', standing: 880 },
  { name: 'Carson McCabe', key: 'carson mccabe', standing: 100 },
  { name: 'Circle of Unseen Hands', key: 'circle of unseen hands', standing: -1900 },
  { name: 'Coalition of Tradefolk Underground', key: 'coalition of tradefolk underground', standing: 0 },
  { name: 'DeepPockets', key: 'deeppockets', standing: 50 },
  { name: 'Guards of Qeynos', key: 'guards of qeynos', standing: 300 }
]
const care = careReader(DUMP, new Set())

// The owner's screenshot: "+5 Bandages for Honeybugger" (Joogl Honeybugger, Misty Thicket, turn in Bandages).
const BANDAGES: WayQuestIn = {
  name: 'Bandages for Honeybugger',
  page: 'Bandages for Honeybugger',
  giver: 'Joogl Honeybugger',
  startZone: 'Misty Thicket',
  amount: 5,
  repeatable: true,
  items: ['Bandages'],
  hits: [{ name: MOR, key: 'merchants of rivervale', up: true, amount: 5 }]
}
// The same turn-in with one item no merchant sells.
const BANDAGES_AND_FANG: WayQuestIn = { ...BANDAGES, name: 'Bandages and a Fang', page: 'Bandages and a Fang', items: ['Bandages', 'Wolf Fang'] }
const sells = (item: string): { merchant: string } | null => (item === 'Bandages' ? { merchant: 'Kizzie Mintopp' } : null)

// "Bouncer Bigboot, 224 kills" (+5 each over 1,120 points), and Bouncer Bogglebin's four -30 losses.
const BIGBOOT: WayKillIn = { mob: 'Bouncer Bigboot', page: 'Bouncer Bigboot', zone: 'Rivervale', gain: '+5', gainRank: 5, sides: [] }
const BOGGLEBIN: WayKillIn = {
  mob: 'Bouncer Bogglebin',
  page: 'Bouncer Bogglebin',
  gain: '+10',
  gainRank: 10,
  sides: ['Carson McCabe', 'Circle of Unseen Hands', 'Coalition of Tradefolk Underground', 'DeepPockets'].map((f) => ({
    faction: f,
    key: f.toLowerCase(),
    words: '−30',
    tone: 'loss' as const,
    span: { lo: -30, hi: -30 }
  }))
}
const toMax = 1120

test('a quest whose turn-in items are all buyable beats a 224-kill mob', () => {
  const rank: WayRank = { buyOf: sells, care }
  const ways = factionWays({ faction: MOR, toMax, quests: [BANDAGES], kills: [BIGBOOT], rank })
  assert.deepEqual(ways.map((w) => w.name), ['Bandages for Honeybugger', 'Bouncer Bigboot'])
  assert.deepEqual(ways[0].buy, { at: 'Kizzie Mintopp' })
  assert.equal(ways[0].repeats, 224)
  // without the buy rule the two tie on repeats and the name decides: the rule is what moved it
  assert.equal(factionWays({ faction: MOR, toMax, quests: [BANDAGES], kills: [BIGBOOT] })[0].name, 'Bandages for Honeybugger')
  const fewer: WayKillIn = { ...BIGBOOT, gain: '+20', gainRank: 20 }
  assert.equal(factionWays({ faction: MOR, toMax, quests: [BANDAGES], kills: [fewer], rank })[0].name, 'Bandages for Honeybugger', 'even against fewer kills')
  assert.equal(factionWays({ faction: MOR, toMax, quests: [BANDAGES], kills: [fewer] })[0].name, 'Bouncer Bigboot', 'fewer kills win without it')
})

test('a quest with one item no merchant sells gets no boost', () => {
  const fewer: WayKillIn = { ...BIGBOOT, gain: '+20', gainRank: 20 }
  const ways = factionWays({ faction: MOR, toMax, quests: [BANDAGES_AND_FANG], kills: [fewer], rank: { buyOf: sells, care } })
  assert.equal(ways[0].name, 'Bouncer Bigboot')
  assert.equal(ways[1].buy, undefined)
  assert.equal(questBuy([], 1, sells), undefined, 'no items listed: not buyable')
  assert.deepEqual(questBuy(['Bandages'], 4, () => ({ merchant: 'Kizzie Mintopp', unit: 10 })), { at: 'Kizzie Mintopp', copper: 40 })
})

test('a no-loss way beats a kill that loses four factions, whatever the repeats', () => {
  const ways = factionWays({ faction: MOR, toMax, quests: [], kills: [BOGGLEBIN, BIGBOOT], rank: { care } })
  assert.deepEqual(ways.map((w) => w.name), ['Bouncer Bigboot', 'Bouncer Bogglebin'])
  // 112 kills x 30 on each cared-about faction, each capped at its room above -2000; Circle of Unseen Hands (-1900) has 100
  assert.deepEqual(ways[1].loss, { points: 2100 + 100 + 2000 + 2050, factions: 4 })
  assert.equal(lossWords(ways[1].loss!), '−6,250 on 4 factions')
  // with no care reader the loss rule is off and the fewer kills win
  assert.equal(factionWays({ faction: MOR, toMax, quests: [], kills: [BOGGLEBIN, BIGBOOT] })[0].name, 'Bouncer Bogglebin')
})

test('a loss on an Ignored faction, or one not in the export, or at the floor, does not count against a way', () => {
  const ignored = careReader(DUMP, new Set(['carson mccabe', 'circle of unseen hands', 'coalition of tradefolk underground', 'deeppockets']))
  const ways = factionWays({ faction: MOR, toMax, quests: [], kills: [BIGBOOT, BOGGLEBIN], rank: { care: ignored } })
  assert.equal(ways[0].name, 'Bouncer Bogglebin', 'fewer kills win once its losses are Ignored')
  assert.equal(ways[0].loss, undefined)
  const floor = careReader([{ name: 'DeepPockets', key: 'deeppockets', standing: -2000 }], new Set())
  assert.equal(runLoss([{ faction: 'DeepPockets', per: 30 }, { faction: 'Nobody', per: 5 }], 10, floor), undefined)
})

test('inside the buyable group a no-loss quest beats one that costs a faction, then the smaller loss wins', () => {
  const costly: WayQuestIn = { ...BANDAGES, name: 'Bandages, but the guards mind', page: 'x', amount: 10, hits: [...BANDAGES.hits.map((h) => ({ ...h, amount: 10 })), { name: 'Guards of Qeynos', key: 'guards of qeynos', up: false, amount: -1 }] }
  const ways = factionWays({ faction: MOR, toMax, quests: [costly, BANDAGES], kills: [BIGBOOT], rank: { buyOf: sells, care } })
  assert.deepEqual(ways.map((w) => w.name), ['Bandages for Honeybugger', 'Bandages, but the guards mind', 'Bouncer Bigboot'])
  assert.deepEqual(ways[1].loss, { points: 112, factions: 1 })
  const unknown = runLoss([{ faction: 'Guards of Qeynos' }], 10, care)
  assert.deepEqual(unknown, { points: 0, factions: 1, unknown: true })
  assert.equal(lossWords(unknown!), 'a loss on 1 faction')
})

const paid = (over: Partial<BoughtRow> = {}): BoughtRow => ({ item: 'Bandages', qty: 20, copper: 200, lastQty: 20, lastCopper: 200, merchant: 'Kizzie Mintopp', ts: 1, ...over })

test('an item is buyable from the log, an in-era wiki seller, or a recipe that says Bought; else not', () => {
  const none = (): null => null
  assert.deepEqual(itemBuy({ marks: undefined, paid: paid(), eraOnly: true, mobOf: none }), { merchant: 'Kizzie Mintopp', unit: 10 })
  assert.deepEqual(itemBuy({ marks: { soldBy: [{ vendor: 'Mogan Delfin', zone: 'Rivervale' }] }, paid: undefined, eraOnly: false, mobOf: none }), { merchant: 'Mogan Delfin' })
  assert.deepEqual(itemBuy({ marks: { bought: true }, paid: undefined, eraOnly: true, mobOf: none }), {})
  assert.equal(itemBuy({ marks: {}, paid: undefined, eraOnly: true, mobOf: none }), null)
  // an out-of-era merchant (its own mob page out of era) is no seller under the era setting
  const outMob = { name: 'Velious Vendor', page: 'Velious Vendor', outOfEra: true }
  const rows = [{ vendor: 'Velious Vendor', zone: 'Thurgadin' }]
  assert.equal(itemBuy({ marks: { soldBy: rows }, paid: undefined, eraOnly: true, mobOf: () => outMob }), null)
  assert.deepEqual(itemBuy({ marks: { soldBy: rows }, paid: undefined, eraOnly: false, mobOf: () => outMob }), { merchant: 'Velious Vendor' })
})

test('the effort of a buyable turn-in is the buy-and-hand-in time, never the drop farming', () => {
  const ref: FactionQuestRef = { name: BANDAGES.name, page: BANDAGES.page, giver: 'Joogl Honeybugger', items: ['Bandages'], rewards: [], amount: 5, repeatable: true, hits: [] }
  const rate = (): { drops: number; kills: number; from: string } => ({ drops: 11, kills: 1000, from: 'a cracked skeleton' })
  const dropped = turnInEffort(ref, 'merchants of rivervale', [], rate)
  assert.ok(dropped !== undefined && dropped.minutes > 90, 'by the drop rate: ~91 min a turn-in')
  const bought = turnInEffort(ref, 'merchants of rivervale', [], { rateOf: rate, buyOf: sells })
  assert.ok(bought !== undefined && bought.minutes < 1)
  assert.equal(effortHowWords(bought), 'buy Bandages at Kizzie Mintopp · hand in to Joogl Honeybugger · no kills')
})

// The wiki's own pick (owner, 2026-12-07: "if any wiki information points to a specific one, we should use that"),
// read from the committed page cache: The Dead's faction page names Messages For Neriak.

const cached = (pageid: number): string => readFileSync(new URL(`../scripts/sources/cache/pages/page-${String(pageid)}.wikitext`, import.meta.url), 'utf8')

test('the wiki pick is read off a real faction page: The Dead names Messages For Neriak', () => {
  const picks = factionPicks('The Dead', cached(37843))
  assert.equal(picks.length, 1, 'the "can be farmed" sentence is no pick, the "fastest way" one is')
  assert.equal(picks[0].faction, 'The Dead')
  assert.deepEqual(picks[0].links, ['Messages For Neriak'])
  assert.match(picks[0].line, /^The fastest way to raise this is to do the quest: Messages For Neriak/)
  assert.doesNotMatch(picks[0].line, /\[\[|'''/)
  assert.deepEqual(factionPicks('Not a faction page', 'The fastest way is [[Somewhere]].'), [])
  assert.equal(plainWikiText("a [[Page|label]] and '''bold''' <s>gone</s> [[Plain]]"), 'a label and bold Plain')
})

test('the wiki pick ranks first, above a buyable way; a faction with no advice keeps its order', () => {
  const picks = factionPicks('The Dead', cached(37843))
  const messages: WayQuestIn = { name: 'Messages For Neriak', page: 'Messages For Neriak', amount: 10, repeatable: true, items: ['Note'], hits: [{ name: 'The Dead', key: 'the dead', up: true, amount: 10 }] }
  const bought: WayQuestIn = { ...BANDAGES, name: 'Bought errand', page: 'Bought errand', amount: 20, hits: [{ name: 'The Dead', key: 'the dead', up: true, amount: 20 }] }
  const ways = factionWays({ faction: 'The Dead', toMax: 2000, quests: [bought, messages], kills: [], rank: { buyOf: sells, care, picks } })
  assert.deepEqual(ways.map((w) => w.name), ['Messages For Neriak', 'Bought errand'])
  assert.match(ways[0].wikiPick ?? '', /fastest way/)
  const elsewhere = factionWays({ faction: MOR, toMax, quests: [BANDAGES], kills: [BIGBOOT], rank: { buyOf: sells, care, picks } })
  assert.equal(elsewhere.every((w) => w.wikiPick === undefined), true)
  assert.equal(wikiPickFor(picks, 'the dead', { page: 'Messages For Neriak', name: 'x' })?.faction, 'The Dead')
})

test('the committed pick table is what the page cache gives (re-run scripts/gen-faction-wiki-picks.mts after a delta)', () => {
  const table = JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/factionWikiPicks.json', import.meta.url), 'utf8')) as { picks: { faction: string; links: string[] }[] }
  const dead = table.picks.find((p) => p.faction === 'The Dead')
  assert.deepEqual(dead?.links, factionPicks('The Dead', cached(37843))[0].links)
  assert.ok(table.picks.some((p) => p.faction === 'Karana Residents' && p.links.includes('Blackburrow Stout Shipment')))
})
