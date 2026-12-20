// itemMerchantValue.ts — AN ITEM PAGE'S `|merchant_value` IN COPPER (owner, 2026-12-17: "yes put the wiki merchant
// value"; the Inventory tab's Wiki price column). Pure, no imports.
//
// The field is typed by hand. Census of the item cache (2026-12-17: 1,552 of 38,642 cached pages state it, 227 empty):
//   `3p 1g 4s 3c` 255, `1g 4s 3c` 155, `11.4p` 140, `4s 8c` 127, `2pp` 96, `absolutely nothing` 64, `1s` 53,
//   `23p 8g 1s` 48, `5c` 44, ... `2gp` 12, `4 gold` 11, `83pp+ to vendor.` 9, `~32pp` 15, `326p Max` 16,
//   `1p 0g 3s 7c with 111 Charisma` 12, `About 450pp.` 3, `14p 7g 8s 3c  buyback = 15p 8s 2c` 1,
//   `4.75pp with 75 CHA vs indifferent merchant 4pp 9g 4s best price.` 1, `?p ?g ?s ?c` 3, `None` 2, `0` 6; and a
//   list under a CHA heading, one coin a bullet (`<li> 7 <span ...><b>Platinums</b></span></li><li> 4 ... Golds`).
// So: the FIRST run of coin (a number and a unit, `p`/`pp`/`platinum`, `g`/`gp`/`gold`, `s`/`sp`/`silver`,
// `c`/`cp`/`copper`, a decimal allowed) is the value, and what follows it (`Max`, a CHA note, a buyback, a second
// price) is not read; tags are dropped first. `absolutely nothing`, `None`, `0`, `Unsellable`, `will not buy` and
// `Cannot be sold` are 0. Anything else (`?p ?g`, a CHA note
// with no coin, empty) is no value.

const UNIT: Readonly<Record<string, number>> = { p: 1000, pp: 1000, platinum: 1000, platinums: 1000, g: 100, gp: 100, gold: 100, golds: 100, s: 10, sp: 10, silver: 10, silvers: 10, c: 1, cp: 1, copper: 1, coppers: 1 }

/** One coin: `11.4p`, `2 gold`, `1,350pp`. */
const COIN = /(\d[\d,]*(?:\.\d+)?)\s*(platinums?|golds?|silvers?|coppers?|pp|gp|sp|cp|p|g|s|c)\b/iy
/** What may sit between two coins of one run. */
const BETWEEN = /(?:\s*,\s*|\s+and\s+|\s+)/y
const FIRST_COIN = /\d[\d,]*(?:\.\d+)?\s*(?:platinums?|golds?|silvers?|coppers?|pp|gp|sp|cp|p|g|s|c)\b/i
const NOTHING = /^(?:none|0|nothing)\b|unsellable|absolutely nothing|will not buy|cannot be sold/i

/** The coin at `at` and where it ends, or null. */
function coinAt(text: string, at: number): { copper: number; end: number } | null {
  COIN.lastIndex = at
  const m = COIN.exec(text)
  if (m === null) return null
  return { copper: Number(m[1].replace(/,/g, '')) * UNIT[m[2].toLowerCase()], end: COIN.lastIndex }
}

/** `|merchant_value`'s text → copper, 0 for nothing, undefined when it states no value. */
export function merchantValueCopper(raw: string): number | undefined {
  const text = raw.replace(/<[^>]*>/g, ' ').trim()
  const first = FIRST_COIN.exec(text)
  if (first === null) return NOTHING.test(text) ? 0 : undefined
  let copper = 0
  let at = first.index
  for (let c = coinAt(text, at); c !== null; c = coinAt(text, at)) {
    copper += c.copper
    BETWEEN.lastIndex = c.end
    const gap = BETWEEN.exec(text)
    if (gap === null) break
    at = BETWEEN.lastIndex
  }
  return Math.round(copper)
}
