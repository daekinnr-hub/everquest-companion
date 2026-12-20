# RELEASING.md history

Dated record moved out of docs/community/RELEASING.md and the community-release skill on
2026-12-15 (owner: history is not for agents to read in normal work). The rules these produced
stay in those files.

Each section names where the text stood; the quoted text is as it was written there.

## Procedure: two gates, test.31 (2026-10-22)

RELEASING.md, Procedure, "Two gates come first" (the skill's section 0 heading still names it):

> test.31 went out without either.

The rule it produced: a release is cut only on the owner's explicit word to release, and only
after a delta scrape has brought the data up to today's wiki (RULES.md rule 10).

## Procedure: the five-hour pack rule, withdrawn (2026-10-23)

RELEASING.md, Procedure, "The GitHub pack compare AND the delta, every release", after "No age of
the pack stands in for the delta":

> (the 2026-10-23 five-hour rule is withdrawn)

## Why the gate starts before the bump: the serial gate (2026-12-14)

RELEASING.md, "Why the gate starts before the bump", on `release-gate.sh` running every lane at
once:

> (25 minutes one after another became the e2e wall, 8 to 10 minutes)

## Code signing: shelved for the cost (2026-10-07)

RELEASING.md, Code signing, after "Wanted since 2026-12-05":

> It was shelved from 2026-10-07 for the cost.

## Not done: auto-update, what it took (test.20)

RELEASING.md, Not done, and why, "Auto-update: on since test.20, without signing" ("the generic
`publish` block above" is the updater feed in "What a community release is"):

> What it took: the generic `publish` block above, `publisherName` dropped from the TEST build
> (with it every unsigned update is rejected), the `TEST_BUILD` early-out in
> `src/main/updater.ts` removed, and the publish script uploading `test.yml` and the installer's
> `.blockmap` with every release, and the test package renamed `everquest-companion-test` so it
> has its own install folder and updater cache (a one-click install is named after the package;
> before test.20 both apps shared one folder).

## Not done: the front page, GitHub README (2026-11-19)

RELEASING.md, Not done, and why, "The front page", after "the default branch since 2026-10-09":

> Until 2026-11-19 it was `.github/README.md`, shown by GitHub in place of the original app's
> README at the root; that copy is removed and the root page is the project's own, so there is
> one front page.

## Skill step 0.2: the first --all-pages run (2026-10-29)

community-release skill, step 0.2, the delta by hand with `--titles-from-compare`:

> the first run after 2026-10-29 adds `--all-pages`;

## Skill step 0.2: fresh at release prep (2026-12-09)

community-release skill, step 0.2, "Fresh at release prep, not "once a day"":

> (owner ruling, 2026-12-09: a release prep that skipped a delta 13 hours old on the Kunark
> launch day, the wiki busy with his own edits; his word: "yes run it again")

## Skill step 1.3: gate timing (2026-12-14)

community-release skill, step 1.3, the gate's wall time:

> 461 s warm on 2026-12-14;

## Skill step 1.5: the first plain version (0.1.55)

community-release skill, step 1.5, the version bump to the next plain `0.1.N`:

> (0.1.55 followed 0.1.0-test.54;

## Skill step 3: the run when the checks ran first (run 49392581885)

community-release skill, step 3, after "publishes nothing unless both succeeded":

> (12 minutes on run 49392581885 when they ran first, in a row)

## Skill step 6: the debug build size (2026-11-27)

community-release skill, step 6, `cargo clean --profile dev` on the debug `cargo test` builds:

> (56 GB on 2026-11-27)
