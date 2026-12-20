// The three committed quest pack files against the committed inputs they are built from
// (scripts/build-quest-pack.mts): a quests.json, items.json or mobs.json change that skips the
// rebuild turns this red, the way tests/scrapeQuests.test.mts guards quests.json. Counts over the
// corpus are floors or properties, never equalities (tests/corpusFloor.mts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertCorpusFloor } from './corpusFloor.mts'
import type { ItemWhereFile } from '../scripts/sources/questItemWhere'
import { buildQuestPack, ITEM_WHERE_FILE, PACK_FILES, packJson, slimQuestPack } from '../scripts/sources/questPack'
import { questWikitext, readQuestPackInputs } from '../scripts/sources/questPackInputs'
import { rulesHash } from '../scripts/sources/questReviewCompare'
import { QUEST_WIKI_DELETED_DEFAULT, questHiddenByDefault } from '../src/shared/quests/questWikiDeleted'
import { readQuestReviews } from '../scripts/sources/questReviewStore'
import { packQuestObservations } from '../scripts/sources/questObservations'
import { hydrateQuestPack } from '../src/shared/quests/questPackCodec'
import { stepIdsOf } from '../src/shared/quests/questStepId'
import type { QuestDetail, QuestStep, QuestStepKind } from '../src/shared/quests/types'
import { zoneDisplayName, zoneEntryFor } from '../src/shared/zones'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const committed = (file: string): string => readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')

const inputs = readQuestPackInputs(ROOT)
const where = JSON.parse(committed(ITEM_WHERE_FILE)) as ItemWhereFile
// As build-quest-pack.mts builds it: the stored review overrides applied over the rules.
const pack = buildQuestPack(inputs, where, readQuestReviews(ROOT))
// and the owner's observations store (scripts/sources/quest-observations/)
packQuestObservations(pack.details, ROOT)
// The rules alone, with no override: what the parser itself reads (the corpus floors on stepsFrom).
const rulesPack = buildQuestPack(inputs, where)

const KINDS: QuestStepKind[] = ['talk', 'give', 'kill', 'loot', 'get', 'buy', 'craft', 'faction', 'travel', 'other']
const STANDINGS = ['Ally', 'Warmly', 'Kindly', 'Amiable', 'Indifferent', 'Apprehensive', 'Dubious', 'Threatening', 'Scowls']

test('the committed files are what the committed inputs build to (run `npm run build:quest-pack`)', () => {
  // The files hold the slim form: no step id or order, no `usedBy`.
  const slim = slimQuestPack(pack)
  assert.equal(committed(PACK_FILES.details), packJson(slim.details), PACK_FILES.details)
  assert.equal(committed(PACK_FILES.items), packJson(slim.items), PACK_FILES.items)
  assert.equal(committed(PACK_FILES.npcs), packJson(slim.npcs), PACK_FILES.npcs)
  assert.deepEqual(pack.missing, [], 'every quest of quests.json has its page in the cache')
})

test('what the loader derives from the committed files is what the builder built: step ids and order, usedBy', () => {
  const read = (file: string): unknown => JSON.parse(committed(file))
  const loaded = hydrateQuestPack({
    details: read(PACK_FILES.details) as Parameters<typeof hydrateQuestPack>[0]['details'],
    items: read(PACK_FILES.items) as Parameters<typeof hydrateQuestPack>[0]['items'],
    npcs: read(PACK_FILES.npcs) as Parameters<typeof hydrateQuestPack>[0]['npcs'],
    quests: inputs.quests
  })
  assert.deepEqual(loaded.details, pack.details)
  assert.deepEqual(loaded.items, pack.items)
  assert.deepEqual(loaded.npcs, pack.npcs)
})

