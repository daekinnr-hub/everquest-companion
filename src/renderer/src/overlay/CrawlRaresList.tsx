// CrawlRaresList — the Dungeon Crawl overlay's Rares list (owner, 2026-12-08: players can't tell
// "which rare am I missing"; "sure" to the tracker listing the zone's rares and ticking off the ones
// killed this run, from his log).
//
// The names are the zone's Zone & loot pack's (main/zoneLootPack.ts, the same ask the Zone & loot
// overlay makes) with this session's "rare creature" cons joined, as that overlay does; which of them
// count as rares and the ticks are shared/crawlRares.ts. Mounted only while a run is on screen, so the
// kills and consider feeds are read only then. Each row says where its name came from; overlays carry
// no tooltip (JOS-358), so it is all on the face.
//
// MUI-FREE, plain divs and inline styles, like every file in this bundle.

import { type JSX, useMemo } from 'react'
import { crawlPlace, type CrawlRun } from '@shared/crawlKills'
import { CRAWL_RARE_MAYBE_NOTE, CRAWL_RARES_NONE, crawlRareNote, crawlRareTally, crawlRares, slainThisRun } from '@shared/crawlRares'
import type { KillsSnap } from '@shared/kills'
import type { ConsiderSnap } from '@shared/types'
import { ringRareCons, withRareSpawns } from '@shared/zoneLootRare'
import { goodBadVar } from '../../../shared/goodBad'
import { coordText, spotAtLoc } from '../features/maps/waypoint'
import { useOverlayModule } from './useOverlayModule'
import { useZonePack } from './useZoneLootData'

const NO_KILLS: KillsSnap = { v: 0, mobs: {} }
const NO_CONS: ConsiderSnap = []
const DONE = goodBadVar('good', '#7fd18b')
const DIM = 'rgba(255,255,255,0.55)'

export function CrawlRaresList({ run }: { run: Pick<CrawlRun, 'zone' | 'startTs'> }): JSX.Element {
  const served = useZonePack(crawlPlace(run.zone).zone)
  const consider = useOverlayModule<ConsiderSnap>('consider', NO_CONS)
  const kills = useOverlayModule<KillsSnap>('kills', NO_KILLS)
  const rares = useMemo(() => crawlRares(withRareSpawns(served, ringRareCons(consider))), [served, consider])
  const tally = useMemo(() => crawlRareTally(rares, slainThisRun(kills.mobs, run)), [rares, kills, run])
  const maybe = tally.rows.some((r) => !r.killed && r.sources.includes('wiki'))
  return (
    <div data-testid="crawl-overlay-rares" style={{ marginTop: 6, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 4 }}>
      <div data-testid="crawl-overlay-rares-count" style={{ fontSize: 11, fontWeight: 600, color: tally.total > 0 && tally.killed === tally.total ? DONE : '#f2f2f2' }}>
        {tally.text}
      </div>
      {tally.total === 0 && <div style={{ fontSize: 10, color: DIM }}>{CRAWL_RARES_NONE}</div>}
      {tally.rows.map((r) => (
        <div key={r.key} data-testid="crawl-overlay-rare" data-killed={r.killed ? 'yes' : 'no'} style={{ padding: '2px 0' }}>
          <div style={{ fontSize: 11, color: r.killed ? DONE : '#f2f2f2' }}>
            <span aria-label={r.killed ? 'slain this run' : 'not slain yet'}>{r.killed ? '✓ ' : '○ '}</span>
            {r.name}
            {r.loc !== undefined && <span style={{ fontSize: 10, color: DIM }}>{` ${coordText(spotAtLoc(r.loc))}`}</span>}
          </div>
          <div style={{ fontSize: 9.5, color: DIM, paddingLeft: 12 }}>{crawlRareNote(r)}</div>
        </div>
      ))}
      {maybe && <div style={{ fontSize: 9.5, color: DIM, marginTop: 2 }}>{CRAWL_RARE_MAYBE_NOTE}</div>}
    </div>
  )
}
