// A STEP IN SEVERAL ZONES (owner, 2026-12-16, standing in Blackburrow with Monk Headband Quests in the plan and This
// zone on: "why is the headband quest not showing in my overlay for quests"). "Loot Gnoll Pup Scalp from A gnoll pup"
// said zone "Various", the wiki page's own word, so it was here nowhere; an item dropped in two zones was here in
// neither. Which zones: questZone.ts; their words: questZoneWords.ts; the rows: questOverlayZones.ts. The shipped data
// is read for the owner's case, so a page edit that moves the pup shows here first.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { QuestData, QuestEntry } from '../src/shared/types'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import type { QuestGraph } from '../src/shared/quests/questGraphTypes'
import { questsHere, questZoneIndex } from '../src/shared/quests/questHere'
import { questKillSources, questSourceWords } from '../src/shared/quests/questKillSources'
import { NO_MARKS } from '../src/shared/quests/questMarks'
import { buildQuestOverlayPayload, parseQuestOverlay, questOverlayRows, type QuestOverlayRow } from '../src/shared/quests/questOverlay'
import { questOverlayTree, questOverlayTreeView } from '../src/shared/quests/questOverlayTree'
import { questOverlayPlaceLine, questOverlayView, questRowHere } from '../src/shared/quests/questOverlayView'
import { withQuestOverlayAt, withQuestOverlayHops } from '../src/shared/quests/questOverlayZones'
import { loadQuestPack } from '../src/shared/quests/questPackCodec'
import { questZoneGroups } from '../src/shared/quests/questPlan'
import { questPlanHere, questPlanNearestZone } from '../src/shared/quests/questPlanHere'
import { withQuestOverlayWays } from '../src/shared/quests/questWay'
import { zonesAgree } from '../src/shared/quests/questTalk'
import { itemZone, itemZoneSource, npcZones, questKnownZones, questSourceZones, questStepZones } from '../src/shared/quests/questZone'
import { questZonesFull, questZonesShort } from '../src/shared/quests/questZoneWords'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS, type QuestDetailIndex, type QuestItemIndex, type QuestNpcIndex } from '../src/shared/quests/types'
import type { ZoneGraph } from '../src/shared/zoneTravel'
import { detailWith, entry, input, step } from './questsGraphFixtures.mts'

const read = (f: string): unknown => JSON.parse(readFileSync(join(import.meta.dirname, '../src/renderer/src/data/eqlegends', f), 'utf8'))
const quests = (read('quests.json') as QuestData).quests
const pack = loadQuestPack({ details: read('questDetails.json'), items: read('questItems.json'), npcs: read('questNpcs.json'), quests })
const byPage = new Map(quests.map((q) => [q.page, q]))
const HEADBAND = 'Monk Headband Quests'
const PUP = 'i:gnoll pup scalp'

function planOf(pages: readonly string[]): QuestGraph {
  const plan = pages.map((p) => byPage.get(p)).filter((q): q is QuestEntry => q !== undefined)
  return buildQuestGraph({ quests: plan, catalog: (p) => byPage.get(p), details: pack.details, items: pack.items, npcs: pack.npcs, inPlan: new Set(pages), progress: { ...EMPTY_QUEST_PROGRESS, plan: [...pages] }, evidence: EMPTY_QUEST_EVIDENCE })
}

const rowsOf = (g: QuestGraph, npcs: QuestNpcIndex = pack.npcs): QuestOverlayRow[] => questOverlayRows({ graph: g, standings: {}, ticks: {}, full: false, loading: false, npcs, recent: [] })

const exit = (zone: string, name: string) => ({ kind: 'walk' as const, zone, name, label: `to_${name.replace(/ /g, '_')}` })
/** Blackburrow - Qeynos Hills - North Qeynos - South Qeynos. */
const ZONES: ZoneGraph = new Map([
  ['blackburrow', [exit('qeytoqrg', 'Qeynos Hills')]],
  ['qeytoqrg', [exit('qeynos2', 'North Qeynos')]],
  ['qeynos2', [exit('qeynos', 'South Qeynos')]]
])

