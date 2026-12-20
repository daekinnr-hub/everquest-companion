// wikiText/wikiTextGroups.ts — a checklist's group labels as headings (owner, 2026-12-08, of the Quests tab's
// Wiki guide: "the mage epic did a great job of formatting things ... the other ones like monk sucks, conform
// to the formats of the mage one"). The Magician epic writes its checklist's groups as headings
// (`==== Words of Magi'Kot ====`) over plain bullets; the Monk epic writes the same thing as a bold bullet with
// its steps indented under it (`* '''First Book'''` then `:* ...`). This pass reads the second shape as the
// first, so every checklist draws alike: gold group headings, one row per step. Pure; runs after
// wikiTextHints.ts (it keeps the hints it finds), and changes nothing outside the sections `inRegion` names.
//
// A GROUP LABEL is, inside such a section:
//   * a top-level bullet with lines under it whose words are a bold stretch, alone or followed only by a
//     bracketed aside ("'''Acquire a Shiny Tin Bowl''' ( '''Warning : ...''' )"): the bold words are the
//     heading, the aside a note under it;
//   * a top-level bold bullet with nothing under it, short and not a sentence, followed by plain bullets: the
//     heading of the bullets after it, up to the next label;
//   * a bold paragraph line, short and not a sentence, followed by a list ("'''Orb of Frozen Water'''").
// A label that is a sentence and holds only other labels ("Kill Brother Zephyl or Brother Qwinn and loot Robe
// of the Lost Circle OR perform the following sub-quest.") is the either/or of what it holds: a note above
// them, its groups at its own level. A bold stretch that warns (wikiTextHints.ts `warn`) is never a label.
// A section with no label is returned as it was (the same blocks), so a page already written with headings
// (the Magician epic) draws exactly as before.
//
// The indent wiki editors use for a child bullet (`:*` under `*`) counts as one level, as `**` does: the
// group's lines are re-nested by their depth, notes (`:` lines with words) kept as indented notes.

import { trimRuns } from './wikiTextBlocks'
import { runsText } from './wikiTextHints'
import type { WikiBlock, WikiItem, WikiList, WikiRun } from './wikiTextTypes'

/** One list line with its depth (its prefix's length on the page) and its list kind. */
interface Entry {
  depth: number
  kind: WikiList['kind']
  item: WikiItem
}

interface Label {
  head: WikiRun[]
  /** the bracketed aside after the bold words, as a note */
  note?: WikiRun[]
}

/** A heading's longest words for a leaf or paragraph label (a group's name, not an instruction). */
const SHORT_LABEL = 60
/** A group label's longest words: past this a bold line is an emphasised step (the Wizard epic bolds every step). */
const LONG_LABEL = 80

const hasWords = (runs: readonly WikiRun[]): boolean => /[A-Za-z0-9]/.test(runsText(runs))
/** Words that end a sentence ("... receive a note."): an instruction, not a group's name ("Acquire a Nature Walkers Scimitar!" is one). */
const isSentence = (runs: readonly WikiRun[]): boolean => /[.?]$/.test(runsText(runs).trim())
const unbold = (runs: readonly WikiRun[]): WikiRun[] =>
  runs.map((r) => {
    if (r.b !== true) return r
    const { b: _b, ...rest } = r
    return rest
  })

/** Runs with their ends trimmed and a trailing ":" dropped ("Book Conversion (Dealing with Kaiaren): "). */
function headRuns(runs: readonly WikiRun[]): WikiRun[] {
  const out = unbold(runs).filter((r) => r.t !== 'br')
  const first = out[0]
  if (first?.t === 'text') out[0] = { ...first, s: first.s.trimStart() }
  const last = out.at(-1)
  if (last?.t === 'text') out[out.length - 1] = { ...last, s: last.s.replace(/[\s:]+$/, '') }
  return out.filter((r) => r.s !== '')
}

/** How many runs the line's leading bold stretch takes (blank text between bold runs counts; blank text after
 *  it does not). */
function boldStretch(runs: readonly WikiRun[]): number {
  const blank = (r: WikiRun | undefined): boolean => r?.t === 'text' && r.s.trim() === ''
  let n = 0
  while (n < runs.length && (runs[n]?.b === true || (n > 0 && blank(runs[n])))) n++
  while (n > 0 && runs[n - 1]?.b !== true) n--
  return n
}

/** The label a line's words make (header comment), or undefined. */
export function labelOf(runs: readonly WikiRun[]): Label | undefined {
  const n = boldStretch(runs)
  const bold = runs.slice(0, n)
  if (!hasWords(bold) || bold.some((r) => r.warn === true || r.t === 'br')) return undefined
  const rest = runs.slice(n)
  const restText = runsText(rest).trim()
  const head = headRuns(bold)
  if (restText === '') return { head }
  if (/^\(.*\)$/s.test(restText)) return { head, note: rest }
  return undefined
}

