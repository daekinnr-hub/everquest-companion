// eozImport.ts — the wiki's GitHub data pack (Eye of Zomm, Maergoth/EQL-EOZ branch `dataset`) folded
// into our mob data and a loot-set file. Pure: scripts/eoz-import.mts does the I/O.
//
// Owner, 2026-11-28 (replaces "never import the pack's fields"): "pull in all data, it's the official
// wiki tool and cache, but the thing to be careful on. It has a date it was created and stored. We
// need to make sure we don't REVERT changes to that EOZ cache, if we do a delta scrape, the delta
// scrape should be applied AFTER the eye of zom stuff in case he doesn't have those changes yet right?
// And yes, if we can parse the data better our rules win. Just be careful we don't get WORSE data."
//
// The rules; docs/community/audits/2026-11-28-eoz-pack-import.md has the measurements behind each:
// - REVISIONS. A pack value is taken for a page only when the pack's revisionId >= the revision our
//   caches hold for that page (`packRevVerdict`, `gate`). A page whose revision our index does
//   not record holds the pack's revision: every delta records each page it reads, so an unrecorded
//   page was not edited since the 2026-10-18 baseline (measured: 0 of 19,198 unrecorded pages have a
//   pack revision above the lowest one the indexes hold). The exception is an item-cache page the
//   delta added before 2026-11-28 (`batch-delta.json`), whose revision was never recorded: taken only
//   when our data is stamped before the pack was built.
// - PRECEDENCE. Every field both sides state stays ours: the audit found our parse equal or better
//   on each (level, zone, name, race, loc, era, classes, slots, stats, drops, icon, notes). Only
//   fields we lack are added: an NPC's class, the zones it is listed in a raid instance, and the zones
//   its categories name that its `|zone` does not; and the loot sets.
// - WHERE. The NPC fields live on the mob records, last, so a delta that reads a newer revision
//   replaces the record and the pack's values for that page go with it. The import is idempotent:
//   it first takes every pack field off, then puts back what the rules allow, so it can run before
//   the delta (wiki-delta.sh) and again after it.
// - STILL STATED (2026-12-14). A page our cache holds at a newer revision than the pack's keeps the
//   pack fields that newer text still states (`stillStated`), read from the cached wikitext: the
//   page's own `|class` (equal to the pack's class on all 642 pages held at the pack's revision,
//   measured 2026-12-14), the category zones its categories still name (683 of 683), a raid zone
//   whose Raid Encounters category it still carries. Before, a delta that re-read an NPC page for
//   another edit dropped these until the next pack: the second delta of 2026-12-14 dropped 16
//   classes, 4 raid zones and 2 category zones from re-read pages that still stated every one.

import type { LootSet, LootSetFile, MobEntry } from '../../src/shared/types'
import { wikiTitle } from './eozCompare'

/** A pack row's revision against ours: newer, the same, older (taking it would revert), or ours unknown. */
export type RevVerdict = 'newer' | 'same' | 'older' | 'unrecorded'

export function packRevVerdict(packRev: number, ours: number | undefined): RevVerdict {
  if (ours === undefined) return 'unrecorded'
  return packRev > ours ? 'newer' : packRev === ours ? 'same' : 'older'
}

/** What our caches hold of one page: the revision recorded, and whether the page is one the item index could not record. */
export interface HeldRev {
  rev?: number
  /** an item-cache page the delta added whose revision no index records (see the header) */
  unindexed?: boolean
}

export type RevLookup = (title: string) => HeldRev | undefined

/** The wikitext our caches hold of a page, at the revision its index records (a delta writes both together). */
export type TextLookup = (title: string) => string | undefined

/** A template field's value on its own `| key = value` line, as the page writes it, or undefined. */
export function templateField(text: string, key: string): string | undefined {
  return new RegExp(`^[ \\t]*\\|[ \\t]*${key}[ \\t]*=(.*)$`, 'im').exec(text)?.[1]
}

