/**
 * Which lines of a cached quest page are newer than the rest: the lines the wiki changed since our first copy of the
 * page, each with the day the delta brought it in, read from the git history of the committed quest cache
 * (`git blame`). Zero wiki requests, no network.
 *
 * Why (owner, 2026-12-14, the Rogue Epic Quest: its Checklist was kept current while the walkthrough below it still
 * told the old Vilnius rapier chain): "well it's more like the newest edit wins..". On a page that contradicts
 * itself, the judge takes the side the newer edit wrote, whichever section it sits in; a contradiction whose two
 * sides are both older than every edit we hold falls back to the page's Checklist (JUDGE.md, QUEST_REVIEW.md).
 *
 * A line counts as newer when its last change is a later commit than the page's oldest line: the first copy is the
 * baseline. A line the working tree changed and no commit holds yet (a delta not committed) is newest of all.
 */
import { execFileSync } from 'node:child_process'

export interface PageLineEdit {
  /** 1-based line of the cached page */
  line: number
  text: string
  /** the day (UTC) the commit that last changed the line was made, or 'uncommitted' */
  since: string
}

interface BlameRow {
  commit: string
  time: number
  line: number
  text: string
}

const UNCOMMITTED = /^0{40}$/

/** `git blame --line-porcelain` output as one row per page line. PURE. */
export function parseBlame(porcelain: string): BlameRow[] {
  const rows: BlameRow[] = []
  let cur: Partial<BlameRow> = {}
  for (const raw of porcelain.split('\n')) {
    const head = /^([0-9a-f]{40}) \d+ (\d+)/.exec(raw)
    if (head) {
      cur = { commit: head[1], line: Number(head[2]) }
      continue
    }
    if (raw.startsWith('committer-time ')) cur.time = Number(raw.slice('committer-time '.length))
    else if (raw.startsWith('\t') && cur.commit !== undefined && cur.line !== undefined) {
      rows.push({ commit: cur.commit, line: cur.line, time: cur.time ?? 0, text: raw.slice(1).replace(/\r$/, '') })
      cur = {}
    }
  }
  return rows
}

const day = (epochSeconds: number): string => new Date(epochSeconds * 1000).toISOString().slice(0, 10)

/** The rows newer than the page's first copy, newest first (then page order), blank lines left out. PURE. */
export function newerLines(rows: readonly BlameRow[], max = 80): PageLineEdit[] {
  const committed = rows.filter((r) => !UNCOMMITTED.test(r.commit))
  if (committed.length === 0) return []
  const first = Math.min(...committed.map((r) => r.time))
  const baseline = new Set(committed.filter((r) => r.time === first).map((r) => r.commit))
  const isNew = (r: BlameRow): boolean => UNCOMMITTED.test(r.commit) || !baseline.has(r.commit)
  const rank = (r: BlameRow): number => (UNCOMMITTED.test(r.commit) ? Number.MAX_SAFE_INTEGER : r.time)
  return rows
    .filter((r) => isNew(r) && r.text.trim() !== '')
    .sort((a, b) => rank(b) - rank(a) || a.line - b.line)
    .slice(0, max)
    .map((r) => ({ line: r.line, text: r.text, since: UNCOMMITTED.test(r.commit) ? 'uncommitted' : day(r.time) }))
}

/** The newer lines of a cached quest page in the checkout at `root`; undefined when git cannot say (no git, the
 *  file not tracked). */
export function pageLineEdits(root: string, pageid: number): PageLineEdit[] | undefined {
  try {
    const out = execFileSync('git', ['blame', '--line-porcelain', '--', `scripts/sources/cache/quests/page-${String(pageid)}.wikitext`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
    return newerLines(parseBlame(out))
  } catch {
    return undefined
  }
}
