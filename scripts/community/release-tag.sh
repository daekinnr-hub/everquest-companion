#!/usr/bin/env bash
# release-tag.sh: push, tag and watch a community release in one call (the community-release skill,
# steps 1.7, 2 and 3), once the bump is merged and its gate is green.
#
# Usage (Git Bash, from the MAIN clone on a clean main_community, Node 24 first on PATH in /c/ form):
#   bash scripts/community/release-tag.sh --dry-run    # every check, the commands it would run; no push, no tag
#   bash scripts/community/release-tag.sh              # push main_community, tag, push the tag, watch the run
#   bash scripts/community/release-tag.sh --no-watch   # the same, without waiting for the run
#
# It runs only on the owner's word to release (RULES.md rule 10; the skill, step 0.1: his own
# request to release is that word). It never promotes: the release is published NOT marked Latest,
# and promoting is the skill's step 4.
#
# Checks (stops on any): the main clone, on main_community, no tracked change; a plain x.y.z version
# in package.json; no community-<v> tag here or on origin; a "Community build <v>:" notes commit on
# main_community; tests/communityReleaseNotes.test.mts (What's new names this version); and
# `release-gate.sh --status` green on main_community's tree (a carried stamp counts). Printed, not
# stopped on: unmerged branches that are not retired (skill step 1.2: a finished one goes in first
# or the owner is told why not).
#
# Then: git push origin main_community (never upstream); git tag community-<v> main_community; git
# push origin community-<v> (never a v* tag: on an older commit it starts the creator's build.yml);
# the run started by the tag is found and watched with `gh run watch --exit-status`. Its last job,
# "Verify the published release" (verify-release.sh), is the check on the assets and on Latest
# still being the previous release: exit 0 here means that job passed.
set -uo pipefail

repo_slug=kaltinril/everquest-companion
dry=0; watch=1
for a in "$@"; do
  case "$a" in
    --dry-run) dry=1 ;;
    --no-watch) watch=0 ;;
    -h|--help) sed -n '2,26p' "$0"; exit 0 ;;
    *) echo "release-tag: unknown argument $a" >&2; exit 2 ;;
  esac
done

fail() { echo "release-tag: STOP: $*" >&2; exit 1; }
say() { echo "release-tag: $*"; }
run() { if [ $dry = 1 ]; then echo "  (dry run) $*"; else "$@"; fi; }
here=$(cd "$(dirname "$0")" && pwd)
repo=$(git rev-parse --show-toplevel) || fail "not in a git checkout"
cd "$repo"

# ---- checks -----------------------------------------------------------------------------------------
[ "$(git rev-parse --git-dir)" = "$(git rev-parse --git-common-dir)" ] || fail "run it from the main clone, not a worktree"
[ "$(git symbolic-ref --short -q HEAD)" = main_community ] || fail "the main clone is not on main_community"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "the main clone has uncommitted changes"
node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$node_major" = 24 ] || fail "node $(node -v 2>/dev/null) is first on PATH; put Node 24 first in /c/ form (WORKFLOW.md)"
v=$(node -p "require('./package.json').version")
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "package.json version $v is not a plain x.y.z"
tag="community-$v"
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && fail "tag $tag already exists here (a tag that was never published may be moved: skill section 5)"
remote_tag=$(git ls-remote --tags origin "refs/tags/$tag") || fail "cannot reach origin"
[ -z "$remote_tag" ] || fail "tag $tag already exists on origin"
notes=$(git log main_community -1 -E --format='%h %s' --grep="^(Community|Test) build ${v//./\\.}:")
[ -n "$notes" ] || fail "no 'Community build $v:' notes commit on main_community (release-bump.sh writes it)"
say "notes commit: $notes"
test_out=$(node --import tsx --test tests/communityReleaseNotes.test.mts 2>&1) || { printf '%s\n' "$test_out" | tail -20 >&2; fail "tests/communityReleaseNotes.test.mts is red: regenerate What's new (community-release-notes.mjs)"; }
gate=$(bash "$here/release-gate.sh" --status 2>&1); gate_status=$?
[ $gate_status = 0 ] || { printf '%s\n' "$gate" | sed 's/^/  /' >&2; fail "the gate is not green on main_community's tree; run release-gate.sh (or --rerun after a fix) first"; }
say "gate: green on $(git rev-parse --short "HEAD^{tree}") ($(printf '%s\n' "$gate" | grep -E '^(mode|when|seconds)=' | tr '\n' ' '))"
unmerged=$(for b in $(git branch --no-merged main_community --format='%(refname:short)'); do git cat-file -e "$b:RETIRED.md" 2>/dev/null || echo "  $b"; done)
[ -n "$unmerged" ] && { say "branches not merged into main_community (not retired); check none is finished work for this release:"; echo "$unmerged"; }
latest=$(gh release view --repo "$repo_slug" --json tagName --jq .tagName 2>/dev/null || echo "?")
say "Latest now: $latest; this release: $tag (published NOT marked Latest)"

# ---- push, tag, watch ---------------------------------------------------------------------------------
run git push origin main_community || fail "git push origin main_community failed"
run git tag "$tag" main_community || fail "git tag failed"
run git push origin "$tag" || fail "git push origin $tag failed; the local tag stays (git tag -d $tag to drop it)"
if [ $dry = 1 ]; then
  echo "  (dry run) gh run list --repo $repo_slug --workflow community-release.yml --branch $tag --limit 1"
  echo "  (dry run) gh run watch <id> --repo $repo_slug --exit-status"
  echo "  (dry run) gh release view $tag --repo $repo_slug"
  say "--dry-run: nothing pushed or tagged."
  exit 0
fi
[ $watch = 1 ] || { say "tag pushed; --no-watch: gh run list --repo $repo_slug --workflow community-release.yml --limit 1"; exit 0; }

id=""
for _ in $(seq 1 24); do   # the run appears a few seconds after the tag; up to 2 minutes
  id=$(gh run list --repo "$repo_slug" --workflow community-release.yml --branch "$tag" --limit 1 --json databaseId --jq '.[0].databaseId // empty' 2>/dev/null)
  [ -n "$id" ] && break
  sleep 5
done
[ -n "$id" ] || fail "no community-release.yml run for $tag after 2 minutes; look at https://github.com/$repo_slug/actions"
say "run $id: https://github.com/$repo_slug/actions/runs/$id (about 6 to 8 minutes)"
if gh run watch "$id" --repo "$repo_slug" --exit-status > /dev/null; then
  say "run $id green, the published release verified (its last job)"
  gh release view "$tag" --repo "$repo_slug" --json tagName,isDraft,isPrerelease,assets --jq '"\(.tagName) draft=\(.isDraft) prerelease=\(.isPrerelease) assets=\([.assets[].name] | join(", "))"'
  say "Latest is still $(gh release view --repo "$repo_slug" --json tagName --jq .tagName 2>/dev/null); promote only on the owner's word (skill step 4)"
else
  say "run $id is RED: gh run view $id --repo $repo_slug --log-failed (skill section 5)"
  exit 1
fi
