// loot/itemPage/ItemDroppers.tsx — WHO DROPS IT, one list (owner, 2026-12-16): every mob the player saw drop it, with how
// often, its chance over its kills, where (open world, Dungeon Crawl, Instance, Raid) and when last, marked when the wiki
// names it too; then the mobs only the wiki names, later expansions last. The first eight, then "Show all N".
// The join is shared/itemPage.ts `itemDroppers`.

import { memo, useMemo, type JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { mobCount, mostSeen, sortDroppers, viewDroppers, type DropperRow } from '@shared/itemPage'
import { placeTitle, type DropPlace } from '@shared/lootPlace'
import { dropChanceText, dropKillsText } from '@shared/moteDropTiers'
import { ShowAllButton } from '../../../components/ShowAllButton'
import { ViewToggle } from '../../../components/ViewToggle'
import { MobPlaceChips } from '../../../lib/mobPlaces'
import { PlaceChips } from '../../../lib/PlaceChips'
import { sameValue } from '../../../lib/viewHistory'
import { dayOf } from './ItemFacts'
import type { ItemView, SetItemView } from './itemView'
import { ItemPanel, LaterChip, MobName, Nothing, OnWikiChip, PILL_PX, ROW_SX, ZoneNames, type ItemPageDoors } from './parts'

/** Mobs, zones and merchants shown before "Show all N". */
export const ROWS_SHOWN = 8

const timesText = (n: number): string => (n === 1 ? 'once' : `${n.toLocaleString()} times`)

function Quiet({ children, title }: { children: string; title?: string }): JSX.Element {
  return (
    <Typography title={title} variant="caption" component="span" sx={{ color: 'text.secondary' }}>
      {children}
    </Typography>
  )
}

/** "8 times 2.6% of 308 kills" for a mob seen; "none in 12 kills" or "not killed yet" for one only the wiki names; a drop
 *  outside the Loot list's time or zone pick is said, never "none". */
function Count({ row }: { row: DropperRow }): JSX.Element | null {
  if (row.seen > 0) {
    return (
      <>
        <Box component="span" sx={{ fontWeight: 700 }}>{timesText(row.seen)}</Box>
        {row.chance !== undefined && <> <Quiet title={dropKillsText(row.chance)}>{dropChanceText(row.chance)}</Quiet></>}
      </>
    )
  }
  if (row.outside === true) return <Quiet title="You looted it from this mob, but not in the time or zone picked on the Loot list.">looted outside this pick</Quiet>
  if (row.kills === undefined) return null
  return <Quiet>{row.kills === 0 ? 'not killed yet' : `none in ${row.kills.toLocaleString()} ${row.kills === 1 ? 'kill' : 'kills'}`}</Quiet>
}

/** Where it dropped for the player, counted when in more than one kind of place; with no such line, where the mob is. */
function Places({ row }: { row: DropperRow }): JSX.Element | null {
  if (row.places.length === 0) return row.kind === 'mob' ? <MobPlaceChips mob={row.name} fontSize={PILL_PX} /> : null
  const counts: Partial<Record<DropPlace, number>> = {}
  if (row.places.length > 1) for (const p of row.places) counts[p.place] = p.count
  return <PlaceChips places={row.places.map((p) => p.place)} counts={counts} titles={{ raid: placeTitle('raid', row.tiers) }} fontSize={PILL_PX} />
}

function DropperName({ row, doors }: { row: DropperRow; doors: ItemPageDoors }): JSX.Element {
  const small = { color: 'text.secondary', fontSize: 12 } as const
  return (
    <Typography variant="body2" sx={{ minWidth: 0 }} data-testid="item-dropper-name">
      {row.kind === 'mob' ? <MobName mob={row.name} page={row.page} doors={doors} /> : row.name}
      {row.kind === 'chest' && <Box component="span" sx={small}>{' not a mob'}</Box>}
      {row.level !== undefined && <Box component="span" sx={small}>{` lvl ${row.level}`}</Box>}
      <LaterChip later={row.later} />
    </Typography>
  )
}

/** Kept while its row says the same: a kill works the whole list out again, and it can be shown 300 long. */
const DropperLine = memo(function DropperLine({ row, most, doors }: { row: DropperRow; most: number; doors: ItemPageDoors }): JSX.Element {
  const seen = row.seen > 0
  return (
    <Box sx={ROW_SX} data-testid="item-dropper" data-seen={seen ? 'yes' : 'no'}>
      <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <DropperName row={row} doors={doors} />
        <Typography variant="body2" sx={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }} data-testid="item-dropper-count">
          <Count row={row} />
        </Typography>
      </Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.7 }}>
        <ZoneNames zones={row.zones} doors={doors} />
        <Places row={row} />
        {seen && row.lastTs !== undefined && <span style={{ whiteSpace: 'nowrap' }}>{` · last ${dayOf(row.lastTs)}`}</span>}
        {seen && row.wiki && <OnWikiChip />}
      </Typography>
      {seen && (
        <Box sx={{ height: 3, mt: 0.5, bgcolor: 'action.hover', borderRadius: 1 }}>
          <Box sx={{ height: 3, width: `${String((row.seen / most) * 100)}%`, bgcolor: 'secondary.main', borderRadius: 1 }} />
        </Box>
      )}
    </Box>
  )
}, (was, now) => was.most === now.most && was.doors === now.doors && sameValue(was.row, now.row))

