// quests/QuestSidePanel.tsx — the detail panel beside a quest (a bottom sheet on a narrow window):
// an item (tags, sources grouped, the recipe with its door to the Tradeskills tab, the quests that reward or need it, the full item
// card), an NPC (zone, level, class, loc, factions, map and Mobs doors; the map door rings the NPC's
// own pin where the Maps tab draws one: questNpcPin.ts), a zone (level band, Maps
// door), a graph step (QuestNodePanel.tsx) or the quest's Wiki guide (QuestWikiGuide.tsx: secondary, opened
// from "Read full Wiki guide" in the steps header, so the graph stays beside it; owner 2026-12-05). Esc closes it.
//
// RESIZABLE, DOCKABLE (owner, 2026-12-05: "panel can be wider, maybe they can change the size somehow,
// expandable, or full app or dockable below ... it should remember how they left it"): the shared
// lib/DockPanel.tsx. Its left edge drags (its top edge docked below), the header's buttons dock it on the right,
// below or full width, and the layout is the tab's remembered view choice (questViewPrefs.ts `dock`): one for
// the guide, one for every other target, so a guide read full width does not open the next step over the graph.
// The guide's header has "View on wiki" at its top (owner, the same day).
//
// "View <name> on wiki" (owner, 2026-12-05, on the NPC panel: "lets add view <npc name> on wiki link also"):
// under the NPC panel's Show on map / Open in Mobs and the item panel's Full item card, to the page our data
// resolved for the name (shared/quests/questWikiPage.ts); none when our data has no page. A zone panel has
// none (no zone page list in the renderer); a step panel has its ↗ beside each name (QuestNodePanel.tsx).

import { type JSX, type ReactNode, type RefObject, useEffect, useRef } from 'react'
import { Box, Button, IconButton, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { formatQuestLoc, questItemSourceGroups, questLocNumbers, type QuestSourceGroup } from '@shared/quests/questPageView'
import { questRowOutOfEra } from '@shared/quests/questSourceEra'
import { questSourceZones } from '@shared/quests/questZone'
import { CopyLoc } from '../../components/CopyLoc'
import { questItemTags } from '@shared/quests/questItemTags'
import { questItemShownName } from '@shared/quests/questItemCard'
import { scrollSpellName } from '@shared/scrollSpell'
import { SpellName } from '../../lib/SpellName'
import type { QuestItemSourceRow, QuestNpcInfo } from '@shared/quests/types'
import type { QuestTabData } from './questData'
import { QuestNodeBody, type QuestNodePanelCtx } from './QuestNodePanel'
import { QuestRecipeDoor } from './QuestRecipeDoor'
import { QuestWikiGuide } from './QuestWikiGuide'
import { QuestFactionName } from './QuestFactCards'
import { useMapsEra } from '../maps/useMapData'
import { useQuestStepView } from './questStepContext'
import { questNpcPin } from './questNpcPin'
import { zoneBandFor, zoneShortFor, type QuestLinks } from './questPlaces'
import { ItemTag, NameLink, QuestViewOnWiki, WitnessNote, ZoneNameLinks } from './questUi'
import { QuestSpawnLine } from './QuestSpawnLine'
import { DockModeButtons, DockPanel } from '../../lib/DockPanel'
import { setQuestDock, useQuestViewPrefs } from './questViewPrefs'
import type { QuestDockKind } from '@shared/quests/questViewPrefs'
import { questItemWikiPage, questNpcWikiPage } from '@shared/quests/questWikiPage'

export interface QuestPanelTarget {
  kind: 'item' | 'npc' | 'zone' | 'node' | 'guide'
  /** the item, NPC or zone name; a node's graph key; the guide's quest page */
  name: string
}

export interface QuestSidePanelProps {
  target: QuestPanelTarget
  data: QuestTabData
  links: QuestLinks
  onClose: () => void
  /** the app's full item card for this item */
  onFullItem: (name: string) => void
  /** the graph on screen, for a node target */
  nodeCtx?: QuestNodePanelCtx
}

const KIND_LABEL: Record<QuestPanelTarget['kind'], string> = { item: 'Item', npc: 'NPC', zone: 'Zone', node: 'Step', guide: 'Wiki guide' }

const dim = { color: 'text.secondary' }

/** The panel's wiki link: the guide's top link's size, on its own line under the panel's doors. */
const PANEL_WIKI_SX = { display: 'block', width: 'fit-content', mt: 1, fontSize: 13 }

function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <Box sx={{ mt: 1.5 }}>
      <Typography variant="caption" component="h4" sx={{ ...dim, fontWeight: 600 }}>
        {title}
      </Typography>
      <Box sx={{ fontSize: 13 }}>{children}</Box>
    </Box>
  )
}

