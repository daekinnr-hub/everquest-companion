// leveling/guide/GuideTokenCard.tsx — where a Dungeon Crawler's Reincarnation Token comes from: the
// eight zones, the developer's average run per zone when the developer's route is shown, the fastest
// five starred. Sources: the patch notes, the FAQ, and the developer's log (a New Sebilis crawl logged
// no task update). The zone list follows the date (`tokenCrawlZones`): the classic eight until Rulers
// of Kunark (Dec 8, 2026), the Kunark FAQ's eight from that day, with the words to match. Under My log a
// "This token" column ticks the zones the running token task has counted, with N of 5 and how many are left
// (owner, 2026-12-08, on a tracker of the crawls finished toward the token: "uh, sure?").

import { memo, useMemo, type JSX } from 'react'
import { Box, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { formatGuideHours, zoneKind, type CrawlRow } from '@shared/levelingGuide'
import { TOKEN_CRAWLS, tokenCrawlZones, tokenRulesText, tokenZones, towardText, type TokenZone } from '@shared/levelingGuideToken'
import { isHiddenZone } from '@shared/levelingGuideZones'
import type { PlayerCrawls } from '@shared/levelingGuideClimbs'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../../lib/useTableSort'
import { SortHeadCell } from '../../../lib/SortHeadCell'

const NUM = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const

type TokenSort = 'zone' | 'runs' | 'fastest' | 'pick'
// The zones arrive in the token list's own order: kept until a header is clicked. Fastest opens
// quickest first; the star column puts the starred zones first.
const TOKEN_SORT: ColumnSortSpec<TokenSort> = {
  keys: ['zone', 'runs', 'fastest', 'pick'],
  initial: null,
  natural: namesUpNumbersDown<TokenSort>(['zone', 'fastest'])
}

function tokenValue(z: TokenZone, key: TokenSort): SortValue {
  if (key === 'zone') return z.zone
  if (key === 'runs') return z.runs || null
  if (key === 'fastest') return z.fastest?.minutes
  return z.pick ? 1 : 0
}

/** `done`: the running token task counted this zone (true / false), or null when the column is not shown. */
function TokenRow({ z, timed, hidden, done }: { z: TokenZone; timed: boolean; hidden: boolean; done: boolean | null }): JSX.Element {
  const tier = z.fastest !== null && z.fastest.version !== z.zone ? zoneKind(z.fastest.version) : null
  return (
    <TableRow data-testid="guide-token-zone" sx={z.pick ? { '& td': { color: 'primary.main', fontWeight: 600 } } : undefined}>
      <TableCell>
        {z.zone}
        {tier !== null && (
          <Box component="span" sx={{ ml: 0.75, fontSize: 11, border: 1, borderColor: 'divider', borderRadius: 4, px: 0.75, color: 'text.secondary' }}>
            {tier}
          </Box>
        )}
      </TableCell>
      {timed && (
        <>
          <TableCell sx={NUM}>{z.runs || '-'}</TableCell>
          <TableCell sx={NUM}>{z.fastest ? `${String(Math.round(z.fastest.minutes))} min` : 'not run'}</TableCell>
          <TableCell>{z.pick ? '★' : hidden ? 'hidden' : ''}</TableCell>
        </>
      )}
      {done !== null && <TableCell data-testid="guide-token-done">{done ? '✓' : ''}</TableCell>}
    </TableRow>
  )
}

/** Whose crawls: the player's or the developer's. */
const WHO = { mine: { runs: 'Your runs', who: 'You', whose: 'your' }, dev: { runs: "Developer's runs", who: 'The developer', whose: "the developer's" } }

/** What the player's runs rest on, and which counted toward a token. */
function crawlNote(c: PlayerCrawls): string {
  if (!c.exact) return 'A run is read from its Reward Chest loot, timed from entering the zone (older log: crawl completions not recorded).'
  const counted = `${String(c.counted)} of your ${String(c.runs)} runs counted toward a token${c.held > 0 ? `, ${String(c.held)} while you already held one` : ''}${c.tokens > 0 ? `; ${String(c.tokens)} token${c.tokens === 1 ? '' : 's'} handed over` : ''}.`
  return `Each run is a completion line, timed from entering the zone. ${counted}`
}

function GuideTokenCard({
  dc,
  mine,
  hidden
}: {
  dc: readonly CrawlRow[]
  /** the player's crawls (My log), or null for the developer's */
  mine: PlayerCrawls | null
  hidden: readonly string[]
}): JSX.Element {
  const isHidden = (zone: string): boolean => isHiddenZone(zone, hidden)
  // Today's eight, read at render so the card moves over at the launch instant (Dec 8, 14:00 UTC) (a new array then).
  const list = tokenCrawlZones()
  const { zones: listed, zonesRun, hoursPerToken } = useMemo(() => tokenZones(dc, (z) => isHiddenZone(z, hidden), list), [dc, hidden, list])
  const sortState = useColumnSort(TABLE_SORT_KEYS.guideTokens, TOKEN_SORT)
  const zones = useMemo(() => sortByColumn(listed, sortState.sort, tokenValue, (z) => z.zone), [listed, sortState.sort])
  const timed = dc.length > 0
  const w = mine === null ? WHO.dev : WHO.mine
  const how = mine === null ? 'Run time is from entering the crawl to its reward line.' : crawlNote(mine)
  // the running task's zones: only from completion lines (an older archive's chest proxy knows no task)
  const task = mine?.exact === true ? mine : null
  const done = (zone: string): boolean | null => (task === null ? null : !task.holding && task.toward.includes(zone))
  return (
    <Paper variant="outlined" sx={{ p: 1.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, minWidth: 0 }} data-testid="guide-token-card">
      <Box>
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
          Reincarnation token: {TOKEN_CRAWLS} Dungeon Crawls in these {list.length} Kunark zones
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="guide-token-rules">
          {tokenRulesText()}
        </Typography>
      </Box>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <SortHeadCell col="zone" state={sortState} testid="guide-token-sort-zone">
                Zone
              </SortHeadCell>
              {timed && (
                <>
                  <SortHeadCell col="runs" state={sortState} testid="guide-token-sort-runs" sx={NUM}>
                    {w.runs}
                  </SortHeadCell>
                  <SortHeadCell col="fastest" state={sortState} testid="guide-token-sort-fastest" sx={NUM}>
                    Fastest average
                  </SortHeadCell>
                  <SortHeadCell col="pick" state={sortState} testid="guide-token-sort-pick">
                    Fastest {TOKEN_CRAWLS}
                  </SortHeadCell>
                </>
              )}
              {task !== null && <TableCell>This token</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {zones.map((z) => (
              <TokenRow key={z.zone} z={z} timed={timed} hidden={isHidden(z.zone)} done={done(z.zone)} />
            ))}
          </TableBody>
        </Table>
      </Box>
      {timed ? (
        <Typography variant="body2">
          {hoursPerToken === null ? (
            `${w.who} ran ${String(zonesRun)} of these zones; a token needs ${String(TOKEN_CRAWLS)}.`
          ) : (
            <>
              <Box component="b">About {formatGuideHours(hoursPerToken)} per token</Box> from {w.whose} fastest {TOKEN_CRAWLS}{' '}
              zones.
            </>
          )}{' '}
          {how}
        </Typography>
      ) : null}
      {task !== null && (
        <Typography variant="body2" data-testid="guide-token-toward">
          {towardText(task.toward, task.holding)}
        </Typography>
      )}
      {timed ? null : (
        <Typography variant="body2" sx={{ color: 'text.disabled' }}>
          Your log shows no Dungeon Crawl yet.
        </Typography>
      )}
    </Paper>
  )
}

/** Memoized: the guide's controls re-render on every pick; this redraws only when its own props change. */
export default memo(GuideTokenCard)
