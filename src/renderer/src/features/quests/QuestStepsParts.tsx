// quests/QuestStepsParts.tsx — the small pieces around the step graph: the Next / Then tiles, the
// [Graph | List | Tree] and [Group by zone | This zone] pairs, the Hide complete / One step per source chips, and the "Old steps" fold (the legend is QuestGraphLegend.tsx) (ticks a page edit left
// behind: plan F3.1, never silently dropped).

import { type JSX, memo, type ReactNode } from 'react'
import { Box, Button, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import type { QuestNextTile } from '@shared/quests/questNext'
import { oldStepLabel, planDots, type QuestViewMode } from '@shared/quests/questGraphView'
import type { QuestDetailIndex } from '@shared/quests/types'
import type { QuestZoneChoice } from '@shared/quests/questViewPrefs'
import { questLocNumbers } from '@shared/quests/questPageView'
import { CopyLoc } from '../../components/CopyLoc'
import { planColor, type QuestColors } from './questColors'
import { QuestItemText } from './QuestItemText'
import { QuestSayCommands } from './QuestSayCommands'
import { QuestSpawnWords } from './QuestSpawnLine'
import { FilterChip } from '../../components/FilterChip'

const dim = { color: 'text.secondary', fontSize: 12 }

export function PlanDotRow({ qs, plan, colors }: { qs: readonly string[]; plan: readonly string[] | undefined; colors: QuestColors }): JSX.Element | null {
  const dots = planDots(qs, plan)
  if (dots.length === 0) return null
  return (
    <Box component="span" sx={{ ml: 0.5 }}>
      {dots.map((i) => (
        <Box component="i" key={i} title={plan?.[i]} sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', ml: '3px', bgcolor: planColor(colors, i) }} />
      ))}
    </Box>
  )
}

export const QuestNextTiles = memo(function QuestNextTiles({ tiles, plan, colors: c, onNode }: { tiles: readonly QuestNextTile[]; plan: readonly string[] | undefined; colors: QuestColors; onNode: (key: string) => void }): JSX.Element {
  const tile = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderLeft: `3px solid ${c.gold}`, borderRadius: 2, px: 1.5, py: 1, textAlign: 'left', color: 'text.primary', font: 'inherit' } as const
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 1, mb: 1.25 }}>
      {tiles.length === 0 && (
        <Box sx={tile} data-testid="quest-next-done">
          <Box sx={{ fontWeight: 600 }}>All done</Box>
        </Box>
      )}
      {tiles.map((t, i) => (
        <Box
          key={t.key}
          component="button"
          type="button"
          onClick={() => onNode(t.key)}
          data-testid="quest-next"
          data-key={t.key}
          sx={{ ...tile, cursor: 'pointer', '&:hover': { borderColor: 'text.secondary', borderLeftColor: c.gold }, '&:focus-visible': { outline: `2px solid ${c.gold}` } }}
        >
          <Box sx={{ fontSize: 12, color: c.gold, fontWeight: 600 }}>
            {i === 0 ? 'Next' : 'Then'} · {t.label}
            <PlanDotRow qs={t.qs} plan={plan} colors={c} />
          </Box>
          <Box sx={{ fontWeight: 600 }}>
            <QuestItemText text={t.text} items={t.items} />
            {t.say !== undefined && <QuestSayCommands lines={t.say.lines} npc={t.say.npc} />}
          </Box>
          {t.way !== undefined && (
            <Box data-testid="quest-next-way" sx={{ color: 'text.primary', fontSize: 12 }}>
              {t.way}
            </Box>
          )}
          {t.whom !== undefined && <Box sx={dim}><QuestSpawnWords names={t.whom} /></Box>}
          {t.fetch !== undefined && (
            <Box data-testid="quest-next-fetch" sx={{ color: 'warning.main', fontSize: 12, fontWeight: 600 }}>
              {`▲ ${t.fetch}`}
            </Box>
          )}
          <Box sx={dim}>
            {t.at === undefined ? (
              t.where
            ) : (
              <>
                {`${t.at.zone} (`}
                <CopyLoc loc={questLocNumbers(t.at.loc)} mob={t.at.who} zone={t.at.zone} testId="quest-next-loc">
                  {`${String(t.at.loc.y)}, ${String(t.at.loc.x)}`}
                </CopyLoc>
                )
              </>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  )
})

function Toggle({ label, on, onClick, title, testId }: { label: string; on: boolean; onClick: () => void; title?: string; testId: string }): JSX.Element {
  return <FilterChip label={label} on={on} onChange={onClick} title={title} testId={testId} />
}

/** On: the items one kill or NPC gives share one step. Off (the default): each item is its own step, with its own count. */
function CombineToggle({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }): JSX.Element {
  const title = on ? 'The items one kill or NPC gives share one step. Click to show each item as its own step' : 'Each item a kill or NPC gives is its own step. Click to show them as one step per source'
  return <Toggle label="One step per source" on={on} onClick={() => onToggle(!on)} title={title} testId="quest-combine-yields" />
}

/** The optional steps: those the wiki page calls optional (questOptionalSteps.ts) and every other way to an item
 *  (questOtherWays.ts); off, they are not drawn and not counted. One word for both to the player (owner 2026-12-18: "to me
 *  both are 'optional' you're splitting hairs about what optional means"). */
function OptionalToggle({ on, count, onToggle }: { on: boolean; count: number; onToggle: (on: boolean) => void }): JSX.Element {
  const title = on ? 'The optional steps are shown and counted. Click to leave them out' : 'Some steps are optional. Click to show them'
  return <Toggle label={`Optional steps (${String(count)})`} on={on} onClick={() => onToggle(!on)} title={title} testId="quest-optional-steps" />
}

/** [Graph | List | Tree]: one choice, joined like the app's other two-way switches (MUI's exclusive group; the
 *  pressed one stays pressed). The List reads in doing order, first step at the top; the Tree is the indented tree
 *  from the reward down (issue #40, 2026-12-17). No Graph where the width cannot draw it (a phone). */
function ModePair({ mode, onMode, graphAllowed }: { mode: QuestViewMode; onMode: (m: QuestViewMode) => void; graphAllowed: boolean }): JSX.Element {
  return (
    <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_e, v: QuestViewMode | null) => v !== null && onMode(v)} aria-label="View" data-testid="quest-mode">
      {graphAllowed && <ToggleButton value="graph" title="Show the steps as a chart, first steps on the left" data-testid="quest-mode-graph" sx={PAIR_SX}>Graph</ToggleButton>}
      <ToggleButton value="list" title="Show the steps in the order you do them, first step at the top, each with its Done box" data-testid="quest-mode-list" sx={PAIR_SX}>List</ToggleButton>
      <ToggleButton value="tree" title="Show the steps as an indented tree from the reward down: each step under the step it is for" data-testid="quest-mode-tree" sx={PAIR_SX}>Tree</ToggleButton>
    </ToggleButtonGroup>
  )
}

