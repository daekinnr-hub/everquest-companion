// shared/chat.ts — the Chat tab's rows and the questions asked of them (owner, 2026-12-06: the Chat tab, after
// upstream PR #42's idea; the mockup he approved). PURE, relative imports only, so the node test runner loads it.
//
// The rows come from the engine's `chat` module (engine/crates/fold/src/modules/chat.rs): which lines are chat is
// its parser's call (chat_parse.rs), and only the player's own `You say` counts as a say. The text is other
// players' words: it is shown as text only, never as markup, and nothing in the app acts on what it says. The one
// exception is a spell offer in this app's own message form (shared/spellOffers.ts, owner 2026-12-16), read outside this module.

/** The engine module that serves the rows. */
export const CHAT_MODULE = 'chat'

/** How many messages the engine keeps (chat.rs `CHAT_KEEP`). */
export const CHAT_KEEP = 200_000

export type ChatChannel = 'tell' | 'group' | 'guild' | 'raid' | 'say' | 'ooc' | 'shout' | 'auction' | 'channel'

/** One message as the engine serves it: short keys, since a General channel says a great deal. */
export interface ChatRow {
  /** the line's sequence number, the row's id */
  i: number
  /** ms */
  t: number
  c: ChatChannel
  /** a numbered channel's name as printed, `General` */
  n?: string
  /** the speaker; `You` for the player's own line */
  w: string
  /** a tell the player sent: to whom */
  to?: string
  m: string
}

export interface ChatSnap {
  rows: ChatRow[]
}

/** The private channels: never touched by the noise filter, and the tells panel's own. */
export const PRIVATE_CHANNELS: readonly ChatChannel[] = ['tell', 'group', 'guild', 'raid']

const LABELS: Record<Exclude<ChatChannel, 'channel'>, string> = {
  tell: 'Tells',
  group: 'Group',
  guild: 'Guild',
  raid: 'Raid',
  say: 'Say (yours)',
  ooc: 'OOC',
  shout: 'Shout',
  auction: 'Auction'
}

/** The fixed channels in chip order; numbered channels (General…) follow, by name. */
export const FIXED_CHANNELS: readonly Exclude<ChatChannel, 'channel'>[] = ['tell', 'group', 'guild', 'raid', 'say', 'ooc', 'shout', 'auction']

/** A row's chip key: the channel, or `chan:<name>` for a numbered one. */
export function chatKey(r: Pick<ChatRow, 'c' | 'n'>): string {
  return r.c === 'channel' ? `chan:${r.n ?? '?'}` : r.c
}

/** The words a chip or a cell says for a key. */
export function chatKeyLabel(key: string): string {
  if (key.startsWith('chan:')) return key.slice(5)
  return LABELS[key as Exclude<ChatChannel, 'channel'>] ?? key
}

/** Every key the rows use, with its count: the fixed channels first (always listed, 0 or not), then the numbered
 *  channels by name. */
export function chatKeyCounts(rows: readonly ChatRow[]): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const k = chatKey(r)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const named = [...counts.keys()].filter((k) => k.startsWith('chan:')).sort((a, b) => a.localeCompare(b))
  return [...FIXED_CHANNELS, ...named].map((key) => ({
    key,
    label: chatKeyLabel(key),
    count: counts.get(key) ?? 0
  }))
}

/** Who a row is between, for the "Who" filter: the speaker, and for a tell you sent, the person it went to. */
export function chatPeople(r: ChatRow): string[] {
  return r.to === undefined ? [r.w] : [r.w, r.to]
}

/** A row's searchable text, lowercased once per data change (lib/search.ts's pattern). */
export function chatSearchText(r: ChatRow): string {
  return `${r.w} ${r.to ?? ''} ${r.m}`.toLowerCase()
}

export interface ChatQuery {
  /** the chip keys switched OFF (so a channel seen for the first time shows) */
  hidden: readonly string[]
  /** normalized: trimmed, lowercased */
  q: string
  /** a player name, any case; '' for everyone */
  who: string
  /** drop every line the player wrote (owner, 2026-12-06: "exclude buttons for my own messages ... maybe i want
   *  to find people talking about this app not in my group or guild or whatever") */
  hideMine?: boolean
}

/** A line the player wrote: their say, a tell they sent, their own line on any channel (the engine names them `You`). */
export function isMine(r: Pick<ChatRow, 'w'>): boolean {
  return r.w === 'You'
}

/** The rows a query keeps, in their own order. `texts` is `chatSearchText` per row, built once. */
export function filterChat(rows: readonly ChatRow[], texts: readonly string[], query: ChatQuery): ChatRow[] {
  const hidden = new Set(query.hidden)
  const who = query.who.toLowerCase()
  const out: ChatRow[] = []
  rows.forEach((r, i) => {
    if (hidden.has(chatKey(r))) return
    if (query.hideMine === true && isMine(r)) return
    if (query.q !== '' && !texts[i].includes(query.q)) return
    if (who !== '' && !chatPeople(r).some((p) => p.toLowerCase() === who)) return
    out.push(r)
  })
  return out
}

/** `text` cut into plain and matching pieces, for a search highlight drawn as text (never markup). */
export function highlightParts(text: string, q: string): { text: string; hit: boolean }[] {
  if (q === '') return [{ text, hit: false }]
  const lower = text.toLowerCase()
  const out: { text: string; hit: boolean }[] = []
  let at = 0
  for (let i = lower.indexOf(q); i >= 0; i = lower.indexOf(q, i + q.length)) {
    if (i > at) out.push({ text: text.slice(at, i), hit: false })
    out.push({ text: text.slice(i, i + q.length), hit: true })
    at = i + q.length
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false })
  return out
}

/** The docked panel's conversation: the rows on the picked channels, oldest first, the newest `limit`. `q`
 *  (normalized) keeps only the rows whose words or names hold it: the panel's own search. */
export function panelRows(rows: readonly ChatRow[], keys: readonly string[], limit: number, q = ''): ChatRow[] {
  const on = new Set(keys)
  const kept = rows.filter((r) => on.has(chatKey(r)) && (q === '' || chatSearchText(r).includes(q)))
  kept.sort((a, b) => a.t - b.t || a.i - b.i)
  return kept.slice(-limit)
}
