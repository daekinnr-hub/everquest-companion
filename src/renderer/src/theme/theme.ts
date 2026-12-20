import { createTheme, alpha, type Components, type PaletteOptions, type Theme } from '@mui/material/styles'
import { POPUP_MODIFIERS } from '../lib/popupBounds'
// Relative, not `@shared/*`: a node test imports this file (tests/goodBad.test.mts).
import { GOOD_BAD_COLORBLIND, GOOD_BAD_STANDARD, goodBadVars } from '../../../shared/goodBad'

// Dark theme with an EQ-ish parchment/gold accent.
//
// Built in TWO steps on purpose: the scrollbar overrides below are expressed in
// PALETTE TOKENS (primary.main, common.white), so the palette has to exist as a
// resolved object before the components block can read it. `base` is that
// palette; `theme` is `base` + component overrides.
//
// TWO PALETTES, ONE SWITCH (Preferences > Appearance > Colorblind-friendly colours, owner
// 2026-12-04; shared/goodBad.ts). The standard palette is exactly the one this theme always had:
// `error` is left to MUI's own dark default (red 500, with its red 300 / red 700 variants), so a
// player who never touches the switch sees no change. The colorblind palette swaps the three
// good / bad tokens for Okabe-Ito blue, orange and yellow, and every `success.*`, `error.*`,
// `warning.*` and `color="success|error|warning"` in the app follows with no edit of its own.
const STANDARD_PALETTE: PaletteOptions = {
  success: { main: GOOD_BAD_STANDARD.good },
  warning: { main: GOOD_BAD_STANDARD.warn }
}
const COLORBLIND_PALETTE: PaletteOptions = {
  success: { main: GOOD_BAD_COLORBLIND.good },
  error: { main: GOOD_BAD_COLORBLIND.bad },
  warning: { main: GOOD_BAD_COLORBLIND.warn }
}

function basePalette(colorblind: boolean): Theme {
  return createTheme({
    palette: {
      mode: 'dark',
      background: { default: '#0f1115', paper: '#171a21' },
      primary: { main: '#d9b25f' }, // muted gold
      secondary: { main: '#6fb3d2' },
      ...(colorblind ? COLORBLIND_PALETTE : STANDARD_PALETTE)
    },
    shape: { borderRadius: 8 },
    typography: {
      fontFamily: 'Inter, Segoe UI, Roboto, system-ui, sans-serif',
      h6: { fontWeight: 700 }
    }
  })
}
const base = basePalette(false)

/**
 * App-wide scrollbars. Applied through CssBaseline (mounted in main.tsx).
 *
 * WHY THIS IS `::-webkit-scrollbar` ONLY, with NO `scrollbar-width` /
 * `scrollbar-color` — this is the whole fix, and it looks like a regression if
 * you don't know the rule:
 *
 *   In Blink, the standard properties and the legacy pseudo-elements are
 *   MUTUALLY EXCLUSIVE. The moment an element carries a non-initial
 *   `scrollbar-width` or `scrollbar-color`, Chromium switches that scroller to
 *   the native (Fluent, on Windows) scrollbar and IGNORES every
 *   `::-webkit-scrollbar-*` rule targeting it.
 *
 * This theme used to set BOTH on `*`, so the entire webkit block below was dead
 * code and every scroller got Chromium's native thin scrollbar instead.
 * MEASURED in Electron 33.4.11 / Chromium 130 (`offsetWidth - clientWidth` on a
 * 200px `overflow:auto` box): both properties set => 11px gutter and a gold
 * thumb (the `scrollbar-color` value); webkit-only => 10px, i.e. exactly the
 * width the rule asks for. Confirmed visually too: the native thin scrollbar
 * paints its thumb edge-to-edge across the gutter, with hover arrow buttons, so
 * a right-aligned value (the Leveling feed's dates) ends up flush against it —
 * the "scrollbar overlaps content" report.
 *
 * A custom webkit scrollbar is CLASSIC: it consumes layout width, so it can
 * never paint over content. The transparent border + `background-clip:
 * content-box` then insets the visible thumb inside that reserved gutter, which
 * is what puts real air between the content edge and the bar.
 *
 * Losing the standard properties costs nothing here: this renderer only ever
 * runs in Electron/Chromium. Do not "restore" them for Firefox parity — doing so
 * silently disables everything below.
 */
