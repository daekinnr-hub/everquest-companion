// itemReplacedParse.ts — WHICH ITEM REPLACED WHICH, off an item page's own words (PURE; the item parser,
// itemLookupParse.ts, reads it, so the scrape and the delta fold it like every other field).
//
// Owner, 2026-12-15, on the Best in slot EAR card (Pearly Sarnak Bangle, whose page says "Replaced by
// [[Pearly Sarnak Bauble]]", the Bauble's "Replaces [[Pearly Sarnak Bangle]]."): "also it looks like it
// was replaced?". The wiki has no template field for it; editors write a sentence in `|notes` or in the
// page head beside `{{Delete}}`. The forms, read on the item cache (2026-12-15, every cached page):
//
//   |notes = Replaces [[Pearly Sarnak Bangle]].                       -> this page replaces the link
//   |notes = Replaced by [[Pearly Sarnak Bauble]].[https://...]       -> the link replaces this page
//   |notes = Pre-nerf version. Replaced with [[Pliable Goo]].          -> the link replaces this page
//   |notes = Replaced the [[Warding Star]] which no longer drops.      -> this page replaces the link
//   |notes = This item replaced the no longer dropping [[Totem of ...]] -> this page replaces the link
//   |notes = ... It replaces {{:Mrylokar's Dagger of Blood}} and then is replaced by {{:Mrylokar's ...}}
//   {{Delete}} Replaced with Aegis of the Wind in EQL                  (head, unlinked: the link replaces this page)
//   {{Delete}} Replaced by [[Thelvorn, Blade of Light]]                (head)
//
// Not read: a guess ("an identical item ... that may have replaced it": no link follows the verb), and
// the mob pages' loot notes (the item pages state the same pair).

export interface ItemReplacement {
  /** the items this page says it replaces (page names, as linked) */
  replaces?: string[]
  /** the items this page says replaced it */
  replacedBy?: string[]
}

const LINK = String.raw`(?:\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]|\{\{\s*:([^}|]+)\}\})`
/** "replaced by / with [the] LINK" */
const BY_RE = new RegExp(String.raw`\breplaced\s+(?:by|with)\s+(?:the\s+)?${LINK}`, 'gi')
/** "replaces [the] LINK", "replaced [the] [no longer dropping] LINK" (the active past: this page did the replacing) */
const REPLACES_RE = new RegExp(String.raw`\breplace(?:s|d(?!\s+(?:by|with)\b))\s+(?:the\s+)?(?:no\s+longer\s+dropping\s+)?${LINK}`, 'gi')
/** the head's unlinked "{{Delete}} Replaced with Aegis of the Wind in EQL" */
const BY_PLAIN_RE = /\breplaced\s+(?:by|with)\s+(?![[{])([^\n.[\]{}|]+?)\s+in\s+EQL\b/gi

function names(text: string, re: RegExp): string[] {
  const out: string[] = []
  for (const m of text.matchAll(re)) {
    const name = (m[1] ?? m[2] ?? '').replace(/\s+/g, ' ').trim()
    if (name !== '') out.push(name)
  }
  return out
}

function once(list: readonly string[]): string[] | undefined {
  const seen = new Map<string, string>()
  for (const n of list) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n)
  return seen.size === 0 ? undefined : [...seen.values()]
}

/** The page's replace sentences, from its head (before the item box) and its `|notes` (`notes`, the field's raw text). */
export function replacementFields(wikitext: string, notes: string | null): ItemReplacement {
  const at = wikitext.search(/\{\{\s*Itempage\b/i)
  const head = at < 0 ? '' : wikitext.slice(0, at)
  const text = `${head}\n${notes ?? ''}`
  const replaces = once(names(text, REPLACES_RE))
  const replacedBy = once([...names(text, BY_RE), ...names(text, BY_PLAIN_RE)])
  return { ...(replaces === undefined ? {} : { replaces }), ...(replacedBy === undefined ? {} : { replacedBy }) }
}