/** The page's categories as written: `[[Category: Raid Encounters]]` is `Raid Encounters`. */
export function pageCategories(text: string): string[] {
  return [...text.matchAll(/\[\[\s*Category\s*:\s*([^\]|]+?)\s*(?:\|[^\]]*)?\]\]/gi)].map((m) => m[1].replace(/_/g, ' ').trim())
}

/** Why a pack value for a page was or was not taken. */
export type Gate = 'taken' | 'older' | 'unindexed'

/**
 * The revision rule for one page. `packFirst`: our data was stamped no later than the pack was
 * built, so the pack holds every page at our revision or a later one.
 */
export function gate(title: string, packRev: number, held: RevLookup, packFirst: boolean): Gate {
  const h = held(wikiTitle(title))
  const v = packRevVerdict(packRev, h?.rev)
  if (v === 'older') return 'older'
  if (v === 'unrecorded' && h?.unindexed === true && !packFirst) return 'unindexed'
  return 'taken'
}

/** Values a page's `|class` writes that state nothing (`?`, `Unknown`, `''Need Info''`). */
const NO_CLASS = /^(?:\?+|unknown|need info|n\/a|none|-+|various)$/i

/**
 * The pack's `class` with the markup it leaves on taken off (`''Merchant''`, `[[Merchant]]`), or
 * undefined when it states nothing. The wiki's own value otherwise, as gen-mob-races keeps races:
 * `GM Warrior`, `Banker`, `Shadowknight` stay as written; folding them is a reader's job.
 */
export function packClass(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw
    .split('\n')[0]
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[\[|\]\]|''+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return s === '' || NO_CLASS.test(s) ? undefined : s
}

// ---- the pack's rows, as this import reads them ------------------------------------------------

export interface PackInstanceSource {
  wikiTitle: string
  revisionId: number
  section?: string
  reason?: string
}
export interface PackNpcRow {
  wikiTitle: string
  revisionId: number
  zone?: string
  class?: string
  raidInstance?: boolean
  instanceSources?: PackInstanceSource[]
  categoryZones?: string[]
}
export interface PackLootSet {
  items?: string[]
  complete?: boolean
  possibleItems?: string[]
  source?: { wikiTitle: string; revisionId: number }
}
export interface ImportPack {
  meta: { generatedAt: string; version?: string }
  npcs: PackNpcRow[]
  lootSets?: Record<string, PackLootSet>
}

/** The mob-record fields the pack fills: kept in one list so the import can take them all off first. */
export const PACK_MOB_FIELDS = ['class', 'raidZones', 'categoryZones'] as const
type PackMobField = (typeof PACK_MOB_FIELDS)[number]

/** A record without any pack field, so a re-run starts from our own parse. */
export function withoutPackFields<T extends MobEntry>(m: T): T {
  if (!PACK_MOB_FIELDS.some((f) => f in m)) return m
  const keys = new Set<string>(PACK_MOB_FIELDS)
  return Object.fromEntries(Object.entries(m).filter(([k]) => !keys.has(k))) as T
}

/** A skipped page as the report names it: its title, why, and both revisions. */
function skipOf(title: string, why: Gate, pack: number, held: RevLookup): PageSkip {
  const ours = held(wikiTitle(title))?.rev
  return { title, why, pack, ...(ours === undefined ? {} : { ours }) }
}

export interface PageSkip {
  title: string
  why: Gate
  pack: number
  ours?: number
}

export interface MobImport {
  mobs: MobEntry[]
  /** pages whose pack row was not taken, and why */
  skipped: PageSkip[]
  /** raid-instance rows dropped because the zone page that lists them is newer in our cache */
  raidRowsSkipped: number
  /** pages newer in our cache than in the pack that kept pack fields their newer text still states */
  restated: string[]
}

/** The pack's reason for a raid row its NPC's own page sources. */
const RAID_CATEGORY_REASON = 'Raid Encounters category'

