// wikiText/wikiTextHints.ts — the formatting HINTS a wiki page's own words give, read after wikiTextBlocks.ts
// so a screen can draw them in the app's own style (owner, 2026-12-07, on the Wiki guide: "it's just a wall of
// text ... it's all just white text"; "pull formatting from the wiki, or at least formatting HINTS from it and
// use our own formatting"). Pure, and only ever a reading of words the page already shows: nothing is added
// to the text, nothing is taken from it but a speaker's name (drawn beside the words it said).
//
//   * speech: "Lord Grimrot says, '...'" (an indented line or a paragraph) is a `say` line, its speaker cut out
//     of the runs; any other long indented line (the words an item prints when read) is a `quote`.
//   * game messages: "You gain experience!!", "You receive ...", "You have been given ..." are `game` lines.
//   * faction lines: a list (or a paragraph) of "Your faction standing with X has been adjusted by N." lines
//     becomes one `factions` block, each row its faction, its number and which way it moved.
//   * locs: "(1377, 1172)" and "(726, 856, -54)", or the numbers after "located at" / "loc", become `loc`
//     runs, in the order the wiki writes them (the game's /loc order).
//   * warnings: a bold stretch whose words warn ("MUST", "make sure", "requires", "be quick") is marked `warn`.
//
// Measured on the cached quest pages (scripts/sources/cache/quests/, 2026-12-07); tests/wikiTextHints.test.mts.

import type { WikiBlock, WikiFaction, WikiItem, WikiLineHint, WikiList, WikiLoc, WikiRun } from './wikiTextTypes'

/** The words of runs, as one string (a break reads as a space). */
export function runsText(runs: readonly WikiRun[]): string {
  return runs.map((r) => (r.t === 'br' ? ' ' : r.s)).join('')
}

/** Runs cut at a character offset of their words: [before, after]. */
export function cutRuns(runs: readonly WikiRun[], at: number): [WikiRun[], WikiRun[]] {
  const before: WikiRun[] = []
  const after: WikiRun[] = []
  let pos = 0
  for (const r of runs) {
    const len = r.t === 'br' ? 1 : r.s.length
    if (pos + len <= at) before.push(r)
    else if (pos >= at) after.push(r)
    else if (r.t === 'text') {
      // only plain text is ever cut; a link or a loc stays whole on the side it starts
      before.push({ ...r, s: r.s.slice(0, at - pos) })
      after.push({ ...r, s: r.s.slice(at - pos) })
    } else before.push(r)
    pos += len
  }
  return [before, after]
}

// ---- locs ----------------------------------------------------------------------------------------

const NUM = String.raw`[+-]?\d{1,5}(?:\.\d+)?`
/** "(1377, 1172)", "(726, 856, -54)", "(+967.70, -665.27)". */
const PAREN_LOC = new RegExp(String.raw`\(\s*(${NUM})\s*,\s*(${NUM})(?:\s*,\s*(${NUM}))?\s*\)`, 'g')
/** "located at 795, -599, 3", "loc 12, 34", "His location is (+62.78, +3639.68)" (the brackets go to PAREN_LOC). */
const SAID_LOC = new RegExp(String.raw`\b(?:located at|loc:?|location is|at loc)\s+(${NUM})\s*,\s*(${NUM})(?:\s*,\s*(${NUM}))?(?![\d.])`, 'gi')

interface LocHit {
  at: number
  end: number
  loc: WikiLoc
}

function locOf(m: RegExpExecArray): WikiLoc {
  const z = m[3]
  return { ns: Number(m[1]), ew: Number(m[2]), ...(z === undefined ? {} : { z: Number(z) }) }
}

/** The spots one stretch of plain text names, in order, never overlapping. */
export function locHits(s: string): LocHit[] {
  const hits: LocHit[] = []
  for (const m of s.matchAll(PAREN_LOC)) hits.push({ at: m.index, end: m.index + m[0].length, loc: locOf(m) })
  for (const m of s.matchAll(SAID_LOC)) {
    // the loc is the numbers, not the words before them
    const at = m.index + m[0].indexOf(m[1] ?? '', m[0].search(/\s/))
    const end = m.index + m[0].length
    if (!hits.some((h) => at < h.end && end > h.at)) hits.push({ at, end, loc: locOf(m) })
  }
  return hits.sort((a, b) => a.at - b.at)
}

