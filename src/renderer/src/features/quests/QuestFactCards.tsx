// quests/QuestFactCards.tsx — the Factions panel (the receipt with amounts and your standing, and the
// "Needs" gates checked against it), ONE for the quest page and the Plan page (owner, 2026-12-05), and the
// quest page's Related zones / NPCs cards.
// The receipt is drawn here rather than through `factions/FactionReceipt.tsx`: that line carries
// the don't-care toggle and has no column for the player's standing.
//
// FOLDED BY DEFAULT (owner, relayed 2026-12-02: "the Factions, Related zones and NPCs panels should be
// collapsed by default; the user expands one if they want. Start here stays open"). Each is a real
// disclosure (a button with aria-expanded, opening in place), and each panel's choice holds on every
// quest page and after a restart (questViewPrefs.ts; the fold itself is QuestFoldCard.tsx). A folded header still says what matters: the
// Factions one its unmet needs (with the needs mark), else what it lowers, else its count; the other
// two their counts (the summary is the coordinator's idea, questFactionsSummary).

import { Fragment, type JSX, type ReactNode, useMemo, useState } from 'react'
import { Box, Button, Typography } from '@mui/material'
import type { QuestFactPanel } from '@shared/quests/questViewPrefs'
import { isIgnored, questUnpinnedLines } from '@shared/quests/questMarks'
import { QUEST_UNPINNED_LABEL, questGateWhere } from '@shared/quests/questPlanFold'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { useQuestStepView } from './questStepContext'
import { useDontCareFactions } from '../factions/useDontCareFactions'
import { QuestMarkIcon } from './QuestMarkIcons'
import { useQuestMarkColors } from './questMarkColors'
import { QuestFoldCard } from './QuestFoldCard'
import type { QuestEntry } from '@shared/types'
import type { QuestDetail, QuestDetailIndex } from '@shared/quests/types'
import { QUEST_RECEIPT_TOP, factionSearchName, questFactionsPanel, questMetNeedsLine, questRelatedNpcs, questRelatedZones, standingPointsFor, type QuestGateRow, type QuestReceiptRow } from '@shared/quests/questPageView'
import { QUEST_FACTION_NOTE, questGateReadingOf } from '@shared/quests/questFactionCon'
import { FactionLink } from '../../lib/factionLink'
import { FactionRepeatPointer } from '../factions/FactionRepeatPointer'
import type { HeldOf } from '../factions/factionRepeatRank'
import type { CareOf } from '@shared/factionKills'
import { questCountKey } from '@shared/quests/questEvidence'
import type { QuestTabData } from './questData'
import { zoneBandFor, type QuestLinks } from './questPlaces'
import { bandText, NameLink, ZoneNameLink } from './questUi'
import { GameCommand } from '../../lib/GameCommand'
import { Tooltip } from '../../lib/Tooltip'

const dim = { color: 'text.secondary' }

/** A fact panel that folds (QuestFoldCard): a header that says what matters while folded. */
function FoldCard({ panel, title, aside, summary, unmet = false, folded, testId, data, children }: { panel: QuestFactPanel; title: string; aside?: string; summary: string; unmet?: boolean; folded?: ReactNode; testId: string; data?: Record<string, string>; children: ReactNode }): JSX.Element {
  const m = useQuestMarkColors()
  const line = (
    <>
      {unmet && <QuestMarkIcon kind="needs" need="unmet" color={m.needs} size={13} />}
      {summary}
    </>
  )
  return (
    <QuestFoldCard panel={panel} title={title} {...(aside === undefined ? {} : { aside })} {...(summary === '' ? {} : { summary: line })} summaryColor={unmet ? m.needs : 'text.secondary'} {...(folded === undefined ? {} : { folded })} {...(data === undefined ? {} : { data })} testId={testId}>
      {children}
    </QuestFoldCard>
  )
}

function amountText(up: boolean, amount: number | undefined): string {
  if (amount === undefined) return up ? 'up' : 'down'
  return amount > 0 ? `+${String(amount)}` : String(amount)
}

/** A faction a quest names, as the app's usual link to the Factions tab (the dump's own spelling searched). */
export function QuestFactionName({ name, standings }: { name: string; standings: Readonly<Record<string, string>> }): JSX.Element {
  return <FactionLink name={name} openAs={factionSearchName(standings, name)} />
}

/** One need on its own line: the mark (✓ met by a /con or a tick, ≈ likely met by points, ✗ not met, ? unknown), the
 *  faction, the standing, the player's side as the gate reads it, and on a plan which quest and step asks it. */
