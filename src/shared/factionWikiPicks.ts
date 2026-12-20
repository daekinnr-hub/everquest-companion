// shared/factionWikiPicks.ts — THE WIKI'S OWN PICK for raising a faction (owner, 2026-12-07: "also if any wiki
// information points to a specific one, we should use that, ya know?"). Pure.
//
// WHERE THE WIKI SAYS IT. A faction page (`{{Factionpage`, about 260 in the committed page cache) has a free-text
// `| description =`; a few say which way is best: Karana Residents "the fastest way to max this faction is to
// complete the quest [[Blackburrow Stout Shipment]]", The Dead "The fastest way to raise this is to do the quest:
// [[Messages For Neriak]]". `factionPicks` keeps each such sentence: a superlative way ("fastest", "easiest",
// "best", "quickest", "simplest" ... "way" or "method"), not a "no known way", with at least one link. The links
// stay as written; which of them is a way to raise the faction is the Ways list's to say (`wikiPickFor`): a quest
// or mob whose page a link names. A sentence whose links name no way (Brood of Kotiz: "slay the Outcast Iksar of
// [[The Forsaken]] faction", a faction) changes nothing.
//
// Not read: quest pages that advise for other factions in passing (Armor of Ro: "The best way to raise Clerics of
// Underfoot ... is by bone chips questing. Give bone chips to Gunlok Jure"), which name an NPC, not a way.
//
// scripts/gen-faction-wiki-picks.mts runs this over the page cache, zero requests, and writes
// src/renderer/src/data/eqlegends/factionWikiPicks.json.

import { factionSquash } from './quests/questMarks'

/** One sentence of a faction page that names its best way. */
export interface FactionWikiPick {
  /** the faction page's title, " (Faction)" left off */
  faction: string
  /** the sentence as plain text (no markup), for the hover */
  line: string
  /** the page titles the sentence links, in its order */
  links: string[]
}

const PICK = /\b(fastest|easiest|best|quickest|simplest)\b[^.!?]{0,60}\b(way|method)\b/i
const NO_WAY = /\bno (known )?way\b/i
const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g

/** Wikitext to plain words: links to their labels, bold and italics, struck text and tags gone. */
export function plainWikiText(s: string): string {
  return s
    .replace(/<s>[\s\S]*?<\/s>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(LINK, (_m, page: string, label: string | undefined) => (label ?? page).trim())
    .replace(/'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The `| description =` field of a `{{Factionpage`, or null when the page is no faction page. */
function description(wikitext: string): string | null {
  if (!/\{\{\s*Factionpage/i.test(wikitext)) return null
  const m = /\|\s*description\s*=([\s\S]*?)(?=\n\s*\|\s*[a-z_]+\s*=|\n\}\})/i.exec(wikitext)
  return m === null ? null : m[1]
}

/** The faction's name from its page title: "Clan Runnyeye (Faction)" is Clan Runnyeye. */
export const factionOfPage = (title: string): string => title.replace(/\s*\(faction\)\s*$/i, '').trim()

/** Every sentence of a faction page's description that names its best way, with its links. */
export function factionPicks(title: string, wikitext: string): FactionWikiPick[] {
  const d = description(wikitext)
  if (d === null) return []
  const out: FactionWikiPick[] = []
  for (const raw of d.replace(/<s>[\s\S]*?<\/s>/gi, '').split(/(?<=[.!?])\s+/)) {
    if (!PICK.test(raw) || NO_WAY.test(raw)) continue
    const links = [...raw.matchAll(LINK)].map((m) => m[1].trim())
    if (links.length === 0) continue
    out.push({ faction: factionOfPage(title), line: plainWikiText(raw), links })
  }
  return out
}

/** The wiki's pick among a faction's ways: the first sentence whose link names a way's page or name. */
export function wikiPickFor(picks: readonly FactionWikiPick[], faction: string, way: { page: string; name: string }): FactionWikiPick | undefined {
  const f = factionSquash(faction)
  const names = new Set([way.page, way.name].map((n) => n.trim().toLowerCase()))
  return picks.find((p) => factionSquash(p.faction) === f && p.links.some((l) => names.has(l.toLowerCase())))
}
