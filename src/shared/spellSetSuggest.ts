// spellSetSuggest.ts - A SUGGESTED SPELL SET FOR THE CLASSES AND LEVEL ON THE LINES TAB (fork #13, P1).
//
// The ask (fork #13): "If there's a way to suggest spell sets for the current level". The owner's
// reading of it (2026-11-29): "he wants to be able to say 'givve me the best Reincarnate buff set'
// or something and it give me the best for his level", "and also he wants it to recommend so he can
// manually pick it". So this is a list to memorize by hand. Nothing here, or anywhere in the app,
// writes a game file. Plan: docs/community/plans/BASICALLY_DONE/2026-11-29-spell-sets.md.
//
// NOTHING IS RANKED HERE. Each kind is the shared solvers' answer, asked at the tab's level:
//
//   BUFFS   - `loadoutCandidates` + `buildLoadout` (`spellSetBuffSide.ts`): the best subset of buffs
//   PET       that can all stand at once under the game's stacking rules (the player's own spell
//             file when it answered), best score first. Pet buffs are their own set (Pet): they sit
//             on the pet, not on the bar's owner.
//   PERMANENT - the buffs that last until death or a zone (Yaulp, Rage, Shielding, the coats; fork
//             #15): the Buffs solve, split, so Buffs spends its gems on timed buffs.
//   HEALS   - `bestSpellsAt` (the Leveling tab's ranking) spent by `combatSet` over heal and HoT,
//   COMBAT    and over DD, DoT and AE: the best of each table before any second pick. Combat's first
//             damage round holds the best DoT of each kind (poison, disease, curse ...), then the
//             other jobs a fight needs (slow, malo, cripple, dispel, cure, haste, regen, heal, pet,
//             then a damage shield if a gem is left; `spellCombatRoles.ts` holds the rule).
//
// Two things are added, both from the Lines tab:
//
//   * CLASSES MERGE. Only a spell the Lines tab lists is offered: a rung any class you play has
//     outgrown is never suggested, even where another class still has it as its top rung (a
//     reincarnated character is one person with one bar).
//   * THE GEM COUNT. The list is trimmed to the gems a set holds (14, `SPELL_SET_GEMS`: the game's
//     file always writes 14, and the owner's level-50 character has 14 usable), and says how many
//     more the ranking had.
//
// The compare (a saved set against the Lines tab) walks the shipped ladders forward: a saved gem
// whose line has a newer rung you can memorize is named with it ("Healing -> Greater Healing").
// `pairSavedWithSuggested` lays a saved set beside the suggestion (owner, 2026-11-30): the same
// spell across from each other whatever its gem, an older rung across from its newer one, and what
// only one side has on its own row.
//
// RANKS THE LOG HAS SEEN (built 2026-11-30; plan P1). A spell the log saw at rank N
// (`ObservedSpellRanksSnap`, joined by line) is valued at rank N by the same readers the Leveling
// tab uses: `bestSpellsAt`'s `observed` for heals and damage, `loadoutCandidates`'
// `tierOf` for buffs (`spellScale.ts` holds the arithmetic). The newest rung always takes its line's
// gem (owner, 2026-11-30); an older rung that beats it at its seen rank is an upgrade hint on that
// gem (spellSetRankHints.ts holds the rule). A rank that cannot be read (no figure, a percent stat)
// changes nothing; an observed rank I is base (`normalizeSpellRank`).
//
// UNDEAD (owner, 2026-11-30: "Maybe a checkbox for undead since someone could go to unrest and then
// lower guk right?"). A spell that lands on one kind of creature only (`onlyHits`) is left out by
// default. With `undead`, the undead-only rows come back and compete on their figures like any
// other row (the tables' "after every general row" order is undone for them); other kinds stay out.
//
// THE LOADOUT TAB FOLDED IN (owner, 2026-11-30: "loadout and spell set should be combined into 1").
// This is the one place the app works out a buff, heal or combat set for some classes at a level.
// From the Loadout tab it took the Pet set (pet buffs, solved apart), the group, the stacking tally,
// the left-out list and the totals (`spellSetBuffSide.ts`), and a cast gem's figures (dmg, dps and
// mana, or heal, hps and mana). Simulate upgrade moves the figures and totals, never the picks.
//
// MOTE UP HIGHER SPELLS (owner, 2026-12-08): with `moteDown`, a spell above the level an upgrade makes
// usable now competes as if upgraded (`spellMoteDown.ts`); its gem carries `needs`. Off, nothing changes.
//
// Pure: no React, no Electron. Tests: tests/spellSetSuggest.test.mts, tests/spellSetBuffSide.test.mts.

