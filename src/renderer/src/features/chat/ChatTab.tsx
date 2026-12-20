// chat/ChatTab.tsx: the Chat tab's view check, in its own file for App.tsx's reason (the Pets tab does the same).
// Keyed by character: the chat is one character's log.

import { type JSX } from 'react'
import type { View } from '../../appViews'
import ChatView from './ChatView'

export function ChatTab({ view, viewKey }: { view: View; viewKey: string }): JSX.Element | null {
  return view === 'chat' ? <ChatView key={viewKey} /> : null
}
