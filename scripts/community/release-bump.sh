#!/usr/bin/env bash
# release-bump.sh: the release's version bump in one call (the community-release skill, steps 1.4 to
# 1.6): a work branch and worktree off main_community, the version lines, the notes commit from a
# file, the What's new commit, the merge from the main clone, the clean-up, then the carry.
#
# Usage (Git Bash, from the MAIN clone on a clean main_community, Node 24 first on PATH in /c/ form):
#   bash scripts/community/release-bump.sh --draft-notes [--out <file>]
#       a notes draft: the NEW IN heading, every merge subject since the last community-* tag, and a
#       Known issues heading. Writes nothing in the repo. Rewrite it for players before using it.
#   bash scripts/community/release-bump.sh --title "<one line>" --notes <file> [--version 0.1.N]
#                                          [--dry-run] [--no-carry]
#       the bump. --notes is the commit body: player-facing, "NEW IN 0.1.N" first, only what
#       changed since the previous version, then the known issues. --version defaults to the next
#       0.1.N after package.json's. --dry-run runs every check and prints what it would do, writing
#       nothing. --no-carry stops after the clean-up (run release-gate.sh yourself).
#
# Run it only once the trunk is FINAL (every other merge of the release is in: the delta and its
# quest review, the guides, the developer's route, any late fix) and the full gate has been started
# on it (skill step 1.3): a fix merged after the bump changes code, so the carry cannot stand in and
# the full gate runs again (0.1.76: 602 s instead of the ~2 minute carry).
#
# What it does, in the skill's order:
#   1. checks (stops on any): the main clone, on main_community, no tracked change; Node 24; a plain
#      0.1.N newer than package.json and with no community-<v> tag; no "Community build <v>:" commit
#      yet (a correction to pushed notes is a new empty commit, by hand); the notes file has a
#      "NEW IN <v>" line and no "WHAT THIS BUILD ADDS" heading (publish-release.sh refuses that).
#      Printed, not stopped on: the age of the last "Delta scrape" commit (owner, 2026-12-09: hours
#      old at release prep means run a fresh delta first), unmerged branches that are not retired
#      (skill step 1.2), and whether a gate ran or is running on the trunk (skill step 1.3).
#   2. git worktree add -b release-<v> .claude/worktrees/release-<v> main_community (no node_modules
#      junction: node resolves tsx from the main clone above it, so removal is a plain remove).
#   3. package.json's "version" line and package-lock.json's two, and nothing else (checked by the
#      diff's line counts), committed as "Community build <v>: <title>" with the notes as its body.
#   4. node scripts/community/community-release-notes.mjs, committed as "What's new: <v>"; then
#      tests/communityReleaseNotes.test.mts, and release-carry.mts to say whether the carry will stand.
#   5. git merge --no-ff from the main clone, then git worktree remove, prune, git branch -d.
#   6. the carry: bash scripts/community/release-gate.sh (it waits for a gate still running on the
#      trunk). Run this script in the background: the carry is about 2 minutes, the full gate 8 to 10.
set -uo pipefail

mode=bump; dry=0; carry=1; version=""; title=""; notes=""; out=""
while [ $# -gt 0 ]; do
  case "$1" in
    --draft-notes) mode=draft ;;
    --out) out=${2:-}; shift ;;
    --version) version=${2:-}; shift ;;
    --title) title=${2:-}; shift ;;
    --notes) notes=${2:-}; shift ;;
    --dry-run) dry=1 ;;
    --no-carry) carry=0 ;;
    -h|--help) sed -n '2,40p' "$0"; exit 0 ;;
    *) echo "release-bump: unknown argument $1" >&2; exit 2 ;;
  esac
  shift
done