import type { ClassAbbr } from './classCombo'
import type { LevelUnlockData, UnlockSpell } from './levelUnlocks'
import {
  bestSpellsAt,
  defaultSorts,
  sortBestSpells,
  TAB_LABEL,
  TAB_ORDER,
  type BestSpellTab,
  type BestSpellsTable
} from './bestSpells'
import { COMBAT_TABLES, combatSet } from './spellCombatSet'
import { combatGemOrder, combatRoles, dotKind, type RoleGem } from './spellCombatRoles'
import { DEFAULT_STAT_WEIGHTS, loadoutCandidates } from './spellLoadout'
import { partyCandidates, type PartyMember } from './spellParty'
import { suggestBuffSide, type BuffSideResult, type SuggestedBuffSide } from './spellSetBuffSide'
import { SPELL_SET_GEMS, spellSetRows, type SpellSetFiles } from './spellSetsFile'
import { forwardLadder } from './spellRungs'
import { gainWords } from './spellRankLevel'
import type { StackSpellView } from './spellStack'
import type { SeenConflicts } from './buffConflictsSeen'
import type { ObservedSpellRanksSnap } from './spellRanks'
import { parseSpellRank, romanRank, spellLineKey } from './spellLines'
import {
  buffBeats,
  castBeats,
  fold,
  hintsByNewer,
  newerListed,
  pickContext,
  seenRank,
  withRank,
  type PickContext,
  type UpgradeHint
} from './spellSetRankHints'
import { withFigures, type GemFigures } from './spellSetFigures'
import { isKnown, type KnownSpells } from './spellSetKnown'
import { moteDownFor, moteDownText, withNeeds, type MoteDownNeed } from './spellMoteDown'

export { gemFiguresText, type GemFigures } from './spellSetFigures'

export { knownSpells, type KnownSources, type KnownSpells } from './spellSetKnown'

export { upgradeHintText, type UpgradeHint } from './spellSetRankHints'

export { moteDownText, type MoteDownNeed } from './spellMoteDown'

/**
 * The kinds a set can be suggested for, in chip order. `damage` is the Combat set (owner,
 * 2026-11-30: "Damage is really combat mode"): the id stays, as the overlay's stored pick and the
 * chips' test ids read it; every word a player sees says Combat.
 */
export type SuggestKind = 'buff' | 'heal' | 'damage'

export const SUGGEST_KINDS: readonly { kind: SuggestKind; label: string }[] = [
  { kind: 'buff', label: 'Buffs' },
  { kind: 'heal', label: 'Heals' },
  { kind: 'damage', label: 'Combat' }
]

/**
 * The Spell sets tab's chips: Buffs, Permanent (the buffs that last until death or a zone, fork #15;
 * `spellSetBuffSide.ts` holds the split), Heals, Combat, then Pet, the buffs that land on your pet
 * (the Loadout tab's Pet pane, owner 2026-11-15). Permanent and Pet are the tab's own: the overlay
 * offers the three, so `SuggestKind` (its stored pick) stays three.
 */
export type SuggestPaneKind = SuggestKind | 'permanent' | 'pet'

const PERMANENT_KIND = { kind: 'permanent', label: 'Permanent' } as const
const PET_KIND = { kind: 'pet', label: 'Pet' } as const

export const SUGGEST_PANE_KINDS: readonly { kind: SuggestPaneKind; label: string }[] = [
  SUGGEST_KINDS[0],
  PERMANENT_KIND,
  ...SUGGEST_KINDS.slice(1),
  PET_KIND
]

