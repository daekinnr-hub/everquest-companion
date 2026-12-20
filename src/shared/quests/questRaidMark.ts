// shared/quests/questRaidMark.ts — A STEP WHOSE MOB NEEDS A RAID (owner Q50, 2026-12-08: "yes" to "Should a quest step
// that needs a raid (e.g. Queen Velazul Di`zok for your Warrior epic's Ancient Blade) say so on the step? (from the wiki
// only)"). Pure.
//
// The wiki's own mark only: the mob's page is in [[Category:Raid Encounters]] (scripts/sources/mobPage.ts `raidTargetOf`,
// carried to questNpcs.json as `raid`). Never a zone page's "Raid Instance" list (`MobEntry.raidZones` also holds the
// trash of a raid zone, which lives outside the instance too) and never chat. The mobs a step fights: a kill's NPC, an
// item step's stated source (`from`, not a purchase), and the droppers the step's own line names (questKillSources.ts `named`). A
// hand-in's or a talk's NPC is never a fight.

import type { QuestGraphNode } from './questGraphTypes'
import type { QuestNpcIndex } from './types'

/** The Quests tab's mark (step panel, step list). */
export const QUEST_RAID_MARK = 'Raid target: needs a raid (instance)'
/** The overlay's short inline text (no tooltips on overlays, JOS-358). */
export const QUEST_RAID_SHORT = 'Raid target'

type RaidNode = Pick<QuestGraphNode, 'kind' | 'npc' | 'from' | 'how' | 'sources'>

/** The raid targets the step fights, each once, in the step's order; empty when none is one. */
export function questRaidMobs(n: RaidNode, npcs: QuestNpcIndex): string[] {
  if (n.kind === 'hand' || n.kind === 'talk') return []
  const names = [
    ...(n.kind === 'kill' && n.npc !== undefined ? [n.npc] : []),
    // a bought item's source is its seller, never a fight ("Purchase a Multi-quested Pulsing Green Stone")
    ...(n.from === undefined || n.how === 'Buy' ? [] : [n.from]),
    ...(n.sources?.shown ?? []).filter((s) => s.named).map((s) => s.name)
  ]
  return [...new Set(names)].filter((name) => npcs[name]?.raid === true)
}

/** The panel's and the list's line: "Raid target: needs a raid (instance): Queen Velazul Di`zok"; '' when the step
 *  fights no raid target (`raid`, set by the graph from `questRaidMobs`). */
export function questRaidLine(n: Pick<QuestGraphNode, 'raid'>): string {
  return n.raid === undefined || n.raid.length === 0 ? '' : `${QUEST_RAID_MARK}: ${n.raid.join(', ')}`
}

/** The overlay's inline text: "Raid target: Queen Velazul Di`zok"; '' for none. */
export function questRaidShort(raid: readonly string[] | undefined): string {
  return raid === undefined || raid.length === 0 ? '' : `${QUEST_RAID_SHORT}: ${raid.join(', ')}`
}
