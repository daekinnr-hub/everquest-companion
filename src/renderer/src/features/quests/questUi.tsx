// quests/questUi.tsx — the small pieces every Quests screen draws: the mini label on a list row, an
// item's source tags, an item button (name, tags, hover card, click opens the side panel), a name
// link (an NPC, a zone, a quest), the quiet ↗ that opens a page on the wiki (owner, 2026-12-03:
// "need optional wiki links") and the "View <name> on wiki" text link (owner, 2026-12-05): plain links the
// system browser opens (index.ts's window-open handler), never a request of the app's own.

import { useState, type JSX, type ReactNode } from 'react'
import { Box, ButtonBase, Link, Typography, type SxProps, type Theme } from '@mui/material'
import type { QuestItemInfo, QuestItemSourceRow } from '@shared/quests/types'
import { questWitnessNote, questWitnessTitle } from '@shared/quests/questDropWitness'
import { questItemCardName, questItemShownName } from '@shared/quests/questItemCard'
import { itemDisplayName } from '@shared/itemDisplayName'
import { QUEST_ITEM_TAG_LABEL, questItemTags, type QuestItemTag } from '@shared/quests/questItemTags'
import { wikiPageUrl } from '@shared/wiki'
import { viewOnWikiLabel } from '@shared/quests/questWikiPage'
import { questZoneList, type QuestZoneNames } from '@shared/quests/questZoneWords'
import { CellLink } from '../../lib/CellLink'
import { ItemIcon, ITEM_ICON_DENSE_PX } from '../../lib/ItemIcon'
import { QuestItemCard } from './QuestItemText'
import { ZoneRoutesTooltip } from '../maps/TravelRoutes'

export type MiniTone = 'epic' | 'lock' | 'plain'

const MINI_COLOR: Record<MiniTone, string> = { epic: 'primary.main', lock: 'warning.main', plain: 'text.secondary' }

/** "Epic", "Dec 8", "Repeatable", "Exp" beside a quest name. */
export function MiniLabel({ label, tone = 'plain', title }: { label: string; tone?: MiniTone; title?: string }): JSX.Element {
  const color = MINI_COLOR[tone]
  return (
    <Box
      component="span"
      title={title}
      sx={{
        display: 'inline-block',
        fontSize: 11,
        lineHeight: '16px',
        px: 0.75,
        ml: 0.5,
        borderRadius: 2,
        border: 1,
        borderColor: tone === 'plain' ? 'divider' : color,
        color,
        fontWeight: 500,
        verticalAlign: 'middle'
      }}
    >
      {label}
    </Box>
  )
}

const TAG_COLOR: Record<QuestItemTag, string> = {
  dropped: 'error.main',
  purchased: 'warning.main',
  crafted: 'secondary.main',
  questReward: '#b39ddb',
  foraged: '#5fc4b8',
  groundSpawn: '#5fc4b8',
  fromThisQuest: 'primary.main',
  none: 'text.secondary'
}

const tagSx = (tag: QuestItemTag): object => {
  const color = TAG_COLOR[tag]
  return { fontSize: 11, lineHeight: '16px', px: 0.625, borderRadius: 1.75, border: 1, borderColor: tag === 'none' ? 'divider' : color, color, whiteSpace: 'nowrap' }
}

/** One source tag: "Dropped", "Crafted", "No source data". */
export function ItemTag({ tag }: { tag: QuestItemTag }): JSX.Element {
  return (
    <Box component="span" sx={tagSx(tag)}>
      {QUEST_ITEM_TAG_LABEL[tag]}
    </Box>
  )
}

/** The hover of a "No source data" chip that opens the item's wiki page. */
export const QUEST_NO_SOURCE_HINT = 'No source on the wiki page: open it'

/** "No source data" as a link to the item's wiki page, so the owner can add the source there. */
function NoSourceLink({ href }: { href: string }): JSX.Element {
  return (
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer"
      title={QUEST_NO_SOURCE_HINT}
      data-testid="quest-no-source-wiki"
      onClick={(e) => e.stopPropagation()}
      sx={{ ...tagSx('none'), textDecoration: 'none', mr: 0.75, verticalAlign: 'middle', '&:hover': { color: 'text.primary', borderColor: 'text.secondary' } }}
    >
      {QUEST_ITEM_TAG_LABEL.none} ↗
    </Box>
  )
}