/**
 * The chips to draw: Pet only when the classes have a pet buff (`hasPetBuffs`), as the Loadout's Pet
 * tab was; Permanent only when they have a permanent buff of their own (`hasPermanentBuffs`).
 */
export function suggestPaneKinds(pet: boolean, permanent = false): readonly { kind: SuggestPaneKind; label: string }[] {
  return SUGGEST_PANE_KINDS.filter((k) => (k.kind !== 'pet' || pet) && (k.kind !== 'permanent' || permanent))
}

/** The kinds the buff solver answers (stacking rows, totals, the left-out list). */
export function isBuffKind(kind: SuggestPaneKind | null): kind is 'buff' | 'permanent' | 'pet' {
  return kind === 'buff' || kind === 'permanent' || kind === 'pet'
}


/** One gem of the suggestion. */
export interface SuggestedGem {
  name: string
  iconId?: number
  /** The lowest level a class you play gains it at. */
  level: number
  /** From Rulers of Kunark: the level the player's rank lowered the stated level to (`spellRankLevel.ts`). */
  loweredAt?: number
  /** The shipped ladder's name for its line; absent for a one-off. */
  line?: string
  classes: readonly ClassAbbr[]
  /**
   * Whether the log or the character's saved sets show the player has it (`knownSpells`). Absent
   * when the app knows nothing of the player's spells: then nothing is flagged.
   */
  seen?: boolean
  /** The rank the log saw it at, when that is above base and its value was read there. */
  rank?: number
  /** An older rung of its line the log saw at a rank where it is worth more: upgrade this one. */
  upgrade?: UpgradeHint
  /** Why it is here, in a few words: the stats a buff gives, or the table a spell tops. */
  why: string
  /** A spell above the level, offered once upgraded (`moteDown`): the rank it needs and the motes. */
  needs?: MoteDownNeed
  /** A cast gem's figures, where its table states them (the Loadout tab's "146 dmg · 32 dps · 99 mana"). */
  figures?: GemFigures
  /** A buff cast on an enemy: what it gives is its recourse on you. */
  enemy?: true
  /** With a group: the others who can cast it too. */
  alsoBy?: string[]
}

export interface SuggestedSet {
  kind: SuggestPaneKind
  label: string
  /** Best first, at most `gemCount`. */
  gems: SuggestedGem[]
  gemCount: number
  /** How many more the ranking had past the gem count. */
  more: number
  /** How many gems were not seen among the player's spells; absent when none are known. */
  unseen?: number
  /** The buff and pet sets: stacking tally, the group's share, the left-out list, the totals. */
  buffs?: SuggestedBuffSide
}

export interface SuggestQuery {
  kind: SuggestPaneKind
  /** Gems in a set. Default `SPELL_SET_GEMS` (14). */
  gems?: number
  /** The client's stacking rows for the buffs, when the player's own spell file has answered. */
  views?: ReadonlyMap<string, StackSpellView>
  /** The server's level cap, passed to the Lines reference. */
  cap?: number
  /** The spells the player is known to have (`knownSpells`); null or absent when none are known. */
  known?: KnownSpells | null
  /** The ranks the log has seen (`useObservedSpellRanks`); null or absent reads every spell at base. */
  ranks?: ObservedSpellRanksSnap | null
  /** The Undead box: undead-only spells compete for damage gems. Default off. */
  undead?: boolean
  /** The player's own conflict map (buffConflictsSeen.ts): pairs the logs show blocking. */
  seen?: SeenConflicts
  /** The group-mates, for the buff set (`readParty`). Absent or empty: solo. */
  party?: readonly PartyMember[]
  /** Simulate upgrade, 0..11: figures and totals read every spell at least at this rank. Picks do not move. */
  simulate?: number
  /** "Mote up higher spells": a spell an upgrade makes usable now competes as if upgraded. Default off. */
  moteDown?: boolean
}

// ---- the picks (ranks and the Undead box: the header) ------------------------------------------

/** A gem's line: its Lines tab row's. */
function lineOf(name: string, ctx: PickContext): { line?: string } {
  const line = ctx.rows.get(name)?.line
  return line === undefined ? {} : { line }
}

