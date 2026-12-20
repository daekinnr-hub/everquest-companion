// quest-guide-survey.mts — how the cached quest pages lay out their steps, for the Quests tab's Wiki guide
// (owner, 2026-12-08: "it should be ALL guides, not just the epic ones, if any quest has a guide we need to fix
// it"). Read-only, zero wiki requests: reads scripts/sources/cache/quests/ and prints, per layout group, the
// count and an example page, then how many pages the guide draws in the checklist layout (rows with rings).
//
//   node --import tsx scripts/community/quest-guide-survey.mts            the groups and the totals
//   node --import tsx scripts/community/quest-guide-survey.mts --pages    every page with its group
//
// A page's group: "marker" when it carries the wiki's own {{CheckboxList}}, else the top section holding its
// longest list of lines (its title folded: "Walkthrough", "Steps", ...) and that list's style (bullets,
// numbers, indents); "prose" when no top section holds a list of two lines or more; "no text" when the guide
// ships nothing.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { questGuideBlocks } from '../../src/shared/quests/questGuide'
import { checklistLines } from '../../src/shared/quests/questGuideChecklist'
import { wikiTextSections } from '../../src/shared/wikiText/wikiTextHints'
import type { WikiBlock, WikiList } from '../../src/shared/wikiText/wikiTextTypes'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CACHE = join(ROOT, 'scripts/sources/cache/quests')
const pages = JSON.parse(readFileSync(join(CACHE, 'quest-pages.json'), 'utf8')) as { pageid: number; title: string }[]

/** A section title folded to its kind: case, numbering, the page's own name and words after a dash dropped. */
function fold(title: string): string {
  const t = title.toLowerCase().replace(/[^a-z /-]+/g, ' ').replace(/\s+/g, ' ').trim()
  for (const [kind, re] of [
    ['checklist', /checklist/],
    ['walkthrough', /walk ?-?th?rou?g?h|quick list|concise version/],
    ['steps', /\bsteps?\b/],
    ['summary', /summary/],
    ['highlights', /highlights?/],
    ['instructions', /instructions?|how to/],
    ['reward', /rewards?/],
    ['notes', /\bnotes?\b|\btips?\b|trivia|history|\blore\b|background|\bstory\b/],
    ['see also', /related|see also|references|external links|known uses|^sections$/],
    ['experience/faction', /^experience|^faction/],
    ['dialogue', /dialog/],
    ['requirements', /require|prereq/],
    ['turn-ins', /turn ?-?ins?/]
  ] as const) {
    if (re.test(t)) return kind
  }
  return t === '' ? '(lead)' : 'other title'
}

/** Sections that are never the steps (what the quest gives, notes, what is said, what it asks first). */
const NEVER_STEPS = new Set(['reward', 'notes', 'see also', 'experience/faction', 'dialogue', 'requirements'])

/** Lines of a list that say something (bullets and numbers; indents and terms counted apart). */
function count(l: WikiList, out: { ul: number; ol: number; dl: number }): void {
  for (const it of l.items) {
    if (it.runs.length > 0) out[l.kind]++
    for (const s of it.sub) count(s, out)
  }
}

function group(wikitext: string, blocks: readonly WikiBlock[]): { group: string; section: string; lines: number } {
  if (blocks.length === 0) return { group: 'no text', section: '', lines: 0 }
  if (/\{\{\s*checkbox\s*list\s*\}\}/i.test(wikitext)) return { group: 'marker', section: '', lines: 0 }
  let best = { group: 'prose', section: '', lines: 0 }
  for (const s of wikiTextSections(blocks)) {
    const n = { ul: 0, ol: 0, dl: 0 }
    for (const b of s.blocks) if (b.k === 'list') count(b.list, n)
    const lines = n.ul + n.ol
    if (lines < 2 || lines <= best.lines || NEVER_STEPS.has(fold(s.title))) continue
    const style = n.ol > n.ul ? 'numbers' : 'bullets'
    best = { group: `${fold(s.title)} / ${style}`, section: s.title, lines }
  }
  return best
}

const rows: { title: string; group: string; section: string; layout: boolean }[] = []
for (const p of pages) {
  let wikitext = ''
  try {
    wikitext = readFileSync(join(CACHE, `page-${String(p.pageid)}.wikitext`), 'utf8')
  } catch {
    continue
  }
  const blocks = questGuideBlocks(wikitext)
  const g = group(wikitext, blocks)
  rows.push({ title: p.title, group: g.group, section: g.section, layout: checklistLines(blocks).length > 0 })
}

if (process.argv.includes('--pages')) {
  for (const r of rows) console.log(`${r.group}\t${r.layout ? 'checklist' : '-'}\t${r.title}\t${r.section}`)
} else {
  const groups = new Map<string, typeof rows>()
  for (const r of rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r])
  for (const [g, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const inLayout = list.filter((r) => r.layout).length
    console.log(`${String(list.length).padStart(4)}  ${g.padEnd(28)} checklist layout ${String(inLayout).padStart(3)}   e.g. ${list[0]?.title ?? ''}${list[0]?.section ? ` (${list[0].section})` : ''}`)
  }
  console.log(`pages ${String(rows.length)}, in the checklist layout ${String(rows.filter((r) => r.layout).length)}`)
}
