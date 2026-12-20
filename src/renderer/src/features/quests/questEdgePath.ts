// quests/questEdgePath.ts - one graph line as an SVG path: a step's curve, or the flatter one to a "Next" box. The plain
// lines (QuestGraphChart.tsx) and the lit ones over them (QuestGraphHover.tsx) are the same curve. A line that skips
// columns runs level through each, between its boxes, and curves only in the gaps between columns.

import type { QuestLayoutEdge } from '@shared/quests/questLayout'

const at = (x: number, y: number): string => `${String(x)} ${String(y)}`

export function questEdgePath(e: QuestLayoutEdge): string {
  let [x, y] = [e.x1, e.y1]
  let d = `M${at(x, y)}`
  const curve = (x2: number, y2: number, bend: number): void => {
    d += ` C${at(x + bend, y)} ${at(x2 - bend, y2)} ${at(x2, y2)}`
  }
  for (const v of e.via ?? []) {
    curve(v.x1, v.y, (v.x1 - x) / 2)
    d += ` L${at(v.x2, v.y)}`
    ;[x, y] = [v.x2, v.y]
  }
  curve(e.x2, e.y2, e.kind === 'usedBy' ? 14 : (e.x2 - x) / 2)
  return d
}