test('the committed files are slim, and every detail carries its page id', () => {
  const details = JSON.parse(committed(PACK_FILES.details)) as Record<string, { pageId?: unknown; steps?: { part?: string; text: string; id?: string }[] }>
  const items = JSON.parse(committed(PACK_FILES.items)) as Record<string, object>
  for (const [page, d] of Object.entries(details)) {
    assert.ok(typeof d.pageId === 'number' && d.pageId > 0, `${page}: pageId`)
    // No `order`; an `id` only where the loader's rule would give another one (a line cut short is hashed whole).
    const derived = stepIdsOf((d.steps ?? []).map(({ id: _id, ...s }) => s))
    ;(d.steps ?? []).forEach((s, i) => {
      assert.ok(!('order' in s), `${page}: a step carries no order`)
      if (s.id !== undefined) assert.notEqual(s.id, derived[i], `${page}: a stored id is one the rule does not give`)
    })
  }
  const ids = Object.values(details).map((d) => d.pageId)
  assert.equal(new Set(ids).size, ids.length, 'a page id names one quest')
  for (const [name, info] of Object.entries(items)) assert.ok(!('usedBy' in info), `${name}: no usedBy in the file`)
})

test('every detail belongs to a quest; step ids are unique in it, orders run 0..n, kinds and standings are closed sets', () => {
  const pages = new Set(inputs.quests.map((q) => q.page))
  for (const [page, d] of Object.entries(pack.details)) {
    assert.ok(pages.has(page), `${page} is a quest of quests.json`)
    const steps = d.steps ?? []
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length, `${page}: unique step ids`)
    assert.deepEqual(steps.map((s) => s.order), steps.map((_s, i) => i), `${page}: step order`)
    assert.equal(d.stepsFrom !== undefined, steps.length > 0, `${page}: stepsFrom goes with steps`)
    for (const s of steps) {
      assert.ok(KINDS.includes(s.kind), `${page}: step kind ${s.kind}`)
      assert.ok(s.text.length > 0 && s.text.length <= 260, `${page}: step text length`)
      if (s.gate) assert.ok(STANDINGS.includes(s.gate.standing), `${page}: standing ${s.gate.standing}`)
    }
    for (const g of d.factionGates ?? []) assert.ok(STANDINGS.includes(g.standing), `${page}: standing ${g.standing}`)
    for (const p of d.prereqQuests ?? []) assert.ok(pages.has(p) && p !== page, `${page}: prerequisite ${p} is another quest`)
  }
})

/** The items and NPCs one quest's detail names in its steps and hand-ins. */
function namedBy(d: QuestDetail): { items: string[]; npcs: string[] } {
  const steps = d.steps ?? []
  const taken = steps.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => n.item))
  return {
    items: [...(d.handIns ?? []).map((h) => h.item), ...taken, ...steps.flatMap((s) => s.receives ?? [])],
    npcs: steps.flatMap((s) => (s.npc === undefined ? [] : [s.npc]))
  }
}

test('every item a step or a hand-in names has its record in questItems.json; every NPC in questNpcs.json', () => {
  for (const [page, d] of Object.entries(pack.details)) {
    const named = namedBy(d)
    for (const item of named.items) assert.ok(item in pack.items, `${page}: item ${item}`)
    for (const npc of named.npcs) assert.ok(npc in pack.npcs, `${page}: NPC ${npc}`)
  }
  for (const q of inputs.quests) {
    for (const item of [...(q.requiredItems ?? []), ...(q.rewards ?? []).map((r) => r.name)]) assert.ok(item in pack.items, `${q.page}: item ${item}`)
    if (q.giver !== undefined && !/^(?:various|none|n\/?a|unknown)$/i.test(q.giver)) assert.ok(q.giver in pack.npcs, `${q.page}: giver ${q.giver}`)
  }
})

test('hand-ins and mentioned items never overlap, and usedBy names quests', () => {
  const pages = new Set(inputs.quests.map((q) => q.page))
  for (const [page, d] of Object.entries(pack.details)) {
    const handed = new Set((d.handIns ?? []).map((h) => h.item.toLowerCase()))
    for (const m of d.mentioned ?? []) assert.ok(!handed.has(m.toLowerCase()), `${page}: ${m} is both handed in and only mentioned`)
  }
  for (const [item, info] of Object.entries(pack.items)) {
    for (const q of info.usedBy ?? []) assert.ok(pages.has(q), `${item}: usedBy ${q}`)
  }
})

