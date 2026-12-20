// CrawlOverlay — the Dungeon Crawl kill tracker over the game (owner, 2026-12-04: "Build out a kill
// tracker for DC (Dungeon Crawls) that shows how many kills out of how many required. Make sure
// that GUARD KILLS count. (Pets of NPCs killed don't count)").
//
// It reads the engine's `crawlKills` module and derives nothing itself: shared/crawlKills.ts says
// how many kills the crawl needs (learned from completed runs) and words the line. The newest run
// stays on screen after it finishes, with the time it took, until the next instance starts. Who made
// the kills, and the NPC pets left out, is a small line under the count: overlays carry no tooltip
// (JOS-358, tests/overlayTooltipPolicy.test.mts), so the hover lives on the main window's line.
// Under it, the zone's rares with this run's ticks (CrawlRaresList.tsx, owner 2026-12-08).
//
// MUI-FREE, plain divs and inline styles, like every file in this bundle.

import { type JSX, useMemo } from 'react'
import { CRAWL_KILLS_MODULE, EMPTY_CRAWL_KILLS, asCrawlKillsSnap, crawlStatus, type CrawlKillsSnap, type CrawlRun, type CrawlStatus } from '@shared/crawlKills'
import { OVERLAY_FONT } from '../../../shared/overlayFont'
import { goodBadVar } from '../../../shared/goodBad'
import { BgFooter } from './BgFooter'
import { CrawlRaresList } from './CrawlRaresList'
import { OverlayHeader } from './OverlayHeader'
import { OverlayContent } from './overlayScale'
import { useOverlayChrome } from './useOverlayChrome'
import { useOverlayModule } from './useOverlayModule'

/** A sand gold, none of the other windows' accents. */
const ACCENT = '#e0b25a'
const ACCENT_BG = 'rgba(224,178,90,0.2)'
const DONE = goodBadVar('good', '#7fd18b')
const DIM = 'rgba(255,255,255,0.55)'

function where(s: CrawlStatus): string {
  if (s.zoneTime) return s.zoneTime === s.took ? `Done · ${s.zoneTime} in zone` : `Done in ${s.took} · ${s.zoneTime} in zone`
  if (s.took !== null) return `Done in ${s.took}`
  return s.inside ? 'In progress' : 'Away from the instance'
}

function CrawlBody({ s, run }: { s: CrawlStatus; run: CrawlRun }): JSX.Element {
  const need = s.need.required
  const pct = need ? Math.min(1, s.count / need) : 0
  return (
    <div data-testid="crawl-overlay-run" style={{ padding: '2px', lineHeight: 1.2 }}>
      {s.reward && (
        <div data-testid="crawl-overlay-reward" style={{ fontSize: 11, fontWeight: 600, color: ACCENT }}>{s.reward}</div>
      )}
      <div data-testid="crawl-overlay-time" style={{ fontSize: 10.5, color: s.done ? '#f2f2f2' : DIM }}>{where(s)}</div>
      <div data-testid="crawl-overlay-count" style={{ fontSize: 18, fontWeight: 600, color: s.done ? DONE : '#f2f2f2' }}>
        {`${String(s.count)} / ${need === null ? '?' : String(need)}`}
        <span style={{ fontSize: 11, fontWeight: 400, color: DIM }}>{need === null ? ' kills (learning)' : ' kills'}</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.08)', overflow: 'hidden', margin: '4px 0' }}>
        <div style={{ height: '100%', width: `${String(Math.round(pct * 100))}%`, background: s.done ? DONE : ACCENT }} />
      </div>
      <div data-testid="crawl-overlay-zone" style={{ fontSize: 11, color: '#f2f2f2' }}>
        {s.title}
      </div>
      {s.lines.map((line) => (
        <div key={line} data-testid="crawl-overlay-breakdown" style={{ fontSize: 10, color: DIM }}>
          {line}
        </div>
      ))}
      <CrawlRaresList run={run} />
    </div>
  )
}

export default function CrawlOverlay(): JSX.Element {
  const raw = useOverlayModule<CrawlKillsSnap>(CRAWL_KILLS_MODULE, EMPTY_CRAWL_KILLS)
  const snap = useMemo(() => asCrawlKillsSnap(raw), [raw])
  const status = useMemo(() => crawlStatus(snap), [snap])
  const { locked, bgAlpha, textScale, hovering, patch, toggleLock, capture, dragRegion, noDrag } = useOverlayChrome()
  const tail = status ? `${String(status.count)} / ${status.need.required === null ? '?' : String(status.need.required)}` : undefined

  return (
    <div
      data-testid="crawl-overlay"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: OVERLAY_FONT,
        color: '#f2f2f2',
        background: `rgba(14,17,21,${bgAlpha})`,
        border: locked ? '1px solid rgba(255,255,255,0.04)' : `1px solid ${ACCENT}66`,
        borderRadius: 8,
        boxSizing: 'border-box',
        overflow: 'hidden'
      }}
    >
      <OverlayHeader
        tag="DC"
        title="Dungeon Crawl"
        titleColor={ACCENT}
        tail={tail}
        iconAccentBg={ACCENT_BG}
        chrome={{ locked, hovering, dragRegion, noDrag, toggleLock, capture }}
      />
      <OverlayContent textScale={textScale} testId="crawl-overlay-body" locked={locked} capture={capture}>
        {status && snap.live ? (
          <CrawlBody s={status} run={snap.live} />
        ) : (
          <div data-testid="crawl-overlay-empty" style={{ fontSize: 10.5, color: DIM, padding: '8px 2px' }}>
            Enter a Dungeon Crawl to start counting its kills.
          </div>
        )}
      </OverlayContent>
      {!locked && <BgFooter accent={ACCENT} bgAlpha={bgAlpha} textScale={textScale} patch={patch} noDrag={noDrag} />}
    </div>
  )
}
