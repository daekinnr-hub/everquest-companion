// shared/zoneKeysParse.ts — WHICH ZONES NEED A KEY TO ENTER, read from the wiki's own key pages (owner,
// 2026-12-08, asked "should zones like Old Sebilis and Howling Stones show their key requirement, with the key
// quests from the wiki?": "yes"). Pure.
//
// WHERE THE WIKI SAYS IT. A key's item page carries `[[Category:Keys]]` and says in its `|notes =` which zone it
// opens: Trakanon Idol "This key allows (self-only) access to [[Old Sebilis]]", Key to Charasis "allows
// (self-only) access to [[Howling Stones]]", Key of Veeshan "the key to access [[Veeshan's Peak]]", Hole Key
// "grants access to [[The Hole]] zone". How to get it is the same page's `|relatedquests =` links (Rune of Scale
// Quest, a redirect to "Sebilis and Veeshan's Peak Key Quest") or its `|soldby =` rows (Hole Key: Rallia Hapera,
// Paineel). Nothing else is read: a key that opens a door or a floor inside a zone ("Gives access to the 2nd
// floor of the [[Tower of Frozen Shadow]]", "Allows entrance to [[Cobalt Scar]] from [[Skyshrine]]") is not a
// zone key, and a zone whose key page says none of this gets no key line.
//
// scripts/gen-zone-keys.mts runs this over the committed item cache, zero requests, and writes
// src/shared/zoneKeys.json; src/shared/zoneKeys.ts is the app's lookup.

/** A merchant that sells a key, as its page's `{{ItemWhereRow}}` states. */
export interface ZoneKeySeller {
  merchant: string
  zone: string
}

/** What one key page says: the zone it opens, and how to get it. */
export interface KeyPageFacts {
  /** the key item's page title */
  key: string
  /** the zone page it opens, as linked */
  zone: string
  /** the related quest pages, as linked, in page order */
  quests: string[]
  soldBy: ZoneKeySeller[]
}

const KEYS_CATEGORY = /\[\[\s*Category\s*:\s*Keys\s*\]\]/i
/** "allows (self-only) access to [[Zone]]", "grants access to [[Zone]]", "the key to access [[Zone]]". */
const OPENS = /\b(?:allows?|grants?|key to)\b[^.[\]]{0,40}?\baccess(?: to)? \[\[([^\]|#]+)/i
const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g
const WHERE_ROW = /\{\{\s*ItemWhereRow\s*\|([^}]*)\}\}/gi

/** One `|name =` field of an `{{Itempage}}`: its text up to the next field or the template's end. */
export function itemPageField(text: string, name: string): string {
  const at = new RegExp(`^\\|\\s*${name}\\s*=`, 'im').exec(text)
  if (at === null) return ''
  const rest = text.slice(at.index + at[0].length)
  const end = /^\||^\}\}/m.exec(rest)
  return end === null ? rest : rest.slice(0, end.index)
}

/** The page titles a piece of wikitext links, in order, each once. */
export function wikiLinks(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(LINK)) {
    const page = m[1].trim().replace(/_/g, ' ')
    if (page !== '' && !page.includes(':') && !out.includes(page)) out.push(page)
  }
  return out
}

function sellers(soldby: string): ZoneKeySeller[] {
  const out: ZoneKeySeller[] = []
  for (const m of soldby.matchAll(WHERE_ROW)) {
    const [zone, merchant] = m[1].split('|').map((c) => wikiLinks(c)[0] ?? '')
    if (zone !== '' && merchant !== '') out.push({ merchant, zone })
  }
  return out
}

/** A key page's zone and how to get the key, or null when the page is not a zone key. */
export function keyPageFacts(title: string, text: string): KeyPageFacts | null {
  if (!KEYS_CATEGORY.test(text)) return null
  const opens = OPENS.exec(itemPageField(text, 'notes'))
  if (opens === null) return null
  return {
    key: title,
    zone: opens[1].trim().replace(/_/g, ' '),
    quests: wikiLinks(itemPageField(text, 'relatedquests')),
    soldBy: sellers(itemPageField(text, 'soldby'))
  }
}

/** A page title through the wiki's redirects (a few hops at most), or the title itself. */
export function followRedirect(title: string, redirects: ReadonlyMap<string, string>): string {
  let at = title
  for (let i = 0; i < 4; i++) {
    const next = redirects.get(at)
    if (next === undefined || next === at) break
    at = next
  }
  return at
}

