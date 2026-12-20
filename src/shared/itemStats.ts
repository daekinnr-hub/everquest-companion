// itemStats.ts — the EQ item WINDOW model: raw stat-block text → structured fields.
//
// Shared main↔renderer (pure, zero deps) because BOTH sides hold stat-block text:
//   - main: the wiki `{{Itempage}} |statsblock` (see itemLookupParse.ts), and
//   - renderer: the posky scrape's `PoskyItem.stats` (scraped from the same pages'
//     rendered HTML), which the hover tooltip renders with no main round-trip.
// One parser so both surfaces draw the SAME game-style window.
//
// The stat block is the in-game item window's text, verbatim. Real samples (fetched
// from eqlwiki.com, 2026-08-02) that this parser is written against:
//
//   Red Dragonscale Armor        Djarn's Amethyst Ring       Skycleaver
//   ---------------------        ---------------------       ----------
//   MAGIC ITEM                   MAGIC ITEM  LORE ITEM       Lore Equipped, No Trade
//   Slot: CHEST                  Slot: FINGER                Slot: PRIMARY
//   AC: 21                       AGI: +9  HP: +80            Class: BER
//   STR: +20                     WT: 0.1  Size: TINY         Race: ALL
//   SV FIRE: +10  SV MAGIC: +10  Class: ALL                  Skill: 2H Slashing  Atk Delay: 35
//   WT: 2.5  Size: LARGE         Race: ALL                   DMG: 30  Dmg Bon: 24
//   Class: WAR PAL RNG SHD ...   (|focus_effect = Spell      STA: +5  DEX: +10
//   Race: ALL                     Haste II)                  SV DISEASE: +5
//                                                            WT: 8.0  Size: GIANT
//                                                            Combat Effect: Haste (Req Level 30)
//
// Line grammar (all observed): a line is a sequence of `Key: value` pairs separated by
// whitespace (`WIS: +9  INT: +9 SV POISON: +1` — sometimes only ONE space, and
// `Skill: Hand to Hand Atk Delay: 24` has no separator at all). So values are scanned
// to the next KNOWN key rather than split on whitespace. A line with no known key is a
// FLAGS line (`NO TRADE MAGIC ITEM  LORE ITEM`, `Lore Equipped, Attunable`).
//
// LAW 1 (never invent): anything not recognized is preserved verbatim in `extras` and
// rendered as-is — never dropped, never guessed at. Absent fields stay `undefined`
// (unknown), which the UI renders as "no row", NOT as an empty/zero row.

// ---- types --------------------------------------------------------------------

/** Which exaltation/effect socket an effect line belongs to (see itemLookupParse.ts). */
import { foldItemSpelling } from './itemNameSpelling'

export type ItemEffectKind = 'combat' | 'focus' | 'click' | 'worn' | 'proc' | 'effect'

export interface ItemEffect {
  kind: ItemEffectKind
  /** spell/effect name, wiki markup stripped */
  name: string
  /** the parenthetical as written ("Combat, Casting Time: Instant", "Must Equip", "Worn") */
  detail?: string
  /** level requirement, from `(Req Level N)` or `at Level N` */
  reqLevel?: number
}

/** A `KEY: value` stat pair, key normalized upper-case, value verbatim ("+20", "36%"). */
export interface ItemStat {
  key: string
  value: string
  /**
   * Of `value`, the part an Amplification Exaltation adds (itemUpgrade.ts `amplification`): set only on an
   * amplified +11. `value` is the whole number, so every sum reads it as is; the item window draws an
   * attribute's part apart, as the game's yellow `+N` (`amplifiedApart`).
   */
  amplified?: number
}

/**
 * An exaltation SOCKET as the item window lists it. Only ever populated from text that
 * actually says so (`Slot: Ornamentation: empty`) — we never synthesize socket rows for
 * an item whose sockets we haven't observed.
 */
export interface ItemExaltationSlot {
  type: string
  /** socket contents; undefined = the source didn't say (unknown ≠ empty) */
  content?: string
  /** true only when the source explicitly said "empty" */
  empty?: boolean
}