/** The hint for a gem, spread in only when an older rung beats it. */
function hintOf(name: string, hints: ReadonlyMap<string, UpgradeHint>): { upgrade?: UpgradeHint } {
  const upgrade = hints.get(name)
  return upgrade === undefined ? {} : { upgrade }
}

/** Which one-kind-of-creature rows count: none, or with the Undead box the undead-only ones. */
function admitOnly(undead: boolean): (onlyHits: string | undefined) => boolean {
  return (onlyHits) => onlyHits === undefined || (undead && onlyHits === 'undead')
}

/** `bestSpellsAt` for the classes, every row read at the rank the log saw (base without one). */
function rankedTables(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  opts: { ranks: ObservedSpellRanksSnap | null; undead: boolean; simulate?: number }
): Readonly<Record<BestSpellTab, BestSpellsTable>> {
  const combo = { resolved: [...classes], candidates: [], ambiguous: false }
  const sorts = defaultSorts()
  // `bestSpellsAt` reads `spells` alone.
  const view = { sorts, observed: opts.ranks, simulate: opts.simulate ?? 0 }
  const tabs = bestSpellsAt({ spells: [...spells], skills: {} }, combo, level, view).tabs
  if (!opts.undead) return tabs
  // The Undead box: an undead-only row competes on its figure, not after every general row.
  const even = (t: BestSpellTab): BestSpellsTable => ({
    ...tabs[t],
    shown: sortBestSpells(
      tabs[t].shown.map((r) => ({ ...r, onlyHits: undefined, row: r })),
      sorts[t]
    ).map((x) => x.row)
  })
  return { dd: even('dd'), dot: even('dot'), aoe: even('aoe'), heal: even('heal'), hot: even('hot') }
}

/** The ranked tables less every row the Lines tab does not list, and the one-kind rows `only` refuses. */
function onlyListed(
  tabs: Readonly<Record<BestSpellTab, BestSpellsTable>>,
  ctx: PickContext,
  only: (onlyHits: string | undefined) => boolean
): Record<BestSpellTab, { shown: BestSpellsTable['shown'] }> {
  const keep = (t: BestSpellTab): { shown: BestSpellsTable['shown'] } => ({
    shown: tabs[t].shown.filter((r) => ctx.rows.has(r.name) && only(r.onlyHits))
  })
  return { dd: keep('dd'), dot: keep('dot'), aoe: keep('aoe'), heal: keep('heal'), hot: keep('hot') }
}

type CastContext = PickContext & {
  which: readonly BestSpellTab[]
  undead: boolean
  roles: boolean
  gems: number
  /** The client's stacking rows (by name), when passed: a damage shield's SPA 59 and length. */
  views?: ReadonlyMap<string, StackSpellView>
}

function suggestCasts(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  ctx: CastContext & { simulate: number }
): SuggestedGem[] {
  const picked = pickCasts(spells, classes, level, ctx)
  // Simulate upgrade moves the figures only: the picks stay what the ranks the log saw give.
  const figureTabs = ctx.simulate > 0 ? rankedTables(spells, classes, level, ctx) : picked.tabs
  return withFigures(picked.gems, figureTabs)
}

