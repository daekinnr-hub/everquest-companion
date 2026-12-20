// overlaysPage.test.mts — the sidebar's Config → Overlays page (owner, 2026-11-28: "I don't see the
// overlay as a tab/page in the sidebar under config as a 2ndary location?") and the indent under
// the overlay list's group headers ("as usual, indent under categories please a little").
//
// Source checks: the page is wiring, and what it wires is shared code. What each test pins is that
// the three places that list the overlays (the title bar's menu, Preferences → Overlays, this page)
// keep drawing the SAME components, so they cannot drift.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8')
const NAV = src('../src/renderer/src/components/NavDrawer.tsx')
const VIEWS = src('../src/renderer/src/appViews.ts')
const APP = src('../src/renderer/src/App.tsx')
const BAR = src('../src/renderer/src/components/TitleBar.tsx')
const LIST = src('../src/renderer/src/components/OverlayToggleList.tsx')
const PAGE = src('../src/renderer/src/features/overlays/OverlaysView.tsx')

test('the Config / Tools group lists the Mote calculator, Alerts, Macros, Overlays, Timers, in that order', () => {
  const config = NAV.slice(NAV.indexOf("id: 'config'"), NAV.indexOf('const groupOpenKey'))
  const rows = [...config.matchAll(/\{ view: '(\w+)'/g)].map((m) => m[1])
  assert.deepEqual(rows, ['motes', 'alerts', 'macros', 'overlays', 'timers'])
})

test('the Overlays row wears the title bar Overlay button icon', () => {
  assert.match(NAV, /\{ view: 'overlays', icon: <PictureInPictureAltIcon \/> \}/)
  assert.match(BAR, /<PictureInPictureAltIcon \/>\s*<Typography variant="caption"[^>]*>\s*Overlay\s*</)
})

test('overlays is a view the build can restore, named Overlays', () => {
  assert.match(VIEWS, /\| 'overlays'/, 'a member of the View union')
  assert.match(VIEWS, /overlays: 'Overlays',/, 'named once in VIEW_LABELS')
  const known = VIEWS.slice(VIEWS.indexOf('const KNOWN_VIEWS'), VIEWS.indexOf('export function loadStoredView'))
  assert.match(known, /'overlays',/, 'in KNOWN_VIEWS, so a restart lands back on it')
})

test('App draws the page above the no-characters gate, as it does Preferences', () => {
  const content = APP.slice(APP.indexOf('function ViewContent('))
  const page = content.indexOf("if (view === 'overlays') return <OverlaysView onOpenPrefs={openSection} />")
  assert.ok(page > 0, 'the view switch draws OverlaysView')
  assert.ok(page < content.indexOf('if (!hasCharacters)'), 'before the empty state that needs a character')
})

test('the page draws the shared rows and actions under its own test id', () => {
  assert.match(PAGE, /<OverlayListPanel overlayState=\{open\} onToggle=\{toggle\} reset=\{reset\} testid=\{OVERLAYS_PAGE_LIST\} list=\{list\} \/>/)
  assert.match(PAGE, /const list = useOverlayList\('page'\)/, 'the page keeps its own folds and Favorites only')
  assert.match(PAGE, /overlayActionItems\(\{[^}]*testid: OVERLAYS_PAGE_LIST \}\)/)
  assert.match(PAGE, /export const OVERLAYS_PAGE_LIST = 'overlays-page-list'/)
  assert.match(PAGE, /<OverlayResetDialog reset=\{reset\} \/>/, 'the reset buttons ask before they reset')
})

test('the page embeds the Preferences cards themselves, behind the Preferences gate', () => {
  assert.match(PAGE, /import \{ overlaysAppearanceItem \} from '\.\.\/preferences\/TextSizeSetting'/)
  assert.match(PAGE, /items: \[overlaysAppearanceItem\]/, 'the per-overlay size and transparency card')
  assert.match(PAGE, /rules\.items\.filter\(\(i\) => i\.id !== overlayListItem\.id\)/, 'Preferences → Overlays without its list')
  assert.match(PAGE, /<PrefsGate>[\s\S]*<PrefSectionBlock key=\{s\.id\} section=\{s\} \/>[\s\S]*<\/PrefsGate>/)
  // …and Preferences still draws the same two from the same descriptors.
  const appearance = src('../src/renderer/src/features/preferences/TextSizeSetting.tsx')
  assert.match(appearance, /navMenuItem\(SIZE_WORDS\),\s*overlaysAppearanceItem\s*\]/)
  const prefs = src('../src/renderer/src/features/preferences/PreferencesView.tsx')
  assert.match(prefs, /export function overlaysSection\(\): PrefSection/)
  assert.match(prefs, /buildSections[\s\S]*overlaysSection\(\),/)
})

test('the title bar menu keeps its rows and its action rows, now from the shared list', () => {
  assert.match(BAR, /overlayToggleItems\(\{[^}]*testid: 'overlay-menu', list \}\)/)
  assert.match(BAR, /const list = useOverlayList\('menu'\)/, 'the menu keeps its own folds and Favorites only')
  assert.match(BAR, /overlayActionItems\(\{ tray, setTray, reset, testid: 'overlay-menu' \}\)/)
  assert.match(BAR, /const \[tray, setTray\] = useCloseToTrayMirror\(\)/, 'read in the button, before the menu opens')
  // The menu's test ids are the same strings they were: <testid>-close-to-tray, -raise, -reset.
  for (const id of ['close-to-tray', 'raise', 'reset']) {
    assert.ok(LIST.includes(`data-testid={\`\${p.testid}-${id}\`}`), `${id} row`)
  }
})

test('rows sit a little in from their group header; headers and actions stay flush', () => {
  assert.match(LIST, /const GROUP_ROW_SX = \{ pl: '28px' \}/, 'the 16px gutter plus 12px')
  assert.match(LIST, /const ROW_SX = \{ \.\.\.GROUP_ROW_SX,/, 'a row takes the indent')
  const row = LIST.slice(LIST.indexOf('function OverlayRow('), LIST.indexOf('function GroupHeader('))
  assert.match(row, /<MenuItem dense data-testid=\{`\$\{props\.testid\}-\$\{kind\}`\} sx=\{ROW_SX\}/)
  const header = LIST.slice(LIST.indexOf('function GroupHeader('), LIST.indexOf('function FavoritesOnlyRow('))
  assert.doesNotMatch(header, /\bpl:|GROUP_ROW_SX/, 'the header keeps its own gutter')
  const actions = LIST.slice(LIST.indexOf('export function overlayActionItems'))
  assert.doesNotMatch(actions, /GROUP_ROW_SX|\bpl:/, 'the action rows keep theirs')
})

test('the drawer scrolls only when it must, and no row wears a beta chip', () => {
  // "always allow a scrollbar but only if it needs it"; "everything's beta lol" (owner, 2026-11-28).
  const paper = NAV.slice(NAV.indexOf("'& .MuiDrawer-paper'"), NAV.indexOf('...navVars(menu)'))
  assert.match(paper, /overflowY: 'auto'/)
  assert.doesNotMatch(NAV, /label="beta"|\bBETA\b|<Chip\b/)
})
