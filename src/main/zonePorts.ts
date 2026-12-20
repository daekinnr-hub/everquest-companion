// zonePorts.ts — EVERY WAY A PORT LANDS YOU IN A ZONE, derived from the two committed corpora.
//
// The other half of the owner's ask (kaltinril 2026-09-11: *"show the closest druid, wizard, boat,
// or item port"*). `shared/zoneTravel.ts` answers what the MAP says you can walk or sail to; this
// answers which zones a PORT reaches, and the surface joins the two.
//
// ── THREE WITNESSES, ALL ALREADY HERE ─────────────────────────────────────────────────────────
//
//   DRUID AND WIZARD SPELLS. `spells.json` states the destination in the effect line itself -
//   `Teleport to 478,1427,-48 in commons` - and the class and level in `classes`
//   (`* Druid - Level 29`). 152 port effects in the corpus (see DESTINATION); the ones that matter are the
//   player-castable ones.
//
//   ITEM PORTS, which the owner named specifically ("the cazic thule potion port"). An item's
//   CLICK effect is a spell by name - `10 dose potion of the bone field` clicks `Field of Bone
//   Port` - so the item table joins straight onto the spell table above and needs no rule of its
//   own. This is the same join `GearRow.effects` already makes for every other click.
//
//   THE BOATS ARE NOT HERE. They are stated by the map files and belong to `zoneTravel.ts`, which
//   is the honest split: a boat is a seam you walk onto, not a spell anybody casts.
//
// ── WHAT IS DELIBERATELY EXCLUDED ─────────────────────────────────────────────────────────────
//
// NPC-ONLY SPELLS AS CASTS. `BurningTouch2` teleports to `burningwood` and its class line reads
// "This spell is cast by NPCs only" - it is a mob's ability, not travel, and offering it as a cast
// would be a lie about what the player can do. The same class line sits on every PORT POTION's spell
// (`Field of Bone Port`, `Frost Port`, `Swamp Port`, `Thurgadin Gate`; measured 2026-12-04), so such
// a spell is kept for the item join and never offered as a cast: an item that clicks it is a real
// port, and a spell no item clicks (BurningTouch2) still contributes nothing.
//
// EVACUATES AND GATES THAT NAME NO ZONE. A spell whose effect states no destination states no
// destination (law 1); `Gate` sends you to your bind point, which is a fact about the player and
// not about any zone, so no row here can carry it.
//
// Derived ONCE and memoized, the `levelUnlocks.ts` arrangement: the corpora are committed and
// cannot change while the app runs, so there is no invalidation to get wrong.

import spellsJson from './data/spells.json'
import { applySpellRemovals } from './data/spellRemovals'
// The corpus is a file read on first use, not an inlined import (data/corpusFiles.ts).
import { readCorpus } from './data/corpusFiles'
import { resolveZone, type MapSpot, type PortVia, type ZonePort } from '../shared/zoneTravel'
import { spellNameVariants } from '../shared/spellRenames'
// The scrape's own row type, rather than a local restatement of it: this module reads four of its
// fields and a private interface would be a second place to keep them right.
import type { SpellEntry } from '../shared/buffTypes'
import type { SpellResistTable } from '../shared/resistTypes'
import { spellCanonKey } from '../shared/spellKey'
import type { ZoneShort } from '../shared/maps'
import { currentEra, eraBadgeOverrides, type Era } from '../shared/planner/era'
import { normalizeClasses } from '../shared/planner/normalize'
import { CLASS_ABBRS } from '../shared/classCombo'

/**
 * `Teleport to 478,1427,-48 in commons` and `Teleport to in Cazic Thule` — coords optional — and
 * the three other ways the wiki states a zone port (owner report 2026-09-12: The Feerrott showed no
 * druid port, while the game offers Ring of Feerrott). Census of the corpus: 50 `Teleport to`,
 * 42 `Teleport group to` (every druid ring and circle), 34 `Translocate to`, 15 `Evacuate to`,
 * 11 `Evacuate group to`. All five land you in a named zone; only the first was being read. The
 * in-zone evacs (`Teleports your group to a safe location`) name no zone and stay out.
 *
 * THE TRAILING PERIOD IS OPTIONAL because the corpus is inconsistent about it: `Alter Plane:
 * Hate` states `in Plane of Hate.` and its twin `Alter Plane: Sky` states `in Plane of Air`
 * (owner report 2026-09-23: the Plane of Hate showed no port, while a level-46 wizard has one).
 *
 * THE COORDINATES MAY SIT IN PARENTHESES: `Combine Gate` states `to (3047,9658,1052) in Dreadlands`,
 * the one row that does, and the wizard's level-24 port to the Dreadlands was dropped (2026-11-19).
 */
