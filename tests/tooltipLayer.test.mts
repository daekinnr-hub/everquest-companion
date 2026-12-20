// A WORD TOOLTIP IS NEVER UNDER A HOVER CARD (owner, 2026-12-15, a Best in slot ring card with the pointer on the lock:
// "sometimes the hover text appears behind the comparison"). Both are MUI Tooltips on the theme's tooltip layer, so the
// one that opened last drew on top. theme.ts `wordTipsOnTop` puts a plain-text tooltip one layer up; a card (a JSX
// title) keeps the layer. This pins the rule and that both looks carry it; the e2e half is tests/e2e/bisTipSteps.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { Theme } from '@mui/material/styles'
import { themeFor } from '../src/renderer/src/theme/theme'

type PopperRule = (props: { ownerState: { title?: unknown }; theme: Theme }) => { zIndex?: number }

function popperRule(theme: Theme): PopperRule {
  const rule = theme.components?.MuiTooltip?.styleOverrides?.popper
  assert.equal(typeof rule, 'function', 'the theme states a MuiTooltip popper rule')
  return rule as unknown as PopperRule
}

for (const colorblind of [false, true]) {
  test(`a word tooltip draws one layer above a hover card (${colorblind ? 'colorblind' : 'standard'} look)`, () => {
    const theme = themeFor(colorblind)
    const rule = popperRule(theme)
    assert.equal(rule({ ownerState: { title: 'Lock: always put this item in this slot' }, theme }).zIndex, theme.zIndex.tooltip + 1)
    assert.equal(rule({ ownerState: { title: createElement('div', null, 'Worn: Azure Ruby Ring +7') }, theme }).zIndex, undefined)
    assert.equal(rule({ ownerState: {}, theme }).zIndex, undefined)
  })
}
