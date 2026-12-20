// The chat panel's phone-chat groups and the chat table's gap bands (src/shared/chatGroups.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ChatRow } from '../src/shared/chat'
import { CHAT_GAP_DEFAULT, bubbleSpot, chatGapChoiceLabel, chatTableItems, gapLabel, groupChat, minutesMs, readChatGap } from '../src/shared/chatGroups'

let seq = 0
const MIN = 60_000
const row = (c: ChatRow['c'], w: string, t: number, more: { to?: string; n?: string } = {}): ChatRow => ({ i: ++seq, t: t * MIN, c, w, m: `m${String(seq)}`, ...more })
const GAP10 = minutesMs(10)

test('consecutive tells from one person form one group; a reply starts the next', () => {
  const rows = [row('tell', 'Notchopain', 0), row('tell', 'Notchopain', 1), row('tell', 'You', 2, { to: 'Notchopain' }), row('tell', 'You', 2, { to: 'Notchopain' }), row('tell', 'Notchopain', 3)]
  const g = groupChat(rows, GAP10)
  assert.deepEqual(
    g.map((x) => x.rows.length),
    [2, 2, 1]
  )
  assert.deepEqual(
    g.map((x) => x.mine),
    [false, true, false]
  )
  assert.equal(g[1].to, 'Notchopain')
  assert.equal(g[1].who, 'You')
})

test('a tell you send to another person, or a line on another channel, starts a new group', () => {
  const rows = [row('tell', 'You', 0, { to: 'Kamas' }), row('tell', 'You', 0, { to: 'Gudor' }), row('guild', 'You', 0), row('group', 'You', 0), row('channel', 'You', 0, { n: 'General' }), row('channel', 'You', 0, { n: 'Trade' })]
  assert.equal(groupChat(rows, GAP10).length, 6)
})

test('the same speaker on the same channel joins until the gap is longer than the setting', () => {
  const rows = [row('guild', 'Malkil', 0), row('guild', 'Malkil', 10), row('guild', 'Malkil', 21), row('guild', 'Malkil', 22)]
  const g = groupChat(rows, GAP10)
  // 10 min exactly is not longer than the setting: one group; the 11 min pause starts a new one under a divider
  assert.deepEqual(
    g.map((x) => x.rows.length),
    [2, 2]
  )
  assert.equal(g[0].divider, true)
  assert.equal(g[0].gap, null)
  assert.equal(g[0].prevT, null)
  assert.equal(g[1].divider, true)
  assert.equal(g[1].gap, 11 * MIN)
  assert.equal(g[1].prevT, 10 * MIN)
  // at 30 min the pause is not a gap: one group
  assert.equal(groupChat(rows, minutesMs(30)).length, 1)
})

test('a group that starts because the speaker changed has no divider', () => {
  const g = groupChat([row('guild', 'Malkil', 0), row('guild', 'You', 1)], GAP10)
  assert.equal(g[1].divider, false)
  assert.equal(g[1].gap, null)
  assert.equal(g[1].prevT, 0)
})

test('no rows, no groups', () => {
  assert.deepEqual(groupChat([], GAP10), [])
})

test('bubble spots give joined corners', () => {
  assert.equal(bubbleSpot(0, 1), 'only')
  assert.deepEqual(
    [0, 1, 2].map((i) => bubbleSpot(i, 3)),
    ['first', 'mid', 'last']
  )
})

test('the gap setting reads 10, 30 or 60 and defaults to 10', () => {
  assert.equal(readChatGap(30), 30)
  assert.equal(readChatGap(60), 60)
  assert.equal(readChatGap(15), CHAT_GAP_DEFAULT)
  assert.equal(readChatGap('30'), CHAT_GAP_DEFAULT)
  assert.equal(readChatGap(null), 10)
  assert.equal(chatGapChoiceLabel(10), '10 min')
  assert.equal(chatGapChoiceLabel(60), '1 hour')
})

test('a gap reads in minutes, hours and days', () => {
  assert.equal(gapLabel(45 * MIN), '45 min')
  assert.equal(gapLabel(10_000), '1 min')
  assert.equal(gapLabel(60 * MIN), '1 h')
  assert.equal(gapLabel(65 * MIN), '1 h 5 min')
  assert.equal(gapLabel(26 * 60 * MIN), '1 d 2 h')
  assert.equal(gapLabel(48 * 60 * MIN), '2 d')
})

test('the table gets a band between rows more than the gap apart, newest first', () => {
  const rows = [row('channel', 'Yellow', 100, { n: 'General' }), row('channel', 'Keysier', 92, { n: 'General' }), row('channel', 'Obidahs', 47, { n: 'General' })]
  const items = chatTableItems(rows, GAP10, 'desc')
  assert.deepEqual(
    items.map((x) => x.kind),
    ['row', 'row', 'gap', 'row']
  )
  const band = items[2]
  assert.ok(band.kind === 'gap')
  assert.equal(band.gap, 45 * MIN)
  assert.equal(band.from, 47 * MIN)
  assert.equal(band.to, 92 * MIN)
  assert.equal(band.key, `gap:${String(rows[2].i)}`)
})

test('oldest first gets the same bands; the 8 min pause never gets one; a wider setting drops the 18 min one', () => {
  const rows = [row('guild', 'A', 0), row('guild', 'B', 18), row('guild', 'C', 26), row('guild', 'D', 71)]
  const kinds = (gap: number): string[] => chatTableItems(rows, gap, 'asc').map((x) => x.kind)
  assert.deepEqual(kinds(GAP10), ['row', 'gap', 'row', 'row', 'gap', 'row'])
  assert.deepEqual(kinds(minutesMs(30)), ['row', 'row', 'row', 'gap', 'row'])
  assert.deepEqual(kinds(minutesMs(60)), ['row', 'row', 'row', 'row'])
})

test('sorted by another column, no bands', () => {
  const rows = [row('guild', 'A', 0), row('guild', 'B', 300)]
  assert.deepEqual(
    chatTableItems(rows, GAP10, null).map((x) => x.kind),
    ['row', 'row']
  )
})