fail() { echo "release-bump: $*" >&2; exit 1; }
say() { echo "release-bump: $*"; }
here=$(cd "$(dirname "$0")" && pwd)
# set_version <file> <version> [--print]: rewrite package.json's top-level "version" line, or
# package-lock.json's top-level one and the root package's (packages[""]), and nothing else; --print
# shows the new lines instead of writing. The whole-file check after it is the diff's line counts.
set_version() {
  node -e '
    const fs = require("fs"); const [file, v, print] = process.argv.slice(1)
    let text = fs.readFileSync(file, "utf8"); const before = text; const lines = []
    const top = /^(  "version": ")[^"]+(",?\r?)$/m
    if (!top.test(text)) { console.error(file + ": no top-level version line"); process.exit(1) }
    text = text.replace(top, (m, a, b) => { lines.push((a + v + b).trim()); return a + v + b })
    if (file.endsWith("package-lock.json")) {
      const root = /("packages": \{\r?\n    "": \{\r?\n(?:      .*\r?\n)*?      "version": ")[^"]+(")/
      if (!root.test(text)) { console.error(file + ": no packages[\"\"] version line"); process.exit(1) }
      text = text.replace(root, (m, a, b) => { lines.push(("\"version\": \"" + v + b).trim()); return a + v + b })
    }
    if (print) { console.log(lines.join("  |  ")); process.exit(0) }
    if (text !== before) fs.writeFileSync(file, text)
  ' "$@"
}
repo=$(git rev-parse --show-toplevel) || fail "not in a git checkout"
cd "$repo"

last_tag=$(git describe --tags --match 'community-*' --abbrev=0 main_community 2>/dev/null || true)
current=$(node -p "require('./package.json').version")
next_patch() { node -e 'const m=/^(\d+)\.(\d+)\.(\d+)$/.exec(process.argv[1]); if(!m){process.exit(1)} console.log(`${m[1]}.${m[2]}.${Number(m[3])+1}`)' "$1"; }
[ -n "$version" ] || version=$(next_patch "$current") || fail "package.json version $current is not a plain x.y.z; give --version"

# ---- the notes draft --------------------------------------------------------------------------------
if [ "$mode" = draft ]; then
  [ -n "$last_tag" ] || fail "no community-* tag reachable from main_community"
  draft() {
    echo "NEW IN $version"
    echo
    echo "(Draft from the merges since $last_tag: rewrite for players, group by tab, drop what players"
    echo "cannot see: docs, tests, tooling, data refreshes beyond one line.)"
    echo
    # First-parent: one line per merge into the trunk (and per commit made on it directly).
    git log --first-parent --reverse --format='%s' "$last_tag..main_community" \
      | sed -E "s/^Merge branch '([^']+)' into main_community: /- [\1] /; s/^Merge branch '([^']+)' into main_community$/- [\1]/; t; s/^/- /"
    echo
    echo "Known issues"
    echo "- "
  }
  if [ -n "$out" ]; then draft > "$out"; say "draft written to $out ($(git rev-list --first-parent --count "$last_tag..main_community") trunk commits since $last_tag)"; else draft; fi
  exit 0
fi

# ---- 1. checks --------------------------------------------------------------------------------------
[ -n "$title" ] || fail "--title \"<one line>\" is required (the notes commit's subject after 'Community build $version: ')"
case "$title" in *$'\n'*) fail "--title must be one line" ;; esac
[ -n "$notes" ] && [ -f "$notes" ] || fail "--notes <file> is required and must exist (draft one with --draft-notes)"
[ "$(git rev-parse --git-dir)" = "$(git rev-parse --git-common-dir)" ] || fail "run it from the main clone, not a worktree (the merge is made there)"
[ "$(git symbolic-ref --short -q HEAD)" = main_community ] || fail "the main clone is not on main_community"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "the main clone has uncommitted changes; commit or revert them first"
node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$node_major" = 24 ] || fail "node $(node -v 2>/dev/null) is first on PATH; put Node 24 first in /c/ form (WORKFLOW.md)"
node -e '
  const { newerFirst } = require(process.argv[1]); const [v, cur, tag] = process.argv.slice(2)
  if (!/^\d+\.\d+\.\d+$/.test(v)) { console.error(`release-bump: ${v} is not a plain x.y.z`); process.exit(1) }
  if (newerFirst(v, cur) >= 0) { console.error(`release-bump: ${v} is not newer than package.json ${cur}`); process.exit(1) }
  if (tag && newerFirst(v, tag.replace(/^community-/, "")) >= 0) { console.error(`release-bump: ${v} is not newer than ${tag}`); process.exit(1) }
' "$here/communityVersion.mjs" "$version" "$current" "$last_tag" 2>&1 || exit 1
git rev-parse -q --verify "refs/tags/community-$version" >/dev/null && fail "tag community-$version already exists"
[ -z "$(git log main_community -1 --format=%h -E --grep="^(Community|Test) build ${version//./\\.}:")" ] \
  || fail "main_community already has a 'Community build $version:' commit; a correction is a new empty commit with the full notes (--allow-empty), then regenerate What's new"
tr -d '\r' < "$notes" | grep -qxF "NEW IN $version" || fail "$notes has no line 'NEW IN $version' (the label players read)"
tr -d '\r' < "$notes" | grep -q "WHAT THIS BUILD ADDS" && fail "$notes repeats the 'WHAT THIS BUILD ADDS' list; only test.20 carries it (publish-release.sh stops on it)"
branch="release-$version"
wt="$repo/.claude/worktrees/$branch"
git rev-parse -q --verify "refs/heads/$branch" >/dev/null && fail "branch $branch already exists"
[ -e "$wt" ] && fail "$wt already exists"

# Printed, not stopped on.
delta=$(git log main_community -1 -E --grep='^Delta scrape ' --format='%ct %h %s')
if [ -n "$delta" ]; then
  hours=$(( ( $(date +%s) - ${delta%% *} ) / 3600 ))
  say "last delta: ${delta#* } (${hours} h ago)"
  [ "$hours" -ge 3 ] && say "WARNING: the last delta is ${hours} h old. At release prep a delta that is hours old is run again (owner, 2026-12-09); skill step 0.2."
fi
unmerged=$(for b in $(git branch --no-merged main_community --format='%(refname:short)'); do git cat-file -e "$b:RETIRED.md" 2>/dev/null || echo "  $b"; done)
[ -n "$unmerged" ] && { say "branches not merged into main_community (not retired); a finished, gated one goes in first or the owner is told why not (skill step 1.2):"; echo "$unmerged"; }
stamps="$(cd "$(git rev-parse --git-common-dir)" && pwd)/eqc-release-gate"
trunk_tree=$(git rev-parse "main_community^{tree}")
if [ -f "$stamps/running/$trunk_tree.txt" ]; then say "a gate is running on the trunk's tree; the carry will wait for it"
elif bash "$here/release-gate.sh" --status >/dev/null 2>&1; then say "the trunk's tree is already green; the carry builds on it"
else say "WARNING: no gate is running or green on the trunk's tree; start it first (skill step 1.3), or the carry finds nothing to carry and the full gate runs after the bump"
fi

say "version $current -> $version; branch $branch in $wt"
say "notes commit: Community build $version: $title"
if [ $dry = 1 ]; then
  say "--dry-run: the version lines it would write:"
  for f in package.json package-lock.json; do
    set_version "$f" "$version" --print | sed "s/^/  $f: /"
  done
  say "--dry-run: the notes body (first lines):"; tr -d '\r' < "$notes" | head -12 | sed 's/^/  | /'
  echo "  git worktree add -b $branch .claude/worktrees/$branch main_community"
  echo "  (version lines) ; git commit -F <title + $notes> -- package.json package-lock.json"
  echo "  node scripts/community/community-release-notes.mjs ; git commit -m \"What's new: $version\" -- src/shared/communityReleaseNotes.ts"
  echo "  node --import tsx --test tests/communityReleaseNotes.test.mts ; node --import tsx scripts/community/release-carry.mts main_community --head HEAD"
  echo "  (main clone) git merge --no-ff -m \"Merge branch '$branch' into main_community: Community build $version and its What's new\" $branch"
  echo "  git worktree remove .claude/worktrees/$branch ; git worktree prune ; git branch -d $branch"
  [ $carry = 1 ] && echo "  bash scripts/community/release-gate.sh   # the carry"
  say "--dry-run: nothing written."
  exit 0
fi

# ---- 2 to 4. the work branch -----------------------------------------------------------------------
git worktree add -q -b "$branch" "$wt" main_community || fail "git worktree add failed"
left() { echo "release-bump: STOPPED; the branch $branch and its worktree $wt are left as they are. Fix there, or remove both (git worktree remove --force $wt; git branch -D $branch) and run again." >&2; exit 1; }
(
  set -e
  cd "$wt"
  for f in package.json package-lock.json; do set_version "$f" "$version"; done
  [ "$(git diff --numstat -- package.json | cut -f1,2)" = "1	1" ] || { echo "package.json: more than its version line changed" >&2; exit 1; }
  [ "$(git diff --numstat -- package-lock.json | cut -f1,2)" = "2	2" ] || { echo "package-lock.json: not exactly its two version lines" >&2; exit 1; }
  [ "$(git diff --name-only | wc -l)" -eq 2 ] || { echo "files other than the two package files changed" >&2; exit 1; }
  msg=$(mktemp)
  { printf 'Community build %s: %s\n\n' "$version" "$title"; tr -d '\r' < "$notes"; } > "$msg"
  git add package.json package-lock.json
  git commit -q -F "$msg"
  rm -f "$msg"
  node scripts/community/community-release-notes.mjs
  git add src/shared/communityReleaseNotes.ts
  git commit -q -m "What's new: $version"
  test_out=$(node --import tsx --test tests/communityReleaseNotes.test.mts 2>&1) || { printf '%s\n' "$test_out" | tail -30 >&2; exit 1; }
) || left
say "committed on $branch: $(git log --format='%h %s' -2 "$branch" | tr '\n' ';')"
if carry_out=$(node --import tsx "$here/release-carry.mts" main_community --head "$branch" 2>&1); then
  say "the carry will stand: every change since the trunk is the version, the notes or docs"
else
  say "WARNING: the carry will NOT stand (the full gate runs after the merge):"; printf '%s\n' "$carry_out" | sed -n 's/^file=other /  /p' | head -10
fi

# ---- 5. merge and clean up -------------------------------------------------------------------------
git merge -q --no-ff -m "Merge branch '$branch' into main_community: Community build $version and its What's new" "$branch" \
  || fail "the merge into main_community stopped; resolve on $branch in $wt (never in the main clone), then merge again"
say "merged: $(git log --format='%h %s' -1)"
git worktree remove "$wt" && git worktree prune && git branch -d "$branch" >/dev/null \
  || fail "clean-up failed; remove $wt and the branch $branch by hand (RULES.md rule 18)"
say "worktree and branch removed"

# ---- 6. the carry ----------------------------------------------------------------------------------
if [ $carry = 0 ]; then say "--no-carry: run bash scripts/community/release-gate.sh now, in the background (skill step 1.6)"; exit 0; fi
say "the carry: release-gate.sh on the bumped trunk"
bash "$here/release-gate.sh"