/** [Group by zone | This zone] on the plan page and every quest page (owner 2026-12-08): one choice; clicking the pressed one turns it off. */
function ZonePair({ value, onChange }: { value: QuestZoneChoice; onChange: (c: QuestZoneChoice) => void }): JSX.Element {
  const hereTitle = value === 'here' ? 'Showing only the steps in the zone you are in. Click to show every zone' : 'Show only the steps in the zone you are in (read from your log)'
  return (
    <ToggleButtonGroup exclusive size="small" value={value === 'none' ? null : value} onChange={(_e, v: QuestZoneChoice | null) => onChange(v ?? 'none')} aria-label="Zones" data-testid="quest-zone-choice">
      <ToggleButton value="group" title="Draw a bubble around steps in the same zone" data-testid="quest-zones" sx={PAIR_SX}>Group by zone</ToggleButton>
      <ToggleButton value="here" title={hereTitle} data-testid="quest-this-zone" sx={PAIR_SX}>This zone</ToggleButton>
    </ToggleButtonGroup>
  )
}

/** The pairs sit in the chip row: chip height, no capitals. */
const PAIR_SX = { py: 0.25, px: 1.25, fontSize: 13, textTransform: 'none', lineHeight: 1.5 } as const

/** The unfinished quests before this one (questEarlier.ts): how many are still shut, and the press. */
export interface QuestEarlierControl {
  shut: number
  onPress: () => void
}