/**
 * The zones a raid-instance row names, when its sources pass the revision rule. A source on the
 * NPC's own page (the Raid Encounters category) is the page's own gate, or, for a page our cache
 * holds at a newer revision, `ownStated` (the newer text still states it); a zone page's "Raid
 * Instance" section is checked against that zone page's revision.
 */
function raidZonesOf(
  rows: PackNpcRow[],
  held: RevLookup,
  packFirst: boolean,
  ownStated?: (r: PackNpcRow, own: PackInstanceSource[]) => boolean
): { zones: string[]; skipped: number } {
  const zones: string[] = []
  let skipped = 0
  for (const r of rows) {
    if (r.raidInstance !== true || !r.zone) continue
    const all = r.instanceSources ?? []
    const own = all.filter((s) => wikiTitle(s.wikiTitle) === wikiTitle(r.wikiTitle))
    const sources = all.filter((s) => wikiTitle(s.wikiTitle) !== wikiTitle(r.wikiTitle))
    if (sources.some((s) => gate(s.wikiTitle, s.revisionId, held, packFirst) !== 'taken')) {
      skipped++
      continue
    }
    if (ownStated !== undefined && !ownStated(r, own)) continue
    if (!zones.includes(r.zone)) zones.push(r.zone)
  }
  return { zones, skipped }
}

/**
 * The pack fields a page our cache holds at a newer revision still states, read from that newer
 * text (the header, STILL STATED): its own `|class`, read as the pack reads it; each category zone
 * its categories still name; a raid row sourced on the page itself only while the page is still in
 * the Raid Encounters category and the row's zone is still the record's, a row sourced on a zone
 * page as before. A row with no source at all is not taken: nothing says it still holds.
 */
function stillStated(
  m: MobEntry,
  rows: PackNpcRow[],
  text: string,
  opts: { held: RevLookup; packFirst: boolean; sameZone: (a: string, b: string) => boolean }
): { add: Partial<Record<PackMobField, unknown>>; raidSkipped: number } {
  const cats = pageCategories(text)
  const named = (z: string, among: readonly string[]): boolean =>
    zoneParts(z).some((part) => among.some((o) => opts.sameZone(o, part) || nearSpelling(o, part)))
  const inRaids = cats.some((c) => c.toLowerCase() === 'raid encounters')
  const ourZones = (m.zones ?? []).flatMap(zoneParts)
  const add: Partial<Record<PackMobField, unknown>> = {}
  const cls = packClass(templateField(text, 'class'))
  if (cls !== undefined) add.class = cls
  const raid = raidZonesOf(rows, opts.held, opts.packFirst, (r, own) =>
    own.length === 0
      ? (r.instanceSources ?? []).length > 0
      : inRaids && own.every((s) => s.reason === RAID_CATEGORY_REASON) && named(r.zone ?? '', ourZones)
  )
  if (raid.zones.length > 0) add.raidZones = raid.zones
  const row = rows[0]
  const cz = categoryZonesOf(m, { ...row, categoryZones: (row.categoryZones ?? []).filter((z) => named(z, cats)) }, opts.sameZone)
  if (cz) add.categoryZones = cz
  return { add, raidSkipped: raid.skipped }
}

/** The pack's category zones, only when they name a zone our `|zone` list does not (the rest is a copy of ours). */
function categoryZonesOf(m: MobEntry, row: PackNpcRow, sameZone: (a: string, b: string) => boolean): string[] | undefined {
  const cz = (row.categoryZones ?? []).filter((z) => z.trim() !== '')
  const ours = (m.zones ?? []).flatMap(zoneParts)
  // The pack names some places as one zone `Greater Faydark / Kelethin`; either half is ours.
  const known = (z: string): boolean => zoneParts(z).some((part) => ours.some((o) => sameZone(o, part) || nearSpelling(o, part)))
  return cz.some((z) => !known(z)) ? cz : undefined
}

