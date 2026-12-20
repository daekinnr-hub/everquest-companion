/**
 * THE CONTENT COLUMN: everything to the right of the nav drawer, in the three pieces it has.
 *
 * SPLIT OUT OF App.tsx (JOS-503) at the measured 400-code-line file ceiling, where the house rule
 * is to split rather than to ratchet. Its own doc already made half the argument — "a component
 * rather than two nested boxes in App for the reason `BottomStrips` is one … this is a
 * self-contained piece of shell" — and gaining a third band is what made the file want it out.
 * Nothing about it changed in the move.
 *
 * `app-content` is the app's ONE scroller between a view and the window — every feature view sizes
 * itself with `height: 100%` against it, and a long list clips inside its own box rather than
 * growing the page (the Task-#56 law, measured by `pageOverflow` in half the e2e suite).
 *
 * ABOVE it, and deliberately OUTSIDE it, sits the gear area's tab bar (JOS-324): four views behind
 * one nav row need a header, and a header inside the scroller would both slide away under a long
 * table and silently eat the height that every `height: 100%` is measured against — turning that
 * page-overflow assertion red across four unrelated specs. Out here it is a fixed band and the
 * scroll box simply flexes into what is left. Its clicks go through `selectView`, the same MANUAL
 * navigator the nav rows use, so the Back stack reads a tab switch as exactly what it is.
 *
 * AND ABOVE BOTH OF THEM, THE ENGINE'S LAUNCH BANNER (JOS-503) — the catch-up bar while the fold is
 * running, and the failure card when the engine will not start at all. It sits here for the gear
 * tabs' own reason, one step stronger: it is a fixed band, so inside the scroller it would slide
 * away under a long table and eat the height every `height: 100%` is measured against. In the
 * COLUMN rather than full-width under the title bar because the nav drawer is the one thing that
 * must stay whole while the app cannot answer — Preferences and "Open GitHub issue" live in it — and
 * because both states are statements about the CONTENT area, which is the part that is empty. It
 * renders nothing at all in every phase but those two, so it costs no layout for the rest of a
 * session.
 */

import type { JSX } from 'react'
import { Box } from '@mui/material'
import AreaTabs from './AreaTabs'
import SpellsTypography from '../features/spells/SpellsTypography'
import { EngineLaunchBanner } from './EngineLaunchBanner'
import {
  GEAR_AREA_VIEWS,
  SPELL_AREA_VIEWS,
  isGearAreaView,
  isSpellAreaView,
  type View
} from '../appViews'
// THE PER-VIEW COMMIT COUNTER (JOS-513). Dev-only; the gate below is spelled inline because that
// is the form vite folds at transform time — see lib/renderMeter.tsx's header for the measurement.
import { RenderProfiler } from '../lib/renderMeter'

export default function MainColumn({
  view,
  onSelect,
  children
}: {
  view: View
  onSelect: (v: View) => void
  children: JSX.Element
}): JSX.Element {
  return (
    <Box
      component="main"
      sx={{ flexGrow: 1, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
    >
      <EngineLaunchBanner />
      {/* AT MOST ONE BAR IS EVER UP: the areas are disjoint sets of views and exactly one view is
          mounted, so these two tests cannot both pass. Written as two independent lines rather than
          a lookup because that is what a third area should also be - one line, obvious to add. */}
      {isGearAreaView(view) && (
        <AreaTabs views={GEAR_AREA_VIEWS} view={view} onSelect={onSelect} testId="gear-area-tabs" />
      )}
      {isSpellAreaView(view) && (
        <AreaTabs views={SPELL_AREA_VIEWS} view={view} onSelect={onSelect} testId="spell-area-tabs" />
      )}
      {/* A STABLE GUTTER, OPTED INTO (the visual review, 2026-12-12): a page whose sub-tabs differ in height marks its
          root `data-stable-gutter`, so switching them (Pet Den's Gear and Pet facts) no longer slides its right-aligned
          header links sideways. Not for every page: on Gear the always-reserved gutter slowed the table's re-render
          after a search enough to turn gear.e2e red (measured 2026-12-12: 100 s and red with it, 65 s and green without). */}
      <Box data-testid="app-content" sx={{ flexGrow: 1, overflow: 'auto', p: 2, '&:has([data-stable-gutter])': { scrollbarGutter: 'stable' } }}>
        {/* THE VIEWCONTENT SEAM (JOS-513). `children` IS `App`'s `ViewContent`, so this is that
            seam measured from one component up — which is what lets the render meter mount without
            touching App.tsx at all. The id is the mounted view, so the panel's per-surface row is
            named `overview` / `combat` / … in the app's own vocabulary. It counts the SCROLLER's
            contents only: the launch banner and the area tabs above are fixed bands and belong to
            the app-wide row, not to the view's. */}
        {/* THE SPELLS AREA READS A SIZE UP (owner, 2026-09-10). Wrapped HERE rather than inside each
            of its views so the three tabs and anything added beside them are covered by one line,
            and so nothing outside the area is touched - see `SpellsTypography`. */}
        {isSpellAreaView(view) ? (
          <SpellsTypography>
            {import.meta.env.DEV ? <RenderProfiler id={view}>{children}</RenderProfiler> : children}
          </SpellsTypography>
        ) : import.meta.env.DEV ? (
          <RenderProfiler id={view}>{children}</RenderProfiler>
        ) : (
          children
        )}
      </Box>
    </Box>
  )
}
