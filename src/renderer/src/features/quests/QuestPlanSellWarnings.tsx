// QuestPlanSellWarnings.tsx - the Plan page's box for items the plan still needs that the saved
// /advl filters set to Sell (PR #21), and, apart, the epic keep list's items set to Sell (owner,
// 2026-12-04: "any epic"; shared/quests/questEpicKeep.ts), each with a link to its epic's quest page.
// Shown ONLY when there is one (owner, 2026-12-04: "Don't show if nothing to warn"): no box, no
// "all clear" line, no "checking" line, no box for a missing or unreadable file (main logs those).
// Drawn on an empty plan too, for the epic list.

import { Fragment, type JSX, useMemo } from 'react'
import { Box, Button, Link, Stack, Typography } from '@mui/material'
import { questFilterWarnings, questNeedKeys, type QuestFilterWarning } from '../../../../shared/quests/questFilterWarnings'
import { epicFilterWarnings, type EpicFilterWarning } from '../../../../shared/quests/questEpicKeep'
import { questItemAliases, questPlanSellNeeds, type QuestItemNeed } from '../../../../shared/quests/questLootWarn'
import { questCountKey } from '../../../../shared/quests/questEvidence'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { ItemIcon, ITEM_ICON_DENSE_PX } from '../../lib/ItemIcon'
import type { QuestTabData } from './questData'
import { epicIndexOf } from './questEpicKeepData'
import { useLootFilters } from './useLootFilters'
import { useQuestViewPrefs } from './questViewPrefs'

const NO_EPIC: readonly EpicFilterWarning[] = []
const NO_NEEDS: ReadonlyMap<string, QuestItemNeed> = new Map()

/** What only a way not shown takes is warned about once some is held (shared/quests/questLootWarn.ts). */
const heldOrNeeded = (needs: ReadonlyMap<string, QuestItemNeed>): ReadonlyMap<string, QuestItemNeed> => new Map([...needs].filter(([, n]) => n.from !== 'otherWay' || n.have > 0))

function ItemLink({ item, onOpenItem }: { item: string; onOpenItem: (name: string) => void }): JSX.Element {
  return (
    <>
      <ItemIcon name={item} size={ITEM_ICON_DENSE_PX} inline sx={{ mr: 0.5 }} />
      <Link component="button" variant="body2" onClick={() => onOpenItem(item)}>
        {item}
      </Link>
    </>
  )
}

/** The epic list's half: each item, then its epics as links to their quest pages. */
function EpicSellList({ warnings, onOpenItem, onOpenQuest, questName }: {
  warnings: readonly EpicFilterWarning[]
  onOpenItem: (name: string) => void
  onOpenQuest?: (page: string) => void
  questName: (page: string) => string
}): JSX.Element {
  return (
    <Box data-testid="quest-plan-sell-epics">
      <Typography variant="body2">On your epic keep list, but your saved loot filters sell them:</Typography>
      <Box component="ul" sx={{ my: 0.5, pl: 2.5 }}>
        {warnings.map((w) => (
          <Typography component="li" variant="body2" key={w.item}>
            <ItemLink item={w.item} onOpenItem={onOpenItem} />
            {' · '}
            {w.pages.map((page, i) => (
              <Fragment key={page}>
                {i > 0 && ', '}
                {onOpenQuest === undefined ? (
                  questName(page)
                ) : (
                  <Link component="button" variant="body2" onClick={() => onOpenQuest(page)}>
                    {questName(page)}
                  </Link>
                )}
              </Fragment>
            ))}
          </Typography>
        ))}
      </Box>
    </Box>
  )
}

export function QuestSellWarningsPanel({ skippedRows, warnings, epicWarnings = NO_EPIC, refresh, onOpenItem, onOpenQuest, questName }: {
  skippedRows: number
  warnings: readonly QuestFilterWarning[]
  /** the epic keep list's items set to Sell (none of them the plan's) */
  epicWarnings?: readonly EpicFilterWarning[]
  refresh: () => void
  onOpenItem: (name: string) => void
  onOpenQuest?: (page: string) => void
  questName: (page: string) => string
}): JSX.Element | null {
  if (warnings.length === 0 && epicWarnings.length === 0) return null
  return (
    <Box data-testid="quest-plan-sell-warnings" sx={{ my: 1.25, p: 1.5, border: 1, borderColor: 'warning.main', borderRadius: 2 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="subtitle2" color="warning.main">Set to Sell in /advl</Typography>
        <Button size="small" color="inherit" onClick={refresh}>Check again</Button>
      </Stack>
      {warnings.length > 0 && (
        <>
          <Typography variant="body2">These items are needed by unfinished Plan steps, but your saved loot filters sell them:</Typography>
          <Box component="ul" sx={{ my: 0.5, pl: 2.5 }}>
            {warnings.map((warning) => (
              <Typography component="li" variant="body2" key={warning.item}>
                <ItemLink item={warning.item} onOpenItem={onOpenItem} />
                {' · '}{warning.quests.map(questName).join(', ')}
              </Typography>
            ))}
          </Box>
        </>
      )}
      {epicWarnings.length > 0 && <EpicSellList warnings={epicWarnings} onOpenItem={onOpenItem} questName={questName} {...(onOpenQuest === undefined ? {} : { onOpenQuest })} />}
      {skippedRows > 0 && (
        <Typography variant="caption" color="text.secondary">{skippedRows} rows of the file could not be read; more may be set to Sell.</Typography>
      )}
    </Box>
  )
}

export function QuestPlanSellWarnings({ graph, plan, data, onOpenItem, onOpenQuest }: {
  /** the plan's merged graph; null on an empty plan (the epic list still reads) */
  graph: QuestGraph | null
  plan: readonly string[]
  data: QuestTabData
  onOpenItem: (name: string) => void
  onOpenQuest?: (page: string) => void
}): JSX.Element | null {
  const { result, refresh } = useLootFilters()
  const epicKeep = useQuestViewPrefs().epicKeep
  const sell = result?.status === 'ready' ? result.sell : null
  // The plan's needs and the epic list are walked only when the file sets something to Sell.
  const found = useMemo(() => {
    if (sell === null || sell.length === 0) return { plan: [], epic: NO_EPIC }
    const needs = graph === null ? NO_NEEDS : heldOrNeeded(questPlanSellNeeds(graph, plan, data.items, questCountKey))
    const aliases = questItemAliases(data.items, questCountKey)
    return { plan: questFilterWarnings(needs, sell, aliases), epic: epicFilterWarnings(epicIndexOf(data, epicKeep, plan), sell, questNeedKeys(needs)) }
  }, [graph, plan, data, sell, epicKeep])
  if (result?.status !== 'ready') return null
  return (
    <QuestSellWarningsPanel
      skippedRows={result.skippedRows}
      warnings={found.plan}
      epicWarnings={found.epic}
      refresh={refresh}
      onOpenItem={onOpenItem}
      {...(onOpenQuest === undefined ? {} : { onOpenQuest })}
      questName={(page) => data.byPage.get(page)?.name ?? page}
    />
  )
}
