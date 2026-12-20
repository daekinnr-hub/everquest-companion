// leveling/guide/GuideHiddenLine.tsx — NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15; AGENTS.md "UI
// conventions"): how many zones each of the guide's rules keeps off the heatmap, one "N hidden: <reason> · Show" per
// rule through the shared line, Show switching that rule off or putting its minimum to "any"; the Era menu's unticked
// releases' Show ticks every release (review 2026-12-16). The counting is shared/levelingGuideHidden.ts's.

import { memo, useMemo, type JSX } from 'react'
import { Stack } from '@mui/material'
import type { GuideData, GuideOptions, GuidePrefs, GuideTable } from '@shared/levelingGuide'
import { guideHidden, type GuideHidden } from '@shared/levelingGuideHidden'
import type { GuideZoneFilter } from '@shared/levelingGuideZones'
import { HiddenByFiltersNote } from '../../../components/HiddenByFiltersNote'

interface Props {
  source: GuideData
  data: GuideData
  filter: GuideZoneFilter
  options: GuideOptions
  /** the heatmap's table, and a run's time by zone: the zones on screen */
  table: GuideTable
  runHours: ReadonlyMap<string, unknown> | undefined
  /** the settings the tables show, for the reasons' values */
  prefs: GuidePrefs
  set: (patch: Partial<GuidePrefs>) => void
  /** ticks every release on the tab's Era menu (useEraShowAll('leveling')) */
  onShowEra: () => void
}

interface Note {
  key: keyof GuideHidden
  /** `guide-<id>-hidden`, the Show link `-show` */
  id: string
  reason: string
  patch?: Partial<GuidePrefs>
  /** a Show that is not a prefs patch (the Era menu's) */
  show?: 'era'
  title?: string
}

/** Each rule's words and the patch that switches it off, in the order the controls sit. */
function notes(p: GuidePrefs): Note[] {
  return [
    { key: 'bestOnly', id: 'best-only', reason: p.alternates ? "zones not in any range's top 3" : 'zones not the fastest in any range', patch: { bestOnly: false } },
    { key: 'minutes', id: 'min-minutes', reason: `zones under ${String(p.minMinutes)} min in zone`, patch: { minMinutes: 0 } },
    { key: 'levels', id: 'min-levels', reason: `zones under ${String(p.minLevels)} levels gained`, patch: { minLevels: 0 } },
    { key: 'drops', id: 'min-drops', reason: `zones under ${String(p.minDrops)} Potential looted`, patch: { minDrops: 0 } },
    { key: 'era', id: 'era', reason: 'zones of releases unticked in Era', show: 'era', title: 'Show ticks every release in the Era menu' },
    { key: 'wish', id: 'wish', reason: 'zones without wishlist drops', patch: { wishOnly: false } },
    { key: 'raid', id: 'raid', reason: 'raid instances', patch: { excludeRaid: false } }
  ]
}

function GuideHiddenLine({ source, data, filter, options, table, runHours, prefs, set, onShowEra }: Props): JSX.Element | null {
  const hidden = useMemo(() => {
    const listed = new Set([...table.zones, ...(runHours?.keys() ?? [])])
    return guideHidden({ source, data, filter, options, listed })
  }, [source, data, filter, options, table, runHours])
  const shown = notes(prefs).filter((n) => hidden[n.key] > 0)
  if (shown.length === 0) return null
  return (
    <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }} data-testid="guide-hidden-notes">
      {shown.map((n, i) => {
        const { patch } = n
        return (
          <HiddenByFiltersNote
            key={n.key}
            count={hidden[n.key]}
            reason={n.reason}
            title={n.title}
            onShow={
              n.show === 'era'
                ? onShowEra
                : patch === undefined
                  ? undefined
                  : () => {
                      set(patch)
                    }
            }
            testId={`guide-${n.id}-hidden`}
            dot={i > 0}
          />
        )
      })}
    </Stack>
  )
}

export default memo(GuideHiddenLine)
