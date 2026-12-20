// scripts/community/docMergeStatusLib.mts: which "not merged" mentions are rewritten, and which are left.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addFastForwards, findMentions, parseMerges, rewriteLine } from '../scripts/community/docMergeStatusLib.mjs'

const merges = parseMerges(
  [
    "abc1234\t2026-12-05\tMerge branch 'aa-combo-ranks' into main_community: ranks",
    "def5678\t2026-12-06\tMerge branch 'twice' into main_community",
    "0001111\t2026-12-04\tMerge branch 'twice' into main_community",
    "fff9999\t2026-12-03\tMerge branch 'x' into main",
    "eee8888\t2026-12-02\tMerge branch 'tradeskill-faction' into main_community"
  ].join('\n')
)
const fix = (line: string): string => rewriteLine(line, findMentions(line, merges))

test('merge log: a repeat keeps both merges; a merge into another branch keeps its target', () => {
  assert.equal(merges.size, 4)
  assert.equal(merges.get('twice')!.length, 2)
  assert.equal(merges.get('x')![0].into, 'main')
})

test('branch before the status, backticked or bare', () => {
  assert.equal(fix('built (branch aa-combo-ranks), not merged, not seen on screen: x'), 'built (branch aa-combo-ranks), merged 2026-12-05 in abc1234, not seen on screen: x')
  assert.equal(fix('built on branch `aa-combo-ranks` (not merged): y'), 'built on branch `aa-combo-ranks` (merged 2026-12-05 in abc1234): y')
})

test('branch named right after the status; the capital is kept', () => {
  assert.equal(fix('Not merged (branch `aa-combo-ranks`): y'), 'Merged 2026-12-05 in abc1234 (branch `aa-combo-ranks`): y')
})

test('"off `base`" is never the branch', () => {
  assert.equal(fix('on `tradeskill-faction` (off `tradeskills-batch3`, not merged'), 'on `tradeskill-faction` (off `tradeskills-batch3`, merged 2026-12-02 in eee8888')
})

test('left alone: no merge commit, no branch, two branches, two merge commits', () => {
  const never = findMentions('built on `never-merged` (not merged)', merges)
  assert.deepEqual(never[0].outcome, { kind: 'not-merged', branch: 'never-merged' })
  assert.equal(findMentions('Built in a worktree; not merged until the owner says', merges)[0].outcome.kind, 'person')
  assert.equal(findMentions('on `aa-combo-ranks` and on `twice`, not merged', merges)[0].outcome.kind, 'person')
  assert.equal(findMentions('on `twice`, not merged', merges)[0].outcome.kind, 'person')
  const line = 'on `never-merged` (not merged)'
  assert.equal(fix(line), line)
})

test('a branch in an earlier table cell is not read', () => {
  assert.equal(findMentions('| on `aa-combo-ranks` | text, not merged |', merges)[0].outcome.kind, 'person')
})

test('two mentions in one line are handled apart', () => {
  assert.equal(
    fix('on `aa-combo-ranks` (not merged); later on `never-merged` (not merged)'),
    'on `aa-combo-ranks` (merged 2026-12-05 in abc1234); later on `never-merged` (not merged)'
  )
})

test('a name opening a parenthesis counts; "on go-live" is not a branch; a fast-forward reads as one', () => {
  const m = parseMerges("abc1234\t2026-12-05\tMerge branch 'aa-combo-ranks' into main_community")
  assert.equal(rewriteLine('built (`aa-combo-ranks`, not merged, x)', findMentions('built (`aa-combo-ranks`, not merged, x)', m)), 'built (`aa-combo-ranks`, merged 2026-12-05 in abc1234, x)')
  const line = 'on go-live day." Built on branch `aa-combo-ranks` (not merged)'
  assert.equal(findMentions(line, m)[0].outcome.kind, 'fixed')
  addFastForwards(m, "d8d3964\t2026-12-04\tmerge origin/factions-x: Fast-forward\n1111111\t2026-12-01\tmerge aa-combo-ranks: Fast-forward")
  const ff = 'built (branch `factions-x`, not merged)'
  assert.equal(rewriteLine(ff, findMentions(ff, m)), 'built (branch `factions-x`, merged 2026-12-04 by fast-forward to d8d3964)')
  assert.equal(m.get('aa-combo-ranks')!.length, 1, 'a real merge commit is not overridden by the reflog')
})

test('a merge into an umbrella branch is resolved to the trunk commit that took it in', () => {
  const m = parseMerges("aaa1111\t2026-11-20\tMerge branch 'links' into batch")
  const line = 'on `links` (not merged)'
  assert.equal(rewriteLine(line, findMentions(line, m, () => ({ hash: 'bbb2222', date: '2026-11-21' }))), 'on `links` (merged 2026-11-21 in bbb2222)')
})
