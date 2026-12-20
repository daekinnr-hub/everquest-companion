// ============================================================================
// noMidWordBreaks.test.mts — no NEW style that lets a word break mid-word.
// ============================================================================
//
// THE RULE (owner, 2026-12-12, on Best in slot's Next best names broken letter by letter, "Shiss / ar /
// Fangs": "we need to make sure this type of thing NEVER happens again!"). Names and words wrap at
// spaces. `overflowWrap: 'anywhere'`, `wordBreak: 'break-all'` and `wordBreak: 'break-word'` let the
// browser cut a word anywhere, and inside a flex row with `minWidth: 0` they let the column shrink to a
// few letters, which is how the bug came about. Give the text room instead: move small words to a line
// of their own, drop `minWidth: 0` so the column never goes below its longest word.
//
// The few uses left are text that IS one long unbreakable run: a file path, a log line, a URL, an error
// or a pasted code, mostly in monospace. Each file is listed below with how many it holds and why; a new
// one fails here until it is either removed or listed with its reason. The e2e side of the rule is
// tests/e2e/layoutGuards.mts (`expectNoBrokenWords`), which asks the drawn page whether any word sits on
// two lines.
//
// Comments are not scanned (blanked through the parsed tree), so a comment may name the styles.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const TEST_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Every style that breaks a word anywhere, in its JS (sx/style) and CSS spellings. */
const BREAKS_ANYWHERE = /overflowWrap\s*:\s*['"]anywhere['"]|wordBreak\s*:\s*['"]break-(?:all|word)['"]|overflow-wrap\s*:\s*anywhere|word-break\s*:\s*break-(?:all|word)/g

/** The justified uses: file, how many it holds, why. Only lower a count; a raise needs a reason here. */
const ALLOWED: Readonly<Record<string, { count: number; why: string }>> = {
  'src/renderer/src/components/EngineLaunchBanner.tsx': { count: 1, why: 'path (monospace)' },
  'src/renderer/src/components/LogReadReport.tsx': { count: 2, why: 'path, log line (monospace)' },
  'src/renderer/src/components/NoLogsEmptyState.tsx': { count: 1, why: 'path' },
  'src/renderer/src/components/SettingsRecoveryNotice.tsx': { count: 1, why: 'path in the notice' },
  'src/renderer/src/features/alerts/AlertList.tsx': { count: 1, why: 'log line' },
  'src/renderer/src/features/chat/ChatTellsPanel.tsx': { count: 1, why: 'chat text (pasted links)' },
  'src/renderer/src/features/gaps/WindowCompare.tsx': { count: 1, why: 'raw window text (pre)' },
  'src/renderer/src/features/macros/GameNow.tsx': { count: 1, why: 'macro text (monospace)' },
  'src/renderer/src/features/preferences/EqFolderSetting.tsx': { count: 1, why: 'path (monospace)' },
  'src/renderer/src/features/preferences/LogArchiveSetting.tsx': { count: 1, why: 'path (monospace)' },
  'src/renderer/src/features/preferences/UpdateSetting.tsx': { count: 1, why: 'error text (URLs)' },
  'src/renderer/src/features/profiles/ShareImportDialog.tsx': { count: 3, why: 'share code (monospace)' },
  'src/renderer/src/features/quests/QuestNodePanel.tsx': { count: 1, why: 'log line (monospace)' },
  'src/renderer/src/features/spells/SpellTableNotice.tsx': { count: 1, why: 'path (monospace)' },
  'src/renderer/src/lib/ErrorBoundary.tsx': { count: 2, why: 'error stack' },
  'src/renderer/src/lib/WikiTextView.tsx': { count: 1, why: 'wiki text (URLs)' },
  'src/renderer/src/overlay/ConCard.tsx': { count: 2, why: 'overlay (to review)' },
  'src/renderer/src/overlay/questOverlayRow.tsx': { count: 6, why: 'overlay (to review)' }
}

/** Every `.ts`/`.tsx` under `dir`, repo-relative, POSIX-separated. */
function sourcesUnder(dir: string): string[] {
  const out: string[] = []
  const walk = (abs: string): void => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const next = join(abs, e.name)
      if (e.isDirectory()) walk(next)
      else if (/\.tsx?$/.test(e.name)) out.push(relative(TEST_ROOT, next).replace(/\\/g, '/'))
    }
  }
  walk(join(TEST_ROOT, dir))
  return out.sort()
}

/** The file's code with its comments blanked: every token's leading and trailing comments, found through the parsed tree (JSX text included, so an apostrophe or a `//` in it is never taken for code or a comment). */
function codeOf(rel: string, src: string): string {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const chars = src.split('')
  const blank = (r: ts.CommentRange): void => {
    for (let i = r.pos; i < r.end; i++) chars[i] = ' '
  }
  const visit = (node: ts.Node): void => {
    if (node.kind !== ts.SyntaxKind.JsxText) {
      ts.getLeadingCommentRanges(src, node.pos)?.forEach(blank)
      ts.getTrailingCommentRanges(src, node.end)?.forEach(blank)
    }
    for (const child of node.getChildren(sf)) visit(child)
  }
  visit(sf)
  return chars.join('')
}

/** How many break-anywhere styles each file under src/renderer holds (files with none left out). */
function usesByFile(): Map<string, number> {
  const out = new Map<string, number>()
  for (const rel of sourcesUnder('src/renderer')) {
    const src = readFileSync(join(TEST_ROOT, rel), 'utf8')
    if (!/anywhere|break-all|break-word/.test(src)) continue
    const n = (codeOf(rel, src).match(BREAKS_ANYWHERE) ?? []).length
    if (n > 0) out.set(rel, n)
  }
  return out
}

test('no new style breaks words mid-word in src/renderer (names wrap at spaces)', () => {
  const found = usesByFile()
  const over = [...found].filter(([rel, n]) => n > (ALLOWED[rel]?.count ?? 0)).map(([rel, n]) => `${rel}: ${String(n)} (allowed ${String(ALLOWED[rel]?.count ?? 0)})`)
  assert.deepEqual(
    over,
    [],
    `a word may break mid-word here. Give the text room and let it wrap at spaces (tests/e2e/layoutGuards.mts), or, for a path/log line/URL, list the file in ALLOWED with its reason:\n${over.join('\n')}`
  )
})

test('the allowlist is exact: a removed use lowers its count', () => {
  const found = usesByFile()
  const stale = Object.entries(ALLOWED).filter(([rel, a]) => (found.get(rel) ?? 0) !== a.count).map(([rel, a]) => `${rel}: allowed ${String(a.count)}, found ${String(found.get(rel) ?? 0)}`)
  assert.deepEqual(stale, [], `lower (or drop) these allowlist rows:\n${stale.join('\n')}`)
})

test('the scan sees the styles in both spellings, and not in comments', () => {
  const code = codeOf('x.tsx', "const a = { overflowWrap: 'anywhere' } // wordBreak: 'break-all'\n/* overflowWrap: 'anywhere' */ const b = `word-break: break-all`")
  assert.equal((code.match(BREAKS_ANYWHERE) ?? []).length, 2)
})
