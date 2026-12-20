#!/usr/bin/env bash
# delta-gate.sh: the full release gate on a wiki delta's DATA COMMIT, run while the quest review
# works on the delta branch, so every red the new data causes (unit census pins, engine tests that
# embed the data, e2e specs) is known at the start of the red-clearing, not after the final gate.
# With --final, the same gate on a release-prep branch's TIP (DATA_REFRESH.md, "One release-prep
# branch"): its stamp is the tree a --no-ff merge into an unmoved trunk produces, so the trunk's
# release-gate.sh finds that tree green and runs nothing.
#
# Why (owner, 2026-12-14: "figure out how to be faster without sacrificing things"): that day the
# delta's red-clearing ran only the unit suite; an engine test pinned to a mob the wiki renamed was
# found by the release gate after the 44-minute review, and its fix cost a second full gate (15
# minutes on the critical path). Run here, in parallel with the review, it costs no wall time.
#
# Usage, from the MAIN clone (Git Bash, Node 24 first on PATH in /c/ form), in the background:
#   bash scripts/community/delta-gate.sh <data commit>          # e.g. the "Delta scrape <date>" commit
#   bash scripts/community/delta-gate.sh --final <branch tip>   # the release-prep branch, once, at its end
#   bash scripts/community/delta-gate.sh --rerun <branch tip>   # after a fix to a red --final gate
#   bash scripts/community/delta-gate.sh --remove               # take the gate's worktree down (rule 18)
# wiki-delta.sh starts the first form itself after a data commit it does not merge.
#
# ONE WORKTREE, REUSED (2026-12-15): `.claude/worktrees/delta-gate`, detached, moved to the commit
# under test each run (checkout --detach --force, then clean of everything untracked, ignored files
# included, so it holds exactly what a fresh worktree of that commit holds). What a fresh worktree
# per run cost: eslint's cache file is named by the hash of the working directory
# (node_modules/.cache/eslint/.cache_<hash>) and checks files by mtime, so a new path every run
# linted all ~2,000 files cold, 10.4 minutes on 12-15 and 5.1 on 12-14 against about 1 on the trunk,
# and that load doubled the e2e wall and brought flakes. In one fixed path the cache file is the
# same one every run, and a checkout rewrites only the files the commits differ in, so only those
# are linted again: the same cache, by the same rule, as every trunk lint.
#
# Between runs the worktree holds NO junction: they are made at the start (node_modules and the four
# wiki caches to the main clone's, engine/target to the persistent .claude/worktrees/.gate-engine-target
# so the engine's release and test builds are incremental from one delta to the next) and unlinked by
# handle at the end, so nothing that later deletes the folder can reach through into the clone. The
# clean runs only after the fail-safe has found every junction path empty. One run at a time: a
# second waits for the first (a lock beside the worktree, keyed by pid).
#
# Then release-gate.sh, whose stamp lands in the clone's common git dir like any other. The e2e run's
# artifacts stay in the worktree until the next run.
#
# Reading the result: on a data commit, reds in the quest tests of pages whose override moved are
# EXPECTED (the review has not run yet), so that run does not record itself as the last red gate;
# every other red is the data's, to clear on the delta branch alongside the review. A --final run is
# the release-prep branch's real gate: a red is recorded, and --rerun after the fix re-runs only
# what the fix can have changed (release-gate.sh --rerun).
set -uo pipefail

mode=data; commit=""
for a in "$@"; do
  case "$a" in
    --final) mode=final ;;
    --rerun) mode=rerun ;;
    --remove) mode=remove ;;
    -h|--help) sed -n '2,45p' "$0"; exit 0 ;;
    -*) echo "delta-gate: unknown flag $a" >&2; exit 2 ;;
    *) [ -z "$commit" ] || { echo "delta-gate: one commit only" >&2; exit 2; }; commit=$a ;;
  esac
