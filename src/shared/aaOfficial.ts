// aaOfficial.ts — what the game says of the AAs over the wiki's AA tables (owner, 2026-11-25: trust
// the game, the log and Daybreak's own patch notes, over the community wiki). A hand-written layer on
// top of shared/aaTable.generated.ts, which stays the wiki cache's mirror (tests/aaTable.test.mts).
// Every reader of the table (the Alt. Advancement tab, its ranks and points, Best in slot's cap)
// reads `AA_ROWS`; Wiki Gaps' AAs tab (shared/gapAas.ts) lists each correction the page still lacks.
//
// Each entry names its source and date. A changed field carries a mark with a one-sentence tooltip.
// The facts were read from everquestlegends.com patch notes, the wiki's copy of them and the game's
// AA window and `/alternateadv list` on 2026-11-25 (docs/community/agent/MEASURED.md); no fetch.
// 2026-11-29: another player's AA window and chat (screenshots) and a player's datamining of the
// client files (`client`; docs/community/plans/2026-11-29-aa-reincarnation/). Owner, 2026-11-29:
// "only the facts": the client files' names, effects and wording, never the post's guesses or comments.
// 2026-12-08 (Rulers of Kunark): the owner's `/alt list` after the patch (live log, 10:05:24 on
// WAR/MNK/SHM, 10:33:29 on SHD/DRU/WIZ) and his AA window screenshots: 10 new rows ahead of the wiki,
// 26 rows with a higher top rank (`KUNARK_RAISES`), each next rank's price where the window shows it,
// every other new rank's price and value `?` (never guessed).

import { AA_TABLE, type AaTableRow } from './aaTable.generated'
import { aaFold } from './aaLogMatch'
import { padRankLists, withRankLevel, withRankValue } from './aaRankLists'
import { classAbbrForDisplayName } from './spellLevels'
import type { ClassAbbr } from './classCombo'

/** Where a correction comes from. `where` is the patch notes' URL, or the game's window in words. */
export interface AaSource {
  /** `client`: the game's client files (dbstr_us.txt, spells_us.txt) as a player datamined them. */
  by: 'notes' | 'game' | 'client'
  date: string
  where: string
}

export type AaField = 'row' | 'name' | 'ranks' | 'cost' | 'text' | 'hk' | 'timer' | 'removed' | 'header'

export interface AaCorrection {
  /** The wiki row's name; the new row's name for `add`. */
  name: string
  class?: string
  source: AaSource
  /** The mark's tooltip: one sentence naming the source. */
  tip: string
  /** A row the wiki lacks. Once the wiki has it, the wiki's row stands, with this row's Description
   *  where the wiki's does not match `onPage` (a placeholder with no description, 2026-12-14). */
  add?: AaTableRow
  /** A placeholder the game lists: a Wiki Gaps row only, never a row of the tab. */
  gapsOnly?: true
  /** A note for the tab only: a Wiki Gaps row of its own would repeat another (the Special header's). */
  tabOnly?: true
  rename?: string
  /** Raises the rank count; a wiki count above it stays (the wiki caught up). The effect's per-rank
   *  lists and the Cost cell are carried to the new count with `?` (`costAt` names one price). */
  ranks?: number
  /** With `ranks`: the price of one new rank, as the game's window shows it (its Cost column is the next
   *  rank's). It stands when the wiki raises the top too but leaves that price out or states another. */
  costAt?: { rank: number; cost: number }
  /** With `ranks`: the level one new rank needs, set in the Description's `Requirements: Level` list
   *  (a cost-0 rank with a level is granted, aaGranted.ts). */
  levelAt?: { rank: number; level: number }
  /** One rank's effect value, as the game printed it, where the Description's list says `?`. */
  valueAt?: { rank: number; value: number }
  /** Cuts the rank count: the game sells no rank past it (Turn Summoned, 2026-12-01). */
  maxRanks?: number
  cost?: string
  /** Words added to the Description, before its `Requirements:` when it has one. */
  append?: string
  /** The Description already says it when it matches (the wiki caught up). */
  onPage?: RegExp
  removed?: true
  /** A second source for a row another entry corrects: evidence only, nothing changed. */
  confirms?: true
  /** Words added to a Special row's hotkey cell (its activated ability). */
  hkNote?: string
  /** The game's reuse timer group, the Description's `Ability Timer(s): <n>`: an id AAs share, not a time. */
  timer?: number
  /** What a `confirms` entry backs: the tab tags that field with this source (aaFactSources). */
  field?: AaField
  /** Not a row: a table header line of the page, what it says and the line it should be. */
  header?: { says: string; should: string; line: string }
}

export interface AaMark {
  field: AaField
  tip: string
  date: string
}

/** A table row with the corrections applied: what changed, and since when it is gone. */
export interface AaRow extends AaTableRow {
  marks?: AaMark[]
  /** The date of the notes that removed it; out of the points and the rank pickers. */
  removed?: string
}