const zoneParts = (z: string): string[] => z.split(/\s+\/\s+/).map((p) => p.trim()).filter(Boolean)

/** One letter apart, for names of six letters or more: `Kael Drakkel` is the pack's `Kael Drakkal`. */
export function nearSpelling(a: string, b: string): boolean {
  const x = a.toLowerCase().replace(/[^a-z]/g, '')
  const y = b.toLowerCase().replace(/[^a-z]/g, '')
  if (x === y) return true
  if (Math.min(x.length, y.length) < 6 || Math.abs(x.length - y.length) > 1) return false
  let i = 0
  while (i < x.length && i < y.length && x[i] === y[i]) i++
  const rest = (p: string, q: string): boolean => p.slice(i + 1) === q.slice(i + 1) || p.slice(i + 1) === q.slice(i) || p.slice(i) === q.slice(i + 1)
  return rest(x, y)
}

/**
 * The pack's NPC fields onto our mob records, under the revision rule. `sameZone` is the app's zone
 * fold (two spellings of one place). Records keep their order; a record the pack has no row for, or
 * whose row is not taken, ends with no pack field at all, except a page our cache holds at a newer
 * revision, which keeps what `heldText` shows that newer revision still states (`stillStated`).
 */
export function importMobs(
  mobs: readonly MobEntry[],
  pack: ImportPack,
  held: RevLookup,
  opts: { packFirst: boolean; sameZone: (a: string, b: string) => boolean; heldText?: TextLookup }
): MobImport {
  const rowsByTitle = new Map<string, PackNpcRow[]>()
  for (const r of pack.npcs) {
    const t = wikiTitle(r.wikiTitle)
    rowsByTitle.set(t, [...(rowsByTitle.get(t) ?? []), r])
  }
  const skipped: PageSkip[] = []
  const restated: string[] = []
  let raidRowsSkipped = 0
  const out = mobs.map((m0) => {
    const m = withoutPackFields(m0)
    const title = wikiTitle(m.page)
    const rows = rowsByTitle.get(title)
    if (!rows) return m
    const row = rows[0]
    const g = gate(title, row.revisionId, held, opts.packFirst)
    if (g !== 'taken') {
      skipped.push(skipOf(title, g, row.revisionId, held))
      const text = g === 'older' ? opts.heldText?.(title) : undefined
      if (text === undefined) return m
      const still = stillStated(m, rows, text, { ...opts, held })
      raidRowsSkipped += still.raidSkipped
      if (Object.keys(still.add).length === 0) return m
      restated.push(m.page)
      return { ...m, ...still.add } as MobEntry
    }
    const add: Partial<Record<PackMobField, unknown>> = {}
    const cls = packClass(row.class)
    if (cls !== undefined) add.class = cls
    const raid = raidZonesOf(rows, held, opts.packFirst)
    raidRowsSkipped += raid.skipped
    if (raid.zones.length > 0) add.raidZones = raid.zones
    const cz = categoryZonesOf(m, row, opts.sameZone)
    if (cz) add.categoryZones = cz
    return Object.keys(add).length > 0 ? ({ ...m, ...add } as MobEntry) : m
  })
  return { mobs: out, skipped, raidRowsSkipped, restated }
}

// ---- loot sets ---------------------------------------------------------------------------------

export interface LootSetImport {
  file: LootSetFile
  skipped: PageSkip[]
}

/**
 * The pack's loot sets (the wiki's armour and weapon set pages), each under its set page's revision.
 * Lean on purpose: `possibleItems` only where it differs from `items`, `incomplete` only when the
 * pack says the list is not complete. A set whose page we hold at a newer revision is left out.
 */
