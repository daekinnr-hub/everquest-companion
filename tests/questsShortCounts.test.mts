// Never fewer of a quest item than the page asks (2026-12-16): a player sells what the app does not say to keep. A hand-in
// takes a copy of its own unless the page gives the item back (questCameBack.ts), two planned quests' step for one item
// keeps what each page hangs under it, and what a finished step used up is not asked again (questGraphNeeds.ts). The page
// cases are the shipped pack's.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { questCameBack } from '../src/shared/quests/questCameBack'
import { questCountKey } from '../src/shared/quests/questEvidence'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph } from '../src/shared/quests/questGraphTypes'
import { questNodeHave } from '../src/shared/quests/questHeld'
import { questPlanItemNeeds } from '../src/shared/quests/questLootWarn'
import { questNextAll, questsBefore } from '../src/shared/quests/questNextChain'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questCombineContainer, questWordedOtherWay } from '../src/shared/quests/questSameItem'
import { questGotCount, questStatedCount } from '../src/shared/quests/questStatedCount'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS, type QuestEvidence, type QuestProgressState, type QuestStep } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, input, step } from './questsGraphFixtures.mts'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const PACK = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>((questsJson.quests as QuestEntry[]).map((q) => [q.page, q]))

interface Opts {
  evidence?: Partial<QuestEvidence>
  progress?: QuestProgressState
  /** the ways not shown and the optional steps too (questGraphTrim.ts) */
  everyWay?: boolean
}

const graph = (pages: readonly string[], o: Opts = {}): QuestGraph =>
  buildQuestGraph({
    quests: pages.map((p) => must(CAT, p)),
    catalog: (p) => CAT.get(p),
    details: PACK.details,
    items: PACK.items,
    npcs: PACK.npcs,
    inPlan: new Set(pages.length > 1 ? pages : []),
    evidence: { ...EMPTY_QUEST_EVIDENCE, ...o.evidence },
    progress: o.progress ?? EMPTY_QUEST_PROGRESS,
    options: { countKey: questCountKey, everyWay: o.everyWay === true }
  })

/** What the Keep line and the Sell warnings read. */
const keeps = (pages: readonly string[], o: Opts = {}) => questPlanItemNeeds(graph(pages, o), pages, PACK.items, questCountKey)
const need = (item: string, ...pages: string[]): number => keeps(pages).get(questCountKey(item))?.need ?? 0

// ---- a hand-in takes a copy of its own --------------------------------------------------------------------------------

test('a reagent several hand-ins take is asked for every one of them', () => {
  assert.deepEqual(['Dufrenite', 'Crushed Dufrenite', 'Ground Dufrenite', 'Powdered Dufrenite', 'Terror Spines'].map((i) => need(i, 'Totemic Armor Quests')), [8, 2, 2, 2, 1])
  assert.deepEqual(['Star Ruby', 'Fire Emerald', 'Ruby', 'Sapphire'].map((i) => need(i, 'Scaled Mystic Armor Quests')), [2, 2, 2, 2])
  assert.deepEqual(['Star Ruby', 'Fire Emerald', 'ruby', 'sapphire'].map((i) => need(i, 'Dreadscale Armor')), [3, 2, 2, 3])
  assert.equal(need('a canine', 'Drolvarg Teeth'), 4, 'three, then the fourth, to the same captain')
  assert.equal(need('Kejek Spirit Powder', 'Spirit Aid'), 2)
  assert.equal(need('Sapphire', 'Trooper Scale Armor'), 3)
})

test('one copy shown around, handed back or offered to one of two is one copy', () => {
  assert.equal(need('Potion of Marr', 'Sentry Xyrin Quest'), 1)
  assert.equal(need('the message', 'Message Intercept'), 1, 'to either Sir Lucan or Raltur')
  assert.equal(need('Deathfist Slashed Belt', 'Deathfist Slashed Belts'), 2, 'the good version takes two, the evil one takes one')
  assert.equal(need('Burning Soul of the Pious', 'The Torrid Corruptor'), 1)
  assert.equal(need('Shiny Card', 'Series C Black Boxes'), 1, 'Lore: only one can be held')
  assert.equal(need('Thick Caustic Liquid', "Collier's Weapon Treatment"), 1, 'enough for a single treatment')
})

