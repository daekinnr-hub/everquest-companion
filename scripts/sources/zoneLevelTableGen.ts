// scripts/sources/zoneLevelTableGen.ts - builds the Where to level table (src/shared/zoneLevelTable.ts's
// `LevelTable`) from the committed data alone: the wiki's recommended levels and ZEM
// (src/shared/zoneRecommended.json), the two players' measured ZEM (src/shared/zemMeasured.json) and the
// bestiary (mobs.json through the Maps tab's own band fold, zoneBands.ts). No network. Run by
// scripts/gen-zone-level-table.mts (the wiki delta runs that), and by tests/zoneLevelTable.test.mts to
// pin that the committed file is what this gives today.
//
// DATE-FREE: nothing here reads the clock or the player's expansion choices. Every mob is kept, staged by
// the era it counts from (its data-build flag and banner, `mobEraRank`: the rule `mobEra.mobOutOfEra`
// applies, minus the player's log), so a release day changes nothing until the data does.

import { levelCapNow } from '../../src/shared/eraScope'
import { ERA_ORDER, eraBadge, eraFromTag, eraRank } from '../../src/shared/planner/era'
import { mobIsRaidOnly } from '../../src/shared/raidOnly'
import { mobIsTownsfolk, levelFences, zoneLevelBand } from '../../src/shared/zoneLevels'
import { zoneEntryFromCatalog, zoneEntryFor } from '../../src/shared/zones'
import { ZONE_RECOMMENDED } from '../../src/shared/zoneRecommended'
import type { MobEntry } from '../../src/shared/mobTypes'
import type { BakedZone, LevelTable, TableSpan, TableZone, ZoneStage } from '../../src/shared/zoneLevelTable'
import { deriveDot, levelSteps, resolveZem } from '../../src/shared/zoneLevelTableBuild'
import { ALWAYS_RETIRED, zoneRowsOf } from '../../src/shared/zoneRows'
import MEASURED from '../../src/shared/zemMeasured.json'

/** The zone the measured ratios are taken against; its wiki ZEM is the scale (the logs give ratios only). */
const ANCHOR = 'The Ruins of Old Guk'
/** How many left-out names a row's hover lists before "...". */
const LIST = 3

interface MeasuredRow {
  zone: string
  zemRelative: number
}

/** A catalog level's first number (`11-13` is 11), the Maps tab's `sortLevel`. */
const sortLevel = (m: MobEntry): number | null => {
  const x = /\d+/.exec(m.level ?? '')
  return x ? Number(x[0]) : null
}

const stemOf = (name: string): string | null => (zoneEntryFromCatalog(name) ?? zoneEntryFor(name))?.short ?? null

type Rec = typeof ZONE_RECOMMENDED
type RecRow = Rec['levels'][number]

/** The ZEM inputs every zone shares: the wiki's percents by stem, their average, the anchor, the logs' ratios. */
function zemContext(rec: Rec): { wiki: Map<string, number>; average: number; anchorPct: number; measured: Map<string, { relative: number; proven: boolean }> } {
  const pctOf = (z: { value: number; percent?: number }): number => z.percent ?? Math.round((z.value / 75) * 100)
  const wiki = new Map<string, number>()
  for (const z of rec.zem) if (z.stem !== null && !wiki.has(z.stem)) wiki.set(z.stem, pctOf(z))
  const average = Math.round(rec.zem.reduce((a, z) => a + pctOf(z), 0) / Math.max(1, rec.zem.length))
  const anchorStem = stemOf(ANCHOR)
  const anchorRow = rec.zem.find((z) => z.stem !== null && z.stem === anchorStem)
  const anchorPct = anchorRow === undefined ? 100 : Math.round((anchorRow.value / 75) * 1000) / 10
  const measured = new Map<string, { relative: number; proven: boolean }>()
  const put = (rows: readonly MeasuredRow[], proven: boolean): void => {
    for (const m of rows) {
      const s = stemOf(m.zone)
      if (s !== null && !measured.has(s)) measured.set(s, { relative: m.zemRelative, proven })
    }
  }
  put(MEASURED.zones, true)
  put((MEASURED as { unproven?: MeasuredRow[] }).unproven ?? [], false)
  return { wiki, average, anchorPct, measured }
}

/**
 * The era rank a mob counts from, or null when it never counts: `mobEra.mobOutOfEra` read for every era
 * at once (a mob the build flagged counts from its banner's era; a flagged mob whose banner names no era
 * never does; an unflagged one always does).
 */