done
[ "$mode" = remove ] || [ -n "$commit" ] || { echo "usage: delta-gate.sh [--final|--rerun] <commit> | --remove" >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
repo=$(git rev-parse --show-toplevel)
cd "$repo"
[ "$(git rev-parse --git-dir)" = "$(git rev-parse --git-common-dir)" ] || { echo "delta-gate: run it from the main clone" >&2; exit 2; }
wt="$repo/.claude/worktrees/delta-gate"
target="$repo/.claude/worktrees/.gate-engine-target"
lock="$repo/.claude/worktrees/.delta-gate.lock"
wwt=$(cygpath -w "$wt"); wrepo=$(cygpath -w "$repo"); wtarget=$(cygpath -w "$target")
# Every path a run junctions in; none is in the checkout (all gitignored).
links=(node_modules engine/target scripts/sources/cache/items scripts/sources/cache/mobs scripts/sources/cache/rendered scripts/sources/cache/eoz)

unlink_all() {
  [ -d "$wt" ] || return 0
  powershell -NoProfile -Command "
    foreach (\$p in 'node_modules','engine\\target','scripts\\sources\\cache\\items','scripts\\sources\\cache\\mobs','scripts\\sources\\cache\\rendered','scripts\\sources\\cache\\eoz') {
      \$j = Join-Path '$wwt' \$p; if (Test-Path \$j) { \$i = Get-Item \$j -Force; if (\$i.Attributes -band [IO.FileAttributes]::ReparsePoint) { \$i.Delete() } }
    }" >/dev/null
}
# FAIL-SAFE: after unlinking, nothing may exist at a junction path. Anything that does (a junction
# that would not unlink, for whatever reason) blocks every step that deletes in the worktree.
links_gone() {
  local p
  for p in "${links[@]}"; do
    if [ -e "$wt/$p" ] || [ -L "$wt/$p" ]; then
      echo "delta-gate: $wt/$p still exists after unlinking. Nothing in the worktree is cleaned or removed. Unlink by hand: (Get-Item <path>).Delete()" >&2
      return 1
    fi
  done
}

# --- the lock: one run at a time -----------------------------------------------------------------
take_lock() {
  local waited=0 pid
  mkdir -p "$(dirname "$lock")"
  while ! mkdir "$lock" 2>/dev/null; do
    [ -d "$lock" ] || { echo "delta-gate: cannot make the lock $lock" >&2; exit 1; }
    pid=$(cat "$lock/pid" 2>/dev/null || true)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      [ $waited = 1 ] || echo "delta-gate: another run (pid $pid) holds $wt; waiting for it."
      waited=1; sleep 15
    elif [ -z "$pid" ] && [ $waited = 0 ]; then
      waited=1; sleep 2   # its pid file may be a moment behind its mkdir
    else
      rm -rf "$lock"      # the holder is gone
    fi
  done
  echo $$ > "$lock/pid"
}
take_lock
trap 'rm -rf "$lock"' EXIT

if [ "$mode" = remove ]; then
  [ -d "$wt" ] || { echo "delta-gate: no worktree at $wt"; git worktree prune; exit 0; }
  unlink_all
  links_gone || exit 1
  git worktree remove --force "$wt" && git worktree prune && echo "delta-gate: removed $wt (the engine target $target stays)"
  exit $?
fi

full=$(git rev-parse --verify "$commit^{commit}") || { echo "delta-gate: no commit $commit" >&2; exit 2; }
short=$(git rev-parse --short "$full")
mkdir -p "$target"

# --- the worktree, at the commit under test ------------------------------------------------------
git worktree prune
if [ -e "$wt/.git" ]; then
  unlink_all                     # a run that was killed leaves its junctions
  links_gone || exit 1
  git -C "$wt" checkout -q --detach --force "$full" || { echo "delta-gate: checkout of $short failed in $wt" >&2; exit 1; }
  # Everything untracked goes, ignored files too (out-e2e, the last run's e2e artifacts): the tree is
  # what a fresh worktree of the commit holds. The -e paths are kept even so (belt and braces: the
  # fail-safe above has already found them empty).
  git -C "$wt" clean -fdxq -e /node_modules -e /engine/target -e /scripts/sources/cache/items \
    -e /scripts/sources/cache/mobs -e /scripts/sources/cache/rendered -e /scripts/sources/cache/eoz \
    || { echo "delta-gate: clean failed in $wt" >&2; exit 1; }
elif [ -e "$wt" ]; then
  echo "delta-gate: $wt exists but is no worktree; look at it and remove it by hand (unlink any junction by handle first)" >&2
  exit 1
else
  git worktree add -q --detach "$wt" "$full" || { echo "delta-gate: worktree add failed" >&2; exit 1; }
fi
[ "$(git -C "$wt" rev-parse HEAD)" = "$full" ] && [ -z "$(git -C "$wt" status --porcelain)" ] \
  || { echo "delta-gate: $wt is not a clean checkout of $short" >&2; exit 1; }

trap 'unlink_all; links_gone >/dev/null 2>&1 || echo "delta-gate: a junction in $wt would not unlink; unlink it by hand before deleting anything there" >&2; rm -rf "$lock"' EXIT

powershell -NoProfile -Command "
  New-Item -ItemType Junction -Path '$wwt\\node_modules' -Target '$wrepo\\node_modules' | Out-Null
  New-Item -ItemType Junction -Path '$wwt\\engine\\target' -Target '$wtarget' | Out-Null
  foreach (\$c in 'items','mobs','rendered','eoz') {
    New-Item -ItemType Junction -Path \"$wwt\\scripts\\sources\\cache\\\$c\" -Target \"$wrepo\\scripts\\sources\\cache\\\$c\" | Out-Null
  }" || { echo "delta-gate: junctions failed" >&2; exit 1; }

echo "delta-gate: gating $short in $wt ($mode; engine builds in $target)"
case "$mode" in
  # A data commit's quest reds are expected: not the clone's last red gate, and gated even if green.
  data) ( cd "$wt" && EQC_GATE_KEEP_LAST=1 bash "$here/release-gate.sh" --force ) ;;   # this tooling, not the commit's
  final) ( cd "$wt" && bash "$here/release-gate.sh" ) ;;
  rerun) ( cd "$wt" && bash "$here/release-gate.sh" --rerun ) ;;
esac
status=$?
echo "delta-gate: release-gate exit $status on $short; stamp: $(git rev-parse "$full^{tree}")"
exit $status