/** An action whose words say what a press does (AGENTS.md, WHICH CONTROL: an outlined button). */
function EarlierButton({ shut, onPress }: QuestEarlierControl): JSX.Element {
  const title = shut > 0 ? 'Open every unfinished quest needed before this one' : 'Close every unfinished quest needed before this one'
  return (
    <Button size="small" variant="outlined" color="inherit" onClick={onPress} title={title} data-testid="quest-earlier" data-shut={shut} sx={{ ...PAIR_SX, borderColor: 'divider' }}>
      {shut > 0 ? `Expand earlier quests (${String(shut)})` : 'Fold earlier quests'}
    </Button>
  )
}

export interface QuestModeTogglesProps {
  mode: QuestViewMode
  graphAllowed: boolean
  hideDone: boolean
  onMode: (m: QuestViewMode) => void
  onHideDone: (on: boolean) => void
  /** "One step per source" (owner 2026-12-06), only where a step yields several items (`QuestGraph.combinable`) */
  combine?: { on: boolean; onToggle: (on: boolean) => void }
  /** [Group by zone | This zone] (owner 2026-12-08), on the plan page and every quest page */
  zoneChoice: { value: QuestZoneChoice; onChange: (c: QuestZoneChoice) => void }
  /** "Expand earlier quests" (owner 2026-12-16), only on a quest with unfinished ones before it */
  earlier?: QuestEarlierControl
  /** "Optional steps (N)" (owner 2026-12-16), only on a quest with optional steps or another way to an item (2026-12-18) */
  optional?: { on: boolean; count: number; onToggle: (on: boolean) => void }
  /** "Grab from bank" (QuestGrabButton.tsx, owner 2026-12-16), only where there is something to fetch */
  grab?: ReactNode
}

export function QuestModeToggles(p: QuestModeTogglesProps): JSX.Element {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      <ModePair mode={p.mode} onMode={p.onMode} graphAllowed={p.graphAllowed} />
      <ZonePair {...p.zoneChoice} />
      <Toggle label="Hide complete" on={p.hideDone} onClick={() => p.onHideDone(!p.hideDone)} title="Finished steps leave the graph and the list, a few seconds after you finish them" testId="quest-hide-done" />
      {p.combine !== undefined && <CombineToggle {...p.combine} />}
      {p.optional !== undefined && <OptionalToggle {...p.optional} />}
      {p.earlier !== undefined && <EarlierButton {...p.earlier} />}
      {p.grab}
    </Stack>
  )
}

/** Ticks on steps the wiki page no longer lists, each with a clear button. */
export function QuestOldSteps({ keys, details, onClear }: { keys: readonly string[]; details: QuestDetailIndex; onClear: (key: string) => void }): JSX.Element | null {
  if (keys.length === 0) return null
  return (
    <Box component="details" data-testid="quest-old-steps" sx={{ mt: 1, fontSize: 13, '& summary': { cursor: 'pointer', ...dim } }}>
      <summary>Old steps ({keys.length}): ticks on steps the wiki page no longer lists</summary>
      {keys.map((k) => (
        <Stack key={k} direction="row" spacing={1} sx={{ alignItems: 'center', mt: 0.5 }}>
          <Typography variant="body2" sx={{ fontSize: 13 }}>{oldStepLabel(k, details)}</Typography>
          <Button size="small" onClick={() => onClear(k)} data-testid="quest-old-step-clear">
            Clear
          </Button>
        </Stack>
      ))}
    </Box>
  )
}
