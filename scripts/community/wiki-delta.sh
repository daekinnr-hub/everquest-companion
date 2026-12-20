#!/usr/bin/env bash
# The wiki delta, end to end, as docs/community/agent/DATA_REFRESH.md "Delta procedure" has it run
# by hand: the GitHub pack compare, the delta's dry run, a work tree with the caches junctioned in,
# the pack import (Eye of Zomm fields, under the revision rule; owner, 2026-11-28: the delta is applied
# AFTER it), the delta itself, the pack import again (idempotent: re-fills pages the delta read at the
# pack's own revision), data-diff and validate-data, one data commit with the counts, the release-mode
# compare, then (unless told not to) the unit gate, the merge into main_community from the main
# tree, and the clean-up of junctions, worktree and branch. Owner's word to run it is the trigger
# (RULES.md rule 15): every run reads the wiki.
#
#   bash scripts/community/wiki-delta.sh                 # the whole run, merged into main_community
#   bash scripts/community/wiki-delta.sh --dry-run       # compare + the delta's dry run; nothing written
#   bash scripts/community/wiki-delta.sh --no-dry-run    # unattended (a release run): skip the delta's dry run,
#                                                        #   which reads the wiki's change feed a second time
#   bash scripts/community/wiki-delta.sh --no-merge      # stop after the data commit on delta-<date>
#                                                        #   (a release-prep branch: DATA_REFRESH.md, "One release-prep branch")
#   bash scripts/community/wiki-delta.sh --all-pages     # also read every article no cache holds (rare)
#   bash scripts/community/wiki-delta.sh --push          # push main_community to origin after the merge
#   bash scripts/community/wiki-delta.sh --extra="A Title|Another"   # hand-named pages (scrape-delta --extra)
#
# Runs from the MAIN clone's root, on main_community, with a clean tree. Node 24 is found on PATH or
# under %APPDATA%/nvm. The dev app can stay up (nothing here touches out/ or the engine).
#
# When it stops before the merge with a data commit (moved quest overrides, or --no-merge), it starts
# the data's full gate itself, in the background from the main clone (delta-gate.sh <data commit>,
# logging to a file it names), and when overrides moved it runs the review's first stage on the
# branch (quest-review.sh prepare --recheck, offline), so the review starts at its readers.
#
# What it leaves behind on purpose: the run's log in $TMPDIR (named at the end), the delta gate's log
# beside it, and with --dry-run the dry run's ledger line, uncommitted in the main clone (the next real
# run carries it over).
set -uo pipefail

dry=0; nodry=0; merge=1; push=0; allpages=""; extra=""
for a in "$@"; do
  case "$a" in
    --dry-run) dry=1 ;;
    --no-dry-run) nodry=1 ;;
    --no-merge) merge=0 ;;
    --push) push=1 ;;
    --all-pages) allpages="--all-pages" ;;
    --extra=*) extra="$a" ;;
    -h|--help) sed -n '2,31p' "$0"; exit 0 ;;
    *) echo "unknown flag: $a" >&2; exit 2 ;;
  esac
done
[ "$dry" = 1 ] && [ "$nodry" = 1 ] && { echo "--dry-run and --no-dry-run together make no sense" >&2; exit 2; }

say() { printf '\n== %s\n' "$*"; }
die() { echo "STOP: $*" >&2; exit 1; }

# --- where we are -----------------------------------------------------------------------------
repo=$(git rev-parse --show-toplevel) || die "not in a git checkout"
cd "$repo"
[ "$(git rev-parse --git-dir)" = ".git" ] || die "run this from the main clone, not a worktree"
[ "$(git branch --show-current)" = "main_community" ] || die "main clone must be on main_community"
# A dry run's own ledger line is the one change allowed here: the real run carries it over below.
[ -z "$(git status --porcelain -- . ':!docs/community/wiki-usage/ledger.jsonl')" ] || die "main clone is not clean: commit or revert first"
[ -d scripts/sources/cache/items ] && [ -d scripts/sources/cache/mobs ] || die "the item and mob caches are missing from this clone (DATA_REFRESH.md, caches)"

# --- Node 24 ----------------------------------------------------------------------------------
if ! node -v 2>/dev/null | grep -q '^v24\.'; then
  nv=$(ls -d "${APPDATA:-}"/nvm/v24.* 2>/dev/null | sort -V | tail -1)
  [ -n "$nv" ] || die "Node 24 not on PATH and not under %APPDATA%/nvm"
  export PATH="$nv:$PATH"
