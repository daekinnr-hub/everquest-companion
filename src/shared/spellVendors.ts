// shared/spellVendors.ts — THE `spellVendors` MODULE'S SHAPE (owner, 2026-12-08, Kunark launch: which level
// 51+ spells are sold and where; "well based on what's at the vendors you can help me do updates"). The engine
// folds it (`spell_vendors.rs`): every spell scroll (`Spell: X`, `Song: X`) or discipline tome (`Tome of X`) the
// player's log shows a merchant quoting (`X told you, 'That'll be ... per Spell: Y.'`) or selling (`You purchased
// 1 Spell: Y from X for ...`), one row per scroll and merchant, with the zone the log last stated, the latest
// price per one (the player's own: faction and Charisma move it) and when. Never chat (owner rule: only his own
// log, the wiki and the game's files count). Pure, relative imports.

import { mobKey } from './mobKey'

export const SPELL_VENDORS_MODULE = 'spellVendors'

/** `spell_vendors.rs SPELL_VENDORS_CAP`: how many (scroll, merchant) pairs are kept. */
export const SPELL_VENDORS_CAP = 5_000

/** One scroll at one merchant, as the log showed it. */
export interface SpellVendorRow {
  /** the scroll as printed: `Spell: Alter Plane: Sky` */
  item: string
  /** the merchant as printed */
  merchant: string
  /** the zone the log last stated before the latest sighting */
  zone?: string
  /** the latest price per one, in copper */
  copper?: number
  quotes: number
  bought: number
  firstAt: number
  lastAt: number
}

/** The `spellVendors` module's published state, first sight first. */
export type SpellVendorsSnap = SpellVendorRow[]

/**
 * Why a row counts as the merchant's standing stock, not a player's resell (owner, 2026-12-08: "sometimes i
 * click on an item and don't realize it's a player sold item into the vendor, so we have to be careful";
 * `spellVendorStock.ts judgeSpellVendors`): seen again on a later visit, bought twice, or the merchant is a
 * known spell vendor of one of the spell's classes. The wiki's own spell page listing the merchant is the
 * fourth reason, read where the page is (`spellSource.ts spellSourceOf`).
 */
export type StockEvidence = 'later visit' | 'bought again' | 'class vendor'

/** A log row with its stock verdict; no `standing` = seen once, may be a player's resell. */
export interface JudgedVendorRow extends SpellVendorRow {
  standing?: StockEvidence
}

function isRow(x: unknown): x is SpellVendorRow {
  if (x === null || typeof x !== 'object') return false
  const r = x as Record<string, unknown>
  return (
    typeof r.item === 'string' &&
    typeof r.merchant === 'string' &&
    typeof r.quotes === 'number' &&
    typeof r.bought === 'number' &&
    typeof r.firstAt === 'number' &&
    typeof r.lastAt === 'number'
  )
}

export function isSpellVendorsSnap(x: unknown): x is SpellVendorsSnap {
  return Array.isArray(x) && x.every(isRow)
}

const pairKey = (r: SpellVendorRow): string => `${r.item.toLowerCase()}\u0000${mobKey(r.merchant)}`

/**
 * `older` then `newer` (an archived log, then a later one or the live log), or null when either is not this
 * module's state. The stretches never overlap, so a pair on both sides sums its counts and spans both times; the
 * zone and the price are the later sighting's. First sight first, capped as the fold caps it.
 */
export function mergeSpellVendors(older: unknown, newer: unknown): SpellVendorsSnap | null {
  if (!isSpellVendorsSnap(older) || !isSpellVendorsSnap(newer)) return null
  const out: SpellVendorRow[] = older.map((r) => ({ ...r }))
  const at = new Map(out.map((r, i) => [pairKey(r), i]))
  for (const n of newer) {
    const i = at.get(pairKey(n))
    if (i === undefined) {
      at.set(pairKey(n), out.length)
      out.push({ ...n })
      continue
    }
    const o = out[i]
    const later = n.lastAt >= o.lastAt ? n : o
    out[i] = {
      ...o,
      zone: later.zone ?? o.zone ?? n.zone,
      copper: later.copper ?? o.copper ?? n.copper,
      quotes: o.quotes + n.quotes,
      bought: o.bought + n.bought,
      firstAt: Math.min(o.firstAt, n.firstAt),
      lastAt: Math.max(o.lastAt, n.lastAt)
    }
    if (out[i].zone === undefined) delete out[i].zone
    if (out[i].copper === undefined) delete out[i].copper
  }
  return out.slice(0, SPELL_VENDORS_CAP)
}

/** `Spell: Alter Plane: Sky` → `Alter Plane: Sky`; `Tome of X` → `X`; anything else → null. */
export function scrollSpellName(item: string): string | null {
  const t = item.trim()
  const m = /^(?:Spell|Song): (.+)$/.exec(t) ?? /^Tome of (.+)$/.exec(t)
  const name = m?.[1]?.trim()
  return name === undefined || name === '' ? null : name
}

/** 36258 → `36p 2g 5s 8c`, the wiki's own short coin style (`ddp`); 0 or less → `free`. */
export function copperText(copper: number): string {
  if (!(copper > 0)) return 'free'
  const p = Math.floor(copper / 1000)
  const g = Math.floor((copper % 1000) / 100)
  const s = Math.floor((copper % 100) / 10)
  const c = copper % 10
  return [p ? `${p}p` : '', g ? `${g}g` : '', s ? `${s}s` : '', c ? `${c}c` : ''].filter(Boolean).join(' ')
}
