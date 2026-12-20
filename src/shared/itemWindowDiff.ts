// shared/itemWindowDiff.ts - an item window the player captured, against the wiki page the data already
// holds for that item (owner, 2026-12-06, AH1: "sure we can have that but it needs to be intuitive for
// the user, a normal copy should just copy, but they need a <> compare").
//
// Before this, a capture of an item the wiki already had a page for was ignored (CaptureBar.tsx). His
// Unjeweled Dragon Head Hilt window read "No Trade, Quest" while the page said "Magic Item, Lore Item,
// No Drop": the page was out of date and nothing said so. Now such a capture is compared field by field
// and, when something differs, it becomes an Items "Update page" row (gapJob.ts) whose Copy is the page
// built from the window and whose "<> Compare" button shows the two side by side (WindowCompare.tsx).
//
// ONLY WHAT THE WINDOW READ IS COMPARED. OCR may miss a line; a field the window did not show is never a
// difference (the page keeps it). A field the window shows and the page lacks is one. A `+N` window's
// numbers are that tier's, so only its +0 statsblock (itemDelevel.ts) or else its non-number fields
// (flags, size, weight, class, race, slot) are compared. The icon only when the match is trusted
// (`ICON_FIT_MAX`). Pure (tests/itemWindowDiff.test.mts).

import { parseStatsBlock, type ItemStatBlock } from './itemStats'
import type { ItemWindowRead } from './itemWindow'
import { normalizeStatKey } from './itemUpgrade'

/** One field the window and the page state differently: its words, the page's value and the window's. */
export interface WindowDiff {
  field: string
  wiki: string
  game: string
}

/** What a known item's out-of-date page needs (`GapRow.windowUpdate`): the page, what differs, and both sides whole. */
export interface WindowUpdate {
  page: string
  diffs: WindowDiff[]
  /** the page's stat block as the data holds it */
  wikiStats: string
  /** the window's stat block, in the page's own layout (itemWindow.ts) */
  gameStats: string
  wikiIcon?: number
  gameIcon?: number
}

/** The page's side of a comparison: what the item data holds (`ItemKnowledge`). */
export interface WikiItemSide {
  page?: string
  statsBlock?: string
  stats?: ItemStatBlock
  iconId?: number
}

/** An icon match of the window: the best fit and whether it is good enough to state (`ICON_FIT_MAX`). */
export interface WindowIcon {
  id: number
  trusted: boolean
}

const NONE = '-'

/**
 * A flag as one key: case, the old `Item` suffix (`Magic Item`, `Lore Item`) and the old name of No Trade
 * (`No Drop`, which the game renamed) do not make a difference on their own.
 */
function flagKey(flag: string): string {
  const f = flag.trim().toLowerCase().replace(/\s+/g, ' ').replace(/ item$/, '')
  return f === 'no drop' || f === 'nodrop' ? 'no trade' : f
}

const listKey = (xs: readonly string[] | undefined): string =>
  [...new Set((xs ?? []).map((x) => x.trim().toUpperCase()).filter(Boolean))].sort().join(' ')

const shown = (xs: readonly string[] | undefined): string => (xs === undefined || xs.length === 0 ? NONE : xs.join(', '))

function flagDiff(wiki: ItemStatBlock, game: ItemStatBlock): WindowDiff | undefined {
  if (game.flags.length === 0) return undefined
  const a = [...new Set(wiki.flags.map(flagKey))].sort().join('|')
  const b = [...new Set(game.flags.map(flagKey))].sort().join('|')
  return a === b ? undefined : { field: 'flags', wiki: shown(wiki.flags), game: shown(game.flags) }
}

/** A text field the window shows (size, slot): a difference when the page lacks it or says otherwise. */
function textDiff(field: string, wiki: string | undefined, game: string | undefined): WindowDiff | undefined {
  if (game === undefined || game.trim() === '') return undefined
  const same = wiki?.trim().toUpperCase() === game.trim().toUpperCase()
  return same ? undefined : { field, wiki: wiki ?? NONE, game }
}

/** Weight as a number: `0.5` and `.5` and `0.50` are one weight. */
function weightDiff(wiki: string | undefined, game: string | undefined): WindowDiff | undefined {
  if (game === undefined || game.trim() === '') return undefined
  const w = wiki === undefined ? NaN : Number.parseFloat(wiki)
  const g = Number.parseFloat(game)
  if (Number.isFinite(g) && Number.isFinite(w) && Math.abs(w - g) < 0.001) return undefined
  return { field: 'weight', wiki: wiki ?? NONE, game }
}