export function mobEraRank(m: Pick<MobEntry, 'outOfEra' | 'eraTag'>): number | null {
  if (m.outOfEra !== true) return 0
  const tag = m.eraTag
  if (tag === undefined || tag === '' || eraBadge(tag) !== 'out') return 0
  const named = eraFromTag(tag)
  return named === null ? null : eraRank(named)
}

interface RankedMob {
  mob: MobEntry
  rank: number
}

/** The bestiary by zone row, as the Maps tab folds it (zoneBands.ts): every era, raid-only mobs apart. */
function mobsByZone(mobs: readonly MobEntry[]): { byZone: Map<string, RankedMob[]>; raidBy: Map<string, { name: string; level?: number }[]> } {
  const byZone = new Map<string, RankedMob[]>()
  const raidBy = new Map<string, { name: string; level?: number }[]>()
  for (const m of mobs) {
    const rank = mobEraRank(m)
    if (rank === null) continue
    const l = sortLevel(m)
    // A renamed zone's old spelling is retired whatever the build day (Firiona Vie is Tomar's Terrorfields).
    for (const z of zoneRowsOf(m.zones, ALWAYS_RETIRED)) {
      // Raid-only mobs spawn only in the raid version (owner, 2026-12-09: "like Trakanon"): never counted.
      if (mobIsRaidOnly(m)) raidBy.set(z, [...(raidBy.get(z) ?? []), l === null ? { name: m.name } : { name: m.name, level: l }])
      else byZone.set(z, [...(byZone.get(z) ?? []), { mob: m, rank }])
    }
  }
  return { byZone, raidBy }
}

/** A zone's counted mobs: townsfolk out (counted apart), one name at one level once. */
function countedMobs(ms: readonly MobEntry[]): { counted: { name: string; level: number }[]; townsfolk: number } {
  const seen = new Set<string>()
  const counted: { name: string; level: number }[] = []
  const townsfolk = new Set<string>()
  for (const m of ms) {
    const level = sortLevel(m)
    if (level === null || level <= 0) continue
    if (mobIsTownsfolk(m)) townsfolk.add(m.name)
    else if (!seen.has(`${m.name.trim().toLowerCase()}|${String(level)}`)) {
      seen.add(`${m.name.trim().toLowerCase()}|${String(level)}`)
      counted.push({ name: m.name, level })
    }
  }
  return { counted, townsfolk: townsfolk.size }
}

/** What the band leaves out: the townsfolk count and the levels past the fences. */
function leftOf(counted: readonly { name: string; level: number }[], levels: readonly number[], townsfolk: number): TableZone['left'] {
  const fences = levelFences(levels)
  const high = fences === null ? [] : counted.filter((c) => c.level > fences[1]).sort((a, b) => b.level - a.level)
  const low = fences === null ? [] : counted.filter((c) => c.level < fences[0]).sort((a, b) => a.level - b.level)
  const name = (c: { name: string; level: number }): string => `${c.name} ${String(c.level)}`
  return { townsfolk, high: high.slice(0, LIST).map(name), highN: high.length, low: low.slice(0, LIST).map(name), lowN: low.length }
}

/** One boss per name and level (two catalog pages for one dragon are one boss), highest first. */
function raidOnce(raid: readonly { name: string; level?: number }[]): { name: string; level?: number }[] {
  const once = new Map<string, { name: string; level?: number }>()
  for (const r of raid) once.set(`${r.name}|${String(r.level)}`, r)
  return [...once.values()].sort((x, y) => (y.level ?? 0) - (x.level ?? 0) || x.name.localeCompare(y.name))
}

interface ZoneInputs {
  name: string
  entry: NonNullable<ReturnType<typeof zoneEntryFromCatalog>>
  wiki: RecRow | undefined
  mobs: readonly RankedMob[]
  raid: readonly { name: string; level?: number }[]
}

/** One era stage of a zone: its mobs counted from that era on. */
function stageOf(era: ZoneStage['era'], mobs: readonly MobEntry[], steps: readonly number[], derive: { spans: readonly TableSpan[]; cap: number } | null): ZoneStage {
  const { counted, townsfolk } = countedMobs(mobs)
  const levels = counted.map((c) => c.level).sort((x, y) => x - y)
  const band = zoneLevelBand(levels)
  const top = [...counted].sort((p, q) => q.level - p.level || p.name.localeCompare(q.name))[0]
  return {
    era,
    levels,
    ...(band === null ? {} : { band: { lo: band.typical[0], hi: band.typical[1], n: band.n } }),
    ...(top === undefined ? {} : { top }),
    left: leftOf(counted, levels, townsfolk),
    ...(derive === null ? {} : { dots: steps.map((st) => deriveDot(st, levels, derive.spans, derive.cap)) })
  }
}