const notes = (date: string, page: string): AaSource => ({ by: 'notes', date, where: `https://www.everquestlegends.com/patch-notes/${page}` })
const GAME: AaSource = { by: 'game', date: '2026-11-25', where: "the game's AA window and /alternateadv list" }
/** The owner's `/alt list` of 2026-11-29 15:29:39 (docs/community/agent/MEASURED.md). */
const ALT_LIST_1129: AaSource = { by: 'game', date: '2026-11-29', where: "the game's /alternateadv list" }
/** Another player's AA window, Special tab, and chat window (screenshots the owner handed over, 2026-11-29). */
const SHOTS_1129: AaSource = { by: 'game', date: '2026-11-29', where: "another player's AA window and chat (screenshots)" }
/** The client files as datamined for the 2026-11-10 patch (r/EQLegends, "Datamined Details For Reincarnation"). */
const CLIENT_1110: AaSource = { by: 'client', date: '2026-11-10', where: 'the client files (dbstr_us.txt, spells_us.txt), datamined on r/EQLegends' }
/** Malkil, a Magician, reading his own AA window (relayed by the owner, 2026-12-01; requirements/alt-advancement.md). */
const MALKIL_1201: AaSource = { by: 'game', date: '2026-12-01', where: "a Magician's AA window (Malkil, relayed by the owner)" }
/** Malkil's window on his RNG/WIZ/MAG combo (owner, 2026-12-01: "he is showing 3/4 when he's on RNG/WIZ/MAG"). */
/** The owner's `/alt list` after the Kunark patch: live log 2026-12-08 10:05:24 (WAR/MNK/SHM) and 10:33:29 (SHD/DRU/WIZ). */
const ALT_LIST_1208: AaSource = { by: 'game', date: '2026-12-08', where: "the owner's /alternateadv list (10:05:24 and 10:33:29)" }
/**
 * AN UNBOUND RANK'S VALUE THE WIKI LEAVES AT `?` (owner, 2026-12-16), read from the owner's logs, every list since
 * August: Wrath, Cascade and Alacrity rank 4 in each list of the WAR/MNK/SHM combo from 2026-12-08 to 2026-12-15 (11, 10
 * and 11 blocks), Companion rank 2 in the one Magician list (its blocks: 2%, then 4%). Nothing printed another's: Boon,
 * Strikethrough, Lethality and Versatility rank 4, Destruction rank 4 and Companion rank 3 stay `?`.
 */
// Retired 2026-12-18, the wiki's rev 215559 stating the same value: Wrath 4 = 40, Cascade 4 = 40, Companion 2 = 4.
const UNBOUND_VALUES: readonly (readonly [name: string, cls: string, rank: number, value: number, source: AaSource, tip: string])[] = [
  ['Unbound Alacrity', 'Monk', 4, 12, ALT_LIST_1208, "The game's /alt list gives rank 4 as 12%."]
]
/** The owner's AA window, General, Archetype and Class tabs on WAR/MNK/SHM (screenshots, owner, 2026-12-08). */
const WINDOW_1208: AaSource = { by: 'game', date: '2026-12-08', where: "the owner's AA window (screenshots)" }
const MALKIL_RWM_1201: AaSource = { by: 'game', date: '2026-12-01', where: "a Ranger/Wizard/Magician's AA window (Malkil, relayed by the owner)" }
/**
 * Malkil's window, Class tab, on RNG/WIZ/MAG: Cur/Max of each class AA (plans/2026-11-25-aa-window/malkil-rng-wiz-mag-2026-12-01-class.png).
 * Dropped 2026-12-18, a pre-Kunark top the page (rev 215559) now raises: Improved Familiar 1 (now 2), Unbound
 * Companion 3 (now 4), Unbound Destruction 3 (now 4). His 12-01 window is no source for the new top.
 */
const MALKIL_CLASS_TAB: readonly (readonly [string, string, number])[] = [
  ["Companion's Fury", 'Magician', 1],
  ["Conjurer's Efficiency", 'Magician', 5],
  ['Elemental Form', 'Magician', 1],
  ["Hunter's Attack Power", 'Ranger', 26],
  ['Innate Called Shot', 'Ranger', 1],
  ['Mana Burn', 'Wizard', 1],
  ['Quick Evacuation', 'Wizard', 3],
  ['Strong Root', 'Wizard', 1],
  ['Turn Summoned', 'Magician', 1],
  ['Unbound Strikethrough', 'Ranger', 3],
  ['Weapon Mastery of the Scout', 'Ranger', 3]
]

/** Each of those rank counts as a second source: the table already holds every one (checked 2026-12-01). */
const malkilClassTab = (): AaCorrection[] =>
  MALKIL_CLASS_TAB.map(([name, cls, n]) => ({ name, class: cls, source: MALKIL_RWM_1201, field: 'ranks' as const, tip: `A Ranger/Wizard/Magician's AA window shows ${name} at ${String(n)}/${String(n)}.`, confirms: true as const, tabOnly: true as const }))