function GateLine({ row, standings, where, testId = 'quests-gate' }: { row: QuestGateRow; standings: Readonly<Record<string, string>>; where?: string | undefined; testId?: string }): JSX.Element {
  // met by the export's points is likely, not confirmed: race, class, deity and illusion move the tier (2026-12-04)
  const mark = row.met === null ? '?' : row.met ? (row.sure === true ? '✓' : '≈') : '✗'
  const color = row.met === null ? 'text.secondary' : row.met ? (row.sure === true ? 'success.main' : 'info.main') : 'warning.main'
  return (
    <Typography variant="body2" data-testid={testId} data-met={row.met === null ? 'unknown' : String(row.met)} title={row.gate.text} sx={{ fontSize: 13 }}>
      <Box component="span" sx={{ color, fontWeight: 700, mr: 0.75 }}>
        {mark}
      </Box>
      {row.gate.faction === undefined ? 'Faction' : <QuestFactionName name={row.gate.faction} standings={standings} />} <b>{row.gate.standing}</b>{' '}
      <Box component="span" sx={dim}>
        ({row.you})
      </Box>
      {where !== undefined && where !== '' && (
        <Box component="span" sx={dim}>
          {' '}
          {where}
        </Box>
      )}
    </Typography>
  )
}

/** "Zimel's Blades -15 · The Torrid Corruptor -10": a plan row's own amounts, for its hover. */
function byWords(r: QuestReceiptRow, name: (page: string) => string): string | undefined {
  if (r.by === undefined) return undefined
  return r.by.map((b) => `${name(b.page)} ${b.amount === undefined ? (r.up ? 'up' : 'down') : amountText(r.up, b.amount)}`).join(' · ')
}

/** The receipt: a row per faction with its amount and the player's standing; a long list behind "Show all N". */
function ReceiptRows({ rows, standings, name, ignored }: { rows: readonly QuestReceiptRow[]; standings: Readonly<Record<string, string>>; name: (page: string) => string; ignored: (faction: string) => boolean }): JSX.Element {
  const [all, setAll] = useState(false)
  const long = rows.length > QUEST_RECEIPT_TOP
  const shown = long && !all ? rows.slice(0, QUEST_RECEIPT_TOP) : rows
  return (
    <>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: '3px 12px', fontSize: 13, alignItems: 'center' }}>
        {shown.map((r) => {
          const quiet = !r.up && ignored(r.name)
          return (
            <Box key={`${r.name}:${String(r.up)}`} sx={{ display: 'contents' }} data-testid="quests-receipt" title={byWords(r, name)}>
              <Box component="span" sx={quiet ? { opacity: 0.6 } : undefined}>
                <QuestFactionName name={r.name} standings={standings} />
                {quiet && <Box component="span" sx={dim}> (ignored)</Box>}
                {r.by !== undefined && r.by.length > 1 && <Box component="span" sx={{ ...dim, fontSize: 12 }}>{` · ${String(r.by.length)} quests`}</Box>}
              </Box>
              <Box component="span" sx={{ color: r.up ? 'success.main' : 'error.main', fontVariantNumeric: 'tabular-nums' }}>
                {amountText(r.up, r.amount)}
              </Box>
              <Box component="span" sx={{ ...dim, fontSize: 12 }}>
                {r.have ?? '-'}
              </Box>
            </Box>
          )
        })}
      </Box>
      {long && (
        <Button size="small" data-testid="quests-receipt-all" onClick={() => setAll(!all)} sx={{ minWidth: 0, py: 0, px: 0.5, mt: 0.25, fontSize: 12, textTransform: 'none' }}>
          {all ? 'Show fewer' : `Show all ${String(rows.length)}`}
        </Button>
      )}
    </>
  )
}

/** The hits a quest's page states but ties to no step, one quest per line (they are on the final step's panel too). */
function UnpinnedLines({ graph, quests, details, ignored }: { graph: QuestGraph | undefined; quests: readonly QuestEntry[]; details: QuestDetailIndex; ignored: ReadonlySet<string> }): JSX.Element | null {
  if (graph === undefined) return null
  const lines = questUnpinnedLines(graph, quests, details, ignored)
  if (lines.length === 0) return null
  return (
    <Box data-testid="quest-faction-unpinned" sx={{ mt: 1.25, fontSize: 13 }}>
      <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 600, mb: 0.25 }}>
        {QUEST_UNPINNED_LABEL}
      </Typography>
      {lines.map(({ page, name, words }) => (
        <Box key={page} data-testid="quest-unpinned" sx={dim}>
          {quests.length > 1 ? `${name}: ` : ''}
          {words}.
        </Box>
      ))}
    </Box>
  )
}

