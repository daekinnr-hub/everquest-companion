// shared/itemTextMatch.ts — item names inside free text (the Chat tab's item links). Pure.
//
// Owner, 2026-12-06 (T1): "attempt to link all, but only do it for actively shown text, no reason to create a huge
// memory hog". So the index is built once, in main, from the committed item DB main already holds (items.json,
// about 12k names), and the renderer asks only for the messages it is drawing (features/chat/useChatItemSpans.ts):
// nothing is matched for a row that never scrolls into view, and no per-message index of the history is kept.
//
// THE MATCH: every item name, case folded (chat is typed in any case; the owner's "link all"), at a word start and
// ending at a word boundary, longest name first, so "Cloak of Flames" wins over "Cloak" and "Bronze" is not found
// inside "Bronzed". Names are keyed by their first word, so a message costs one map lookup per word.

/** An item name found in a text: `text.slice(start, end)` is how the text spells it, `name` the item's name. */
export interface ItemSpan {
  start: number
  end: number
  name: string
}

/** First word (lower case) -> the names starting with it, longest first. */
export type ItemTextIndex = ReadonlyMap<string, readonly string[]>

const WORD = /[\p{L}\p{N}`']/u

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && WORD.test(ch)

/** The key a name or a text position is looked up by: its first word, lower case. */
function firstWord(s: string): string {
  const at = s.indexOf(' ')
  return (at < 0 ? s : s.slice(0, at)).toLowerCase()
}

/** The index of `names`: one entry per name (case folded), grouped by first word, longest first. */
export function buildItemTextIndex(names: Iterable<string>): ItemTextIndex {
  const seen = new Set<string>()
  const byFirst = new Map<string, string[]>()
  for (const raw of names) {
    const name = raw.trim()
    const folded = name.toLowerCase()
    if (name.length < 2 || seen.has(folded)) continue
    seen.add(folded)
    const k = firstWord(name)
    const list = byFirst.get(k)
    if (list === undefined) byFirst.set(k, [name])
    else list.push(name)
  }
  for (const list of byFirst.values()) list.sort((a, b) => b.length - a.length)
  return byFirst
}

/** Every item name in `text`, left to right, never overlapping; the longest name wins at a position. */
export function findItemSpans(text: string, index: ItemTextIndex): ItemSpan[] {
  const out: ItemSpan[] = []
  const lower = text.toLowerCase()
  let i = 0
  while (i < text.length) {
    if (!isWordChar(text[i]) || isWordChar(text[i - 1])) {
      i++
      continue
    }
    let wordEnd = i
    while (wordEnd < text.length && text[wordEnd] !== ' ') wordEnd++
    // the first word may carry trailing punctuation ("Ale," / "Ale!"): try it bare too
    const word = lower.slice(i, wordEnd)
    const bare = word.replace(/[^\p{L}\p{N}`']+$/u, '')
    const hit =
      matchAt(lower, i, index.get(word)) ??
      (bare !== word ? matchAt(lower, i, index.get(bare)) : undefined)
    if (hit !== undefined) {
      out.push({ start: i, end: i + hit.length, name: hit })
      i += hit.length
    } else {
      i = wordEnd
    }
  }
  return out
}

/** The longest of `names` that `lower` spells at `at`, ending at a word boundary. */
function matchAt(
  lower: string,
  at: number,
  names: readonly string[] | undefined,
): string | undefined {
  if (names === undefined) return undefined
  for (const name of names) {
    const end = at + name.length
    if (lower.startsWith(name.toLowerCase(), at) && !isWordChar(lower[end]))
      return name
  }
  return undefined
}