/**
 * The Timer column of the game's AA window where the wiki's `Ability Timer(s)` differs (2026-12-01).
 * Every other timer either window shows matches the wiki: Gather Party 99, Origin 20, Quick Buff 98,
 * Mass Group Buff 1, Rampage 81, Spell Casting Subtlety 0, Companion's Fury 14, Elemental Form 0,
 * Improved Familiar 8, Purify Body 87, Dragon Force 7, Heroic Leap 9, the reincarnation lines 90.
 * Retired 2026-12-14: Innate Camouflage 103, which the wiki's rev 205653 states. Retired 2026-12-15:
 * Cannibalization 101, Area Taunt 100 and War Cry 108, which the wiki's rev 207093 states. Retired 2026-12-18,
 * the wiki's rev 215559 stating Malkil's window (malkil-rng-wiz-mag-2026-12-01-{archetype-1,class}.png): Exodus
 * 106, Mend Companion 104, Mana Burn 115, Strong Root 105, Turn Summoned 112. None is left; the list stays for
 * the next window timer the page lacks.
 */
const WINDOW_TIMERS: readonly (readonly [string, string | undefined, number, AaSource, string])[] = []

const windowTimers = (): AaCorrection[] =>
  WINDOW_TIMERS.map(([name, cls, timer, source, who]) => ({ name, ...(cls === undefined ? {} : { class: cls }), source, timer, tip: `${who} AA window shows ${name} on ability timer ${String(timer)}, not the wiki's number.` }))

/**
 * The Kunark patch's higher top ranks (2026-12-08), from the owner's AA window on WAR/MNK/SHM: name,
 * class, his rank, the new top, and the window's Cost (the price of his next rank). His rank was the
 * wiki's top on every row, so the Cost is the first new rank's price.
 *
 * Retired 2026-12-14, the wiki's rev 205653 stating the same top and price: Combat Agility 8 (rank 4
 * costs 8), Combat Stability 8 (8), Combat Fury 6 (6), Circular Breathing 8 (6), Natural Durability 7
 * (4), Innate Eminence 15 (3), Innate Spell Resistance 15 (2), Finishing Blow 6 (8), Healing Adept 6
 * (8), Healing Gift 6 (8), Fury of Magic 6 (6). The page also states the top of the first seven rows
 * here, not the window's price, which `costAt` keeps.
 *
 * Retired 2026-12-15, the wiki's rev 207093 stating the same top and price: Burst of Power 12 (rank 4
 * costs 11), Rampage 4 (rank 3 costs 5), Area Taunt 4 (rank 2 costs 5). Also retired, the price was
 * wrong: Unbound Cascade and Unbound Wrath 4 (the window's Cost 5); the page grants rank 4 at level 55
 * for 0, and the owner's log agrees (`You have improved Unbound Wrath 4 at a cost of 0 ability points.`
 * at the level-55 ding, 2026-12-09 00:52:45). Unbound Alacrity, which the page still gives 3 ranks, is
 * its own entry below, from the log.
 *
 * Retired 2026-12-18, the wiki's rev 215559 stating the same top and the window's price: First Aid 8 (rank 7
 * costs 12), Ambidexterity 2 (12), Healing Boon 6 (12), Quick Damage 4 (12), Mastery of the Past 6 (8), Mental
 * Clarity 8 (6), Double Riposte 6 (3), Purify Body 4 (9), Improved Mend 6 (9). None is left.
 */
const KUNARK_RAISES: readonly (readonly [string, string | undefined, number, number, number])[] = []

/** The owner's log at the level-55 ding (2026-12-09 00:52:45): `You have improved Unbound Cascade 4 / Unbound
 *  Wrath 4 / Unbound Alacrity 4 at a cost of 0 ability points.` The window's and the list's Cost 5 is not
 *  what the grant charged. */
const GRANT_55: AaSource = { by: 'game', date: '2026-12-09', where: "the owner's log at the level-55 ding (\"You have improved Unbound Alacrity 4 at a cost of 0 ability points.\")" }

const kunarkRaises = (): AaCorrection[] =>
  KUNARK_RAISES.map(([name, cls, cur, max, cost]) => ({
    name, ...(cls === undefined ? {} : { class: cls }), source: WINDOW_1208, ranks: max, costAt: { rank: cur + 1, cost },
    tip: `The game's AA window shows ${name} at ${String(cur)}/${String(max)}, rank ${String(cur + 1)} costing ${String(cost)}.`
  }))

/**
 * The class tab names no class, and the two runs place a new Class AA only within the combo: printed on
 * WAR/MNK/SHM, not on SHD/DRU/WIZ. Kept unsplit (`aaRowClasses`), never guessed.
 */
export const KUNARK_UNSPLIT_CLASS = 'Warrior/Monk/Shaman'

/** A price for rank 1 and `?` for every other rank: the window and the list show the first rank's only. */
const firstCost = (cost: number, ranks: number): string => [String(cost), ...Array.from({ length: ranks - 1 }, () => '?')].join('/')

/** Rank 1's level on every new Kunark AA, per rank `?` past it: the window's Next Rank panel says Level 51
 *  (owner, 2026-12-08: "the current level say 1 incorrectly, the next says 51"). */
const kunarkLevels = (ranks: number): string => ['51', ...Array.from({ length: ranks - 1 }, () => '?')].join('/')

