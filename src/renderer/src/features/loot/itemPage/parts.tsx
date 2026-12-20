// loot/itemPage/parts.tsx — the pieces every panel of the Loot item page draws (owner, 2026-12-16; requirements/item-page.md):
// the panel, the links by what they name, and the two small marks. Every name is the app's own link (`CellLink`), plain
// text where the host gave no door (the item dialog on the Mobs tab) or the app knows no page for it.

import type { JSX, ReactNode } from 'react'
import { Box, Paper, Stack, Typography } from '@mui/material'
import type { ZoneShort } from '@shared/maps'
import { zoneShortName } from '@shared/zones'
import { CellLink } from '../../../lib/CellLink'
import { ItemIcon } from '../../../lib/ItemIcon'
import { EQ_ITEM_COLORS } from '../../../lib/ItemWindow'
import { catalogMob } from '../../../lib/itemSources'
import { KnownItemTooltip } from '../../../lib/KnownItemTooltip'
import { pillStyle } from '../../../lib/PlaceChips'
import { dropMobTarget, dropZoneTarget } from '../../gear/dropLinks'
import type { MapFocus } from '../../maps/mapFocus'
import type { MobTarget } from '../../mobs/mobTarget'

/** The page's ways out, by their `appRouting` names; each absent where the host has no router in hand. */
export interface ItemPageDoors {
  onOpenMob?: ((t: MobTarget) => void) | undefined
  onOpenMapZone?: ((zone: ZoneShort) => void) | undefined
  /** the Maps tab on a merchant's own pin */
  onOpenMapAt?: ((focus: MapFocus) => void) | undefined
  /** a Sky quest's `Class::Name` key: the Plane of Sky tab on it */
  onOpenQuest?: ((key: string) => void) | undefined
  /** another item's page, in place; Back returns to this one */
  onOpenItem?: ((item: string) => void) | undefined
}

/** The size of a small pill on this page (the hover cards' is 9). */
export const PILL_PX = 11

export const SUB_SX = { color: 'text.secondary', display: 'block', lineHeight: 1.6 } as const

/** A row of a panel's list: a hairline under each but the last. */
export const ROW_SX = { py: 0.75, borderBottom: '1px solid', borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } } as const

export function ItemPanel({ title, aside, testId, children }: { title?: string; aside?: ReactNode; testId: string; children: ReactNode }): JSX.Element {
  return (
    <Paper variant="outlined" component="section" data-testid={testId} sx={{ p: 1.5, minWidth: 0 }}>
      {title !== undefined && (
        <Stack direction="row" useFlexGap sx={{ alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 1.5, mb: 0.5 }}>
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, lineHeight: 1.4 }}>
            {title}
          </Typography>
          {aside}
        </Stack>
      )}
      {children}
    </Paper>
  )
}

/** The plain sentence of a panel that has nothing to list. */
export function Nothing({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
      {children}
    </Typography>
  )
}

/** "comes with Velious", on a quest, a mob, a merchant or a zone that is not in the game yet. */
export function LaterChip({ later, title }: { later: string | undefined; title?: string | undefined }): JSX.Element | null {
  if (later === undefined) return null
  return (
    <span data-testid="item-later" title={title ?? 'Not in the game yet.'} style={pillStyle('#e8a860', 6, false, PILL_PX)}>
      {later.startsWith('a ') ? `in ${later}` : `comes with ${later}`}
    </span>
  )
}

export function OnWikiChip(): JSX.Element {
  return (
    <span data-testid="item-on-wiki" title="The wiki names this mob too." style={pillStyle('#9cc79a', 6, false, PILL_PX)}>
      on the wiki
    </span>
  )
}

/** Opens the zone's map; a zone the table refuses stays text. Takes the log's spelling (`... 4 (Refined)`) and the wiki's. */
export function ZoneName({ zone, doors }: { zone: string; doors: ItemPageDoors }): JSX.Element {
  const open = doors.onOpenMapZone
  const stem = open === undefined ? null : (dropZoneTarget(zone) ?? zoneShortName(zone))
  if (stem === null || open === undefined) return <>{zone}</>
  return <CellLink text={zone} onOpen={() => { open(stem) }} />
}

export function ZoneNames({ zones, doors }: { zones: readonly string[]; doors: ItemPageDoors }): JSX.Element {
  return (
    <>
      {zones.map((zone, i) => (
        <span key={zone}>
          {i > 0 && ', '}
          <ZoneName zone={zone} doors={doors} />
        </span>
      ))}
    </>
  )
}

/** Opens the mob's page: on its catalog page when the source stated one, else by the name. */
export function MobName({ mob, page, doors }: { mob: string; page?: string | undefined; doors: ItemPageDoors }): JSX.Element {
  const open = doors.onOpenMob
  if (open === undefined) return <>{mob}</>
  return <CellLink text={mob} onOpen={() => { open(dropMobTarget(mob, page ?? '')) }} />
}

/** A quest's givers ("Kargek Redblade, Wenden Blackhammer"), each a link when the mob catalog knows the name. */
export function GiverNames({ givers, doors }: { givers: string; doors: ItemPageDoors }): JSX.Element {
  return (
    <>
      {givers.split(', ').map((name, i) => {
        const page = catalogMob(name)?.page
        return (
          <span key={`${String(i)}:${name}`}>
            {i > 0 && ', '}
            {page === undefined ? name : <MobName mob={name} page={page} doors={doors} />}
          </span>
        )
      })}
    </>
  )
}

/** Another item: its icon, its card on hover, its page on a click. */
export function ItemLink({ name, doors }: { name: string; doors: ItemPageDoors }): JSX.Element {
  const open = doors.onOpenItem
  return (
    // One block, so a line never ends on the icon of the name under it.
    <Box component="span" sx={{ display: 'inline-block', maxWidth: '100%' }}>
      <ItemIcon name={name} size={16} inline hold={false} sx={{ mr: 0.5 }} />
      <KnownItemTooltip name={name} clickThrough>
        <Box component="span" sx={{ color: EQ_ITEM_COLORS.name }}>
          {open === undefined ? name : <CellLink text={name} onOpen={() => { open(name) }} />}
        </Box>
      </KnownItemTooltip>
    </Box>
  )
}
