// leveling/levelingSection.ts — which section the Leveling tab opens on: the one picked last this session (the view
// unmounts on every tab switch), or the one a link asked for. Apart from LevelingTabs so a link elsewhere (Maps >
// Where to level's guide button) does not load the Leveling tab to set it.

export type LevelingSection = 'stats' | 'guide'

let last: LevelingSection = 'stats'

export const lastLevelingSection = (): LevelingSection => last

/** Remember a section: a click on it, or a link about to open the tab there. */
export function setLevelingSection(s: LevelingSection): void {
  last = s
}