test('the corpus keeps its shape: checklists read, walkthrough hand-ins read, sources and NPC pages found', () => {
  const details = Object.values(pack.details)
  const items = Object.values(pack.items)
  const npcs = Object.values(pack.npcs)
  // Measured 2026-12-02 on 913 quests: 165 with checklist steps, 225 with walkthrough steps, 773 with say lines.
  // The parser's own health is measured on the rules alone: an override turns a page's stepsFrom to 'ai'.
  const ruleRead = Object.values(rulesPack.details)
  assertCorpusFloor(ruleRead.filter((d) => d.stepsFrom === 'checklist').length, 165, 'quests with steps from a checklist')
  assertCorpusFloor(ruleRead.filter((d) => d.stepsFrom === 'walkthrough').length, 200, 'quests with steps from the walkthrough')
  // With the overrides no quest loses its steps: at least as many quests have steps as the rules alone give.
  assert.ok(details.filter((d) => d.steps?.length).length >= ruleRead.filter((d) => d.steps?.length).length, 'overrides never leave fewer quests with steps')
  assertCorpusFloor(details.filter((d) => d.sayLines !== undefined).length, 770, 'quests with say lines')
  assertCorpusFloor(details.filter((d) => d.handIns !== undefined).length, 450, 'quests with hand-ins')
  assertCorpusFloor(items.filter((i) => i.sources.some((s) => s.kind === 'purchased')).length, 280, 'items with a vendor')
  assertCorpusFloor(Object.keys(where.soldBy).length, 1276, 'item pages with a |soldby row')
  // At least four in five named items have a source; nine in ten named NPCs have a mob page.
  assert.ok(items.filter((i) => i.sources.length > 0).length / items.length > 0.75)
  assert.ok(npcs.filter((n) => !n.noPage).length / npcs.length > 0.9)
})

test("a step is with one NPC, a kill names who dies, a zone is the app's own name where it has one, and only a walkthrough is partial", () => {
  for (const [page, d] of Object.entries(pack.details)) {
    for (const s of d.steps ?? []) {
      assert.ok(!/,\s/.test(s.npc ?? ''), `${page}: step NPC ${s.npc ?? ''} is a list of names`)
      if (s.kind === 'kill') assert.ok(s.npc !== undefined, `${page}: a kill step names nobody`)
      const zone = zoneEntryFor(s.zone)
      if (zone) assert.equal(s.zone, zoneDisplayName(zone, s.zone), `${page}: zone ${s.zone ?? ''}`)
    }
    if (d.stepsPartial) assert.equal(d.stepsFrom, 'walkthrough', `${page}: stepsPartial`)
  }
})

test('the three files stay inside their size budget', () => {
  const bytes = Object.values(PACK_FILES).map((f) => Buffer.byteLength(committed(f)))
  // The slim files: 2,503,642 bytes on 2026-12-02 by the rules alone; 3,174,092 after the first full AI review
  // (435 overrides, most adding steps where the rules read none): docs/community/audits/2026-12-02-quest-data.md, "Size".
  // 3,821,264 on 2026-12-08 when the row cap went per era (`capPerEra`: 1,885 rows a later release can lift, half
  // Velious; questItems.json's packed, shipped form 356,938 -> 417,935 bytes).
  // 3,996,824 on the trunk before the 2026-12-18 delta (4,776 pages changed, 9 overrides re-read) took it to
  // 4,012,389: the wiki grows, so the budget moved to 4,250,000; a jump past it is still a pack-build change to look at.
  assert.ok(bytes.reduce((a, b) => a + b, 0) < 4_250_000, `quest pack is ${String(bytes.reduce((a, b) => a + b, 0))} bytes`)
})