/** A new row of the Kunark patch: the list's rank-1 text, the window's Max and Cost, its Timer as the game's `Ability Timer(s)`, rank 1's level. */
/** A row of the table; a known later rank's price and level as a whole Cost cell and level list (`2/3/?`, `51/53/?`). */
type KunarkRow = readonly [section: AaTableRow['section'], name: string, ranks: number, cost: number | string, text: string, timer?: number, levels?: string]

const kunarkRow = ([section, name, ranks, cost, text, timer, levels]: KunarkRow): AaCorrection => {
  const words = `${timer === undefined ? text : `${text} Ability Timer(s): ${String(timer)}.`} Requirements: Level ${levels ?? kunarkLevels(ranks)}.`
  const cls = section === 'class' ? { class: KUNARK_UNSPLIT_CLASS } : {}
  // Once the wiki has the row, its own description (one that states the requirements) stands.
  const add = { section, ...cls, name, ranks, cost: typeof cost === 'string' ? cost : firstCost(cost, ranks), text: words }
  return { name, ...cls, source: ALT_LIST_1208, tip: `In the game's /alt list and AA window, not the wiki: ${name}.`, add, onPage: /Requirements:/i }
}

// The level is the Next Rank panel's 51 (owner's AA window, 2026-12-08), never the current-rank panel's
// "Level: 1", which the owner calls wrong; a higher rank's level stays `?` until a source gives it.
// Retired 2026-12-18: the wiki's rev 215559 has every row, with its own description stating the requirements
// (`onPage`): Energetic Attunement, Planar Power (`5/10/15/20/?`, the owner's list blocks), Innate Enlightenment,
// Radiant Cure, Strikethrough (`2/3/?`, levels `51/53/?`); and the class rows, each now under its own class, so
// the unsplit `Warrior/Monk/Shaman` row would stand twice: Rabid Bear and Virulent Paralysis (Shaman), Living
// Shield (Warrior), Technique of Master Wu and Distant Strike (Monk). None is left; the shape stays for the next.
const KUNARK_ROWS: readonly AaCorrection[] = ([] as readonly KunarkRow[]).map(kunarkRow)

const HK_NOTE = 'Refresh 2:00, shared timer 90; rank 3 keeps its passive.'

/** A Special reincarnation row's name: `Class` or `Race`, then the class or race it names. */
const REINCARNATION = /^(Class|Race) Reincarnation:\s*(.+)$/

/**
 * The race of a Special race row, else null. Either spelling: the game's `Race Reincarnation: <race>`
 * (the wiki's too since 2026-12-03), or `Class Reincarnation: <race>`, as the wiki wrote it until then
 * (a cached or fixture page may still). A `Class Reincarnation:` row naming a class is a class row.
 */
export function aaRaceOf(row: Pick<AaTableRow, 'section' | 'name'>): string | null {
  const m = row.section === 'special' ? REINCARNATION.exec(row.name) : null
  return m !== null && (m[1] === 'Race' || classAbbrForDisplayName(m[2]) === undefined) ? m[2] : null
}

/** The class of a Special class row (`Class Reincarnation: <class>`), else null. */
export function aaClassLineOf(row: Pick<AaTableRow, 'section' | 'name'>): string | null {
  const m = row.section === 'special' ? REINCARNATION.exec(row.name) : null
  return m !== null && m[1] === 'Class' && classAbbrForDisplayName(m[2]) !== undefined ? m[2] : null
}

/** The name the game gives a row: `Race Reincarnation: <race>` for a race row under either spelling, else its own. */
export function aaGameName(row: Pick<AaTableRow, 'section' | 'name'>): string {
  const race = aaRaceOf(row)
  return race === null ? row.name : `Race Reincarnation: ${race}`
}

/** The classes a Class row names: one, or several an unsplit row lists (`Warrior/Monk/Shaman`); none unknown. */
export function aaRowClasses(cls: string | undefined): ClassAbbr[] {
  return (cls ?? '').split('/').flatMap((c) => {
    const abbr = classAbbrForDisplayName(c.trim())
    return abbr === undefined ? [] : [abbr]
  })
}

/** The class reincarnation rows' activated rank 3, as the game's window shows it (Warrior, Monk, Shaman). */
function classHotkeys(table: readonly AaTableRow[]): AaCorrection[] {
  return table.flatMap((row) => {
    if (aaClassLineOf(row) === null) return []
    const tip = "The game's AA window: refresh 2:00, shared timer 90; rank 3 keeps its passive."
    return [{ name: row.name, source: GAME, tip, hkNote: HK_NOTE, onPage: /2:00|shared timer 90/i, tabOnly: true as const }]
  })
}

/**
 * The Special race rows: the game names them `Race Reincarnation: <race>`. The wiki wrote
 * `Class Reincarnation: <race>` until 2026-12-03, when it took the game's name; a row already so
 * named agrees with its rename (the wiki caught up), so it changes nothing and is no Wiki Gaps row.
 */
function raceRenames(table: readonly AaTableRow[]): AaCorrection[] {
  return table.flatMap((row) => {
    if (aaRaceOf(row) === null) return []
    const tip = "The game names this AA Race Reincarnation, not the wiki's Class Reincarnation."
    return [{ name: row.name, source: GAME, tip, rename: aaGameName(row) }]
  })
}

