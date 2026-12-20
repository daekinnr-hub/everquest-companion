// inventory/ItemUseTags.tsx — the Used for cell: every use of the item as a tag (the Loot rows' own chips,
// loot/KnowledgeBadge.tsx), each listing on hover which quests, epics or recipes it means. The Loot rows show
// one of quest and tradeskill; here both show, so a row under a pressed button always wears that button's tag.
// An item with none of them says what else it is in plain text (Gear, Bag, Spell scroll, an effect).

import type { JSX } from 'react'
import { Box } from '@mui/material'
import type { ItemUse } from '@shared/itemUse'
import { TagChip } from '../../lib/TagChip'
import { EpicChip, QuestChip, SkyChip, TradeskillChip } from '../loot/KnowledgeBadge'
import { cellText, type JudgedItem } from './heldItems'
import { TAG_WORDS } from './usedForCell'

/** How many names a tag's hover lists before "+N more". */
const LISTED = 10

function listed(head: string, names: readonly string[]): string {
  const rest = names.length - LISTED
  return [head, ...names.slice(0, LISTED), ...(rest > 0 ? [`+${String(rest)} more`] : [])].join('\n')
}

const NONE_TITLE = 'Its wiki page names no quest, recipe, effect or slot for it, and no epic takes it. The wiki can be missing one.'
const NOPAGE_TITLE = 'The wiki pages this app has do not include this item, so it cannot say what it is for.'

function tradeskillTitle(it: JudgedItem): string {
  const recipes = it.facts?.recipes ?? []
  return recipes.length > 0 ? listed('Used to make:', recipes) : 'The wiki files it as a tradeskill ingredient. No recipe names it.'
}

/** One use's tag. */
function UseTag({ it, use }: { it: JudgedItem; use: ItemUse }): JSX.Element {
  switch (use) {
    case 'epic':
      return <EpicChip owners={it.epics} />
    case 'sky':
      return <SkyChip title={listed('Plane of Sky:', it.facts?.skyQuests ?? [])} />
    case 'quest':
      return <QuestChip title={it.quests.length > 0 ? listed('Quests that take it:', it.quests) : 'The game marks it a quest item. No quest on the wiki names it.'} />
    case 'tradeskill':
      return <TradeskillChip name={it.item} tradeskill={it.facts?.tradeskills[0]} title={tradeskillTitle(it)} />
    case 'none':
      return <TagChip variant="outlined" label="No known use" title={NONE_TITLE} sx={{ color: 'text.secondary' }} />
    case 'nopage':
      return <TagChip variant="outlined" label="Not on the wiki" title={NOPAGE_TITLE} sx={{ color: 'text.secondary' }} />
  }
}

/** The plain words' hover: the page's note in full, or the quest that gives the item. */
function otherTitle(it: JudgedItem): string | undefined {
  if (it.gem === 'Exaltation') return 'An exaltation made from this item, not the item itself.'
  if (it.gem === 'Ornament') return 'An ornament made from this item, not the item itself.'
  if (it.facts?.other === 'See its wiki note') return it.facts.note
  return it.facts !== undefined && it.facts.rewardOf.length > 0 ? listed('Reward of:', it.facts.rewardOf) : undefined
}

export function ItemUseTags({ it }: { it: JudgedItem }): JSX.Element {
  if (it.uses.length === 0) {
    return (
      <Box component="span" title={otherTitle(it) ?? (cellText(it, 'use') || undefined)} sx={{ color: 'text.secondary', fontSize: 12 }}>
        {cellText(it, 'use')}
      </Box>
    )
  }
  return (
    <Box component="span" title={it.uses.length > 1 ? tagWords(it) : undefined} sx={{ display: 'inline-flex', gap: 0.5, alignItems: 'center', maxWidth: '100%', overflow: 'hidden', verticalAlign: 'middle' }}>
      {it.uses.map((u) => (
        <UseTag key={u} it={it} use={u} />
      ))}
    </Box>
  )
}

/** Every tag of a row, for the hover of a cell too narrow for them all. */
function tagWords(it: JudgedItem): string {
  return it.uses.map((u) => (u === 'epic' ? 'Epic' : TAG_WORDS[u])).join(', ')
}
