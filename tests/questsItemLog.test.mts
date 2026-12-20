// The quest item warning as lines a player reads (owner, relayed 2026-12-02: "a message in the Event
// log"; "Don't warn on every loot"): the short words, a loot the plan already has enough of raising
// nothing anywhere, the line following its alert's switch and colour, the list per character, and the
// Event log's merge by time (shared/quests/questItemLog.ts, questLootWarn.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { appendQuestItemLog, EMPTY_QUEST_ITEM_LOG, eventLogRows, freshQuestItemLog, parseQuestItemLog, QUEST_ITEM_LOG_MAX, QUEST_STATUS_MAX, QUEST_STATUS_MAX_AGE_MS, questItemAlertFor, questItemLogEntry, questStatusChangeAt, questStatusLines, type QuestItemLogEntry } from '../src/shared/quests/questItemLog'
import { questItemWarning, questPlanItemNeeds, type QuestItemEvent, type QuestItemNeed } from '../src/shared/quests/questLootWarn'
import { ALERT_BANNER_COLOR_HEX } from '../src/shared/alertBanner'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS } from '../src/shared/quests/types'
import type { AlertDef, FeedEvent } from '../src/shared/types'
import { input, zimel } from './questsGraphFixtures.mts'

const key = (s: string): string => s.toLowerCase()
const need = (have: number, n: number): QuestItemNeed => ({ item: 'Bat Wing', need: n, have, quests: ['Bat Wing Soup'] })
const loot = (count = 1): QuestItemEvent => ({ kind: 'looted', item: 'Bat Wing', count })

/** Everything the watcher would do for one moment: the alert it fires and the line it writes, or nothing. */
function news(ev: QuestItemEvent, n: QuestItemNeed | undefined, defs: readonly AlertDef[]): { signal: string; entry: QuestItemLogEntry } | null {
  const w = questItemWarning(ev, n)
  if (w === null) return null
  const alert = questItemAlertFor(defs, w.signal)
  return alert === null ? null : { signal: w.signal, entry: questItemLogEntry(w, alert, 1000, 0) }
}

const def = (signal: 'questItemKeep' | 'questItemOffer' | 'questItemLost', o: Partial<AlertDef> = {}): AlertDef => ({ id: signal, name: signal, enabled: true, trigger: { type: 'app', signal }, sound: { packId: 'p', soundId: 's' }, volume: 0, ...o })
const DEFS = [def('questItemKeep', { bannerColor: 'orange' }), def('questItemOffer', { bannerColor: 'red' }), def('questItemLost', { bannerColor: 'red' })]

test('the short lines the Event log and the Status section show', () => {
  assert.equal(questItemWarning(loot(), need(2, 4))?.short, 'Keep: Bat Wing, 2 of 4')
  assert.equal(questItemWarning({ kind: 'offered', item: 'Bat Wing', merchant: 'Olva' }, need(2, 4))?.short, 'Needed: Bat Wing offered to a merchant')
  assert.equal(questItemWarning({ kind: 'sold', item: 'Bat Wing', count: 1 }, need(1, 4))?.short, 'Sold: Bat Wing, now 1 of 4')
  assert.equal(questItemWarning({ kind: 'autosold', item: 'Bat Wing', count: 1 }, need(1, 4))?.short, 'Auto-sold: Bat Wing (Bat Wing Soup). Take it off auto-sell.')
  assert.equal(questItemWarning({ kind: 'destroyed', item: 'Bat Wing', count: 1 }, need(1, 4))?.short, 'Destroyed: Bat Wing, now 1 of 4')
  assert.equal(questItemWarning(loot(), need(2, 4))?.quest, 'Bat Wing Soup')
})

test('need 1, holding 1, a second looted: nothing at all, anywhere', () => {
  // have is read AFTER the loot (the held count already includes it)
  assert.equal(news(loot(), need(2, 1), DEFS), null, 'no alert, no Event log line, no Status line')
  assert.equal(news(loot(3), need(4, 1), DEFS), null, 'three more looted at once: still nothing')
})