/** The classes' lines: the client files back the hotkey and the passive's words; the window, 3 ranks. */
function classSources(table: readonly AaTableRow[]): AaCorrection[] {
  return table.flatMap((row) => {
    if (aaClassLineOf(row) === null) return []
    const base = { name: row.name, confirms: true as const, tabOnly: true as const }
    return [
      { ...base, source: CLIENT_1110, field: 'hk' as const, tip: 'The client files (datamined) name this hotkey and give its effect.' },
      { ...base, source: CLIENT_1110, field: 'text' as const, tip: "The client files (datamined) give this passive's words; rank values are server side." },
      { ...base, source: SHOTS_1129, field: 'ranks' as const, tip: "Another player's AA window shows all 16 class lines at 3/3, timer 90." }
    ]
  })
}

/** Race lines seen at 3/3 in another player's window (2026-11-29). */
const RACES_AT_3 = new Set(['High Elf', 'Kerran', 'Froglok'])

/** The races' lines: the client files back the passive's words (no hotkey); three seen at 3/3. */
function raceSources(table: readonly AaTableRow[]): AaCorrection[] {
  const races = table.flatMap((row) => {
    const race = aaRaceOf(row)
    return race === null ? [] : [race]
  })
  return races.flatMap((race) => {
    const base = { name: `Race Reincarnation: ${race}`, confirms: true as const, tabOnly: true as const }
    const words: AaCorrection = { ...base, source: CLIENT_1110, field: 'text', tip: "The client files (datamined) give this passive's words; rank values are server side." }
    const seen: AaCorrection = { ...base, source: SHOTS_1129, field: 'ranks', tip: "Another player's AA window shows this race line at 3/3, no timer." }
    return RACES_AT_3.has(race) ? [words, seen] : [words]
  })
}

/** Completionist's activated rank 3 as the game prints it: the window's text, then the chat's "twist". */
const COMPLETIONIST_HK =
  'Improved Ranger Gate: "will instantly return you to your bind point.... with a twist": you hit yourself for 100,000,000 points of unresistable damage and are slain. Refresh 0:02:00, ability timer 90.'

const specialRace = (race: string): AaTableRow => ({ section: 'special', name: `Race Reincarnation: ${race}`, ranks: 3, cost: '', values: ['?', '?', '?'], text: '' })

