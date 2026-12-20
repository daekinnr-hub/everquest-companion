// itemSoldByParse.ts — who sells an item, off its page's `|soldby` (PURE; the item parser,
// itemLookupParse.ts, and the quest pack's extract, scripts/sources/questItemWhere.ts, both read it).
//
// `|soldby`, read on the item cache (2026-12-07, every cached revision): 1,305 pages fill it, nearly
// all with one table of rows in one of two templates, the same four cells each:
//
//   {{ItemWhereTable|
//   {{ItemWhereRow   | [[Freeport|East Freeport]] | [[Henna Treghost]] |  | (-246, -874) }}
//   {{ItemWhereRowVel| [[Thurgadin]]              | [[Karey]]          |  | (-38, 84)  }}
//   }}
//
//   ItemWhereRow     12,341 rows; ItemWhereRowVel 941 (Thurgadin, Skyshrine, Icewell Keep, Stonebrunt,
//   Kael Drakkel, Crystal Caverns, Iceclad, Cobalt Scar, and one row each in East Cabilis, Western
//   Karana and Chardok). No other row template appears in the cache.
//
// zone (a piped link's label is what the page calls it), vendor, an area note, the position in /loc
// order. No price is stated. `Vel` marks the row Velious-era (`velious`); the era rule that reads it
// is shared/tradeskillSellers.ts. A struck row (`<s>[[Zok Rurpp]]</s>`: the merchant no longer sells
// it) is no seller. A bare `* [[Vendor]]` bullet is read too, under the zone an unbulleted link line above it
// names (18 pages, 2026-12-16: `[[Rathe Mountains]]` then `* [[Stablehand Fleeb]]`, mostly drums); the few prose
// lines (`Zatok in Grobb at Gunthak's Belch - Loc: 154, -280`) are not.

import type { ItemSoldBy } from '../shared/types'
import { display, linksIn, locIn, normalizeLine, tokenize } from '../shared/wikiLine'
import { zoneEntryFromCatalog } from '../shared/zones'

const ROW_RE = /\{\{\s*(ItemWhereRow\w*)\s*\|([^{}]*)\}\}/gi
const LINK_LINE_RE = /^\s*(\*?)\s*\[\[[^\]]+\]\]\s*$/
const STRUCK_RE = /<s>[\s\S]*?<\/s>/gi

function rowOf(template: string, body: string): ItemSoldBy | undefined {
  const tok = tokenize(body.replace(STRUCK_RE, ' ').replace(/\s+/g, ' '))
  const [zoneCell = '', vendorCell = '', areaCell = '', locCell = ''] = tok.t.split('|').map((c) => c.trim())
  const vendor = linksIn(vendorCell, tok.links)[0]?.target ?? display(vendorCell, tok.links)
  if (!vendor) return undefined
  const row: ItemSoldBy = { vendor }
  const zone = display(zoneCell, tok.links)
  if (zone) row.zone = zone
  const area = display(areaCell, tok.links)
  if (area) row.area = area
  const loc = locIn(locCell)
  if (loc) row.loc = loc
  if (/vel$/i.test(template)) row.velious = true
  return row
}

/**
 * The merchants written as lines of one link. An unbulleted link with bullets under it is their zone, and so is one
 * that names a zone, bullets or not: a zone sells nothing. Any other text ends the zone it stood under.
 */
function listedRows(block: string): ItemSoldBy[] {
  const out: ItemSoldBy[] = []
  const lines = block.split('\n').filter((line) => line.trim() !== '')
  let zone: string | undefined
  for (const [i, line] of lines.entries()) {
    const bullet = LINK_LINE_RE.exec(line)?.[1]
    const link = bullet === undefined ? undefined : tokenize(normalizeLine(line)).links.at(0)
    const heads = bullet === '' && LINK_LINE_RE.exec(lines[i + 1] ?? '')?.[1] === '*'
    if (link === undefined) zone = undefined
    else if (heads || zoneEntryFromCatalog(link.target) !== null) zone = link.label
    else out.push({ vendor: link.target, ...(bullet === '' || zone === undefined ? {} : { zone }) })
  }
  return out
}

/** The vendors a `|soldby` block lists, in page order, each (vendor, zone) once. */
export function parseSoldBy(block: string): ItemSoldBy[] {
  const out: ItemSoldBy[] = []
  const seen = new Set<string>()
  const add = (row: ItemSoldBy | undefined): void => {
    const key = `${row?.vendor ?? ''}\n${row?.zone ?? ''}`.toLowerCase()
    if (!row || seen.has(key)) return
    seen.add(key)
    out.push(row)
  }
  for (const m of block.matchAll(ROW_RE)) add(rowOf(m[1], m[2]))
  for (const row of listedRows(block)) add(row)
  return out
}
