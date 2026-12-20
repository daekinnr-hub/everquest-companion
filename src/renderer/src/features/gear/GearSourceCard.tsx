// gear/GearSourceCard.tsx — WHERE TO GET IT: what the Gear table's one popper shows while the pointer is on a row's
// Source cell, in place of the compare pair (owner, 2026-12-12: the cell's hover only repeated the word "DROP", under
// two cards). `GearCompareCard.GearRowCompare` mounts it, so it is built for the one open hover and never per row.
// Every word is `shared/planner/sourceText.ts`'s; the droppers are the Mob cell's, with each mob's own zones.

import type { JSX } from 'react'
import type { GearRow } from '@shared/planner/gear'
import { SOURCE_NOT_STATED, sourceGroups } from '@shared/planner/sourceText'
import { CardSection, LABEL_STYLE, TEXT_STYLE } from '../../lib/hoverCards'
import { useItemMarks } from '../../lib/itemMarks'
import { LootedByYou, useLootedPlaces } from '../../lib/lootedByYou'
import { mergeItemSources } from '../../lib/itemSources'
import { sourcesFor } from '../planner/sourceIndex'
import { MobPlaceChips } from '../../lib/mobPlaces'

/** A step up from the compare cards' 10px: this list is the only thing on screen to read. */
const LINE_STYLE: React.CSSProperties = { ...TEXT_STYLE, fontSize: 12 }

export function GearSourceCard({ row, surface }: { row: GearRow; surface: React.CSSProperties }): JSX.Element {
  const groups = sourceGroups(row, mergeItemSources(sourcesFor(row.key), row.wikiSources), useItemMarks(row.name))
  const looted = useLootedPlaces(row.name).length > 0
  return (
    <div data-testid="gear-source-card" data-item-key={row.key} style={surface}>
      <div style={{ ...LINE_STYLE, fontWeight: 700 }}>{row.name}</div>
      {groups.length === 0 && !looted && <div style={LINE_STYLE}>{SOURCE_NOT_STATED}</div>}
      {groups.map((g) => (
        <CardSection key={g.kind} label={g.title}>
          {g.lines.map((line, i) => (
            <div key={line} style={LINE_STYLE}>
              {line}
              {g.mobs?.[i] ? <MobPlaceChips mob={g.mobs[i]} /> : null}
            </div>
          ))}
          {g.more !== undefined && <div style={LABEL_STYLE}>{g.more}</div>}
        </CardSection>
      ))}
      <LootedByYou item={row.name} fontSize={12} />
    </div>
  )
}