function pickCasts(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  ctx: CastContext
): { gems: SuggestedGem[]; tabs: Readonly<Record<BestSpellTab, BestSpellsTable>> } {
  const tabs = rankedTables(spells, classes, level, { ranks: ctx.ranks, undead: ctx.undead })
  const only = admitOnly(ctx.undead)
  const hints = hintsByNewer(castBeats(tabs, ctx.which, ctx, only))
  const oneKind = new Set(TAB_ORDER.flatMap((t) => tabs[t].shown.filter((r) => r.onlyHits !== undefined).map((r) => r.name)))
  // Every row the ranking has, so `more` can say how many did not fit.
  const set = combatSet(onlyListed(tabs, ctx, only), Number.MAX_SAFE_INTEGER, ctx.which)
  // A DoT's kind (poison, disease, curse ...): round 1 holds the best of each (spellCombatRoles.ts).
  const byName = new Map(spells.map((s) => [s.name, s] as const))
  const kinds = set.picks.map((p) => (p.tab === 'dot' ? dotKind(byName.get(p.name)) : undefined))
  const gems = set.picks.map((p, i) => ({
    name: p.name,
    ...(p.iconId === undefined ? {} : { iconId: p.iconId }),
    level: p.gainedAt,
    ...(p.loweredAt === undefined ? {} : { loweredAt: p.loweredAt }),
    ...lineOf(p.name, ctx),
    classes: p.classes,
    ...(p.rank > 0 ? { rank: p.rank } : {}),
    ...hintOf(p.name, hints),
    why: withRank(
      `${TAB_LABEL[p.tab]} #${String(p.place)}${kinds[i] === undefined ? '' : `, ${kinds[i]}`}${oneKind.has(p.name) ? ', undead only' : ''}`,
      p.rank
    )
  }))
  if (!ctx.roles) return { gems, tabs }
  // Combat: the other jobs a fight needs, after the first damage round (spellCombatRoles.ts).
  const names = (t: BestSpellTab): string[] => tabs[t].shown.map((r) => r.name)
  const at = { taken: new Set(gems.map((g) => g.name)), level, ...(ctx.views === undefined ? {} : { views: ctx.views }) }
  const roles = combatRoles(spells, ctx.rows, { heal: names('heal'), hot: names('hot') }, at)
  const strip = ({ role: _role, ...g }: RoleGem): SuggestedGem => g
  const placed = set.picks.map((p, i) => ({ gem: gems[i], tab: p.tab, place: p.place, ...(kinds[i] === undefined ? {} : { kind: kinds[i] }) }))
  const order = { first: roles.first.map(strip), low: roles.low.map(strip), later: roles.later.map(strip) }
  return { gems: combatGemOrder(placed, order, ctx.gems), tabs }
}

/** Older rung (case folded) -> its hint against the newer listed rung, for each one the log saw beat it. */
function rankedBeats(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  ctx: PickContext
): Map<string, UpgradeHint> {
  if (ctx.ranks === null) return new Map()
  const tabs = rankedTables(spells, classes, level, { ranks: ctx.ranks, undead: false })
  const casts = castBeats(tabs, TAB_ORDER, ctx, admitOnly(false))
  const tierOf = (name: string): number => seenRank(ctx.ranks, name)
  const cands = loadoutCandidates(spells, classes, DEFAULT_STAT_WEIGHTS, { level, tierOf }).filter((c) => c.pet !== true)
  const out = new Map<string, UpgradeHint>()
  for (const b of [...casts, ...buffBeats(cands, ctx)]) {
    if (!out.has(fold(b.older))) out.set(fold(b.older), { older: b.older, rank: b.rank, side: b.side })
  }
  return out
}

/** Every gem the kind's ranking has, best first, and the buff side's extras on Buffs and Pet. */
function pickAll(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  query: SuggestQuery & { gems: number }
): { side: BuffSideResult | null; all: SuggestedGem[] } {
  const { kind } = query
  const ctx = pickContext(spells, classes, level, { cap: query.cap, ranks: query.ranks })
  const simulate = query.simulate ?? 0
  if (isBuffKind(kind)) {
    const side = suggestBuffSide(spells, classes, level, { ...ctx, side: kind === 'buff' ? 'self' : kind, views: query.views, party: query.party, simulate, seen: query.seen })
    return { side, all: side.gems }
  }
  const all = suggestCasts(spells, classes, level, {
    ...ctx,
    which: kind === 'heal' ? COMBAT_TABLES.heals : COMBAT_TABLES.combat,
    undead: query.undead === true,
    roles: kind === 'damage',
    gems: query.gems,
    ...(query.views === undefined ? {} : { views: query.views }),
    simulate
  })
  return { side: null, all }
}

/**
 * The suggested set of one kind for the classes and level: best first, trimmed to the gem count.
 * Empty with no classes. Read only: a list to memorize by hand.
 */
