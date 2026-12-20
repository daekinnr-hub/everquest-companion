// quests/QuestPlanParts.tsx — the plan page's own pieces (the mockup's `planPage`): the quest chips with
// their colour and a remove button, the four totals on one line, the "Order matters" fold, and the
// "Still to get" table (item, need, have with where the count came from, where, which quests), with one
// line under it about the inventory export (plan D25: said once, never per row). The totals line and
// the fold are the Plan page tidy (owner, relayed 2026-12-02: "there is a BARRAGE of information here,
// can we clean this up somehow?"): the Next / Then cards and the graph come up near the top.

import { questGoneMark, type QuestGoneMark } from '@shared/quests/questBrowse'
import { type JSX, useMemo } from 'react'
import { Box, IconButton, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { QUEST_SETTLED_TAG, questNeededFirst, type QuestConflict, type QuestPlanStats, type QuestStillToGetRow } from '@shared/quests/questPlan'
import type { QuestEvidence } from '@shared/quests/types'
import { questExportLine, questLootedSince } from '@shared/quests/questHeld'
import { questCountKey } from '@shared/quests/questEvidence'
import type { LootSnap, ProgressionSnap } from '@shared/types'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import { acquiredFromCrafting } from '@shared/outputs/heldExport'
import HeldExportNotice from '../../components/HeldExportNotice'
import { useModule } from '../../lib/useModule'
import { useHeldProgress } from '../posky/progressStore'
import { useCountSource } from '../posky/useCountSource'
import { questOrderFold } from '@shared/quests/questPlanFold'
import { questOptionalWords } from '@shared/quests/questOtherWays'
import type { QuestTabData } from './questData'
import { planColor, type QuestColors } from './questColors'
import { questDay, questHeldWords } from './questHeldUi'
import { QuestFoldCard } from './QuestFoldCard'
import { QuestStartOver } from './QuestStartOver'
import { QUEST_TICKS_PENDING, useQuestStepView } from './questStepContext'
import { PlanDotRow } from './QuestStepsParts'
import { NameLink, QuestItemButton } from './questUi'

const dim = { color: 'text.secondary', fontSize: 12 }

export interface QuestPlanChipsProps {
  /** every page the plan holds, known or not */
  pages: readonly string[]
  /** the pages the catalog knows, in plan order: their index is their colour */
  known: readonly string[]
  data: QuestTabData
  colors: QuestColors
  onOpen: (page: string) => void
  onRemove: (page: string) => void
  onStartOver: (page: string) => void
  /** planned quests another planned quest can do without (`QuestGraph.optionalQuests`) */
  optional?: Readonly<Record<string, { page: string; instead: string }>> | undefined
}

/** A planned quest the wiki marks for deletion keeps its place in the plan, marked. */
function PlanGoneMark({ mark }: { mark: QuestGoneMark | undefined }): JSX.Element | null {
  if (mark === undefined) return null
  return (
    <Box component="span" data-testid="quest-plan-not-in-game" title={mark.hover} sx={{ color: 'warning.main', fontSize: 11 }}>
      {mark.label}
    </Box>
  )
}

/** "optional for Monk Epic Quest": the plan shows a quicker way to what the quest gives (questOtherWays.ts); why on hover. */
function PlanOptional({ why }: { why: { page: string; instead: string } | undefined }): JSX.Element | null {
  if (why === undefined) return null
  return (
    <Box component="span" data-testid="quest-plan-optional" title={questOptionalWords(why)} sx={{ color: 'warning.main', fontSize: 11 }}>
      {`optional for ${why.page}`}
    </Box>
  )
}

export function QuestPlanChips({ pages, known, data, colors, onOpen, onRemove, onStartOver, optional }: QuestPlanChipsProps): JSX.Element {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', my: 1.25 }}>
      {pages.map((page) => {
        const i = known.indexOf(page)
        const name = data.byPage.get(page)?.name ?? page
        return (
          <Box key={page} data-testid="quest-plan-chip" data-page={page} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, border: 1, borderColor: 'divider', borderRadius: 3.5, pl: 1.25, pr: 0.5, py: '2px', fontSize: 13 }}>
            {i >= 0 && <Box component="i" aria-hidden sx={{ width: 10, height: 10, borderRadius: '50%', display: 'inline-block', bgcolor: planColor(colors, i) }} />}
            <NameLink text={name} onOpen={i >= 0 ? () => onOpen(page) : undefined} />
            {i < 0 && <Box component="span" sx={dim}>no longer in the quest data</Box>}
            <PlanGoneMark mark={questGoneMark(data.details[page])} />
            <PlanOptional why={optional?.[page]} />
            {i >= 0 && <QuestStartOver name={name} compact onConfirm={() => onStartOver(page)} />}
            <IconButton size="small" onClick={() => onRemove(page)} aria-label={`Remove ${name} from the plan`} data-testid="quest-plan-remove" sx={{ width: 22, height: 22, '&:hover': { color: 'error.main' } }}>
              <CloseIcon sx={{ fontSize: 14 }} />
            </IconButton>
          </Box>
        )
      })}
    </Stack>
  )
}