/** The guide door of a quest (owner, 2026-12-05: "the button on the quest page needs to say "Read full Wiki
 *  guide" and next to it "View on wiki""; were "Wiki guide" and "Wiki page ↗"). */
export const QUEST_GUIDE_OPEN_LABEL = 'Read full Wiki guide'

/** "View on wiki", or "View <name> on wiki" (owner, 2026-12-05, on the NPC panel: "lets add view <npc name> on
 *  wiki link also"): THE text link to a page on eqlwiki.com, in every place the tab says it (the quest page's
 *  header and foot, the guide's top, the NPC and item panels). A plain link the system browser opens (index.ts's
 *  window-open handler); the app sends the wiki nothing. `page` is the page our data resolved
 *  (shared/quests/questWikiPage.ts): nothing when there is none. `lead`: a " · " first, for a link inside a line. */
export function QuestViewOnWiki({ page, name, testId, lead = false, sx }: { page: string | undefined; name?: string; testId: string; lead?: boolean; sx?: SxProps<Theme> }): JSX.Element | null {
  const href = wikiPageUrl(page)
  if (href === undefined) return null
  return (
    <>
      {lead && ' · '}
      <Link href={href} target="_blank" rel="noreferrer" color="secondary" data-testid={testId} sx={sx}>
        {viewOnWikiLabel(name)}
      </Link>
    </>
  )
}

/** "Read full Wiki guide · View on wiki", quiet links in the line they sit in (the quest page's header): the
 *  first opens the guide in the side panel, the second the page in the browser. `lead`: a " · " first. */
export function QuestWikiDoors({ onOpenGuide, wikiPage, testId, lead = false }: { onOpenGuide?: (() => void) | undefined; wikiPage?: string | undefined; testId: string; lead?: boolean }): JSX.Element {
  return (
    <>
      {onOpenGuide !== undefined && (
        <>
          {lead && ' · '}
          <Link component="button" type="button" color="secondary" onClick={onOpenGuide} title="Read the quest's wiki page beside the steps, credited to eqlwiki" data-testid={`${testId}-guide`} sx={{ fontSize: 'inherit', verticalAlign: 'baseline' }}>
            {QUEST_GUIDE_OPEN_LABEL}
          </Link>
        </>
      )}
      <QuestViewOnWiki page={wikiPage} lead={lead || onOpenGuide !== undefined} testId={`${testId}-wiki`} />
    </>
  )
}

/** A quiet ↗ that opens `page` on eqlwiki.com: dim until hovered; nothing when there is no page. */
export function QuestWikiLink({ page, what }: { page: string | undefined; what?: string }): JSX.Element | null {
  const href = wikiPageUrl(page)
  if (href === undefined) return null
  return (
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer"
      title={`Open ${what ?? page ?? ''} on eqlwiki.com`}
      aria-label={`Open ${what ?? page ?? ''} on eqlwiki.com`}
      data-testid="quest-wiki-link"
      onClick={(e) => e.stopPropagation()}
      sx={{ color: 'text.secondary', opacity: 0.55, textDecoration: 'none', fontSize: 12, ml: 0.375, mr: 0.5, '&:hover, &:focus-visible': { opacity: 1, color: 'secondary.main' } }}
    >
      ↗
    </Box>
  )
}

export interface QuestItemButtonProps {
  name: string
  count?: number
  info: QuestItemInfo | undefined
  /** an earlier step of the quest on screen hands the player this item */
  fromThisQuest?: boolean
  onOpen: (name: string) => void
  /** false: no source tags after the name (a list that says where the player's own copies are) */
  tags?: boolean
  /** draw the item's wiki door beside the button: a quiet ↗, or the "No source data" chip as the link */
  wiki?: boolean
}

/** An item name with its tags; hover shows the item card, click opens the side panel. With `wiki`, the
 *  wiki door sits beside the button (a link inside a button would be nested interactive content). */
export function QuestItemButton(p: QuestItemButtonProps): JSX.Element {
  if (p.wiki !== true) return <ItemButton {...p} />
  const page = questItemCardName(p.name, p.info)
  const href = wikiPageUrl(page)
  const none = questItemTags(p.info, p.fromThisQuest === true).includes('none')
  if (href === undefined) return <ItemButton {...p} />
  return (
    <>
      <ItemButton {...p} hide={none ? 'none' : undefined} />
      {none ? <NoSourceLink href={href} /> : <QuestWikiLink page={page} />}
    </>
  )
}