fi
echo "node $(node -v) in $repo"
unset ELECTRON_RUN_AS_NODE

date_tag=$(date +%Y-%m-%d)
branch="delta-$date_tag"
n=2
while git show-ref --verify --quiet "refs/heads/$branch"; do branch="delta-$date_tag-$n"; n=$((n + 1)); done
wt="$repo/.claude/worktrees/$branch"
log="${TMPDIR:-/tmp}/wiki-delta-$date_tag-$$.log"; : > "$log"
echo "log: $log"
run() { "$@" 2>&1 | tee -a "$log"; return "${PIPESTATUS[0]}"; }

# --- 1. the pack compare, 2. the dry run (both in the main clone) ------------------------------
say "GitHub pack compare"
run npx tsx scripts/eoz-compare.mts || die "eoz-compare failed"

say "pack import dry run (what the Eye of Zomm pack would add; nothing written)"
run npx tsx scripts/eoz-import.mts --dry-run || die "pack import dry run failed"

if [ "$nodry" = 1 ]; then
  # The real delta below reads the same feed and prints the same page count; only the preview is skipped.
  say "delta dry run skipped (--no-dry-run): the delta itself reads the feed once"
else
  say "delta dry run (reads the wiki's recent changes)"
  run npx tsx scripts/scrape-delta.mts --dry-run $allpages || die "dry run failed"
fi
if [ "$dry" = 1 ]; then
  echo
  echo "Dry run only. The dry run's ledger line is uncommitted in docs/community/wiki-usage/ledger.jsonl;"
  echo "a real run carries it into its work branch. Log: $log"
  exit 0
fi
# The dry run appended its line to the main clone's ledger: keep the text, clear the tree.
ledger=docs/community/wiki-usage/ledger.jsonl
dry_lines=$(git diff --no-color -- "$ledger" | grep '^+{' | sed 's/^+//' || true)
git checkout -- "$ledger"

# --- 3. the work tree, caches junctioned in -----------------------------------------------------
say "work tree $wt on $branch"
git worktree add -b "$branch" "$wt" main_community >/dev/null || die "worktree add failed"
wwt=$(cygpath -w "$wt"); wrepo=$(cygpath -w "$repo")
powershell -NoProfile -Command "
  New-Item -ItemType Junction -Path '$wwt\\node_modules' -Target '$wrepo\\node_modules' | Out-Null
  foreach (\$c in 'items','mobs','rendered','eoz') {
    New-Item -ItemType Junction -Path \"$wwt\\scripts\\sources\\cache\\\$c\" -Target \"$wrepo\\scripts\\sources\\cache\\\$c\" | Out-Null
  }" || die "junctions failed"
for p in node_modules scripts/sources/cache/items scripts/sources/cache/mobs scripts/sources/cache/rendered scripts/sources/cache/eoz; do
  [ -d "$wt/$p" ] || die "junction missing: $wt/$p"
done
if [ -n "$dry_lines" ]; then printf '%s\n' "$dry_lines" >> "$wt/$ledger"; fi

cleanup_tree() {
  # Junctions first, by handle (rm -rf would follow them into the main clone's files), then the tree.
  powershell -NoProfile -Command "
    foreach (\$p in 'node_modules','scripts\\sources\\cache\\items','scripts\\sources\\cache\\mobs','scripts\\sources\\cache\\rendered','scripts\\sources\\cache\\eoz') {
      \$j = Join-Path '$wwt' \$p; if (Test-Path \$j) { (Get-Item \$j).Delete() }
    }" >/dev/null
  git worktree remove --force "$wt" >/dev/null 2>&1 || true
}

