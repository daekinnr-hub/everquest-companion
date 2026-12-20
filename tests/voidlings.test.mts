// Where the voidlings are (src/shared/voidlings.ts, src/shared/logArchive/mergeVoidlings.ts): the engine's visits
// (voidlings.rs, whose cargo tests feed the owner's real lines) turned into one spot per zone, the wiki's notes beside
// them, the merge across archives and the "for the wiki" table. The visits below are the owner's, as the engine
// files them from his log (Paineel 2026-12-01, Nagafen's Lair 2026-11-24 and its instance, The Field of Bone on
// Kunark's launch day).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VOIDLINGS_CAP, VOIDLINGS_REMOVED, VOIDLING_SEED, VOIDLING_WIKI_EDIT, VOIDLING_WIKI_NOTES, voidlingSpots, voidlingSummary, voidlingWikiTable, voidlingsByStem, type VoidlingVisit } from '../src/shared/voidlings'
import { mergeVoidlings } from '../src/shared/logArchive/mergeVoidlings'
import { hasMergeRule, mergeModule } from '../src/shared/logArchive/mergeRules'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'

const at = (s: string): number => new Date(s).getTime()

const paineel: VoidlingVisit = { zone: 'Paineel', ts: at('2026-12-01T20:10:00'), last: at('2026-12-01T20:10:04'), n: 3, raid: 'Master Yael', instance: 'The Ruins of Old Paineel - Group' }
const nagafen: VoidlingVisit = { zone: "Nagafen's Lair", ts: at('2026-11-24T21:30:00'), last: at('2026-11-24T21:30:05'), n: 4, raid: 'Lord Nagafen', instance: "Nagafen's Lair - Group" }
const inside: VoidlingVisit = { zone: "Nagafen's Lair - Group 4 (Refined)", ts: at('2026-11-24T22:40:00'), last: at('2026-11-24T22:40:00'), n: 1, inside: true }
// The spot logic below reads the owner's real 2026-12-08 Field of Bone visit with no removal applied; that voidling's
// removal (2026-12-15 patch) has its own test at the end.
const NONE_REMOVED: [] = []
const fieldOfBone: VoidlingVisit = { zone: 'The Field of Bone', ts: at('2026-12-08T13:39:22'), last: at('2026-12-08T13:39:49'), n: 5, loc: [1497.82, -235.19, -68.35], locTs: at('2026-12-08T13:40:10') }

test('one spot per zone, newest first, the raid and the instance it opened; the voidling inside a raid is left out', () => {
  const spots = voidlingSpots([nagafen, inside, paineel, fieldOfBone], [], [], NONE_REMOVED)
  assert.deepEqual(
    spots.map((s) => s.zone),
    ['The Field of Bone', 'Paineel', "Nagafen's Lair"]
  )
  const nag = spots[2]
  assert.equal(nag.visits, 1)
  assert.deepEqual(nag.raids, ['Lord Nagafen'])
  assert.deepEqual(nag.instances, ["Nagafen's Lair"])
  assert.equal(nag.short, 'soldungb')
  assert.equal(spots[0].era, 'kunark')
  assert.deepEqual(spots[0].loc, [1497.82, -235.19, -68.35])
})

