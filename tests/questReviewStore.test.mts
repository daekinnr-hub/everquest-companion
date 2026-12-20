// The committed review files and `applyQuestReviews`, the pack builder's step
// (scripts/sources/questReviewStore.ts): a stable round trip, an override applied only at its
// revision, owner over AI, retirement when the rules catch up, step ids that keep a player's ticks.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compareReading, rulesHash } from '../scripts/sources/questReviewCompare'
import { applyQuestReviews, readQuestReviews, readReview, reviewPath, toOverrideSteps, withReadingRoles, writeReview, REVIEW_DIR } from '../scripts/sources/questReviewStore'
import type { QuestReview } from '../scripts/sources/questReviewStore'
import { stepId } from '../scripts/sources/questSteps'
import type { QuestDetailIndex, QuestStep } from '../src/shared/quests/types'
import { LENKA_RULES, lenkaReading } from './questReviewFixtures.mts'

const PAGE = "Lenka's Pouch"
const REVS = { '15544': 174357 }
const DETAILS: QuestDetailIndex = { [PAGE]: LENKA_RULES }

function override(over: Partial<QuestReview> = {}): QuestReview {
  const r = lenkaReading()
  const cmp = compareReading(r, LENKA_RULES)
  return {
    page: PAGE,
    pageid: 15544,
    pageRev: 174357,
    rulesHash: rulesHash(LENKA_RULES),
    reviewedAt: '2026-12-02',
    by: 'ai',
    models: ['haiku'],
    verdict: 'override',
    override: { steps: toOverrideSteps(r.steps, LENKA_RULES.steps ?? [], cmp.pairs), handIns: r.handIns },
    reason: 'prose',
    note: 'The pouch and its hand-in are stated in prose.',
    wikiFix: 'Add a Checklist section.',
    ...over
  }
}

