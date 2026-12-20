#!/usr/bin/env bash
# Run the unit suite and pass only if every failing test is one the community build is KNOWN to
# fail, by name. Used by .github/workflows/community-release.yml and release-gate.sh; runs locally
# the same way.
#
#   scripts/community/known-reds.sh                 # the suite, then each new failure again ALONE
#   scripts/community/known-reds.sh --no-retry      # the suite only: a new failure stops at once
#   scripts/community/known-reds.sh --retry-alone   # no suite: the test names on stdin, each alone
#
# THE KNOWN REDS are the TEST build's own doing, listed in scripts/community/known-reds.txt with the
# reason for each. A new failure, a crash with no named failure, or a known red that stops failing
# (the list should then shrink) all stop the release. The list may be empty (it is since
# 2026-11-27): then any failure stops it.
#
# THE ALONE RETRY (the rule for unit flakes, WORKFLOW.md "Known unit flake": re-run before treating
# it as red, done the way the e2e runner does it). A test that fails in the suite and is not a known
# red runs once more by itself: passing alone makes it "flaky under load" (printed, not a stop);
# failing again keeps it red. It lives here so CI gets it too: jsonChunkRead's 60 ms slice budget
# broke once in release-gate.sh beside e2e and cargo and passed alone three times in three
# (2026-12-14); 0.1.67's CI run needed a second attempt.
# release-gate.sh runs the suite with --no-retry while e2e and cargo load the machine, then hands
# the failures to --retry-alone once its other lanes are done.
#
# Each failure is printed as the runner reports it ("unit red: <name>"), not only at the end, so a
# long run can be acted on early.
set -uo pipefail

retry=1; mode=suite
for a in "$@"; do
  case "$a" in
    --no-retry) retry=0 ;;
    --retry-alone) mode=alone ;;
    -h|--help) sed -n '2,24p' "$0"; exit 0 ;;
    *) echo "known-reds: unknown argument $a" >&2; exit 2 ;;
  esac
done

repo=$(git rev-parse --show-toplevel)
cd "$repo"
list="scripts/community/known-reds.txt"

# Below normal priority, so the PC stays usable while every core runs tests (Git Bash's nice maps
# niceness 10 to the Windows BelowNormal class, which the test workers inherit).
lower=()
command -v nice >/dev/null 2>&1 && lower=(nice -n 10)

# retry_alone: test names on stdin, one per line. Each runs again by itself, in the files that name
# it. Prints "passed alone: <name>" or "RED alone: <name>"; the names still red go to $still_red.
still_red=""
retry_alone() {
  local name files pattern out
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    mapfile -t files < <(grep -lF -- "$name" tests/*.test.mts 2>/dev/null)
    pattern=$(printf '%s' "$name" | sed 's/[][\\.^$*+?(){}|/]/\\&/g')
    out=""
    [ ${#files[@]} -gt 0 ] && out=$(${lower[@]+"${lower[@]}"} node --import tsx --test --test-name-pattern="^${pattern}\$" "${files[@]}" 2>&1)
    # Passed alone means it RAN and passed: a pattern that matched nothing also exits 0.
    if printf '%s' "$out" | tr -d '\r' | grep -qE '^ℹ pass [1-9]' && printf '%s' "$out" | tr -d '\r' | grep -qE '^ℹ fail 0$'; then
      echo "passed alone: $name"
    else
      echo "RED alone: $name"
      printf '%s\n' "$out" | tail -30 | sed 's/^/    /'
      still_red="${still_red}${name}"$'\n'
    fi
  done
}

if [ "$mode" = alone ]; then
  retry_alone
  [ -z "$still_red" ]; exit $?
fi

out=$(mktemp)
trap 'rm -f "$out"' EXIT

# node:test prints each failure as "✖ <name> (<n>ms)" when it happens, then repeats them all under
# "✖ failing tests:" at the end. The live copy stops at that summary.
${lower[@]+"${lower[@]}"} npm test 2>&1 | tee "$out" | awk '
  { sub(/\r$/, "") }
  /^✖ failing tests:/ { done = 1 }
  !done && /^✖ / { name = $0; sub(/^✖ /, "", name); sub(/ \([0-9.]+ms\)$/, "", name); if (!(name in seen)) { seen[name] = 1; print "unit red: " name; fflush() } }
'
status=${PIPESTATUS[0]}

failing=$(tr -d '\r' <"$out" | grep -E '^✖ ' | grep -v '^✖ failing tests:' | sed -E 's/ \([0-9.]+ms\)$//; s/^✖ //' | sort -u)
known=$(tr -d '\r' <"$list" | grep -vE '^\s*(#|$)' | sort -u || true)

grep -E 'ℹ (tests|pass|fail)' "$out"

if [ $status -ne 0 ] && [ -z "$failing" ]; then
  echo "STOP: the suite failed without naming a failing test; see the output above" >&2
  tail -40 "$out" >&2
  exit 1
fi

new=$(comm -23 <(echo "$failing") <(echo "$known") | grep -v '^$' || true)
fixed=$(comm -13 <(echo "$failing") <(echo "$known") | grep -v '^$' || true)

flaky=""
if [ -n "$new" ] && [ $retry = 1 ]; then
  echo "$(printf '%s\n' "$new" | grep -c .) failing test(s) that are not known reds; each runs again alone"
  retry_alone <<< "$new"
  flaky=$(comm -23 <(echo "$new" | sort -u) <(printf '%s' "$still_red" | sort -u) | grep -v '^$' || true)
  new=$(printf '%s' "$still_red" | grep -v '^$' || true)
fi

if [ -n "$new" ]; then
  echo "STOP: failing tests that are not known reds:" >&2
  echo "$new" | sed 's/^/  /' >&2
  exit 1
fi
if [ -n "$fixed" ]; then
  echo "STOP: known reds that now pass; take them out of $list:" >&2
  echo "$fixed" | sed 's/^/  /' >&2
  exit 1
fi
if [ -n "$flaky" ]; then
  echo "FLAKY UNDER LOAD (failed in the suite, passed alone):"
  echo "$flaky" | sed 's/^/  /'
fi
# `echo ""` is one line to wc, so the names are counted instead: an empty list counts 0.
count=$(printf '%s' "$known" | grep -c . || true)
if [ -n "$flaky" ]; then
  echo "unit suite: green; the failures above passed alone (flaky under load)"
elif [ "$count" -eq 0 ]; then
  echo "unit suite: no failures (no known reds listed)"
else
  echo "unit suite: only the known reds failed ($count)"
fi