test('questCameBack: Lore comes back; what paid for something, or went to the same person again, does not', () => {
  const give = (npc: string, items: string[], receives?: string[]): QuestStep => step({ id: npc + items.join(), kind: 'give', text: 'Give', npc, gives: items.map((item) => ({ item })), ...(receives ? { receives } : {}) })
  const lore = () => ({ sources: [], flags: ['Lore Item'] })
  const plain = () => ({ sources: [], flags: [] })
  assert.equal(questCameBack(give('A', ['Seal'], ['Sack']), give('B', ['Seal']), 'Seal', lore), true)
  assert.equal(questCameBack(give('A', ['Gem'], ['Sack']), give('B', ['Gem']), 'Gem', plain), false)
  assert.equal(questCameBack(give('A', ['Gem']), give('A', ['Gem']), 'Gem', plain), false)
  assert.equal(questCameBack(give('A', ['Gem']), give('B', ['Gem']), 'Gem', plain), true)
  assert.equal(questCameBack(give('A', ['Gem', 'Boots']), give('B', ['Gem', 'Cloak']), 'Gem', plain), false)
})

interface Taker {
  s: QuestStep
  item: string
  n: number
}

/** Who takes each item in, in page order: every hand-in and combine, less those worded as another way. */
function takersOf(steps: readonly QuestStep[]): Map<string, Taker[]> {
  const out = new Map<string, Taker[]>()
  for (const s of steps.filter((x) => (x.kind === 'craft' || (x.gives?.length ?? 0) > 0) && !questWordedOtherWay(x.text))) {
    const given = new Set((s.gives ?? []).map((g) => g.item.toLowerCase()))
    for (const g of [...(s.gives ?? []), ...(s.needs ?? []).filter((x) => !given.has(x.item.toLowerCase()))]) {
      const key = questCountKey(g.item)
      out.set(key, [...(out.get(key) ?? []), { s, item: g.item, n: g.count ?? 1 }])
    }
  }
  return out
}

/** The copies a list of takers uses up: all they take, less the copy that came back or stayed a container. */
const copiesOf = (list: readonly Taker[]): number =>
  list.reduce((sum, t, i) => {
    const before = list.at(i - 1)
    const box = (x: Taker): boolean => questCombineContainer(x.s) === t.item.toLowerCase()
    const same = i > 0 && before !== undefined && (box(t) || box(before) || questCameBack(before.s, t.s, t.item, (n) => PACK.items[n]))
    return same ? sum : sum + t.n
  }, 0)

test('every quest, with every way and optional step drawn: an item is asked for as often as its steps take it, or the copies are the same one', () => {
  for (const q of CAT.values()) {
    const d = PACK.details[q.page]
    // a list of options asks the most one option takes (questCountsOptions.test.mts)
    if (d?.options === true) continue
    const asked = keeps([q.page], { everyWay: true })
    const rewards = new Set((q.rewards ?? []).map((r) => questCountKey(r.name)))
    for (const [key, list] of takersOf(d?.steps ?? [])) {
      const [have, copies] = [asked.get(key)?.need ?? 0, copiesOf(list)]
      assert.ok(rewards.has(key) || have >= copies, `${q.page}: ${list[0].item} asked ${String(have)}, its steps take ${String(copies)}`)
    }
  }
})

test('every quest: what is drawn with one way shown is asked for as often as with all of them, where nothing it feeds went', () => {
  for (const page of CAT.keys()) {
    const g = graph([page])
    if (g.full === undefined) continue
    const full = g.full
    const same = (key: string): boolean => {
      const [a, b] = [must(g.byKey, key), must(full.byKey, key)]
      return a.ways === undefined && a.parents.length === b.parents.length && a.parents.every((p, i) => p === b.parents[i] && must(g.byKey, p).kidCounts[must(g.byKey, p).kids.indexOf(key)] === must(full.byKey, p).kidCounts[must(full.byKey, p).kids.indexOf(key)] && same(p))
    }
    for (const n of g.nodes) if (same(n.key)) assert.deepEqual([n.need, n.yieldsNeed], [must(full.byKey, n.key).need, must(full.byKey, n.key).yieldsNeed], `${page}: ${n.key}`)
  }
})

// ---- what is asked too often ------------------------------------------------------------------------------------------

test('The Penance: one book, one bag, one hammer and one mortar; seven powders of eight bones', () => {
  const rows = keeps(['The Penance'])
  const n = (item: string): number => rows.get(questCountKey(item))?.need ?? 0
  assert.deepEqual(['Rites of Exoneration', 'Filled Penance Bag', 'Hammer of Exoneration', 'Grotesque Mortar and Pestle', 'Powdered Bone', 'Bone Fragment'].map(n), [1, 1, 1, 1, 7, 56])
})

test("Princess Lenya: the room key opens the door and is handed over at the end, one key", () => {
  assert.equal(need('Highkeep Royal Suite', 'Princess Lenya (Quest)'), 1)
})