export function suggestSpellSet(
  data: LevelUnlockData,
  classes: readonly ClassAbbr[],
  level: number,
  query: SuggestQuery
): SuggestedSet {
  const { kind } = query
  const gemCount = query.gems ?? SPELL_SET_GEMS
  const label = SUGGEST_PANE_KINDS.find((k) => k.kind === kind)?.label ?? kind
  if (classes.length === 0) return { kind, label, gems: [], gemCount, more: 0 }
  const moted = moteDownFor(data, classes, level, query)
  const picked = pickAll(moted.data.spells, classes, level, { ...query, gems: gemCount, ranks: moted.ranks })
  const { side } = picked
  const all = withNeeds(picked.all, moted.needs)
  const more = Math.max(0, all.length - gemCount)
  const shown = all.slice(0, gemCount)
  const buffs = side === null ? {} : { buffs: { ...side.side, totals: side.totalsFor(shown.map((g) => g.name)) } }
  const { known } = query
  if (known === undefined || known === null) return { kind, label, gems: shown, gemCount, more, ...buffs }
  const gems = shown.map((g) => ({ ...g, seen: isKnown(g.name, known) }))
  return { kind, label, gems, gemCount, more, unseen: gems.filter((g) => !g.seen).length, ...buffs }
}

/** "Frost Shock (rank IV)", or the bare name when no rank above base was seen or ranks are hidden. */
export function gemLabel(g: { name: string; rank?: number }, showRank = true): string {
  return showRank && g.rank !== undefined && g.rank > 0 ? `${g.name} (rank ${romanRank(g.rank)})` : g.name
}

/**
 * The suggestion as text to paste or keep beside the game: one gem a line, in gem order. The seen
 * rank follows a name unless `showRanks` is false (owner, 2026-11-30: "give them a setting or toggle
 * to hide it"; the setting is shared with the overlay, spellSetOverlay.ts).
 */
export function suggestedSetText(set: SuggestedSet, classes: readonly ClassAbbr[], level: number, showRanks = true): string {
  const head = `Suggested ${set.label.toLowerCase()} set, ${classes.join(' / ')} level ${String(level)}`
  const lines = set.gems.map(
    (g, i) =>
      `${String(i + 1)}. ${gemLabel(g, showRanks)} (L${gainWords(g.level, g.loweredAt)})${g.line === undefined ? '' : ` - ${g.line}`}` +
      (g.seen === false ? ' (not seen in your spellbook)' : '') +
      (g.needs === undefined ? '' : ` (${moteDownText(g.needs, level)})`)
  )
  return [head, ...lines].join('\n')
}

// =================================================================================================
// COMPARE A SAVED SET
// =================================================================================================

/** One saved gem that a newer rung of its line replaces at this level. */
export interface OlderGem {
  have: string
  newest: string
  newestLevel: number
  line?: string
  /** The log saw `have` at a rank where it is worth more than `newest`: upgrade `newest`. */
  upgrade?: UpgradeHint
}

/** What a saved set holds against the Lines tab. */
export interface SavedSetCompare {
  older: OlderGem[]
  /** Saved gems that are already the newest rung of their line here. */
  current: number
}

/**
 * Which of a saved set's spells are older rungs than the newest you can memorize at this level,
 * each with the rung that replaces it. A spell no ladder places, or one not yours, is not counted.
 * With `ranks`, an older rung the log saw at a rank where it beats its newer rung is still older
 * (the newer rung always wins, owner 2026-11-30), and carries the upgrade hint.
 */
export function compareSavedSet(
  saved: readonly string[],
  spells: readonly UnlockSpell[],
  at: { classes: readonly ClassAbbr[]; level: number; cap?: number; ranks?: ObservedSpellRanksSnap | null }
): SavedSetCompare {
  const { classes, level, cap } = at
  const ctx = pickContext(spells, classes, level, { cap, ranks: at.ranks })
  const rows = new Map([...ctx.rows].map(([name, p]) => [fold(name), p] as const))
  const ladder = forwardLadder(spells)
  const beats = rankedBeats(spells, classes, level, ctx)
  const older: OlderGem[] = []
  let current = 0
  for (const have of saved) {
    if (rows.has(fold(have))) {
      current++
      continue
    }
    const newer = newerListed(have, ladder, rows)
    if (newer === undefined) continue
    const upgrade = beats.get(fold(have))
    older.push({
      have,
      newest: newer.name,
      newestLevel: newer.gainedAt,
      ...(newer.line === undefined ? {} : { line: newer.line }),
      ...(upgrade === undefined ? {} : { upgrade: { ...upgrade, older: have } })
    })
  }
  return { older, current }
}