// prettier-ignore
const ENTRIES: readonly AaCorrection[] = [
  // Retired 2026-12-18, the wiki's rev 215559 stating them: Strike As One's row (cost 6, the game's text, level 35;
  // Daybreak's 08-25 notes stay its second source); Rampage rank 2 at 4 (the window's price, `5/4/5/?`) and the
  // window's rank 2 to 4 sentences.
  { name: 'Strike As One', class: 'Beastlord', source: notes('2026-08-25', 'eql-update-notes-8-25-2026'), tip: "Daybreak's 2026-08-25 notes added Strike As One at level 35.", confirms: true },
  // Retired 2026-12-15: Daybreak's 2026-10-22 notes (rank 2 at level 40 for Warriors and Berserkers), which the
  // wiki's rev 207093 states with a link to them.
  { name: 'Valiant Steed', class: 'Paladin', source: notes('2026-09-01', 'eql-update-notes-9-01-2026'), tip: "Daybreak's 2026-09-01 notes removed this AA and refunded its points.", removed: true },
  { name: 'Abyssal Steed', class: 'Shadow Knight', source: notes('2026-09-01', 'eql-update-notes-9-01-2026'), tip: "Daybreak's 2026-09-01 notes removed this AA and refunded its points.", removed: true },
  // Retired 2026-12-14: the wiki's rev 205653 names it Unbound Strikethrough (Daybreak's 2026-06-16 notes).
  // Retired 2026-12-18, the wiki's rev 215559 stating them: Quick Buff's four rules from Daybreak's notes (05-28 not
  // in combat, 07-14 invocations, 07-28 no lull or pacify, 09-15 timer resets on death); Point Blank Fire's 09-22
  // "Rangers, Rogues, Monks and Berserkers get it automatically".
  { name: 'Point Blank Fire', source: GAME, tip: "The game's AA window lists it in a Monk combo's Archetype tab.", confirms: true },
  // No Pottery Mastery entry: the "rank 4, cost 20" text was a stale list right after buying rank 3; the window shows 3/3.
  ...raceRenames(AA_TABLE),
  ...classHotkeys(AA_TABLE),
  { name: 'Special AAs header', source: GAME, tip: "The game's AA window: the hotkeys share ability timer 90, refresh 2 minutes.", gapsOnly: true, header: { says: 'HK Share CoolDown on 90sec timer', should: 'the hotkeys share ability timer 90; each refreshes in 2 minutes (seen on Warrior, Monk, Shaman)', line: '! Name !! Ranks I !! Rank II !! Rank III !! Description !! HK (shared ability timer 90, refresh 2:00)' } },
  { name: 'Race Reincarnation: Drakkin', source: GAME, tip: 'The game lists Race Reincarnation: Drakkin with three ranks; the wiki lacks it.', add: specialRace('Drakkin') },
  // The wiki has this row (as Class Reincarnation until 2026-12-03); the game's text matches it word for word.
  { name: 'Race Reincarnation: Half Dark Elf', source: ALT_LIST_1129, field: 'text', tip: "The game's /alt list (#26148) gives the wiki's description word for word.", confirms: true },
  { name: 'Race Reincarnation: Race 18', source: GAME, tip: 'The game lists Race 18, a placeholder name, with no description yet.', add: specialRace('Race 18'), gapsOnly: true },
  ...classSources(AA_TABLE),
  ...raceSources(AA_TABLE),
  { name: 'Race Reincarnation: Drakkin', source: CLIENT_1110, field: 'text', tip: 'The client files (datamined) hold no description for Drakkin either.', confirms: true, tabOnly: true },
  // Completionist: the window's rank 3 (another player's) and the chat lines its activation prints. Keyed on the
  // game's Kunark name (#26200), the page's too since rev 215559 (2026-12-18).
  { name: 'Reincarnation: Class Completionist', source: SHOTS_1129, tip: "Another player's window and chat: rank 3's Improved Ranger Gate slays you.", hkNote: COMPLETIONIST_HK, onPage: /Ranger Gate/i },
  { name: 'Reincarnation: Class Completionist', source: CLIENT_1110, field: 'hk', tip: "The client files (datamined): Improved Ranger Gate's one effect is -100,000,000 HP.", confirms: true, tabOnly: true },
  { name: 'Reincarnation: Class Completionist', source: GAME, field: 'text', tip: 'Your AA window and /alt list give rank 1 word for word: melee 1%.', confirms: true, tabOnly: true },
  { name: 'Reincarnation: Class Completionist', source: SHOTS_1129, field: 'ranks', tip: "Another player's AA window shows 3/3, rank 3 at 3% melee damage.", confirms: true, tabOnly: true },
  { name: 'Banestrike', source: GAME, field: 'ranks', tip: 'Your AA window shows Banestrike at 1/4: four ranks, cost 0.', confirms: true, tabOnly: true },
  { name: 'Banestrike', source: SHOTS_1129, field: 'ranks', tip: "Another player's AA window shows Banestrike at 2/4, cost 0.", confirms: true, tabOnly: true },
  // Turn Summoned: one rank. Malkil's window says so, and the wiki's own text puts rank 2 at level 59,
  // past the 50 cap and Kunark's 55; every hit of his in the owner's log (Aug 17 to Oct 15) is rank 1's 400.
  { name: 'Turn Summoned', class: 'Magician', source: MALKIL_1201, tip: "A Magician's AA window shows one rank; the wiki's rank 2 needs level 59.", maxRanks: 1, cost: '3' },
  // Fear Resistance: the row keeps 4; the top depends on the classes (aaBoard.ts CLASS_TOPS). The owner's
  // WAR/MNK window shows 4/4 and the log bought rank 4 at 9; Malkil's RNG/WIZ/MAG window shows 3/3.
  { name: 'Fear Resistance', source: GAME, field: 'ranks', tip: "A Warrior/Monk combo's AA window shows Fear Resistance at 4/4, rank 4 costing 9.", confirms: true, tabOnly: true },
  { name: 'Fear Resistance', source: MALKIL_RWM_1201, field: 'ranks', tip: "A Ranger/Wizard/Magician's AA window shows Fear Resistance at 3/3: the top depends on the classes.", confirms: true, tabOnly: true },
  ...malkilClassTab(),
  ...windowTimers(),
  ...kunarkRaises(),
  ...KUNARK_ROWS,
  // Unbound Alacrity's rank 4: the page (rev 207093) still says 3 ranks; the game granted rank 4 at the level-55 ding for 0.
  { name: 'Unbound Alacrity', class: 'Monk', source: GRANT_55, tip: 'The game granted Unbound Alacrity rank 4 at level 55, at no cost.', ranks: 4, costAt: { rank: 4, cost: 0 }, levelAt: { rank: 4, level: 55 } },
  // Rank values the page leaves at `?` and the owner's lists print (after Alacrity's raise, which makes its `?`).
  ...UNBOUND_VALUES.map(([name, cls, rank, value, source, tip]): AaCorrection => ({ name, class: cls, source, tip, valueAt: { rank, value } }))
  // Retired 2026-12-18, the wiki's rev 215559 stating them: Unbound Destruction rank 4 granted at 55 for 0
  // (Daybreak's 12-15 notes; `0/0/0/0`, levels `12/30/50/55`); Reincarnation: Race Completionist (#26203, the
  // owner's window, `1/?/?`); the Completionist rename to Reincarnation: Class Completionist (#26200).
]

export const AA_CORRECTIONS: readonly AaCorrection[] = ENTRIES

/** The row a correction is about, matched by name (and class when it names one); a race row under either spelling. */
export function correctionTarget<R extends AaTableRow>(rows: readonly R[], c: AaCorrection): R | undefined {
  return rows.find((r) => aaFold(aaGameName(r)) === aaFold(aaGameName({ section: r.section, name: c.name })) && (c.class === undefined || r.class === c.class))
}

