// quests/QuestNodePanel.tsx — the side panel on one graph step (the mockup's node card). FIRST the focus
// block (QuestFocusBlock.tsx, owner 2026-12-03: "TURN IN and REWARD. so much here it's hard to focus on
// what i need to do"): what the step takes and gives, where, one status line, its danger, and the Done
// switch at its top right (a tick by hand; switching off a mark the log made takes it back). Then the
// details, calmer: the quests it serves in a plan, its zone, a faction gate with your standing, faction
// and danger, the NPC, the item (a crafted one with "Open in Tradeskills", QuestRecipeDoor.tsx), the
// sub-quest or recipe expand, what to say, "Before that" and "The page says" (folds, one remembered choice
// each, questViewPrefs.ts), and "From your log" with its source (a hand-in also says the faction lines its
// trade printed, questLogHits.ts). The quests served, the NPC and each item
// carry a quiet ↗ to their wiki page (`QuestWikiLink`); an item with no source data has its chip as
// that link instead.

import { type JSX, type ReactNode } from 'react'
import { Box, Button, FormControlLabel, Switch, Typography } from '@mui/material'
import type { QuestGraph, QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questGetSources } from '@shared/quests/questKillSources'
import { nodeMoreText, planDots, questGateNameWords, questNodeYields, questYieldHave } from '@shared/quests/questGraphView'
import { questBeforeStepWords, questFocusBefore } from '@shared/quests/questFocus'
import { questLeadLoc } from '@shared/quests/questSayChain'
import { questNodeHave } from '@shared/quests/questHeld'
import { questDoneSwitch, questNodeLog } from '@shared/quests/questNodeLog'
import { logFactionLine, logFactionWords } from '@shared/quests/questLogHits'
import { nodeTickKeys, nodeTickOf, ticksFull } from '@shared/quests/questProgressStore'
import { formatQuestLoc, questLocNumbers, standingFor } from '@shared/quests/questPageView'
import { questConWord, questGateSure, questGateYou, questPointsWords } from '@shared/quests/questFactionCon'
import type { QuestEvidence, QuestLoc, QuestLogFaction, QuestProgressState } from '@shared/quests/types'
import { questNodeWay } from '@shared/quests/questWay'
import { questZoneList } from '@shared/quests/questZoneWords'
import { questNpcPage } from '@shared/quests/questWikiPage'
import { CopyLoc } from '../../components/CopyLoc'
import type { QuestTabData } from './questData'
import { planColor, useQuestColors } from './questColors'
import { questHeldWords } from './questHeldUi'
import type { QuestLinks } from './questPlaces'
import { SayChip } from './QuestStartCard'
import { questNodeSays } from '@shared/quests/questSay'
import { QUEST_AFTER_GIVE_TITLE } from '@shared/quests/questOverlayView'
import { QuestPanelMarks } from './QuestPanelMarks'
import { QuestFactionName } from './QuestFactCards'
import { QuestDropSources } from './QuestDropSources'
import { QuestEverAcquired } from './QuestEverAcquired'
import { QuestFocusBlock } from './QuestFocusBlock'
import { QuestFoldCard } from './QuestFoldCard'
import { QuestMarkIcon } from './QuestMarkIcons'
import { QuestPlanToggle } from './QuestPlanButton'
import { QuestRecipeDoor } from './QuestRecipeDoor'
import { useQuestMarkColors } from './questMarkColors'
import { NameLink, QuestItemButton, QuestWikiLink, ZoneNameLink, ZoneNameLinks } from './questUi'
import { QuestSpawnLine } from './QuestSpawnLine'
import { QuestStepFlags } from './QuestEraMark'
import { QuestWayPanel } from './QuestWayLines'
import { questStepGoneWords, questStepOrWay } from '@shared/quests/questOtherWays'
import { GameCommand } from '../../lib/GameCommand'

export interface QuestNodePanelCtx {
  graph: QuestGraph
  /** the plan's pages on the plan page */
  plan?: readonly string[]
  progress: QuestProgressState
  evidence: QuestEvidence
  setTick: (keys: readonly string[], value: boolean | null) => void
  /** true until main answers: the Done switch waits */
  loading?: boolean
  onToggleOpen: (key: string) => void
}

