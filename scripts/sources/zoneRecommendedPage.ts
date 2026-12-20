// zoneRecommendedPage.ts — reads the wiki's "Recommended Levels and ZEM List" page (pageid 4) and the
// ZEM row of a zone page. Pure; zero requests. scripts/gen-zone-recommended.mts writes the committed table.
//
// THE LIST PAGE holds one table per region (Antonica, Odus, Faydwer, Planes, Kunark, Velious): the zone
// link, a Type column in some tables only (City / Dungeon / Open, `;`-joined when mixed), the level range
// as written ("5 - 15", "30-45", "60+", "50", "1 - 25; 35-45", or empty), then one cell per level column
// (1, 5, 10 ... 50 or 60) holding a legend icon or nothing. A row's trailing `*` points at the `*` line
// under its table ("Cannot enter before level 46"). Rows are read line by line, not by `|-`: the Kunark
// table has two rows with no separator between them.
//
// IT HOLDS NO ZEM NUMBERS. Its ZEM section says the developers chose not to publish them; the
// `{{#vardefine:zem|...}}` text is an HTML comment of editing notes no row uses (rev 201763). The ZEM
// numbers players measured live on each zone's own page instead, in the info box:
//   ! [[Recommended Levels and ZEM List | ZEM]] ''' Value:'''
//   |<s>85</s> '''94''' (125%)
// The struck number is classic EverQuest's, the bold one EQ Legends', and the percent is that over 75
// (classic's base). `zoneZem` reads the line after the label with the struck part removed.

import type { LevelSpan, RecommendedRow, ZoneLevelFit, ZoneZem } from '../../src/shared/zoneRecommended'

export interface RecommendedScan {
  rows: RecommendedRow[]
  /** rows or cells not read, named so the gate sees a wiki edit that broke one */
  skipped: string[]
}

/** The legend icon file -> what the page's legend says it means. */
const ICONS: Record<string, ZoneLevelFit> = {
  lightbluecircle: 'efficient', // "Can efficiently hunt here for exp"
  goldcircle: 'inefficient', // "Hunting here can be done, but inefficiently"
  lightpinkcircle: 'notRecommended', // "Hunting is possible, but not recommended"
  orangering: 'special' // "Hunting only for specific reasons"
}

