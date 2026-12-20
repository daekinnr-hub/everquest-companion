// xpInstance.tsx — the XP overlay's `Instance` filter, its window half (a tester, relayed by the
// owner 2026-12-14; requirements/xp-overlay.md). Which instance and whether you are in it is
// shared/instanceSlice.ts; the range and the membership are timeslice.ts 'instance'. This file reads
// the engine's `crawlKills` module (only while the filter is picked) and words the title.
//
// MUI-FREE, plain divs and inline styles, like every file in this bundle.

import { type JSX, useMemo } from 'react'
import type { OverlayConfig, ProgressionSnap } from '@shared/types'
import { CRAWL_KILLS_MODULE, EMPTY_CRAWL_KILLS, asCrawlKillsSnap, type CrawlKillsSnap } from '@shared/crawlKills'
import { instanceRead, instanceTitle, type InstanceRead } from '@shared/instanceSlice'
import { sliceLabel, type SliceId } from '@shared/timeslice'
import { useOverlayModule } from './useOverlayModule'

/** The window's own pick before the record has its say: absent means `zoneSession`. */
export function pickedXpSlice(config: OverlayConfig | null): SliceId {
  return config?.xpSlice ?? 'zoneSession'
}

export interface XpInstance {
  /** The Instance filter is picked. */
  on: boolean
  instance: InstanceRead | null
  /** Picked, and the log shows no instance. */
  none: boolean
}

/** The instance the filter measures: the `crawlKills` live run against the zone timeline. */
export function useXpInstance(prog: ProgressionSnap, config: OverlayConfig | null): XpInstance {
  const on = pickedXpSlice(config) === 'instance'
  const raw = useOverlayModule<CrawlKillsSnap>(CRAWL_KILLS_MODULE, EMPTY_CRAWL_KILLS, on)
  const instance = useMemo(() => (on ? instanceRead(asCrawlKillsSnap(raw), prog) : null), [on, raw, prog])
  return { on, instance, none: on && instance === null }
}

/** The header title: the slice's label, or `Instance · paused` / `· ended` / `· none`. */
export function xpTitle(id: SliceId, instance: InstanceRead | null): string {
  return id === 'instance' ? instanceTitle(instance) : sliceLabel(id)
}

/** In place of the rows when the log shows no instance: a sentence, not four dashes. */
export function NoInstanceLine(): JSX.Element {
  return (
    <div data-testid="xp-no-instance" style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.5)', padding: '8px 2px' }}>
      No instance - it starts at your next instance&apos;s zone line.
    </div>
  )
}
