#!/usr/bin/env bash
# Check a published community release as GitHub serves it: the last job of
# .github/workflows/community-release.yml, after "Publish the release". Also runs by hand, to
# re-check a staged release before it is promoted:
#
#   bash scripts/community/verify-release.sh --tag community-<version>
#
# It downloads every asset into a temporary folder and stops, naming the fault, unless:
#   - the release is published (not a draft) and not a prerelease;
#   - the release marked Latest is NOT this one (the workflow publishes it unpromoted; RELEASING.md
#     step 6) and is a community-x.y.z release;
#   - the assets are exactly these five: the installer, its .blockmap, the previous (Latest)
#     release's .blockmap under its -ce- name, SHA256SUMS.txt and test.yml (publish-release.sh);
#   - SHA256SUMS.txt names the installer, and its checksum matches the download;
#   - test.yml names this version and the installer, and both of its sha512 fields and its size
#     match the installer (the updater refuses an installer whose sha512 differs).
# Read-only: it needs a token that can read the repo (GH_TOKEN in CI, the gh login by hand).
set -euo pipefail

repo_slug=kaltinril/everquest-companion
tag=
while [ $# -gt 0 ]; do
  case "$1" in
    --tag) tag=$2; shift ;;
    --repo) repo_slug=$2; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

fail() { echo "STOP: $*" >&2; exit 1; }

[[ "$tag" =~ ^community-[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "--tag must be community-x.y.z, got '$tag'"
version=${tag#community-}
exe="everquest-companion-ce-Setup-$version.exe"

# 1. The release's state, and Latest.
state=$(gh release view "$tag" --repo "$repo_slug" --json isDraft,isPrerelease --jq '"\(.isDraft) \(.isPrerelease)"' | tr -d '\r')
[ "$state" = "false false" ] || fail "$tag is draft/prerelease '$state'; expected a published, non-prerelease release"
latest=$(gh api "repos/$repo_slug/releases/latest" --jq .tag_name | tr -d '\r')
[ "$latest" != "$tag" ] || fail "$tag is already marked Latest; the workflow publishes it unpromoted and only the owner's word promotes it"
[[ "$latest" =~ ^community-[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "the release marked Latest is '$latest', not a community-x.y.z release"
prev_version=${latest#community-}
echo "ok: $tag is published, not a prerelease, not Latest; Latest is still $latest"

# 2. Exactly the five assets.
want=$(printf '%s\n' "$exe" "$exe.blockmap" "everquest-companion-ce-Setup-$prev_version.exe.blockmap" SHA256SUMS.txt test.yml | sort)
have=$(gh release view "$tag" --repo "$repo_slug" --json assets --jq '.assets[].name' | tr -d '\r' | sort)
if [ "$have" != "$want" ]; then
  echo "expected:" >&2; printf '  %s\n' $want >&2
  echo "on the release:" >&2; printf '  %s\n' $have >&2
  fail "$tag does not carry exactly the five assets"
fi
echo "ok: the five assets, the previous blockmap from $latest"

# 3. Download them, as an install or a player would get them.
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
gh release download "$tag" --repo "$repo_slug" --dir "$dir"
cd "$dir"
size=$(wc -c <"$exe" | tr -d ' ')
echo "downloaded: $exe ($size bytes) and the rest"

# 4. SHA256SUMS.txt: one line, for the installer, and it matches.
sums=$(tr -d '\r' <SHA256SUMS.txt)
[ "$(printf '%s\n' "$sums" | grep -c .)" -eq 1 ] || fail "SHA256SUMS.txt should hold one line, holds: $sums"
[[ "$sums" =~ ^[0-9a-f]{64}\ [\ *]"$exe"$ ]] || fail "SHA256SUMS.txt does not name $exe: $sums"
printf '%s\n' "$sums" | sha256sum -c --quiet - || fail "the installer's SHA-256 does not match SHA256SUMS.txt"
echo "ok: SHA256SUMS.txt matches the installer"

# 5. test.yml: the update feed every install reads once this release is Latest.
yml=$(tr -d '\r' <test.yml)
field() { printf '%s\n' "$yml" | sed -n "s/^$1 *//p" | tr -d "'\""; }
[ "$(field 'version:')" = "$version" ] || fail "test.yml version is '$(field 'version:')', expected $version"
[ "$(field 'path:')" = "$exe" ] || fail "test.yml path is '$(field 'path:')', expected $exe"
[ "$(printf '%s\n' "$yml" | grep -c '^  - url:')" -eq 1 ] || fail "test.yml should list one file"
[ "$(field '  - url:')" = "$exe" ] || fail "test.yml files[0].url is '$(field '  - url:')', expected $exe"
sha512=$(openssl dgst -sha512 -binary "$exe" | base64 -w0)
[ "$(field 'sha512:')" = "$sha512" ] || fail "test.yml sha512 does not match the installer (yml $(field 'sha512:'), installer $sha512)"
[ "$(field '    sha512:')" = "$sha512" ] || fail "test.yml files[0].sha512 does not match the installer"
[ "$(field '    size:')" = "$size" ] || fail "test.yml size is '$(field '    size:')', the installer is $size bytes"
echo "ok: test.yml names $version and $exe; its sha512 and size match the installer"

echo
echo "Verified $tag as GitHub serves it: five assets, checksums, update feed; Latest is still $latest."