function listDiff(field: string, wiki: readonly string[] | undefined, game: readonly string[] | undefined): WindowDiff | undefined {
  if (game === undefined || game.length === 0) return undefined
  return listKey(wiki) === listKey(game) ? undefined : { field, wiki: shown(wiki), game: shown(game) }
}

const statValue = (v: string): string => v.replace(/^\+/, '').trim().toUpperCase()

/**
 * A worked-back number exactly one above the page's, from a `+N` window read since the Kunark patch, that the
 * window fix's other reading would take back to the page's own (`ItemWindowRead.oneLower`, itemDelevel.ts
 * `windowFixNote`): how the fixed window takes Backstab between tiers is not settled, so it is not called a difference.
 * Any other gap still is, and so is every number the other reading does not move.
 */
function oneHighAfterFix(oneLower: ReadonlySet<string>, key: string, wiki: string | undefined, game: string): boolean {
  if (wiki === undefined || !oneLower.has(normalizeStatKey(key))) return false
  const w = Number(statValue(wiki))
  const g = Number(statValue(game))
  return Number.isInteger(w) && Number.isInteger(g) && g - w === 1
}

/** The keys a one-point gap is forgiven on (`oneHighAfterFix`): a `+N` window's `oneLower`, none for a +0 window. */
const oneLowerOf = (read: ItemWindowRead, tiered: boolean): ReadonlySet<string> => new Set(tiered ? (read.oneLower ?? []).map(normalizeStatKey) : [])

/** Each stat and save the window shows, against the page's (a stat the window does not show is not compared). */
function statDiffs(wiki: ItemStatBlock, game: ItemStatBlock, oneLower: ReadonlySet<string>): WindowDiff[] {
  const page = new Map([...wiki.stats, ...wiki.saves].map((s) => [s.key.toUpperCase(), s.value]))
  const out: WindowDiff[] = []
  for (const s of [...game.stats, ...game.saves]) {
    const w = page.get(s.key.toUpperCase())
    if (oneHighAfterFix(oneLower, s.key, w, s.value)) continue
    if (w === undefined || statValue(w) !== statValue(s.value)) out.push({ field: s.key, wiki: w ?? NONE, game: s.value })
  }
  return [...out, ...numberDiffs(wiki, game, oneLower)]
}

/** AC, DMG and the delay, against the page's (a delay is never upgraded, so it is never in `oneLower`). */
function numberDiffs(wiki: ItemStatBlock, game: ItemStatBlock, oneLower: ReadonlySet<string>): WindowDiff[] {
  const out: WindowDiff[] = []
  for (const key of ['ac', 'dmg', 'atkDelay'] as const) {
    const g = game[key]
    const w = wiki[key]
    if (g === undefined || w === g || oneHighAfterFix(oneLower, key, w === undefined ? undefined : String(w), String(g))) continue
    out.push({ field: key === 'atkDelay' ? 'delay' : key.toUpperCase(), wiki: w === undefined ? NONE : String(w), game: String(g) })
  }
  return out
}

/** The effects the window names, against the page's names (a socket's detail is not compared). */
function effectDiff(wiki: ItemStatBlock, game: ItemStatBlock): WindowDiff | undefined {
  if (game.effects.length === 0) return undefined
  const names = (s: ItemStatBlock): string => [...new Set(s.effects.map((e) => e.name.trim().toLowerCase()))].sort().join('|')
  return names(wiki) === names(game) ? undefined : { field: 'effects', wiki: shown(wiki.effects.map((e) => e.name)), game: shown(game.effects.map((e) => e.name)) }
}

/**
 * What a captured window states otherwise than the item's page, in the order the window reads. Empty
 * when the two agree, or when the window read nothing to compare.
 */