/** The needs already met, as one quiet line ("and 2 met") whose hover names each with the player's standing, so
 *  it is plain they were checked (owner, 2026-12-03: "don't show things we need that we already meet"; 2026-12-05:
 *  "lets try it your way"). */
function MetNeeds({ met, listed }: { met: readonly QuestGateRow[]; listed: number }): JSX.Element | null {
  const words = questMetNeedsLine(met.length, listed)
  if (words === '') return null
  const hover = met.map((g) => `${g.gate.faction ?? 'Faction'} ${g.gate.standing} (${g.you})`)
  return (
    <Tooltip
      title={
        <Box data-testid="quest-faction-met-list">
          {hover.map((h) => (
            <div key={h}>{h}</div>
          ))}
        </Box>
      }
    >
      <Typography variant="body2" component="div" data-testid="quest-faction-met" data-count={String(met.length)} sx={{ ...dim, fontSize: 13 }}>
        <Box component="span" sx={{ color: 'info.main', fontWeight: 700, mr: 0.75 }}>
          ≈
        </Box>
        {words}
      </Typography>
    </Tooltip>
  )
}

/** "Type /outputfile faction ..." while the app holds no standing at all. */
function NoStandingsHint({ standings, any }: { standings: Readonly<Record<string, string>>; any: boolean }): JSX.Element | null {
  if (!any || Object.keys(standings).length > 0) return null
  return (
    <Typography variant="caption" component="div" sx={{ ...dim, mt: 1 }}>
      Type <GameCommand cmd="/outputfile faction" /> in game to see your standing here.
    </Typography>
  )
}

export interface QuestFactionsCardProps {
  /** the quest (its page) or the plan's quests */
  quests: readonly QuestEntry[]
  details: QuestDetailIndex
  /** the graph on screen: which quest and step asks each need (a plan), the hits tied to no step */
  graph?: QuestGraph
  /** the Plan page: its own remembered fold (`planFactions`), each need says which quest and step asks it */
  plan?: boolean
  /** a quest page to its name (a plan's needs and rows) */
  questName?: (page: string) => string
  /** open another quest in this tab (a need's "Raise it:" quest); absent: the app's door */
  onOpenQuest?: (page: string) => void
}

/**
 * THE FACTIONS PANEL, ONE FOR BOTH PAGES (owner, 2026-12-05, comparing the quest page with the Plan: "Can we
 * somehow standardize the top section ...", then "uh i thought the quest one was better than factions myself?").
 * The quest page's panel is the base: a row per faction with its amount and the player's standing, then
 * "Needs", each on its own line with its mark (owner, 2026-12-05: "move the "Needs:" to a fresh line"), then the
 * /con note. The Plan sums its quests' receipts (each quest's amount in the row's hover) and says which quest and
 * step asks each need ("for The Torrid Corruptor (Final: Luxio Nulsis)"). A need not met stays drawn under the
 * folded header (owner, 2026-12-02: needs "VERY obvious"). The quest page's run-on line it repeated is gone.
 */
