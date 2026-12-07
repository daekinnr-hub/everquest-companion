// chat/chatSort.ts — the Chat table's columns under the shared header rule (`@shared/tableSort`): newest first to
// start with, names and words A→Z on a first click, time newest-first.

import { chatKey, chatKeyLabel, type ChatRow } from '@shared/chat'
import type { SortDir, SortValue } from '@shared/tableSort'
import type { ColumnSortSpec } from '../../lib/useTableSort'

export type ChatCol = 't' | 'c' | 'w' | 'm'

export const CHAT_SORT: ColumnSortSpec<ChatCol> = {
  keys: ['t', 'c', 'w', 'm'],
  initial: { key: 't', dir: 'desc' },
  natural: (k: ChatCol): SortDir => (k === 't' ? 'desc' : 'asc')
}

export function chatValue(r: ChatRow, k: ChatCol): SortValue {
  if (k === 't') return r.t
  if (k === 'c') return chatKeyLabel(chatKey(r))
  if (k === 'w') return r.w
  return r.m
}

/** Ties go by the line's own order. */
export const chatTie = (r: ChatRow): SortValue => r.i