const DESTINATION = /^(?:Teleport|Translocate|Evacuate)(?: group)? to (?:\(?([-0-9., ]+)\)? )?in (.+?)\.?$/i

/**
 * `Teleport target: dreadlands` — a fifth spelling, a lower-case zone stem and no coordinates: `Zephyr: Combines`
 * (Druid 40, to The Dreadlands) states its landing only this way and was dropped (audit 2026-12-16). Its two other
 * rows (`Decession`, `Egress I`) say `same`, which names no zone, and `resolveZone` turns them away.
 */
const TARGET = /^Teleport target:\s*(.+?)\.?$/i

/** The coordinates (when stated) and the zone, as the effect line states them, or null. */
function statedLanding(effect: string): { coords: string | undefined; zone: string } | null {
  const full = DESTINATION.exec(effect)
  if (full !== null) return { coords: full[1], zone: full[2].trim() }
  const target = TARGET.exec(effect)
  return target === null ? null : { coords: undefined, zone: target[1].trim() }
}

/**
 * WHERE THE PORT LANDS, ON THE ZONE'S MAP. The effect's three numbers are a `/loc` (north-south, east-west, height),
 * so the map spot is `mapGeometry.mapFromLoc`'s negation: x = -second, y = -first. Measured 2026-12-16 against the
 * owner's map files: read that way every port checked lands inside its own zone's drawn extent (Combine Gate
 * 3047,9658 -> -9658,-3047 in the Dreadlands' x -10326..6193, y -3528..2931; commons 478,1427 -> -1427,-478 in
 * x -4239..1742, y -1206..1186; both Skyfire ports), and read the other way round two of them fall outside.
 */
export function landingSpot(coords: string | undefined): MapSpot | undefined {
  if (coords === undefined) return undefined
  const n = coords.split(',').map((t) => Number(t.trim()))
  if (n.length < 2 || !Number.isFinite(n[0]) || !Number.isFinite(n[1])) return undefined
  return { x: -n[1], y: -n[0] }
}

/** `* Druid - Level 29` — the only two classes that carry travel, and the level it opens at. */
const CASTER = /\b(Druid|Wizard)\b[^0-9]*?Level\s*(\d+)/i

/** A mob's ability is not travel. Measured: the corpus states this verbatim on the NPC rows. */
const NPC_ONLY = /cast by NPCs only/i

/** The destination a teleport effect states, folded onto the catalog, or null. */
function destinationOf(spell: SpellEntry): { zone: ZoneShort; zoneName: string; at?: MapSpot } | null {
  for (const effect of spell.effects ?? []) {
    const stated = statedLanding(effect)
    if (stated === null) continue
    // The corpus spells destinations both ways - the stem `commons` and the display name
    // `Cazic Thule` - and `resolveZone` is the one door that takes either.
    const entry = resolveZone(stated.zone)
    if (entry === null) continue
    const at = landingSpot(stated.coords)
    return { zone: entry.short, zoneName: entry.name, ...(at === undefined ? {} : { at }) }
  }
  return null
}

/**
 * Every spell row the corpus holds, THROUGH THE REMOVALS SEAM.
 *
 * A removal states that no player in EQ Legends can learn the spell, and this module's whole
 * output is a list of casts to offer the player - so it is squarely what the seam governs. The
 * exemptions beside it (`effectIndex`, `wornFocusIndex`) are the opposite case and say so: they
 * DESCRIBE an item's effect line rather than offering anybody a cast. `tests/spellRemovals.test.mts`
 * is the guard that caught this the first time it was written without the seam.
 */
function spellRows(): SpellEntry[] {
  const file = spellsJson as unknown as { spells?: SpellEntry[] }
  return applySpellRemovals(file.spells ?? []).spells
}

/**
 * Click spells the wiki has no page for, with the landing the client's own `spells_us.txt` states (SPA 83 and its three
 * 146 rows: the order the wiki's effect line has them in, checked on Field of Bone Port, 1322). Overthere is id 1199, the
 * click of Courier`s Potion (owner, 2026-12-17, with two in his bag: "why doesn't it show the potion that ports to OT?").
 * The scan of that day, every item click whose client spell teleports, found no other one missing.
 */
const CLIENT_LANDINGS: readonly SpellEntry[] = [{ name: 'Overthere', targetType: 'Self', effects: ['Teleport to 2675,3394,-131 in overthere'] } as SpellEntry]

