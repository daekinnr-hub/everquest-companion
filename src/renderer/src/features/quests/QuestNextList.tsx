// quests/QuestNextList.tsx — the next quests in the chain as a short list (owner, relayed 2026-12-02:
// "I shouldn't have to exit the plan to go look at the next quest in the chain of related quests"):
// "SoulFire is used by: The Fiery Avenger ＋ Add to plan, ...". Shown inside "All done", at the foot of
// the List view, and for final steps Hide complete took off the graph. Each name opens the quest; the
// plan button adds it in place; "+N more" opens the rest of that source's list. Hovering a quest's name
// shows its first reward's item card, and the reward named before "is used by" shows its own (owner,
// relayed 2026-12-02: "Hovering over these should maybe show the item?").

import type { JSX } from 'react'
import { Box, Link, Typography } from '@mui/material'
import { questRewardItem } from '@shared/quests/questItemCard'
import { questNextGroups, type QuestNextLink } from '@shared/quests/questNextChain'
import type { QuestEntry } from '@shared/types'
import { QuestItemCardOn } from './QuestItemText'
import { QuestPlanToggle } from './QuestPlanButton'

export interface QuestNextListProps {
  links: readonly QuestNextLink[]
  byPage: ReadonlyMap<string, QuestEntry>
  onOpenQuest: (page: string) => void
  onExpand: (via: string) => void
  /** what each source quest ends in (`QuestGraph.questFinals`): the reward "is used by" names */
  finals?: Readonly<Record<string, readonly string[]>>
  /** a heading ("Next in chain"); none inside "All done" */
  title?: string
}

const NAME = { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: '2px' } as const

/** "SoulFire" in "SoulFire is used by": its own item card (the quest's name when it has no reward item: plain). */
function RewardName({ item, text }: { item: string | undefined; text: string }): JSX.Element {
  if (item === undefined) return <span>{text}</span>
  return (
    <QuestItemCardOn item={item}>
      <Box component="span" data-testid="quest-next-reward" data-item={item} sx={NAME}>
        {text}
      </Box>
    </QuestItemCardOn>
  )
}

export function QuestNextList({ links, byPage, onOpenQuest, onExpand, finals, title }: QuestNextListProps): JSX.Element | null {
  const groups = questNextGroups(links, byPage, finals)
  if (groups.length === 0) return null
  return (
    <Box data-testid="quest-next-list" sx={{ mt: 1, fontSize: 13 }}>
      {title !== undefined && (
        <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 600, mb: 0.5 }}>
          {title}
        </Typography>
      )}
      {groups.map((g) => (
        <Box key={g.page} data-testid="quest-next-group" data-page={g.page} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px', my: 0.5 }}>
          <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
            <RewardName item={finals?.[g.page]?.[0] ?? questRewardItem(byPage.get(g.page))} text={g.reward} />
            {' is used by:'}
          </Box>
          {g.links.map((l) =>
            l.more === undefined ? (
              <Box key={l.page} component="span" data-testid="quest-next-item" data-page={l.page} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                <QuestItemCardOn item={questRewardItem(byPage.get(l.page))}>
                  <Link component="button" type="button" color="inherit" onClick={() => onOpenQuest(l.page)} data-testid="quest-next-name" sx={{ fontSize: 13, fontWeight: 600, verticalAlign: 'baseline' }}>
                    {byPage.get(l.page)?.name ?? l.page}
                  </Link>
                </QuestItemCardOn>
                <QuestPlanToggle page={l.page} name={byPage.get(l.page)?.name ?? l.page} compact testId="quest-next-plan" />
              </Box>
            ) : (
              <Link key={`more:${g.page}`} component="button" type="button" color="secondary" onClick={() => onExpand(g.page)} data-testid="quest-next-more" sx={{ fontSize: 13 }}>
                +{l.more} more
              </Link>
            )
          )}
        </Box>
      ))}
    </Box>
  )
}
