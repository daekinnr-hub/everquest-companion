// Colorblind-friendly colours (owner, 2026-12-04; shared/goodBad.ts): the palette swap in theme.ts,
// the World map's marks, the colours' contrast on the app's grounds, the helpers every good / bad
// colour outside the tokens draws through, and the sites the sweep routed through them.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTheme } from '@mui/material/styles'
import {
  COLORBLIND_KEY,
  GOOD_BAD_COLORBLIND,
  GOOD_BAD_COLORBLIND_LIGHT,
  GOOD_BAD_STANDARD,
  GOOD_BAD_VAR,
  goodBadPalette,
  goodBadTint,
  goodBadVar,
  goodBadVars,
  readColorblind,
  withAlphaHex
} from '../src/shared/goodBad.ts'
import { contrastRatio } from '../src/shared/quests/questLegend.ts'
import { theme, themeFor } from '../src/renderer/src/theme/theme.ts'
import { WORLD_THEMES, WORLD_THEMES_COLORBLIND, worldTheme } from '../src/renderer/src/features/maps/world/worldTheme.ts'

const ROLES = ['good', 'bad', 'warn'] as const
const src = (rel: string): string => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

/** Hue in degrees of a `#rrggbb`. */
function hue(hex: string): number {
  const v = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => c / 255)
  const mx = Math.max(r, g, b)
  const d = mx - Math.min(r, g, b)
  if (d === 0) return 0
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

test('the standard look is the theme exactly as it was: same palette, nothing on :root', () => {
  // The options theme.ts built its one theme from before the switch existed.
  const before = createTheme({
    palette: {
      mode: 'dark',
      background: { default: '#0f1115', paper: '#171a21' },
      primary: { main: '#d9b25f' },
      secondary: { main: '#6fb3d2' },
      success: { main: '#5fbf72' },
      warning: { main: '#e0a94a' }
    }
  })
  // JSON drops the palette's helper functions, which are new objects per theme; every colour stays.
  assert.equal(JSON.stringify(themeFor(false).palette), JSON.stringify(before.palette))
  assert.equal(themeFor(false).palette.error.main, '#f44336', "MUI's own dark red, untouched")
  assert.equal(themeFor(false).palette.error.light, '#e57373')
  assert.equal(themeFor(false).palette.error.dark, '#d32f2f')
  const overrides = themeFor(false).components?.MuiCssBaseline?.styleOverrides as Record<string, unknown>
  assert.equal(overrides[':root'], undefined, 'no custom properties, so every goodBadVar keeps its own shade')
  assert.equal(theme, themeFor(false), 'the exported theme is the standard look')
})

test('the colorblind look swaps the three good / bad tokens and nothing else', () => {
  const std = themeFor(false).palette
  const cb = themeFor(true).palette
  assert.equal(cb.success.main, GOOD_BAD_COLORBLIND.good)
  assert.equal(cb.error.main, GOOD_BAD_COLORBLIND.bad)
  assert.equal(cb.warning.main, GOOD_BAD_COLORBLIND.warn)
  for (const k of ['primary', 'secondary', 'info', 'background', 'text', 'divider', 'mode'] as const) {
    assert.deepEqual(cb[k], std[k], `${k} is the same in both looks`)
  }
  const overrides = themeFor(true).components?.MuiCssBaseline?.styleOverrides as Record<string, unknown>
  assert.deepEqual(overrides[':root'], goodBadVars(true), ':root carries the set for colours outside the tokens')
  assert.ok('*::-webkit-scrollbar' in overrides, 'and keeps the scrollbars')
  assert.deepEqual(themeFor(true).components?.MuiPopper, themeFor(false).components?.MuiPopper, 'and the popup bounds')
  assert.equal(themeFor(true), themeFor(true), 'each look is built once')
})

test('the standard set names the standard tokens; the colorblind set is Okabe-Ito blue, orange, yellow', () => {
  assert.equal(GOOD_BAD_STANDARD.good, themeFor(false).palette.success.main)
  assert.equal(GOOD_BAD_STANDARD.bad, themeFor(false).palette.error.main)
  assert.equal(GOOD_BAD_STANDARD.warn, themeFor(false).palette.warning.main)
  assert.deepEqual(GOOD_BAD_COLORBLIND, { good: '#56b4e9', bad: '#e69f00', warn: '#f0e442' })
  assert.deepEqual(GOOD_BAD_COLORBLIND_LIGHT, { good: '#0072b2', bad: '#d55e00', warn: '#e69f00' })
  assert.equal(goodBadPalette(false), GOOD_BAD_STANDARD)
  assert.equal(goodBadPalette(true), GOOD_BAD_COLORBLIND)
})

