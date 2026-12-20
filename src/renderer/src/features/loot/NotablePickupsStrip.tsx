import { type JSX, useMemo, useState } from 'react'
import { Box, Chip, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import AutoStoriesIcon from '@mui/icons-material/AutoStories'
import type { ItemKnowledge, LootEvent } from '@shared/types'
import { recipeUseLabel } from '@shared/itemKnowledge'
import { itemDisplayName } from '@shared/itemDisplayName'
import { itemCountKey } from '../../lib/itemName'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { stripOrder } from './lootFilter'
import { useNotablePickups, type NotablePickup } from './useNotablePickups'

/** Everything the strip needs except the "open this item" callback the view owns. */
export interface NotableStripState {
  notable: NotablePickup[]
  onDismiss: (key: string) => void
}

/**
 * "Notable pickups" (Task #53): probe the most-recent distinct looted items for lore/quest
 * knowledge (main: local-posky-first + cached wiki). Dismissed keys hide from the strip.
 * `byKey` also feeds the per-row LORE/quest indicator, so the view gets it back too.
 *
 * TRADESKILL: the toolbar's "Hide tradeskill items" chip governs the strip as it governs the table, by the same
 * rule (`isTradeskill`, useLootRows). While the chip is off the ingredients come AFTER the rest, newest first in each:
 * a grinding session loots hundreds of spider legs, and they must not push the one coin that starts a quest off the end.
 */
export function useNotableStrip(history: LootEvent[], hideTradeskill: boolean, isTradeskill: (item: string) => boolean): {
  knowledgeByKey: Map<string, ItemKnowledge>
  strip: NotableStripState
} {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const { byKey, notable } = useNotablePickups(history, dismissed)
  const visible = useMemo(() => stripOrder(notable, hideTradeskill, isTradeskill), [notable, hideTradeskill, isTradeskill])
  return {
    knowledgeByKey: byKey,
    strip: { notable: visible, onDismiss: (key) => setDismissed((prev) => new Set(prev).add(key)) }
  }
}

// One pickup: clicking opens that item's drill-down, and the delete affordance dismisses it
// from the strip.
//
// IT NO LONGER HOVERS (JOS-127). This strip sits DIRECTLY UNDER the loot toolbar, and the chip
// used to anchor a `placement="top"`, interactive `KnownItemTooltip` — a card up to 380px wide
// that opened upward across the toolbar and kept `pointer-events: auto` the whole time it was
// up. That is the text that was sitting on the Sort select and eating its clicks. The card is
// gone rather than repositioned: the click already opens the drill-down, which shows the item
// window and its quest/recipe knowledge at full width.
//
// IT HOVERS AGAIN, click-through (JOS-181; owner ask, 2026-10-03): the card opens below the chip,
// takes no pointer events and closes on any pointerdown, so it can no longer sit on the Sort select.
function PickupChip({
  n,
  onSelect,
  onDismiss
}: {
  n: NotablePickup
  onSelect: (item: string) => void
  onDismiss: (key: string) => void
}): JSX.Element {
  const uses = n.knowledge.questUses
  // Nothing quest-side? A recipe that consumes it is the honest "what for" (Task #61).
  const firstRecipe = n.knowledge.recipes?.[0]
  const shown = itemDisplayName(n.item)
  const label =
    uses.length > 0
      ? `${shown} → ${uses[0].quest}`
      : firstRecipe
        ? `${shown} → ${recipeUseLabel(firstRecipe)}`
        : shown
  const key = itemCountKey(n.item)
  return (
    <KnownItemTooltip name={n.item} knowledge={n.knowledge} clickThrough>
      <Chip
        size="small"
        variant="outlined"
        color={n.knowledge.lore ? 'warning' : 'secondary'}
        icon={n.knowledge.lore ? <AutoStoriesIcon /> : undefined}
        label={
          <>
            <ItemIcon name={n.item} size={16} inline sx={{ mr: 0.5 }} />
            {label}
          </>
        }
        onClick={() => onSelect(n.item)}
        onDelete={() => onDismiss(key)}
        deleteIcon={<CloseIcon />}
        sx={{ maxWidth: 320 }}
      />
    </KnownItemTooltip>
  )
}

// "Notable pickups" strip (Task #53): the last few looted items that are lore- or
// quest-relevant. Dense, dismissable, no narration — a quiet "hey, that coin you grabbed
// is for the Tashania spell quest". Clicking a chip opens that item's drill-down; nothing
// here hovers (JOS-127 — see PickupChip).
export function NotablePickupsStrip({
  notable,
  onSelect,
  onDismiss
}: NotableStripState & { onSelect: (item: string) => void }): JSX.Element | null {
  if (notable.length === 0) return null
  return (
    <Box
      sx={{
        p: 1,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'action.hover'
      }}
      data-testid="loot-notable"
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <AutoStoriesIcon fontSize="small" sx={{ color: 'secondary.main' }} />
        <Typography variant="caption" sx={{ color: 'text.secondary', mr: 0.5 }}>
          Notable pickups
        </Typography>
        {notable.slice(0, 8).map((n) => (
          <PickupChip key={itemCountKey(n.item)} n={n} onSelect={onSelect} onDismiss={onDismiss} />
        ))}
      </Stack>
    </Box>
  )
}
