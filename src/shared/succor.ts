// shared/succor.ts — WHERE PICK DIFFICULTY PUTS YOU: each zone's succor point (fork issue #42, eekwon, 2026-12-18:
// "it would be very helpful if the maps had the Succor points on the maps, so that we can pick difficulty and
// instantly port across maps when convenient ... to get to Karnor's Castle, it's faster to port to Skyfire, go to
// Burning Woods, Pick Difficulty which puts you by the DL zoneline, and then zone into DL to KC").
//
// THE SOURCE IS THE WIKI'S ZONE PAGES, never chat and never a guess: each zone page's infobox has a row
//   ! '''Succor/Evacuate:'''
//   | 1362, -417 (Zone line to Field of Bone)
// in the game's `/loc` order (first north-south, then east-west, sometimes a z), with the spot in words after it.
// A page for several zones names each (`''North Qeynos'' 678, 114 (Outside city gates)<br>`). A row with no
// numbers (`?`, `Zone line to Nektulos Forest`) gives no point. Measured 2026-12-18 against the owner's map packs:
// the wiki's numbers read as a /loc land beside the zone line they name (Skyfire's "Zone line to Overthere" 30
// units from the map's `to_The_Overthere`, Cabilis's "Zone line to Field of Bone" 6 units, Burning Wood's "Zone
// line to Dreadlands" 340), so the map spot is `mapGeometry.mapFromLoc`: x = -second, y = -first, the same rule
// as a port's landing (`main/zonePorts.landingSpot`).
//
// THE LOG: a pick (`/pickzone`) prints LOADING and the tiered zone line, a new instance `Player <you> creating
// instance <Zone> <N>.` and its zone line, and neither a position; a `/loc` typed after it is the only witness
// (MEASURED.md, "Pick Difficulty and the succor point"). So the points ship as data: `succorPoints.json`, written from the page cache by
// `scripts/community/gen-succor-points.mts` (re-run after a wiki delta; `tests/succor.test.mts` fails when stale).
// Pure, relative imports.

import { resolveZone } from './zoneTravel'
import type { ZoneShort } from './maps'
import type { MapSpot } from './zoneTravel'
import json from './succorPoints.json'

/** One zone's succor point as the wiki states it. */
export interface SuccorPoint {
  /** the zone's map stem */
  zone: ZoneShort
  /** the wiki's /loc: north-south, east-west, and z when it states one */
  loc: [number, number] | [number, number, number]
  /** the wiki's words for the spot, wiki links flattened ("Zone line to Field of Bone"); '' when it says none */
  note: string
  /** the wiki page the row is on */
  page: string
}

/** One entry of a page's Succor/Evacuate row, before its zone is resolved. */
export interface SuccorEntry {
  /** the sub-zone a page for several zones names (`''North Qeynos''`); '' when the page is one zone */
  label: string
  loc: [number, number] | [number, number, number] | null
  note: string
}

/** The text of the infobox row after `Succor/Evacuate:`, up to the next row; null when the page has none. */
export function succorField(wikitext: string): string | null {
  const lines = wikitext.split(/\r?\n/)
  const at = lines.findIndex((l) => /^\s*!.*Succor\s*\/\s*Evacuate/i.test(l))
  if (at < 0) return null
  const out: string[] = []
  for (const l of lines.slice(at + 1)) {
    if (/^\s*(\|-|\|\}|!)/.test(l)) break
    out.push(l.replace(/^\s*\|/, ''))
  }
  return out.join('\n').trim()
}

const flat = (s: string): string =>
  s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const NUM = String.raw`-*\s*\d+(?:\.\d+)?`
/** "1362, -417", "-1140 , -4290", "(-4942, -821, 200)", "-1201, --259" (the wiki's own typo for -259). */
const PAIR = new RegExp(String.raw`^\(?\s*(${NUM})\s*,\s*(${NUM})(?:\s*,\s*(${NUM}))?\s*\)?`)
/** "X (1800) Y (1319) Z (-13)": the axes named, so placed by name into the /loc order (Y first). */
const NAMED = new RegExp(String.raw`^X\s*\(\s*(${NUM})\s*\)\s*Y\s*\(\s*(${NUM})\s*\)(?:\s*Z\s*\(\s*(${NUM})\s*\))?`, 'i')

const num = (t: string): number => {
  const s = t.replace(/\s+/g, '')
  return s.startsWith('-') ? -Number(s.replace(/^-+/, '')) : Number(s)
}

/** The note after the numbers: "(Zone line to Field of Bone)", "- East of the teleporter", an unclosed "(...". */
function noteOf(rest: string): string {
  const t = flat(rest).replace(/^[-–:\s]+/, '')
  const m = /^\((.*?)\)?$/.exec(t)
  return (m === null ? t : m[1]).trim()
}

