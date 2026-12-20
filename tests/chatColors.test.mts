// The Chat tab's channel colours from the game's eqclient.ini [TextColors] (src/shared/chatColors.ts), and the
// filters added with them (src/shared/chat.ts: Hide mine, the panel's own search).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CHAT_BACKGROUND, STOCK_CHAT_COLORS, chatColorsFrom, chatKeyColor, contrast, parseTextColors, readableOn } from '../src/shared/chatColors'
import { filterChat, chatSearchText, panelRows, type ChatRow } from '../src/shared/chat'

const INI = readFileSync(new URL('./fixtures/eqclient-textcolors.ini', import.meta.url), 'utf8')

test('the [TextColors] section is read slot by slot; the same keys in another section are ignored', () => {
  const user = parseTextColors(INI)
  assert.deepEqual(user[1], [255, 255, 255])
  // the fixture's tell is 200,40,190 (the stock 190 changed), and [News] has a stray User_2_Red=1
  assert.deepEqual(user[2], [200, 40, 190])
  assert.deepEqual(user[36], [125, 75, 175])
  assert.deepEqual(user[72], [0, 200, 200])
  assert.equal(user[8], undefined)
})

test('an incomplete triple is dropped and values are clamped', () => {
  const user = parseTextColors('[TextColors]\nUser_3_Red=300\nUser_3_Green=-5\nUser_3_Blue=10\nUser_4_Red=1\n')
  assert.deepEqual(user[3], [255, 0, 10])
  assert.equal(user[4], undefined)
})

test("the player's colour wins over stock, and every colour reads on the dark page", () => {
  const own = chatColorsFrom(parseTextColors(INI))
  assert.equal(own.fromIni, true)
  assert.notEqual(own.colors.tell, STOCK_CHAT_COLORS.colors.tell)
  for (const c of Object.values(own.colors)) {
    const rgb = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)) as [number, number, number]
    assert.ok(contrast(rgb, CHAT_BACKGROUND) >= 4.5, `${c} reads on the page`)
  }
})

test('a dark game colour keeps its hue and is lifted; a bright one is unchanged', () => {
  const ooc = readableOn([0, 128, 0])
  assert.ok(ooc[1] > 128 && ooc[0] < ooc[1] && ooc[2] < ooc[1], `still green: ${String(ooc)}`)
  assert.ok(contrast(ooc, CHAT_BACKGROUND) >= 4.5)
  assert.deepEqual(readableOn([0, 255, 255]), [0, 255, 255])
})

test('no file: the stock colours; a numbered channel takes the channel colour', () => {
  assert.equal(chatColorsFrom(null).fromIni, false)
  assert.equal(chatKeyColor(STOCK_CHAT_COLORS, 'chan:General'), STOCK_CHAT_COLORS.colors.channel)
  assert.equal(chatKeyColor(STOCK_CHAT_COLORS, 'group'), STOCK_CHAT_COLORS.colors.group)
})

let seq = 0
const row = (c: ChatRow['c'], w: string, m: string, more: { n?: string; to?: string } = {}): ChatRow => ({ i: ++seq, t: seq, c, w, m, ...more })

test('Hide mine drops every line the player wrote, with "not group, not guild" alongside', () => {
  const rows = [
    row('channel', 'Obidahs', 'the companion app is safe', { n: 'General' }),
    row('channel', 'You', 'my companion app fork', { n: 'General' }),
    row('group', 'Kamas', 'companion app thingy'),
    row('tell', 'You', 'check the companion app', { to: 'Georgei' }),
    row('guild', 'Malkil', 'according to the companion app')
  ]
  const texts = rows.map(chatSearchText)
  const kept = filterChat(rows, texts, { hidden: ['group', 'guild'], q: 'companion app', who: '', hideMine: true })
  assert.deepEqual(
    kept.map((r) => r.w),
    ['Obidahs']
  )
  assert.equal(filterChat(rows, texts, { hidden: [], q: '', who: '' }).length, 5)
})

test("the panel's own search keeps only matching rows on its channels", () => {
  const rows = [row('tell', 'Amonti', 'reincarnation penalty'), row('tell', 'You', 'thanks', { to: 'Amonti' }), row('group', 'Kamas', 'penalty')]
  assert.deepEqual(
    panelRows(rows, ['tell'], 300, 'penalty').map((r) => r.m),
    ['reincarnation penalty']
  )
  assert.equal(panelRows(rows, ['tell'], 300).length, 2)
})