test('red-green safe: good is blue, bad is orange, and no colorblind colour is green', () => {
  for (const set of [GOOD_BAD_COLORBLIND, GOOD_BAD_COLORBLIND_LIGHT]) {
    assert.ok(hue(set.good) >= 190 && hue(set.good) <= 215, `good ${set.good} is blue (${hue(set.good).toFixed(0)})`)
    assert.ok(hue(set.bad) >= 20 && hue(set.bad) <= 45, `bad ${set.bad} is orange (${hue(set.bad).toFixed(0)})`)
    for (const role of ROLES) {
      const h = hue(set[role])
      assert.ok(h < 75 || h > 165, `${role} ${set[role]} is not green (${h.toFixed(0)})`)
    }
  }
  assert.notEqual(GOOD_BAD_COLORBLIND.bad, GOOD_BAD_COLORBLIND.warn, 'bad and caution stay apart')
})

test('every colorblind colour passes WCAG AA for text on both dark grounds', () => {
  for (const ground of ['#0f1115', '#171a21']) {
    for (const role of ROLES) {
      const c = contrastRatio(GOOD_BAD_COLORBLIND[role], ground)
      assert.ok(c >= 4.5, `${role} ${GOOD_BAD_COLORBLIND[role]} on ${ground}: ${c.toFixed(2)}`)
    }
  }
})

test('the World map: unchanged with the switch off; blue / caution / orange marks with it on', () => {
  for (const style of ['dark', 'paint', 'parch', 'ink'] as const) {
    const std = WORLD_THEMES[style]
    const cb = WORLD_THEMES_COLORBLIND[style]
    assert.equal(worldTheme(style, false), std)
    assert.equal(worldTheme(style, true), cb)
    const set = std.light ? GOOD_BAD_COLORBLIND_LIGHT : GOOD_BAD_COLORBLIND
    assert.equal(cb.ready, set.good, `${style} ready arc`)
    assert.deepEqual(cb.fit, { even: set.good, hard: set.warn, green: std.fit.green, deadly: set.bad }, `${style} level rings`)
    assert.equal(cb.best, GOOD_BAD_COLORBLIND.good, 'the best badge keeps its dark star text readable')
    const { ready: _r, fit: _f, best: _b, ...rest } = cb
    const { ready: _r2, fit: _f2, best: _b2, ...stdRest } = std
    assert.deepEqual(rest, stdRest, `${style}: nothing else moves`)
    // A dark ground: AA text contrast. A light ground takes the paper set, which never reads worse
    // than the standard marks did there.
    for (const [cbc, stc] of [[cb.ready, std.ready], [cb.fit.even, std.fit.even], [cb.fit.hard, std.fit.hard], [cb.fit.deadly, std.fit.deadly]]) {
      const floor = std.light ? contrastRatio(stc, std.bg) - 0.01 : 4.5
      assert.ok(contrastRatio(cbc, std.bg) >= floor, `${style}: ${cbc} on ${std.bg} (${stc} before)`)
    }
  }
  assert.deepEqual(WORLD_THEMES.dark.fit, { even: '#5fbf72', hard: '#e0a94a', green: '#9aa0ab', deadly: '#e07a6a' }, 'the old FIT_RING')
  assert.equal(WORLD_THEMES.dark.best, '#5fbf72')
})

test('a colour outside the tokens: its own shade off, the set on, through one custom property per role', () => {
  assert.equal(goodBadVar('good', '#6ee89a'), 'var(--eqc-good, #6ee89a)')
  assert.equal(goodBadVar('bad', '#e8776a'), 'var(--eqc-bad, #e8776a)')
  assert.equal(goodBadTint('good', 'rgb(76, 175, 80)', 18), 'color-mix(in srgb, var(--eqc-good, rgb(76, 175, 80)) 18%, transparent)')
  assert.deepEqual(goodBadVars(false), {})
  assert.deepEqual(goodBadVars(true), { '--eqc-good': '#56b4e9', '--eqc-bad': '#e69f00', '--eqc-warn': '#f0e442' })
  assert.deepEqual(Object.keys(goodBadVars(true)).sort(), Object.values(GOOD_BAD_VAR).sort())
})

test('an alpha suffix: unchanged on a plain colour, the same opacity by color-mix on a goodBadVar', () => {
  assert.equal(withAlphaHex('#e8b45f', '66'), '#e8b45f66')
  assert.equal(withAlphaHex('rgba(255,255,255,0.38)', '66'), 'rgba(255,255,255,0.38)66', 'byte for byte what the call site wrote before')
  assert.equal(withAlphaHex(goodBadVar('good', '#7fd18b'), '66'), 'color-mix(in srgb, var(--eqc-good, #7fd18b) 40%, transparent)')
  assert.equal(withAlphaHex(goodBadVar('good', '#7fd18b'), '55'), 'color-mix(in srgb, var(--eqc-good, #7fd18b) 33.3%, transparent)')
})

