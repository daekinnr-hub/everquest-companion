// chat/useChatColors.ts — the game's chat colours for the Chat tab (owner, 2026-12-06: "match the default in game
// colors, or better yet, their actual in game colors if it's in their INI"). Main reads eqclient.ini
// (main/chatColors.ts); the answer is kept for the session and asked again only when the tab mounts, so a colour
// changed in game shows the next time the tab opens. Until main answers, the stock colours.

import { createContext, useContext, useEffect, useState } from 'react'
import { STOCK_CHAT_COLORS, chatKeyColor, type ChatColors } from '@shared/chatColors'

let last: ChatColors = STOCK_CHAT_COLORS

/** The colours, asked of main once per mount. */
export function useChatColorsFromGame(): ChatColors {
  const [colors, setColors] = useState<ChatColors>(last)
  useEffect(() => {
    let live = true
    void window.eq
      .chatColors()
      .then((c) => {
        last = c
        if (live) setColors(c)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return colors
}

/** The Chat tab's colours, provided once by ChatView. */
export const ChatColorsContext = createContext<ChatColors>(STOCK_CHAT_COLORS)

/** A chip key's colour (`tell`, `chan:General`...). */
export function useChannelColor(): (key: string) => string {
  const colors = useContext(ChatColorsContext)
  return (key) => chatKeyColor(colors, key)
}
