// quests/questColors.ts — the graph's colours, from the app theme. Violet and teal have no theme
// slot; they match the tags questUi.tsx already draws. SVG and the bubble layers need plain hex,
// so the mixes are computed here (mixHex) rather than with alpha.

import { useMemo } from 'react'
import { useTheme } from '@mui/material/styles'
import { mixHex } from '@shared/quests/questGraphView'

export const QUEST_VIOLET = '#b39ddb'
export const QUEST_TEAL = '#5fc4b8'
/** A hovered box's own lines (QuestGraphHover.tsx): brighter than any mark a box wears, and never by colour alone. */
export const QUEST_LINK_IN = '#ffc61a'
export const QUEST_LINK_OUT = '#2fe37c'
const SLATE = '#96aac8'
const RED = '#e07a6a'
/** The plan and zone palettes' green and amber: the standard tokens' hues, fixed, because those are
 *  names for a quest or a zone, not good or bad, and Colorblind-friendly colours (which swaps the
 *  tokens) would otherwise turn the green into a second blue beside `blue`. */
const TINT_GREEN = '#5fbf72'
const TINT_AMBER = '#e0a94a'

export interface QuestColors {
  gold: string
  blue: string
  green: string
  amber: string
  red: string
  violet: string
  teal: string
  /** the graph pane's ground, between the page and the cards */
  ground: string
  paper: string
  /** a plain node's border */
  line: string
  edge: string
  edgeDone: string
  edgeUsed: string
  /** node fills */
  rootFill: string
  doneFill: string
  doneText: string
  /** one per plan quest, in plan order (wraps) */
  plan: string[]
  /** zone tints for bubbles and travel-plan headers */
  zone: string[]
  /** "No fixed zone" */
  noZone: string
}

export function useQuestColors(): QuestColors {
  const t = useTheme()
  return useMemo(() => {
    const p = t.palette
    const gold = p.primary.main
    const blue = p.secondary.main
    const green = p.success.main
    const amber = p.warning.main
    const paper = p.background.paper
    const ground = mixHex(p.background.default, paper, 0.4)
    return {
      gold,
      blue,
      green,
      amber,
      red: RED,
      violet: QUEST_VIOLET,
      teal: QUEST_TEAL,
      ground,
      paper,
      line: mixHex(paper, p.common.white, 0.18),
      edge: mixHex(ground, p.common.white, 0.2),
      edgeDone: mixHex(ground, green, 0.5),
      edgeUsed: mixHex(ground, gold, 0.4),
      rootFill: mixHex(paper, gold, 0.1),
      doneFill: mixHex(paper, green, 0.1),
      doneText: mixHex(p.common.white, green, 0.4),
      plan: [gold, blue, RED, QUEST_VIOLET, QUEST_TEAL, TINT_AMBER],
      zone: [blue, TINT_GREEN, TINT_AMBER, QUEST_VIOLET, QUEST_TEAL, RED, gold, SLATE],
      noZone: mixHex(ground, p.common.white, 0.35)
    }
  }, [t])
}

/** A plan quest's colour by its plan index. */
export const planColor = (c: QuestColors, i: number): string => c.plan[i % c.plan.length]
