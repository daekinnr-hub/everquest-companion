// overlayCategories.test.mts — every overlay is listed under a group (owner, 2026-11-28: "too many
// overlays, can we group them into categories with headers?"). The title bar's Overlay menu and
// Preferences → Overlays → Show overlays both group by shared/overlayCategories.ts; a kind with no
// group would drop out of both lists.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { OVERLAY_KINDS, type OverlayKind } from '../src/shared/types'
import {
  OVERLAY_CATEGORY_LABEL,
  OVERLAY_CATEGORY_ORDER,
  OVERLAY_KIND_CATEGORY,
  groupByCategory
} from '../src/shared/overlayCategories'

const src = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('every overlay kind has a group, and every group a header', () => {
  for (const kind of OVERLAY_KINDS) {
    const category = OVERLAY_KIND_CATEGORY[kind]
    assert.ok(category !== undefined, `${kind} has no group: add it to OVERLAY_KIND_CATEGORY`)
    assert.ok(OVERLAY_CATEGORY_ORDER.includes(category), `${kind}'s group ${category} is not in the list order`)
  }
  assert.deepEqual(Object.keys(OVERLAY_KIND_CATEGORY).sort(), [...OVERLAY_KINDS].sort(), 'no stale kind in the map')
  for (const category of OVERLAY_CATEGORY_ORDER) {
    assert.ok(OVERLAY_CATEGORY_LABEL[category].length > 0, `${category} has no header`)
  }
})

test('grouping keeps every kind once, in group order and in the given order inside a group', () => {
  const groups = groupByCategory(OVERLAY_KINDS, (k) => k)
  const flat = groups.flatMap((g) => g.items)
  assert.equal(flat.length, OVERLAY_KINDS.length)
  assert.equal(new Set(flat).size, OVERLAY_KINDS.length)
  assert.deepEqual(groups.map((g) => g.category), OVERLAY_CATEGORY_ORDER, 'every group has a kind, in order')
  for (const g of groups) {
    assert.equal(g.label, OVERLAY_CATEGORY_LABEL[g.category])
    const inOrder = OVERLAY_KINDS.filter((k) => OVERLAY_KIND_CATEGORY[k] === g.category)
    assert.deepEqual(g.items, inOrder, `${g.label} keeps the given order`)
  }
})

test('a group with nothing in it is left out', () => {
  const only: OverlayKind[] = ['xp', 'fight']
  const groups = groupByCategory(only, (k) => k)
  assert.deepEqual(groups.map((g) => [g.category, g.items]), [['combat', ['fight']], ['info', ['xp']]])
})

test('the menu, Preferences and the Overlays page draw one grouped list, and the menu lists every placeable kind', () => {
  const list = src('../src/renderer/src/components/OverlayToggleList.tsx')
  assert.match(list, /overlayListView\(OVERLAY_MENU_ROWS/, 'the rows are grouped by the shared map (overlayListView groups by it)')
  assert.match(src('../src/shared/overlayList.ts'), /groupByCategory\(rows, kindOf\)/)
  // Every kind but the two that appear by themselves has a row, so each one is under a header.
  for (const kind of OVERLAY_KINDS) {
    if (kind === 'toast' || kind === 'alertBanner') continue
    assert.ok(list.includes(`['${kind}', `), `${kind} has no row in the Overlay menu`)
  }
  const bar = src('../src/renderer/src/components/TitleBar.tsx')
  assert.match(bar, /overlayToggleItems\(\{[^}]*testid: 'overlay-menu'/, 'the title bar menu draws the shared rows')
  const prefs = src('../src/renderer/src/features/preferences/OverlayListSetting.tsx')
  assert.match(prefs, /<OverlayListPanel /, 'Preferences draws the same list')
  const page = src('../src/renderer/src/features/overlays/OverlaysView.tsx')
  assert.match(page, /<OverlayListPanel /, "the sidebar's Overlays page draws the same rows")
  assert.match(src('../src/renderer/src/components/OverlayListPanel.tsx'), /groupRows\(g, props\)/, 'the panel draws the menu\'s own rows')
  const view = src('../src/renderer/src/features/preferences/PreferencesView.tsx')
  assert.match(view, /items: \[\s*overlayListItem,/, 'the list leads Preferences → Overlays')
})