test('a thing the page says to collect and then lists for the combine is one thing: the Beastlord Epic\'s two gems', () => {
  assert.equal(need('Gem of the Void', 'Beastlord Epic Quest'), 2)
})

// ---- two quests planned -----------------------------------------------------------------------------------------------

test('Ivy Etched Armor and Armor of Ro, in either order, keep the seven molds and the platinum bars', () => {
  const [ivy, ro] = ['Ivy Etched Armor Quests', 'Armor of Ro Quests']
  for (const pages of [[ivy, ro], [ro, ivy]]) {
    for (const piece of ['Boots', 'Bracer', 'Breastplate', 'Gauntlets', 'Greaves', 'Helm', 'Vambrace']) assert.equal(need(`Mold of Ro ${piece}`, ...pages), 1, `${piece} in ${pages.join(' + ')}`)
    assert.equal(need('Dark Cauldron', ...pages), 2)
    assert.equal(need('A Bar of Ronium', ...pages), 8, 'one for Ivy, seven for Ro')
    assert.equal(need('Enchanted Platinum Bar', ...pages), 16)
    assert.ok(need('Platinum Bar', ...pages) >= need('Platinum Bar', ivy))
  }
})

test("two quests' letters of one name: one handed in, the other reads held at its own count", () => {
  const quest = (name: string, from: string, to: string) =>
    [entry(name, { giver: from, rewards: [{ name: `${name} Prize` }] }), detailWith([
      step({ id: `${name}1`, kind: 'give', text: `Give fur to ${from}`, npc: from, gives: [{ item: `${name} Fur` }], receives: ['A Letter'] }),
      step({ id: `${name}2`, kind: 'give', text: `Give the letter to ${to}`, npc: to, gives: [{ item: 'A Letter' }], receives: [`${name} Prize`] })
    ])] as const
  const [a, b] = [quest('Ash', 'Ann', 'Bob'), quest('Birch', 'Cy', 'Dee')]
  const at = (handIns: QuestEvidence['handIns']): string[][] => {
    const g = buildQuestGraph(input([a[0], b[0]], { inPlan: new Set(['Ash', 'Birch']), details: { Ash: a[1], Birch: b[1] }, items: {}, evidence: { ...EMPTY_QUEST_EVIDENCE, held: { 'a letter': 1 }, handIns } }))
    const kept = questPlanItemNeeds(g, ['Ash', 'Birch'], {}, questCountKey).get('a letter')
    return [...g.nodes.filter((n) => n.item === 'A Letter').map((n) => [n.npc ?? '', n.state, questNodeHave(n)]).sort(), [String(kept?.have), String(kept?.need)]]
  }
  // one letter held and none handed in: nobody can tell whose it is
  assert.deepEqual(at([]), [['Ann', 'todo', '1 / 2'], ['Cy', 'todo', '1 / 2'], ['1', '2']])
  // Ash's letter is handed over: the one held is Birch's
  assert.deepEqual(at([{ ts: 5, npc: 'bob', item: 'A Letter', count: 1 }]), [['Ann', 'done', ''], ['Cy', 'held', '1 / 1'], ['1', '1']])
})

test('a later letter of the same name, held, is no proof that another quest\'s was handed over', () => {
  const pages = ["Cheslin's Illusion Cards", 'Steel Warrior Initiation']
  const cards = graph(pages, { evidence: { held: { 'a sealed letter': 1 } } }).nodes.find((n) => n.step?.page === pages[0] && n.item === 'A Sealed Letter')
  assert.deepEqual([cards?.state, cards?.have, cards?.sameItemNeed], ['todo', 1, 2])
})

// ---- what is left to keep -----------------------------------------------------------------------------------------------

