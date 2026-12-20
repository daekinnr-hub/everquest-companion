// quests/QuestWikiGuide.tsx — the "Wiki guide" of a quest page (owner, 2026-12-05: "please add in a button
// or tab or section a user can see the wiki guide"): the page's own text from the committed cache, under
// the credit the wiki's licence asks for (Malkil: "as long as it's attributed").
//
// SECONDARY, IN THE SIDE PANEL (owner, the same day: "Guide needs to be optional they can read, I like my
// graph and tree list and map options ... just not the primary thing"): the quiet "Wiki guide" link beside
// "Wiki page ↗" opens it in the tab's own side panel (QuestSidePanel.tsx, kind `guide`), so the graph or
// the list stays on screen beside it; Graph / List stay the only views. Its open state is page state
// (useQuestPanel.ts `useQuestSidePanel`), so Back / Forward bring it back with its page.
//
// FORMATTED IN THE APP'S OWN STYLE (owner, 2026-12-07: "it's just a wall of text, steps aren't checked off
// and greyed out when they are done, links are not obvious, it's all just white text"): the page's hints
// (shared/wikiText/wikiTextHints.ts) drawn by lib/WikiTextView.tsx: NPC speech as quote cards, game messages,
// faction lines as chips with the player's own standing (questFactionYours.ts, the Factions tab's live rows),
// locs as the app's /waypoint copy (CopyLoc), warnings in the warning tone; the sections fold, the Checklist
// open. Wiki links the app knows are its own links in the link colour (questGuideLinks.ts: a quest opens its
// page here, an item shows its card, an NPC or mob opens the Mobs tab, a zone the Maps tab, all with Back);
// the rest are wiki names. Checklist lines tied to the quest's own steps show their done state
// (questGuideChecklist.ts) and a click shows the step in the graph or the list (questGuideFocus.ts).
//
// EVERY CHECKLIST LIKE THE MAGICIAN EPIC'S (owner, 2026-12-08: "the mage epic did a great job ... the other ones
// like monk sucks, conform to the formats of the mage one"): a checklist written as bold group bullets is read
// as group headings over its steps (questGuideBlocks, shared/wikiText/wikiTextGroups.ts), a section named
// "Short Walkthrough/Checklist" or "High-level Checklist" is the checklist too, and every step is a row with a
// ring, a faint one where the app has no step of its own to tie it to.
//
// Built from the shared pieces any tab can use: lib/WikiCredit.tsx and lib/WikiTextView.tsx
// over shared/wikiText/. This file adds only the Quests tab's own links, chips and checks.

import { type JSX, type ReactNode, useCallback, useEffect, useMemo } from 'react'
import { Box, Typography } from '@mui/material'
import type { WikiBlock, WikiFaction, WikiItem, WikiRun } from '@shared/wikiText/wikiTextTypes'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { wikiTextCredit } from '@shared/wikiText/wikiTextCredit'
import { QUEST_GUIDE_CHANGED, questGuideBlocks } from '@shared/quests/questGuide'
import { keyLookup, questGuideLink, type QuestGuideLookups } from '@shared/quests/questGuideLinks'
import { questFactionYours, questYoursRowFor } from '@shared/quests/questFactionYours'
import { checklistSections, questGuideCheckRows, questGuideChecklist, questGuideTieDone } from '@shared/quests/questGuideChecklist'
import { CopyLoc } from '../../components/CopyLoc'
import { formatAge } from '../../lib/formatDate'
import { WikiCredit } from '../../lib/WikiCredit'
import { type WikiItemMark, WikiTextView } from '../../lib/WikiTextView'
import { useFactionData, type FactionsData } from '../factions/useFactionRows'
import { dropMobTarget } from '../gear/dropLinks'
import type { QuestTabData } from './questData'
import { useQuestGuide } from './questGuideData'
import { QUEST_ITEM_NAME_SX, QuestItemCard } from './QuestItemText'
import { QuestFactionName } from './QuestFactCards'
import type { QuestNodePanelCtx } from './QuestNodePanel'
import { clearQuestGuideSteps, showQuestGuideSteps } from './questGuideFocus'
import { zoneShortFor, type QuestLinks } from './questPlaces'
import { NameLink, QuestWikiLink } from './questUi'

