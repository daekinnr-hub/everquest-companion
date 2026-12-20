#!/usr/bin/env bash
# release-gate.sh: the FULL pre-tag gate (the community-release skill, "Before the tag",
# steps 3 and 6), every lane at once, stamped by the tree it ran on.
#
# Why it exists (owner, 2026-12-14: "how come it takes us 2-4 hours to get a release out"): the
# gate ran its parts one after another (typecheck, lint, unit, cargo, then e2e: 25 minutes on
# 2026-12-14), and after a fix it ran everything again. Here the lanes run side by side, so the
# gate costs about the e2e wall (461 s warm on 2026-12-14; 602 s for 0.1.76 on 2026-12-15, where the
# delta had made the engine stale so cargo test and the e2e engine build both ran, the usual case on
# a release day), and a re-run after a fix re-runs only what the fix can have changed. Nothing is
# dropped: every lane runs on the tree that is tagged, or its result is carried from a tree whose
# inputs for that lane are the same.
#
# Usage (Git Bash, from the clone or worktree to gate, Node 24 first on PATH in /c/ form):
#   bash scripts/community/release-gate.sh           # the full gate on HEAD's tree
#   bash scripts/community/release-gate.sh --rerun   # after a fix to the last red gate (below)
#   bash scripts/community/release-gate.sh --status  # what is known about HEAD's tree; exit 0 if green
#   bash scripts/community/release-gate.sh --force   # run the full gate even on a tree already green
#   bash scripts/community/release-gate.sh --plan    # with or without --rerun: print what would run, run nothing
#
# Lanes, all started together:
#   e2e     npm run test:e2e (every spec; the runner's own alone-retry sorts flaky from red)
#   checks  npm run typecheck, then npm run lint
#   unit    known-reds.sh --no-retry, then cargo test --workspace when an engine input changed since
#           the previous community-* tag (engine-changed.sh); otherwise cargo is "skipped". A unit
#           test that fails runs again ALONE once the other lanes are done (known-reds.sh
#           --retry-alone, the same retry CI's known-reds.sh run makes): passing alone makes it
#           "flaky under load" (unit_flaky= in the stamp), failing again keeps the lane red.
#
# Every red is printed the moment its lane reports it ("RED so far (<lane>): ..."), not only in the
# verdict at the end, so a fix can start while the other lanes still run.
#
# The stamp: <git common dir>/eqc-release-gate/<tree>.txt, one key=value per line. A tree that is
# already green is not gated again (RULES.md rule 11: a tree equal to the gated tree is not gated
# again); the run prints so and exits 0. A red run records its tree in last-red, which --rerun
# diffs from; a green run clears it.
#
# --rerun reads the last red stamp and the files changed since its commit:
#   - typecheck, lint and unit always run again (about 3 minutes; they are cheap and global);
#   - cargo runs again if it was red or an engine input changed since then, else it is carried;
#   - e2e: carried when it was green and only docs or release tooling (scripts/community/) changed; when every change is a test file
#     (tests/e2e/**, tests/*.test.mts) only the red specs and the specs that import a changed e2e
#     helper (followed through helper imports) run; any other change (src/, engine/, scripts/,
#     fixtures, package files) runs every spec again. A test file cannot change what the app does,
#     so a spec whose own files did not change keeps its result. The version and the notes (the
#     carry's rule, below) count as docs here, and add the version specs.
#
# The carry (owner, 2026-12-15: start the gate before the bump, "as long as it doesn't miss
# something"): with no green stamp for HEAD's tree, the gate looks for the nearest green stamp on an
# ancestor commit. If every change since it is the version (package.json / package-lock.json, the
# "version" lines and nothing else), the What's new notes (src/shared/communityReleaseNotes.ts) or
# docs (scripts/community/release-carry.mts decides, from the changed lines; releaseCarryLib.mts has
# the rules, tests/releaseCarry.test.mts pins them), it runs typecheck, lint, the WHOLE unit suite,
# and only the e2e specs that reach a version or notes surface; cargo and the other specs carry. Any
# other change runs the full gate as before. A gate still running on such an ancestor is waited for
# first (or on this same tree), so the run after the bump can be started at once, in the background.
# EQC_GATE_STAMPS=<dir> keeps the stamps elsewhere (for trying the script on fake stamps).
set -uo pipefail