/** Text runs with their spots split out as `loc` runs; `near` is the link just before a spot. */
export function withLocs(runs: readonly WikiRun[]): WikiRun[] {
  const around = [...new Set(runs.filter((r) => r.t === 'link' && r.page !== undefined).map((r) => r.page ?? ''))]
  const out: WikiRun[] = []
  for (const r of runs) {
    const hits = r.t === 'text' ? locHits(r.s) : []
    if (hits.length === 0) {
      out.push(r)
      continue
    }
    let from = 0
    for (const h of hits) {
      const lead = r.s.slice(from, h.at)
      // the link right before: only blank text between it and the spot
      const prev = from === 0 && lead.trim() === '' ? out.at(-1) : undefined
      const near = prev?.t === 'link' ? prev.page : undefined
      if (lead !== '') out.push({ ...r, s: lead })
      out.push({ t: 'loc', s: r.s.slice(h.at, h.end), loc: h.loc, ...(near === undefined ? {} : { near }), ...(around.length === 0 ? {} : { around }), ...marksOf(r) })
      from = h.end
    }
    const tail = r.s.slice(from)
    if (tail !== '') out.push({ ...r, s: tail })
  }
  return out
}

const marksOf = (r: WikiRun): Pick<WikiRun, 'b' | 'i'> => ({ ...(r.b === true ? { b: true as const } : {}), ...(r.i === true ? { i: true as const } : {}) })

// ---- warnings ------------------------------------------------------------------------------------