test('the stored switch: "1" is on, anything else (a fresh install) is off', () => {
  assert.equal(COLORBLIND_KEY, 'eq.colorblind')
  assert.equal(readColorblind('1'), true)
  for (const raw of [null, '', '0', 'true', 'on']) assert.equal(readColorblind(raw), false, String(raw))
})

test('the sweep: good / bad colours outside the tokens go through goodBadVar or a token', () => {
  const pins: [string, RegExp][] = [
    // The Gear row hover draws Best in slot's compare table (owner, 2026-12-12), whose Diff takes the theme's tokens.
    ['renderer/src/features/gear/GearCompareCard.tsx', /import \{ CompareLine, CompareTable \} from '\.\/BisParts'/],
    ['renderer/src/features/gear/BisParts.tsx', /DIFF_COLOUR: Readonly<Record<StatPair\['ahead'\], string>> = \{ best: 'success\.main', worn: 'error\.main'/],
    ['renderer/src/features/pets/PetsPlan.tsx', /const LOSS = goodBadVar\('bad', '#f2665c'\)/],
    ['renderer/src/features/pets/PetsPlan.tsx', /r\.vsNow >= 0 \? 'success\.main' : LOSS/],
    ['renderer/src/features/pets/PetsWish.tsx', /color: 'success\.main' \}\}>\{`\+/],
    ['renderer/src/features/gaps/PublishDialog.tsx', /add: \{ bgcolor: goodBadTint\('good', 'rgb\(76, 175, 80\)', 18\) \}, del: \{ bgcolor: \(t: Theme\) => alpha\(t\.palette\.error\.main, 0\.18\)/],
    ['renderer/src/features/gaps/QuestCopyDialog.tsx', /goodBadTint\('good', 'rgb\(76, 175, 80\)', 22\)/],
    ['renderer/src/features/gear/BisParts.tsx', /goodBadTint\('good', 'rgb\(102, 187, 106\)', 18\)/],
    ['renderer/src/features/character/SlotGrid.tsx', /bgcolor: \(t: Theme\) => alpha\(t\.palette\.error\.main, 0\.08\)/],
    ['renderer/src/features/maps/world/WorldZones.tsx', /stroke=\{ctx\.theme\.fit\[z\.level\.fit\]\}/],
    ['renderer/src/features/maps/world/WorldMapView.tsx', /worldTheme\(prefs\.style, useColorblind\(\)\)/],
    ['renderer/src/overlay/respawnOverlayTone.ts', /DUE = goodBadVar\('good', '#7fd18b'\)\s+export const SEEN = goodBadVar\('bad', '#ff6b8a'\)/],
    ['renderer/src/overlay/SkyQuestsOverlay.tsx', /const READY = goodBadVar\('good', '#7fd18b'\)/],
    ['renderer/src/overlay/SwingOverlay.tsx', /const DUE = goodBadVar\('good', '#7fd18b'\)/],
    ['renderer/src/overlay/OverlayHeader.tsx', /const LIVE = goodBadVar\('good', '#5fbf72'\)/]
  ]
  for (const [file, re] of pins) assert.match(src(file), re, file)
  // An alpha suffix cannot follow a var(): the call sites that appended one now go through withAlphaHex.
  assert.doesNotMatch(src('renderer/src/overlay/respawnOverlayRows.tsx'), /\$\{(tone|SEEN|DUE)\}[0-9a-f]{2}/)
  assert.doesNotMatch(src('renderer/src/overlay/SkyQuestsOverlay.tsx'), /\$\{READY\}[0-9a-f]{2}/)
})

test("no renderer code spells MUI's error red as a literal: it is error.main", () => {
  const hits: string[] = []
  let files = 0
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(tsx?|css|html)$/.test(name)) {
        files++
        readFileSync(p, 'utf8')
          .split(/\r?\n/)
          .forEach((line, i) => {
            const t = line.trim()
            if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return
            if (/#f44336\b|rgba?\(\s*244\s*,\s*67\s*,\s*54\b/i.test(line)) hits.push(`${p}:${String(i + 1)}`)
          })
      }
    }
  }
  walk(fileURLToPath(new URL('../src/renderer/', import.meta.url)))
  assert.ok(files > 500, `walked ${String(files)} files`)
  assert.deepEqual(hits, [])
})