test('a review file round-trips with sorted keys and a trailing newline', () => {
  const root = mkdtempSync(join(tmpdir(), 'quest-review-'))
  try {
    const r = override()
    writeReview(root, r)
    const text = readFileSync(reviewPath(root, 15544), 'utf8')
    assert.ok(text.endsWith('}\n'))
    const keys = Object.keys(JSON.parse(text) as object)
    assert.deepEqual(keys, [...keys].sort())
    assert.deepEqual(readReview(root, 15544), JSON.parse(JSON.stringify(r)))
    writeFileSync(join(root, REVIEW_DIR, '1.json'), '{"page": 3}')
    assert.deepEqual(readQuestReviews(root).map((x) => x.pageid), [15544], 'a file that is no review is left out')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('an override at the cached revision replaces the stated fields', () => {
  const res = applyQuestReviews(DETAILS, [override()], REVS)
  assert.deepEqual(res.applied, [PAGE])
  const d = res.details[PAGE]
  assert.equal(d.stepsFrom, 'ai')
  assert.equal(d.reviewRev, 174357)
  assert.deepEqual(d.handIns, lenkaReading().handIns)
  assert.deepEqual(d.steps?.map((s) => s.order), [0, 1, 2])
  assert.equal(DETAILS[PAGE].steps?.length, 1, 'the input is not modified')
})

test('a stale override is skipped and counted', () => {
  assert.deepEqual(applyQuestReviews(DETAILS, [override({ pageRev: 170000 })], REVS).stale, [PAGE])
  const moved = applyQuestReviews(DETAILS, [override({ rulesHash: 'abcdefabcdef' })], REVS)
  assert.deepEqual([moved.stale, moved.applied], [[PAGE], []], 'an AI override needs the rules it was compared with')
  const hand = applyQuestReviews(DETAILS, [override({ by: 'owner', rulesHash: 'abcdefabcdef' })], REVS)
  assert.deepEqual(hand.applied, [PAGE], 'an owner override stands while the page does')
  assert.deepEqual(applyQuestReviews(DETAILS, [override()], {}).stale, [PAGE])
})

test('an owner override that only leaves a passage out of the guide never retires: the cut rides onto the detail', () => {
  const cut = override({ by: 'owner', override: { guideCuts: ["You say, 'Toala sent me'"] } })
  const res = applyQuestReviews(DETAILS, [cut], REVS)
  assert.deepEqual([res.applied, res.retired], [[PAGE], []])
  assert.deepEqual(res.details[PAGE].guideCuts, ["You say, 'Toala sent me'"])
  assert.equal(res.details[PAGE].stepsFrom, DETAILS[PAGE].stepsFrom, 'no steps stated, the rules keep theirs')
})

test('log over owner over AI', () => {
  const ai = override()
  const owner = override({ by: 'owner', override: { handIns: [{ item: 'L.S. Pouch' }] } })
  const log = override({ by: 'log', override: { handIns: [{ item: 'Snapped Pole' }, { item: 'L.S. Pouch' }, { item: 'Fishing Pole' }] }, evidence: ['x'] })
  assert.deepEqual(applyQuestReviews(DETAILS, [ai, owner], REVS).details[PAGE].handIns, [{ item: 'L.S. Pouch' }])
  assert.equal(applyQuestReviews(DETAILS, [owner, ai, log], REVS).details[PAGE].handIns?.length, 3)
  assert.equal(applyQuestReviews(DETAILS, [owner], REVS).details[PAGE].stepsFrom, 'walkthrough', 'no steps overridden: stepsFrom stays')
})

test('an override the rules now match retires instead of applying', () => {
  const fixed = { [PAGE]: { ...LENKA_RULES, handIns: lenkaReading().handIns } }
  const r = override({ override: { handIns: lenkaReading().handIns }, rulesHash: rulesHash(fixed[PAGE]) })
  const res = applyQuestReviews(fixed, [r], REVS)
  assert.deepEqual([res.retired, res.applied], [[PAGE], []])
})

test('an empty list in an override removes the field', () => {
  const res = applyQuestReviews(DETAILS, [override({ override: { handIns: [] } })], REVS)
  assert.equal('handIns' in res.details[PAGE], false)
})

test('step ids: a paired step keeps the rule id, a new one gets the rules\' own id', () => {
  const steps = override().override?.steps ?? []
  assert.equal(steps[2].id, '8260939e', 'the step both sides read keeps its id, so its tick survives')
  assert.equal(steps[2].text, 'Give Snapped Pole to Olunea Miltin')
  assert.equal(steps[0].id, stepId(undefined, "Pick up the L.S. Pouch in the basement of the Seafarer's Roost"))
  const twice = toOverrideSteps([{ kind: 'other', text: 'Wait' }, { kind: 'other', text: 'Wait' }], [], new Map())
  assert.deepEqual(twice.map((s) => s.id), [stepId(undefined, 'Wait'), `${stepId(undefined, 'Wait')}-2`])
  const applied = applyQuestReviews(DETAILS, [override()], REVS).details[PAGE].steps ?? []
  assert.deepEqual(applied.map((s) => s.id), steps.map((s) => s.id), 'applying keeps the stored ids')
  // a stored step re-cut against rules that now pair it with another rule step keeps its own id and text
  const moved: QuestStep[] = [{ id: 'r9', order: 0, kind: 'loot', text: 'Rule-read pouch line', receives: ['L.S. Pouch'] }]
  const recut = toOverrideSteps(steps, moved, new Map([[0, 0]]))
  assert.deepEqual([recut[0].id, recut[0].text], [steps[0].id, steps[0].text])
})

test("a judged combine keeps its rule step's container: a reading has no container field (Warrior Epic, e772890f6)", () => {
  const rule: QuestStep[] = [{ id: 'c1', order: 0, kind: 'craft', text: 'Combine A in the Box', container: 'Box', needs: [{ item: 'A' }] }]
  const read = toOverrideSteps([{ kind: 'craft', text: 'Combine A in the Box', needs: [{ item: 'A' }, { item: 'Box' }] }], rule, new Map([[0, 0]]))
  assert.equal(read[0].container, 'Box')
  assert.equal(toOverrideSteps([{ kind: 'craft', text: 'Combine A', needs: [{ item: 'A' }] }], [], new Map())[0].container, undefined)
})

test('an override kill step that names no mob is applied as a loot (or a plain step), the pack rule', () => {
  const base = override()
  const steps = [
    { id: 'k1', order: 0, kind: 'kill' as const, text: 'Kill the mini-bosses for the Eye', receives: ['Eye of Innoruuk'] },
    { id: 'k2', order: 1, kind: 'kill' as const, text: 'Kill things in the plane' },
    { id: 'k3', order: 2, kind: 'kill' as const, text: 'Kill Broon', npc: 'Broon', receives: ["Broon's Eye"] }
  ]
  const res = applyQuestReviews(DETAILS, [{ ...base, override: { steps } }], REVS)
  assert.deepEqual(res.details[PAGE].steps?.map((s) => s.kind), ['loot', 'other', 'kill'])
})

test('an override step that names one faction twice states it once', () => {
  const base = override()
  const steps = [
    { id: 'g1', order: 0, kind: 'give' as const, text: 'Give a tattered note to Opal Darkbriar', npc: 'Opal Darkbriar', factions: [{ faction: 'Opal Dark Briar', up: true }, { faction: 'Dismal Rage', up: true }, { faction: 'opal dark briar', up: true }] }
  ]
  const res = applyQuestReviews(DETAILS, [{ ...base, override: { steps } }], REVS)
  assert.deepEqual(res.details[PAGE].steps?.[0]?.factions?.map((f) => f.faction), ['Opal Dark Briar', 'Dismal Rage'])
})

test("a stored reading's action / advice labels ride onto the steps they pair with, at the page's revision only, never as an override", () => {
  const base = override()
  const reading = lenkaReading()
  reading.steps = reading.steps.map((s, i) => (i === 2 ? { ...s, role: 'advice' as const } : s))
  const agrees: QuestReview = { ...base, verdict: 'agrees', override: undefined, reading }
  // the label is no reading of the rules: neither the hash nor the comparison sees it
  const labelled = { ...LENKA_RULES, steps: (LENKA_RULES.steps ?? []).map((s) => ({ ...s, role: 'advice' as const })) }
  assert.equal(rulesHash(labelled), rulesHash(LENKA_RULES))
  assert.deepEqual(compareReading(reading, LENKA_RULES).differences, compareReading(lenkaReading(), LENKA_RULES).differences)
  const out = withReadingRoles(DETAILS, [agrees], REVS)
  const paired = compareReading(reading, LENKA_RULES).pairs.get(2)
  assert.ok(paired !== undefined)
  assert.equal(out[PAGE].steps?.[paired].role, 'advice')
  assert.equal(DETAILS[PAGE].steps?.[paired].role, undefined, 'the input is not modified')
  // another revision: no label
  assert.equal(withReadingRoles(DETAILS, [{ ...agrees, pageRev: 1 }], REVS)[PAGE].steps?.[paired].role, undefined)
})

test("a stored reading's notes ride onto the steps they pair with, joined to the step's own, never as an override", () => {
  const base = override()
  const reading = lenkaReading()
  reading.steps = reading.steps.map((s, i) => (i === 2 ? { ...s, note: 'on the docks' } : s))
  const agrees: QuestReview = { ...base, verdict: 'agrees', override: undefined, reading }
  assert.deepEqual(compareReading(reading, LENKA_RULES).differences, compareReading(lenkaReading(), LENKA_RULES).differences, 'a note is no reading of the rules')
  const paired = compareReading(reading, LENKA_RULES).pairs.get(2)
  assert.ok(paired !== undefined)
  assert.equal(withReadingRoles(DETAILS, [agrees], REVS)[PAGE].steps?.[paired].note, 'on the docks')
  // the step's own note stays first; the same fact is said once
  const noted = { ...DETAILS, [PAGE]: { ...DETAILS[PAGE], steps: DETAILS[PAGE].steps?.map((s, i) => (i === paired ? { ...s, note: 'Be quick' } : s)) } }
  assert.equal(withReadingRoles(noted, [agrees], REVS)[PAGE].steps?.[paired].note, 'Be quick. on the docks')
  const same = { ...DETAILS, [PAGE]: { ...DETAILS[PAGE], steps: DETAILS[PAGE].steps?.map((s, i) => (i === paired ? { ...s, note: 'She waits on the docks' } : s)) } }
  assert.equal(withReadingRoles(same, [agrees], REVS)[PAGE].steps?.[paired].note, 'She waits on the docks')
  assert.equal(DETAILS[PAGE].steps?.[paired].note, undefined, 'the input is not modified')
})

test('FACT patches ride on the rule steps by id, never replacing one; the override retires once they change nothing', () => {
  const rule = LENKA_RULES.steps![0]
  const details: QuestDetailIndex = { [PAGE]: { ...LENKA_RULES, steps: [{ ...rule, factions: [{ faction: 'Freeport Militia', up: true }] }] } }
  const stepFacts = [{ id: rule.id, say: 'Toala sent me', factions: [{ faction: 'Freeport Militia', up: true, amount: 5 }, { faction: 'Steel Warriors', up: false }] }]
  const r = override({ override: { stepFacts }, rulesHash: rulesHash(details[PAGE]) })
  const res = applyQuestReviews(details, [r], REVS)
  assert.deepEqual(res.applied, [PAGE])
  const d = res.details[PAGE]
  assert.deepEqual([d.steps?.length, d.steps?.[0].id, d.steps?.[0].text, d.steps?.[0].say, d.stepsFrom], [1, rule.id, rule.text, 'Toala sent me', 'walkthrough'])
  assert.deepEqual(d.steps?.[0].factions, [{ faction: 'Freeport Militia', up: true, amount: 5 }, { faction: 'Steel Warriors', up: false }], 'joined by faction, the patch winning')
  const caught: QuestDetailIndex = { [PAGE]: d }
  assert.deepEqual(applyQuestReviews(caught, [{ ...r, rulesHash: rulesHash(d) }], REVS).retired, [PAGE])
})

test("a stored reading's warn rides onto a rule step that has none, triaged, only where the rule-read steps are final", () => {
  const reading = lenkaReading()
  reading.steps = reading.steps.map((s, i) => (i === 2 ? { ...s, warn: 'She will attack you if you are invisible' } : i === 0 ? { ...s, warn: 'The basement is dark' } : s))
  const agrees: QuestReview = { ...override(), verdict: 'agrees', override: undefined, reading }
  const paired = compareReading(reading, LENKA_RULES).pairs.get(2)
  assert.ok(paired !== undefined)
  assert.equal(withReadingRoles(DETAILS, [agrees], REVS)[PAGE].steps?.[paired].warn, 'She will attack you if you are invisible', 'a danger keeps its mark')
  const tip = lenkaReading()
  tip.steps = tip.steps.map((s, i) => (i === 2 ? { ...s, warn: 'Olunea stands on the docks' } : s))
  const tipped = withReadingRoles(DETAILS, [{ ...agrees, reading: tip }], REVS)[PAGE].steps?.[paired]
  assert.deepEqual([tipped?.warn, tipped?.note], [undefined, 'Olunea stands on the docks'], 'a tip is a quiet note')
  const overridden: QuestDetailIndex = { [PAGE]: { ...DETAILS[PAGE], stepsFrom: 'ai' } }
  assert.equal(withReadingRoles(overridden, [agrees], REVS)[PAGE].steps?.[paired].warn, undefined, "an override's own steps keep their own")
})