/** One zone's row, or null with neither a levelled mob in any era nor a wiki row. */
function zoneRow(x: ZoneInputs, steps: readonly number[], cap: number, zem: ReturnType<typeof zemContext>): BakedZone | null {
  const marks = x.wiki?.marks ?? []
  const derive = marks.length === 0 ? { spans: x.wiki?.levels ?? [], cap } : null
  // One stage per era a mob of the zone counts from, each holding every mob counted by then.
  const ranks = [...new Set(x.mobs.map((m) => m.rank))].sort((p, q) => p - q)
  const stages = ranks
    .map((r) => stageOf(ERA_ORDER[r], x.mobs.filter((m) => m.rank <= r).map((m) => m.mob), steps, derive))
    .filter((st, i, all) => st.levels.length > 0 && (i === 0 || JSON.stringify({ ...st, era: '' }) !== JSON.stringify({ ...all[i - 1], era: '' })))
  if (stages.length === 0 && x.wiki === undefined) return null
  return {
    zone: x.name,
    ...wikiFields(x.wiki),
    zem: zemOf(x.entry.short, zem),
    ...(derive === null ? { dots: steps.map((s) => marks.find((m) => m.level === s)?.fit ?? null) } : {}),
    dotSource: derive === null ? 'wiki' : 'derived',
    raid: raidOnce(x.raid),
    ...(x.entry.minLevel === undefined ? {} : { minLevel: x.entry.minLevel }),
    stages
  }
}

/** A zone's ZEM from the shared inputs: the logs' ratio, the wiki's percent, or the average. */
function zemOf(stem: string, zem: ReturnType<typeof zemContext>): TableZone['zem'] {
  const wikiPct = zem.wiki.get(stem)
  const measured = zem.measured.get(stem)
  return resolveZem({ ...(wikiPct === undefined ? {} : { wikiPct }), ...(measured === undefined ? {} : { measured }), anchorPct: zem.anchorPct, averagePct: zem.average })
}

/** The fields the wiki's row gives a zone: region, type and range (type empty without a row). */
function wikiFields(wiki: RecRow | undefined): Pick<TableZone, 'region' | 'type' | 'wiki'> {
  if (wiki === undefined) return { type: [] }
  return { region: wiki.region, type: wiki.type ?? [], wiki: { text: wiki.levelText, spans: wiki.levels, ...(wiki.note === undefined ? {} : { note: wiki.note }) } }
}

export function buildLevelTable(mobs: readonly MobEntry[]): LevelTable {
  const cap = levelCapNow()
  const steps = levelSteps(cap)
  const rec = ZONE_RECOMMENDED
  const zem = zemContext(rec)
  const { byZone, raidBy } = mobsByZone(mobs)
  // Every zone: the bestiary's rows, plus the wiki's rows the bestiary has no mob for. A row the zone
  // table cannot place (a misspelt or merged zone string in the mob data) is dropped.
  const recByStem = new Map(rec.levels.flatMap((r): [string, RecRow][] => (r.stem === null ? [] : [[r.stem, r]])))
  const names = new Set<string>(byZone.keys())
  for (const r of rec.levels) {
    const e = r.stem === null ? null : zoneEntryFor(r.stem)
    if (e !== null) names.add(e.name)
  }
  const zones: BakedZone[] = []
  for (const name of [...names].sort((a, b) => a.localeCompare(b))) {
    const entry = zoneEntryFromCatalog(name)
    if (entry === null) continue
    const row = zoneRow({ name, entry, wiki: recByStem.get(entry.short), mobs: byZone.get(name) ?? [], raid: raidBy.get(name) ?? [] }, steps, cap, zem)
    if (row !== null) zones.push(row)
  }
  return { source: rec.source, levelCap: cap, steps, zemAverage: zem.average, zemCount: rec.zem.length, zemAnchor: { zone: ANCHOR, pct: zem.anchorPct }, zones }
}

/** The file as committed: the header pretty, one zone per line (a diff names the zones that moved). */
export function levelTableText(t: LevelTable): string {
  const { zones, ...head } = t
  const lines = zones.map((z) => `    ${JSON.stringify(z)}`)
  const top = JSON.stringify(head, null, 2).replace(/\n}$/, '')
  return `${top},\n  "zones": [\n${lines.join(',\n')}\n  ]\n}\n`.replace(/\n/g, '\r\n')
}