mode=full; plan=0
for a in "$@"; do
  case "$a" in
    --rerun) mode=rerun ;;
    --status) mode=status ;;
    --force) mode=force ;;
    --plan) plan=1 ;;
    -h|--help) sed -n '2,50p' "$0"; exit 0 ;;
    *) echo "release-gate: unknown argument $a" >&2; exit 2 ;;
  esac
done

here=$(cd "$(dirname "$0")" && pwd)
repo=$(git rev-parse --show-toplevel)
cd "$repo"
common=$(cd "$(git rev-parse --git-common-dir)" && pwd)
stamps="${EQC_GATE_STAMPS:-$common/eqc-release-gate}"
running_dir="$stamps/running"
mkdir -p "$stamps" "$running_dir"
tree=$(git rev-parse HEAD^{tree})
commit=$(git rev-parse HEAD)
stamp="$stamps/$tree.txt"

get() { # get <file> <key>
  grep -m1 "^$2=" "$1" 2>/dev/null | cut -d= -f2-
}

green_stamp() { # every lane green or skipped
  [ -f "$1" ] || return 1
  for k in typecheck lint unit cargo e2e; do
    case "$(get "$1" "$k")" in green|skipped|carried-green|carried-skipped) ;; *) return 1 ;; esac
  done
}

carry_cli() { # carry_cli <base commit>: can a green gate on <base> stand for HEAD? exit 0 = yes
  node --import tsx "$here/release-carry.mts" "$1" --head "$commit"
}
alive() { [ -n "$1" ] && kill -0 "$1" 2>/dev/null; }

if [ "$mode" = status ]; then
  if [ -f "$stamp" ]; then cat "$stamp"; else echo "no gate has run on tree $tree (HEAD $commit)"; fi
  green_stamp "$stamp"; exit $?
fi