/** The castable ports, keyed by spell name so the item join below can reach them. */
function castablePorts(): Map<string, ZonePort> {
  const out = new Map<string, ZonePort>()
  // the wiki's own page, once there is one, is read last and wins
  for (const spell of [...CLIENT_LANDINGS, ...spellRows()]) {
    const name = spell.name
    if (name === undefined) continue
    const where = destinationOf(spell)
    if (where === null) continue
    const caster = NPC_ONLY.test(spell.classes ?? '') ? null : CASTER.exec(spell.classes ?? '')
    const group = /group/i.test(spell.targetType ?? '')
    if (caster === null) {
      // A destination with no player class line is the ITEM half's spell: kept under its name so
      // the item table can find it, and never offered as something anybody can cast.
      out.set(name.toLowerCase(), { ...where, via: 'item', spell: name, group })
      continue
    }
    const via: PortVia = caster[1].toLowerCase() === 'druid' ? 'druid' : 'wizard'
    out.set(name.toLowerCase(), { ...where, via, spell: name, level: Number(caster[2]), group })
  }
  return out
}

interface RawItemEffect {
  kind?: string
  name?: string
  /** the click's `at Level 45` */
  reqLevel?: number
}

interface RawItem {
  page?: string
  eraTag?: string
  statsBlock?: string
  stats?: { effects?: RawItemEffect[]; classes?: string[] }
}

/**
 * The click's spell name as the join needs it. The wiki writes a click cast at a fixed level with the
 * level after the name (`Cazic Gate  as Level 35` on Lizard Blood Potion, `Gate  as Level 10` on Vial
 * of Swirling Smoke; measured 2026-12-04), and the suffix is not part of the spell's name.
 */
export function clickSpellName(name: string): string {
  return name.replace(/\s+(?:as|at) Level \d+$/i, '').trim()
}

/**
 * A CONSUMABLE: the item is used up (`EXPENDABLE Charges: 10` in the item window, every port potion and
 * vial; measured 2026-12-04). A charged item that is not expendable (Crazy Cleric Greaves, 3 charges)
 * is a clickable: the stats block is the item window's own text, so the word is the game's.
 */
const EXPENDABLE = /\bEXPENDABLE\b/

/**
 * WHO MAY CLICK THE ITEM: a class on its `Class:` list, worn or from the bags, at the click's Req Level (owner,
 * 2026-12-14, Tolan's Darkwood Breastplate in game: Class: RNG, Required Level: 45, the name in red for his
 * WAR/MNK/SHM; 2026-12-15: "no you have to be that class to use it, they 'could' change loadout and then click
 * it I suppose"). So `Any Slot` and `Can Equip` clicks are class-limited as `Must Equip` ones are, and the
 * bracket is not read. The class list only when it narrows (16 classes = anyone).
 */
function itemRule(entry: RawItem, effect: RawItemEffect): Pick<ZonePort, 'classes' | 'reqLevel'> {
  const classes = normalizeClasses(entry.stats?.classes)
  return {
    ...(classes.length > 0 && classes.length < CLASS_ABBRS.length ? { classes } : {}),
    ...(effect.reqLevel === undefined ? {} : { reqLevel: effect.reqLevel })
  }
}

/**
 * ITEM PORTS: every item whose CLICK effect is one of the spells above.
 *
 * The item corpus is the witness for WHICH item, the spell corpus for WHERE IT GOES, and neither
 * has to know about the other — the click's name is the join. An item clicking a spell nothing
 * states a destination for contributes nothing, which is the ordinary case for the hundreds of
 * other clicks in the corpus.
 */
