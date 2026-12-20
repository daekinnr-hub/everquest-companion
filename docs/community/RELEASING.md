# Releasing a community build

How a build of EQ Legends Companion CE (Community Edition) goes from `main_community` to a download
link anyone can use, on the fork's own Releases page:
<https://github.com/kaltinril/everquest-companion/releases>. The script it describes is
`scripts/community/publish-release.sh`. The build, the version bump, the notes and the release all
come from `main_community`, the trunk (RULES.md, rule 1); changes to this procedure land there
through a work branch like any other.

## What a community release is

The `everquest-companion-ce-Setup-<version>.exe` installer that `main_community` produces, attached
to a GitHub Release on the fork. Versions are plain `0.1.N` since 0.1.55, which continues the old
`0.1.0-test.N` count and sorts above all of it (the core number is higher). Nothing about the build
changes for the release; its identity, which the retired `test-neutering` branch brought in, is
what makes it safe to hand to strangers:

- **It installs beside the original app, not over it.** Its own appId, product name, install
  folder and settings.
- **It updates itself from this fork's Releases page, and only from it** (since test.20).
  `electron-builder.yml` points the app's updater at a generic feed,
  `https://github.com/kaltinril/everquest-companion/releases/latest/download/`, so an install reads
  `test.yml` from the release marked Latest here, downloads the newer installer quietly and applies
  it when the app closes. Nothing points at the original repo, so the original app never replaces
  this one and a release here never reaches an original install. The updates are unsigned, which
  is the same trust a manual download from this page has: the fork's GitHub account and HTTPS.
- **Telemetry and feedback are off.** Both addresses are compiled in empty, so nothing is sent to
  the original author's servers or anywhere else.
- **It is not code-signed yet.** The pipeline signs as soon as the owner adds six secrets
  ("Code signing", below); until then the browser warns that the file "isn't commonly downloaded"
  (Edge: **...**, **Keep**, then **Keep anyway**), and Windows SmartScreen says "Windows protected
  your PC" on first run; the player clicks **More info**, then **Run anyway**. The release body says
  so and links the player guide [docs/INSTALL.md](../INSTALL.md) (written by `publish-release.sh`,
  so every release carries it; the README's install step links it too).

The licences permit this (see [licenses/LICENSING.md](../../licenses/LICENSING.md)): the fork's own work is MIT, and the original code's
FSL-1.1-MIT allows redistribution for any purpose other than a competing commercial product.

## The name changed; the ids did not

Players see **EQ Legends Companion CE**: the title bar, tray, Start menu, Apps list and installer
file. These keep the word "test" for good, because every install in players' hands is matched on
them (the reasons are in `plans/BASICALLY_DONE/2026-11-19-own-project.md`, Part 2):

- `appId` `com.kaltinril.everquest-companion.test`, and no `nsis.guid`
- `executableName` `EQ Legends Companion TEST`, so the exe and uninstaller keep their file names
- the package name `everquest-companion-test`: the install folder and the updater cache
- the settings folder `%APPDATA%\everquest-companion-test` (`PROD_DIR_NAME`)
- `channel: test`, so the update file is `test.yml` on every release

`tests/communityIdentity.test.mts` pins them. `publish-release.sh` runs
`scripts/community/check-release-identity.mts` on the build it is about to publish and stops if
`test.yml`, the exe name or the updater settings inside `win-unpacked` are wrong.

## Why the tag is `community-<version>`

A GitHub Release always creates a tag. Only `community-*` tags start a release on `main_community`.
The original's `.github/workflows/build.yml` ran its `release` job on any `v*` tag; it was removed
from `main_community` on 2026-12-15, but a tag starts the workflows of the commit it points at, so
a `v*` tag on an older commit (or on `main`) would still run it. That job is the original repo's
release path: it expects the original app's file
names (`latest.yml`, `everquest-companion-Setup-<version>.exe`), which this repo's
`electron-builder.yml` never produces, so a `v0.1.N` tag here would publish nothing: the
job fails, at the latest when it looks for those files after the build. `community-0.1.N`
matches only `community-release.yml`, the workflow that builds this project's releases (Procedure,
below).

## Procedure