# --- 4. the pack import, the delta on top, the import again; 5. diff and validate (in the work tree)
# Every offline generator below runs through gen-stamped.mts: skipped when every file it read and wrote still holds
# the bytes its last run left (scripts/sources/genStamp.ts; WORKFLOW.md, "Generator stamps"). The quest pack and the
# byte ledger are built once, at the end (the delta's --quest-pack-after): before 2026-12-15 the delta built the
# pack, the second import re-measured the ledger, and the pack was built again after it.
cd "$wt"
stamped() { run npx tsx scripts/gen-stamped.mts "$@"; }
say "pack import (before the delta)"
stamped scripts/eoz-import.mts || { cleanup_tree; die "the pack import failed; branch $branch kept for a look"; }
say "delta --titles-from-compare $allpages $extra"
run npx tsx scripts/scrape-delta.mts --titles-from-compare --quest-pack-after $allpages $extra || { cleanup_tree; die "the delta failed; branch $branch kept for a look"; }
say "pack import (after the delta)"
stamped scripts/eoz-import.mts || { cleanup_tree; die "the pack import after the delta failed; branch $branch kept for a look"; }
# The pack built from the files as they now stand: after the second import put the pack's fields (an NPC's class)
# back on mobs.json.
say "quest pack (questDetails / questItems / questNpcs .json, offline)"
stamped scripts/build-quest-pack.mts || die "the quest pack build failed"
say "spell numeral names (spellNumeralNames.json, offline)"
stamped scripts/gen-spell-numeral-names.mts || die "the spell numeral names failed"
say "zone keys and their quests' pieces (src/shared/zoneKeys.json, offline)"
stamped scripts/gen-zone-keys.mts || die "the zone keys failed"
say "recommended levels and ZEM (src/shared/zoneRecommended.json, offline)"
stamped scripts/gen-zone-recommended.mts || die "the recommended levels failed"
say "where to level table (src/shared/zoneLevelTable.json, offline: the recommended levels, ZEM and mob bands baked)"
stamped scripts/gen-zone-level-table.mts || die "the where to level table failed"
say "succor points (src/shared/succorPoints.json, offline: the zone pages and the Travel Guide's Evacuate Locations, as the delta left them)"
# No manual overrides (owner, 2026-12-18): a point found in game goes on the wiki and arrives here. Then --check: the
# committed file must be what the caches give, or the run stops (a stamp skip or a hand edit would otherwise ship stale).
stamped scripts/community/gen-succor-points.mts || die "the succor points failed"
run npx tsx scripts/community/gen-succor-points.mts --check || die "the succor points drift from the caches: gen-succor-points.mts --check names the zones"
say "byte ledger (dataWeight.generated.json, offline: once, after every file it weighs is written)"
stamped --node=--expose-gc scripts/gen-data-weight.mts || die "the byte ledger failed"
say "data-diff"
run npx tsx scripts/data-diff.mts || die "data-diff failed"
say "validate-data"
run npx tsx scripts/validate-data.mts || die "validate-data failed"

# The overrides the delta put behind (owner, 2026-12-13): every quest override (AI, owner, log) whose page
# revision moved is named here, offline, so the quest review that follows reads them under the override policy.
say "quest overrides whose page moved (quest-review status, offline; the review is the next step)"
run bash scripts/community/quest-review.sh status || echo "NOTE: quest-review status failed; run it by hand before the quest review"

# --- 6. the data commit, with the counts --------------------------------------------------------
say "commit"
git add -A
if git diff --cached --name-only | grep -qE '^(node_modules|scripts/sources/cache/(items|mobs|rendered|eoz))/'; then
  die "a junctioned path is staged; unstage it before committing"
fi
if git diff --cached --quiet; then
  echo "nothing changed: no data commit"
  changed=0
else
  changed=1
  pages=$(grep -E '^\s+[0-9]+ pages changed' "$log" | tail -1 | sed -E 's/^\s+//' || true)
  wiki=$(grep -E '^Wiki requests this run' "$log" | sed -E 's/^Wiki requests this run: //' | paste -sd ';' - || true)
  diffsum=$(awk '/^== data-diff/{f=1;next} /^== validate-data/{f=0} f && /^src\//' "$log" || true)
  # The first import's report: what the pack added before the delta (the second only re-fills).
  packsum=$(awk '/^== pack import \(before/{f=1;next} /^== /{f=0} f && /^  (mobs\.|lootSets|now:|NPC pages|loot-set pages)/' "$log" | sed -E 's/   e\.g\..*//' || true)
  git commit -q -F - <<EOF
Delta scrape $date_tag: ${pages:-see log}

Wiki requests (ledger): ${wiki:-see ledger.jsonl}

New or changed pack fields (eoz-import, before the delta):
${packsum:-none}

data-diff:
${diffsum:-unchanged}
EOF
  git log --oneline -1
fi

# --- 7. the release-mode compare ---------------------------------------------------------------
say "compare --release"
run npx tsx scripts/eoz-compare.mts --release || echo "NOTE: the release compare says something is behind; read it before releasing"