export function itemWindowDiff(wikiSide: WikiItemSide, read: ItemWindowRead, icon?: WindowIcon): WindowDiff[] {
  const wiki = wikiSide.stats ?? parseStatsBlock(wikiSide.statsBlock ?? '')
  const tiered = (read.tier ?? 0) > 0
  const numbers = tiered ? read.baseStatsblock : read.statsblock
  const game = parseStatsBlock(read.statsblock)
  const base = numbers === undefined ? undefined : parseStatsBlock(numbers)
  const diffs = [
    flagDiff(wiki, game),
    textDiff('slot', wiki.slot, game.slot),
    textDiff('size', wiki.size, game.size),
    weightDiff(wiki.weight, game.weight),
    listDiff('class', wiki.classes, game.classes),
    listDiff('race', wiki.races, game.races),
    ...(base === undefined ? [] : statDiffs(wiki, base, oneLowerOf(read, tiered))),
    base === undefined ? undefined : effectDiff(wiki, base)
  ].filter((d): d is WindowDiff => d !== undefined)
  if (icon?.trusted === true && icon.id !== wikiSide.iconId) diffs.push({ field: 'icon', wiki: wikiSide.iconId === undefined ? NONE : String(wikiSide.iconId), game: String(icon.id) })
  return diffs
}

/** The whole update for a row, or undefined when the window and the page agree. */
export function windowUpdateOf(name: string, wikiSide: WikiItemSide, read: ItemWindowRead, icon?: WindowIcon): WindowUpdate | undefined {
  const diffs = itemWindowDiff(wikiSide, read, icon)
  if (diffs.length === 0) return undefined
  return {
    page: wikiSide.page ?? name,
    diffs,
    wikiStats: wikiSide.statsBlock ?? '',
    gameStats: read.statsblock,
    ...(wikiSide.iconId === undefined ? {} : { wikiIcon: wikiSide.iconId }),
    ...(icon?.trusted === true ? { gameIcon: icon.id } : {})
  }
}

/** One line for the row: `flags: wiki Magic Item, Lore Item, No Drop · game No Trade, Quest`. */
export function windowDiffLine(diffs: readonly WindowDiff[]): string {
  return diffs.map((d) => `${d.field}: wiki ${d.wiki} · game ${d.game}`).join('; ')
}

/** The best icon fit, trusted when it is close enough (`fitMax`, itemShotKeep.ts ICON_FIT_MAX). */
export function windowIcon(icons: readonly { id: number; score: number }[], fitMax: number): WindowIcon | undefined {
  const best = icons[0]
  return best === undefined ? undefined : { id: best.id, trusted: best.score <= fitMax }
}

/** One kept update: the item, when its window was captured, and what differs. */
export interface KeptWindowUpdate {
  name: string
  at: string
  update: WindowUpdate
}

const isDiff = (d: unknown): d is WindowDiff =>
  d !== null && typeof d === 'object' && typeof (d as WindowDiff).field === 'string' && typeof (d as WindowDiff).wiki === 'string' && typeof (d as WindowDiff).game === 'string'

function isUpdate(u: unknown): u is WindowUpdate {
  if (u === null || typeof u !== 'object') return false
  const w = u as WindowUpdate
  return typeof w.page === 'string' && Array.isArray(w.diffs) && w.diffs.every(isDiff) && typeof w.wikiStats === 'string' && typeof w.gameStats === 'string'
}

/** The kept updates, read back from storage; anything malformed dropped. */
export function keptWindowUpdatesOf(parsed: unknown): KeptWindowUpdate[] {
  if (!Array.isArray(parsed)) return []
  return parsed.filter((k): k is KeptWindowUpdate => k !== null && typeof k === 'object' && typeof (k as KeptWindowUpdate).name === 'string' && typeof (k as KeptWindowUpdate).at === 'string' && isUpdate((k as KeptWindowUpdate).update))
}

/** The list with this item's update, newest first; a second capture of the item replaces the first. */
export function withWindowUpdate(kept: readonly KeptWindowUpdate[], next: KeptWindowUpdate, keep: number): KeptWindowUpdate[] {
  const key = next.name.toLowerCase()
  return [next, ...kept.filter((k) => k.name.toLowerCase() !== key)].slice(0, keep)
}

/** Does the list hold an update for this item (any case)? */
export function hasWindowUpdate(kept: readonly KeptWindowUpdate[], name: string): boolean {
  const key = name.toLowerCase()
  return kept.some((k) => k.name.toLowerCase() === key)
}

/** The list without this item (a capture that now agrees with the page, or one the player removed). */
export function withoutWindowUpdate(kept: readonly KeptWindowUpdate[], name: string): KeptWindowUpdate[] {
  const key = name.toLowerCase()
  return kept.filter((k) => k.name.toLowerCase() !== key)
}