interface BodyProps {
  n: QuestGraphNode
  ctx: QuestNodePanelCtx
  data: QuestTabData
  links: QuestLinks
}

const dim = { color: 'text.secondary' }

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

function Serves({ n, ctx, data, links }: BodyProps): JSX.Element | null {
  const c = useQuestColors()
  const dots = planDots(n.qs, ctx.plan)
  if (ctx.plan === undefined || dots.length === 0) return null
  const head = `Serves ${String(dots.length)} ${dots.length === 1 ? 'quest' : 'quests'}${n.need > 1 ? ` · needed ×${String(n.need)}` : ''}`
  return (
    <Section title={head}>
      {dots.map((i) => {
        const page = ctx.plan?.[i] ?? ''
        return (
          <Box key={page}>
            <Box component="i" sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', mr: 0.75, bgcolor: planColor(c, i) }} />
            <NameLink text={data.byPage.get(page)?.name ?? page} onOpen={() => links.onOpenQuest(page)} />
            <QuestWikiLink page={page} what={data.byPage.get(page)?.name ?? page} />
          </Box>
        )
      })}
    </Section>
  )
}

function Gate({ n, ctx }: BodyProps): JSX.Element | null {
  if (n.kind !== 'gate') return null
  const mine = standingFor(ctx.evidence.standings, n.faction)
  const from = questGateNameWords(n)
  return (
    <Section title="Faction gate">
      Needs <b>{n.standing}</b> with {n.faction === undefined ? 'this faction' : <QuestFactionName name={n.faction} standings={ctx.evidence.standings} />}.{' '}
      {n.faction === undefined ? (
        <Box component="span" sx={dim}>The page names no faction: tick it when you have the standing.</Box>
      ) : n.evidence?.con !== undefined ? (
        // the /con read the gate (questFactionCon.ts): its word, as the node's line says it
        <>
          Your /con: <b>{questConWord(n.evidence.con)}</b>
          {questGateSure(n) === 'confirmed' && <Box component="span" sx={{ color: 'success.main', ml: 0.5 }}>✓</Box>}
        </>
      ) : mine === undefined ? (
        <Box component="span" sx={dim}>Load a faction dump to see your standing: type <GameCommand cmd="/outputfile faction" /> in game.</Box>
      ) : (
        <>
          You: <b>{questPointsWords(n.evidence?.points, mine)}</b>
        </>
      )}
      {from !== undefined && (
        <Box data-testid="quest-gate-from" sx={{ ...dim, mt: 0.5 }}>
          {from}.
        </Box>
      )}
    </Section>
  )
}

/** A kill yielding one item: the mobs that drop it, the page's own first, capped (questKillSources.ts); else the NPC.
 *  A get step: who sells or drops its item, from the page's own source or else the item's data (questGetSources). */
function NpcOrSources(b: BodyProps): JSX.Element | null {
  const { n, data, links } = b
  const get = n.sources === undefined ? questGetSources(n, data.items) : undefined
  if (get !== undefined) {
    return (
      <Section title={get.title}>
        <QuestDropSources n={n} sources={get.sources} data={data} links={links} />
      </Section>
    )
  }
  if (n.sources === undefined) return <Npc {...b} />
  return (
    <Section title={n.kind === 'quest' ? 'Or loot it from' : 'Kill'}>
      <QuestDropSources n={n} sources={n.sources} data={data} links={links} />
    </Section>
  )
}

/** The NPC record's spot, unless the step states its own (two NPCs of one name, Monk Epic's Kaiaren: questNpcQualifier.ts). */
const npcRecordLoc = (n: QuestGraphNode, data: QuestTabData): QuestLoc | undefined => (n.npc === undefined || questNodeWay(n, data)?.from === 'step' ? undefined : data.npcs[n.npc]?.loc)

