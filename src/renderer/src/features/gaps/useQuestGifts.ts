// gaps/useQuestGifts.ts — the quest data's givers for the Items rows the log names no giver for (shared/gapQuestGifts.ts;
// owner, 2026-12-10: the Shaman Epic's Small Gem). The quest data is loaded only once a reader wants the Items rows;
// undefined until it lands, then one index per data load.

import { useMemo } from 'react'
import { questGiftIndex, type QuestGiftIndex } from '@shared/gapQuestGifts'
import { useQuestDataWhen } from '../quests/questData'

export function useQuestGifts(want: boolean): QuestGiftIndex | undefined {
  const data = useQuestDataWhen(want)
  return useMemo(() => (data === null ? undefined : questGiftIndex(data)), [data])
}