const WARN_WORDS =
  /\b(?:must|make sure|be sure|careful|warning|caution|beware|be quick|hurry|requires?|required|do not|don't|never|will not|won't|cannot|can't|despawns?|important|not possible|only works?)\b/i

/** Shouted words: six letters or more, nearly all capitals ("MUST BE THE LIVING VERSION!"). */
function shouted(s: string): boolean {
  const letters = s.replace(/[^A-Za-z]/g, '')
  if (letters.length < 6) return false
  const caps = letters.replace(/[^A-Z]/g, '').length
  return caps / letters.length >= 0.8
}

const boldWords = (r: WikiRun | undefined): boolean => r?.b === true && r.t !== 'br'

/** Bold stretches that warn, marked `warn` (every run of the stretch, links too). */
export function withWarnings(runs: readonly WikiRun[]): WikiRun[] {
  const out: WikiRun[] = runs.map((r) => ({ ...r }))
  let i = 0
  while (i < out.length) {
    let j = i
    while (boldWords(out[j])) j++
    if (j === i) {
      i++
      continue
    }
    const stretch = out.slice(i, j)
    const words = runsText(stretch)
    if (WARN_WORDS.test(words) || shouted(words)) for (const r of stretch) r.warn = true
    i = j
  }
  return out
}

// ---- lines ---------------------------------------------------------------------------------------

const GAME =
  /^(?:you gain (?:party |raid |group )?experience|you (?:have )?receive[ds]?\b|you have been (?:given|granted|awarded)\b|you have gained\b|you have learned\b|you have earned\b)/i

/** "Lord Grimrot says, '", "Magi P`Tasa shouts '", "You say, '": the speaker, the verb, the length to the words. */
const SPEECH =
  /^((?:[A-Z`'][\w`'-]*|an?|the)(?: [\w`'-]+){0,6}?) (says|shouts|whispers|yells|exclaims|tells you|asks|says to you)(?: to you)?,?\s*(?=['"‘“])/
const YOU_SAY = /^(You) (say|tell [\w`' ]{1,40}?|shout),?\s*(?=['"‘“])/

/** A line's speaker cut out of its runs, or undefined when it is not speech. */
export function speechOf(runs: readonly WikiRun[]): { hint: Extract<WikiLineHint, { kind: 'say' }>; rest: WikiRun[] } | undefined {
  const text = runsText(runs)
  const m = SPEECH.exec(text) ?? YOU_SAY.exec(text)
  if (m === null) return undefined
  const name = m[1] ?? ''
  const [speaker] = cutRuns(runs, name.length)
  const [, rest] = cutRuns(runs, m[0].length)
  if (rest.length === 0) return undefined
  return { hint: { kind: 'say', speaker: speaker.filter((r) => r.t !== 'br'), verb: m[2] ?? 'says' }, rest }
}

/** An indented line long enough to be words set off (an item's read text), not a short aside. */
const QUOTE_MIN = 60

/** The runs and hint of one line: speech, a game message, a long indent (`indent`), or nothing. */
export function lineHint(runs: readonly WikiRun[], indent: boolean): { runs: WikiRun[]; hint?: WikiLineHint } {
  const text = runsText(runs).trim()
  if (GAME.test(text)) return { runs: [...runs], hint: { kind: 'game' } }
  const say = speechOf(runs)
  if (say !== undefined) return { runs: say.rest, hint: say.hint }
  if (indent && text.length >= QUOTE_MIN) return { runs: [...runs], hint: { kind: 'quote' } }
  return { runs: [...runs] }
}

// ---- faction lines -------------------------------------------------------------------------------

/** "Your faction standing with X has been adjusted by N.", and as pages also write it: "standings", or no
 *  "standing" at all ("Your faction with Legion of Cabilis gets better.", Blood Ink), "gotten", "gets". */
const FACTION_LINE =
  /^Your faction (?:standings? )?with (.+?) (?:has been adjusted by ([+-]?\d+)|(?:has |could not possibly )?(?:gotten|got|gets|get any) (better|worse))/i

/** One faction line, or undefined. */
export function factionLine(runs: readonly WikiRun[]): WikiFaction | undefined {
  const m = FACTION_LINE.exec(runsText(runs).trim())
  if (m === null) return undefined
  const faction = (m[1] ?? '').trim()
  const delta = m[2] === undefined ? undefined : Number(m[2])
  const up = delta === undefined ? (m[3] ?? '').toLowerCase() === 'better' : delta >= 0
  const link = runs.find((r) => r.t === 'link' && r.s.trim() === faction)
  return { faction, ...(link?.page === undefined ? {} : { page: link.page }), ...(delta === undefined ? {} : { delta }), up }
}

/** A list whose every line is a faction line (and holds nothing under it): its rows, else undefined. */
function factionRows(list: WikiList): WikiFaction[] | undefined {
  const rows: WikiFaction[] = []
  for (const it of list.items) {
    const f = it.sub.length === 0 ? factionLine(it.runs) : undefined
    if (f === undefined) return undefined
    rows.push(f)
  }
  return rows.length === 0 ? undefined : rows
}

// ---- the pass ------------------------------------------------------------------------------------

const inline = (runs: readonly WikiRun[]): WikiRun[] => withWarnings(withLocs(runs))

function hintItem(it: WikiItem, kind: WikiList['kind']): WikiItem {
  const sub = it.sub.map(hintList)
  const runs = inline(it.runs)
  if (it.term === true) return { ...it, runs, sub }
  const line = lineHint(runs, kind === 'dl')
  return { ...it, runs: line.runs, sub, ...(line.hint === undefined ? {} : { hint: line.hint }) }
}

function hintList(list: WikiList): WikiList {
  return { ...list, items: list.items.map((it) => hintItem(it, list.kind)) }
}

/** A block's mark of the page's own checkbox list, carried over. */
const checkOf = (b: { check?: true }): { check?: true } => (b.check === true ? { check: true } : {})

function hintBlock(b: WikiBlock): WikiBlock {
  if (b.k === 'p') {
    const f = factionLine(b.runs)
    if (f !== undefined) return { k: 'factions', rows: [f] }
    const line = lineHint(inline(b.runs), false)
    return { k: 'p', runs: line.runs, ...(line.hint === undefined ? {} : { hint: line.hint }), ...checkOf(b) }
  }
  if (b.k === 'list') {
    const rows = factionRows(b.list)
    return rows === undefined ? { k: 'list', list: hintList(b.list), ...checkOf(b) } : { k: 'factions', rows }
  }
  if (b.k === 'h') return { ...b, runs: withWarnings(b.runs) }
  if (b.k === 'table') return { ...b, rows: b.rows.map((row) => row.map((c) => ({ ...c, runs: inline(c.runs) }))) }
  return b
}

/** The blocks with the page's formatting hints read (header comment). A faction block that follows another
 *  (a paragraph line after a list) joins it. */
export function wikiTextHinted(blocks: readonly WikiBlock[]): WikiBlock[] {
  const out: WikiBlock[] = []
  for (const b of blocks) {
    const h = hintBlock(b)
    const last = out.at(-1)
    if (h.k === 'factions' && last?.k === 'factions') out[out.length - 1] = { k: 'factions', rows: [...last.rows, ...h.rows] }
    else out.push(h)
  }
  return out
}

// ---- sections ------------------------------------------------------------------------------------

export interface WikiSection {
  /** the section's heading; absent for what comes before the page's first one */
  head?: Extract<WikiBlock, { k: 'h' }>
  /** the heading's words ("Checklist"); '' when there is no heading */
  title: string
  blocks: WikiBlock[]
}

/** The page cut at its top headings (the highest level it uses, `==` on most pages), each with what follows
 *  it, for a screen that folds them. A page with no heading is one section with no head. */
export function wikiTextSections(blocks: readonly WikiBlock[]): WikiSection[] {
  const top = Math.min(...blocks.map((b) => (b.k === 'h' ? b.level : Number.POSITIVE_INFINITY)))
  const out: WikiSection[] = []
  for (const b of blocks) {
    if (b.k === 'h' && b.level === top) out.push({ head: b, title: runsText(b.runs).trim(), blocks: [] })
    else {
      if (out.length === 0) out.push({ title: '', blocks: [] })
      out.at(-1)?.blocks.push(b)
    }
  }
  return out
}
