#!/usr/bin/env bash
# target-trim.sh — the release skill's clean-up of the two cargo targets, by size (community-release skill,
# section 6). Owner, 2026-12-15: keep the build data when it is used every day ("if we can reduce build waste do
# it"); until then every release ran `cargo clean --profile dev` on both, and the next gate compiled the engine's
# tests cold (2.5 to 4 minutes).
#
#   bash scripts/community/target-trim.sh             # measure, clean only what is over the threshold
#   bash scripts/community/target-trim.sh --dry-run   # measure and say what it would clean
#   bash scripts/community/target-trim.sh --gb 30     # another threshold (default 20)
#
# The targets: the main clone's engine/target and the delta gate's .claude/worktrees/.gate-engine-target. For each,
# over the threshold: the test and debug builds go (`cargo clean --profile dev`, one `debug` folder); if the target is
# still over it (stale release artifacts: cargo never drops an old build's files), the release builds go too, and in
# the main clone the release engine is built again (`npm run build:engine`: the dev app and the engine donors read
# it). Why 20 GB: WORKFLOW.md, "Engine target size". Run from the main clone's root.
set -uo pipefail

gb=20; dry=0
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --gb) gb="${2:-}"; shift ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "unknown flag: $1" >&2; exit 2 ;;
  esac
  shift
done
[[ "$gb" =~ ^[0-9]+$ ]] || { echo "--gb takes a whole number" >&2; exit 2; }
repo=$(git rev-parse --show-toplevel) || exit 1
[ "$(git -C "$repo" rev-parse --git-dir)" = ".git" ] || { echo "run this from the main clone" >&2; exit 1; }
export PATH="${USERPROFILE:-$HOME}/.cargo/bin:$PATH"
limit=$((gb * 1024))
mb() { [ -d "$1" ] && du -sm "$1" 2>/dev/null | cut -f1 || echo 0; }
freed=0

trim() { # <target dir> <rebuild release: 1|0>
  local t="$1" rebuild="$2" before now
  before=$(mb "$t")
  printf '%s: %s MB (debug %s, release %s); threshold %s MB\n' "$t" "$before" "$(mb "$t/debug")" "$(mb "$t/release")" "$limit"
  [ "$before" -le "$limit" ] && { echo "  under the threshold: kept"; return 0; }
  if [ "$dry" = 1 ]; then echo "  would clean the dev profile, then the release builds if still over"; return 0; fi
  (cd "$repo/engine" && CARGO_TARGET_DIR="$t" nice -n 10 cargo clean --profile dev)
  now=$(mb "$t")
  if [ "$now" -gt "$limit" ]; then
    (cd "$repo/engine" && CARGO_TARGET_DIR="$t" nice -n 10 cargo clean --release)
    [ "$rebuild" = 1 ] && (cd "$repo" && npm run build:engine)
    now=$(mb "$t")
  fi
  echo "  now $now MB"
  freed=$((freed + before - now))
}

trim "$repo/engine/target" 1
trim "$repo/.claude/worktrees/.gate-engine-target" 0
[ "$dry" = 1 ] || echo "freed $freed MB"