test("the wiki's notes join the log's zone; a wiki-only zone still shows, after the seen ones", () => {
  const spots = voidlingSpots([paineel], VOIDLING_WIKI_NOTES, [])
  assert.equal(spots[0].zone, 'Paineel')
  assert.equal(spots[0].wiki[0]?.page, 'Master Yael')
  assert.deepEqual(spots[0].raids, ['Master Yael'])
  const kedge = spots.find((s) => s.zone === 'Kedge Keep')
  assert.ok(kedge !== undefined)
  assert.equal(kedge.lastTs, undefined)
  assert.match(voidlingSummary(kedge), /Voidling here \(the wiki\).*Phinigel Autropos: "To spawn the instance/)
  // Every wiki note cites its page; none carries a coordinate of ours.
  for (const w of VOIDLING_WIKI_NOTES) assert.ok(w.page !== '' && w.pageId > 0)
})

test('the summary says when, the loc, what it opens', () => {
  const [fob] = voidlingSpots([fieldOfBone], [], [], NONE_REMOVED)
  assert.match(voidlingSummary(fob), /^Voidling seen here 2026-12-08 \(your log, 1 visit\) · \/loc \(1498, -235\)$/)
  const [p] = voidlingSpots([paineel], [], [])
  assert.match(voidlingSummary(p), /opens Master Yael$/)
})

test('keyed by map stem for the maps', () => {
  const by = voidlingsByStem(voidlingSpots([paineel, fieldOfBone], [], [], NONE_REMOVED))
  assert.equal(by.get('paineel')?.zone, 'Paineel')
  assert.ok(by.has('fieldofbone'))
})

test('the wiki table: zone, location, opens, source, with the page to paste it on', () => {
  const text = voidlingWikiTable(voidlingSpots([paineel, fieldOfBone], VOIDLING_WIKI_NOTES, [], NONE_REMOVED), (z) => (z === 'The Oasis of Marr' ? 'Oasis of Marr' : z))
  assert.match(text, /^== Voidling locations ==\n\{\| class="wikitable sortable"\n! Zone !! Location !! Opens !! Source\n/)
  assert.match(text, /\| \[\[Paineel\]\] \|\| voidling is \*outside\* The Hole.* \|\| \[\[Master Yael\]\] \|\| Seen in a player's log, last 2026-12-01, \[\[Master Yael\]\]/)
  assert.match(text, /\| \[\[The Field of Bone\]\] \|\| \(1498, -235\) \|\| {2}\|\| Seen in a player's log, last 2026-12-08/)
  assert.match(text, /\| \[\[Oasis of Marr\]\] \|\| {2}\|\| {2}\|\| \[\[Potential of the Void\]\]/)
  assert.ok(text.endsWith('|}'))
  assert.equal(VOIDLING_WIKI_EDIT, 'https://eqlwiki.com/index.php?title=Voidling&action=edit')
})

test('across archives: oldest first, a visit on both sides kept once (the newer side), capped', () => {
  const older = [nagafen, { ...paineel, n: 1 }]
  const merged = mergeVoidlings(older, [paineel, fieldOfBone])
  assert.deepEqual(merged, [nagafen, paineel, fieldOfBone])
  const many = Array.from({ length: VOIDLINGS_CAP }, (_, i): VoidlingVisit => ({ zone: 'Paineel', ts: i, last: i, n: 1 }))
  const capped = mergeVoidlings(many, [fieldOfBone])
  assert.equal(capped?.length, VOIDLINGS_CAP)
  assert.equal(capped?.[0]?.ts, 1)
  assert.equal(mergeVoidlings({}, []), null)
  assert.equal(mergeVoidlings([{ zone: 'Paineel' }], []), null)
})

test('the rule is registered and the module is captured', () => {
  assert.ok(hasMergeRule('voidlings'))
  assert.ok(CAPTURED_MODULES.includes('voidlings'))
  const out = mergeModule('voidlings', [[nagafen]], [fieldOfBone])
  assert.equal(out.used, 1)
  assert.deepEqual((out.state as VoidlingVisit[]).map((v) => v.zone), ["Nagafen's Lair", 'The Field of Bone'])
})

test('a voidling the game removed (Field of Bone, 2026-12-15 patch) is not shown from the log or the seed; a later visit shows it again', () => {
  assert.ok(VOIDLINGS_REMOVED.some((r) => r.zone === 'The Field of Bone' && r.gone === '2026-12-15'))
  assert.equal(voidlingSpots([fieldOfBone, paineel], [], []).some((s) => s.zone === 'The Field of Bone'), false, 'the log')
  assert.ok(VOIDLING_SEED.some((e) => e.zone === 'The Field of Bone'), 'the seed still carries the 2026-12-08 sighting')
  assert.equal(voidlingSpots([], VOIDLING_WIKI_NOTES).some((s) => s.zone === 'The Field of Bone'), false, 'the seed')
  const back: VoidlingVisit = { ...fieldOfBone, ts: at('2026-12-16T10:00:00'), last: at('2026-12-16T10:00:05') }
  assert.equal(voidlingSpots([fieldOfBone, back], [], [])[0]?.visits, 1, 'the visit after the patch, alone')
  assert.equal(voidlingSpots([paineel], [], []).length, 1, 'other zones untouched')
})
