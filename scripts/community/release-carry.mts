// Can a green release gate on <base> carry to HEAD? Prints the answer for release-gate.sh.
//
//   node --import tsx scripts/community/release-carry.mts <base commit> [--head <rev>]
//
// Prints, one per line:
//   carry=yes|no            yes: every change since <base> is the version, the notes or docs
//   release_changed=yes|no  the version or the notes changed (the version specs must run)
//   file=<kind> <path>[: <why>]   each changed file; kind is docs, notes, version or other
//   specs=<spec> ...        the e2e specs that reach a version or notes surface
// Exit 0 when the carry holds, 1 when it does not, 2 on a usage or git error.
// The rules are in releaseCarryLib.mts; tests/releaseCarry.test.mts pins them.

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { carryPlan, versionSpecs, type Change } from './releaseCarryLib.mjs'

// The tree being gated is the working directory (release-gate.sh runs from it; delta-gate.sh runs the
// main clone's copy of the gate inside its own worktree), not the checkout this file sits in.
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const args = process.argv.slice(2)
const headAt = args.indexOf('--head')
const head = headAt >= 0 ? args[headAt + 1] : 'HEAD'
const positional = args.filter((a, i) => !a.startsWith('--') && (headAt < 0 || i !== headAt + 1))
const base = positional[0]
if (!base || !head || positional.length !== 1) {
  console.error('usage: release-carry.mts <base commit> [--head <rev>]')
  process.exit(2)
}

const git = (...a: string[]): string => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
const blob = (rev: string, path: string): string | null => {
  try {
    return git('show', `${rev}:${path}`)
  } catch {
    return null
  }
}

let paths: string[]
try {
  paths = git('diff', '--name-only', '--no-renames', base, head).split(/\r?\n/).filter(Boolean)
} catch (e) {
  console.error(`release-carry: git diff ${base} ${head} failed: ${(e as Error).message}`)
  process.exit(2)
}

// Only the files whose kind depends on their text are read; the rest are classified by path.
const needsText = (p: string): boolean => p === 'package.json' || p === 'package-lock.json' || p === 'src/shared/communityReleaseNotes.ts'
const changes: Change[] = paths.map((path) =>
  needsText(path) ? { path, before: blob(base, path), after: blob(head, path) } : { path, before: '', after: '' }
)
const plan = carryPlan(changes)

const dir = join(ROOT, 'tests', 'e2e')
const files = new Map<string, string>()
for (const f of readdirSync(dir).filter((f) => f.endsWith('.mts'))) files.set(f, readFileSync(join(dir, f), 'utf8'))

console.log(`carry=${plan.carry ? 'yes' : 'no'}`)
console.log(`release_changed=${plan.releaseChanged ? 'yes' : 'no'}`)
for (const f of plan.files) {
  const extra = f.kind === 'version' ? `: ${f.from ?? ''} -> ${f.to ?? ''}` : f.why ? `: ${f.why}` : ''
  console.log(`file=${f.kind} ${f.path}${extra}`)
}
console.log(`specs=${versionSpecs(files).join(' ')}`)
process.exit(plan.carry ? 0 : 1)