/** One total: the number in bold, its words after it (data-stat names it for tests). */
function Stat({ big, label, id }: { big: string; label: string; id: string }): JSX.Element {
  return (
    <Box component="span" data-testid="quest-plan-stat" data-stat={id} sx={{ whiteSpace: 'nowrap' }}>
      <Box component="b" sx={{ color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>{big}</Box> {label}
    </Box>
  )
}

/** The four totals as one line (they were four cards; the Plan page tidy, 2026-12-02). */
export function QuestPlanStatCards({ stats }: { stats: QuestPlanStats }): JSX.Element {
  const sep = <Box component="span" aria-hidden sx={{ mx: 0.75 }}>·</Box>
  // while the log's ticks are still coming a done count would read as final (owner, 2026-12-05)
  const pending = useQuestStepView().logPending === true
  return (
    <Box data-testid="quest-plan-stats" sx={{ ...dim, fontSize: 13, display: 'flex', flexWrap: 'wrap', rowGap: 0.25, my: 0.75 }}>
      {pending ? (
        <Stat id="steps" big={String(stats.stepsTotal)} label={`steps, ${QUEST_TICKS_PENDING}`} />
      ) : (
        <Stat id="steps" big={`${String(stats.stepsDone)}/${String(stats.stepsTotal)}`} label="steps done" />
      )}
      {sep}
      <Stat id="items" big={String(stats.itemsToGet)} label={`items still to get (${String(stats.itemKinds)} ${stats.itemKinds === 1 ? 'kind' : 'kinds'})`} />
      {sep}
      <Stat id="shared" big={String(stats.shared)} label="steps that serve 2+ quests" />
      {sep}
      <Stat id="zones" big={String(stats.zonesToVisit.length)} label="zones still to visit" />
    </Box>
  )
}

/** "Order matters", folded to one line (questOrderFold: how many notes, who goes before whom), every
 *  note on open. Kept in its warning colours while folded: it changes what the player does first. */
export function QuestPlanConflicts({ conflicts, name }: { conflicts: readonly QuestConflict[]; name: (page: string) => string }): JSX.Element | null {
  if (conflicts.length === 0) return null
  const fold = questOrderFold(conflicts, name)
  return (
    <Box sx={{ my: 0.75 }}>
      <QuestFoldCard panel="planOrder" title="Order matters" summary={fold.text} summaryColor="inherit" tone="warning" dense testId="quest-plan-order" data={{ count: String(fold.count) }}>
        <Box component="ul" data-testid="quest-plan-conflicts" sx={{ m: 0, pl: 2.25, fontSize: 13 }}>
          {conflicts.map((c) => (
            <li key={`${c.a}|${c.faction}|${c.b}`} data-testid="quest-plan-conflict">
              {c.text}
            </li>
          ))}
        </Box>
      </QuestFoldCard>
    </Box>
  )
}

export interface QuestStillToGetProps {
  rows: readonly QuestStillToGetRow[]
  /** the plan's pages (the For column); undefined on a quest page */
  plan?: readonly string[]
  data: QuestTabData
  colors: QuestColors
  onOpenItem: (name: string) => void
  /** "Still to get" on the plan, "Items needed" on a quest page */
  title?: string
  /** said when there are no rows */
  empty?: string
  testId?: string
}

const CELL = { px: 1, py: 0.5, borderBottom: 1, borderColor: 'divider', textAlign: 'left', verticalAlign: 'top' } as const

/** The Have cell: the count with the row's state tag beside it when nothing is left to do ("✓ enough" / "done" /
 *  "covered", owner 2026-12-17: the 60% dim alone left him asking "why are these items grey?"), and under it where the
 *  count came from ("export, Dec 1" / "log"), the full words on hover. */
function HaveCell({ row, ev }: { row: QuestStillToGetRow; ev: QuestEvidence }): JSX.Element {
  const w = questHeldWords(row.item, row.have, ev)
  return (
    <Box component="td" title={w.caption === '' ? undefined : w.caption} data-testid="quest-still-have">
      <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
        {row.have}
        {row.settledWhy !== undefined && (
          <Box component="span" data-testid="quest-still-settled" data-why={row.settledWhy} sx={{ color: 'success.main', fontSize: 11, fontWeight: 600, border: 1, borderColor: 'success.main', borderRadius: 1, px: 0.5, ml: 0.75, lineHeight: '15px', display: 'inline-block' }}>
            {QUEST_SETTLED_TAG[row.settledWhy]}
          </Box>
        )}
      </Box>
      {w.tag !== '' && <Box sx={{ ...dim, fontSize: 11, lineHeight: '14px', whiteSpace: 'nowrap' }}>{w.tag}</Box>}
    </Box>
  )
}

/** The item table the plan ("Still to get") and a quest page ("Items needed") share. */
export function QuestStillToGet({ rows, plan, data, colors, onOpenItem, title = 'Still to get', empty = 'Nothing left to gather: every item is held or done.', testId = 'quest-still-to-get' }: QuestStillToGetProps): JSX.Element {
  const ev = useQuestStepView().evidence
  const groups = questNeededFirst(rows)
  const cols = plan === undefined ? 4 : 5
  const row = (r: QuestStillToGetRow): JSX.Element => (
    // a settled row reads in the secondary colour, its tag beside Have says why (no fade)
    <Box component="tr" key={r.key} data-testid="quest-still-row" data-key={r.key} data-settled={r.settled ? 'true' : undefined} sx={r.settled ? { color: 'text.secondary' } : undefined}>
      <td>
        <QuestItemButton name={r.item} info={data.items[r.item]} fromThisQuest={r.fromQuest} onOpen={onOpenItem} />
      </td>
      <td>{r.need}</td>
      <HaveCell row={r} ev={ev} />
      <Box component="td" sx={{ color: 'text.secondary' }}>{r.fromQuest ? 'An earlier step gives it' : r.where}</Box>
      {plan !== undefined && (
        <td>
          <PlanDotRow qs={r.for} plan={plan} colors={colors} />
        </td>
      )}
    </Box>
  )
  return (
    <Box component="details" open data-testid={testId} sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1, my: 1.25 }}>
      <Box component="summary" sx={{ cursor: 'pointer', fontWeight: 600 }}>
        {title} ({rows.length})
      </Box>
      {rows.length === 0 ? (
        <Typography variant="body2" sx={{ ...dim, mt: 1 }}>{empty}</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Box component="table" sx={{ borderCollapse: 'collapse', width: '100%', fontSize: 13, mt: 1, '& th': { ...CELL, color: 'text.secondary', fontWeight: 500 }, '& td': CELL }}>
            <thead>
              <tr>
                <th>Item</th>
                <th>Need</th>
                <th>Have</th>
                <th>Where</th>
                {plan !== undefined && <th>For</th>}
              </tr>
            </thead>
            <tbody>
              {groups.needed.map(row)}
              {groups.settled.length > 0 && (
                <tr data-testid="quest-still-settled-line">
                  <Box component="td" colSpan={cols} sx={{ ...dim, fontSize: 11, fontWeight: 600, pt: 1.25 }}>
                    Nothing left to get ({groups.settled.length})
                  </Box>
                </tr>
              )}
              {groups.settled.map(row)}
            </tbody>
          </Box>
          <Typography variant="caption" component="div" data-testid="quest-export-line" sx={{ ...dim, mt: 0.75 }}>
            {questExportLine(ev.inventory, questDay)}
          </Typography>
        </Box>
      )}
    </Box>
  )
}