function QuestName({ page, p }: { page: string; p: QuestSidePanelProps }): JSX.Element {
  const q = p.data.byPage.get(page)
  return <NameLink text={q?.name ?? page} onOpen={q === undefined ? undefined : () => p.links.onOpenQuest(page)} />
}

/** A source row's level, its loc (a click copies its /waypoint) and its note. */
function SourceExtra({ row }: { row: QuestItemSourceRow }): JSX.Element {
  const loc = formatQuestLoc(row.loc)
  return (
    <>
      {row.level !== undefined && <Box component="span" sx={dim}>{` · L${row.level}`}</Box>}
      {loc !== undefined && row.loc !== undefined && (
        <Box component="span" sx={dim}>
          {' · loc '}
          <CopyLoc loc={questLocNumbers(row.loc)} {...(row.from === undefined ? {} : { mob: row.from })} {...(row.zone === undefined ? {} : { zone: row.zone })}>
            {loc}
          </CopyLoc>
        </Box>
      )}
      {row.detail !== undefined && <Box component="span" sx={dim}>{` · ${row.detail}`}</Box>}
    </>
  )
}

function SourceRow({ kind, row, p }: { kind: QuestSourceGroup['kind']; row: QuestItemSourceRow; p: QuestSidePanelProps }): JSX.Element {
  const from = row.from
  let name: ReactNode = from ?? '?'
  if (from !== undefined && kind === 'questReward') name = <QuestName page={from} p={p} />
  else if (from !== undefined && (kind === 'dropped' || kind === 'purchased')) name = <NameLink text={from} onOpen={() => p.links.onOpenNpc(from)} />
  const out = questRowOutOfEra(row)
  const at = questSourceZones(row)
  return (
    <Box component="li" sx={{ opacity: out ? 0.6 : 1 }}>
      {name}
      {at.zone !== undefined && (
        <>
          {' · '}
          <ZoneNameLinks at={at} onOpen={p.links.onOpenZone} />
        </>
      )}
      <SourceExtra row={row} />
      <WitnessNote row={row} />
      {out && <Box component="span" sx={dim}> · out of era</Box>}
      {from !== undefined && kind === 'dropped' && <QuestSpawnLine name={from} data={p.data} links={p.links} />}
    </Box>
  )
}

function RecipeLines({ name, p }: { name: string; p: QuestSidePanelProps }): JSX.Element | null {
  const recipe = p.data.items[name]?.recipe
  if (recipe === undefined) return null
  const head = [recipe.tradeskill, recipe.container === undefined ? undefined : `in ${recipe.container}`, recipe.trivial === undefined ? undefined : `trivial ${String(recipe.trivial)}`]
  return (
    <>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Box sx={dim}>{head.filter((s) => s !== undefined).join(' · ')}</Box>
        <QuestRecipeDoor item={name} skill={recipe.tradeskill} links={p.links} />
      </Stack>
      <Box component="ul" sx={{ m: 0, pl: 2 }}>
        {recipe.ingredients.length === 0 && <li>Ingredients not listed.</li>}
        {recipe.ingredients.map((g) => (
          <li key={g.item}>
            {g.count !== undefined && g.count > 1 ? `${String(g.count)}× ` : ''}
            <NameLink text={g.item} onOpen={() => p.links.onOpenItem(g.item)} />
          </li>
        ))}
      </Box>
    </>
  )
}

/** A scroll ("Spell: Gather Shadows"): the spell it teaches, THE spell card and its page (lib/SpellName). */
function ScrollSpell({ name }: { name: string }): JSX.Element | null {
  const spell = scrollSpellName(name)
  if (spell === undefined) return null
  return (
    <Section title="Spell">
      <SpellName name={spell} testId="quests-item-spell" />
    </Section>
  )
}

