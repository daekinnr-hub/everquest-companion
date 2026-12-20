// KnowledgeBadge — the LORE / quest / tradeskill chips on a loot row, read off the row's MARKS
// (`lib/itemMarks.ts`: one batched call per paint for every mounted row), not off a full
// knowledge record: until 2026-10-10 the chips rode the notable-pickups probe, which looks up
// only the 40 most recent pickups one at a time, so most rows never had one (owner report).
//
// A row with a Plane of Sky chip hides the quest chip (the PoSky chip says it). An item whose
// only use is as a TRADESKILL component (Gnome Meat → Gnome Kabobs) gets a `tradeskill` chip
// instead of `quest`, so the two kinds of "it is for something" stay apart. That chip is a link
// into the Tradeskills section where the app published the door (lib/tradeskillLink): the first
// tradeskill the item's recipes name, on the recipe that makes or first uses the item.
//
// An item an epic takes gets an EPIC chip naming the epic ("Magician Epic", "+1" when more take it;
// the hover lists each with its count), and that chip stands in for `quest` (owner, 2026-12-09: see at
// a glance which pickups are part of an epic, and which). It reads the whole epic list, not the keep
// choice (shared/quests/questEpicKeep.ts epicOwnersIndex), and shows before the marks have loaded.
//
// An item of a LATER expansion than classic gets an outlined era chip ("Kunark"; shared/itemEra.ts,
// owner 2026-12-09: tell the Kunark items from the classic ones). Classic and unknown items show none.

import type { JSX } from 'react'
import { Chip } from '@mui/material'
import type { ItemMarks } from '@shared/itemKnowledge'
import { epicOwnersOf, type EpicOwner } from '../../../../shared/quests/questEpicKeep'
import type { Tradeskill } from '@shared/tradeskills'
import { useItemMarks } from '../../lib/itemMarks'
import { TagChip } from '../../lib/TagChip'
import { useTradeskillLink } from '../../lib/tradeskillLink'
import { useEpicOwners } from '../quests/questEpicKeepData'
import { laterEraOf } from '../../../../shared/itemEra'
import { ERA_LABEL, type Era } from '../../../../shared/planner/era'

interface BadgeFlags {
  showQuest: boolean
  showTradeskill: boolean
}

function badgeFlags(m: ItemMarks, isPosky: boolean, isEpic: boolean): BadgeFlags {
  const hasQuests = m.questUses > 0
  const tradeskillOnly = m.recipes > 0 && !hasQuests && !isEpic
  return {
    showQuest: (m.quest || hasQuests) && !isPosky && !tradeskillOnly && !isEpic,
    showTradeskill: tradeskillOnly && !isPosky
  }
}

/** The epic chip's words: the first epic, "+N" for the rest. */
export function epicChipLabel(owners: readonly EpicOwner[]): string {
  const first = owners[0]?.short ?? ''
  return owners.length > 1 ? `${first} +${String(owners.length - 1)}` : first
}

/** Its hover: every epic and how many it asks for. */
export function epicChipTitle(owners: readonly EpicOwner[]): string {
  return `Part of an epic, keep it:\n${owners.map((o) => `${o.short}: needs ${String(o.count)}`).join('\n')}`
}

// flexShrink 0: a chip is a fact, never squeezed below its own word ("currenc")
const BADGE_SX = { height: 18, fontSize: 10, flexShrink: 0 } as const

/**
 * The `tradeskill` chip. With a tradeskill to open and the door in hand it is clickable, and the
 * click stays off the row under it (the row's own click opens the item's page).
 */
