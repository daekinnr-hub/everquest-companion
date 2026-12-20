#!/usr/bin/env bash
# The quest AI review's deterministic stages, one entry point (docs/community/agent/QUEST_REVIEW.md,
# the quest-review skill). No stage calls a model or the network: between the stages the agent
# running the refresh spawns the Haiku readers and the Sonnet judges this script names.
#
#   bash scripts/community/quest-review.sh prepare [--era=classic|nektropos|kunark|current] [--pages="A,B"] [--limit=N] [--audit=N] [--seed=S] [--fresh] [--recheck]
#   bash scripts/community/quest-review.sh compare     # after the readers
#   bash scripts/community/quest-review.sh collect     # after the judges: writes the review files
#   bash scripts/community/quest-review.sh finish      # collect, pack build, validate-data, focused tests, what to commit
#   bash scripts/community/quest-review.sh status
#   bash scripts/community/quest-review.sh rehash      # after a change to rulesHash's definition: re-stamp the store, no model
#   bash scripts/community/quest-review.sh redecide    # after a change to the bar or the decide rules: decide the store again, no model
#   bash scripts/community/quest-review.sh loss [--base=<ref>]  # the pack against a ref's: what a player loses (exit 1 if needed)
#   bash scripts/community/quest-review.sh owner --page="<title>" --file=<json> | --keep
#   npm run quest:review -- status                     # the same, through npm
#
# Runs from any checkout of the repo (the quest cache and the pack are committed). Exits non-zero
# on any failure.
set -uo pipefail

say() { printf '\n== %s\n' "$*"; }
die() { echo "STOP: $*" >&2; exit 1; }

stage="${1:-}"
[ -n "$stage" ] || { sed -n '2,18p' "$0"; exit 2; }
shift

repo=$(git rev-parse --show-toplevel) || die "not in a git checkout"
cd "$repo"

# --- Node 24 ----------------------------------------------------------------------------------
if ! node -v 2>/dev/null | grep -q '^v24\.'; then
  nv=$(ls -d "${APPDATA:-}"/nvm/v24.* 2>/dev/null | sort -V | tail -1)
  [ -n "$nv" ] || die "Node 24 not on PATH and not under %APPDATA%/nvm"
  export PATH="$nv:$PATH"
fi
unset ELECTRON_RUN_AS_NODE

# --- inputs -----------------------------------------------------------------------------------
[ -f scripts/sources/cache/quests/index.json ] || die "the quest cache is missing (scripts/sources/cache/quests): nothing to review"
[ -f scripts/sources/cache/quest-pack/item-where.json ] || die "the quest pack extract is missing: run npm run build:quest-pack first"
[ -f src/renderer/src/data/eqlegends/questDetails.json ] || die "the quest pack is missing: run npm run build:quest-pack first"
[ -d node_modules ] || die "node_modules is missing: npm ci (or the worktree's junction)"

work=scripts/sources/cache/quest-review
review() { npx tsx scripts/quest-review.mts "$@" || die "quest-review.mts $1 failed"; }
batches() { node -e "try{const b=require('./$1').batches;console.log(b.length)}catch{console.log(0)}"; }

case "$stage" in
  prepare)
    review prepare "$@"
    n=$(batches "$work/todo/BATCHES.json")
    say "next"
    if [ "$n" -gt 0 ]; then
      echo "Spawn $n Haiku subagents (model: haiku), one per batch in $work/todo/BATCHES.json,"
      echo "each with scripts/sources/quest-review/READER.md and that batch's files (several at once is fine)."
      echo "Then: bash scripts/community/quest-review.sh compare"
    else
      echo "No page needs a reader. Run: bash scripts/community/quest-review.sh compare"
    fi
    ;;
  compare)
    review compare
    n=$(batches "$work/judge/BATCHES.json")
    say "next"
    if [ "$n" -gt 0 ]; then
      echo "Spawn $n Sonnet subagents (model: sonnet), one per batch in $work/judge/BATCHES.json,"
      echo "each with scripts/sources/quest-review/JUDGE.md and that batch's files."
      echo "Then: bash scripts/community/quest-review.sh finish"
    else
      echo "No contradiction needs a judge. Run: bash scripts/community/quest-review.sh finish"
    fi
    ;;
  collect)
    review collect
    say "next"
    echo "npm run build:quest-pack, then commit scripts/sources/quest-review, docs/community/ai-usage and the pack (or run finish)"
    ;;
  finish)
    review collect
    say "pack build"
    npx tsx scripts/build-quest-pack.mts || die "build-quest-pack failed"
    say "validate-data"
    npx tsx scripts/validate-data.mts || die "validate-data failed"
    say "focused tests"
    node --import tsx --test --test-concurrency=4 tests/questReview*.test.mts tests/questPack*.test.mts || die "the quest review or pack tests failed"
    say "to commit (by name, with the data commit)"
    git status --short -- scripts/sources/quest-review docs/community/ai-usage src/renderer/src/data/eqlegends/questDetails.json src/renderer/src/data/eqlegends/questItems.json src/renderer/src/data/eqlegends/questNpcs.json scripts/sources/cache/quest-pack
    ;;
  status) review status ;;
  rehash)
    review rehash
    say "next"
    echo "commit the re-stamped files in scripts/sources/quest-review by name; then status"
    ;;
  redecide)
    review redecide
    say "next"
    echo "npm run build:quest-pack, then commit the changed files in scripts/sources/quest-review and the pack by name"
    ;;
  loss)
    npx tsx scripts/quest-review-loss.mts "$@" || die "the pack loses something a player needs (the LOST lines above)"
    ;;
  owner)
    review owner "$@"
    say "next"
    echo "npm run build:quest-pack, then commit the review file with the data"
    ;;
  -h|--help) sed -n '2,18p' "$0" ;;
  *) die "unknown stage: $stage (prepare | compare | collect | finish | status | rehash | redecide | loss | owner)" ;;
esac