test('the owner\'s case: the pup step is here in Blackburrow, in the list and in the tree, and names its zones', () => {
  const g = planOf([HEADBAND])
  const n = g.byKey.get(PUP)
  assert.equal(n?.verb, 'Loot Gnoll Pup Scalp ×4 from A gnoll pup', 'the words are unchanged')
  assert.deepEqual(new Set(questStepZones(n ?? { npc: undefined }, pack.npcs)), new Set(['North Qeynos', 'Qeynos Hills', 'Everfrost Peaks', 'Blackburrow']))
  assert.ok(!n?.lines.join(' ').includes('Various'), n?.lines.join(' / '))
  const rows = withQuestOverlayAt(withQuestOverlayHops(rowsOf(g), 'Blackburrow', null), g, pack.items)
  const pup = rows.find((r) => r.key === PUP)
  assert.equal(pup?.hops, 0)
  assert.equal(pup?.zone, 'Blackburrow', 'the zone the player is in leads')
  assert.equal(questOverlayPlaceLine(pup ?? {}), 'Blackburrow, North Qeynos and 2 more')
  const flat = questOverlayView(rows, { sort: 'zone', ready: true, here: 'Blackburrow', onlyHere: true })
  assert.deepEqual(flat.groups.map((x) => x.label), ['Blackburrow · here'])
  assert.ok(flat.groups[0].rows.some((r) => r.key === PUP))
  const tree = questOverlayTreeView(questOverlayTree({ graph: g, quests: [{ page: HEADBAND, name: HEADBAND }], rows }), rows, { ready: true, focus: false, here: 'Blackburrow' })
  assert.ok(tree.next?.row.key === PUP || tree.lines.some((l) => l.row?.key === PUP), 'the Next sort has it')
  for (const here of ['Everfrost Peaks', 'Qeynos Hills', 'North Qeynos']) assert.equal(withQuestOverlayHops(rowsOf(g), here, null).find((r) => r.key === PUP)?.zone, here)
  assert.ok(!questRowHere(withQuestOverlayHops(rowsOf(g), 'Najena', null).find((r) => r.key === PUP) ?? {}, 'Najena'))
})

test('the Quests tab agrees: This zone on the quest page and "Zone I\'m in" on the list', () => {
  const here = questPlanHere(planOf([HEADBAND]), 'Blackburrow', pack.npcs)
  assert.ok(here.graph.byKey.has(PUP))
  const index = questZoneIndex({ quests: quests.filter((q) => q.page === HEADBAND), details: pack.details, items: pack.items, npcs: pack.npcs })
  assert.ok((questsHere(index, 'Blackburrow').get(HEADBAND)?.items ?? 0) > 0)
})

const drop = (from: string, zone?: string, zones?: string[]): { kind: 'dropped'; from: string; zone?: string; zones?: string[] } => ({ kind: 'dropped', from, ...(zone === undefined ? {} : { zone }), ...(zones === undefined ? {} : { zones }) })

test('one mob of several zones: its first, or the one the quest visits, with the rest beside it', () => {
  const info = { sources: [drop('a rat', 'Various', ['Najena', 'Befallen', 'Blackburrow'])] }
  assert.deepEqual(itemZone(info, new Set()), { zone: 'Najena', zones: ['Najena', 'Befallen', 'Blackburrow'], how: 'Loot', from: 'a rat' })
  assert.deepEqual(itemZone(info, new Set(['Befallen'])), { zone: 'Befallen', zones: ['Befallen', 'Najena', 'Blackburrow'], how: 'Loot', from: 'a rat' })
})

test('an item from two zones is here in both, though no one zone or source is the step\'s', () => {
  const two = { sources: [drop('a bat', 'Najena'), drop('a rat', 'Befallen')] }
  assert.deepEqual(itemZone(two, new Set()), { zones: ['Najena', 'Befallen'] })
  const sold = { sources: [drop('a bat', 'Najena'), { kind: 'purchased' as const, from: 'Loric', zone: 'Befallen' }] }
  assert.deepEqual(itemZone(sold, new Set()), { zone: 'Najena', how: 'Loot', from: 'a bat', otherZones: ['Befallen'] }, 'the named source keeps its words; the vendor\'s zone counts too')
})

test('never a guess: no known zone stays as it was, and an incomplete list says so', () => {
  assert.deepEqual(questSourceZones({ zone: 'Various' }), { zone: 'Various' })
  assert.deepEqual(questSourceZones({ zone: 'Commonlands' }), { zone: 'Commonlands' })
  assert.deepEqual(questSourceZones({}), {})
  assert.deepEqual(questKnownZones(['Various', 'Commonlands', 'Qeynos']), [])
  assert.deepEqual(npcZones('Nobody', {}), {})
  assert.deepEqual(itemZone({ sources: [drop('a bat', 'Najena'), drop('a rat')] }, new Set()), { zones: ['Najena'], zonesMore: true }, 'a dropper with no zone')
  assert.deepEqual(itemZone({ sources: [drop('a bat', 'Najena')], counts: { dropped: 9 } }, new Set()), { zones: ['Najena'], zonesMore: true }, 'droppers the pack left out')
  assert.deepEqual(questSourceZones({ zone: 'Various', zones: ['Najena'] }), { zone: 'Najena', zones: ['Najena'], zonesMore: true }, '"Various" with one zone known')
  assert.deepEqual(questSourceZones({ zone: 'Temple of Droga or Frontier Mountains (in the slave caves)', zones: ['Temple of Droga'] }).zonesMore, true, 'a cell that names another zone too')
  assert.deepEqual(questSourceZones({ zone: 'Felwithe', zones: ['North Felwithe'] }), { zone: zoneOf('North Felwithe') }, 'a city told apart by the vendor\'s page')
})