# A moved override turns its quest's tests red until the review has read it again, so gating first
# only spends a unit run to rediscover that (2026-12-14: 40 of 47 delta reds were two moved epic
# overrides, cleared by the review an hour later). With moved overrides the run stops here: the
# review runs on this branch, then the gate once, then the merge.
moved=$(grep -cE '^(AI|owner|log) override (whose page moved|to re-check)' "$log" || true)
stop=0
if [ "$merge" = 0 ]; then stop=1; fi
if [ "$merge" = 1 ] && [ "${moved:-0}" -gt 0 ] && [ "$changed" = 1 ]; then stop=1; fi

if [ "$stop" = 1 ] && [ "$changed" = 1 ]; then
  # The data's full gate, started here rather than printed for someone to start (2026-12-15): every lane
  # on the data commit in the gate's own worktree, in the background, while the review runs. From the
  # main clone, with the main clone's tooling; it outlives this script and logs to the file named here.
  data_commit=$(git rev-parse --short HEAD)
  gatelog="${log%.log}-gate-$data_commit.log"
  say "the data's full gate, in the background (delta-gate.sh $data_commit)"
  ( cd "$repo" && nohup bash scripts/community/delta-gate.sh "$data_commit" > "$gatelog" 2>&1 < /dev/null & )
  echo "started; its log: $gatelog (it ends with 'delta-gate: release-gate exit <N>'; 0 is green)"
  if [ "${moved:-0}" -gt 0 ]; then
    # The review's first stage, offline (quest-review skill, "After a delta"): the moved AI overrides as
    # pageChanged, the owner and log ones with --recheck. It only writes the run's work files.
    say "quest review, first stage (quest-review.sh prepare --recheck, offline)"
    run bash scripts/community/quest-review.sh prepare --recheck \
      || echo "NOTE: prepare --recheck failed; run it by hand on $branch before the quest review"
  fi
fi

if [ "$merge" = 1 ] && [ "$stop" = 1 ]; then
  echo
  echo "Stopped before the gate: $moved quest override(s) moved (listed above). Their tests stay red until the quest review reads them."
  echo "The data's full gate is running in the background (log above). The review's batches are prepared (above)."
  echo "Next, on branch $branch in $wt: the quest review from its readers on (quest-review skill), clear any census reds"
  echo "(DATA_REFRESH.md, 'Expect new reds'), known-reds.sh once, then from the main clone: git merge --no-ff $branch;"
  echo "remove the junctions by handle, the worktree and the branch."
  echo "For a release, keep the branch open for the guides pull and the developer's route, then gate its tip once:"
  echo "  bash scripts/community/delta-gate.sh --final <tip>   (DATA_REFRESH.md, 'One release-prep branch'). Log: $log"
  exit 0
fi

if [ "$merge" = 0 ]; then
  echo
  echo "Stopped before the gate and merge (--no-merge). Branch $branch in $wt, junctions in place."
  [ "$changed" = 1 ] && echo "The data's full gate is running in the background (log above)."
  echo "Finish with: known-reds.sh there, then from the main clone: git merge --no-ff $branch; remove the junctions by handle, the worktree and the branch."
  echo "A release-prep branch: the review, the guides pull and the developer's route here, then from the main clone"
  echo "  bash scripts/community/delta-gate.sh --final <tip>, and the merge (DATA_REFRESH.md, 'One release-prep branch'). Log: $log"
  exit 0
fi

# --- 8. gate on the branch, merge from the main tree, clean up ------------------------------------
if [ "$changed" = 1 ]; then
  say "unit gate on $branch (known-reds.sh)"
  run bash scripts/community/known-reds.sh || { echo "the gate is red on $branch; the tree and branch are kept in $wt. Clear the reds there (DATA_REFRESH.md, 'Expect new reds'), then merge by hand." >&2; exit 1; }
fi
cd "$repo"
say "merge into main_community"
if [ "$changed" = 1 ]; then
  git merge --no-ff --no-edit "$branch" || die "merge failed; resolve in $repo"
fi
cleanup_tree
git branch -d "$branch" >/dev/null 2>&1 || git branch -D "$branch" >/dev/null 2>&1 || true
git worktree prune
if [ "$push" = 1 ] && [ "$changed" = 1 ]; then
  say "push"
  git push origin main_community || die "push failed"
fi
echo
echo "Done. main_community at $(git rev-parse --short HEAD). Log: $log"
[ "$changed" = 1 ] || echo "(no data changed; nothing merged)"
