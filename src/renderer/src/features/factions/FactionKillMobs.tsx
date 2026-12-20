// factions/FactionKillMobs.tsx — the mobs of one kill family, under its row on the Kills table: each mob's
// gain, its name (a click opens it on the Mobs tab), level, zone (a Maps link when the zone resolves), its
// first stated spot (a click copies `/waypoint`, the app's CopyLoc), and what else the kill moves. Every
// header sorts; with none picked the rows keep the family's best-first order (shared/factionKills.ts).

import { type JSX, useMemo, useState } from 'react'
import { Box, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material'
import { killSortValue, type FactionKill, type KillColumn, type KillSide } from '@shared/factionKills'
import { sortByColumn, TABLE_SORT_KEYS, type SortDir } from '@shared/tableSort'
import { CopyLoc } from '../../components/CopyLoc'
import { CellLink } from '../../lib/CellLink'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { HitList } from './FactionReceipt'
import { ShowAllButton } from '../../components/ShowAllButton'
import { ZoneLink, type WorkPanelLinks } from './FactionWorkPanel'
import { LogSeenChip, LogSeenNote } from './FactionLogSeen'

/** How many mobs a family shows before "Show all N". */
export const MOB_CAP = 10

const NATURAL_UP: ReadonlySet<KillColumn> = new Set(['mob', 'level', 'zone', 'spot', 'sides'])
const MOB_SORT: ColumnSortSpec<KillColumn> = {
  keys: ['gain', 'mob', 'level', 'zone', 'spot', 'sides'],
  initial: null,
  natural: (k): SortDir => (NATURAL_UP.has(k) ? 'asc' : 'desc')
}

/** Every other faction a kill moves, on the quest receipt's own line (FactionReceipt.tsx `HitList`): gains
 *  green, losses that cost you red, free ones dimmed, a click marks Ignore; all of them, wrapping. */
export function SideCell({ sides, links }: { sides: readonly KillSide[]; links: WorkPanelLinks }): JSX.Element {
  if (sides.length === 0) return <Box component="span" sx={{ color: 'text.disabled' }}>none</Box>
  return <HitList hits={sides.map((s) => ({ name: s.faction, key: s.key, up: s.tone === 'gain', words: s.words }))} links={links} />
}

/** A level as the pages state it: "36-40", "12", or "?". */
export function levelText(lo: number | null, hi: number | null): string {
  if (lo === null) return '?'
  return hi === null || hi === lo ? String(lo) : `${String(lo)}-${String(hi)}`
}

const CELL = { py: 0.25, px: 0.5, fontSize: 13, verticalAlign: 'top' } as const

function MobRow({ k, links, faction }: { k: FactionKill; links: WorkPanelLinks; faction?: string }): JSX.Element {
  const open = links.onOpenMob
  const zone = k.zone
  return (
    <TableRow data-testid="factions-kill-mob">
      <TableCell sx={{ ...CELL, color: 'success.main', fontWeight: 600, whiteSpace: 'nowrap', textAlign: 'right' }}>{k.gain}</TableCell>
      <TableCell sx={CELL}>
        {k.logOnly === true && k.seen !== undefined && <LogSeenChip seen={k.seen} {...(faction === undefined ? {} : { faction })} />}
        {open === undefined ? k.mob : <CellLink text={k.mob} onOpen={() => open({ mob: k.mob })} />}
        {k.seen !== undefined && <LogSeenNote seen={k.seen} />}
      </TableCell>
      <TableCell sx={{ ...CELL, whiteSpace: 'nowrap', color: 'text.secondary' }}>
        {levelText(k.lo === Number.MAX_SAFE_INTEGER ? null : k.lo, k.hi)}
      </TableCell>
      <TableCell sx={{ ...CELL, color: 'text.secondary' }}>{zone === undefined ? '' : <ZoneLink zone={zone} onOpenZone={links.onOpenZone} />}</TableCell>
      <TableCell sx={CELL}>
        {k.loc === undefined ? (
          <Box component="span" title="the mob page states no spot" sx={{ color: 'text.disabled' }}>
            none
          </Box>
        ) : (
          <CopyLoc loc={k.loc} mob={k.mob} {...(zone === undefined ? {} : { zone })} testId="factions-kill-loc" />
        )}
      </TableCell>
      <TableCell sx={{ ...CELL, fontSize: 12 }}>
        <SideCell sides={k.sides} links={links} />
      </TableCell>
    </TableRow>
  )
}

/** One family's mobs, best first until a header is clicked; the best 10, then "Show all N". */
export default function FactionKillMobs({ kills, links, faction }: { kills: readonly FactionKill[]; links: WorkPanelLinks; faction?: string }): JSX.Element {
  const state = useColumnSort(TABLE_SORT_KEYS.factionKillMobs, MOB_SORT)
  const [all, setAll] = useState(false)
  const sorted = useMemo(() => sortByColumn(kills, state.sort, killSortValue, (k) => k.mob), [kills, state.sort])
  const head = { py: 0.25, px: 0.5, fontSize: 12 } as const
  return (
    <Box sx={{ pl: 0.5, pb: 1 }} data-testid="factions-kill-mobs" onClick={(e) => e.stopPropagation()}>
      <Table size="small" sx={{ width: 'auto', minWidth: '60%' }}>
        <TableHead>
          <TableRow>
            <SortHeadCell col="gain" state={state} align="right" sx={head}>Gain</SortHeadCell>
            <SortHeadCell col="mob" state={state} sx={head}>Mob</SortHeadCell>
            <SortHeadCell col="level" state={state} sx={head}>Level</SortHeadCell>
            <SortHeadCell col="zone" state={state} sx={head}>Zone</SortHeadCell>
            <SortHeadCell col="spot" state={state} sx={head}>Spot</SortHeadCell>
            <SortHeadCell col="sides" state={state} sx={head}>Side effects</SortHeadCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {(all ? sorted : sorted.slice(0, MOB_CAP)).map((k) => (
            <MobRow key={`${k.page}:${k.mob}`} k={k} links={links} {...(faction === undefined ? {} : { faction })} />
          ))}
        </TableBody>
      </Table>
      <ShowAllButton all={all} total={kills.length} cap={MOB_CAP} noun="mobs" onToggle={() => setAll((v) => !v)} testId="factions-kill-mobs-all" />
    </Box>
  )
}
