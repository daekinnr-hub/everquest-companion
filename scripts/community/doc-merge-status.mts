// Finds "not merged" status lines in docs/community/requirements/ that name a branch which has
// long been merged into main_community, and (with --write) rewrites them to "merged <date> in <hash>".
//
//   node --import tsx scripts/community/doc-merge-status.mts            dry run: the report
//   node --import tsx scripts/community/doc-merge-status.mts --write    rewrite the lines it is sure of
//   ... [--dir docs/community/requirements] [--base main_community]
//
// Sure = one branch named, and one "Merge branch '<name>'" commit in the trunk's history (into the
// trunk, or into an umbrella branch the trunk later took) or one fast-forward in the trunk's reflog.
// Branches with neither are listed as really not merged; anything it cannot read confidently is
// listed for a person and never touched.
// Rules and logic: docMergeStatusLib.mts. Procedure: docs/community/agent/DOC_MERGE_STATUS.md.

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addFastForwards, findMentions, parseMerges, rewriteLine } from './docMergeStatusLib.mjs'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const args = process.argv.slice(2)
const flag = (name: string, dflt: string): string => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : dflt
}
const write = args.includes('--write')
const base = flag('--base', 'main_community')
const dir = resolve(ROOT, flag('--dir', 'docs/community/requirements'))

const git = (...a: string[]): string => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
// A merge into an umbrella branch counts as the trunk commit that later brought the umbrella in: the
// oldest commit on the trunk's first-parent line that has the merge as an ancestor (monotonic along
// that line, so a binary search).
const trunkLine = git('rev-list', '--first-parent', '--reverse', base).trim().split('\n')
const isAncestor = (a: string, b: string): boolean => {
  try {
    git('merge-base', '--is-ancestor', a, b)
    return true
  } catch {
    return false
  }
}
const arrivalOf = (info: { hash: string; date: string }): { hash: string; date: string } => {
  let lo = 0
  let hi = trunkLine.length - 1
  if (!isAncestor(info.hash, trunkLine[hi])) return info
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (isAncestor(info.hash, trunkLine[mid])) hi = mid
    else lo = mid + 1
  }
  const [hash, date] = git('log', '-1', '--format=%h%x09%cs', trunkLine[lo]).trim().split('\t')
  return { hash, date }
}
const arrivals = new Map<string, { hash: string; date: string }>()
const arrival = (info: { hash: string; date: string }): { hash: string; date: string } => {
  const known = arrivals.get(info.hash)
  if (known) return known
  const found = arrivalOf(info)
  arrivals.set(info.hash, found)
  return found
}
const merges = parseMerges(git('log', base, '--merges', '--format=%h%x09%cs%x09%s'))
addFastForwards(merges, git('reflog', 'show', base, '--date=short', '--format=%h%x09%cd%x09%gs'))

const refExists = (branch: string): boolean => {
  try {
    git('rev-parse', '--verify', '--quiet', `refs/heads/${branch}`)
    return true
  } catch {
    return false
  }
}

let fixed = 0
const notMerged: string[] = []
const person: string[] = []
for (const name of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
  const path = join(dir, name)
  const text = readFileSync(path, 'utf8')
  const lines = text.split('\n')
  let changed = false
  lines.forEach((line, i) => {
    const mentions = findMentions(line, merges, arrival)
    if (!mentions.length) return
    for (const m of mentions) {
      const where = `${name}:${i + 1}`
      const snip = line.slice(Math.max(0, m.start - 50), m.end + 30).replace(/\s+/g, ' ')
      if (m.outcome.kind === 'fixed') fixed++
      else if (m.outcome.kind === 'not-merged') {
        notMerged.push(`${where}  ${m.outcome.branch}${refExists(m.outcome.branch) ? ' (local ref exists)' : ' (no ref, no merge)'}`)
      } else person.push(`${where}  ${m.outcome.reason}  ...${snip}...`)
    }
    const next = rewriteLine(line, mentions)
    if (next !== line) {
      lines[i] = next
      changed = true
    }
  })
  if (write && changed) writeFileSync(path, lines.join('\n'))
}

console.log(`${write ? 'rewrote' : 'would rewrite'} ${fixed} mention(s)`)
console.log(`\nreally not merged (no merge commit, no fast-forward in ${base}): ${notMerged.length}`)
for (const l of notMerged) console.log('  ' + l)
console.log(`\nfor a person (not touched): ${person.length}`)
for (const l of person) console.log('  ' + l)
