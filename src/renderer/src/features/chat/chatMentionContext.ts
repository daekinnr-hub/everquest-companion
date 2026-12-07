// chat/chatMentionContext.ts — which quick filters are on, for the message highlight (ChatTable.tsx ChatText), and
// the character's name pattern ("Mentions you"). Absent (the default), a message draws as before: no highlight.

import { createContext } from 'react'
import type { MentionKind } from '@shared/chatMentions'

export interface ChatMentionMarks {
  active: ReadonlySet<MentionKind>
  you: RegExp | null
}

export const ChatMentionContext = createContext<ChatMentionMarks>({ active: new Set(), you: null })