function ItemBody({ name, p }: { name: string; p: QuestSidePanelProps }): JSX.Element {
  const info = p.data.items[name]
  const groups = questItemSourceGroups(info)
  return (
    <>
      <ScrollSpell name={name} />
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {questItemTags(info).map((t) => (
          <ItemTag key={t} tag={t} />
        ))}
      </Stack>
      {info?.flags !== undefined && info.flags.length > 0 && <Typography variant="caption" sx={dim}>{info.flags.join(' · ')}</Typography>}
      {info?.noPage === true && <Typography variant="body2" sx={{ ...dim, mt: 1 }}>No item page in the app&apos;s data yet.</Typography>}
      {info === undefined && <Typography variant="body2" sx={{ ...dim, mt: 1 }}>Where this comes from is not in the quest data yet.</Typography>}
      {groups.map((g) => (
        <Section key={g.kind} title={g.title}>
          {g.kind === 'crafted' && <RecipeLines name={name} p={p} />}
          <Box component="ul" sx={{ m: 0, pl: 2 }}>
            {g.rows.map((row, i) => (
              <SourceRow key={`${row.from ?? ''}:${String(i)}`} kind={g.kind} row={row} p={p} />
            ))}
            {g.more > 0 && <Box component="li" sx={dim}>+{g.more} more</Box>}
          </Box>
        </Section>
      ))}
      {info?.usedBy !== undefined && info.usedBy.length > 0 && (
        <Section title="Needed by">
          <Box component="ul" sx={{ m: 0, pl: 2 }}>
            {info.usedBy.map((page) => (
              <li key={page}>
                <QuestName page={page} p={p} />
              </li>
            ))}
          </Box>
        </Section>
      )}
      <Button variant="outlined" size="small" sx={{ mt: 1.5 }} onClick={() => p.onFullItem(name)} data-testid="quests-full-item">
        Full item card
      </Button>
      <QuestViewOnWiki page={questItemWikiPage(name, info)} name={questItemShownName(name, info)} testId="quests-item-wiki" sx={PANEL_WIKI_SX} />
    </>
  )
}