# A gate running now on this tree, or on an ancestor whose result would carry to this one (the
# gate started before the bump): wait for it rather than start a second, full one beside it.
if [ "$mode" = full ]; then
  for m in "$running_dir"/*.txt; do
    [ -f "$m" ] || continue
    rc=$(get "$m" commit); rp=$(get "$m" pid)
    alive "$rp" || { rm -f "$m"; continue; }
    if [ "$rc" = "$commit" ] || { git merge-base --is-ancestor "$rc" HEAD 2>/dev/null && carry_cli "$rc" > /dev/null 2>&1; }; then
      if [ $plan = 1 ]; then
        echo "release-gate --plan: a gate is running on $rc (pid $rp); a real run waits for it to finish first."
      else
        echo "release-gate: a gate is running on $rc (pid $rp) and its result can stand for this tree; waiting for it."
        while alive "$rp"; do sleep 15; done
        if ! green_stamp "$stamps/$(basename "$m" .txt).txt"; then
          echo "release-gate: that gate ended RED (or left no stamp): fix on a work branch, merge, then run --rerun (it counts the bump and the notes as docs)." >&2
          exit 1
        fi
        echo "release-gate: that gate has finished green."
      fi
    fi
  done
fi

if [ $plan = 0 ] && [ "$mode" != force ] && green_stamp "$stamp"; then
  echo "release-gate: tree $tree is already green ($(get "$stamp" when), commit $(get "$stamp" commit)); nothing to run."
  exit 0
fi

if [ $plan = 0 ] && [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "release-gate: the tree has uncommitted changes; commit first so the stamp names what was gated." >&2
  exit 2
fi

node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ $plan = 0 ] && [ "$node_major" != 24 ]; then
  echo "release-gate: node $(node -v 2>/dev/null) is first on PATH; put Node 24 first in /c/ form (WORKFLOW.md)." >&2
  exit 2
fi

# ---- the carry: the nearest green gate on an ancestor, when only the version, notes or docs moved --
carried_from=""; carry_out=""
if [ "$mode" = full ] && ! green_stamp "$stamp"; then
  best=""; best_n=""
  for s in "$stamps"/*.txt; do
    { [ -f "$s" ] && green_stamp "$s"; } || continue
    c=$(get "$s" commit)
    { [ -n "$c" ] && [ "$c" != "$commit" ]; } || continue
    git merge-base --is-ancestor "$c" HEAD 2>/dev/null || continue
    n=$(git rev-list --count "$c..HEAD")
    if [ -z "$best_n" ] || [ "$n" -lt "$best_n" ]; then best=$s; best_n=$n; fi
  done
  if [ -n "$best" ]; then
    carry_out=$(carry_cli "$(get "$best" commit)" 2>&1 | tr -d '\r')
    if grep -q '^carry=yes$' <<< "$carry_out"; then   # printed only when every file carries (exit 0)
      mode=carry; carried_from=$(basename "$best" .txt)
    else
      echo "release-gate: the nearest green gate (commit $(get "$best" commit)) does not carry here; the full gate runs. Not the version, the notes or docs:"
      sed -n 's/^file=other /  /p' <<< "$carry_out" | head -10
    fi
  fi
fi

# ---- what each lane does this time ----------------------------------------------------------
run_unit=1; run_checks=1; run_cargo=auto; e2e_specs=all
if [ "$mode" = carry ]; then
  prev="$stamps/$carried_from.txt"
  echo "release-gate: carry from the green gate on $(get "$prev" commit) (tree $carried_from); every change since is the version, the notes or docs:"
  sed -n 's/^file=/  /p' <<< "$carry_out"
  run_cargo="carry:$(get "$prev" cargo)"
  if grep -q '^release_changed=yes$' <<< "$carry_out"; then
    e2e_specs=$(sed -n 's/^specs=//p' <<< "$carry_out")
    [ -n "$e2e_specs" ] || e2e_specs=all
  else
    e2e_specs=carry
  fi
fi
if [ "$mode" = rerun ]; then
  last=$(cat "$stamps/last-red" 2>/dev/null || true)
  prev="$stamps/$last.txt"
  [ -n "$last" ] && [ -f "$prev" ] || { echo "release-gate: --rerun needs an earlier red gate; none is recorded. Run the full gate." >&2; exit 2; }
  base=$(get "$prev" commit)
  git cat-file -e "$base^{commit}" 2>/dev/null || { echo "release-gate: the red gate's commit $base is gone; run the full gate." >&2; exit 2; }
  carried_from="$last"
  # --no-renames: a file moved from src/ into docs/ is a change to src/ as well.
  mapfile -t changed < <(git diff --name-only --no-renames "$base" HEAD)
  echo "release-gate: re-run after the red gate on $base; ${#changed[@]} file(s) changed since."
  # The version and the notes, proved from their changed lines (release-carry.mts), count as docs
  # for the e2e carry and add the specs that show them.
  rerun_carry=$(carry_cli "$base" 2>/dev/null | tr -d '\r')
  declare -A kind_of=()
  while IFS= read -r l; do p=${l#* }; kind_of[${p%%: *}]=${l%% *}; done < <(sed -n 's/^file=//p' <<< "$rerun_carry")
  release_touched=0

  # cargo
  prev_cargo=$(get "$prev" cargo)
  if [ "$prev_cargo" != red ] && [ "$(bash scripts/community/engine-changed.sh "$base")" = no ]; then
    run_cargo="carry:$prev_cargo"
  fi

  # e2e
  only_docs=1; only_tests=1
  for f in "${changed[@]}"; do
    case "${kind_of[$f]:-}" in version|notes) release_touched=1; continue ;; esac
    case "$f" in
      docs/*|*.md|scripts/community/*) ;;   # release tooling ships in no build
      tests/e2e/run-all.mts|tests/e2e/build.mts|tests/e2e/appWindow.mts) only_docs=0; only_tests=0 ;;
      tests/e2e/*|tests/*.test.mts) only_docs=0 ;;
      *) only_docs=0; only_tests=0 ;;
    esac
  done
  prev_e2e=$(get "$prev" e2e)
  if [ "$prev_e2e" = green ] || [ "$prev_e2e" = carried-green ]; then
    if [ $only_docs = 1 ]; then e2e_specs="carry"; fi
  fi
  if [ "$e2e_specs" = all ] && [ $only_tests = 1 ]; then
    # The red specs, plus every spec that reaches a changed e2e file through its imports.
    declare -A pick=()
    for s in $(get "$prev" e2e_red); do pick[$s]=1; done
    # Every spec that reaches a changed e2e file through its relative imports (one pass in node:
    # a grep per file and per touched name took minutes on Windows once a shared helper changed).
    mapfile -t reached < <(printf '%s\n' "${changed[@]}" | grep -E '^tests/e2e/[^/]+\.mts$' | node -e '
      const fs = require("fs"), path = require("path");
      const dir = "tests/e2e";
      const base = (f) => path.basename(f).replace(/\.(m?[jt]s)$/, "");
      const touched = new Set(fs.readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean).map(base));
      const imports = {};
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".mts"))) {
        const src = fs.readFileSync(path.join(dir, f), "utf8");
        imports[base(f)] = [...src.matchAll(/from\s+["\x27]\.\/([^"\x27]+)["\x27]/g)].map((m) => base(m[1]));
      }
      for (let grew = true; grew; ) {
        grew = false;
        for (const [f, deps] of Object.entries(imports)) {
          if (!touched.has(f) && deps.some((d) => touched.has(d))) { touched.add(f); grew = true; }
        }
      }
      for (const t of touched) if (t.endsWith(".e2e") && imports[t]) console.log(t + ".mts");
    ')
    for s in "${reached[@]}"; do pick[$s]=1; done
    if [ ${#pick[@]} -eq 0 ]; then
      if [ "$prev_e2e" = green ] || [ "$prev_e2e" = carried-green ]; then e2e_specs="carry"; else e2e_specs=all; fi
    else
      e2e_specs="${!pick[*]}"
    fi
  fi
  if [ $release_touched = 1 ] && [ "$e2e_specs" != all ]; then
    declare -A both=()
    if [ "$e2e_specs" != carry ]; then for s in $e2e_specs; do both[$s]=1; done; fi
    for s in $(sed -n 's/^specs=//p' <<< "$rerun_carry"); do both[$s]=1; done
    if [ ${#both[@]} -eq 0 ]; then e2e_specs=all; else e2e_specs="${!both[*]}"; fi
  fi
fi

engine_base=$(git describe --tags --match 'community-*' --abbrev=0 HEAD 2>/dev/null || echo main_community)
if [ "$run_cargo" = auto ]; then
  if [ "$(bash scripts/community/engine-changed.sh "$engine_base")" = yes ]; then run_cargo=1; else run_cargo=skip; fi
fi

if [ $plan = 1 ]; then
  echo "release-gate --plan: tree $tree, HEAD $commit, mode $mode${carried_from:+ (from tree $carried_from)}"
  echo "  checks: typecheck + lint"
  echo "  unit:   known-reds.sh; cargo: $run_cargo (engine inputs since $engine_base)"
  echo "  e2e:    $e2e_specs"
  exit 0
fi

# ---- run the lanes ----------------------------------------------------------------------------
# The running mark: a later run on this tree, or on a tree this one's result carries to, waits on it.
running="$running_dir/$tree.txt"
printf 'commit=%s\npid=%s\nstarted=%s\n' "$commit" "$$" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$running"
trap 'rm -f "$running"' EXIT
logs=$(mktemp -d "${TMPDIR:-/tmp}/release-gate-XXXXXX")
started=$(date +%s)
echo "release-gate: tree $tree, HEAD $commit; logs in $logs"
echo "  checks: typecheck + lint"
echo "  unit:   known-reds.sh; cargo: $run_cargo (engine inputs since $engine_base)"
echo "  e2e:    $e2e_specs"

# live_reds <lane>: reads a lane's output as it is written (the lane's log gets all of it through
# tee) and prints each red line at once. unit: known-reds.sh's "unit red:" lines; cargo: "test ...
# FAILED"; e2e: the runner's "[e2e] ✖" line for a spec that failed (a spec that failed in the
# parallel pass runs again alone at the end of the e2e run, so it may still turn out flaky).
live_reds() {
  awk -v lane="$1" '
    { sub(/\r$/, "") }
    lane == "unit" && /^unit red: / { t = $0; sub(/^unit red: /, "", t); print "  RED so far (unit): " t; fflush() }
    lane == "cargo" && /^test .* \.\.\. FAILED$/ { t = $0; sub(/^test /, "", t); sub(/ \.\.\. FAILED$/, "", t); print "  RED so far (cargo): " t; fflush() }
    lane == "e2e" && /^\[e2e\] ✖ / { t = $0; sub(/^\[e2e\] ✖ /, "", t); print "  RED so far (e2e): " t; fflush() }
  '
}
lane_e2e() {
  case "$e2e_specs" in
    carry) echo carry > "$logs/e2e.status"; return ;;
    all) npm run test:e2e 2>&1 | tee "$logs/e2e.log" | live_reds e2e ;;
    *) # shellcheck disable=SC2086
       npm run test:e2e -- $e2e_specs 2>&1 | tee "$logs/e2e.log" | live_reds e2e ;;
  esac
  echo "${PIPESTATUS[0]}" > "$logs/e2e.status"
}
lane_checks() {
  local s
  npm run typecheck > "$logs/typecheck.log" 2>&1; s=$?; echo $s > "$logs/typecheck.status"
  [ $s = 0 ] || echo "  RED so far (typecheck): $logs/typecheck.log"
  npm run lint > "$logs/lint.log" 2>&1; s=$?; echo $s > "$logs/lint.status"
  [ $s = 0 ] || echo "  RED so far (lint): $logs/lint.log"
}
lane_unit() {
  # This tooling's known-reds.sh (delta-gate.sh gates an older commit with it); it reads the gated
  # tree's known-reds.txt.
  bash "$here/known-reds.sh" --no-retry 2>&1 | tee "$logs/unit.log" | live_reds unit
  echo "${PIPESTATUS[0]}" > "$logs/unit.status"
  case "$run_cargo" in
    1) ( cd engine && nice -n 10 cargo test --workspace --no-fail-fast ) 2>&1 | tee "$logs/cargo.log" | live_reds cargo
       echo "${PIPESTATUS[0]}" > "$logs/cargo.status" ;;
    *) echo "$run_cargo" > "$logs/cargo.status" ;;
  esac
}

lane_e2e & p1=$!
lane_checks & p2=$!
lane_unit & p3=$!
wait $p2; echo "  checks done ($(( $(date +%s) - started ))s): typecheck $(cat "$logs/typecheck.status"), lint $(cat "$logs/lint.status")"
wait $p3; echo "  unit done ($(( $(date +%s) - started ))s): unit $(cat "$logs/unit.status"), cargo $(cat "$logs/cargo.status")"
wait $p1; echo "  e2e done ($(( $(date +%s) - started ))s): $(cat "$logs/e2e.status")"

# A unit test that failed while the other lanes loaded the machine is run again ALONE, now that they
# are done: the rule for unit flakes (WORKFLOW.md, "Known unit flake": re-run before treating it as
# red), done the way the e2e runner already does it, by known-reds.sh --retry-alone (CI's
# known-reds.sh run makes the same retry right after its suite). One that passes alone is "flaky
# under load", named in the stamp; one that fails again keeps the lane red. 2026-12-14:
# jsonChunkRead's 60 ms slice budget broke once beside e2e and cargo, and passed alone three times
# in three.
unit_flaky=""
if [ "$(cat "$logs/unit.status")" != 0 ]; then
  mapfile -t failing < <(tr -d '\r' < "$logs/unit.log" | sed -n '/^STOP: failing tests that are not known reds:/,$p' | sed -n 's/^  //p')
  if [ ${#failing[@]} -gt 0 ]; then
    echo "  unit: ${#failing[@]} failing test(s); each runs again alone"
    alone=$(printf '%s\n' "${failing[@]}" | bash "$here/known-reds.sh" --retry-alone 2>&1); alone_status=$?
    printf '%s\n' "$alone" >> "$logs/unit-alone.log"
    printf '%s\n' "$alone" | tr -d '\r' | grep -E '^(passed|RED) alone: ' | sed 's/^/    /'
    unit_flaky=$(printf '%s\n' "$alone" | tr -d '\r' | sed -n 's/^passed alone: //p' | awk '{ printf "%s%s", (NR > 1 ? " | " : ""), $0 }')
    [ $alone_status = 0 ] && echo 0 > "$logs/unit.status"
  fi
fi

# ---- the verdict and the stamp ----------------------------------------------------------------
verdict() { # verdict <status file content>
  case "$1" in
    0) echo green ;;
    skip) echo skipped ;;
    carry) echo "carried-$(get "$stamps/$carried_from.txt" e2e | sed 's/^carried-//')" ;;
    carry:*) echo "carried-${1#carry:}" | sed 's/carried-carried-/carried-/' ;;
    *) echo red ;;
  esac
}
tc=$(verdict "$(cat "$logs/typecheck.status")")
li=$(verdict "$(cat "$logs/lint.status")")
un=$(verdict "$(cat "$logs/unit.status")")
ca=$(verdict "$(cat "$logs/cargo.status")")
e2=$(verdict "$(cat "$logs/e2e.status")")

e2e_run=""; e2e_red=""; e2e_flaky=""
if [ -f "$logs/e2e.log" ]; then
  e2e_run=$(tr -d '\r' < "$logs/e2e.log" | grep -oE 'artifacts/[0-9TZ-]+/' | tail -1 | sed 's#artifacts/##; s#/$##')
  if [ -n "$e2e_run" ] && [ -f "tests/e2e/artifacts/$e2e_run/summary.json" ]; then
    e2e_red=$(node -e 'const s=require(process.argv[1]); console.log((s.red||[]).join(" "))' "$repo/tests/e2e/artifacts/$e2e_run/summary.json")
    e2e_flaky=$(node -e 'const s=require(process.argv[1]); console.log((s.flaky||[]).join(" "))' "$repo/tests/e2e/artifacts/$e2e_run/summary.json")
  fi
fi

{
  echo "tree=$tree"
  echo "commit=$commit"
  echo "when=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "seconds=$(( $(date +%s) - started ))"
  echo "mode=$mode"
  [ "$mode" = rerun ] && echo "rerun_of=$carried_from"
  [ "$mode" = carry ] && echo "carry_of=$carried_from"
  echo "typecheck=$tc"
  echo "lint=$li"
  echo "unit=$un"
  echo "cargo=$ca"
  echo "e2e=$e2"
  echo "e2e_scope=$e2e_specs"
  echo "e2e_run=$e2e_run"
  echo "e2e_red=$e2e_red"
  echo "e2e_flaky=$e2e_flaky"
  echo "unit_flaky=$unit_flaky"
  echo "logs=$logs"
} > "$stamp"

echo
cat "$stamp"
if green_stamp "$stamp"; then
  # A green gate ends the red one --rerun would diff from, so a later --rerun after a NEW red diffs
  # from that red, never a stale one (delta-gate.sh's run on a data commit leaves the record alone).
  [ -n "${EQC_GATE_KEEP_LAST:-}" ] || rm -f "$stamps/last-red"
  echo
  echo "release-gate: GREEN on tree $tree."
  exit 0
fi
[ -n "${EQC_GATE_KEEP_LAST:-}" ] || echo "$tree" > "$stamps/last-red"   # delta-gate.sh sets it: its quest reds are expected
echo
echo "release-gate: RED. Read the red lane's log in $logs; fix on a work branch, merge, then run with --rerun." >&2
for k in typecheck lint unit cargo; do
  [ "$(get "$stamp" $k)" = red ] && { echo "--- $k (tail)" >&2; tail -25 "$logs/$k.log" >&2; }
done
[ "$e2" = red ] && echo "--- e2e red: $e2e_red (artifacts/$e2e_run/)" >&2
exit 1