**The steps are the `community-release` skill's** (`.claude/skills/community-release/SKILL.md`),
and its numbers are the ones to cite: section 0 the gates before anything, 1.1 to 1.7 before the
tag, 2 the tag, 3 watching the run, 4 trying and promoting, 5 failures, 6 after. This file does not
repeat them; it keeps the reasons, what the workflow does, and the numbered outline below, whose
numbers older notes and scripts still cite ("RELEASING.md step 1"). Two scripts do the mechanical
part, each with `--dry-run`: `scripts/community/release-bump.sh` (skill steps 1.4 to 1.6, and
`--draft-notes`) and `scripts/community/release-tag.sh` (skill steps 1.7 to 3).

**Two gates come first** (owner, 2026-10-22: "i never told you to release something, we should
ALWAYS do a delta scrape before a release"): a release is cut only on the owner's explicit word to
release, and only after a delta scrape has brought the data up to today's wiki (why: see
[history](history/RELEASING.md#procedure-two-gates-test31-2026-10-22)). The owner's own request to release IS that word: the chain runs through the tag and
the watched run without a confirming question, and he is never asked "release now?" unprompted; the
agent waits for him to say it (skill step 0.1, with the 2026-10-24 ruling behind it).

**The GitHub pack compare AND the delta, every release** (owner, 2026-10-25: "wiki github pack
from eoz and delta scrape should always run before a release"; "should run when i ask"): the
compare, the delta with `--titles-from-compare`, then the compare once more with `--release`, which
exits 1 while anything is behind (`wiki-delta.sh` does all three; DATA_REFRESH.md). No age of the
pack stands in for the delta. The same pair runs
whenever the owner asks for a delta or a data refresh, with no condition attached. At release prep
a delta that is hours old runs again (owner, 2026-12-09; skill step 0.2): "once a day" never ships
hours-stale wiki data.

**The two tradeskill guides, every release, after the delta** (owner, 2026-11-20: "as part of the
delta refresh we do from the wiki every time we release can we do a fresh pull from the google
sheets"): `npx tsx scripts/community/guides-pull.mts` in a work tree off `main_community`, once the
delta has merged (DATA_REFRESH.md, "The two tradeskill guides"; its three outcomes are in the
`wiki-delta` skill, "After").

**Why the gate starts before the bump** (owner, 2026-12-14: "how come it takes us 2-4 hours to get a
release out"; 2026-12-15: "as long as it doesn't miss something"): `release-gate.sh` runs every lane
at once (the e2e wall, 8 to 10 minutes), on the final trunk
while the notes are written; the bump then changes only the version, the notes and docs, which
`release-carry.mts` proves from the changed lines, so the gate's green result carries to the bumped
tree and only typecheck, lint, the unit suite and the version specs run again (about 2 minutes).
Anything merged after the bump is code the carry cannot vouch for, so the full gate runs again
(0.1.76: 602 s): the bump waits for the final trunk (skill step 1.4). Since 2026-12-15 the delta,
its quest review, the guides and the developer's route can ride one branch gated once on its tip
(`delta-gate.sh --final`): merged `--no-ff` into a trunk that has not moved, the merge has the
tip's tree and the trunk's gate is that green stamp (agent/DATA_REFRESH.md, "One release-prep
branch"; skill step 0.2).

Since 2026-10-08 a release is built and published by GitHub Actions
(`.github/workflows/community-release.yml`) when a `community-<version>` tag is pushed (the
creator's were by `build.yml` on a `v*` tag; removed from the fork 2026-12-15). Nothing is built
on the owner's machine.

**Pushing branches never releases anything** (owner, 2026-10-08: branches go up between
releases without starting a version). Only the `community-*` tag starts `community-release.yml`.
The original's `build.yml` (on a push to `main` and on `v*` tags, neither of which the fork pushes)
was removed on 2026-12-15. Pushing `main_community` starts no workflow at all, so it is
pushed whenever the work is done and tested, and a release is only ever the deliberate tag (step 4
below, skill section 2).

The outline, each step pointing at the skill:

1. **Prepare, gate, bump, carry:** skill steps 1.1 to 1.6 (the previous notes, unmerged work, the
   gate started on the final trunk, the notes, `release-bump.sh`, the carry and `--rerun` after a
   red). The notes commit `Community build 0.1.N: <one line>` is the release body players read, and
   `src/shared/communityReleaseNotes.ts` (What's new) is generated from it.
2. **The owner's word:** skill step 0.1.
3. **Push** `main_community` to `origin`: skill step 1.7 (`release-tag.sh` does it first).
4. **Tag and push the tag:** skill section 2 (`release-tag.sh`).
5. **What the workflow does** (only here): it checks the tag names the `package.json` version; runs
   typecheck, lint and the unit suite (`known-reds.sh`: only the known reds in
   `scripts/community/known-reds.txt` may fail, by name, none are listed since 2026-11-27, and a
   failing test runs again alone once, so a load flake does not stop the release); builds
   the engine and the installer on a clean Windows runner (signed, and every signature checked,
   once the six `AZURE_*` secrets exist; unsigned until then, "Code signing" below); then runs
   `scripts/community/publish-release.sh --publish`, which checks the installer, its `test.yml` and
   `.blockmap`, the identity above, the asar (every runtime dependency `package.json` declares, and
   `node_modules/conf`), that the tagged commit is on `origin/main_community` and contains the
   version's notes commit, and that the tag has no release yet, then creates the release, **not
   marked Latest**, with the installer, `test.yml`, the blockmap, the previous release's blockmap
   (under the `-ce-` name the updater asks for, copied once from the `-test-` one for the first CE
   release) and `SHA256SUMS.txt`. Its last job runs `scripts/community/verify-release.sh --tag
   community-<version>` (also runnable by hand on a staged release): it downloads the release as
   GitHub serves it and stops unless it carries exactly those five assets, `SHA256SUMS.txt` matches
   the installer, `test.yml`'s version, sha512 and size match the installer, and the release marked
   Latest is still the previous one. Watching it: skill section 3.
   The npm and cargo caches it restores are saved on `main_community` by
   `.github/workflows/community-cache-seed.yml` (twice a week and by hand): a tag run cannot read a
   cache another tag saved. Both restore by prefix (`npm-release-<os>-`, `cargo-release-<os>-`), so a
   release bump's lockfile change still finds the newest seeded cache; npm ci and cargo fetch only
   what changed. Run it by hand (`gh workflow run community-cache-seed.yml --repo
   kaltinril/everquest-companion --ref main_community`) only after a big dependency or toolchain change.
6. **Try it before anyone gets it** on a test install, never the owner's own, WHEN the release
   changes the installer or update path (`electron-builder.yml`, `build/installer.nsh` or another
   installer script, the updater code in `src/main`, the `electron` / `electron-builder` /
   `electron-updater` versions): skill section 4 has the check. Otherwise the test install is skipped
   and the release report says so; the CI job "Verify the published release" checks every file the
   updater reads (`test.yml` sha512 and size against the installer, `SHA256SUMS.txt`, the five
   assets). The feed still serves the previous release until step 7.
7. **Promote, on the owner's word:** skill section 4. This is the step that reaches players, within
   hours, and it has no undo: `allowDowngrade` is off, so from here a fault is fixed by the next
   version. The owner is never asked to promote; his own words say when.
8. **Share** <https://github.com/kaltinril/everquest-companion/releases/latest>, which follows the
   release marked Latest: skill section 6.

**Fallback, when Actions is unavailable:** `npm run dist` in this clone (never a junctioned
worktree, RULES.md rule 16), then `scripts/community/publish-release.sh` as a dry run and again
with `--publish`, then steps 6 and 7. Same checks, same assets.

A release with a mistake is corrected by publishing the next 0.1.N, not by replacing an asset
someone may already have downloaded. A staged release nobody was offered can simply be left
unpromoted. Deleting a release is the owner's call.

## Code signing

**Wanted since 2026-12-05** (owner: "i dont' care about putting it on the store, i just want it
signed"), through Azure Artifact Signing, Basic tier, US$9.99 a month, under the owner's legal name
as an individual. The research, prices and what players see are in
[plans/2026-12-05-code-signing.md](plans/2026-12-05-code-signing.md).

**The pipeline is ready and switched by the secrets** (since 2026-12-05). Until the six
secrets below exist, `community-release.yml` builds the same unsigned installer as before. Once they
exist, every release:

- installs Microsoft's `ArtifactSigning` PowerShell module (pinned, its signature checked), and
  `scripts/azure-sign.cjs` signs every file electron-builder hands it: the installer, the
  uninstaller, the app exe, `engined.exe`, `elevate.exe`, Electron's DLLs and koffi's `.node`, each
  once, SHA256, timestamped (`electron-builder.yml` `win`);
- then `scripts/community/verify-signatures.ps1` opens the installer as shipped and stops the
  release, before anything is published, unless every one of those is Valid, timestamped and
  signed by one subject (printed in the log);
- stops at once if only some of the six secrets are set, naming the missing ones.

Phase 1 adds no `publisherName`, so the updater keeps today's check (the sha512 in `test.yml` over
HTTPS): installs from before signing take the signed releases normally, and signing can stop later
without stranding anyone. Phase 2 (the updater also checks the signature) waits for the owner's
word. A local `npm run dist` never signs.

### The owner's checklist (only the owner can do these)

About 1.5 to 2 hours, plus the wait for the identity check. Billing starts at step 3 and a month is
charged in full whatever day it starts.

1. **Azure subscription with an individual billing account.** Sign in to <https://portal.azure.com>
   with your personal Microsoft account and create a **pay-as-you-go** subscription (free, trial
   and sponsored ones are refused). In **Cost Management + Billing**, open the billing account and
   check its **Account type is Individual**, and that its legal name and sold-to address match your
   photo ID exactly: the identity check copies them from there and they cannot be edited in the form.
2. **Register the provider.** **Subscriptions** > your subscription > **Settings** > **Resource
   providers** > `Microsoft.CodeSigning` > **Register**.
3. **Create the Artifact Signing account.** Search **Artifact Signing Accounts** > **Create**: your
   subscription, a new resource group, a globally unique name (3 to 24 letters and digits, starting
   with a letter), a US region (for example **West US 2**), **Pricing: Basic**. Note the region's
   endpoint from the quickstart's table (West US 2 is `https://wus2.codesigning.azure.net`, East
   US `https://eus.codesigning.azure.net`).
4. **Give yourself the Identity Verifier role.** On the account: **Access control (IAM)** > **Add**
   > **Add role assignment** > **Artifact Signing Identity Verifier** > assign to your own user. (The
   **New identity** button stays grey without it.)
5. **The identity check.** On the account: **Identity validations** > change **Organization** to
   **Individual** > **New identity** > **Public** > pick the billing account; check the
   **Certificate subject preview** (your name, city, state, country; email and street are not
   included) > **Create**. When the status turns **Action Required**, click your name, follow
   "Please complete your verification here", sign in with the same email, and go through AU10TIX
   (email PIN, phone number, photo ID and a live selfie on the phone), then add the Verified ID to
   Microsoft Authenticator and **Share** it. The portal shows **Completed** a few minutes after
   "Verification Successful". A proof of address (a utility bill or bank statement from the last 3
   months) may be asked for. If it fails, delete the request and start a new one.
6. **The certificate profile.** On the account: **Certificate profiles** > **Create** > **Public
   Trust**: a name (5 to 100 letters and digits), **Verified CN and O** = your completed
   validation, leave **Include street address** and **Include postal code** unticked > **Create**.
   Copy the **Certificate Subject Preview** text for the helper (it is what the release log will
   print; it is your public name on every file, so it goes nowhere else).
7. **The CI login.** **Microsoft Entra ID** > **App registrations** > **New registration** (any
   name, for example `eqc-release-signing`, single tenant) > **Register**. From its **Overview** copy
   the **Application (client) ID** and the **Directory (tenant) ID**. **Certificates & secrets** >
   **New client secret** (choose the longest expiry offered) > copy the **Value** at once (it is
   shown once) and **put the expiry date in your calendar**, a week early: when it lapses, every
   release fails at signing until a new secret replaces it.
8. **Let that login sign.** On the Artifact Signing account: **Access control (IAM)** > **Add** >
   **Add role assignment** > **Artifact Signing Certificate Profile Signer** > **Members** > **User,
   group, or service principal** > select the app registration by name > **Review + assign**.
9. **The six GitHub secrets.** <https://github.com/kaltinril/everquest-companion/settings/secrets/actions>
   > **New repository secret**, once for each (names exactly as written):

   | Secret | Value |
   |---|---|
   | `AZURE_TENANT_ID` | Directory (tenant) ID (step 7) |
   | `AZURE_CLIENT_ID` | Application (client) ID (step 7) |
   | `AZURE_CLIENT_SECRET` | the client secret's Value (step 7) |
   | `AZURE_SIGNING_ENDPOINT` | the region's endpoint (step 3), for example `https://wus2.codesigning.azure.net` |
   | `AZURE_SIGNING_ACCOUNT` | the Artifact Signing account name (step 3) |
   | `AZURE_SIGNING_PROFILE` | the certificate profile name (step 6) |

10. Tell the helper it is done, and say "release" when you want the first signed one.

### What a helper does next

1. **Before the first signed release**, on a work branch: the sentences that say the installer is
   not code-signed (`publish-release.sh`'s release body, `README.md`'s install step and update note,
   `docs/INSTALL.md`'s "Why the warnings?") become "signed, and Windows may still warn while the
   new signature builds reputation"; this section's "not code-signed yet" goes too.
2. **A test release, not marked Latest**, on the owner's word to release (the Procedure above; the
   workflow never marks a release Latest). In its run log: the build step prints "Code signing: on",
   azure-sign prints one "signed" line per file, and "Check the signatures" prints every file Valid
   with one signer, the owner's subject from step 6.
3. **Checks on it, before promoting:** download the installer from the release page in a browser
   and run `pwsh -NoProfile -File scripts/community/verify-signatures.ps1 -Installer <the download>`
   (OK, the owner's subject); the owner checks Properties > **Digital Signatures** on the download,
   and that SmartScreen's box names him instead of "Unknown publisher"; on a test install of the
   previous release (never the owner's own), point `app-update.yml` at the new release (step 6 of
   the Procedure) and let the updater take it: unsigned to signed must update normally.
4. **Promote** on the owner's word (step 7 of the Procedure). From then on every release signs; the
   SmartScreen box fades as reputation builds over weeks.
5. **If a signed release fails at signing**: "N of 6 secrets" names what to add; an authentication or
   permission error from the signing client is the client secret expired or the Signer role
   missing (steps 7 and 8); a
   ".NET 10 runtime" message means the runner image changed (add `actions/setup-dotnet`, pinned);
   "not validly signed ... UnknownError" from the check means the runner did not trust the chain.

**Turning it off:** delete the six secrets; the next release ships unsigned and installs keep
updating (no `publisherName`). Then delete the Artifact Signing account in Azure (billing stops at
the end of the month in progress). Files already signed stay valid (timestamped).

## Not done, and why

- **The Microsoft Store**, which signs for free, was suggested while signing was shelved; the plan
  is [MS-STORE.md](MS-STORE.md), parked: it signs only the Store's MSIX, never this installer, and the owner
  wants the installer signed (2026-12-05). Free signing services (SignPath Foundation) require an
  OSI licence, which the original code's FSL is not (until it converts in 2028).
- **Auto-update: on since test.20**, without signing. No `publisherName` in the build: with it
  every unsigned update is rejected (how it was switched on:
  [history](history/RELEASING.md#not-done-auto-update-what-it-took-test20)). A release reaches
  installs only once it is marked Latest (step 7), and an install older than test.20 never updates: those players
  download once by hand. Each release also carries the previous release's `.blockmap`, so an
  install one version behind downloads only what changed; one further behind gets the whole
  installer.
- **Moving over from older installs (since test.20)**, all checked on the owner's machine:
  - *An older TEST build* (test.19 and before) lived in `%LOCALAPPDATA%\Programs\everquest-companion`,
    the original app's folder. test.20's installer (`build/installer.nsh`, `eqLeaveSharedFolder`) moves it to
    `everquest-companion-test`; settings are untouched.
  - *Both apps installed*: the original app's files in the shared folder are left alone; only the
    TEST exes are removed. The TEST settings are kept and win, since they already exist. An
    original app that an earlier TEST install had overwritten needs one reinstall from the
    original repo's Releases page.
  - *Only the original app*: on first launch this build copies the original app's settings,
    learned messages, resist history, item cache, installed sound packs, the player's own imported
    sounds (`my-sounds`) and UI choices (`userDataSeed.ts` `SEED_ENTRIES`); the original app is
    never changed. An install seeded by an earlier build gets the imported sounds on its next
    launch, once.
- **The front page** is the root `README.md` on `main_community`, the default branch since
  2026-10-09. It is the one front page: there is no `.github/README.md`
  ([history](history/RELEASING.md#not-done-the-front-page-github-readme-2026-11-19)).
