// The lines of a cached quest page newer than our first copy (scripts/sources/questPageEdits.ts), handed to the quest
// review's judge so it can apply the owner's rule on a self-contradicting page: "the newest edit wins" (2026-12-14).
// A recorded `git blame --line-porcelain` text, no git run.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newerLines, parseBlame } from '../scripts/sources/questPageEdits.ts'

const OLD = 'a'.repeat(40)
const DEC10 = 'b'.repeat(40)
const DEC14 = 'c'.repeat(40)
const NONE = '0'.repeat(40)
const T = { [OLD]: 1785884012, [DEC10]: 1796961237, [DEC14]: 1797242644, [NONE]: 1797336000 }

/** One porcelain block per line: the header, a few keys, the tab-led text (CRLF as git prints it on Windows). */
function porcelain(lines: readonly (readonly [string, string])[]): string {
  return lines.map(([commit, text], i) => `${commit} ${String(i + 1)} ${String(i + 1)} 1\r\nauthor X\r\ncommitter-time ${String(T[commit])}\r\nsummary s\r\n\t${text}\r`).join('\n')
}

const PAGE = porcelain([
  [OLD, '== High-level Checklist =='],
  [DEC10, ":* (OPTIONAL) find [[Malka Rale]] (spawns at 10PM game time)"],
  [OLD, ':* (OPTIONAL) Acquire level 50'],
  [OLD, ''],
  [DEC14, ':* Return Translated Parchment to [[Stanos]].'],
  [OLD, "She will get you '''Stanos' Pack'''. '''LEVEL 50 required!'''"],
  [DEC10, ''],
  [NONE, '* Your faction standing with [[Kane Bayle]] has been adjusted by -5.']
])

test('a porcelain blame reads one row per page line, with its commit, time and text', () => {
  const rows = parseBlame(PAGE)
  assert.equal(rows.length, 8)
  assert.deepEqual(rows[1], { commit: DEC10, line: 2, time: T[DEC10], text: ":* (OPTIONAL) find [[Malka Rale]] (spawns at 10PM game time)" })
})

test('the newer lines: every line changed after the first copy, newest first, uncommitted ahead of all, blank lines left out', () => {
  assert.deepEqual(newerLines(parseBlame(PAGE)), [
    { line: 8, text: '* Your faction standing with [[Kane Bayle]] has been adjusted by -5.', since: 'uncommitted' },
    { line: 5, text: ':* Return Translated Parchment to [[Stanos]].', since: '2026-12-14' },
    { line: 2, text: ":* (OPTIONAL) find [[Malka Rale]] (spawns at 10PM game time)", since: '2026-12-11' }
  ])
  assert.equal(newerLines(parseBlame(PAGE), 1).length, 1, 'capped')
})

test('a page held in one copy only has no newer lines: neither side of a contradiction is newer', () => {
  assert.deepEqual(newerLines(parseBlame(porcelain([[OLD, ':* (OPTIONAL) Acquire level 50'], [OLD, "'''LEVEL 50 required!'''"]]))), [])
  assert.deepEqual(newerLines([]), [])
})