/** The Description with words added before its `Requirements:`, or at its end. */
function withText(text: string, add: string): string {
  const at = text.search(/\s*Requirements:/)
  if (at < 0) return text === '' ? add : `${text} ${add}`
  return `${text.slice(0, at)} ${add}${text.slice(at)}`
}

/** The Description's `Ability Timer(s): <n>`. */
const TIMER = /(Ability Timer\(s\):\s*)(\d+)/i

type FieldChange = (row: AaRow, c: AaCorrection) => Partial<AaRow> | null

/** The Cost cell carried to `ranks` ranks: the stated prices, the one `at` names, `?` for the rest. */
function costTo(row: AaRow, ranks: number, at: AaCorrection['costAt']): string {
  const all = /^(\d+)(?: for all ranks)?$/i.exec(row.cost.trim())
  const parts = all !== null ? Array.from({ length: row.ranks }, () => all[1]) : row.cost.split('/').map((p) => p.trim()).slice(0, row.ranks)
  while (parts.length < row.ranks) parts.push('?')
  for (let r = row.ranks + 1; r <= ranks; r++) parts.push(at?.rank === r ? String(at.cost) : '?')
  return parts.join('/')
}

/** The Description with one rank's level set in its `Requirements: Level` list (shared/aaRankLists.ts). */
const levelWith = (text: string, ranks: number, at: NonNullable<AaCorrection['levelAt']>): string | null => withRankLevel(text, ranks, at.rank, at.level)

/** A rank count raised or cut: a Special row's rank cells padded with `?` or cut to match; a raised
 *  row's effect lists and Cost cell carried to the new count (`?` where no source states a value). */
const ranksTo = (row: AaRow, ranks: number, at?: AaCorrection['costAt'], level?: AaCorrection['levelAt']): Partial<AaRow> => {
  if (row.values !== undefined) return { ranks, values: Array.from({ length: ranks }, (_, i) => row.values?.[i] ?? '?') }
  if (ranks <= row.ranks || row.section === 'special') return { ranks }
  const text = padRankLists(row.text, row.ranks, ranks)
  return { ranks, text: (level === undefined ? null : levelWith(text, row.ranks, level)) ?? text, cost: costTo(row, ranks, at) }
}

/** A per-rank Cost cell with the window's price for one rank where it says `?` or another price; null when
 *  it holds that price or is no one-price-a-rank list (a raise the wiki caught up with, 2026-12-14). */
function costWith(row: AaRow, at: NonNullable<AaCorrection['costAt']>): Partial<AaRow> | null {
  const parts = row.cost.split('/').map((p) => p.trim())
  if (parts.length !== row.ranks || at.rank > row.ranks || parts[at.rank - 1] === String(at.cost)) return null
  parts[at.rank - 1] = String(at.cost)
  return { cost: parts.join('/') }
}

/** Each field a correction can change: its new values, or null when the row already holds them. */
const FIELD_CHANGES: readonly (readonly [AaField, FieldChange])[] = [
  ['name', (row, c) => (c.rename !== undefined && row.name !== c.rename ? { name: c.rename } : null)],
  ['ranks', (row, c) => (c.ranks !== undefined && row.ranks < c.ranks ? ranksTo(row, c.ranks, c.costAt, c.levelAt) : c.maxRanks !== undefined && row.ranks > c.maxRanks ? ranksTo(row, c.maxRanks) : null)],
  // The wiki raised the top but left out the price the game's window shows for one new rank, or its level.
  ['cost', (row, c) => (c.costAt !== undefined && c.ranks !== undefined && row.ranks >= c.ranks ? costWith(row, c.costAt) : null)],
  ['text', (row, c) => {
    const text = c.levelAt !== undefined && c.ranks !== undefined && row.ranks >= c.ranks ? levelWith(row.text, row.ranks, c.levelAt) : null
    return text === null ? null : { text }
  }],
  ['text', (row, c) => {
    const text = c.valueAt === undefined ? null : withRankValue(row.text, row.ranks, c.valueAt.rank, c.valueAt.value)
    return text === null ? null : { text }
  }],
  // A row the game added and the wiki now has, but with no description of its own (2026-12-14: Planar
  // Power's "All five ranks cost a total of 10 AA points.", Radiant Cure's bare timer): the game's words.
  ['text', (row, c) => (c.add !== undefined && c.onPage !== undefined && !c.onPage.test(row.text) ? { text: c.add.text } : null)],
  // A Cost cell that starts with the correction's prices and states more ranks holds it (the wiki caught
  // up with a raised top), unless the correction cuts the ranks (Turn Summoned).
  ['cost', (row, c) => (c.cost !== undefined && row.cost !== c.cost && (c.maxRanks !== undefined || !row.cost.startsWith(`${c.cost}/`)) ? { cost: c.cost } : null)],
  ['text', (row, c) => (c.append !== undefined && c.onPage?.test(row.text) !== true ? { text: withText(row.text, c.append) } : null)],
  ['timer', (row, c) => {
    const m = c.timer === undefined ? null : TIMER.exec(row.text)
    return m === null || Number(m[2]) === c.timer ? null : { text: row.text.replace(TIMER, `$1${String(c.timer)}`) }
  }],
  ['hk', (row, c) => (c.hkNote !== undefined && c.onPage?.test(row.hk ?? '') !== true ? { hk: row.hk === undefined ? c.hkNote : `${row.hk}. ${c.hkNote}` } : null)]
]

