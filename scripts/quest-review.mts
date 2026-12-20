// quest-review.mts — the deterministic half of the quest AI review (plan
// docs/community/plans/2026-12-01-quests.md, "Q4 (revised 2026-12-02)"; loop in
// docs/community/agent/QUEST_REVIEW.md). NO script calls a model: the coordinating agent spawns
// the Haiku readers and Sonnet judges between these stages. Zero wiki requests. Run it through
// scripts/community/quest-review.sh, which sets Node 24 and prints the next step.
//
//   npx tsx scripts/quest-review.mts prepare [--era=classic|nektropos|kunark|current] [--pages="A,B"] [--limit=N] [--audit=N] [--seed=S] [--fresh] [--recheck]
//   npx tsx scripts/quest-review.mts compare
//   npx tsx scripts/quest-review.mts collect
//   npx tsx scripts/quest-review.mts status
//   npx tsx scripts/quest-review.mts rehash                                 # after a change to rulesHash's definition: re-stamp, no model
//   npx tsx scripts/quest-review.mts redecide                               # after a change to the bar or the decide rules: decide the store again, no model
//   npx tsx scripts/quest-review.mts owner --page="<title>" --file=<json>   # a hand-written override (D15)
//   npx tsx scripts/quest-review.mts owner --page="<title>" --keep          # re-stamp it at the page's new revision

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from './sources/isMain'
import { collect, owner, redecide, rehash, status } from './sources/questReviewCollect'
import { compare, prepare } from './sources/questReviewRun'
import { erasFor } from './sources/questReviewSelect'
import { clearScratch, today } from './sources/questReviewWork'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_AUDIT = 20

const KNOWN: Record<string, readonly string[]> = {
  prepare: ['--era', '--pages', '--limit', '--audit', '--seed', '--fresh', '--recheck'],
  compare: [],
  collect: [],
  status: [],
  rehash: [],
  redecide: [],
  owner: ['--page', '--file', '--keep']
}

function flags(argv: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const a of argv) {
    const m = /^(--[a-z]+)(?:=(.*))?$/.exec(a)
    if (!m) throw new Error(`unknown argument: ${a}`)
    out.set(m[1], m[2] ?? '')
  }
  return out
}

function whole(v: string | undefined, name: string): number | undefined {
  if (v === undefined) return undefined
  if (!/^\d+$/.test(v)) throw new Error(`${name} takes a whole number, got "${v}"`)
  return Number(v)
}

function runPrepare(f: Map<string, string>): void {
  if (f.has('--fresh')) clearScratch(ROOT)
  const pages = f.get('--pages')
  prepare(ROOT, {
    eras: erasFor(f.get('--era'), new Date()),
    pages: pages?.split(','),
    limit: whole(f.get('--limit'), '--limit'),
    audit: whole(f.get('--audit'), '--audit') ?? DEFAULT_AUDIT,
    seed: f.get('--seed') ?? today(),
    recheck: f.has('--recheck')
  })
}

function main(): void {
  const [cmd = '', ...rest] = process.argv.slice(2)
  const known = KNOWN[cmd] as readonly string[] | undefined
  if (!known) throw new Error(`usage: quest-review.mts <${Object.keys(KNOWN).join('|')}> (see the file's header)`)
  const f = flags(rest)
  for (const k of f.keys()) if (!known.includes(k)) throw new Error(`${cmd} does not take ${k}`)
  if (cmd === 'prepare') runPrepare(f)
  else if (cmd === 'compare') compare(ROOT)
  else if (cmd === 'collect') collect(ROOT)
  else if (cmd === 'status') status(ROOT, new Date())
  else if (cmd === 'rehash') rehash(ROOT)
  else if (cmd === 'redecide') redecide(ROOT)
  else {
    const page = f.get('--page')
    if (!page) throw new Error('owner needs --page="<title>"')
    owner(ROOT, page, f.get('--file'), f.has('--keep'))
  }
}

if (isMain(import.meta.url)) {
  try {
    main()
  } catch (e) {
    console.error(`quest-review: ${(e as Error).message}`)
    process.exitCode = 1
  }
}
