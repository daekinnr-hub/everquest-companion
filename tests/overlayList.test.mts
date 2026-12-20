// overlayList.test.mts: the overlay on/off lists' stars, Favorites only and folding headers (owner, 2026-12-17:
// "we need collapsable headers now for this drop down overlay thing, and potentially 2 favorates so they can
// favorite an overlay and a option to only show favoriates"; "that same functionality needs to extend to this page").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { OVERLAY_KINDS, type OverlayKind } from '../src/shared/types'
import { OVERLAY_CATEGORY_ORDER } from '../src/shared/overlayCategories'
import {
  hiddenWords,
  OVERLAY_FAVORITES_KEY,
  overlayFavoritesOnlyKey,
  overlayFoldsKey,
  overlayListView,
  onWords,
  readFolds,
  readStoredIds,
  toggledIds
} from '../src/shared/overlayList'

const KINDS: OverlayKind[] = ['fight', 'overall', 'buffs', 'xp', 'events']
const closed = Object.fromEntries(OVERLAY_KINDS.map((k) => [k, false])) as Record<OverlayKind, boolean>
const open = { ...closed, fight: true, xp: true }
const view = (favorites: OverlayKind[], only: boolean, folded: ('combat' | 'timers' | 'world' | 'info')[] = []) =>
  overlayListView(KINDS, (k) => k, { open, favorites, only, folded })

test('a stored list reads back as known ids in their own order; anything else is empty', () => {
  assert.deepEqual(readStoredIds('["xp","nope","fight"]', OVERLAY_KINDS), ['fight', 'xp'])
  assert.deepEqual(readStoredIds(null, OVERLAY_KINDS), [])
  assert.deepEqual(readStoredIds('{bad', OVERLAY_KINDS), [])
  assert.deepEqual(readStoredIds('"xp"', OVERLAY_KINDS), [])
  assert.deepEqual(readFolds('["info","combat"]'), ['combat', 'info'])
})

test('a star goes on and off, and the last one off clears the key', () => {
  assert.equal(toggledIds<OverlayKind>([], 'xp'), '["xp"]')
  assert.equal(toggledIds<OverlayKind>(['xp', 'fight'], 'xp'), '["fight"]')
  assert.equal(toggledIds<OverlayKind>(['xp'], 'xp'), null)
})

test('the stars are one list; Favorites only and the folds are each place\'s own', () => {
  assert.equal(OVERLAY_FAVORITES_KEY, 'eq.overlays.favorites')
  assert.notEqual(overlayFavoritesOnlyKey('menu'), overlayFavoritesOnlyKey('page'))
  assert.notEqual(overlayFoldsKey('menu'), overlayFoldsKey('page'))
})

test('the groups say how many are on, and a folded one keeps its count', () => {
  const v = view([], false, ['combat'])
  assert.equal(v.flat, null)
  const combat = v.groups.find((g) => g.category === 'combat')
  assert.deepEqual([combat?.folded, combat?.on, combat?.items.length], [true, ['fight'], 2])
  const info = v.groups.find((g) => g.category === 'info')
  assert.deepEqual([info?.folded, info?.on], [false, ['xp']])
  assert.equal(onWords(0, 3), 'none on')
  assert.equal(onWords(2, 5), '2 of 5 on')
})

test('Favorites only is flat, in list order, and says what it leaves out and how many of those are on', () => {
  const v = view(['events', 'fight'], true, [...OVERLAY_CATEGORY_ORDER])
  assert.deepEqual(v.flat, ['fight', 'events'], 'no header, no fold, the list order')
  assert.deepEqual([v.hidden, v.hiddenOn], [3, 1], 'xp is on and not a favorite')
  assert.equal(hiddenWords(1), 'not favorites, 1 of them on')
  assert.equal(hiddenWords(0), 'not favorites')
})

test('with no star Favorites only has nothing to list, so the groups are drawn', () => {
  const v = view([], true)
  assert.equal(v.flat, null)
  assert.equal(v.hidden, 0)
})

test('the menu and the page draw these rules, each with its own place', () => {
  const src = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8')
  const list = src('../src/renderer/src/components/OverlayToggleList.tsx')
  assert.match(list, /overlayListView\(OVERLAY_MENU_ROWS/)
  assert.match(list, /aria-expanded=\{!group\.folded\}/, 'a header is a fold a screen reader can read')
  assert.match(list, /data-testid=\{`\$\{props\.testid\}-star-\$\{kind\}`\}/)
  assert.match(src('../src/renderer/src/components/useOverlayList.ts'), /useRawPref\(OVERLAY_FAVORITES_KEY\)/)
  assert.match(src('../src/renderer/src/features/preferences/OverlayListSetting.tsx'), /useOverlayList\('page'\)/)
})