/** Whether the row already says what the correction says (the wiki caught up), so it changes nothing. */
export function correctionAgrees(row: AaTableRow, c: AaCorrection): boolean {
  return FIELD_CHANGES.every(([, change]) => change(row, c) === null) && (c.removed !== true || /\bremoved\b/i.test(row.text))
}

/** The fields a correction changes on this row, with their new values. */
function changes(row: AaRow, c: AaCorrection, removedDate: string): [AaField, Partial<AaRow>][] {
  const out = FIELD_CHANGES.flatMap(([field, change]): [AaField, Partial<AaRow>][] => {
    const v = change(row, c)
    return v === null ? [] : [[field, v]]
  })
  return c.removed === true ? [...out, ['removed', { removed: removedDate }]] : out
}

/** One row with one correction applied, each changed field marked. A row the change already holds stays. */
export function withCorrection(row: AaRow, c: AaCorrection, removedDate = c.source.date): AaRow {
  const done = changes(row, c, removedDate)
  if (done.length === 0) return row
  const marks = [...(row.marks ?? []), ...done.map(([field]) => ({ field, tip: c.tip, date: c.source.date }))]
  return Object.assign({}, row, ...done.map(([, v]) => v), { marks }) as AaRow
}

/** Where a new row goes: before the first row of its table whose name sorts after it, else after its table's last. */
function insertAt(rows: readonly AaRow[], add: AaTableRow): number {
  const same = (r: AaRow): boolean => r.section === add.section && r.class === add.class
  const after = rows.findIndex((r) => same(r) && r.name.localeCompare(add.name) > 0)
  if (after >= 0) return after
  let last = -1
  rows.forEach((r, i) => {
    if (same(r)) last = i
  })
  return last < 0 ? rows.length : last + 1
}

/** The table with every correction applied, for the tab. A removed row stays, marked, out of the points. */
export function applyAaCorrections(table: readonly AaTableRow[] = AA_TABLE, corrections: readonly AaCorrection[] = AA_CORRECTIONS): AaRow[] {
  const rows: AaRow[] = table.map((r) => ({ ...r }))
  for (const c of corrections) {
    if (c.confirms === true || c.gapsOnly === true) continue
    const hit = correctionTarget(rows, c)
    if (c.add !== undefined && hit === undefined) {
      rows.splice(insertAt(rows, c.add), 0, { ...c.add, marks: [{ field: 'row', tip: c.tip, date: c.source.date }] })
      continue
    }
    if (hit !== undefined) rows[rows.indexOf(hit)] = withCorrection(hit, c)
  }
  return rows
}

/** The AA table every reader uses: the wiki's, corrected by the game. */
export const AA_ROWS: readonly AaRow[] = applyAaCorrections()

/** The marks on one field of a row. */
export function aaMarks(row: AaRow, field: AaField): AaMark[] {
  return (row.marks ?? []).filter((m) => m.field === field)
}

/** One fact of a row and what states it: the wiki's page, the game, Daybreak's notes or the client files. */
export interface AaFactSource {
  field: AaField
  by: 'wiki' | AaSource['by']
  tip: string
}

const WIKI_TEXT = "The wiki's Alternate Advancement page gives this description and the rank values."
const WIKI_HK = "The wiki's Alternate Advancement page gives this hotkey's name and effect."

/** What backs a row's description, hotkey and ranks: the wiki's cells (a row it has), then each source that confirms one. */
export function aaFactSources(row: AaRow, corrections: readonly AaCorrection[] = AA_CORRECTIONS, table: readonly AaTableRow[] = AA_TABLE): AaFactSource[] {
  const out: AaFactSource[] = []
  const added = (row.marks ?? []).some((m) => m.field === 'row')
  const wiki = table.find((r) => r.section === row.section && r.class === row.class && aaFold(aaGameName(r)) === aaFold(aaGameName(row)))
  if (!added && row.text !== '') out.push({ field: 'text', by: 'wiki', tip: WIKI_TEXT })
  if (wiki?.hk !== undefined) out.push({ field: 'hk', by: 'wiki', tip: WIKI_HK })
  // A renamed row (Completionist, 2026-12-08) keeps the sources written under its old name.
  const names = new Set([row.name, ...corrections.filter((c) => c.rename !== undefined && aaFold(c.rename) === aaFold(row.name)).map((c) => c.name)].map(aaFold))
  for (const c of corrections) {
    if (c.field === undefined || !names.has(aaFold(c.name)) || (c.class !== undefined && c.class !== row.class)) continue
    out.push({ field: c.field, by: c.source.by, tip: c.tip })
  }
  return out
}