export interface ItemStatBlock {
  /** "No Trade", "Lore Item", "Magic Item", … display-cased, source order */
  flags: string[]
  /** equip slot as written ("CHEST", "PRIMARY SECONDARY") */
  slot?: string
  /** usable classes ("ALL" collapses to `['ALL']`) */
  classes?: string[]
  races?: string[]
  skill?: string
  atkDelay?: number
  dmg?: number
  dmgBonus?: number
  backstab?: number
  ac?: number
  weight?: string
  size?: string
  range?: string
  /** everything else in `KEY: value` form, source order (STR/HP/MANA/Haste/…) */
  stats: ItemStat[]
  /** the SV * subset, split out because the game window right-aligns them */
  saves: ItemStat[]
  effects: ItemEffect[]
  exaltationSlots: ItemExaltationSlot[]
  /** recognized-but-unmodeled lines, verbatim (rendered as-is; never dropped) */
  extras: string[]
  /**
   * This item's penalties GROW with the upgrade tier, the way its bonuses do, where older items' penalties
   * shrink toward 0 (`itemUpgrade.ts` PENALTIES: new since the Kunark launch). Never parsed and never stored: set
   * (`withPenaltyRule`) where a block meets its item, so items.json holds no conclusion of ours.
   */
  penaltiesGrow?: true
  /**
   * This item can never be leveled up (shared/itemNotUpgradeable.ts: the owner's ruling, 2026-12-13). Set where a
   * block meets its item, never stored; `scaleStatBlock` returns it at base numbers at any state.
   */
  notUpgradeable?: true
}

// ---- key tables ---------------------------------------------------------------

const SAVE_KEYS = [
  'SV FIRE', 'SV COLD', 'SV MAGIC', 'SV DISEASE', 'SV POISON',
  'SV VOID', 'SV CORRUPTION', 'SV CHROMATIC', 'SV PRISMATIC', 'SV ALL'
]

const EFFECT_KEYS = ['Combat Effect', 'Click Effect', 'Worn Effect', 'Proc Effect', 'Focus Effect', 'Effect']

const STRUCT_KEYS = [
  'Slot', 'Class', 'Race', 'Skill', 'Atk Delay', 'Delay', 'DMG', 'Dmg Bon', 'Damage Bonus',
  // Third spelling, first seen on the 2026-08-18 Mistmoore-rework pages ("Atk Delay: 28 DMG
  // Bonus: 13" — Cherista's Fangs, Rod of Understanding) and already in posky.json's Skycleaver.
  'Dmg Bonus',
  'BACKSTAB', 'Backstab', 'WT', 'Weight', 'Size', 'Range', 'AC'
]

/**
 * ELEMENTAL DAMAGE IS ITS OWN LINE, NOT THE WEAPON'S DAMAGE. `DMG: 11 Fire DMG: 3` is two facts,
 * and with no key for the second the bare `DMG` matched twice and the 3 overwrote the 11: Mithril
 * Champion Arrows read DMG 3, so the +7 the owner held (Base Dmg 18, Fire Dmg 3) was predicted at
 * 5 (owner report, 2026-09-26). Fire, Cold and Poison are the three the corpus states, on seven
 * pages; Magic and Disease are the game's other two elements, named so they cannot do the same.
 */
const ELEMENTAL_DMG_KEYS = ['Fire DMG', 'Cold DMG', 'Poison DMG', 'Magic DMG', 'Disease DMG']
// `Bane DMG: [[Shissar]] +6` overwrote DMG the same way (Greenmist 18 read 6; four pages). It is
// no element, but it is kept and repaired the same way.
const BANE_DMG_KEY = 'Bane DMG'
const ELEMENTAL_DMG_LINE = /\b(?:Fire|Cold|Poison|Magic|Disease|Bane) DMG\s*:/i

/**
 * A STORED parse, repaired against the block it was parsed from.
 *
 * `items.json` stores each page's parse as the scraper made it, so the rows scraped before the
 * keys above existed still carry the overwritten damage. The file is rewritten wholesale by a
 * scrape and nothing concluded here may live in it, so the repair is made at LOAD: a block that
 * states an elemental line is parsed again and its damage and stat rows taken from that reading.
 * Every other row is returned as it was stored, untouched and unparsed.
 */
export function repairElementalDamage(stored: ItemStatBlock, statsBlock: string | undefined): ItemStatBlock {
  if (statsBlock === undefined || !ELEMENTAL_DMG_LINE.test(statsBlock)) return stored
  const fresh = parseStatsBlock(statsBlock)
  const elemental = fresh.stats.filter((s) => ELEMENTAL_DMG_LINE.test(`${s.key}:`))
  const kept = stored.stats.filter((s) => !ELEMENTAL_DMG_LINE.test(`${s.key}:`))
  return { ...stored, ...(fresh.dmg === undefined ? {} : { dmg: fresh.dmg }), stats: [...kept, ...elemental] }
}

