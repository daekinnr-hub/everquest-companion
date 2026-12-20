// CrawlMarkControls — the Dungeon Crawl "Crawl hit 100%" button and its Copy, for the devs gathering
// crawl data (owner, 2026-12-08: "we want the dungeon crawl calculator to be simple, only if it sees
// MALKIL or DRYWROUGHT or KALTINRIL; the reason is that we will be gathering data for you"). Nothing
// here draws for anyone else (`CRAWL_MARK_DEVS`). Inside a crawl: one button that marks the moment
// the game's tracker shows the kills at 100% (press again to move it), and a Copy once marked. The
// kept marks (`<userData>/crawl-marks.json`) list in the past-runs dialog, a line each with its Copy. The
// counting is shared/crawlMark.ts; this file draws and keeps.

import { useCallback, useEffect, useMemo, useState, type JSX } from 'react'
import { Box, Button, Typography } from '@mui/material'
import type { CrawlLiveRun } from '@shared/crawlKills'
import { crawlMarkOf, crawlMarkText, crawlNamedTest, isCrawlMarkDev, localStamp, type CrawlMark } from '@shared/crawlMark'
import { primaryName } from '@shared/characterAliases'
import { useActiveCharacter } from '../../lib/activeAliases'
import { CopyButton } from '../combat/CopyButton'
import { useCrawlPack } from './useCrawlRares'

/** Did the counts move since the kept copy? Then keep the new one. */
const moved = (a: CrawlMark, b: CrawlMark | undefined): boolean =>
  !(b?.markTs === a.markTs && b.doneTs === a.doneTs && b.atMark === a.atMark && b.afterMark === a.afterMark)

export interface CrawlMarks {
  /** The attached character is one of the devs. */
  dev: boolean
  marks: CrawlMark[]
  /** The live run's mark, counted now; null before a press. */
  current: CrawlMark | null
  press: () => void
}

/** The devs' marks, and the live run's counted now. `live` is the run on screen, or null. */
export function useCrawlMarks(live: CrawlLiveRun | null): CrawlMarks {
  const who = useActiveCharacter()
  const dev = isCrawlMarkDev(who)
  const [marks, setMarks] = useState<CrawlMark[]>([])
  useEffect(() => {
    if (!dev) return
    let alive = true
    void window.eq.getCrawlMarks().then(
      (m) => {
        if (alive) setMarks(m)
      },
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [dev])
  const pack = useCrawlPack(dev ? live : null)
  const isNamed = useMemo(() => crawlNamedTest(pack), [pack])
  const owner = useMemo(() => (who === null ? null : { character: primaryName(who), server: who.server }), [who])
  const id = live === null || owner === null ? '' : `${owner.character}_${owner.server}_${String(live.startTs)}`.toLowerCase()
  const kept = marks.find((m) => m.id === id)
  const current = useMemo(
    () => (dev && live !== null && owner !== null && kept !== undefined ? crawlMarkOf(live, kept.markTs, owner, isNamed) : null),
    [dev, live, owner, kept, isNamed]
  )
  const keep = useCallback((m: CrawlMark) => {
    void window.eq.putCrawlMark(m).then(setMarks, () => undefined)
  }, [])
  useEffect(() => {
    if (current !== null && moved(current, kept)) keep(current)
  }, [current, kept, keep])
  const press = useCallback(() => {
    if (live === null || owner === null) return
    keep(crawlMarkOf(live, Date.now(), owner, isNamed))
  }, [live, owner, isNamed, keep])
  return { dev, marks, current, press }
}

const BTN = { minWidth: 0, py: 0, px: 0.75, lineHeight: 1.4, flexShrink: 0, whiteSpace: 'nowrap', textTransform: 'none' } as const

/** The strip's dev controls inside a crawl: the mark button until the crawl completes, Copy once marked. */
export function CrawlMarkButtons({ m, done }: { m: CrawlMarks; done: boolean }): JSX.Element | null {
  if (!m.dev) return null
  const current = m.current
  return (
    <>
      {!done && (
        <Button
          size="small"
          variant="outlined"
          data-testid="crawl-mark"
          onClick={m.press}
          title={current === null ? 'Dev: press when the crawl tracker shows the kills at 100%' : `Marked ${localStamp(current.markTs)}; press again to move the mark`}
          sx={BTN}
        >
          {current === null ? 'Crawl hit 100%' : `100% marked (${String(current.atMark)})`}
        </Button>
      )}
      {current !== null && <CopyButton getText={() => crawlMarkText(current)} title="Copy the 100% mark" />}
    </>
  )
}

/** The kept marks in the past-runs dialog, one line each with its Copy, newest first. */
export function CrawlMarkHistory({ m }: { m: CrawlMarks }): JSX.Element | null {
  if (!m.dev || m.marks.length === 0) return null
  return (
    <Box sx={{ mt: 2 }} data-testid="crawl-marks">
      <Typography variant="subtitle2">100% marks (dev)</Typography>
      {m.marks.map((x) => (
        <Box key={x.id} data-testid="crawl-marks-row" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {`${x.zone} (${x.tier}), marked ${localStamp(x.markTs)}: ${String(x.atMark)} at the mark, ${String(x.afterMark)} after${x.doneTs === undefined ? ' (not done)' : ''}`}
          </Typography>
          <CopyButton getText={() => crawlMarkText(x)} title="Copy this mark" />
        </Box>
      ))}
    </Box>
  )
}