// =================================================================================================
// A SAVED SET BESIDE THE SUGGESTION
// =================================================================================================
//
// Owner, 2026-11-30: "yes compare set vs suggested (the positioning doesn't matter). so if you have
// spell A, spell C, spell B, spell K and the suggestion is spell B, spell C, Spell K, Spell D it
// should try to put the same spells across from each other or something, and dim them or something
// so they are more obvious which ones are different". Gem order is ignored; spells are matched.

/**
 * One row of the side by side. `same`: the spell is in both. `older`: your gem is an older rung of
 * the suggested gem's line (upgrade to it). `yours`: only in your set. `suggested`: only in the
 * suggestion.
 */
export type SpellSetPairKind = 'same' | 'older' | 'yours' | 'suggested'

export interface SpellSetPair<G> {
  kind: SpellSetPairKind
  /** Your gem, as the file names it; absent on a `suggested` row. */
  saved?: string
  /** The suggested gem; absent on a `yours` row. */
  suggested?: G
  /**
   * The newer rung that replaces your gem at this level (`compareSavedSet`): on an `older` row the
   * suggested gem itself; on a `yours` row a rung the suggestion did not pick.
   */
  older?: OlderGem
}

export interface SpellSetPairing<G> {
  /** Matched rows first (same, then older rungs, in suggestion order), then yours, then suggested. */
  pairs: SpellSetPair<G>[]
  /** Rows matched across: `same` plus `older`. */
  matched: number
  /** Of those, older rungs. */
  older: number
  yours: number
  suggested: number
  /** Gems in the suggestion. */
  total: number
}