/**
 * A KEY THE SCANNER LACKED is swallowed into its neighbour's value or left as a stray extra:
 * `HP Regen: 2 Mana Regen: 2 End Regen: 2` was stored as REGEN, MANA REGEN "2 End", REGEN and an
 * `HP` extra (Talisman of Kejaar Kerrath, owner report 2026-10-11), `HP: +125 ENDUR: +100` as one
 * HP row. Five committed pages state one of these four keys; the parser fix lives with the scraper
 * fixes, and this repairs the stored rows at load the way `repairElementalDamage` does: the line's
 * rows as stored (the bare REGEN, every key the line states, swallowed value or not) are replaced
 * in place by the pairs the line states, and the stray key word leaves the extras. By SHAPE, not by
 * re-parsing: the stored rows stay stale until a re-derive, whichever parser is loaded.
 */
const WRAPPED_KEY_LINE = /\b(?:HP|End|Endurance) Regen\s*:|\bENDUR\s*:/i
const WRAPPED_LINE_PAIRS =
  /(?:^|\s)((?:HP|Mana|End|Endurance) Regen|ENDUR|STR|STA|AGI|DEX|WIS|INT|CHA|HP|MANA|END)\s*:\s*([+-]?\d+%?)/gi
const STRAY_KEY_WORD = /^(?:HP|End|Endurance)$/i

export function repairWrappedStatKeys(stored: ItemStatBlock, statsBlock: string | undefined): ItemStatBlock {
  if (statsBlock === undefined || !WRAPPED_KEY_LINE.test(statsBlock)) return stored
  const lines = stripWikiMarkup(statsBlock).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim())
  let out = stored
  for (const line of lines.filter((l) => WRAPPED_KEY_LINE.test(l))) {
    const fresh = [...line.matchAll(WRAPPED_LINE_PAIRS)].map((m) => ({ key: m[1].toUpperCase(), value: m[2] }))
    const gone = (row: ItemStat): boolean => row.key === 'REGEN' || fresh.some((f) => f.key === row.key)
    const at = out.stats.findIndex(gone)
    const stats = out.stats.filter((row) => !gone(row))
    stats.splice(at < 0 ? stats.length : at, 0, ...fresh)
    out = { ...out, stats, extras: out.extras.filter((e) => !STRAY_KEY_WORD.test(e)) }
  }
  return out
}

/**
 * A wiki page's BACKSTAB the page text never states (owner, 2026-11-01). `Template:Itembox` draws
 * `BACKSTAB: <DMG>` under the DMG line when the statsblock holds `Skill: Piercing`, `DMG:` and no
 * `BACKSTAB:`, and its Class line holds `ROG` or `ALL` (substrings, so `ALL except CLR` counts). An
 * explicit line wins. `1H Piercing` is not `Skill: Piercing`, so it gets no default there either.
 * For a WIKI page's parse only: a game window prints its own Backstab line.
 */
export function wikiDefaultBackstab(block: ItemStatBlock): ItemStatBlock {
  if (block.backstab !== undefined || block.dmg === undefined) return block
  if (!/^Piercing\b/.test(block.skill ?? '')) return block
  if (!(block.classes ?? []).some((c) => c.includes('ROG') || c.includes('ALL'))) return block
  return { ...block, backstab: block.dmg }
}

/** Plain `KEY: value` stats that land in the attribute grid. */
const STAT_KEYS = [
  'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA', 'HP', 'MANA', 'END', 'ENDURANCE', 'ENDUR',
  // A key the scanner lacks is swallowed into its neighbour's value or left as a stray extra:
  // `HP Regen: 2 Mana Regen: 2 End Regen: 2` read as REGEN, MANA REGEN "2 End", REGEN and an `HP`
  // (Talisman of Kejaar Kerrath, owner report 2026-10-11); five pages state one of these four.
  'HP Regen', 'End Regen',
  'Haste', 'Attack', 'Regen', 'Mana Regen', 'Charges', 'Rec Level', 'Recommended Level',
  'Required Level', 'Req Level', 'Cast Time', 'Cooldown', 'Recast', 'Range Damage',
  ...ELEMENTAL_DMG_KEYS, BANE_DMG_KEY
]