export interface QuestWikiGuideProps {
  /** the quest's wiki page title */
  page: string
  data: QuestTabData
  links: QuestLinks
  /** the quest's graph on screen (its steps' done state, the standings), when it is built */
  nodeCtx?: QuestNodePanelCtx
}

/** The app's lookups for the guide's links: the catalog, the quest items, the quest NPCs and the mob pages, the zones. */
function useGuideLookups(data: QuestTabData, links: QuestLinks): QuestGuideLookups {
  return useMemo(() => {
    const npcs = keyLookup(Object.keys(data.npcs))
    return {
      quest: keyLookup(data.byPage.keys()),
      item: keyLookup(Object.keys(data.items)),
      npc: links.onOpenMob === undefined ? () => undefined : (name: string) => npcs(name) ?? dropMobTarget(name, name).entry?.name,
      zone: links.onOpenMap === undefined ? () => undefined : (name: string) => (zoneShortFor(name) === null ? undefined : name)
    }
  }, [data, links.onOpenMob, links.onOpenMap])
}

/** A wiki link as the Quests tab's own link where it has one, else undefined (the view leaves a wiki name). */
function useGuideLinks(data: QuestTabData, links: QuestLinks, self: string): (run: WikiRun) => ReactNode {
  const look = useGuideLookups(data, links)
  return useCallback(
    (run: WikiRun) => {
      const hit = questGuideLink(run.page ?? '', run.s, look, self)
      if (hit === undefined) return undefined
      if (hit.kind === 'quest') return <NameLink text={run.s} onOpen={() => links.onOpenQuest(hit.name)} />
      if (hit.kind === 'npc') return <NameLink text={run.s} onOpen={() => links.onOpenMob?.(hit.name)} />
      if (hit.kind === 'zone') return <NameLink text={run.s} onOpen={() => links.onOpenMap?.(hit.name)} />
      return (
        <QuestItemCard item={hit.name} info={data.items[hit.name]}>
          <Box component="span" data-testid="quest-guide-item" sx={QUEST_ITEM_NAME_SX}>
            {run.s}
          </Box>
        </QuestItemCard>
      )
    },
    [data, links, look, self]
  )
}

/** A loc as the app's /waypoint copy, in the zone its line names (else the quest's start zone), of the NPC
 *  linked right before it. */
function useGuideLocs(startZone: string | undefined): (run: WikiRun) => ReactNode {
  return useCallback(
    (run: WikiRun) => {
      if (run.loc === undefined) return undefined
      const zone = run.around?.find((p) => zoneShortFor(p) !== null) ?? startZone
      return (
        <CopyLoc loc={run.loc} {...(run.near === undefined ? {} : { mob: run.near })} {...(zone === undefined ? {} : { zone })} testId="quest-guide-loc">
          {run.s}
        </CopyLoc>
      )
    },
    [startZone]
  )
}

const YOURS_TONE = { good: 'success.main', bad: 'error.main', warn: 'warning.main', plain: 'text.secondary' } as const

/** A faction chip's name (the Factions tab link) and the player's own standing after it. */
function useGuideFactions(factions: FactionsData, standings: Readonly<Record<string, string>>): (row: WikiFaction) => { name: ReactNode; aside: ReactNode } {
  return useCallback(
    (row: WikiFaction) => {
      const yours = questFactionYours({
        faction: row.faction,
        up: row.up,
        row: questYoursRowFor(factions.rows, row.faction),
        hasExport: factions.rows !== null,
        ...(factions.exportAt === null ? {} : { exportAt: factions.exportAt }),
        age: (ts) => formatAge(ts, Date.now(), 'long')
      })
      return {
        name: <QuestFactionName name={row.faction} standings={standings} />,
        aside: (
          <Box component="span" title={yours.title} data-testid="quest-guide-yours" data-tone={yours.tone} sx={{ color: YOURS_TONE[yours.tone], fontSize: 11.5, cursor: 'help', whiteSpace: 'nowrap' }}>
            {yours.text}
          </Box>
        )
      }
    },
    [factions, standings]
  )
}

/** The step lines of a tie, for the check's hover: "Kill Lord Grimrot", "Get Dark Reaver and ...". */
function tieWords(keys: readonly string[], graph: QuestGraph): string {
  return keys.map((k) => graph.byKey.get(k)?.lines[1] ?? k).join(' and ')
}