const APOSTROPHES = /[`'’]/g
/** A name as the same spell: case, outer spaces and apostrophes folded (rank suffix kept). */
const sameKey = (name: string): string => fold(name.trim().replace(APOSTROPHES, ''))

/**
 * Pair a saved set's gems with the suggestion's, the same spell across from each other. Matched in
 * three passes, each over what the earlier ones left: (1) the same spell, case and apostrophes
 * folded; (2) an older rung `compareSavedSet` finds whose newer rung is a suggested gem; (3) the same
 * name once a rank suffix ("Clarity II") is folded: an older row when your rank is the lower, else
 * the same. A suggested gem is paired at most once, so of two older rungs of one line only the first
 * is matched and the other is yours alone, still naming its newer rung.
 */
export function pairSavedWithSuggested<G extends { name: string; level: number }>(
  saved: readonly string[],
  suggested: readonly G[],
  spells: readonly UnlockSpell[],
  at: { classes: readonly ClassAbbr[]; level: number; cap?: number; ranks?: ObservedSpellRanksSnap | null }
): SpellSetPairing<G> {
  const olderOf = new Map(compareSavedSet(saved, spells, at).older.map((o) => [fold(o.have), o] as const))
  const mate = new Array<number>(saved.length).fill(-1)
  const kindOf = new Array<SpellSetPairKind>(saved.length).fill('yours')
  const taken = new Set<number>()
  const claim = (i: number, match: (g: G) => boolean, kind: (g: G) => SpellSetPairKind): void => {
    if (mate[i] !== -1) return
    const j = suggested.findIndex((g, k) => !taken.has(k) && match(g))
    if (j === -1) return
    mate[i] = j
    kindOf[i] = kind(suggested[j])
    taken.add(j)
  }
  saved.forEach((name, i) => claim(i, (g) => sameKey(g.name) === sameKey(name), () => 'same'))
  saved.forEach((name, i) => {
    const o = olderOf.get(fold(name))
    if (o !== undefined) claim(i, (g) => sameKey(g.name) === sameKey(o.newest), () => 'older')
  })
  saved.forEach((name, i) =>
    claim(
      i,
      (g) => spellLineKey(g.name) === spellLineKey(name),
      (g) => (parseSpellRank(name).rank < parseSpellRank(g.name).rank ? 'older' : 'same')
    )
  )
  const rowOf = (i: number): SpellSetPair<G> => {
    const j = mate[i]
    const o = olderOf.get(fold(saved[i]))
    if (j === -1) return { kind: 'yours', saved: saved[i], ...(o === undefined ? {} : { older: o }) }
    const g = suggested[j]
    if (kindOf[i] === 'same') return { kind: 'same', saved: saved[i], suggested: g }
    const older = o !== undefined && sameKey(o.newest) === sameKey(g.name) ? o : { have: saved[i], newest: g.name, newestLevel: g.level }
    return { kind: 'older', saved: saved[i], suggested: g, older }
  }
  const bySuggestion = (kind: SpellSetPairKind): SpellSetPair<G>[] =>
    saved
      .map((_, i) => i)
      .filter((i) => mate[i] !== -1 && kindOf[i] === kind)
      .sort((a, b) => mate[a] - mate[b])
      .map(rowOf)
  const same = bySuggestion('same')
  const older = bySuggestion('older')
  const yours = saved.map((_, i) => i).filter((i) => mate[i] === -1).map(rowOf)
  const theirs = suggested.flatMap((g, j): SpellSetPair<G>[] => (taken.has(j) ? [] : [{ kind: 'suggested', suggested: g }]))
  return {
    pairs: [...same, ...older, ...yours, ...theirs],
    matched: same.length + older.length,
    older: older.length,
    yours: yours.length,
    suggested: theirs.length,
    total: suggested.length
  }
}

/**
 * "7 of 14 the same; 2 older rungs of a suggested spell; 3 only in yours; 5 only in the suggestion".
 * An older rung is matched across but not counted as the same: it wants the upgrade.
 */
export function pairingSummary(p: Pick<SpellSetPairing<unknown>, 'matched' | 'older' | 'yours' | 'suggested' | 'total'>): string {
  const olderPart = p.older > 0 ? `; ${String(p.older)} ${p.older === 1 ? 'older rung' : 'older rungs'} of a suggested spell` : ''
  return `${String(p.matched - p.older)} of ${String(p.total)} the same${olderPart}; ${String(p.yours)} only in yours; ${String(p.suggested)} only in the suggestion`
}

/** One saved set to pick for the compare: its label and its spells by name. */
export interface SavedSetChoice {
  key: string
  label: string
  /** The set's own name, without the character. */
  name: string
  spells: string[]
}

/**
 * Every saved set across the character files, the player's own character's first, for the
 * compare picker. Labels carry the character when more than one file has sets.
 */
export function savedSetChoices(reply: SpellSetFiles | null, me?: string): SavedSetChoice[] {
  if (reply === null) return []
  const mine = (c: string): number => (c.toLowerCase() === me?.toLowerCase() ? 0 : 1)
  const files = [...reply.files].sort((a, b) => mine(a.character) - mine(b.character))
  const many = files.length > 1
  return files.flatMap((f) =>
    spellSetRows(f, reply.names).map((r) => ({
      key: `${f.file}|${String(r.slot)}`,
      label: many ? `${f.character} (loadout ${String(f.loadout)}): ${r.name}` : r.name,
      name: r.name,
      spells: r.spells
    }))
  )
}

/**
 * The names the buff suggestion asks the player's spell file about for exact stacking verdicts
 * (`useLoadoutViews`): each candidate's own name, or its recourse's (`stackAs`).
 */
export function suggestStackNames(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  party: readonly PartyMember[] = []
): string[] {
  if (classes.length === 0) return []
  const pool = partyCandidates(spells, classes, party, { weights: DEFAULT_STAT_WEIGHTS, query: { level } })
  return pool.candidates.map((c) => c.stackAs ?? c.name)
}
