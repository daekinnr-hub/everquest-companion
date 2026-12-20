# The game client's data files: backups and the patch check

What to do when a game patch changes the client's data files, and where the local backups are.
Opened 2026-12-08 (the Rulers of Kunark patch), from the owner's word: "we should always be getting a
backup of this locally too" and, on the client's message table, "if we can get real data from
eqstr_us.txt why not?".

## The files are never in the repo

`spells_us.txt` and the other client files are Daybreak's and the player's. The app ships no copy
and reads the player's own install (owner, 2026-11-23: "dont shipt spells_us"; requirements
`fix-spells-us-column-shift.md`). The app's parse is cached per install in
`%APPDATA%\everquest-companion-dev\spell-resist-cache.json` (keyed on the file's size and mtime, so
a patched file re-parses by itself). Nothing in this page changes that: the backups are local only.

## Local backups

`node scripts/community/client-files-snapshot.mjs` copies the client data files, gzipped, into
`%LOCALAPPDATA%\everquest-companion-client-files\<newest file's local time YYYY-MM-DD_HHMM>\` with a
`manifest.json` (size, mtime, sha256 per file, the snapshot before it). It takes a snapshot only when
a file's size or mtime differs from the newest snapshot, so it is cheap to run often:
`scripts/start_companion.ps1` runs it (`--quiet`) at every dev launch and never fails the launch on
it. `--list` lists the snapshots. Overrides: `EQ_DIR` (the install), `EQ_CLIENT_SNAPSHOTS` (the
backup root).

The files: `spells_us.txt`, `spells_us_str.txt`, `dbstr_us.txt`, `eqstr_us.txt`, `eqlsstr_us.txt`,
`Resources/Collection*.txt`, `Resources/ZoneNames.txt`, `Resources/requirements.txt` (a numeric requirement table no reader takes; changed 2026-12-08), `Resources/Faction/*.txt`,
`Resources/Achievements/*.txt`, and since 2026-12-15 the class tables `Resources/basedata.txt`,
`Resources/ACMitigation.txt` and `Resources/skillcaps.txt` (below). About 56 MB raw, a few MB gzipped.

The class tables (all three dated 2026-05-11 / 2026-06-19 in the install; columns read from the data and checked in
MEASURED.md "Class pools and AC soft caps"):
- `basedata.txt`, no header: `level ^ class ^ HP ^ mana ^ endurance ^ a ^ b ^ HP per STA ^ mana per point ^
  endurance factor`, 16 classes x levels 1 to 130, the class number in `spells_us.txt`'s class-column order (1 WAR
  ... 16 BER). READ by the app (`shared/classPools.ts`, `main/ipc/classPools.ts`): Best in slot's HP and Mana a
  point. `tests/classPools.test.mts` pins its shape against the install's file (it skips without one).
- `ACMitigation.txt`, header `#CLASS^LVL^AC_CAP^SOFT_CAP_MULTIPLIER^`: the AC soft cap per class and level and the
  rate past it. Backed up, not read (what AC it caps is not known yet).
- `skillcaps.txt`, no header: `class ^ skill ^ level ^ cap ^ 0`, 78 skills. Backed up, not read.

`Resources/ZoneNames.txt` rows are `id^name^a^b`. The last two are NOT level ranges (measured 2026-12-08,
702 rows): `12^60` on 102 zones alike (South Qeynos, Befallen, Veeshan's Peak, every open Kunark zone),
`12^0` on Kedge Keep, the Planes of Fear and Hate and Permafrost, `0^0` on the rest. Zone levels come
from the wiki's mobs (`maps/zoneBands`), never from this file. The game's Zone Guide window
(`uifiles/*/EQUI_ZoneGuideWnd.xml`, Min/Max Level columns) takes its levels from no client file found.

The first snapshot is `2026-12-08_0307` (the Kunark client: spells files of 2026-12-07 17:53,
`eqstr_us.txt` of 2026-12-08 03:07). Nothing earlier was kept: the 2026-12-08 spell diff below ran
against the app's saved parse instead.

## The patch check, in order

Run it when the game patches (the install's `spells_us.txt` / `eqstr_us.txt` get a new mtime), and
before the release after a patch.

1. **Snapshot**: `node scripts/community/client-files-snapshot.mjs` (or launch the dev app).
2. **Diff**: `node --import tsx scripts/community/client-files-diff.mts` (the newest two snapshots;
   or `<old> <new>`). With no earlier snapshot, `--old-cache <spell-resist-cache.json>` diffs the
   spells against the app's saved parse (copy that cache aside BEFORE the app re-parses, or use the
   prod one at `%APPDATA%\everquest-companion-test\`). It prints a summary and writes the full report
   to `<new snapshot>\diff-from-<old>.md`. Run it from the repo root (it imports the app's reader).
3. **Spells layout**: the summary's first line gives fields a row and the shift both readers detect
   (`src/main/resist/spellsUsLayout.ts`, engine `engine/crates/fold/src/spells_us/layout.rs`). A new
   field count or shift means reading the layout section of `plans/2026-12-01-patch-check.md`.
4. **Spells data**: read the changed fields. Removed keys are often the APP's key changing (a new
   rank word in `src/shared/spellKey.ts`), not the game. Fields that drive behaviour: `durationFormula`
   (buff timers, `engine/crates/fold/src/client_duration.rs`; code 50 is permanent), `targetType`
   (group spells 3/40/41 in stacking, lifetap 13), `slots` (stacking), `resistAdj` / `axis`.
   Dot timers: from `engine/`, `EQL_DIR=<game folder> cargo test -p fold --test dot_timers -- --ignored
   --nocapture` runs every player dot of the installed files through the parser and the buff model and
   fails on a dot that newly gets no timer (or one that newly does: take it off `KNOWN_SILENT`).
5. **Message tables** (`eqstr_us.txt`, `eqlsstr_us.txt`): every added or changed id is a candidate
   log line. Grep the engine (`engine/crates/eqlog/src/parse/`) and `src/` for each that the app
   should read. The client's text is the line's text with `%1..%9` filled; the log adds only the
   `[timestamp] ` prefix. Build parsers from it rather than waiting for a logged line (owner,
   2026-12-08), and mark them "built from the client text, unconfirmed by a log line".
6. **Write it down**: the results go in that patch's plan page (`plans/<date>-patch-check.md`), with
   the owner's wiki edits as their own list.

## History

- 2026-12-01: layout 191 fields, shift 18 (`plans/2026-12-01-patch-check.md`).
- 2026-12-08 (Kunark): same layout. Results and changes in `plans/2026-12-08-patch-check.md`,
  section "Client files (2026-12-08)".
- 2026-12-08 08:00: a second client update the same morning, caught by the backups (`2026-12-08_0307` ->
  `2026-12-08_0800`): Word of Redemption's heal 7500 -> 2500, nothing else.
- 2026-12-09 16:40 (snapshot `2026-12-09_1640`): Torment of Argli, the +11 Fragment text, Cabilis faction ranges
  (`plans/2026-12-10-patch-check.md`).
- 2026-12-15 patch: notes read 2026-12-14 evening, client not yet patched (launcher "All files are up to date" at
  18:56, snapshot unchanged). Notes-only work and the rows the client diff must settle:
  `plans/2026-12-15-patch-check.md`. Today's client still prints `You being to feel healed by the snail.`
  (`spells_us_str.txt` 74066), the baseline for the notes' spelling and grammar fixes.
- 2026-12-15 17:49 (launcher; snapshot `2026-12-14_1438`, the files' own build time): layout 192 fields, shift 19
  (one column right before the slots; no reader change), the four Kunark teleports renamed (ids 1736-1739), Sacrifice
  and Source-column strings in `eqstr_us.txt`, `spells_us_str.txt` unchanged (`plans/2026-12-15-patch-check.md`,
  "The patched client"). The snapshot's name comes from the newest file's mtime, which can be a day before the
  launcher ran.