const zoneOf = (z: string): string => questKnownZones([z])[0]

test('a step that states a real zone, or names its mob, is there only', () => {
  const steps = [
    step({ id: 'k', kind: 'kill', text: 'Kill a rat', npc: 'a rat', receives: ['Rat Tail'] }),
    step({ id: 'l', kind: 'loot', text: 'Loot a Bone off a bat in Najena', npc: 'a bat', zone: 'Najena', needs: [{ item: 'Bone' }] }),
    step({ id: 'g', kind: 'give', text: 'Give', npc: 'Merko', zone: 'Qeynos', gives: [{ item: 'Rat Tail' }, { item: 'Bone' }], receives: ['Hat'] })
  ]
  const details: QuestDetailIndex = { Hat: detailWith(steps) }
  const npcs: QuestNpcIndex = { 'a rat': { zones: ['Befallen', 'Blackburrow'] }, 'a bat': { zones: ['Najena', 'Befallen'] }, Merko: { zones: ['South Qeynos', 'North Qeynos'] } }
  const items: QuestItemIndex = { 'Rat Tail': { sources: [drop('a snake', 'Innothule Swamp')] }, Bone: { sources: [drop('a bat', 'Najena', ['Najena', 'Befallen'])] } }
  const g = buildQuestGraph(input([entry('Hat', { giver: 'Merko', rewards: [{ name: 'Hat' }] })], { details, items, npcs }))
  const zones = (key: string): string[] => questStepZones(g.byKey.get(key) ?? { npc: undefined }, npcs)
  assert.deepEqual(zones('i:rat tail'), ['Befallen', 'Blackburrow'], 'every zone of the mob to kill, none of another dropper')
  assert.deepEqual(zones('i:bone'), ['Najena'], 'the page says where')
  assert.deepEqual(zones('r:Hat'), ['South Qeynos', 'North Qeynos'], '"Qeynos" is no one place: the NPC\'s zones')
  assert.equal(questPlanHere(g, 'Blackburrow', npcs).shown, 1)
  assert.deepEqual(questZoneGroups(g).map((x) => x.zone).sort(), ['Befallen', 'Najena', 'South Qeynos'], 'a bubble or a header still names one')
})

const row = (r: Partial<QuestOverlayRow> & { key: string }): QuestOverlayRow => ({ verb: r.key, quests: [], state: 'todo', marks: NO_MARKS, lacks: [], box: null, ...r })

test('the hops are the nearest zone\'s: Closest zone groups the row there', () => {
  const list = [row({ key: 'a', zone: 'South Qeynos', zones: ['South Qeynos', 'Nowhere Known', 'Qeynos Hills'] }), row({ key: 'b', zone: 'North Qeynos' })]
  const near = withQuestOverlayHops(list, 'Blackburrow', ZONES)
  assert.equal(near[0].zone, 'Qeynos Hills')
  assert.equal(near[0].hops, 1)
  assert.deepEqual(near[0].zones, ['Qeynos Hills', 'South Qeynos', 'Nowhere Known'], 'nearest first, an unreachable one last')
  assert.deepEqual(questOverlayView(near, { sort: 'zone', ready: false, here: 'Blackburrow' }).groups.map((x) => x.label), ['Qeynos Hills · 1 zone away', 'North Qeynos · 2 zones away'])
  assert.deepEqual(withQuestOverlayHops(list, undefined, ZONES)[0].zones, list[0].zones, 'no zone known: as the data has them')
})

test('where the words name no source in the row\'s zone, the row says how the item is got there', () => {
  const items: QuestItemIndex = { Bandages: { sources: [{ kind: 'purchased', from: 'Loric', zone: 'Befallen' }, drop('a bat', 'Najena'), drop('a rat', 'Najena'), drop('a snake', 'Blackburrow')] } }
  const steps = [step({ id: 'g', kind: 'give', text: 'Give', npc: 'Merko', gives: [{ item: 'Bandages' }], receives: ['Hat'] })]
  const npcs: QuestNpcIndex = { Merko: { zones: ['Befallen'] }, Loric: { zones: ['Befallen'], loc: { y: 1, x: 2 } } }
  const details: QuestDetailIndex = { Hat: detailWith(steps) }
  const q = entry('Hat', { giver: 'Merko', rewards: [{ name: 'Hat' }] })
  const g = buildQuestGraph(input([q], { details, items, npcs }))
  const at = (here: string): QuestOverlayRow | undefined =>
    withQuestOverlayWays(withQuestOverlayAt(withQuestOverlayHops(rowsOf(g, npcs), here, null), g, items), g, { details, items, npcs, byPage: new Map([['Hat', q]]) }).find((r) => r.key === 'i:bandages')
  assert.equal(at('Najena')?.at, 'drops from a bat and 1 more')
  assert.equal(questOverlayPlaceLine(at('Najena') ?? {}), 'Najena and 2 more · drops from a bat and 1 more')
  assert.equal(at('Najena')?.way, undefined, 'no waypoint to a spot in another zone')
  assert.equal(at('Befallen')?.at, undefined, 'the vendor the words name is here')
  assert.equal(at('Befallen')?.way?.who, 'Loric')
})