export function importLootSets(pack: ImportPack, held: RevLookup, packFirst: boolean, source: string): LootSetImport {
  const sets: Record<string, LootSet> = {}
  const skipped: PageSkip[] = []
  for (const [name, s] of Object.entries(pack.lootSets ?? {}).sort((a, b) => a[0].localeCompare(b[0]))) {
    const src = s.source ?? { wikiTitle: name, revisionId: 0 }
    const g = gate(src.wikiTitle, src.revisionId, held, packFirst)
    if (g !== 'taken') skipped.push(skipOf(src.wikiTitle, g, src.revisionId, held))
    else sets[name] = leanSet(name, s, src)
  }
  return { file: { source, packVersion: pack.meta.version ?? '', packBuiltAt: pack.meta.generatedAt, sets }, skipped }
}

function leanSet(name: string, s: PackLootSet, src: { wikiTitle: string; revisionId: number }): LootSet {
  const items = [...(s.items ?? [])]
  const possible = s.possibleItems ?? []
  const samePossible = possible.length === items.length && possible.every((p) => items.includes(p))
  return {
    items,
    ...(s.complete === false ? { incomplete: true as const } : {}),
    ...(possible.length > 0 && !samePossible ? { possibleItems: [...possible] } : {}),
    ...(wikiTitle(src.wikiTitle) === wikiTitle(name) ? {} : { page: src.wikiTitle }),
    rev: src.revisionId
  }
}

// ---- the run's report ------------------------------------------------------------------------

export interface FieldChange {
  added: number
  changed: number
  removed: number
  examples: string[]
}

/** Per pack field, how many records gained, changed or lost it between two copies of the mob list. */
export function packFieldChanges(before: readonly MobEntry[], after: readonly MobEntry[]): Record<PackMobField, FieldChange> {
  const prev = new Map(before.map((m) => [m.page, m]))
  const out = Object.fromEntries(PACK_MOB_FIELDS.map((f) => [f, { added: 0, changed: 0, removed: 0, examples: [] as string[] }])) as Record<PackMobField, FieldChange>
  const pairs: [string, MobEntry | undefined, MobEntry | undefined][] = after.map((m) => [m.page, prev.get(m.page), m])
  const kept = new Set(after.map((m) => m.page))
  for (const p of before) if (!kept.has(p.page)) pairs.push([p.page, p, undefined])
  for (const [page, a, b] of pairs) {
    for (const f of PACK_MOB_FIELDS) {
      const kind = changeKind(a?.[f], b?.[f])
      if (kind === null) continue
      out[f][kind]++
      if (out[f].examples.length < 5) out[f].examples.push(`${page}: ${JSON.stringify(a?.[f] ?? null)} -> ${JSON.stringify(b?.[f] ?? null)}`)
    }
  }
  return out
}

function changeKind(a: unknown, b: unknown): 'added' | 'changed' | 'removed' | null {
  if (a === undefined) return b === undefined ? null : 'added'
  if (b === undefined) return 'removed'
  return JSON.stringify(a) === JSON.stringify(b) ? null : 'changed'
}

/** Sets added, changed or removed between two loot-set files. */
export function lootSetChanges(before: LootSetFile | null, after: LootSetFile): FieldChange {
  const a = before?.sets ?? {}
  const b = after.sets
  const c: FieldChange = { added: 0, changed: 0, removed: 0, examples: [] }
  const ex = (s: string): void => {
    if (c.examples.length < 5) c.examples.push(s)
  }
  for (const [k, v] of Object.entries(b)) {
    if (!(k in a)) {
      c.added++
      ex(`+${k}`)
    } else if (JSON.stringify({ ...a[k], rev: 0 }) !== JSON.stringify({ ...v, rev: 0 })) {
      c.changed++
      ex(`~${k}`)
    }
  }
  for (const k of Object.keys(a)) {
    if (!(k in b)) {
      c.removed++
      ex(`-${k}`)
    }
  }
  return c
}

/** One line per field: `class +12 ~3 -1`. */
export function changeLine(name: string, c: FieldChange): string {
  return `${name} +${String(c.added)} ~${String(c.changed)} -${String(c.removed)}`
}