function ItemButton({ name, count, info, fromThisQuest = false, onOpen, hide, tags = true }: QuestItemButtonProps & { hide?: QuestItemTag }): JSX.Element {
  return (
    <ButtonBase
      onClick={() => onOpen(name)}
      data-testid="quests-item"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mr: 0.75, my: 0.25, textAlign: 'left', justifyContent: 'flex-start', borderRadius: 0.5, '&:hover .qname': { textDecoration: 'underline' } }}
    >
      <ItemIcon name={questItemCardName(name, info)} size={ITEM_ICON_DENSE_PX} />
      <QuestItemCard item={name} info={info}>
        <Typography component="span" variant="body2" className="qname">
          {itemDisplayName(questItemShownName(name, info), count)}
        </Typography>
      </QuestItemCard>
      {count !== undefined && count > 1 && (
        <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
          ×{count}
        </Typography>
      )}
      {(tags ? questItemTags(info, fromThisQuest) : [])
        .filter((t) => t !== hide)
        .map((t) => (
          <ItemTag key={t} tag={t} />
        ))}
    </ButtonBase>
  )
}

/** A name that opens something (an NPC, a zone, a quest); plain text when there is nothing to open. */
/** " · listed only on the item page": a dropper only one wiki page names (questDropWitness.ts), its tooltip saying what
 *  disagrees. Nothing for a confirmed or an unchallenged row. */
export function WitnessNote({ row }: { row: Pick<QuestItemSourceRow, 'witness'> }): JSX.Element | null {
  const note = questWitnessNote(row)
  if (note === undefined) return null
  return (
    <Box component="span" data-testid="quest-source-witness" title={questWitnessTitle(row)} sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
      {` · ${note}`}
    </Box>
  )
}

export function NameLink({ text, onOpen }: { text: string; onOpen?: () => void }): JSX.Element {
  if (onOpen === undefined) return <>{text}</>
  return <CellLink text={text} onOpen={onOpen} />
}

/** A zone's name, as NameLink, with the "How to get there" card on hover: the top routes into the zone from the Maps
 *  tab's Closest port search (owner, 2026-12-08: "somehow put it on the quests page ... when you hover over a zone name"). */
export function ZoneNameLink({ zone, onOpen }: { zone: string; onOpen?: () => void }): JSX.Element {
  return (
    <ZoneRoutesTooltip zone={zone}>
      <Box component="span" data-testid="quest-zone-name">
        <NameLink text={zone} onOpen={onOpen} />
      </Box>
    </ZoneRoutesTooltip>
  )
}

/** How many zones of several are named before "and N more", which a click opens. */
const ZONES_LISTED = 4

/** Every zone of a step or a source, each a `ZoneNameLink`: "Blackburrow, Qeynos Hills, ... and 3 more" (a click on the
 *  count lists them all; "and more" where the data itself lists no more). */
export function ZoneNameLinks({ at, onOpen }: { at: QuestZoneNames; onOpen: (zone: string) => void }): JSX.Element {
  const [all, setAll] = useState(false)
  const zones = questZoneList(at)
  const shown = all ? zones : zones.slice(0, ZONES_LISTED)
  const left = zones.length - shown.length
  return (
    <span data-testid="quest-zone-names">
      {shown.map((z, i) => (
        <span key={z}>
          {i > 0 && ', '}
          <ZoneNameLink zone={z} onOpen={() => onOpen(z)} />
        </span>
      ))}
      {left > 0 && (
        <>
          {' and '}
          <NameLink text={`${String(left)} more`} onOpen={() => setAll(true)} />
        </>
      )}
      {left === 0 && at.zonesMore === true && ' and more'}
    </span>
  )
}

/** A titled card, as the quest page lays its facts out. */
export function QuestCard({ title, aside, children, testId }: { title: string; aside?: ReactNode; children: ReactNode; testId?: string }): JSX.Element {
  return (
    <Box data-testid={testId} sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.75, py: 1.5, minWidth: 0 }}>
      <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 600, mb: 1 }}>
        {title}
        {aside !== undefined && (
          <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 1, fontWeight: 400 }}>
            {aside}
          </Typography>
        )}
      </Typography>
      {children}
    </Box>
  )
}

/** "mobs L12-24" for a zone's typical band, or nothing. */
export function bandText(band: { typical: readonly [number, number] } | undefined | null): string {
  return band ? `mobs L${String(band.typical[0])}-${String(band.typical[1])}` : ''
}