function Npc({ n, data, links }: BodyProps): JSX.Element | null {
  if (n.npc === undefined) return null
  const npc = n.npc
  const info = data.npcs[npc]
  const zone = info?.zones?.[0]
  const at = npcRecordLoc(n, data)
  return (
    <Section title={n.kind === 'kill' ? 'Kill' : 'NPC'}>
      <NameLink text={npc} onOpen={() => links.onOpenNpc(npc)} />
      <QuestWikiLink page={questNpcPage(npc, info)} what={npc} />
      {zone !== undefined && (
        <>
          {' · '}
          <ZoneNameLink zone={zone} onOpen={() => links.onOpenZone(zone)} />
        </>
      )}
      {info?.level !== undefined && <Box component="span" sx={dim}>{` · L${info.level}`}</Box>}
      {at !== undefined && (
        <Box component="span" sx={dim}>
          {' · loc '}
          <CopyLoc loc={questLocNumbers(at)} mob={npc} {...(zone === undefined ? {} : { zone })} testId="quest-node-npc-loc">
            {formatQuestLoc(at)}
          </CopyLoc>
        </Box>
      )}
      <QuestSpawnLine name={npc} data={data} links={links} />
    </Section>
  )
}

/**
 * The step's spot, where it is not the NPC line's own loc (that one is a click on the NPC line): a page's
 * position for the step, the giver's stated one, the NPC a step says spawns the mob, an item's mob or
 * vendor or stated source (questWay.ts). A click copies its /waypoint (components/CopyLoc.tsx).
 */
function StepSpot({ n, data }: { n: QuestGraphNode; data: QuestTabData }): JSX.Element | null {
  const way = questNodeWay(n, data)
  if (way === undefined || (way.from === 'npc' && way.who === n.npc)) return null
  const whose = way.via === undefined ? way.who : `${way.who}: where ${way.via} stands, which spawns it`
  return (
    <Box component="span" sx={dim}>
      {' · loc '}
      <CopyLoc loc={{ ns: way.y, ew: way.x, ...(way.z === undefined ? {} : { z: way.z }) }} mob={way.who} {...(n.zone === undefined ? {} : { zone: n.zone })} what={whose} testId="quest-node-way">
        {formatQuestLoc(way)}
      </CopyLoc>
      {way.who === n.npc ? '' : ` (${whose})`}
    </Box>
  )
}

/** The lead-in's location as the app's loc copy (`location -1600, +4200`), when it gives one. */
function AfterLoc({ n }: { n: QuestGraphNode }): JSX.Element | null {
  const loc = questLeadLoc(n.afterLead)
  if (loc === undefined) return null
  return (
    <Box sx={{ mt: 0.25 }}>
      {'loc '}
      <CopyLoc loc={questLocNumbers(loc)} {...(n.zone === undefined ? {} : { zone: n.zone })} what="the spot" testId="quest-node-after-loc">
        {formatQuestLoc(loc)}
      </CopyLoc>
    </Box>
  )
}

/** A "Before that" gate: the faction, the standing, the player's side. The export's points are an estimate before
 *  race, class, deity and illusion; a /con is the game's word (2026-12-04). */
function GateKid({ k, standings }: { k: QuestGraphNode; standings: Readonly<Record<string, string>> }): JSX.Element {
  const sure = questGateSure(k)
  return (
    <Box data-testid="quest-before-gate" data-sure={sure ?? ''}>
      {k.faction === undefined ? 'Faction' : <QuestFactionName name={k.faction} standings={standings} />}
      {`: ${k.standing ?? ''}`}
      {k.faction !== undefined && <Box component="span" sx={{ color: sure === 'confirmed' ? 'success.main' : 'text.secondary' }}>{` · ${questGateYou(k.evidence, standingFor(standings, k.faction))}`}</Box>}
    </Box>
  )
}

function Kid({ k, count, data, links, standings }: { k: QuestGraphNode; count: number; data: QuestTabData; links: QuestLinks; standings: Readonly<Record<string, string>> }): JSX.Element {
  if (k.kind === 'gate') return <GateKid k={k} standings={standings} />
  if (k.kind === 'coin') return <Box>{k.coin}</Box>
  if (k.kind === 'quest') {
    const page = k.quest ?? ''
    return (
      <Box>
        Quest: <NameLink text={data.byPage.get(page)?.name ?? page} onOpen={data.byPage.has(page) ? () => links.onOpenQuest(page) : undefined} />
      </Box>
    )
  }
  if (k.item === undefined) return <Box data-testid="quest-before-step">{questBeforeStepWords(k)}</Box>
  return (
    <Box>
      <QuestItemButton name={k.item} count={count} info={data.items[k.item]} onOpen={links.onOpenItem} wiki />
    </Box>
  )
}