test('a capped list of droppers says others, not a count it does not know', () => {
  const info = { sources: [drop('a bat', 'Najena'), drop('a rat', 'Najena')], counts: { dropped: 9 } }
  assert.equal(itemZoneSource({ kind: 'item', item: 'Fur' }, 'Najena', { Fur: info }), 'drops from a bat and others')
  assert.equal(itemZoneSource({ kind: 'item', item: 'Fur' }, 'Befallen', { Fur: info }), undefined)
  assert.equal(itemZoneSource({ kind: 'item', item: 'Root' }, 'Najena', { Root: { sources: [{ kind: 'foraged', zone: 'Najena' }] } }), 'foraged')
})

test('the payload: the new fields ride along, and an older payload without them still reads', () => {
  const r = row({ key: 'a', zone: 'Blackburrow', zones: ['Blackburrow', 'Najena'], zonesMore: true, at: 'drops from a bat', hops: 0 })
  assert.deepEqual(parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload({ loaded: true, plan: 1, rows: [r] }))).rows, [r])
  const old = parseQuestOverlay(JSON.stringify({ loaded: true, plan: 1, rows: [{ key: 'a', verb: 'a', zone: 'Various', zones: 'junk', zonesMore: 1, at: 7 }] })).rows[0]
  assert.deepEqual([old.zone, old.zones, old.zonesMore, old.at], ['Various', undefined, undefined, undefined])
  assert.equal(questOverlayPlaceLine(old), 'Various')
  assert.ok(questRowHere({ zone: 'Najena', zones: ['Najena', 'blackburrow'] }, 'Blackburrow'), 'with no hops the names decide, any of them')
})

test('the words: two names where they fit, the rest counted, never "+2"', () => {
  assert.equal(questZonesShort({}), '')
  assert.equal(questZonesShort({ zone: 'Najena' }), 'Najena')
  assert.equal(questZonesShort({ zones: ['Najena', 'Befallen'] }), 'Najena, Befallen')
  assert.equal(questZonesShort({ zones: ['Blackburrow', 'Qeynos Hills', 'Najena', 'Befallen'] }), 'Blackburrow, Qeynos Hills and 2 more')
  assert.equal(questZonesShort({ zones: ['The Eastern Plains of Karana', 'The Western Plains of Karana', 'Najena'] }), 'The Eastern Plains of Karana and 2 more')
  assert.equal(questZonesShort({ zones: ['Najena'], zonesMore: true }), 'Najena and more')
  assert.equal(questZonesFull({ zones: ['Najena', 'Befallen', 'Blackburrow'] }), 'Najena, Befallen, Blackburrow')
})

test('the dropper list names a mob\'s zones; the nearest zone and a hail read every one', () => {
  const items: QuestItemIndex = { Tail: { sources: [drop('a rat', 'Various', ['Najena', 'Befallen']), drop('a bat', 'Various')] } }
  const s = questKillSources({ kind: 'kill', item: 'Tail', npc: 'a rat' }, items, {})
  assert.deepEqual(s?.shown.map(questSourceWords), ['a rat (Najena, Befallen)', 'a bat (Various)'])
  assert.ok(zonesAgree(['East Freeport', 'Najena'], 'Najena'))
  assert.ok(!zonesAgree(['East Freeport', 'Najena'], 'Befallen'))
  const node = { key: 'a', state: 'todo', zone: 'Najena', zones: ['Najena', 'Qeynos Hills'] } as unknown as QuestGraph['nodes'][number]
  assert.equal(questPlanNearestZone({ nodes: [node] }, 'Blackburrow', {}, ZONES), 'Qeynos Hills')
})

test('the shipped data: no step the app can place still says "Various"', () => {
  const vague = quests.flatMap((q) => planOf([q.page]).nodes.filter((n) => /^various/i.test(n.zone ?? '')).map((n) => `${q.page}: ${n.verb}`))
  assert.deepEqual(vague, [])
})