// ---------------------------------------------------------------------------------------------------------------
// THE ITEMS A KEY QUEST NEEDS (owner, 2026-12-08, asked "should an item like Runic Golem Core show which zone key
// it's a piece of, using the wiki's key quests?": "if we know yes"). Read from the key quest's own page: every
// item it LINKS (`[[Medallion of the Kunzar]]`, `{{:Trakanon's Tooth}}`) outside its Rewards section, kept only
// when the item cache holds a page by that title, never the keys themselves. Plain words are not read: a dialogue
// line ("return to me the Medallion of the Kunzar and Nathsar") names an item in passing, not as a piece.
//
// ONE PAGE, TWO KEYS. "Sebilis and Veeshan's Peak Key Quest" gives the Trakanon Idol (Old Sebilis) and the Key of
// Veeshan (Veeshan's Peak), each under its own `== Key to Old Sebilis ==` / `== Key to Veeshan's Peak ==`
// section. A level-2 section is that key's when its heading names exactly one of the page's keys or the zones
// they open, else when its text does; a section that names both (the Description) or neither gives nothing,
// so an item is a piece of a key only where the page says so ("if we know"); so does the head table before the
// first heading, which lists every zone the walk passes. A page with one key gives it every linked item.

/** One key a quest page gives: the key item and the zone it opens. */
export interface QuestKey {
  key: string
  zone: string
}

const TRANSCLUDE = /\{\{\s*:([^}|]+)/g
const HEADING2 = /^==([^=].*?)==\s*$/gm

/** The pages a piece of wikitext links or transcludes (`{{:Page}}`), in page order, each once. */
function linkedPages(text: string): string[] {
  const at: { i: number; page: string }[] = []
  for (const m of text.matchAll(LINK)) at.push({ i: m.index, page: m[1] })
  for (const m of text.matchAll(TRANSCLUDE)) at.push({ i: m.index, page: m[1] })
  const out: string[] = []
  for (const { page: raw } of at.sort((a, b) => a.i - b.i)) {
    const page = raw.trim().replace(/_/g, ' ')
    if (page !== '' && !page.includes(':') && !out.includes(page)) out.push(page)
  }
  return out
}

/** The page's level-2 sections, the text before the first heading as heading ''. */
function sections(text: string): { heading: string; body: string }[] {
  const out: { heading: string; body: string }[] = []
  let at = 0
  let heading = ''
  for (const m of text.matchAll(HEADING2)) {
    out.push({ heading, body: text.slice(at, m.index) })
    heading = m[1].trim()
    at = m.index + m[0].length
  }
  out.push({ heading, body: text.slice(at) })
  return out
}

function namesKey(text: string, k: QuestKey): boolean {
  const plain = text.toLowerCase().replace(/_/g, ' ')
  return plain.includes(k.key.toLowerCase()) || plain.includes(k.zone.toLowerCase())
}

/** The one key a section is about, or null when it names none or several. */
function sectionKey(heading: string, body: string, keys: readonly QuestKey[]): QuestKey | null {
  const byHeading = keys.filter((k) => namesKey(heading, k))
  if (byHeading.length === 1) return byHeading[0]
  if (byHeading.length > 1) return null
  const byBody = keys.filter((k) => namesKey(body, k))
  return byBody.length === 1 ? byBody[0] : null
}

/**
 * The items a key quest page needs, per key it gives. `itemTitle` turns a linked page into the item's name, or
 * null when it is not an item. Items keep page order; a key with none is left out.
 */
export function keyQuestPieces(text: string, keys: readonly QuestKey[], itemTitle: (page: string) => string | null): Map<string, string[]> {
  const out = new Map<string, string[]>()
  if (keys.length === 0) return out
  const keyNames = new Set(keys.map((k) => k.key.toLowerCase()))
  for (const s of sections(text)) {
    if (/^rewards?$/i.test(s.heading)) continue
    // The head table (Related Zones, Related NPCs) lists every zone the walk passes, not the key's own.
    const k = keys.length === 1 ? keys[0] : s.heading === '' ? null : sectionKey(s.heading, s.body, keys)
    if (k === null) continue
    const list = out.get(k.key) ?? []
    for (const page of linkedPages(s.body)) {
      const item = itemTitle(page)
      if (item === null || keyNames.has(item.toLowerCase()) || list.includes(item)) continue
      list.push(item)
    }
    if (list.length > 0) out.set(k.key, list)
  }
  return out
}