/** The Checklist's lines tied to the quest's own steps: a check, greyed when the step is done, a click rings it
 *  in the graph or the list beside the guide (questGuideChecklist.ts, questGuideFocus.ts). */
function useGuideChecks(blocks: readonly WikiBlock[], shown: QuestGraph | undefined): ((it: WikiItem) => WikiItemMark | undefined) | undefined {
  // the page's lines are every way and every optional step, drawn or not
  const graph = shown?.full ?? shown
  const ties = useMemo(() => (graph === undefined ? undefined : questGuideChecklist(blocks, graph.nodes)), [blocks, graph])
  const rows = useMemo(() => questGuideCheckRows(blocks), [blocks])
  // the ring lives while the guide does
  useEffect(() => clearQuestGuideSteps, [])
  return useMemo(() => {
    if (rows.size === 0) return undefined
    return (it: WikiItem) => {
      const tie = ties?.get(it)
      // every step of the checklist is a row with a ring, as the Magician epic's (owner 2026-12-08); one
      // the app cannot tie to a step of its own stays a faint ring it never ticks
      if (tie === undefined || graph === undefined) return rows.has(it) ? UNTIED_MARK : undefined
      const done = questGuideTieDone(tie, graph.byKey)
      const steps = tieWords(tie.keys, graph)
      return {
        done,
        title: shown?.byKey.has(tie.keys[0]) === true ? `${done ? 'Done' : 'Still to do'} in your steps: ${steps}. Click to show it in the graph or the list.` : `Not in your steps now: ${steps}. It is on another way to its item, or the page calls it optional.`,
        onClick: () => showQuestGuideSteps(tie.keys)
      }
    }
  }, [rows, ties, graph, shown])
}

const UNTIED_MARK: WikiItemMark = { done: false, faint: true, title: 'The app has no step of yours to match this line to, so it cannot tick it off.' }

function Quiet({ children, testId }: { children: ReactNode; testId: string }): JSX.Element {
  return (
    <Typography variant="body2" data-testid={testId} sx={{ color: 'text.secondary' }}>
      {children}
    </Typography>
  )
}

const NO_STANDINGS: Readonly<Record<string, string>> = {}

/** The panel's body: the credit line first, always, then the text (or why there is none). */
export function QuestWikiGuide({ page, data, links, nodeCtx }: QuestWikiGuideProps): JSX.Element {
  const guide = useQuestGuide(page)
  const text = guide.page?.text
  const blocks = useMemo(() => (text === undefined ? [] : questGuideBlocks(text)), [text])
  const credit = useMemo(() => wikiTextCredit(page, guide.page?.rev, QUEST_GUIDE_CHANGED), [page, guide.page?.rev])
  const renderLink = useGuideLinks(data, links, page)
  const renderLoc = useGuideLocs(data.byPage.get(page)?.startZone)
  const renderFaction = useGuideFactions(useFactionData(), nodeCtx?.evidence.standings ?? NO_STANDINGS)
  const checklists = useMemo(() => checklistSections(blocks), [blocks])
  // Reward and Checklist start open; the walkthrough too when the page has no checklist (it is then the guide)
  const fold = useCallback((title: string) => /^reward/i.test(title) || checklists.has(title) || checklists.size === 0, [checklists])
  const itemMark = useGuideChecks(blocks, nodeCtx?.graph)
  return (
    <Box data-testid="quest-wiki-guide" sx={{ mt: 0.5 }}>
      {guide.loading ? (
        <Quiet testId="quest-wiki-guide-loading">Loading the wiki guide…</Quiet>
      ) : guide.error !== undefined ? (
        <Quiet testId="quest-wiki-guide-error">{guide.error}</Quiet>
      ) : blocks.length === 0 ? (
        <Quiet testId="quest-wiki-guide-none">
          The app keeps no text for this quest&apos;s wiki page. Open it on the wiki
          <QuestWikiLink page={page} />
        </Quiet>
      ) : (
        <>
          <Box sx={{ mb: 1.25, pb: 1, borderBottom: 1, borderColor: 'divider' }}>
            <WikiCredit credit={credit} testId="quest-wiki-credit" />
          </Box>
          <WikiTextView blocks={blocks} renderLink={renderLink} renderLoc={renderLoc} renderFaction={renderFaction} {...(itemMark === undefined ? {} : { itemMark })} fold={fold} testId="quest-wiki-text" />
        </>
      )}
    </Box>
  )
}