const SCROLLBAR_SIZE = 12
const THUMB_INSET = 3 // 12 - 2*3 => a 6px visible thumb, 3px clear on each side

const scrollbars = {
  // Same size on both axes, so the timeline chart's horizontal bar is treated
  // identically to a vertical list scrollbar.
  '*::-webkit-scrollbar': {
    width: SCROLLBAR_SIZE,
    height: SCROLLBAR_SIZE
  },
  '*::-webkit-scrollbar-track': {
    background: 'transparent'
  },
  '*::-webkit-scrollbar-thumb': {
    backgroundColor: alpha(base.palette.common.white, 0.22),
    borderRadius: SCROLLBAR_SIZE,
    border: `${String(THUMB_INSET)}px solid transparent`,
    backgroundClip: 'content-box'
  },
  '*::-webkit-scrollbar-thumb:hover': {
    backgroundColor: alpha(base.palette.primary.main, 0.55)
  },
  '*::-webkit-scrollbar-corner': {
    background: 'transparent'
  },
  // Styling ::-webkit-scrollbar re-enables the stepper arrows on some builds;
  // this app never wants them (they eat the gutter and look nothing like the rest
  // of the UI).
  '*::-webkit-scrollbar-button': {
    display: 'none'
  },
  // Only the document scroller reserves a gutter unconditionally. Applying
  // `scrollbar-gutter: stable` via `*` was considered and REJECTED: it makes
  // every `overflow:auto` box reserve 12px even when nothing overflows, which
  // silently steals width from panels that never scroll. The classic scrollbar
  // above already reserves its own gutter the moment it appears, which is the
  // property that actually fixes the overlap.
  'html, body': {
    scrollbarGutter: 'stable'
  }
}

/**
 * TOOLTIP ANCHORS (owner rule, 2026-08-04): anything wearing a tooltip shows the HAND.
 *
 * This is the whole app-wide mechanism, and it is three rules rather than ~130 `sx` props
 * because `lib/Tooltip.tsx` clones one class onto every anchor. See that file for why the
 * cursor cannot come from `MuiTooltip.styleOverrides` (those style the popper, which does not
 * exist until after the hover) nor from an attribute selector (`aria-describedby` only appears
 * once the tooltip is already open).
 *
 * The two exceptions are STRUCTURAL, so nobody has to remember them:
 *   - a disabled control keeps `not-allowed`. MUI's disabled buttons set `pointer-events: none`,
 *     which is why they must be wrapped in a `<span>` for a tooltip to fire at all — that span
 *     is the element the cursor is read from, so `:has()` is what makes the rule work at the
 *     level it is actually applied.
 *   - selectable text keeps its I-beam by never getting the class (`cursor="inherit"`).
 */
const tooltipAnchors = {
  '.eq-tip-anchor': { cursor: 'pointer' },
  '.eq-tip-anchor.Mui-disabled, .eq-tip-anchor:has(.Mui-disabled), .eq-tip-anchor:has(:disabled)': {
    cursor: 'not-allowed'
  }
}

/**
 * POPUPS STAY INSIDE THE WINDOW (owner rule, 2026-12-03, standing: "popup's should not be allowed
 * to go off the screen, they should go up or at least be bound by the screen").
 *
 * Every MUI Popper takes lib/popupBounds.ts's modifiers by default, and every Tooltip draws its card
 * through a Popper, so the item, spell and mob cards, the gear compare pair, the BiS slot card and
 * the plain word tooltips all open on the asked side when they fit, flip to the other side when they
 * do not, slide to stay inside the window and scroll when taller than it. A call site that passes
 * its own `modifiers` replaces this default and spreads POPUP_MODIFIERS first (clickThroughHover.ts,
 * FightPicker.tsx); tests/popupBounds.test.mts pins both. Popover and Menu are not Poppers: MUI
 * already keeps them 16 px inside the window (`marginThreshold`) and caps their paper's height.
 */