/** Every line of a list, with its depth: an empty line (a `:` the page used only to indent) is a level. */
function flatten(list: WikiList, depth: number, out: Entry[]): void {
  for (const it of list.items) {
    if (it.runs.length > 0) out.push({ depth, kind: list.kind, item: { ...it, sub: [] } })
    for (const sub of it.sub) flatten(sub, depth + 1, out)
  }
}

/** Lines back into nested lists by their depth; a line deeper than the one before hangs from it. */
function nest(entries: readonly Entry[]): WikiList[] {
  const roots: WikiList[] = []
  const stack: { depth: number; list: WikiList }[] = []
  for (const e of entries) {
    while ((stack.at(-1)?.depth ?? 0) > e.depth) stack.pop()
    const top = stack.at(-1)
    if (top?.depth === e.depth && top.list.kind === e.kind) {
      top.list.items.push(e.item)
      continue
    }
    if (top?.depth === e.depth) stack.pop()
    const list: WikiList = { kind: e.kind, items: [e.item] }
    const parent = stack.at(-1)?.list.items.at(-1)
    if (parent === undefined) roots.push(list)
    else parent.sub.push(list)
    stack.push({ depth: e.depth, list })
  }
  return roots
}

const listBlocks = (entries: readonly Entry[]): WikiBlock[] => nest(entries).map((list): WikiBlock => ({ k: 'list', list }))
const noteBlock = (runs: readonly WikiRun[]): WikiBlock => ({ k: 'p', runs: trimRuns(unbold(runs)), hint: { kind: 'quote' } })

/** The lines under `entries[i]` (those deeper than it). */
function childrenOf(entries: readonly Entry[], i: number): Entry[] {
  const at = entries[i]?.depth ?? 0
  const out: Entry[] = []
  for (let j = i + 1; j < entries.length && (entries[j]?.depth ?? 0) > at; j++) {
    const e = entries[j]
    if (e !== undefined) out.push(e)
  }
  return out
}

/** A bullet label with lines under it (not a `:` note, not a `;` term). */
const groupLabel = (entries: readonly Entry[], i: number): Label | undefined => {
  const e = entries[i]
  return e === undefined || e.kind === 'dl' || childrenOf(entries, i).length === 0 ? undefined : labelOf(e.item.runs)
}

/** Every line directly under (the shallowest of `kids`) is itself a group label. */
function onlyGroups(kids: readonly Entry[]): boolean {
  const kidTop = Math.min(...kids.map((k) => k.depth))
  return kids.every((k, n) => k.depth !== kidTop || groupLabel(kids, n) !== undefined)
}

/** A short bold leaf bullet (header comment, second kind). */
const leafLabel = (e: Entry | undefined): Label | undefined => {
  if (e === undefined || e.kind === 'dl') return undefined
  const l = labelOf(e.item.runs)
  return l === undefined || l.note !== undefined || isSentence(l.head) || runsText(l.head).length > SHORT_LABEL ? undefined : l
}

/** The run bolds its steps, not its groups: a top-level bold line with nothing under it that is no short
 *  group name ("'''Give the [[Pieces of the Iceclad Map]] to ...'''" on The Lost Map). Its bold lines are
 *  then all steps. */
function boldsSteps(entries: readonly Entry[], top: number): boolean {
  return entries.some((e, i) => e.depth === top && e.kind !== 'dl' && childrenOf(entries, i).length === 0 && labelOf(e.item.runs) !== undefined && leafLabel(e) === undefined)
}

/** The blocks a group at `entries[i]` makes (its heading or either/or note, then what it holds) and how many
 *  lines it takes, or undefined when the line starts no group. */
function groupAt(entries: readonly Entry[], i: number, level: number): { blocks: WikiBlock[]; used: number } | undefined {
  const e = entries[i]
  if (e === undefined) return undefined
  const kids = childrenOf(entries, i)
  const label = groupLabel(entries, i)
  if (label !== undefined) {
    const sentence = isSentence(label.head)
    // "X OR perform the following sub-quest.": the either/or above the groups it holds
    if (sentence && label.note === undefined && onlyGroups(kids)) return { blocks: [noteBlock(e.item.runs), ...groupLines(kids, level).blocks], used: 1 + kids.length }
    // a bold step with lines under it ("'''Buy the potion ... (900-1100pp).'''") stays a step
    if (sentence || runsText(label.head).length > LONG_LABEL) return undefined
    const note = label.note === undefined ? [] : [noteBlock(label.note)]
    return { blocks: [{ k: 'h', level, runs: label.head }, ...note, ...groupLines(kids, Math.min(6, level + 1)).blocks], used: 1 + kids.length }
  }
  return leafGroupAt(entries, i, level)
}