interface DroppersProps {
  rows: readonly DropperRow[]
  view: ItemView
  setView: SetItemView
  doors: ItemPageDoors
  /** the rows are cut to the Loot list's time or zone pick */
  cut: boolean
  /** the item's own "out of era" mark, beside the title */
  era?: JSX.Element
}

/** Are there both the player's own and mobs only the wiki names? Without both, the choice between them is not drawn. */
const bothKinds = (rows: readonly DropperRow[]): boolean => mobCount(viewDroppers(rows, 'wiki')) > 0 && viewDroppers(rows, 'seen').length > 0

/** Which mobs and in what order: each choice only where it would change the list. */
function Choices({ rows, view, setView }: Pick<DroppersProps, 'rows' | 'view' | 'setView'>): JSX.Element | null {
  const mine = viewDroppers(rows, 'seen')
  const [seen, wiki] = [mobCount(mine), mobCount(viewDroppers(rows, 'wiki'))]
  const which = bothKinds(rows)
  const order = mine.length > 1 && view.droppers !== 'wiki'
  if (!which && !order) return null
  return (
    <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1, justifyContent: 'space-between', mb: 0.5, '& .MuiToggleButton-root': { py: 0.25, px: 1 } }}>
      {which && (
        <ViewToggle
          label="Which mobs"
          value={view.droppers}
          testId="item-droppers-view"
          asWritten
          options={[
            { value: 'all', label: `All ${String(mobCount(rows))}`, testId: 'item-droppers-view-all' },
            { value: 'seen', label: `You saw ${String(seen)}`, testId: 'item-droppers-view-seen' },
            { value: 'wiki', label: `Only on the wiki ${String(wiki)}`, testId: 'item-droppers-view-wiki' }
          ]}
          onChange={(droppers) => { setView({ droppers, mobs: false }) }}
        />
      )}
      {order && (
        <ViewToggle
          label="In order of"
          value={view.sort}
          testId="item-droppers-sort"
          asWritten
          options={[
            { value: 'drops', label: 'Most drops', testId: 'item-droppers-sort-drops' },
            { value: 'chance', label: 'Best chance', title: 'Drops over your kills of the mob, once you have 10 kills.', testId: 'item-droppers-sort-chance' }
          ]}
          onChange={(sort) => { setView({ sort }) }}
        />
      )}
    </Stack>
  )
}

export function ItemDroppers({ rows, view: picked, setView, doors, cut, era }: DroppersProps): JSX.Element {
  // A pick kept from when there was a choice never leaves the list empty with no control to bring it back.
  const view = bothKinds(rows) ? picked : { ...picked, droppers: 'all' as const }
  const listed = useMemo(() => sortDroppers(viewDroppers(rows, view.droppers), view.sort), [rows, view.droppers, view.sort])
  const most = mostSeen(rows)
  return (
    <ItemPanel title="Who drops it" aside={era} testId="item-droppers">
      <Choices rows={rows} view={view} setView={setView} />
      {rows.length === 0 && <Nothing>{`No mob the wiki knows of, and ${cut ? 'none dropped it for you in this pick' : 'you have not seen one drop it'}.`}</Nothing>}
      {(view.mobs ? listed : listed.slice(0, ROWS_SHOWN)).map((row) => (
        <DropperLine key={row.key} row={row} most={most} doors={doors} />
      ))}
      <ShowAllButton
        all={view.mobs}
        total={listed.length}
        cap={ROWS_SHOWN}
        noun={mobCount(listed) === listed.length ? 'mobs' : 'sources'}
        less="Show fewer"
        testId="item-droppers-all"
        onToggle={() => { setView({ mobs: !view.mobs }) }}
      />
    </ItemPanel>
  )
}