export function TradeskillChip({ name, tradeskill, title }: { name: string; tradeskill: Tradeskill | undefined; title?: string }): JSX.Element {
  const open = useTradeskillLink()
  if (open === null || tradeskill === undefined) {
    return <Chip size="small" color="info" variant="outlined" label="tradeskill" title={title} sx={BADGE_SX} />
  }
  return (
    <Chip
      size="small"
      color="info"
      variant="outlined"
      label="tradeskill"
      clickable
      title={title === undefined ? `Open in ${tradeskill}` : `${title}\nClick to open in ${tradeskill}`}
      data-testid="loot-tradeskill-badge"
      onClick={(e) => {
        e.stopPropagation()
        open({ tradeskill, item: name })
      }}
      sx={BADGE_SX}
    />
  )
}

/** The epic chip: the first epic, "+N" for the rest, each with its count on hover. */
export function EpicChip({ owners }: { owners: readonly EpicOwner[] }): JSX.Element {
  return <Chip size="small" color="success" label={epicChipLabel(owners)} title={epicChipTitle(owners)} data-testid="loot-epic-badge" sx={BADGE_SX} />
}

/** The `quest` chip; the Inventory tab's says which quests on hover. */
export function QuestChip({ title }: { title?: string }): JSX.Element {
  return <Chip size="small" color="secondary" variant="outlined" label="quest" title={title} sx={BADGE_SX} />
}

/** The Plane of Sky chip. */
export function SkyChip({ title }: { title?: string }): JSX.Element {
  return <TagChip color="primary" variant="outlined" label="PoSky" title={title} />
}

/** The era chip's hover: the expansions the item belongs to ("A Classic and Kunark item"). */
function eraChipTitle(eras: readonly Era[]): string {
  return `A ${eras.map((e) => ERA_LABEL[e]).join(' and ')} item, by its wiki page or where it drops`
}

/** The era chip: the latest expansion the item belongs to, when that is later than classic. */
function EraChip({ eras }: { eras: readonly Era[] | undefined }): JSX.Element | null {
  const later = laterEraOf(eras)
  if (later === undefined || eras === undefined) return null
  return <Chip size="small" variant="outlined" label={ERA_LABEL[later]} title={eraChipTitle(eras)} data-testid="loot-era-badge" sx={BADGE_SX} />
}

/** Does the row have any chip to draw? */
function showsAny(m: ItemMarks | undefined, isEpic: boolean, flags: BadgeFlags): boolean {
  return m?.lore === true || isEpic || flags.showQuest || flags.showTradeskill || laterEraOf(m?.eras) !== undefined
}

/** One chip a row may draw: a stable key, the words it carries (for the "+N" tooltip) and the chip. */
export interface ChipSpec {
  key: string
  label: string
  node: JSX.Element
}

/** The knowledge chips of one item, in the order they have always drawn (LORE, epic, quest, tradeskill, era). */
export function useKnowledgeChips(name: string, isPosky: boolean): ChipSpec[] {
  const m = useItemMarks(name)
  const epics = epicOwnersOf(useEpicOwners(), name)
  const isEpic = epics.length > 0
  const flags = m ? badgeFlags(m, isPosky, isEpic) : { showQuest: false, showTradeskill: false }
  const out: ChipSpec[] = []
  if (!showsAny(m, isEpic, flags)) return out
  // FIRST: the tradeskill chip is a link, so it must never fold into the "+N" overflow.
  if (flags.showTradeskill && m) {
    out.push({ key: 'tradeskill', label: 'tradeskill', node: <TradeskillChip name={name} tradeskill={m.tradeskills[0]} /> })
  }
  if (m?.lore) {
    out.push({ key: 'lore', label: 'LORE', node: <Chip size="small" color="warning" variant="outlined" label="LORE" sx={BADGE_SX} /> })
  }
  if (isEpic) {
    out.push({ key: 'epic', label: epicChipLabel(epics), node: <EpicChip owners={epics} /> })
  }
  if (flags.showQuest) {
    out.push({ key: 'quest', label: 'quest', node: <QuestChip /> })
  }
  const later = laterEraOf(m?.eras)
  if (later !== undefined) out.push({ key: 'era', label: ERA_LABEL[later], node: <EraChip eras={m?.eras} /> })
  return out
}