/** A short bold leaf followed by plain lines at its depth: the heading of the lines after it. */
function leafGroupAt(entries: readonly Entry[], i: number, level: number): { blocks: WikiBlock[]; used: number } | undefined {
  const e = entries[i]
  const next = entries[i + 1]
  const leaf = e !== undefined && childrenOf(entries, i).length === 0 ? leafLabel(e) : undefined
  if (leaf === undefined || next?.depth !== e?.depth || leafLabel(next) !== undefined) return undefined
  return { blocks: [{ k: 'h', level, runs: leaf.head }], used: 1 }
}

/** One run of list lines as blocks: groups as headings at `level`, the rest as lists. */
function groupLines(entries: readonly Entry[], level: number): { blocks: WikiBlock[]; found: boolean } {
  const top = Math.min(...entries.map((e) => e.depth))
  if (boldsSteps(entries, top)) return { blocks: listBlocks(entries), found: false }
  const out: WikiBlock[] = []
  let pending: Entry[] = []
  let found = false
  for (let i = 0; i < entries.length; ) {
    const group = entries[i]?.depth === top ? groupAt(entries, i, level) : undefined
    if (group !== undefined) {
      out.push(...listBlocks(pending), ...group.blocks)
      pending = []
      found = true
      i += group.used
      continue
    }
    const kids = childrenOf(entries, i)
    pending.push(...entries.slice(i, i + 1 + kids.length))
    i += 1 + kids.length
  }
  out.push(...listBlocks(pending))
  return { blocks: out, found }
}

/** A bold paragraph line that names the list after it (header comment, third kind). */
function paragraphLabel(b: WikiBlock, next: WikiBlock | undefined): Label | undefined {
  if (b.k !== 'p' || b.hint !== undefined || next?.k !== 'list') return undefined
  const l = labelOf(b.runs)
  return l === undefined || l.note !== undefined || isSentence(l.head) || runsText(l.head).length > LONG_LABEL ? undefined : l
}

/** One section's blocks (what follows its heading) with its labels as headings at `level`; `found` false when
 *  it has none. */
function groupSection(blocks: readonly WikiBlock[], level: number): { blocks: WikiBlock[]; found: boolean } {
  const out: WikiBlock[] = []
  let found = false
  for (let i = 0; i < blocks.length; ) {
    const b = blocks[i]
    if (b === undefined) break
    const para = paragraphLabel(b, blocks[i + 1])
    if (para !== undefined) {
      found = true
      out.push({ k: 'h', level, runs: para.head })
      i++
      continue
    }
    if (b.k !== 'list') {
      out.push(b)
      i++
      continue
    }
    // consecutive lists are one run of lines (`*` then `:*` reads as two lists, one indented under the other)
    const entries: Entry[] = []
    for (; blocks[i]?.k === 'list'; i++) {
      const l = blocks[i]
      if (l?.k === 'list') flatten(l.list, 1, entries)
    }
    const g = groupLines(entries, level)
    found ||= g.found
    out.push(...g.blocks)
  }
  return { blocks: out, found }
}

const checked = (b: WikiBlock | undefined): boolean => (b?.k === 'list' || b?.k === 'p') && b.check === true

/** The end of the section the heading at `at` opens (the next heading of its level or higher). */
function sectionEnd(blocks: readonly WikiBlock[], at: number, level: number): number {
  let end = at
  while (end < blocks.length) {
    const n = blocks[end]
    if (n?.k === 'h' && n.level <= level) break
    end++
  }
  return end
}

/** The blocks with the group labels drawn as headings two levels below the section's own, as the Magician epic
 *  writes them, in every section `inRegion` names (by its heading's words) and in every run of the page's own
 *  checkbox list (`check`) outside those (the Ranger epic's, under "Highlights" and item sections; the
 *  "= Summary =" pages'). Unchanged (the same array) when none has a label. */
export function wikiTextGroupLabels(blocks: readonly WikiBlock[], inRegion: (title: string) => boolean): readonly WikiBlock[] {
  const out: WikiBlock[] = []
  let changed = false
  let headLevel = 1
  for (let i = 0; i < blocks.length; ) {
    const b = blocks[i]
    if (b === undefined) break
    let end = i + 1
    let level = 0
    if (b.k === 'h') {
      headLevel = b.level
      out.push(b)
      if (b.level < 5 && inRegion(runsText(b.runs).trim())) {
        i++
        end = sectionEnd(blocks, i, b.level)
        level = b.level + 2
      }
    } else if (checked(b) && headLevel < 5) {
      while (checked(blocks[end])) end++
      level = headLevel + 2
    } else out.push(b)
    if (level === 0) {
      i = end
      continue
    }
    const body = blocks.slice(i, end)
    const g = groupSection(body, level)
    // the lists the groups were read from stay the page's checkbox list
    const keep = (x: WikiBlock): WikiBlock => (x.k === 'list' && b.k !== 'h' ? { ...x, check: true } : x)
    out.push(...(g.found ? g.blocks.map(keep) : body))
    changed ||= g.found
    i = end
  }
  return changed ? out : blocks
}