const popupBounds = {
  MuiPopper: { defaultProps: { modifiers: POPUP_MODIFIERS } }
}

/**
 * A WORD TOOLTIP IS NEVER UNDER A HOVER CARD (owner, 2026-12-15, a Best in slot ring card: "sometimes the hover text
 * appears behind the comparison"). Word tooltips and hover cards (the item, spell and mob cards, the Gear and Best in
 * slot compares, the Tradeskills material card, the Maps travel card) are all MUI Tooltips on the theme's tooltip layer
 * (1500), so whichever opened LAST drew on top: the card's compare (350 ms delay) covered the lock's "Lock: always put
 * this item in this slot" (100 ms). A tooltip whose title is plain text sits one layer up; a card (a JSX title) keeps
 * 1500. lib/quietHover.tsx also keeps a card shut while the pointer is on its anchor's own buttons.
 */
export const wordTipsOnTop: Components<Theme> = {
  MuiTooltip: {
    styleOverrides: {
      popper: ({ ownerState, theme }) => (typeof ownerState.title === 'string' ? { zIndex: theme.zIndex.tooltip + 1 } : {})
    }
  }
}

/**
 * EVERY SPINNER ONLY TURNS (resource diet, 2026-12-05; audits/2026-12-05-resource-diet.md). MUI's
 * indeterminate spinner runs two animations: a turn (`transform`, which the compositor draws on its
 * own) and an arc that grows and shrinks (`stroke-dasharray`, which makes the page repaint on the
 * main thread every frame). Measured on the Overview in a busy fight: the "Looking up this mob…"
 * spinner was painted 658 times in 4 s and was the main window's whole paint load. With the arc
 * held at one length the spinner still turns, at the same speed, and the page paints nothing for it.
 */
const spinners = {
  MuiCircularProgress: { defaultProps: { disableShrink: true } }
}

/**
 * ONE SWITCH SIZE (the visual review, 2026-12-12: Loot's and Raid Targets' filter switches were MUI's medium ones
 * beside Bazaar's, Chat's and Quests' small ones, in toolbars of small fields and buttons). A toolbar is MUI's
 * `small` throughout, so every switch is small unless a call site asks for another size.
 */
const switches = {
  MuiSwitch: { defaultProps: { size: 'small' as const } },
  // A label's -11 px pulls a medium control's padding back to its edge; a small switch's track starts 7 px in, so
  // beside it -4 does the same, and a switch never pokes into the control before it in a tight toolbar.
  MuiFormControlLabel: { styleOverrides: { root: { '&:has(> .MuiSwitch-sizeSmall)': { marginLeft: -4 } } } }
}

/** The whole theme for one look. The colorblind look also puts shared/goodBad.ts's custom
 *  properties on `:root`, so a `goodBadVar` colour outside the tokens follows it too. */
function makeTheme(colorblind: boolean): Theme {
  const vars = goodBadVars(colorblind)
  return createTheme(colorblind ? basePalette(true) : base, {
    components: {
      MuiCssBaseline: {
        styleOverrides: { ...scrollbars, ...tooltipAnchors, ...(colorblind ? { ':root': vars } : {}) }
      },
      ...popupBounds,
      ...wordTipsOnTop,
      ...spinners,
      ...switches
    }
  })
}

const themes = new Map<boolean, Theme>()

/** The theme for the player's look, built once per look (main.tsx's AppThemeProvider asks). */
export function themeFor(colorblind: boolean): Theme {
  let t = themes.get(colorblind)
  if (t === undefined) {
    t = makeTheme(colorblind)
    themes.set(colorblind, t)
  }
  return t
}

/** The standard look. */
export const theme = themeFor(false)