const ALL_KEYS = [...SAVE_KEYS, ...EFFECT_KEYS, ...STRUCT_KEYS, ...STAT_KEYS]

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Longest-first so `Dmg Bon` wins over `DMG` and `Atk Delay` over `Delay` at the same spot.
const KEY_ALT = [...ALL_KEYS].sort((a, b) => b.length - a.length).map(esc).join('|')
const KEY_RE = new RegExp(`(?:^|\\s)(${KEY_ALT})\\s*:\\s*`, 'gi')

/** Flag phrases the game prints above the stats. Longest-first; matched case-insensitively. */
const FLAG_PHRASES = [
  'LORE EQUIPPED', 'MAGIC ITEM', 'LORE ITEM', 'QUEST ITEM', 'NO DROP', 'NO TRADE', 'NO RENT',
  'NO STORAGE', 'ATTUNABLE', 'TEMPORARY', 'EXPENDABLE', 'PLACEABLE', 'ARTIFACT', 'AUGMENTATION'
].sort((a, b) => b.length - a.length)

const EXALT_SLOT_NAMES = ['Ornamentation', 'Focus', 'Click', 'Worn', 'Proc']

// ---- text cleanup -------------------------------------------------------------

/** `[[Page|<span…>Label</span>]]` / `[[Page]]` / HTML → plain text. */
export function stripWikiMarkup(s: string): string {
  return s
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/'''?/g, '')
}

// ---- parsing ------------------------------------------------------------------

function parseFlagLine(line: string, out: string[]): void {
  let rest = line
  for (const phrase of FLAG_PHRASES) {
    const re = new RegExp(`(?:^|[\\s,])${esc(phrase)}(?=$|[\\s,])`, 'i')
    const m = re.exec(rest)
    if (!m) continue
    out.push(titleCase(phrase))
    rest = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length)
  }
  // Anything left over is an unknown flag — keep it VERBATIM rather than dropping it.
  for (const chunk of rest.split(/,|\s{2,}/)) {
    const t = chunk.trim()
    if (t) out.push(t)
  }
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
}

/** `Combat Effect` / `Click Effect` / … — the key itself names the socket. */
const KEY_PREFIX_KIND: [string, ItemEffectKind][] = [
  ['combat', 'combat'],
  ['click', 'click'],
  ['worn', 'worn'],
  ['proc', 'proc'],
  ['focus', 'focus']
]

/**
 * Which socket an effect line belongs to. The KEY decides it whenever it names one; only a
 * bare `Effect:` falls through to reading the parenthetical, and an unreadable parenthetical
 * stays the generic 'effect' rather than being guessed into a socket.
 */
function effectKind(key: string, detail: string | undefined): ItemEffectKind {
  const k = key.toLowerCase()
  const byKey = KEY_PREFIX_KIND.find(([prefix]) => k.startsWith(prefix))
  if (byKey) return byKey[1]
  if (!detail) return 'effect'
  const d = detail.toLowerCase()
  if (d.startsWith('combat')) return 'combat'
  if (d.startsWith('worn')) return 'worn'
  if (d.includes('must equip') || d.includes('any slot') || d.includes('casting time')) return 'click'
  return 'effect'
}

/**
 * Is `at` inside an unclosed `(` on this line?
 *
 * THE `Cooldown:` DEFECT (JOS-438). `Cooldown` is a legitimate top-level stat key
 * (`Cooldown: 300 seconds` on its own line), and it ALSO appears inside an effect's own
 * parenthetical: `Effect: Firestrike (Must Equip, Casting Time: Instant, Cooldown: 120s)`.
 * Splitting the line at that inner key truncated the effect's value mid-parenthetical, so the
 * name kept an unbalanced `(` and the socket detail was lost — which is how Rain Caller's
 * clicky came to read `Firestrike  (Must Equip, Casting Time: Instant`.
 *
 * MEASURED before and after: exactly THREE of the 11,375 committed items carry a key inside an
 * effect parenthetical (Rain Caller, Reaper of the Dead, Vermilion Sky Ring), and every other
 * item re-parses byte-identically. `tests/itemStats.test.mts` pins both halves of that.
 *
 * A depth COUNT rather than a "was there a `(`" flag, because effect values legitimately carry
 * two parentheticals in a row (`[[Firestrike (proc)]] (Must Equip, …)`) and the first one closes.
 */
function insideParens(line: string, at: number): boolean {
  let depth = 0
  for (let i = 0; i < at; i++) {
    if (line[i] === '(') depth++
    else if (line[i] === ')' && depth > 0) depth--
  }
  return depth > 0
}

/**
 * Which parenthetical DESCRIBES THE SOCKET, when the value carries more than one.
 *
 * The wiki disambiguates spell pages by suffix — `Effect: [[Firestrike (proc)]] (Must Equip,
 * Casting Time: Instant, Cooldown: 120s)` — and `stripWikiMarkup` leaves both parentheticals in
 * the value. Taking the FIRST one made the wiki's page-name suffix the socket detail, which both
 * mangled the name and cost `effectKind` the only text that could classify it.
 *
 * So the socket parenthetical is the one that TALKS LIKE ONE (a slot rule, a casting time, or
 * the bare `Combat`/`Worn` word), and the first parenthetical is the fallback for every value
 * that only ever had one — which is all but a handful of the DB.
 */
const SOCKET_PAREN = /\b(?:any slot|must equip|casting time|combat|worn)\b/i

function socketDetail(value: string): string | undefined {
  const parens = [...value.matchAll(/\(([^)]*)\)/g)].map((p) => p[1].trim())
  return parens.find((p) => SOCKET_PAREN.test(p)) ?? parens[0]
}

/**
 * The `at Level N` marker an effect line may carry, with `Level` OPTIONAL: the wiki writes both
 * (`… ) at Level 40` on Rain Caller, `… ) at 45` on Reaper of the Dead). Widening the shipped
 * `\bat Level\s+\d+` by that one optional word is the whole change, and it is MEASURED — one
 * additional row of the 11,375 gains a `reqLevel` it always stated in words.
 */
const AT_LEVEL = /\bat (?:Level\s+)?(\d+)/i

function parseEffect(key: string, rawValue: string): ItemEffect {
  const value = rawValue.trim()
  const detail = socketDetail(value)
  const name = value
    .replace(/\([^)]*\)/g, '')
    .replace(AT_LEVEL, '')
    .trim()
    .replace(/[,;]$/, '')
  const lvl = /Req(?:uires)?\.?\s*Level\s*[: ]\s*(\d+)/i.exec(value) ?? AT_LEVEL.exec(value)

  return { kind: effectKind(key, detail), name, detail, ...(lvl ? { reqLevel: Number(lvl[1]) } : {}) }
}

const num = (s: string): number | undefined => {
  const m = /-?\d+(?:\.\d+)?/.exec(s)
  return m ? Number(m[0]) : undefined
}

/**
 * THE GAME WINDOW'S DOTTED SAVE (`SV. Fire: +2`, `SV.Cold: +7`): some pages copy the window's own
 * label. With no key for it the line fell through to a FLAG and the save was lost (New Sebilisian
 * Bindings, owner report 2026-11-28; six committed pages). Read as the plain `SV FIRE` key.
 */
const SV_DOT = /\bSV\.\s*(?=[A-Za-z])/gi

/**
 * Parse an EQ item stat block (wikitext `|statsblock` OR scraped page text) into the
 * fields the item window draws. Never throws; unknown text survives in `extras`.
 */
export function parseStatsBlock(raw: string): ItemStatBlock {
  const out: ItemStatBlock = { flags: [], stats: [], saves: [], effects: [], exaltationSlots: [], extras: [] }
  const lines = stripWikiMarkup(raw)
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').replace(SV_DOT, 'SV ').trim())
    .filter(Boolean)

  for (const line of lines) {
    KEY_RE.lastIndex = 0
    const hits: { key: string; from: number; to: number }[] = []
    let m: RegExpExecArray | null
    while ((m = KEY_RE.exec(line)) !== null) {
      // A KEY INSIDE THE EFFECT'S OWN PARENTHETICAL IS NOT A KEY (JOS-438). See `insideParens`.
      if (!insideParens(line, m.index)) hits.push({ key: m[1], from: m.index, to: m.index + m[0].length })
      // Zero-width guard (a key can't be empty, but be safe against pathological input).
      if (KEY_RE.lastIndex === m.index) KEY_RE.lastIndex++
    }

    if (hits.length === 0) {
      parseFlagLine(line, out.flags)
      continue
    }
    // Text before the first key on a line that DOES have keys is unmodeled — keep it.
    const lead = line.slice(0, hits[0].from).trim()
    if (lead) out.extras.push(lead)

    for (let i = 0; i < hits.length; i++) {
      const key = hits[i].key
      const value = line.slice(hits[i].to, i + 1 < hits.length ? hits[i + 1].from : line.length).trim()
      applyPair(out, key, value)
    }
  }
  return out
}

// The `KEY: value` dispatch, as three tables instead of one 15-arm switch. Each table names
// the ItemStatBlock field a key lands in; the shape of the write (number / verbatim text /
// split list) is what separates them.

/** Keys stored as a NUMBER. These write unconditionally — an unreadable value means `undefined`. */
const NUMERIC_FIELDS: Record<string, 'atkDelay' | 'dmg' | 'dmgBonus' | 'backstab' | 'ac'> = {
  'ATK DELAY': 'atkDelay',
  DELAY: 'atkDelay',
  DMG: 'dmg',
  'DMG BON': 'dmgBonus',
  'DMG BONUS': 'dmgBonus',
  'DAMAGE BONUS': 'dmgBonus',
  BACKSTAB: 'backstab',
  AC: 'ac'
}

/** Keys stored VERBATIM ("2.5", "LARGE", "1H Slashing"). */
const TEXT_FIELDS: Record<string, 'skill' | 'weight' | 'size' | 'range'> = {
  SKILL: 'skill',
  WT: 'weight',
  WEIGHT: 'weight',
  SIZE: 'size',
  RANGE: 'range'
}

/** Keys stored as a whitespace/comma-split list ("WAR PAL RNG" → three entries). */
const LIST_FIELDS: Record<string, 'classes' | 'races'> = { CLASS: 'classes', RACE: 'races' }

/** `Slot:` is two different fields wearing one key — an exaltation socket, or the equip slot. */
function applySlot(out: ItemStatBlock, value: string): void {
  // `Slot: Ornamentation: empty` — an EXALTATION socket row, not the equip slot.
  const sub = /^(\w+)\s*:\s*(.*)$/.exec(value)
  if (sub && EXALT_SLOT_NAMES.some((n) => n.toLowerCase() === sub[1].toLowerCase())) {
    const content = sub[2].trim()
    out.exaltationSlots.push(
      /^empty$/i.test(content) ? { type: titleCase(sub[1]), empty: true } : { type: titleCase(sub[1]), content }
    )
    return
  }
  if (value) out.slot = out.slot ? `${out.slot} ${value}` : value
}

function applyPair(out: ItemStatBlock, keyRaw: string, value: string): void {
  const key = keyRaw.trim()
  const upper = key.toUpperCase()

  // The two keys whose write does NOT require a non-empty value go first (their key spaces
  // are disjoint from everything below, so the order is free).
  const numeric = NUMERIC_FIELDS[upper]
  if (numeric) {
    out[numeric] = num(value)
    return
  }
  if (upper === 'SLOT') {
    applySlot(out, value)
    return
  }
  // Every remaining field records TEXT, and empty text is nothing to record.
  if (!value) return

  if (EFFECT_KEYS.some((k) => k.toUpperCase() === upper)) {
    out.effects.push(parseEffect(key, value))
    return
  }
  if (SAVE_KEYS.includes(upper)) {
    out.saves.push({ key: upper, value })
    return
  }
  const list = LIST_FIELDS[upper]
  if (list) {
    out[list] = value.split(/[\s,]+/).filter(Boolean)
    return
  }
  const text = TEXT_FIELDS[upper]
  if (text) {
    out[text] = value
    return
  }
  out.stats.push({ key: upper, value })
}

// ---- display helpers ----------------------------------------------------------

const STAT_LABEL: Record<string, string> = {
  STR: 'Strength', STA: 'Stamina', AGI: 'Agility', DEX: 'Dexterity',
  WIS: 'Wisdom', INT: 'Intelligence', CHA: 'Charisma',
  HP: 'HP', MANA: 'Mana', END: 'Endurance', ENDURANCE: 'Endurance',
  AC: 'AC', HASTE: 'Haste', ATTACK: 'Attack', REGEN: 'Regen'
}

/** In-window label for a stat key ("STR" → "Strength", "SV FIRE" → "SV Fire"). */
export function statLabel(key: string): string {
  const k = key.toUpperCase()
  if (STAT_LABEL[k]) return STAT_LABEL[k]
  if (k.startsWith('SV ')) return 'SV ' + titleCase(k.slice(3))
  return titleCase(k)
}

/** The game's damage/delay ratio. Derived arithmetic, not a claimed data field. */
export function damageRatio(dmg?: number, delay?: number): number | undefined {
  if (!dmg || !delay) return undefined
  return dmg / delay
}

export const EFFECT_LABEL: Record<ItemEffectKind, string> = {
  combat: 'Combat Effect',
  focus: 'Focus Effect',
  click: 'Click Effect',
  worn: 'Worn Effect',
  proc: 'Proc Effect',
  effect: 'Effect'
}

// ---- item level / tier + exaltation sockets ------------------------------------
// Sourced from eqlwiki.com "Item Upgrade System" and "Exaltations" (see the research
// block in src/main/itemLookupParse.ts). Rules, not per-item data.

/**
 * The highest tier merge exp reaches (copies of the item, motes, void motes): +10, before Kunark and
 * after. A tier at or past it banks nothing (no `x / y`). The whole cap follows the date
 * (`eraScope.itemMaxTierNow`: +10, then +11 from 2026-12-08); +10 to +11 takes the Kunark raid item.
 */
export const ITEM_MERGE_MAX_TIER = 10

/** What the tier row says where merge exp cannot buy the next tier. The 2026-12-08 notes: "Completing Kunark
 *  raids provides the ingredient needed to cross the +11 threshold" (the notes do not name it). The client's
 *  message table names it: `eqstr_us.txt` 15534 ", further upgrades require a beyond potential mote." and
 *  15535 ", the item needs to be further upgraded before it can be combined with this powerful mote." (read
 *  2026-12-08, the Kunark client). That is a generic message, not an item name: item names come from the server.
 *  The item: "Void Fragment of the Beyond" (No Trade, No Storage, No Destroy), the owner's own item window,
 *  2026-12-08; a real +11 window (Thornstinger, Amplification Exaltation) exists in game, though not his. That
 *  the Fragment is what crosses +11 is the owner's call on the wording ("sure", 2026-12-08); the rest (2 a week,
 *  2 void motes first, or 2 normal voids instead) is chat, information only (WORKFLOW owner rulings).
 *  docs/community/plans/2026-12-08-patch-check.md. */
export const RAID_ITEM_TIER_TEXT = 'needs a Void Fragment of the Beyond (Kunark raids)'

/** The Simulate upgrade control's "How to reach +11" line at +11 (owner's Q45 "maybe", then players' questions,
 *  2026-12-08). Owner, 2026-12-12: "to get +11 you need to have it at 512/1024 in a +10. You can do that many
 *  ways but generally you just use 1 void touched potential. Then you use the new potential (red one) that's
 *  dropping 2 times max per week in kunark raids" ("shorten and update this"). A few words on the line, the
 *  whole route on hover (`PLUS11_HOW_TO_FULL`). Then, as a flow: "+10 -> Void Mote -> 512/1024 -> other mote name
 *  -> +11". */
export const PLUS11_HOW_TO = '+10 → Void-Touched Potential → 512/1024 → Void Fragment of the Beyond → +11'

export const PLUS11_HOW_TO_FULL =
  'To reach +11: get the item to 512/1024 at +10 (usually one Void-Touched Potential), then use a Void Fragment of the Beyond (the red potential, at most 2 a week from Kunark raids).'

/** Exp needed to go from `tier` to `tier + 1` (the "x / y" denominator). null from +10: no exp buys it. */
export function expToNextTier(tier: number): number | null {
  if (tier < 0 || tier >= ITEM_MERGE_MAX_TIER) return null
  return 2 ** tier
}

/**
 * Does the next tier take the Kunark raid item rather than merge exp? (+10 on a server whose cap is
 * +11.) `max` is the day's cap, `eraScope.itemMaxTierNow()`: this file stays zero-dep.
 */
export function nextTierNeedsRaidItem(tier: number, max: number): boolean {
  return tier >= ITEM_MERGE_MAX_TIER && tier < max
}

/**
 * What an amplified +11 reading says (itemUpgrade.ts "THE AMPLIFIED +11"): what the exaltation adds. What is still open
 * (host or donor base, regens, Haste) stays in that file's comments, off the screen (owner, 2026-12-12).
 */
export const AMPLIFIED_STATS_NOTE =
  'Amplified: +20% of the +0 DMG, HP, AC, Mana, End, Backstab, attributes (the yellow +N) and resists, and SV Void +2 from its Amplification Exaltation; ammunition gets SV Void +2 only'

/**
 * The window's HEADLINE LABEL at a tier ("+30% stats"): 10% per tier, and nothing more.
 *
 * It is NOT the arithmetic any individual stat goes through — that is `itemUpgrade.ts`,
 * the exact port of the wiki's own ItemLevelSlider calculator, where each stat class has
 * its own branch and rounding (JOS-281). Never multiply a stat by this number. Held at +10's 100%
 * past the merge cap (`ITEM_MERGE_MAX_TIER`): a +11 window shows no tier bar or percent (its stats run at level 11).
 */
export function tierBonusPct(tier: number): number {
  return Math.max(0, Math.min(ITEM_MERGE_MAX_TIER, tier)) * 10
}

export interface ExaltationSlotType {
  type: string
  /** item level at which this socket unlocks */
  unlocksAt: number
  what: string
}

/**
 * The exaltation socket types, in unlock order (wiki: "Exaltations"). The last row is Kunark's: the 2026-12-08
 * patch notes say "+11 gear gives upgraded stats and creates an amplification exaltation that adds heroic
 * stats" (plans/2026-12-08-patch-check.md; the heroic stats' sizes are not stated). The slot can be empty (the
 * owner's Windstriker +11, 2026-12-10); what a filled one adds is itemUpgrade.ts "THE AMPLIFIED +11". No item is +11 before
 * 2026-12-08 (`normalizeUpgradeState` clamps to the date's cap), so the row needs no flag of its own.
 */
export const EXALTATION_SLOT_TYPES: ExaltationSlotType[] = [
  { type: 'Ornamentation', unlocksAt: 0, what: 'Appearance copied from another item (visible gear only)' },
  { type: 'Focus', unlocksAt: 1, what: 'A Focus Effect moved from another item' },
  { type: 'Click', unlocksAt: 2, what: 'A Click Effect moved from another item' },
  { type: 'Worn', unlocksAt: 3, what: 'A passive Worn Effect moved from another item' },
  { type: 'Proc', unlocksAt: 4, what: 'A Proc Effect moved from another item' },
  { type: 'Amplification', unlocksAt: 11, what: 'Created at +11 (a Void Fragment of the Beyond from Kunark raids): adds heroic stats' }
]

/** Which socket types an item of this level has unlocked. */
export function unlockedExaltationSlots(tier: number): ExaltationSlotType[] {
  return EXALTATION_SLOT_TYPES.filter((s) => tier >= s.unlocksAt)
}

/**
 * The item level encoded in a display name's ` +N` suffix ("Cloak of Flames +4" → 4).
 * This is the ONLY tier signal we ever observe — the log prints upgraded names in loot
 * and merge lines. Returns undefined for a base-name item: unknown, NOT tier 0.
 */
export function itemTierFromName(name: string): number | undefined {
  const m = / \+(\d+)$/.exec(name.trim())
  return m ? Number(m[1]) : undefined
}

/**
 * The BASE display name with the ` +N` item level stripped ("Cloak of Flames +4" →
 * "Cloak of Flames"). Law 2: canonicalize at COUNTING boundaries, display raw.
 *
 * This is the MAIN-side (and shared) home of the same rule the renderer's counting helper
 * `lib/itemName.ts normalizeItemName/itemCountKey` applies to loot. Main cannot import a
 * renderer module, so the rule lives here — where `itemTierFromName` (its exact inverse)
 * already lives — and `tests/itemTierWindows.test.mts` asserts the two agree on every
 * distinct `+N` item name in the real log, so they can never drift apart.
 */
export function itemBaseName(name: string): string {
  return name.replace(/ \+\d+$/, '').trim()
}

/** Lowercased, `+N`-stripped key for per-item tier state, its colon spelling folded (itemNameSpelling.ts). Mirrors `itemCountKey`. */
export function itemTierKey(name: string): string {
  return foldItemSpelling(itemBaseName(name)).toLowerCase()
}