/** One `''Label'' numbers (note)` entry. */
function entryOf(raw: string): SuccorEntry | null {
  let text = raw.trim()
  if (text === '') return null
  let label = ''
  const lm = /^''([^']+)''\s*/.exec(text)
  if (lm !== null) {
    label = lm[1].trim()
    text = text.slice(lm[0].length)
  }
  const named = NAMED.exec(text)
  if (named !== null) {
    const loc: SuccorEntry['loc'] = named[3] === undefined ? [num(named[2]), num(named[1])] : [num(named[2]), num(named[1]), num(named[3])]
    return { label, loc, note: noteOf(text.slice(named[0].length)) }
  }
  const pair = PAIR.exec(text)
  if (pair === null) return { label, loc: null, note: noteOf(text) }
  const loc: SuccorEntry['loc'] = pair[3] === undefined ? [num(pair[1]), num(pair[2])] : [num(pair[1]), num(pair[2]), num(pair[3])]
  return { label, loc, note: noteOf(text.slice(pair[0].length)) }
}

/** Every entry of a page's Succor/Evacuate row ([] when it has none or it is blank). */
export function parseSuccor(wikitext: string): SuccorEntry[] {
  const field = succorField(wikitext)
  if (field === null) return []
  return field
    .split(/<br\s*\/?>|\n/i)
    .map(entryOf)
    .filter((e): e is SuccorEntry => e !== null && (e.loc !== null || e.note !== '' || e.label !== ''))
}

/** The page's `Name in /who` (the zone's stem), '' when it states none. */
export function whoName(wikitext: string): string {
  const lines = wikitext.split(/\r?\n/)
  const at = lines.findIndex((l) => /^\s*!.*Name in \/who/i.test(l))
  if (at < 0) return ''
  return (lines[at + 1] ?? '').replace(/^\s*\|/, '').trim().toLowerCase()
}

/** Points the wiki states that the maps refute, left out with the reason (checked with the generator's --maps). */
const OFF_MAP: Readonly<Record<string, string>> = {
  nektropos: "the wiki's -410, -1476, -7 is outside every map pack's drawing of Nektropos Castle, read either way round (2026-12-18)"
}

/** What the page cache yields: the points, and every entry left out with why (the generator prints them). */
export interface SuccorBuild {
  points: SuccorPoint[]
  skipped: { page: string; entry: string; why: string }[]
}

/** A sub-zone label's zone: the page's name joined to it first (Neriak's `''Commons''` is "Neriak - Commons", never
 *  the Commonlands), then the label alone when it carries the page's name ("North Qeynos" on Qeynos). */
function labelZone(title: string, label: string): ReturnType<typeof resolveZone> {
  for (const t of [`${title} - ${label}`, `${title} ${label}`]) {
    const z = resolveZone(t)
    if (z?.name.toLowerCase().includes(label.toLowerCase()) === true) return z
  }
  return label.toLowerCase().includes(title.toLowerCase()) ? resolveZone(label) : null
}

/** One row of the Travel Guide's "Evacuate Locations" table: `| Antonica || [[Befallen]] || {{Loc | Befallen | -75, 35}} ||
 *  Zone line to West Commons`. The Loc template's numbers are a /loc (Befallen's lands 5 units from its map's
 *  `to_West_Commonlands`). [] when the page has no such table. */
export function parseEvacTable(wikitext: string): { zone: string; loc: [number, number]; note: string }[] {
  const at = wikitext.search(/=+\s*Evacuate Locations\s*=+/i)
  if (at < 0) return []
  const out: { zone: string; loc: [number, number]; note: string }[] = []
  for (const m of wikitext.slice(at).matchAll(/\{\{\s*Loc\s*\|\s*([^|}]+?)\s*\|\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\}\}\s*\|\|\s*([^\n]*)/g)) {
    out.push({ zone: m[1], loc: [Number(m[2]), Number(m[3])], note: flat(m[4]) })
  }
  return out
}

/** The page whose Evacuate Locations table fills the zones no zone page states. */
export const EVAC_TABLE_PAGE = 'Travel Guide'

interface Candidate {
  page: string
  said: string
  zone: ReturnType<typeof resolveZone>
  loc: SuccorEntry['loc']
  note: string
}

/** Every zone page's Succor/Evacuate entries, as candidates. */
function pageCandidates(title: string, text: string): Candidate[] {
  const who = whoName(text)
  return parseSuccor(text).map((e) => ({
    page: title,
    said: `${e.label === '' ? '' : `${e.label}: `}${e.loc === null ? '' : e.loc.join(', ')} ${e.note}`.trim(),
    zone: e.loc === null ? null : e.label !== '' ? labelZone(title, e.label) : (resolveZone(who) ?? resolveZone(title)),
    loc: e.loc,
    note: e.note
  }))
}

/** Why a candidate is not taken, or null when it is. An exact 0, 0 is no data (coordinator 2026-12-18: almost certainly a
 *  wiki placeholder), so the other source's real point, if any, is taken instead. */
function whyLeftOut(c: Candidate, held: ReadonlySet<string>): string | null {
  if (c.loc === null) return 'no coordinates'
  if (c.loc[0] === 0 && c.loc[1] === 0) return 'an exact 0, 0: a wiki placeholder, no data'
  if (c.zone === null) return 'zone not in the zone table'
  return OFF_MAP[c.zone.short] ?? (held.has(c.zone.short) ? `${c.zone.short} already has a point` : null)
}

/**
 * The succor points of every page given. FIRST each zone page's own Succor/Evacuate row: a sub-zone label resolves through
 * `labelZone`, a one-zone page by its `Name in /who` stem, else its title. THEN the Travel Guide's "Evacuate Locations"
 * table (where Egress, Succor, Abscond and Evacuate take you, 118 zones) for the zones no zone page states; where both
 * state one, the zone page wins (7 disagree, MEASURED.md "Pick Difficulty and the succor point"). One point per zone, the
 * first in that order winning; a zone with no numbers is left out and listed. `kept`: zone-page points an earlier run read
 * from a cache this checkout lacks (gen-succor-points.mts `succorSources`), ranked with the zone pages.
 */
export function buildSuccor(pages: Iterable<{ title: string; text: string }>, kept: readonly SuccorPoint[] = []): SuccorBuild {
  const first: Candidate[] = []
  const guide: Candidate[] = []
  for (const { title, text } of pages) {
    first.push(...pageCandidates(title, text))
    if (title === EVAC_TABLE_PAGE) {
      for (const r of parseEvacTable(text)) guide.push({ page: title, said: `${r.zone}: ${r.loc.join(', ')} ${r.note}`, zone: resolveZone(r.zone), loc: r.loc, note: r.note })
    }
  }
  // zone-page rows read on an earlier run from a cache this checkout lacks (the item cache): kept as they were
  for (const p of kept) first.push({ page: p.page, said: `${p.loc.join(', ')} ${p.note}`, zone: resolveZone(p.zone), loc: p.loc, note: p.note })
  const points: SuccorPoint[] = []
  const skipped: SuccorBuild['skipped'] = []
  const held = new Set<string>()
  for (const c of [...first, ...guide]) {
    const why = whyLeftOut(c, held)
    if (why === null && c.loc !== null && c.zone !== null) {
      held.add(c.zone.short)
      points.push({ zone: c.zone.short, loc: c.loc, note: c.note, page: c.page })
    } else if (why !== null && !(c.page === EVAC_TABLE_PAGE && why.endsWith('already has a point'))) {
      // a guide row for a zone its page already states is the expected case: not listed
      skipped.push({ page: c.page, entry: c.said, why })
    }
  }
  points.sort((a, b) => a.zone.localeCompare(b.zone))
  return { points, skipped }
}

const POINTS: ReadonlyMap<string, SuccorPoint> = new Map((json as SuccorPoint[]).map((p) => [p.zone, p]))

/** The shipped succor points, by zone stem. */
export function succorPoints(): ReadonlyMap<string, SuccorPoint> {
  return POINTS
}

/** A zone's succor point, or undefined when the wiki states none. */
export function succorPointOf(zone: ZoneShort): SuccorPoint | undefined {
  return POINTS.get(zone)
}

/** The point on the zone's map (map-file coordinates): x = -east-west, y = -north-south (`mapFromLoc`). */
export function succorSpot(p: SuccorPoint): MapSpot {
  return { x: -p.loc[1], y: -p.loc[0] }
}

/** The point's words for a hover or a step: "by the zone line to Field of Bone", or '' when the wiki gives none. A
 *  note that names its zone first keeps the name's capital: "by the Lake Rathetear zone line", "by the Frontier
 *  Mountains zone line" (the wiki writes "zoneline" and "Zoneline" too), never "lake Rathetear". */
export function succorWhere(p: SuccorPoint): string {
  if (p.note === '') return ''
  if (/^zone line/i.test(p.note)) return `by the ${p.note.charAt(0).toLowerCase()}${p.note.slice(1)}`
  if (/\bzone ?line$/i.test(p.note)) return `by the ${p.note.replace(/\s*zone ?line$/i, ' zone line')}`
  return p.note.charAt(0).toLowerCase() + p.note.slice(1)
}

/** The step's short word: "Pick Difficulty", or "Cast Lesser Succor" for a spell. */
export function succorHopWord(spell?: { name: string }): string {
  return spell === undefined ? 'Pick Difficulty' : `Cast ${spell.name}`
}

/** The route step in plain words: "Pick Difficulty: you land at the succor point (by the zone line to Dreadlands)",
 *  "Cast Lesser Succor: you land at ..." for a spell (a self-only one says so). */
export function succorStepText(p: SuccorPoint, spell?: { name: string; group: boolean }): string {
  const where = succorWhere(p)
  const self = spell !== undefined && !spell.group ? ' (you alone, not your group)' : ''
  return `${succorHopWord(spell)}: you land at the succor point${where === '' ? '' : ` (${where})`}${self}`
}