test('a copy a finished step used up is not asked again, and one step needs only its own', () => {
  const steps = ['Ann', 'Bob', 'Cy'].map((npc) => step({ id: npc, kind: 'give', text: `Give a Gem to ${npc}`, npc, gives: [{ item: 'Gem' }], receives: [`Token ${npc}`] }))
  steps.push(step({ id: 'end', kind: 'give', text: 'Give the tokens to Dee', npc: 'Dee', gives: ['Ann', 'Bob', 'Cy'].map((n) => ({ item: `Token ${n}` })), receives: ['Prize'] }))
  const q = entry('Gems', { giver: 'Dee', rewards: [{ name: 'Prize' }] })
  const g = (held: number, done: string[] = []) => buildQuestGraph(input([q], { details: { Gems: detailWith(steps) }, items: {}, evidence: { ...EMPTY_QUEST_EVIDENCE, held: { gem: held } }, progress: { ...EMPTY_QUEST_PROGRESS, ticks: Object.fromEntries(done.map((d) => [`Gems|i:token ${d}`, true])) } }))
  const gem = (x: QuestGraph) => must(x.byKey, 'i:gem')
  assert.deepEqual([gem(g(1)).need, gem(g(1)).state], [3, 'todo'])
  assert.equal(must(g(1).byKey, 'i:token ann').state, 'ready', 'one gem is enough for Ann')
  const after = gem(g(2, ['ann']))
  assert.deepEqual([after.need, after.needLeft, after.state], [3, 2, 'held'])
  // an unticked gem is not held for anyone
  const undone = buildQuestGraph(input([q], { details: { Gems: detailWith(steps) }, items: {}, evidence: { ...EMPTY_QUEST_EVIDENCE, held: { gem: 1 } }, progress: { ...EMPTY_QUEST_PROGRESS, ticks: { 'Gems|i:gem': false } } }))
  assert.equal(must(undone.byKey, 'i:token ann').state, 'todo')
})

// ---- the page's own counts ----------------------------------------------------------------------------------------------

test('a line says how many: before the name or after it, never a figure that is part of something else', () => {
  assert.equal(questStatedCount('Loot four Yakman Parts from tizmaks', 'Yakman Parts'), 4)
  assert.equal(questStatedCount('Melatite x2 (dropped by clockworks)', 'Melatite'), 2)
  assert.equal(questStatedCount('Give 2 more Tumpy Tonics', 'Tumpy Tonics'), undefined)
  assert.equal(questStatedCount('hand Sentry Badain your Ring #9 Coldain Ring', 'Coldain Ring'), undefined)
  assert.equal(questStatedCount('Broom +4 A Broom', 'A Broom'), undefined)
  assert.equal(questGotCount({ kind: 'talk', item: 'Gem', text: 'receive 4 Gems' }), 1)
})

test('counts the page says with no hand-in carrying them are asked', () => {
  const asks: [string, string, number][] = [
    ['The Lost Map', 'Yakman Parts', 4],
    ['Darkforge Armor Quests', 'Melatite', 2],
    ["Captain Nalot's Triple Strength Rum", 'Fresh Chunk of Wooly Rhino', 4],
    ["Gharin's Note (good)", 'Crows Special Brew', 4],
    ['The Fishslayers', 'Piranha Tooth', 5],
    ['Shaman Skull Quests', "Iksar Skull with an 'X' (Caste)", 5],
    ['Shaman Skull Quests', 'Tiny Glowing Skull', 6],
    ['Warrior Pike Quests', 'Tattooed Sarnak Head', 4],
    ['Warrior Pike Quests', 'Froglok Bounder Javelin', 2],
    ['Bulthar Trunks', 'Bulthar Trunk', 2],
    ["Bvellos' Bounty", "Icepaw Kobold's Paw", 4],
    ['Militia Seals', "Pirate's Seal", 10],
    ['Crest of the Fauns Quest', 'Crystallized Sulfur', 4]
  ]
  for (const [page, item, n] of asks) assert.equal(need(item, page), n, `${page}: ${item}`)
})

test('no step of any quest is cut from its graph', () => {
  for (const page of CAT.keys()) assert.deepEqual(graph([page]).nodes.filter((n) => n.more?.reason === 'fanOut').map((n) => n.key), [], page)
})

// ---- Next ---------------------------------------------------------------------------------------------------------------

test('Next: a thing the page says to have along leads on; another item of the same name does not', () => {
  const next = (page: string): string[] => {
    const g = graph([page])
    const x = { sources: [must(CAT, page)], roots: g.questRoots, finals: g.questFinals, before: questsBefore(g), items: PACK.items, quests: [...CAT.values()], details: PACK.details, byPage: CAT, skip: new Set<string>(), outOfEra: () => false }
    return questNextAll(x).map((l) => l.page)
  }
  for (const page of ['Key to Charasis Quest', 'Leatherfoot Raiders']) assert.ok(next(page).includes('The Spirit of Garzicor'), page)
  for (const page of ['Bulthar Trunks', 'Ulthork Tusks Quest']) assert.ok(next(page).includes('Crest of the Fauns Quest'), page)
  assert.ok(!next("Shakey the Scarecrow's Head").includes("Merona's Brother"))
  assert.ok(next('Mining Caps').includes('Zombie Flesh Quest'), 'a reward a piece gives beside its first')
})
