// MapPaneHits.tsx — the sidebar's "Other zones" section: a search's matches on every other map and in the wiki's
// bestiary, each row naming its zone (JOS-135). Moved out of MapMobPane.tsx unchanged when that file reached the
// repo's line ceiling (2026-12-14, the Zone page's mob card and Loot here); the MapMobPaneRow.tsx precedent.

import type { JSX } from 'react'
import { List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material'
import { jumpTarget, type CrossZoneRow, type JumpTarget } from './crossZone'
import { PinMark, SectionHead, WithPageDoor } from './MapMobPaneRow'
import type { MobTarget } from '../mobs/mobTarget'
import { MobEraChip } from '../planner/PlannerChips'

/**
 * ONE cross-zone row: what it is, which zone it is in, and what that zone can tell you.
 *
 * The second line is the ZONE FIRST, always, because the zone is the answer this section exists to
 * give (JOS-135: "which zone is Tarn Visilin in?"). The row's own note follows it when there is
 * one, so a row that cannot take you anywhere says why on the same line rather than by being
 * mysteriously dead.
 */
function HitRow({
  row,
  onHit,
  onOpenMob
}: {
  row: CrossZoneRow
  onHit: (to: JumpTarget) => void
  onOpenMob?: ((target: MobTarget) => void) | undefined
}): JSX.Element {
  const to = jumpTarget(row)
  const button = (
    <ListItemButton
      dense
      disabled={to == null}
      data-testid="maps-pane-hit"
      data-kind={row.kind}
      data-zone={row.zone ?? ''}
      onClick={() => {
        if (to) onHit(to)
      }}
      sx={{ gap: 0.75, alignItems: 'flex-start' }}
    >
      {/* The pin column states whether this row lands on a SPOT. A map label always does; a wiki
          mob does only when its page stated a position it can attribute to that one zone. */}
      <PinMark locatable={row.at != null} />
      <ListItemText
        primary={row.name}
        secondary={row.note == null ? row.zoneName : `${row.zoneName} · ${row.note}`}
        slotProps={{
          primary: { variant: 'body2', noWrap: true },
          secondary: { variant: 'caption' }
        }}
      />
      {/* A search is a lookup: an out-of-era mob stays in the list and says so (crossZone.ts). */}
      <MobEraChip mob={row} />
      {row.level !== undefined && row.level !== '' && (
        <Typography variant="caption" sx={{ color: 'text.disabled', flexShrink: 0, pt: 0.25 }}>
          {row.level}
        </Typography>
      )}
    </ListItemButton>
  )
  if (row.kind !== 'mob' || row.entry == null || onOpenMob == null) return button
  // The same page door the this-zone rows carry: a mob in a zone with no installed map has a
  // dead jump but a live page.
  const entry = row.entry
  return (
    <WithPageDoor onOpen={() => { onOpenMob({ mob: row.name, entry }) }}>{button}</WithPageDoor>
  )
}

/**
 * THE CROSS-ZONE SECTION — an answer from a DIFFERENT map, so every row names its zone.
 *
 * TWO AUTHORITIES, ONE RANKED LIST (JOS-135). It used to be map-label text only, which is why
 * searching a High Keep NPC from High Pass answered nothing: no pack labels him. The wiki's
 * bestiary answers that question and the map corpus answers "what is that place called", so both
 * feed one list scored by the same scorer — see crossZone.ts for why merging them is honest and
 * why the zone tokens are kept out of the query side.
 *
 * Absent until the box has something in it, because with no query it would be the whole corpus and
 * a scroll bar to nowhere. Clicking one loads that zone, so the row is a doorway out of this map
 * rather than a thing to select on it: it carries no selection ring. A pick here PINS the map
 * (JOS-97) — an explicit choice, which is exactly the case that rule exists to honour.
 */
export function HitSection({
  query,
  hits,
  onHit,
  onOpenMob
}: {
  query: string
  hits: readonly CrossZoneRow[]
  onHit: (to: JumpTarget) => void
  onOpenMob?: ((target: MobTarget) => void) | undefined
}): JSX.Element | null {
  if (query.trim().length === 0) return null
  return (
    <Stack spacing={0.5} sx={{ mb: 1 }}>
      <SectionHead title="Other zones" note="every map + the wiki" />
      {hits.length > 0 ? (
        <List dense disablePadding>
          {hits.map((row) => (
            <HitRow key={row.id} row={row} onHit={onHit} onOpenMob={onOpenMob} />
          ))}
        </List>
      ) : (
        <Typography variant="caption" sx={{ color: 'text.disabled', px: 1, pb: 0.5 }}>
          Nothing anywhere else answers to that.
        </Typography>
      )}
    </Stack>
  )
}
