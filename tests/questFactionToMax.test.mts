// "To max <faction>" on a turn-in step (owner 2026-12-07, the mockup's view A): the turn-ins to max, the items,
// what the run does to the other factions the step moves, and the switch from the page's +N to the logged hit.
// The numbers are the owner's: Keepers of the Art at -60 with +5 a Bat Wing turn-in (4 wings) gives 412 and 1,648.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ordinal, questFactionToMax, questLoggedHits, questToMaxSides, toMaxCostWords, toMaxDryLine, toMaxDryNote, toMaxHeadline, toMaxOnTheWay, toMaxPerNote, toMaxOnceLine, questRepeatsForFaction, type ToMaxInput } from '../src/shared/quests/questFactionToMax'
import { questCountKey } from '../src/shared/quests/questEvidence'

const BAT: ToMaxInput = {
  raises: [
    { faction: 'Keepers of the Art', amount: 5, row: { standing: -60, cap: 2000 } },
    { faction: 'King Tearis Thex', amount: 5, row: { standing: 2000, cap: 2000 } },
    { faction: 'Faydarks Champions', amount: 5, row: { standing: 1996, cap: 2000 } }
  ],
  lowers: [{ faction: 'The Dead', amount: -1, row: { standing: 35, cap: 2000 } }],
  gives: [{ item: 'Bat Wing', count: 4 }]
}

test("the owner's Bat Wing: 412 turn-ins, 1,648 Bat Wing, The Dead 35 -> -377, Faydarks maxes on the 1st", () => {
  const p = questFactionToMax(BAT)
  assert.ok(p !== null)
  assert.equal(p.faction, 'Keepers of the Art')
  assert.equal(p.turnIns, 412)
  assert.deepEqual(p.items, [{ item: 'Bat Wing', count: 1648 }])
  assert.equal(p.perFrom, 'page')
  assert.equal(toMaxHeadline(p), '412 turn-ins · 1,648 Bat Wing')
  assert.equal(toMaxOnTheWay(p), 'On the way: The Dead goes 35 → -377 · King Tearis Thex already max · Faydarks Champions maxes on the 1st')
})

test('ceil, the export cap (not 2000), the floor at -2000, and the furthest from max chosen', () => {
  // 2060 / 7 = 294.3 -> 295
  assert.equal(questFactionToMax({ ...BAT, raises: [{ faction: 'A', amount: 7, row: { standing: -60, cap: 2000 } }] })?.turnIns, 295)
  // a faction whose own cap is 1500
  assert.equal(questFactionToMax({ ...BAT, raises: [{ faction: 'A', amount: 5, row: { standing: 1000, cap: 1500 } }] })?.turnIns, 100)
  // the lower stops at the floor
  const deep = questFactionToMax({ ...BAT, lowers: [{ faction: 'The Dead', amount: -10, row: { standing: -1500, cap: 2000 } }] })
  assert.deepEqual(deep?.lowers, [{ faction: 'The Dead', from: -1500, to: -2000 }])
  assert.match(toMaxOnTheWay(deep ?? BAT as never), /The Dead goes -1,500 → min/)
  // two raises below max: the one needing more turn-ins is the box; the other maxes on the way
  const two = questFactionToMax({ ...BAT, raises: [{ faction: 'Near', amount: 5, row: { standing: 1900, cap: 2000 } }, { faction: 'Far', amount: 5, row: { standing: 0, cap: 2000 } }] })
  assert.equal(two?.faction, 'Far')
  assert.deepEqual(two?.raises, [{ faction: 'Near', maxesOn: 20 }])
  // the slower gain is the longer run, so it is the box; the faster one maxes on the 400th
  const slow = questFactionToMax({ ...BAT, raises: [{ faction: 'Far', amount: 5, row: { standing: 0, cap: 2000 } }, { faction: 'Slow', amount: 1, row: { standing: 0, cap: 2000 } }] })
  assert.equal(slow?.faction, 'Slow')
  assert.deepEqual(slow?.raises, [{ faction: 'Far', maxesOn: 400 }])
  // a raise with an unknown standing says the run's whole change
  const blind = questFactionToMax({ ...BAT, raises: [{ faction: 'Far', amount: 5, row: { standing: 0, cap: 2000 } }, { faction: 'Blind', amount: 2 }] })
  assert.deepEqual(blind?.raises, [{ faction: 'Blind', total: 800 }])
})

