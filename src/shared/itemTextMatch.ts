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
//
// NO LINK ON A SHORT EVERYDAY WORD (owner, 2026-12-06, AA1: "If they are not unique words then yeah remove short 4
// letter word links"). A one-word name of 4 letters or fewer that is an ordinary English word (Ale, Key, Pot, Rod,
// Coin, Axe, Ruby...) is left out of the index, since chat says those words without meaning the item. A short name
// that is the game's own word (Dhea, Seax) still links. Of the item DB's 11,882 names, 33 are one word of 4 letters or
// fewer; 31 of them are everyday words. Multi-word names are never affected.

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

/** Longest one-word name that can be an everyday word (AA1); longer one-word names always link. */
export const SHORT_NAME_MAX = 4

/**
 * Everyday English words of 2 to 4 letters, lower case: the 31 the item DB has today (2026-12-06) plus common short
 * words a future item could be named, so a new "Bag" or "Rope" does not light up chat. A short name NOT here is the
 * game's own word and links.
 */
const EVERYDAY_SHORT_WORDS: ReadonlySet<string> = new Set(
  (
    // the item DB's short names that are everyday words
    'ale aloe axe cask club cogs coin cork envy file foil gift hops horn jade key lute mace malt mead note onyx opal ' +
    'pick pot rice rod ruby spit wand woe ' +
    // common short words a later item could take
    'arm arms ash bag bags bar bars bat bead bean bell belt bib bit bits boar bolt bone book boot bow bowl box bran ' +
    'bun cake cap cape card cart cat claw clay coal coat cod cog comb cord cow crab cup dart dirt doll dust ear ears ' +
    'egg eggs eye eyes fang fat fern fig fin fish flag fly foot fork fur gel gem gems glue gold gown hat hay head hide ' +
    'hilt hoe hood hook ink iron jar jug keg keys kit knot lamp lard leaf leg legs lens lock log logs loaf mail map ' +
    'mask mat meat milk mint mold moss mud mug nail net nut nuts oak oar oil orb ore pan pea pear peg pelt pen pie pig ' +
    'pin pipe pit plum pod pole pork pots rag rags ram rat rib ribs ring robe rock rope rose rug rum rune rye sack ' +
    'sail salt sand saw scab seed shoe silk skin slab sled soap sock sod soil sole soup spud stem stew tail tar tea ' +
    'tin toe toes tome tool toy tub tusk twig urn vase veil vial vine wax web whip wig wine wing wire wood wool yam yarn'
  ).split(' ')
)

/** A one-word name short enough to be an everyday word, and one (AA1): not linked. */
export function isEverydayShortName(name: string): boolean {
  const n = name.trim()
  return !n.includes(' ') && n.length <= SHORT_NAME_MAX && EVERYDAY_SHORT_WORDS.has(n.toLowerCase())
}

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
    if (name.length < 2 || seen.has(folded) || isEverydayShortName(name)) continue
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