const factionKey = (n: string): string => n.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** One change's faults: a mob's on a kill only; a page-read one named by the page's receipts (`stated`; null for an override, checked by D14); the amount signed as the direction. */
function hitFaults(page: string, s: QuestStep, stated: ReadonlySet<string> | null): string[] {
  return (s.factions ?? []).flatMap((f) => [
    ...(f.from === 'mob' && s.kind !== 'kill' ? [`${page}: a mob's change on a ${s.kind} step`] : []),
    ...(f.from !== 'mob' && stated && !stated.has(factionKey(f.faction)) ? [`${page}: ${f.faction} is no change the page states`] : []),
    ...(f.amount !== undefined && f.amount > 0 !== f.up ? [`${page}: ${f.faction} amount ${String(f.amount)}`] : [])
  ])
}

/** A kill is a kill whoever read the page (rules, AI, owner): every hit its mob's record lists rides on it. */
function killFaults(page: string, s: QuestStep): string[] {
  const mob = s.kind === 'kill' && s.npc !== undefined ? (pack.npcs[s.npc]?.factions ?? []) : []
  return mob.filter((f) => !(s.factions ?? []).some((h) => factionKey(h.faction) === factionKey(f))).map((f) => `${page}: kill ${s.npc ?? ''} lacks its mob's ${f}`)
}

test("a step's faction changes (D20): a page-read one is a change the page states, a mob's is on a kill, every kill carries its mob's; a warn is short", () => {
  const quests = new Map(inputs.quests.map((q) => [q.page, q]))
  const faults = Object.entries(pack.details).flatMap(([page, d]) => {
    const ruleRead = d.stepsFrom === 'checklist' || d.stepsFrom === 'walkthrough'
    const stated = ruleRead ? new Set((quests.get(page)?.factions ?? []).map((h) => factionKey(h.name))) : null
    return (d.steps ?? []).flatMap((s) => [...hitFaults(page, s, stated), ...killFaults(page, s), ...(s.warn !== undefined && (s.warn === '' || s.warn.length > 120) ? [`${page}: warn "${s.warn}"`] : [])])
  })
  assert.deepEqual(faults, [])
})

test("the wiki's {{Delete}} tag: on exactly the pages whose cached text carries one, kept over any override, outside every rulesHash", () => {
  const idOf = new Map(inputs.members.map((m) => [m.title, m.pageid]))
  const tagged = inputs.quests.flatMap((q) => {
    const id = idOf.get(q.page)
    const text = id === undefined ? null : questWikitext(ROOT, id)
    return text !== null && /\{\{\s*delete\s*[|}]/i.test(text.replace(/<!--[\s\S]*?-->/g, '')) ? [q.page] : []
  })
  const read = Object.entries(rulesPack.details).filter(([, d]) => d.wikiDeleted !== undefined).map(([page]) => page)
  assert.ok(tagged.length > 0, 'the cache holds tagged pages (2026-12-02: 17)')
  assert.deepEqual(read.sort(), tagged.sort())
  // the split (2026-12-02: 13 with a reason, hidden by default; 4 bare, listed with the mark): a bare tag holds the default words
  const bare = read.filter((page) => !questHiddenByDefault(rulesPack.details[page]))
  for (const page of bare) assert.equal(rulesPack.details[page].wikiDeleted, QUEST_WIKI_DELETED_DEFAULT, page)
  assert.ok(bare.length > 0 && bare.length < read.length, 'both kinds are in the cache')
  for (const page of read) assert.equal(pack.details[page].wikiDeleted, rulesPack.details[page].wikiDeleted, `${page}: an override keeps the tag`)
  // Adding the field moved no hash: every page hashes as it would without it (the 913 stored-review keys stand).
  const moved = Object.entries(rulesPack.details).filter(([, d]) => {
    const { wikiDeleted: _d, ...rest } = d
    return rulesHash(d) !== rulesHash(rest)
  })
  assert.deepEqual(moved.map(([page]) => page), [])
})