test('nothing to work out: every raise maxed, no standing, or no stated gain', () => {
  assert.equal(questFactionToMax({ ...BAT, raises: [BAT.raises[1]!] }), null)
  assert.equal(questFactionToMax({ ...BAT, raises: [{ faction: 'A', amount: 5 }] }), null)
  assert.equal(questFactionToMax({ ...BAT, raises: [{ faction: 'A', row: { standing: 0, cap: 2000 } }] }), null)
})

test('the other factions with no standing or no stated amount still say what they can', () => {
  const p = questFactionToMax({ ...BAT, lowers: [{ faction: 'The Dead', amount: -1 }, { faction: 'Mystery' }] })
  assert.equal(toMaxOnTheWay({ lowers: p?.lowers ?? [], raises: [] }), 'On the way: The Dead -412 (your standing is not in your export) · Mystery lowered by an amount the page does not state')
})

test("the logged hit replaces the page's +N, matched past spelling; a cap line (no amount) does not", () => {
  const logged = { ts: 5, factions: [{ faction: 'KeepersoftheArt', up: true, amount: 10 }, { faction: 'The Dead', up: false, amount: -2 }, { faction: 'Faydarks Champions', up: true }] }
  const p = questFactionToMax({ ...BAT, logged })
  assert.equal(p?.per, 10)
  assert.equal(p?.perFrom, 'log')
  assert.equal(p?.turnIns, 206)
  assert.deepEqual(p?.lowers, [{ faction: 'The Dead', from: 35, to: -377 }])
  assert.deepEqual(p?.raises.find((r) => r.faction === 'Faydarks Champions'), { faction: 'Faydarks Champions', maxesOn: 1 })
  assert.equal(toMaxPerNote(p!, () => 'Dec 6 20:12'), 'Counts +10 a turn-in: the hit your log showed for this hand-in (Dec 6 20:12).')
  assert.match(toMaxPerNote(questFactionToMax(BAT)!, () => ''), /^Counts the page's \+5 a turn-in\. Once your log shows/)
})

test("questLoggedHits: the newest trade to the step's NPC that took its item and printed a faction line", () => {
  const f = (amount: number) => [{ faction: 'Keepers of the Art', up: true, amount }]
  const handIns = [
    { ts: 1, npc: 'niola impholder', item: 'Bat Wing', count: 4, factions: f(5) },
    { ts: 3, npc: 'niola impholder', item: 'Bat Wing', count: 4, factions: f(6) },
    { ts: 4, npc: 'someone else', item: 'Bat Wing', count: 4, factions: f(9) },
    { ts: 5, npc: 'niola impholder', item: 'Fire Beetle Eye', count: 1, factions: f(9) },
    { ts: 6, npc: 'niola impholder', item: 'Bat Wing', count: 4 }
  ]
  const step = { npc: 'Niola Impholder', gives: [{ item: 'Bat Wing', count: 4 }] }
  // ts 6 took the whole step and printed nothing: newer than the hit, so it rides along as dryAt
  assert.deepEqual(questLoggedHits(handIns, step, questCountKey), { ts: 3, factions: f(6), hits: 2, dryAt: 6 })
  assert.deepEqual(questLoggedHits(handIns.slice(0, 4), step, questCountKey), { ts: 3, factions: f(6), hits: 2 })
  assert.equal(questLoggedHits([], step, questCountKey), undefined)
  assert.equal(questLoggedHits(handIns, { gives: step.gives }, questCountKey), undefined)
})

test('the cost from the newest price paid, and ordinals', () => {
  assert.equal(toMaxCostWords(1648, { lastQty: 100, lastCopper: 1000, merchant: 'Katha Firespinner' }), 'About 16.5 pp at Katha Firespinner (your last buy: 100 for 1 pp)')
  assert.equal(toMaxCostWords(1000, { lastQty: 1, lastCopper: 500, merchant: 'X' }), 'About 500 pp at X (your last buy: 1 for 0.5 pp)')
  assert.equal(toMaxCostWords(5, { lastQty: 0, lastCopper: 0, merchant: 'X' }), '')
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111, 412].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th', '412th'])
})

test("questToMaxSides: the step's changes split, each joined to the export's row past spelling", () => {
  const rows = [
    { name: 'Keepers of the Art', standing: -60, cap: 2000, drift: 0, exact: true, label: 'apprehensive' },
    { name: 'The Dead', standing: 35, cap: 2000, drift: 0, exact: true, label: 'indifferent' }
  ]
  const s = questToMaxSides([{ faction: 'KeepersoftheArt', up: true, amount: 5 }, { faction: 'Dead', up: false, amount: -1 }, { faction: 'Nobody', up: true }], rows)
  assert.deepEqual(s.raises.map((r) => [r.faction, r.row?.standing]), [['KeepersoftheArt', -60], ['Nobody', undefined]])
  assert.deepEqual(s.lowers.map((r) => [r.faction, r.amount, r.row?.standing]), [['Dead', -1, 35]])
  assert.equal(questFactionToMax({ ...s, gives: [{ item: 'Bat Wing', count: 4 }] })?.turnIns, 412)
})