/** What comes first (the step's other kids; its inputs are the focus block's): a fold, folded by default. */
function Before({ n, ctx, data, links }: BodyProps): JSX.Element | null {
  const first = questFocusBefore(n, ctx.graph.byKey)
  if (first.length === 0) return null
  return (
    <Box sx={{ mt: 1.5 }}>
      <QuestFoldCard panel="stepBefore" title="Before that" summary={String(first.length)} dense testId="quest-node-before">
        <Box sx={{ fontSize: 13 }}>
          {first.map(([k, count]) => (
            <Kid key={k.key} k={k} count={count} data={data} links={links} standings={ctx.evidence.standings} />
          ))}
        </Box>
      </QuestFoldCard>
    </Box>
  )
}

/** The page's own words for the step and the lines folded into it: a fold, folded by default. */
/** The step's say lines in order, each a chip that copies `/say <the words>` (its own words, else the page's say lines to
 *  its NPC: questNodeSays). Several are numbered, since the NPC wants them one after another. */
function SaySection({ n }: { n: QuestGraphNode }): JSX.Element | null {
  const says = questNodeSays(n)
  if (says.length === 0) return null
  return (
    <Section title={says.length > 1 ? 'Say, in this order' : 'Say'}>
      {says.map((say, i) => (
        <Box key={`${String(i)}:${say}`} component="span" data-testid="quest-node-say" sx={{ display: 'inline-flex', alignItems: 'baseline' }}>
          {says.length > 1 && <Box component="span" sx={{ ...dim, fontSize: 12, mr: 0.25 }}>{`${String(i + 1)}.`}</Box>}
          <SayChip line={{ say, ...(n.npc === undefined ? {} : { npc: n.npc }) }} />
        </Box>
      ))}
    </Section>
  )
}

function PageSays({ n }: { n: QuestGraphNode }): JSX.Element | null {
  const notes = n.notes ?? []
  const text = n.step !== undefined ? n.text : undefined
  if (notes.length === 0 && text === undefined) return null
  return (
    <Box sx={{ mt: 1 }}>
      <QuestFoldCard panel="stepPage" title="The page says" dense testId="quest-node-page">
        <Box sx={{ fontSize: 13 }}>
          {notes.length > 0 && (
            <Box sx={{ mb: text === undefined ? 0 : 0.75 }}>
              <Box component="span" sx={{ ...dim, fontSize: 12 }}>Before this:</Box>
              {notes.map((t, i) => (
                <Box key={`${String(i)}:${t}`} data-testid="quest-node-note">{t}</Box>
              ))}
            </Box>
          )}
          {text !== undefined && <Box data-testid="quest-node-text">{text}</Box>}
        </Box>
      </QuestFoldCard>
    </Box>
  )
}

/** The quests this step and the steps under it are the whole of (`folds`): the page writes them out, so they have no box on
 *  the graph; their own page and the plan button are here. */
function Folds({ n, data, links }: BodyProps): JSX.Element | null {
  if (n.folds === undefined) return null
  return (
    <Section title="Same as this quest">
      {n.folds.map((page) => (
        <Box key={page} data-testid="quest-node-folds" data-page={page} sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <NameLink text={data.byPage.get(page)?.name ?? page} onOpen={() => links.onOpenQuest(page)} />
          <QuestPlanToggle page={page} name={data.byPage.get(page)?.name ?? page} testId="quest-node-folds-plan" />
        </Box>
      ))}
    </Section>
  )
}

