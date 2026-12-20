// A closed achievement row is a fixed ROW_HEIGHT box (achievements/AchievementRow.tsx, the windowed list), so the one
// requirement line drawn under its name stays on ONE line, cut with an ellipsis and whole in its hover: a Slayer
// Conquest list of races wrapped to two lines at 1280 px and spilled onto the next row's progress bar (review
// 2026-12-16). An opened row's lines still wrap.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { registerHooks } from 'node:module'
import { withReactGlobal } from './reactGlobal.mts'
// Resolve the renderer's Vite alias for this isolated component render.
const aliases = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('@shared/') ? new URL(`../src/shared/${specifier.slice(8)}`, import.meta.url).href : specifier, context)
} })
const { ComponentLine } = await import('../src/renderer/src/features/achievements/AchievementLines')
aliases.deregister()
import type { BookAchievement, BookComponent, BookGroup } from '../src/shared/outputs/achievementBook'
import type { RowContext } from '../src/renderer/src/features/achievements/useAchievementsController'

const LINE: BookComponent = { line: 'Beetles, Cliknars, Corathus Beasts, Drachnids, Insects, Leeches, Mosquitoes, Spiders, Ursarachnids', done: false, have: 314, need: 5000 }
const ACH: BookAchievement = { name: "Don't Bug Me", done: false, components: [LINE] }
const GROUP: BookGroup = { category: 'Slayer: Conquest', family: 'Slayer', name: 'Conquest', achievements: [ACH] }
const CTX = { index: new Map(), mobs: new Map(), picks: { rows: new Map() }, pickable: false, onOpenZone: () => undefined } as unknown as RowContext

const draw = (bare: boolean): string => renderToStaticMarkup(createElement(ComponentLine, { group: GROUP, parent: ACH, component: LINE, ctx: CTX, depth: 0, bare }))

test("a closed row's own line is one line with an ellipsis, the whole line in its hover", (t) => {
  withReactGlobal(t)
  const html = draw(true)
  assert.match(html, /white-space:nowrap/, html)
  assert.match(html, /text-overflow:ellipsis/, html)
  assert.ok(html.includes(`title="${LINE.line}"`), 'the hover says the whole line')
  assert.match(html, /flex-wrap:nowrap/, 'its chips stay on the same line')
})

test("an opened row's lines still wrap", (t) => {
  withReactGlobal(t)
  const html = draw(false)
  assert.doesNotMatch(html, /text-overflow:ellipsis/)
  assert.doesNotMatch(html, /title="Beetles/)
})
