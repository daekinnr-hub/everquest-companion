// planner/statCaps.ts — THE GAME'S CAPS THE BEST IN SLOT SHEET READS: the attribute caps, the level cap
// by date and the haste cap by level. Sources: agent/MEASURED.md and eqlwiki's Statistics page.
//
// A CAP IS A VALUE AND A RATE: up to `value` a point counts in full, above it each point counts `over`.
// A hard cap is `over: 0` (owner, 2026-11-25: *"Use hard caps for stats from
// https://eqlwiki.com/Statistics by default"*). The seam for soft caps: a caller that knows the
// character's reincarnations and AA ranks passes its own `StatCaps` (510 plus the bonuses, `over` 0.2).
//
// PURE, no imports (the shared/planner house rule).

/** Up to `value` a point counts in full; above it each point counts `over` (0 = a hard cap). */
export interface StatCap {
  value: number
  over: number
}

/** eqlwiki's Statistics page: the seven attributes hard-cap at 510; AC, HP, mana and resists state no cap. */
export const ATTRIBUTE_HARD_CAP = 510

export type Attribute = 'STR' | 'STA' | 'AGI' | 'DEX' | 'WIS' | 'INT' | 'CHA'

export const ATTRIBUTES: readonly Attribute[] = ['STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA']

export type StatCaps = Readonly<Partial<Record<Attribute, StatCap>>>

/** The default: every attribute hard-capped at 510. */
export const HARD_STAT_CAPS: StatCaps = Object.fromEntries(ATTRIBUTES.map((a) => [a, { value: ATTRIBUTE_HARD_CAP, over: 0 }]))

export function isAttribute(key: string): key is Attribute {
  return (ATTRIBUTES as readonly string[]).includes(key)
}

/**
 * Caps on what WORN items give, buffs and AAs apart, by board chip. Endurance regen 15 (owner,
 * 2026-12-12: *"endurance regen is capped at 15 for worn items"*). Mana regen and HP regen have classic
 * numbers only (agent/MEASURED.md), not confirmed in Legends, so they are not held to one.
 */
export const WORN_CAPS: Readonly<Partial<Record<'END_REGEN', StatCap>>> = { END_REGEN: { value: 15, over: 0 } }

/** How much of `total` counts under the cap: all of it up to `value`, then `over` per point above. */
export function countedAmount(total: number, cap: StatCap | undefined): number {
  if (cap === undefined || total <= cap.value) return total
  return cap.value + (total - cap.value) * cap.over
}

/**
 * Rulers of Kunark opens at THIS INSTANT, the start of the launch downtime: 2026-12-08 06:00 PST, which
 * is 14:00 UTC (month is 0-based). The level cap goes from 50 to 55. The official notice: "Servers will
 * come down Tuesday, December 8, 2026 at 6:00 AM PT. Estimated Duration is 5 hours." The owner,
 * 2026-12-07: "make the flag change from midnight to the START time of the upgrade/outage. so at the
 * start time of the outage forward we assume kunark settings" (it replaced local midnight). One moment
 * for every player, whatever the PC's zone: 06:00 in Los Angeles, 09:00 in New York, 14:00 in London,
 * 01:00 Dec 9 in Sydney. A log line's stamp is local wall clock with no zone; it is compared after it is
 * read into epoch ms in the PC's own zone (`spellKey.parseEqTimestamp`, the engine's parser clock), so
 * that compare is the same instant too. The engine's copy: `KUNARK_LAUNCH_MS` in
 * engine/crates/fold/src/epoch.rs. Change both together.
 */
export const KUNARK_LAUNCH = new Date(Date.UTC(2026, 11, 8, 14, 0, 0))

/**
 * THE KUNARK CAPS ARE THE GAME (owner, 2026-12-08, after launch: "no more feature flag around today's date").
 * Rulers of Kunark is live, so the caps today are constants: level 55, +11, rank XI. `KUNARK_LAUNCH` above
 * stays for HISTORY only: a log line's own date (a ding at the cap before launch was 50, `levelCapOn`), never
 * today's clock.
 */
export const LEVEL_CAP = 55

/** The highest item tier: +11. The step from +10 to +11 is not bought with merge exp (copies, motes): it takes
 *  the item Kunark raids hand out weekly (sources.md, Producer's Letter). */
export const ITEM_TIER_CAP = 11

/** The highest spell and discipline rank: XI (the 2026-12-08 notes: "+11 Spells, Disciplines and Gear are now
 *  available"). Like gear, motes stop at X (`spellUpgrade.SPELL_MOTE_MAX_RANK`). */
export const SPELL_RANK_CAP = 11

/** The level cap ON A LOG LINE'S OWN DATE (history, not a flag): 50 before the Kunark launch, 55 from it. A
 *  ding or a reincarnation in an archived log is judged by the cap of its day (owner, 2026-11-25: *"Characters
 *  should be level 50 at most"* was the rule then). */
export function levelCapOn(at: Date | number): number {
  return (typeof at === 'number' ? at : at.getTime()) >= KUNARK_LAUNCH.getTime() ? LEVEL_CAP : 50
}

/** Was a log line at `at` (epoch ms) written after the Kunark launch? History only (a crawl recounted at
 *  launch keeps its two sides apart, `crawlKills.ts`); never asked of today's clock. */
export function afterKunarkLaunch(at: number): boolean {
  return at >= KUNARK_LAUNCH.getTime()
}

/** The total haste cap at a level: level + 25 up to 50, 85 at 51-59, 100 from 60 (agent/MEASURED.md). */
export function hasteCapAt(level: number): number {
  if (level >= 60) return 100
  return level > 50 ? 85 : level + 25
}

/** The item haste that can still count: the level's cap less the spell haste the character reliably has, never below 0. */
export function itemHasteRoom(level: number, spellHaste: number): number {
  return Math.max(0, hasteCapAt(level) - Math.max(0, spellHaste))
}

/** Every attribute at one cap: the reincarnation soft cap (shared/reincarnationCap.ts), or the hard default. */
export function attributeCaps(cap: StatCap): StatCaps {
  return Object.fromEntries(ATTRIBUTES.map((a) => [a, { value: cap.value, over: cap.over }]))
}