// The owner's log, 2026-12-08, Shaman Epic (eqlog_Drywrought_oggok.txt): "You offered 1 Tiny Gem to Bondl Felligan."
// at 19:49:12, then "Your faction standing with Truespirit has been adjusted by 100."; the same at 19:58:53 and no
// faction line. Owner: "also we can't get faction from this again, 2nd time no faction".
const GEM_STEP = { npc: 'Bondl Felligan', gives: [{ item: 'Tiny Gem', count: 1 }] }
const AT_1949 = new Date(2026, 11, 8, 19, 49, 12).getTime()
const AT_1958 = new Date(2026, 11, 8, 19, 58, 53).getTime()
const TRUESPIRIT = [{ faction: 'Truespirit', up: true, amount: 100 }]
const GEMS = [
  { ts: AT_1949, npc: 'bondl felligan', item: 'Tiny Gem', count: 1, factions: TRUESPIRIT },
  { ts: AT_1958, npc: 'bondl felligan', item: 'Tiny Gem', count: 1 }
]
const SPIRIT: ToMaxInput = { raises: [{ faction: 'True Spirit', amount: 100, row: { standing: 100, cap: 2000 } }], lowers: [], gives: GEM_STEP.gives }

test("the owner's two Tiny Gems: the second gave no faction, so no count to max is projected", () => {
  const logged = questLoggedHits(GEMS, GEM_STEP, questCountKey)
  assert.deepEqual(logged, { ts: AT_1949, factions: TRUESPIRIT, hits: 1, dryAt: AT_1958 })
  const p = questFactionToMax({ ...SPIRIT, ...(logged === undefined ? {} : { logged }) })
  assert.ok(p !== null)
  assert.equal(p.dryAt, AT_1958)
  assert.equal(p.perFrom, 'log')
  const when = (ts: number): string => (ts === AT_1958 ? 'Dec 8 19:58' : 'Dec 8 19:49')
  assert.equal(toMaxDryLine(p, when), 'Your last turn-in (Dec 8 19:58) gave no faction: repeats may not count')
  assert.equal(toMaxDryNote(p, when), 'The turn-in before it gave +100 (Dec 8 19:49). No count to max is shown until a later turn-in shows a faction hit.')
  assert.match(toMaxPerNote(p, when), /^Your last turn-in \(Dec 8 19:58\) gave no faction: repeats may not count\. The turn-in before it gave \+100/)
  // the first gem alone, the page saying it repeats for faction (its "faction grind" note): the projection stands (19 turn-ins at +100 from 100)
  const first = questFactionToMax({ ...SPIRIT, repeats: true, logged: questLoggedHits(GEMS.slice(0, 1), GEM_STEP, questCountKey) })
  assert.equal(first?.once, undefined)
  assert.equal(first?.dryAt, undefined)
  assert.equal(first?.turnIns, 19)
  assert.equal(toMaxDryLine(first!, when), '')
})

test('a later turn-in that does give faction brings the count back; a partial trade is not a dry turn-in', () => {
  const later = [...GEMS, { ts: AT_1958 + 600_000, npc: 'bondl felligan', item: 'Tiny Gem', count: 1, factions: TRUESPIRIT }]
  const back = questLoggedHits(later, GEM_STEP, questCountKey)
  assert.deepEqual(back, { ts: AT_1958 + 600_000, factions: TRUESPIRIT, hits: 2 })
  // two logged hits are the log's proof it repeats: a count, no page word needed
  assert.equal(questFactionToMax({ ...SPIRIT, logged: back })?.turnIns, 19)
  assert.equal(questFactionToMax({ ...SPIRIT, logged: back })?.once, undefined)
  // a step of 4 Bat Wing: a 2-wing trade with no faction line is not the whole turn-in
  const bat = { npc: 'Niola Impholder', gives: [{ item: 'Bat Wing', count: 4 }] }
  const hit = { ts: 1, npc: 'niola impholder', item: 'Bat Wing', count: 4, factions: [{ faction: 'Keepers of the Art', up: true, amount: 5 }] }
  assert.equal(questLoggedHits([hit, { ts: 2, npc: 'niola impholder', item: 'Bat Wing', count: 2 }], bat, questCountKey)?.dryAt, undefined)
  // no hit ever, one whole dry turn-in: the page's +N is not projected either
  const dryOnly = questLoggedHits([GEMS[1]!], GEM_STEP, questCountKey)
  assert.deepEqual(dryOnly, { ts: AT_1958, factions: [], dryAt: AT_1958 })
  const p = questFactionToMax({ ...SPIRIT, logged: dryOnly })
  assert.equal(p?.perFrom, 'page')
  assert.equal(toMaxDryNote(p!, () => ''), 'The page says +100 a turn-in. No count to max is shown until a later turn-in shows a faction hit.')
})