function Expand({ n, ctx, data, links }: BodyProps): JSX.Element | null {
  if (n.kind === 'quest' && n.quest !== undefined) {
    const page = n.quest
    const known = data.byPage.has(page)
    return (
      <Section title="Sub-quest">
        {known ? <NameLink text={`Open ${data.byPage.get(page)?.name ?? page}`} onOpen={() => links.onOpenQuest(page)} /> : <Box component="span" sx={dim}>{page} is not in the quest data.</Box>}
        <Box sx={{ mt: 0.75, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          {known && <QuestPlanToggle page={page} name={data.byPage.get(page)?.name ?? page} testId="quest-node-panel-plan" />}
          <Button size="small" variant="outlined" onClick={() => ctx.onToggleOpen(n.key)} data-testid="quest-node-expand">
            {n.open ? 'Collapse' : 'Expand in graph'}
          </Button>
        </Box>
      </Section>
    )
  }
  if (!n.expandable) return null
  return (
    <Box sx={{ mt: 1 }}>
      <Button size="small" variant="outlined" onClick={() => ctx.onToggleOpen(n.key)} data-testid="quest-node-expand">
        {n.open ? 'Hide recipe' : 'Show recipe in graph'}
      </Button>
    </Box>
  )
}

/** "Have 2 of 4 · inventory export, Dec 1" (plan D25), where a count is needed or some is held; `item` is one
 *  of several a step yields (each with its own count). */
function HaveLine({ n, ctx, item = n.item }: BodyProps & { item?: string }): JSX.Element | null {
  const have = questYieldHave(n, item)
  if (item === undefined || questNodeHave({ ...n, have, yields: undefined }) === '') return null
  const w = questHeldWords(item, have, ctx.evidence)
  return (
    <Box data-testid="quest-node-have-line" sx={{ mt: 0.25 }}>
      Have <b>{have}</b> of {n.need}
      {w.caption !== '' && <Box component="span" sx={dim}>{` · ${w.caption}`}</Box>}
    </Box>
  )
}

/** The step's item, with "Open in Tradeskills" for a combine or a crafted item the Tradeskills tab makes. */
function ItemSection(b: BodyProps): JSX.Element | null {
  const { n, data, links } = b
  if (n.item === undefined || n.kind === 'quest') return null
  const info = data.items[n.item]
  // a step yielding several items (Kill Miragul: Robe and Head) names each, with its own count and card
  const more = questNodeYields(n).slice(1)
  return (
    <Section title={more.length > 0 ? 'Items' : 'Item'}>
      <QuestItemButton name={n.item} info={info} onOpen={links.onOpenItem} wiki />
      <HaveLine {...b} />
      {more.map((y) => (
        <Box key={y} sx={{ mt: 0.75 }}>
          <QuestItemButton name={y} info={data.items[y]} onOpen={links.onOpenItem} wiki />
          <HaveLine {...b} item={y} />
        </Box>
      ))}
      {(n.kind === 'combine' || info?.recipe !== undefined) && (
        <Box sx={{ mt: 0.75 }}>
          <QuestRecipeDoor item={n.item} skill={info?.recipe?.tradeskill} links={links} />
        </Box>
      )}
    </Section>
  )
}

/** "Faction: ▲ Oracle of K`Arnon +10, ▼ Oracle of Marud -10": what a logged hand-in's trade moved,
 *  with the raises / lowers icons the marks wear. */
function LogFactions({ fs }: { fs: readonly QuestLogFaction[] | undefined }): JSX.Element | null {
  const m = useQuestMarkColors()
  if (fs === undefined || fs.length === 0) return null
  return (
    <Box data-testid="quest-node-log-factions" aria-label={logFactionLine(fs)} sx={{ color: 'text.primary' }}>
      {'Faction: '}
      {fs.map((f, i) => (
        <Box component="span" key={f.faction} sx={{ whiteSpace: 'nowrap' }}>
          {i > 0 && ', '}
          <QuestMarkIcon kind={f.up ? 'helps' : 'hurts'} color={f.up ? m.helps : m.hurts} size={11} />
          {' ' + logFactionWords(f)}
        </Box>
      ))}
    </Box>
  )
}

function FromLog({ n, ctx }: BodyProps): JSX.Element {
  const line = questNodeLog(n, nodeTickOf(n, ctx.progress.ticks))
  // "Looted 3 times · last ...": every way the log shows the step's items arriving, all time (owner 2026-12-06)
  const items = n.item === undefined || n.kind === 'quest' || n.kind === 'coin' || n.kind === 'gate' ? [] : questNodeYields(n)
  const when = line.ts === undefined ? '' : ` on ${new Date(line.ts).toLocaleString()}`
  return (
    <Section title="From your log">
      {line.tone === 'ok' ? (
        <Box data-testid="quest-node-log" sx={{ font: '12px/1.5 Consolas, "Cascadia Mono", monospace', bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 1.5, px: 1, py: 0.75, color: 'success.light', overflowWrap: 'anywhere' }}>
          {line.text + when}
          <LogFactions fs={line.factions} />
        </Box>
      ) : (
        <Box data-testid="quest-node-log" sx={dim}>{line.text}</Box>
      )}
      <QuestEverAcquired items={items} evidence={ctx.evidence} />
    </Section>
  )
}

/** The Done switch, at the focus block's top right. */
function Done({ n, ctx }: BodyProps): JSX.Element {
  const sw = questDoneSwitch(n, nodeTickOf(n, ctx.progress.ticks))
  const full = sw.next === true && ticksFull(ctx.progress)
  return (
    <FormControlLabel
      control={<Switch size="small" checked={sw.checked} disabled={full || ctx.loading === true} onChange={() => ctx.setTick(nodeTickKeys(n), sw.next)} slotProps={{ input: { 'data-testid': 'quest-node-done' } as object }} />}
      label="Done"
      labelPlacement="start"
      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontWeight: 600, fontSize: 13 } }}
    />
  )
}