test('need 4, holding 1, the second looted: one event', () => {
  const n = news(loot(), need(2, 4), DEFS)
  assert.equal(n?.signal, 'questItemKeep')
  assert.equal(n?.entry.line, 'Keep: Bat Wing, 2 of 4')
  assert.equal(news(loot(), need(4, 4), DEFS)?.signal, 'questItemKeep', 'the fourth of four is still needed')
  assert.equal(news(loot(), need(5, 4), DEFS), null, 'the fifth of four is not')
})

function planGraph(held: Record<string, number>, handIns = EMPTY_QUEST_EVIDENCE.handIns) {
  return buildQuestGraph(input([zimel], { inPlan: new Set([zimel.page]), progress: { ...EMPTY_QUEST_PROGRESS, plan: [zimel.page] }, evidence: { ...EMPTY_QUEST_EVIDENCE, held, handIns } }))
}

test('through the plan itself: a Cloth Shirt the plan needs once', () => {
  const second = questPlanItemNeeds(planGraph({ 'cloth shirt': 2 }), [zimel.page], {}, key).get('cloth shirt')
  assert.equal(second?.need, 1)
  assert.equal(news({ kind: 'looted', item: 'Cloth Shirt', count: 1 }, second, DEFS), null, 'already held one: the second is no news')
  const first = questPlanItemNeeds(planGraph({ 'cloth shirt': 1 }), [zimel.page], {}, key).get('cloth shirt')
  assert.equal(news({ kind: 'looted', item: 'Cloth Shirt', count: 1 }, first, DEFS)?.entry.line, 'Keep: Cloth Shirt, 1 of 1')
})

test('no event when the plan\'s steps for that item are done', () => {
  const handedIn = planGraph({ 'cloth shirt': 1 }, [{ ts: 1, npc: 'altunic jartin', item: 'Cloth Shirt', count: 1 }])
  const n = questPlanItemNeeds(handedIn, [zimel.page], {}, key).get('cloth shirt')
  assert.equal(n, undefined)
  assert.equal(news({ kind: 'looted', item: 'Cloth Shirt', count: 1 }, n, DEFS), null)
  assert.equal(news({ kind: 'offered', item: 'Cloth Shirt', merchant: 'x' }, n, DEFS), null)
  assert.equal(news({ kind: 'sold', item: 'Cloth Shirt', count: 1 }, n, DEFS), null)
})

test('a line follows its alert: switched off, no line; recoloured, the line takes the colour', () => {
  assert.equal(news(loot(), need(2, 4), [def('questItemKeep', { enabled: false })]), null, 'the Alerts tab switch is the off switch')
  assert.equal(news(loot(), need(2, 4), []), null, 'no alert at all')
  assert.equal(news(loot(), need(2, 4), DEFS)?.entry.color, ALERT_BANNER_COLOR_HEX.orange)
  assert.equal(news(loot(), need(2, 4), [def('questItemKeep', { bannerColor: 'blue' })])?.entry.color, ALERT_BANNER_COLOR_HEX.blue)
  assert.equal(news({ kind: 'offered', item: 'Bat Wing', merchant: 'x' }, need(2, 4), [def('questItemOffer')])?.entry.color, ALERT_BANNER_COLOR_HEX.red, 'no colour named: the seeded one')
})

const entry = (ts: number, line = `line ${String(ts)}`): QuestItemLogEntry => ({ id: String(ts), ts, signal: 'questItemKeep', line, quest: 'Q', color: '#69db7c' })