// ---- a count needs proof the turn-in repeats (owner, 2026-12-08, Shaman Epic's Opaque Gem to Ooglyn, one hand-in of a
// one-time quest item: "To max True Spirit: 18 turn-ins · 18 Opaque Gem"; "our steps a bit lacking, no?") ------------

const OOGLYN = { npc: 'Ooglyn', gives: [{ item: 'Opaque Gem' }], step: { id: '408fc66a' } }
const AT_2013 = new Date(2026, 11, 8, 20, 13, 0).getTime()

test('one logged hit and no page word that it repeats: no count, "This turn-in gave +100 (Dec 8 20:13). No sign it repeats."', () => {
  const logged = questLoggedHits([{ ts: AT_2013, npc: 'ooglyn', item: 'Opaque Gem', count: 1, factions: TRUESPIRIT }], OOGLYN, questCountKey)
  assert.equal(logged?.hits, 1)
  const p = questFactionToMax({ ...SPIRIT, gives: OOGLYN.gives, ...(logged === undefined ? {} : { logged }) })
  assert.ok(p !== null)
  assert.equal(p.once, true)
  assert.equal(toMaxOnceLine(p, () => 'Dec 8 20:13'), 'This turn-in gave +100 (Dec 8 20:13). No sign it repeats.')
  // before any turn-in, the page's amount
  const page = questFactionToMax({ ...SPIRIT, gives: OOGLYN.gives })
  assert.equal(toMaxOnceLine(page!, () => ''), 'The page says this turn-in gives +100. No sign it repeats.')
  // the dry rule still wins over it (afc31e5dd): a newest turn-in with no faction stops the count either way
  const dry = questLoggedHits([...GEMS], GEM_STEP, questCountKey)
  assert.equal(questFactionToMax({ ...SPIRIT, repeats: true, ...(dry === undefined ? {} : { logged: dry }) })?.dryAt, AT_1958)
})

test("questRepeatsForFaction: the Shaman Epic's Tiny Gem repeats (its \"faction grind\" note, \"repeat the gem quest with Bondl\"); the Opaque Gem does not", () => {
  const steps = [
    { id: 'gem', order: 0, kind: 'talk' as const, text: 'Begin quest by talking to a lesser spirit', receives: ['Tiny Gem'], note: 'You can fast track the faction grind by using a gate + resurrection trick near any of the mobs that spawn the lesser spirit for the gem turn in.' },
    { id: 'bondl', order: 1, kind: 'give' as const, text: 'Give the gem to Bondl Felligan', npc: 'Bondl Felligan', gives: [{ item: 'Tiny Gem' }] },
    { id: 'opaque', order: 2, kind: 'talk' as const, text: 'Talk to the proper Greater Spirit', receives: ['Opaque Gem'], note: '3-4 minutes later a greater spirit will spawn.' },
    { id: '408fc66a', order: 3, kind: 'give' as const, text: "Give the Opaque Gem to Ooglyn in Erud's Crossing", npc: 'Ooglyn', gives: [{ item: 'Opaque Gem' }] }
  ]
  const detail = { steps, sayLines: [{ say: 'What is lost?', giveWarn: ["If by this point you DON'T have max ally standing with True Spirit, repeat the gem quest with Bondl Felligan or do the city of mist reports until it is maxed."] }] }
  assert.equal(questRepeatsForFaction(undefined, detail, { npc: 'Bondl Felligan', gives: [{ item: 'Tiny Gem' }], step: { id: 'bondl' } }), true)
  assert.equal(questRepeatsForFaction(undefined, detail, OOGLYN), false, '"gem" alone names no item: the Opaque Gem is not the Tiny Gem')
  assert.equal(questRepeatsForFaction(undefined, { steps: steps.slice(2) }, { npc: 'Bondl Felligan', gives: [{ item: 'Tiny Gem' }] }), false)
  assert.equal(questRepeatsForFaction({ repeatable: true }, undefined, OOGLYN), true, 'a quest marked repeatable')
  assert.equal(questRepeatsForFaction({ repeatable: true, repeatStep: { giver: 'Someone Else' } }, undefined, OOGLYN), false)
})