/** "Too many ticks are stored": under the focus block, only when a tick could not be stored. */
function TicksFull({ n, ctx }: BodyProps): JSX.Element | null {
  const sw = questDoneSwitch(n, nodeTickOf(n, ctx.progress.ticks))
  if (!(sw.next === true && ticksFull(ctx.progress))) return null
  return <Box sx={{ ...dim, fontSize: 12, mt: 0.5 }} data-testid="quest-ticks-full">Too many ticks are stored. Clear some old steps to tick more.</Box>
}

/** The details under the focus block: everything else about the step, smaller and calmer. */
function Details(b: BodyProps): JSX.Element {
  const { n, data, links } = b
  const more = nodeMoreText(n.more)
  return (
    <Box data-testid="quest-node-details" sx={{ mt: 1.75, pt: 0.25, borderTop: 1, borderColor: 'divider' }}>
      {more !== '' && <Typography variant="body2" sx={{ ...dim, fontSize: 12, mt: 1 }}>{more}</Typography>}
      <Serves {...b} />
      {questZoneList(n).length > 0 && (
        <Section title={n.zones === undefined ? 'Zone' : 'Zones'}>
          <ZoneNameLinks at={n} onOpen={links.onOpenZone} />
          {n.how !== undefined && ` · ${n.how}${n.from === undefined ? '' : ` from ${n.from}`}`}
          <StepSpot n={n} data={data} />
        </Section>
      )}
      <Gate {...b} />
      <QuestPanelMarks n={n} graph={b.ctx.graph} evidence={b.ctx.evidence} data={data} />
      <NpcOrSources {...b} />
      <ItemSection {...b} />
      <Folds {...b} />
      <Expand {...b} />
      {n.afterLead !== undefined && (
        <Section title={QUEST_AFTER_GIVE_TITLE}>
          <Box component="span" data-testid="quest-node-after">
            {n.afterLead}
          </Box>
          <AfterLoc n={n} />
        </Section>
      )}
      <SaySection n={n} />
      <Before {...b} />
      <PageSays n={n} />
      <FromLog {...b} />
    </Box>
  )
}

export function QuestNodeBody({ nodeKey, ctx, data, links }: { nodeKey: string; ctx: QuestNodePanelCtx; data: QuestTabData; links: QuestLinks }): JSX.Element {
  const n = questStepOrWay(ctx.graph, nodeKey)
  if (n === undefined) return <Typography variant="body2" sx={dim}>{questStepGoneWords(ctx.graph, nodeKey)}</Typography>
  const b: BodyProps = { n, ctx, data, links }
  return (
    <Box data-testid="quest-node-panel" data-key={n.key} data-state={n.state}>
      <QuestFocusBlock n={n} graph={ctx.graph} standings={ctx.evidence.standings} data={data} links={links} done={<Done {...b} />} />
      <QuestStepFlags n={n} />
      <TicksFull {...b} />
      <QuestWayPanel n={n} />
      <Details {...b} />
    </Box>
  )
}