test('the list: per character, capped, read back safely', () => {
  let log = appendQuestItemLog(EMPTY_QUEST_ITEM_LOG, entry(1), 'Kam|freeport')
  log = appendQuestItemLog(log, entry(2), 'Kam|freeport')
  assert.deepEqual(log.entries.map((e) => e.ts), [1, 2])
  assert.deepEqual(appendQuestItemLog(log, entry(3), 'Bob|freeport').entries.map((e) => e.ts), [3], "another character's lines leave")
  for (let i = 0; i < QUEST_ITEM_LOG_MAX + 5; i++) log = appendQuestItemLog(log, entry(10 + i), 'Kam|freeport')
  assert.equal(log.entries.length, QUEST_ITEM_LOG_MAX)
  assert.deepEqual(parseQuestItemLog(JSON.stringify(log)), log)
  assert.deepEqual(parseQuestItemLog('{bad'), EMPTY_QUEST_ITEM_LOG)
  assert.deepEqual(parseQuestItemLog(JSON.stringify({ entries: [{ id: 'x', ts: 1, signal: 'nope', line: 'a' }, { id: 'y', ts: 2, signal: 'questItemLost', line: 'b', color: 'red' }] })).entries.map((e) => [e.id, e.color]), [['y', ALERT_BANNER_COLOR_HEX.red]])
  assert.deepEqual(freshQuestItemLog('Kam|freeport'), { character: 'Kam|freeport', entries: [] })
})

const feedRow = (ts: number): FeedEvent => ({ id: `f${String(ts)}`, kind: 'loot', ts, title: `item ${String(ts)}` })

test('the Event log: the quest lines merged into the feed by time, newest first', () => {
  const feed = [feedRow(50), feedRow(30), feedRow(10)]
  const log = { entries: [entry(20), entry(60), entry(40)] }
  const rows = eventLogRows(feed, log)
  assert.deepEqual(rows.map((r) => (r.kind === 'feed' ? `f${String(r.e.ts)}` : `q${String(r.q.ts)}`)), ['q60', 'f50', 'q40', 'f30', 'q20', 'f10'])
  assert.deepEqual(eventLogRows(feed, EMPTY_QUEST_ITEM_LOG).map((r) => r.kind), ['feed', 'feed', 'feed'])
  assert.equal(eventLogRows([], log).length, 3)
})

test('the Status section: the newest two, newest first, none older than ten minutes', () => {
  const now = 10_000_000
  const log = { entries: [entry(now - 11 * 60_000, 'old'), entry(now - 5_000, 'b'), entry(now - 60_000, 'a'), entry(now - 1_000, 'c')] }
  assert.deepEqual(questStatusLines(log, now).map((e) => e.line), ['c', 'b'])
  assert.deepEqual(questStatusLines({ entries: [entry(now - 11 * 60_000)] }, now), [], 'stale: empty, so the section takes no room')
  assert.deepEqual(questStatusLines(EMPTY_QUEST_ITEM_LOG, now), [])
  assert.equal(QUEST_STATUS_MAX, 2)
  assert.equal(QUEST_STATUS_MAX_AGE_MS, 10 * 60_000)
  const shown = questStatusLines(log, now)
  assert.equal(questStatusChangeAt(shown), now - 5_000 + QUEST_STATUS_MAX_AGE_MS + 1, 'the timer wakes when the older shown line leaves')
  assert.equal(questStatusChangeAt([]), null)
  assert.deepEqual(questStatusLines(log, now + QUEST_STATUS_MAX_AGE_MS - 2_000).map((e) => e.line), ['c'], 'nearly ten minutes on, one left')
})

test('the three moments read as the owner\'s examples in the Status section', () => {
  const now = 5_000
  let log = EMPTY_QUEST_ITEM_LOG
  const moments: [QuestItemEvent, QuestItemNeed][] = [
    [loot(), need(2, 4)],
    [{ kind: 'offered', item: 'Bat Wing', merchant: 'Olva' }, need(2, 4)],
    [{ kind: 'sold', item: 'Bat Wing', count: 1 }, need(1, 4)]
  ]
  moments.forEach(([ev, n], i) => {
    const w = questItemWarning(ev, n)
    assert.ok(w)
    log = appendQuestItemLog(log, questItemLogEntry(w, questItemAlertFor(DEFS, w.signal) ?? {}, now + i, i), 'Kam|freeport')
  })
  assert.deepEqual(questStatusLines(log, now + 10).map((e) => e.line), ['Sold: Bat Wing, now 1 of 4', 'Needed: Bat Wing offered to a merchant'])
  assert.deepEqual(questStatusLines(log, now + 10).map((e) => e.color), [ALERT_BANNER_COLOR_HEX.red, ALERT_BANNER_COLOR_HEX.red])
})