function Facts({ rows }: { rows: [string, ReactNode][] }): JSX.Element {
  return (
    <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0,1fr)', gap: '4px 12px', m: 0, fontSize: 13 }}>
      {rows.map(([k, v]) => (
        <Box key={k} sx={{ display: 'contents' }}>
          <Box component="dt" sx={dim}>
            {k}
          </Box>
          <Box component="dd" sx={{ m: 0 }}>
            {v}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

function npcRows(name: string, info: QuestNpcInfo, onZone: (zone: string) => void): [string, ReactNode][] {
  const rows: [string, ReactNode][] = []
  const zones = info.zones ?? []
  const loc = formatQuestLoc(info.loc)
  if (zones.length > 0) rows.push(['Zone', <NameLink key="z" text={zones.join(', ')} onOpen={() => onZone(zones[0])} />])
  if (info.level !== undefined) rows.push(['Level', info.level])
  if (info.class !== undefined) rows.push(['Class', info.class])
  if (loc !== undefined && info.loc !== undefined)
    rows.push([
      'Loc',
      <CopyLoc key="l" loc={questLocNumbers(info.loc)} mob={name} {...(zones[0] === undefined ? {} : { zone: zones[0] })} testId="quests-npc-loc">
        {loc}
      </CopyLoc>
    ])
  if ((info.factions ?? []).length > 0) rows.push(['Factions', <NpcFactions key="f" names={info.factions ?? []} />])
  return rows
}

/** The NPC's factions, each the app's usual link to the Factions tab (audit 2026-12-03, A8). */
function NpcFactions({ names }: { names: readonly string[] }): JSX.Element {
  const standings = useQuestStepView().evidence.standings
  return (
    <span data-testid="quests-npc-factions">
      {names.map((f, i) => (
        <span key={f}>
          {i > 0 && ', '}
          <QuestFactionName name={f} standings={standings} />
        </span>
      ))}
    </span>
  )
}

/** "Show on map": the Zone map on the NPC's own pin where the Maps tab draws one (questNpcPin.ts), else its zone. */
function NpcMapButton({ name, info, links }: { name: string; info: QuestNpcInfo | undefined; links: QuestLinks }): JSX.Element | null {
  const eraOnly = useMapsEra()
  const zone = info?.zones?.[0]
  const pin = links.onOpenMapAt === undefined ? null : questNpcPin(name, info, eraOnly)
  if (pin === null && (links.onOpenMap === undefined || zoneShortFor(zone) === null)) return null
  const open = (): void => {
    if (pin !== null) links.onOpenMapAt?.(pin)
    else links.onOpenMap?.(zone ?? '')
  }
  return (
    <Button size="small" variant="outlined" onClick={open} data-testid="quests-npc-map" data-pin={pin === null ? 'zone' : 'npc'}>
      Show on map
    </Button>
  )
}

function NpcBody({ name, p }: { name: string; p: QuestSidePanelProps }): JSX.Element {
  const info = p.data.npcs[name]
  const rows = info === undefined ? [] : npcRows(name, info, p.links.onOpenZone)
  const none = info?.noPage === true ? "No mob page in the app's data." : 'Nothing known about this NPC yet.'
  return (
    <>
      {rows.length > 0 ? <Facts rows={rows} /> : <Typography variant="body2" sx={dim}>{none}</Typography>}
      <QuestSpawnLine name={name} data={p.data} links={p.links} sx={{ mt: 0.5 }} />
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <NpcMapButton name={name} info={info} links={p.links} />
        {p.links.onOpenMob !== undefined && <Button size="small" variant="outlined" onClick={() => p.links.onOpenMob?.(name)}>Open in Mobs</Button>}
      </Stack>
      <QuestViewOnWiki page={questNpcWikiPage(name, info)} name={name} testId="quests-npc-wiki" sx={PANEL_WIKI_SX} />
    </>
  )
}

function ZoneBody({ name, p }: { name: string; p: QuestSidePanelProps }): JSX.Element {
  const band = zoneBandFor(name)
  const canMap = p.links.onOpenMap !== undefined && zoneShortFor(name) !== null
  return (
    <>
      {band === null ? (
        <Typography variant="body2" sx={dim}>No mob levels in the data for this zone.</Typography>
      ) : (
        <Facts rows={[['Mob levels', `${String(band.typical[0])}-${String(band.typical[1])} (${String(band.n)} mobs in the data)`]]} />
      )}
      {canMap && (
        <Button size="small" variant="outlined" sx={{ mt: 1.5 }} onClick={() => p.links.onOpenMap?.(name)}>
          Open in Maps
        </Button>
      )}
    </>
  )
}

/** A dialog takes focus when it opens and gives it back to what had it when it closes. */
function useDialogFocus(ref: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.focus()
    return () => {
      if (before?.isConnected === true) before.focus()
    }
  }, [ref])
}

/** The panel's heading: a step's name line, an item by the words it is shown by (its real name, our
 *  record's), the guide's quest by its name, else the name. */
function panelTitle(p: QuestSidePanelProps): string {
  const { kind, name } = p.target
  if (kind === 'node') return p.nodeCtx?.graph.byKey.get(name)?.lines[1] ?? 'Step'
  if (kind === 'item') return questItemShownName(name, p.data.items[name])
  if (kind === 'guide') return p.data.byPage.get(name)?.name ?? name
  return name
}

/** Which remembered layout a target docks with: the guide's, or every other panel's. */
export const questDockKind = (kind: QuestPanelTarget['kind']): QuestDockKind => (kind === 'guide' ? 'guide' : 'detail')

export function QuestSidePanel(p: QuestSidePanelProps): JSX.Element {
  const { onClose } = p
  const paper = useRef<HTMLDivElement>(null)
  useDialogFocus(paper)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const { kind, name } = p.target
  const title = panelTitle(p)
  const dockKind = questDockKind(kind)
  const layout = useQuestViewPrefs().dock[dockKind]
  const onLayout = (next: typeof layout): void => setQuestDock(dockKind, next)
  const header = (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="caption" component="div" sx={dim}>
          {KIND_LABEL[kind]}
        </Typography>
        <Typography variant="h6" component="h3" sx={{ fontSize: 17, lineHeight: 1.3 }}>
          {title}
        </Typography>
      </Box>
      <DockModeButtons layout={layout} onLayout={onLayout} testId="quests-panel" />
      <IconButton size="small" onClick={onClose} aria-label="Close" data-testid="quests-panel-close">
        <CloseIcon fontSize="small" />
      </IconButton>
    </Box>
  )
  return (
    <DockPanel layout={layout} onLayout={onLayout} ariaLabel={title} testId="quests-panel" paperRef={paper} header={header}>
      {kind === 'guide' && <QuestViewOnWiki page={name} testId="quest-guide-view-wiki" sx={{ fontSize: 13 }} />}
      {kind === 'item' && <ItemBody name={name} p={p} />}
      {kind === 'npc' && <NpcBody name={name} p={p} />}
      {kind === 'zone' && <ZoneBody name={name} p={p} />}
      {kind === 'node' && p.nodeCtx !== undefined && <QuestNodeBody nodeKey={name} ctx={p.nodeCtx} data={p.data} links={p.links} />}
      {kind === 'guide' && <QuestWikiGuide page={name} data={p.data} links={p.links} {...(p.nodeCtx === undefined ? {} : { nodeCtx: p.nodeCtx })} />}
    </DockPanel>
  )
}