const NO_LOOT: LootSnap = []

/**
 * The inventory export's note under a quest's item list (components/HeldExportNotice.tsx). Under the export-only
 * count source, and only where the quest needs items: a short box when no export is loaded; one muted line for
 * items it needs that the log shows arriving after the export (counted until the next export); else the quiet
 * line with the export's age. Nothing at all once the page has nothing left to do (owner, 2026-12-06: "maybe we
 * don't be so annoying about this message?").
 */
export function QuestHeldExportNotice({ rows, nothingLeft = false }: { rows: readonly QuestStillToGetRow[]; nothingLeft?: boolean }): JSX.Element | null {
  const ev = useQuestStepView().evidence
  const countSource = useCountSource()
  const loot = useModule<LootSnap>('loot') ?? NO_LOOT
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  const progression = useModule<ProgressionSnap>('progression')
  const [progress] = useHeldProgress()
  const at = ev.inventory?.at
  const acquired = useMemo(() => acquiredFromCrafting(crafting, progression), [crafting, progression])
  const lootedSince = useMemo(() => questLootedSince(rows, { loot, at, acquired }, questCountKey), [rows, loot, at, acquired])
  if (countSource !== 'inventory' || rows.length === 0) return null
  const loadedAt = ev.inventory === undefined ? null : (progress?.inventorySource?.readAt ?? ev.inventory.at ?? null)
  return <HeldExportNotice loadedAt={loadedAt} lootedSince={lootedSince} nothingLeft={nothingLeft} testId="quest-held-export" />
}

/** "Also mentioned": items the page names but no step asks for. */
export function QuestAlsoMentioned({ names, data, onOpenItem }: { names: readonly string[]; data: QuestTabData; onOpenItem: (name: string) => void }): JSX.Element | null {
  if (names.length === 0) return null
  return (
    <Box data-testid="quest-also-mentioned" sx={{ my: 1, fontSize: 13 }}>
      <Box component="span" sx={dim}>Also mentioned on the page: </Box>
      {names.map((n) => (
        <QuestItemButton key={n} name={n} info={data.items[n]} onOpen={onOpenItem} />
      ))}
    </Box>
  )
}