export function QuestFactionsCard({ quests, details, graph, plan = false, questName = (p) => p, onOpenQuest }: QuestFactionsCardProps): JSX.Element {
  const evidence = useQuestStepView().evidence
  const { standings, standingPoints: points, held } = evidence
  const dontCare = useDontCareFactions().keys
  const ignored = (f: string): boolean => isIgnored(dontCare, f)
  // a need not met points at its best repeatable turn-ins, counted against the tab's own held items (owner, 2026-12-05)
  const heldOf = useMemo((): HeldOf => (item) => held[questCountKey(item)] ?? 0, [held])
  const care = useMemo((): CareOf => (f) => (isIgnored(dontCare, f) ? { tone: 'mute', why: 'marked Ignore' } : { tone: 'loss', why: '' }), [dontCare])
  const skip = useMemo(() => new Set(quests.map((q) => q.page)), [quests])
  // each need reads as its gate node on the graph reads (questFactionCon.ts, one rule): met, the player's side, sure;
  // `listed` (not met, unknown) is what that rule leaves open, so the "Raise it:" pointer follows it too
  const { receipt, gates, unmet, listed, met, summary } = questFactionsPanel(quests, details, standings, { ignored, read: questGateReadingOf(evidence, graph) })
  const where = (row: QuestGateRow): string | undefined => (plan ? questGateWhere(graph, row.gate, questName) : undefined)
  const line = (g: QuestGateRow, testId?: string): JSX.Element => (
    <GateLine key={`${g.gate.faction ?? ''}|${g.gate.standing}`} row={g} standings={standings} where={where(g)} {...(testId === undefined ? {} : { testId })} />
  )
  const folded = unmet.length === 0 ? undefined : <Box sx={{ display: 'grid', gap: 0.25 }}>{unmet.map((g) => line(g, 'quest-faction-unmet'))}</Box>
  return (
    <FoldCard
      panel={plan ? 'planFactions' : 'factions'}
      title="Factions"
      aside={plan ? "from the quests' receipts" : "from the page's receipts"}
      summary={summary.text}
      unmet={summary.unmet}
      folded={folded}
      testId={plan ? 'quest-faction-fold' : 'quests-factions'}
      data={{ unmet: String(unmet.length), page: plan ? 'plan' : 'quest' }}
    >
      <Box data-testid="quest-factions-body">
        {receipt.length === 0 ? (
          <Typography variant="body2" sx={dim}>
            {plan ? 'The pages list no faction changes.' : 'The page lists no faction changes.'}
          </Typography>
        ) : (
          <ReceiptRows rows={receipt} standings={standings} name={questName} ignored={ignored} />
        )}
        {gates.length > 0 && (
          <Box data-testid="quest-faction-needs-section">
            <Typography variant="subtitle2" component="h3" data-testid="quest-faction-needs-label" sx={{ fontWeight: 600, mt: 1.5, mb: 0.5 }}>
              Needs
            </Typography>
            {listed.map((g) => (
              <Fragment key={`${g.gate.faction ?? ''}|${g.gate.standing}`}>
                {line(g)}
                {g.gate.faction !== undefined && (
                  <FactionRepeatPointer
                    faction={g.gate.faction}
                    standing={g.gate.standing}
                    points={standingPointsFor(points, g.gate.faction)}
                    held={heldOf}
                    care={care}
                    skip={skip}
                    {...(onOpenQuest === undefined ? {} : { onOpenQuest })}
                  />
                )}
              </Fragment>
            ))}
            <MetNeeds met={met} listed={listed.length} />
            <Typography variant="caption" component="div" data-testid="quests-faction-note" sx={{ ...dim, mt: 0.5 }}>
              ⓘ {QUEST_FACTION_NOTE}
            </Typography>
          </Box>
        )}
        <UnpinnedLines graph={graph} quests={quests} details={details} ignored={dontCare} />
        <NoStandingsHint standings={standings} any={receipt.length > 0 || gates.length > 0} />
      </Box>
    </FoldCard>
  )
}

export function QuestZonesCard({ quest, detail, links }: { quest: QuestEntry; detail: QuestDetail | undefined; links: QuestLinks }): JSX.Element {
  const zones = questRelatedZones(quest, detail)
  return (
    <FoldCard panel="zones" title="Related zones" summary={String(zones.length)} testId="quests-zones">
      {zones.length === 0 ? (
        <Typography variant="body2" sx={dim}>
          None listed.
        </Typography>
      ) : (
        zones.map((z) => (
          <Typography key={z} variant="body2" sx={{ fontSize: 13 }}>
            <ZoneNameLink zone={z} onOpen={() => links.onOpenZone(z)} />{' '}
            <Box component="span" sx={dim}>
              {bandText(zoneBandFor(z))}
            </Box>
          </Typography>
        ))
      )}
    </FoldCard>
  )
}

export function QuestNpcsCard({ quest, detail, data, links }: { quest: QuestEntry; detail: QuestDetail | undefined; data: QuestTabData; links: QuestLinks }): JSX.Element {
  const npcs = questRelatedNpcs(quest, detail)
  return (
    <FoldCard panel="npcs" title="NPCs" summary={String(npcs.length)} testId="quests-npcs">
      {npcs.length === 0 ? (
        <Typography variant="body2" sx={dim}>
          None listed.
        </Typography>
      ) : (
        npcs.map((n) => {
          const info = data.npcs[n]
          const where = [info?.zones?.[0], info?.level === undefined ? undefined : `L${info.level}`].filter((s) => s !== undefined).join(' · ')
          return (
            <Typography key={n} variant="body2" sx={{ fontSize: 13 }}>
              <NameLink text={n} onOpen={() => links.onOpenNpc(n)} />{' '}
              <Box component="span" sx={dim}>
                {where}
              </Box>
            </Typography>
          )
        })
      )}
    </FoldCard>
  )
}
