// npcPickLists — the lists the Gaps Edit form offers for an NPC's hand-stated fields (owner, 2026-12-06: "let me add
// things like class and race etc that we can't get from con/tag/loc/kill"). Races are the wiki's own `|race` spellings
// (mobRaces.json, the scrape's), most-used first; classes and specials are shared/gapEdits.ts's lists. Typing a value
// that is in no list still works: the wiki has 317 race spellings and grows.

import racesJson from '../../data/eqlegends/mobRaces.json'
import { NPC_CLASSES, NPC_SPECIALS, type EditField } from '@shared/gapEdits'

const races = (racesJson as { races: Record<string, readonly string[]> }).races

/** The wiki's race spellings by how many mob pages carry each; the unknown marks (`?`, `???`) left out. */
const RACES: readonly string[] = Object.entries(races)
  .filter(([race]) => !/^\?+$/.test(race))
  .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  .map(([race]) => race)

/** The options for a field's list, or none for a free-text field. */
export function pickOptions(pick: EditField['pick']): readonly string[] {
  if (pick === 'race') return RACES
  if (pick === 'class') return NPC_CLASSES
  if (pick === 'special') return NPC_SPECIALS
  return []
}