function itemPorts(castable: ReadonlyMap<string, ZonePort>): ZonePort[] {
  const out: ZonePort[] = []
  const seen = new Set<string>()
  const items = (readCorpus('items') as { items: Record<string, RawItem> }).items
  for (const [key, entry] of Object.entries(items)) {
    for (const effect of entry.stats?.effects ?? []) {
      if (effect.kind !== 'click' || effect.name === undefined) continue
      const spell = clickSpellName(effect.name)
      const port = castable.get(spell.toLowerCase())
      if (port === undefined) continue
      // One row per (item, destination): the dose variants of a potion are different items and the
      // reader wants the one he owns named, but the same item twice is noise.
      const dedupe = `${key}|${port.zone}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
      // The PAGE TITLE, not the corpus key: the key is lowercased for joining and the reader
      // wants the item's own name, which is also what `KnownItemTooltip` looks itself up by.
      out.push({
        ...port,
        via: 'item',
        spell,
        item: entry.page ?? key,
        level: undefined,
        ...(EXPENDABLE.test(entry.statsBlock ?? '') ? { consumable: true } : {}),
        ...(entry.eraTag === undefined ? {} : { eraTag: entry.eraTag }),
        ...itemRule(entry, effect)
      })
    }
  }
  return out
}

let CACHE: ZonePort[] | null = null

/**
 * EVERY PORT THE TWO CORPORA STATE, computed once.
 *
 * The `item` rows of `castablePorts` are dropped from the result: a port spell with no player
 * class line is only reachable through the item that clicks it, and `itemPorts` has already
 * emitted a row per such item. Keeping the bare spell too would offer the reader a cast he cannot
 * make.
 */
export function zonePorts(): ZonePort[] {
  if (CACHE !== null) return CACHE
  const castable = castablePorts()
  const out: ZonePort[] = []
  for (const port of castable.values()) if (port.via !== 'item') out.push(port)
  for (const port of itemPorts(castable)) out.push(port)
  CACHE = out
  return out
}

/**
 * ONLY WHAT THIS CLIENT CAN CAST (owner ruling 2026-09-12: "we don't want things that do not
 * relate to EQL"). The wiki keeps a classic-EverQuest page beside the Legends page for a spell
 * Legends renamed - `Cazic Gate` 24 beside `Cazic Temple Gate` 23, `Translocate: Cazic` beside
 * `Translocate: Cazic Temple`, both 44 - and the table read off the wiki listed both, so the
 * wizard chip to Cazic-Thule read six levels for three spells. The client's own spell file is the
 * authority on what exists: with the table loaded, a port whose spell it does not carry is not
 * offered. With no table (no install on this machine) nothing is dropped, because nothing can be
 * checked. The key is `spellCanonKey`, the same fold the icon lookup uses.
 *
 * AN ITEM PORT PASSES ON THE ITEM, NOT ON THE SPELL'S NAME. The wiki's item pages name a click by
 * the classic spell (Crazy Cleric Greaves: "Ring of Misty") while the client calls the spell
 * "Ring of Misty Thicket"; every one of the 16 item ports failed the name check on the owner's
 * install, and the items are real. What an item port claims is that clicking the item lands you
 * somewhere, which is true of the item whatever the wiki called its spell.
 */
export function portsInClient(ports: readonly ZonePort[], table: SpellResistTable | null): ZonePort[] {
  if (table === null) return [...ports]
  const out: ZonePort[] = []
  for (const p of ports) {
    if (p.via === 'item' || table[spellCanonKey(p.spell)] !== undefined) {
      out.push(p)
      continue
    }
    // A RENAMED SPELL IS THE SAME SPELL (owner, 2026-12-16, Chardok's Closest port listed only the Dreadlands): the
    // patched client calls Wind of the North `Circle of Skyfire Mountains` and Tishan's Relocation `Skyfire Mountains
    // Portal`, the corpus keeps the old names, and the name check dropped every Skyfire and Emerald Jungle port. The
    // game's own renames (`shared/spellRenames.ts`) are tried; the port keeps the corpus name for its card and
    // carries the client's as `gameName`.
    const renamed = spellNameVariants(p.spell).find((n) => n !== p.spell && table[spellCanonKey(n)] !== undefined)
    if (renamed !== undefined) out.push({ ...p, gameName: renamed })
  }
  return out
}

/**
 * NOT BEFORE ITS EXPANSION (owner 2026-10-17: out-of-era wiki content is never offered as if it were in
 * the game). An item port whose item page wears an out-of-era banner for an expansion not yet in play
 * is dropped, by the app's one banner rule (`eraBadgeOverrides`, the quests' rule): Tolan's Darkwood
 * Breastplate (Kunark), the Velious-banner greaves that click Ring of Misty and Circle of Misty, and
 * Emerald Cloak of the Faydark (Luclin; measured 2026-12-04: 16 of 31 item ports wait). A landing out
 * of era is the zone rules' business. Run per ask, not in the memoized table: the era flips on its date
 * while the app runs.
 */
export function portsInEra(ports: readonly ZonePort[], era: Era = currentEra()): ZonePort[] {
  return ports.filter((p) => !eraBadgeOverrides(p.eraTag, era))
}

/** The ports that land in one zone, cheapest caster level first, items last. */
export function portsTo(zone: ZoneShort): ZonePort[] {
  return zonePorts()
    .filter((p) => p.zone === zone)
    .sort((a, b) => (a.level ?? 99) - (b.level ?? 99))
}