const clean = (s: string): string => s.replace(/<[^>]+>/g, '').replace(/'''?/g, '').trim()

/** `[[Target|Label]]` / `[[Target]]` at the start of a cell. */
function zoneLink(cell: string): { page: string; label?: string; starred: boolean } | null {
  const m = /^\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\s*(\*)?/.exec(cell)
  if (!m) return null
  const page = m[1].trim()
  const label = m[2]?.trim()
  return { page, ...(label !== undefined && label !== page ? { label } : {}), starred: m[3] !== undefined }
}

/** "5 - 15", "30-45", "60+", "1 - 25; 35-45", "50" (one level, Kunark rows since rev 210665) -> spans; null when a part is not a range. */
export function levelSpans(text: string): LevelSpan[] | null {
  const t = text.trim()
  if (t === '') return []
  const out: LevelSpan[] = []
  for (const part of t.split(';')) {
    const p = part.trim()
    let m = /^(\d+)\s*-\s*(\d+)$/.exec(p)
    if (m) {
      out.push({ min: Number(m[1]), max: Number(m[2]) })
      continue
    }
    m = /^(\d+)\s*\+$/.exec(p)
    if (m) {
      out.push({ min: Number(m[1]) })
      continue
    }
    if (/^\d+$/.test(p)) {
      out.push({ min: Number(p), max: Number(p) })
      continue
    }
    return null
  }
  return out
}

/** The header cell text of a `! style=... | X` line. */
const headerText = (line: string): string => clean(line.replace(/^!/, '').split('|').pop() ?? '')

interface Table {
  region: string
  /** column names in order: Zone, maybe Type, Lvl Range, then level numbers */
  cols: string[]
  lines: string[]
  notes: string[]
}

function tables(wt: string): Table[] {
  const out: Table[] = []
  let region = ''
  let cur: Table | null = null
  for (const raw of wt.split(/\r?\n/)) {
    const line = raw.trimEnd()
    const h = /^==\s*([^=]+?)\s*==\s*$/.exec(line)
    if (h) {
      region = h[1]
      cur = null
      continue
    }
    if (line.startsWith('{|')) {
      cur = { region, cols: [], lines: [], notes: [] }
      out.push(cur)
      continue
    }
    if (line.startsWith('|}')) continue
    if (cur === null) continue
    if (line.startsWith('!')) cur.cols.push(headerText(line))
    else if (line.startsWith('| [[') || line.startsWith('|[[')) cur.lines.push(line)
    else if (/^\*\s*\S/.test(line)) cur.notes.push(line.replace(/^\*\s*/, '').trim())
  }
  // Only the hunting tables: the ones whose columns start Zone ... Lvl Range.
  return out.filter((t) => t.cols[0] === 'Zone' && t.cols.includes('Lvl Range'))
}

/** The legend marks of a row: one per level column with an icon; an icon not in the legend is named. */
function rowMarks(t: Table, cells: string[], where: string, skipped: string[]): RecommendedRow['marks'] {
  const marks: RecommendedRow['marks'] = []
  for (let i = t.cols.indexOf('Lvl Range') + 1; i < t.cols.length; i++) {
    const level = Number(t.cols[i])
    const icon = /\[\[\s*file\s*:\s*([A-Za-z]+)\.png/i.exec(cells[i] ?? '')
    if (icon === null || !Number.isFinite(level)) continue
    const fit = ICONS[icon[1].toLowerCase()]
    if (fit === undefined) skipped.push(`${where}: icon ${icon[1]} not in the legend`)
    else marks.push({ level, fit })
  }
  return marks
}

/** One table line as a row, or null with the reason in `skipped`. */
function readRow(t: Table, line: string, skipped: string[]): RecommendedRow | null {
  const cells = line.replace(/^\|\s?/, '').split('||')
  const link = zoneLink(cells[0] ?? '')
  if (link === null) {
    skipped.push(`${t.region}: no zone link in "${line.slice(0, 60)}"`)
    return null
  }
  const where = `${t.region} ${link.page}`
  const levelText = clean(cells[t.cols.indexOf('Lvl Range')] ?? '')
  const levels = levelSpans(levelText)
  if (levels === null) {
    skipped.push(`${where}: level range "${levelText}" not read`)
    return null
  }
  const marks = rowMarks(t, cells, where, skipped)
  const typeAt = t.cols.indexOf('Type')
  const type = typeAt < 0 ? [] : clean(cells[typeAt] ?? '').split(';').map((s) => s.trim()).filter((s) => s !== '')
  const note = link.starred ? t.notes[0] : undefined
  return {
    page: link.page,
    ...(link.label !== undefined ? { label: link.label } : {}),
    region: t.region,
    ...(type.length > 0 ? { type } : {}),
    levelText,
    levels,
    marks,
    ...(note !== undefined ? { note } : {})
  }
}

/** Every zone row of the list page. */
export function parseRecommendedLevels(wt: string): RecommendedScan {
  const rows: RecommendedRow[] = []
  const skipped: string[] = []
  for (const t of tables(wt)) {
    for (const line of t.lines) {
      const row = readRow(t, line, skipped)
      if (row !== null) rows.push(row)
    }
  }
  return { rows, skipped }
}

/** The ZEM row of a zone page's info box: null when the page has none or the cell carries no number. */
export function zoneZem(wt: string): ZoneZem | null {
  const m = /ZEM\s*\]\][^\n]*\n\s*\|([^\n]*)/.exec(wt)
  if (!m) return null
  const text = clean(m[1].replace(/<s>[\s\S]*?<\/s>/gi, '')).replace(/\s+/g, ' ')
  const num = /(\d+(?:\.\d+)?)(?!\s*%)/.exec(text.replace(/\(\s*\d+(?:\.\d+)?\s*%\s*\)/g, ''))
  if (!num) return null
  const pct = /\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/.exec(text)
  return { value: Number(num[1]), ...(pct ? { percent: Number(pct[1]) } : {}), text }
}
