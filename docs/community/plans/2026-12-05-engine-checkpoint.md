# Engine checkpoint: resume the log read instead of reading the whole log at every launch (2026-12-05)

Status 2026-12-15: P0 (inputs audit, the key) and P1 (save and restore, proven) built 2026-12-05 on
branch `engine-checkpoint-1205`; P2 (wired at the landing, restored at the attach, dev verifier)
built 2026-12-15 on branch `engine-checkpoint-p2-1215`, not merged yet. On a copy of the owner's
80 MB log a launch goes live in 1.3 s with nothing new and 2.3 s after a day's 7 MB of play,
against 9.3-9.6 s for a full read ("P2: built", below). P3 and P4 not started. Owner answers and
each phase's results are in their sections below.
Measured on a copy of the owner's live log (deleted after). Rules first: `docs/community/RULES.md`, then `agent/INDEX.md`. Related:
[2026-11-19-reading-log-robustness.md](2026-11-19-reading-log-robustness.md) ("Deferred": the read
checkpoint), [../audits/2026-12-03-efficiency-review.md](../audits/2026-12-03-efficiency-review.md)
(engine: "Full re-fold at every launch"), BRANCH_NOTES "Log archive", `docs/agents-archive.md` "The fold
checkpoint, and why there isn't one".

## The ask

- Proposal (2026-12-05): the engine resumes where it left off instead of reading the whole
  99-480 MB log at every launch.
- Owner, 2026-12-05: "As long as there is no negative wouldn't this require us to keep our own log
  or summary on disk? And what about things that need to do a 1 time te analyze like new features?"
- Background, owner the same day (BRANCH_NOTES "The log: one reader, the engine", branch
  `log-read-once-1205` at the time of writing): "we shouldn't be rereading the entire log if we can
  help it, for anything, ever."

## Today

- Every attach reads the log from byte 0 (`engined/src/ingest.rs` `run`: `TailCore::at(0)`, 1 MiB
  reads), folds every line into every module, then tails from the landing
  (`TailStart::At(landed.checkpoint)`). An attach is: launch, a character switched back to, engine
  respawn, Try again, R4 read recovery.
- The tail already names the coordinate a checkpoint needs: `TailCore::checkpoint_offset`, the end
  of the last complete line folded (`eqlog/src/tail.rs`, "The mark law").
- The engine already saves two of its own states in the app's data folder (`engined/src/state.rs`):
  `resist-ledger.json` and `message-overlay.json`, one bucket per source, temp + fsync + rename, at
  most once a minute, only when the revision moved. Nothing else of the fold is saved.
- The log archive (switch on: a log over 100 MB is archived once the launch read is done, then
  daily) keeps the live log near 100 MB. It bounds the read; it does not make it cheap.

## Measured (2026-12-05, trunk `01d297bf2`, release `parity`)

| What | Value | How |
| --- | --- | --- |
| Log | 99,123,261 bytes, 1,145,930 lines, 1,145,380 events | copy of the live log, renamed `eqlog_Drywrought_oggok.full.txt` for `parity` |
| Full fold | 6.8, 7.1, 10.4, 11.0 s (four runs; the PC was busy with other work) | `parity <copy> --snapshots` (`meta.ms`), `--stages` |
| Where it goes | parse 1.1 s; modules + combat 9.8 s (89%); reading and splitting lines 58 ms | `--stages` |
| Per module | combat 49%, buffs 12%, resist 12%, respawn 5%, the other 27 under 1.5% each | `--stages` attribution pass |
| In the app | live in 8.8-9.5 s on the 96.7 MB log | 12-03 efficiency review |
| A 480 MB log | about 50-60 s at the same rate (the owner's first archived log was 334 MB) | extrapolated; 2 GB took 208-242 s (robustness plan) |
| Fold state in memory | about 170 MB (parity private bytes 123 MB after reading the file and tables, ~295 MB at the end of the fold); engine 169 MB on a tiny log, 354 MB after the 97 MB log | sampled every 250 ms; 12-03 review |
| What the modules publish | 3.71 MB JSON: loot 1.08, messageOverlay 1.00, progression 0.67, killFactionSamples 0.31, kills 0.18, turnins 0.14, every other module under 0.07 | `--snapshots` |
| Combat | fight list 0.66 MB; every fight's full view 33.3 MB (2,723 fights, ~12 KB each); 25 zone stays 0.5 MB | `--snapshots` `scopes` |
| Compression | the whole 38.7 MB snapshot gzips to 4.3 MB (9:1); modules alone 3.7 to 0.41 MB | node zlib, level 6 |
| Already on disk for this log | resist bucket 2.48 MB, overlay bucket 0.53 MB (the files are 19.1 and 4.0 MB with three archive buckets) | userData of the installed build |
| Identity check | sampled (first 64 KB, the 64 KB before B, 16 blocks of 4 KB) 1.6 ms; full SHA-256 of 99 MB 65 ms warm, 0.29 s with `sha256sum` | node crypto |
| Growth | ~6.6 MB a day (99 MB since the 2026-11-20 archive) | file dates and sizes |
| Release churn | of 12 releases (test.53 to 0.1.64, 2026-11-20 to 12-05), 10 changed `fold` or `eqlog` code; all 12 changed embedded wiki data | `git diff --name-only` between tags |
| The 2026-08 TS checkpoint | 6.04 MB on a 128.2 MB log, restore 175 ms; combo 3.1, buffs 1.1, loot 0.8 MB; the combat engine was left out at first | commit `bc2199a02` |
| Fold crate | 164 source files without `*_tests.rs`, 492 structs, 53 enums, 60,442 lines; 151 `Serialize` derives, all output shapes; no module's state serializes | grep |

`parity` folds without the knowledge corpus, so `gaps` publishes 0.3 KB there against ~1.25 MB in
the app.

## A. "keep our own log or summary on disk?"

- Yes: a summary, never a copy of the log. One file per character log in the app's data folder
  (`<userData>/fold-checkpoint/<name>_<server>.json`), beside the two engine files already there.
- What it holds:
  - The whole fold state at byte B: all 31 modules, the combat engine (open fight, every finished
    fight, zone stays), the epoch and offline-gap detectors, the event count. Leaving one out makes
    the restored world wrong (2026-08: the combat engine was left out and the meter came up empty).
  - B: the end of the last complete line folded (the tail's mark).
  - The file's fingerprint: size at write, file id, SHA-256 of the first 64 KB (the archive's
    `HEAD_BYTES` rule), of the 64 KB before B, and of 16 blocks at offsets fixed by B.
  - The key: engine fold stamp, character and server, time zone, and a hash of every app input the
    fold reads (the five `*.define` families, session marks, knowledge answers pushed so far).
  - A SHA-256 over the body, for a torn or damaged file.
- How big: not measurable today, because no module's state can be serialized. Estimate for the
  99 MB log: 25-50 MB as JSON, 3-6 MB compressed.
  - Modules: what they publish (3.7 MB) plus inner state they do not publish (buff instances, combo
    evidence, learned respawns, gaps evidence): ~6-10 MB, in line with the TS checkpoint's 6 MB
    without combat.
  - Resist and overlay buckets: 3 MB, already on disk today in the two engine files.
  - Combat: the per-fight detail behind the Combat tab's old fights, ~20-35 MB (33 MB as served):
    most of the file.
  - It grows with play like engine memory (4.3-5.9 MB per MB of log): a 480 MB log would be about
    120-250 MB as JSON, 15-30 MB compressed (estimate; Q4 and Q5).
  - P1 measures the real number.
- Against the archive segments (`<Logs>/companion-archive`):
  - A segment (5.9-11.1 MB each, plus a 3.9-12.1 MB `.buckets.json`) holds what the modules
    PUBLISHED from an archived log, the fight summaries and the respawn history. It is an end
    result, merged with the live fold by hand-written rules (`shared/logArchive/merge*.ts`) and
    lossy by design (medians do not add: audit 2026-11-29 #11, #12). A fold cannot continue from it.
  - A checkpoint holds the fold's INNER state, so the next line folds exactly as if the log had been
    read whole. Different file, different job; the two never hold the same bytes' counts.
  - Reused from the archive: the log identity (64 KB head SHA-256), the producer stamp with
    "refresh once per version" (`refresh.ts`), the write order, and the per-source buckets of the
    two engine files (`archive:<id>` keys).

## B. "1 time analyze like new features?"

- Each checkpoint carries the engine's fold stamp: one hash, made at build time, over the `fold` and
  `eqlog` sources and the data the engine embeds (the input-hash idea of `scripts/engineStamp.mts`).
  No hand-kept version number to forget.
- A different stamp: the checkpoint is ignored, the log is read whole once, a new checkpoint is
  written. A new feature or a fix always sees the whole log, on the first launch after the update.
- The one-time cost is today's cost, once: ~9 s on the 99 MB log, ~50-60 s on 480 MB.
- In practice that is one full read per update: 10 of the last 12 releases changed fold code, all
  12 changed the embedded wiki data, and `gaps`, `kills` and `consider` read that data while folding
  (`install_knowledge`, read in `on_event`). The saving is on the launches between updates and on
  every re-attach. The owner's dev app rebuilds the engine on merges, so a dev relaunch after an
  engine change is a full read too.
- One module rebuilding alone is possible later (P4), not first:
  - it still reads and parses the whole log (1.2 s of the 9 s), so the best case saves ~7 s, once
    per update;
  - modules feed each other: the detectors' derived events reach every module, combat reads the
    roster, `met` reads `kills`, one buffs core is shared by buffs, buffTimers, buffConflicts and
    messageOverlay. A rebuild unit is a dependency group, not a module;
  - `gaps`, `kills` and `consider` must read wiki data at serve time first, or every wiki delta
    still invalidates them.
- Settings: a change to alerts, buff trust, respawn watches, combo or roster edits since the
  checkpoint means one full read on the next launch (default, Q2), because a full read today folds
  the whole log under the new settings.
- Precedent: the archive already does this for archived logs. `refresh.ts` folds a segment's
  archive again once per app version, so a parser fix reaches archived history.

## C. Negatives and guards

Rule over all of them: any doubt is a full read, which is exactly today's launch. The worst case
costs the 2 ms check on top of today.

| Negative | Guard |
| --- | --- |
| Disk: 25-50 MB per 99 MB log, more for bigger logs (estimate) | one file per character log; swept when its log is gone or unused 30 days; compression if a new crate is taken (Q5); summaries-only old fights would cut most of it (Q4) |
| SSD wear | reading does not wear an SSD, writing does. The checkpoint adds one write per launch, small beside the 19 MB resist ledger the engine rewrites up to once a minute during play |
| File replaced, rotated, archived, put back | file id + first-64 KB hash + size >= B, else full read |
| File cut shorter | size < B: full read |
| File edited in place, same length | the sampled hashes catch an edit in the head, before B or in a sampled block; an edit between samples is missed. A full SHA-256 of [0, B) catches every edit (65 ms warm to ~0.3 s on 99 MB) but reads the whole file once, without parsing (Q1). "Read the whole log again" ignores the checkpoint (Q8) |
| Character switch, two logs | one file per `<name>_<server>`; the stored character and path are checked |
| Crash while writing | temp + fsync + rename (the `state.rs` writer); body SHA-256; a torn file is a full read |
| App or engine killed during play | the next launch resumes from the last good checkpoint and folds the rest |
| Engine update, a fold change | build-time fold stamp: a mismatch is one full read |
| Settings, time zone, knowledge answers changed | in the key: a mismatch is one full read. A setting changed DURING the read: no write that time |
| State aged by the wall clock | P2 writes only at the landing, before the first heartbeat: the fold of [0, B) with no tick, the state a full read reaches. Writes during play (P3) need their own proof |
| Archive during a session (the engine folds on across the cut) | no write from a read whose tail restarted or whose file changed identity |
| Double count from the seeds | the two engine files also hold this log's bucket: the restore takes this log's bucket from the checkpoint and only other sources' from the files. The creator's law; in 2026-08 the overlay counted 22, 44, 88 over three launches when seeded with what it re-derived |
| A field left out of the checkpoint | the differential test in the engine gate; dev builds fold the whole log in the background after each resume and print any difference (2026-08 lesson: a check that never runs never opens the gate) |
| Complexity | serde derives on ~490 structs and 53 enums in 164 fold files (mostly one line each); 4 shared cores (`Rc<RefCell>`/`Rc<Cell>`: buffs core, overlay mining, `met`, gaps con marks (`MarkSlot` since 2026-12-05: con and loot marks, transient, `#[serde(skip)]`)) saved once and re-linked; interned keys in resist; insertion order kept (`JsMap`); knowledge handles re-installed, not saved |
| Ongoing tax on fold changes | a new field must serialize, and the derive makes that a compile error, not a review item; no hand version (build stamp); the differential test runs with `cargo test` |
| Test burden | one differential cargo test (committed fixtures x split points: session edge, zone line, mid-fight, mid-buff, deciles; every module snapshot and every fight deep-equal), a `parity` flag for the owner's log, one refusal test per guard (~10) |
| Privacy | the file holds data derived from the log (names, NPC lines, spell messages), like the ledger beside it; never attached to a bug report |
| A line that panics after B | same as today (it re-reads that line); R4's caps apply |
| Memory | the file's size, for a moment, at restore |

## D. Why the original author removed it, and whether that holds

The TS app restored its world from a checkpoint for two days (JOS-208, 2026-08-10 to 12: ~5,000
lines, 20 units, a schema grammar, a differential matrix, goldens, a census, a fleet shadow
verifier). It worked; the owner of the day removed it (JOS-230, merge `d40c7e58d`;
`docs/agents-archive.md` "The fold checkpoint post-mortem").

| Reason (2026-08) | Now |
| --- | --- |
| It aimed at a disk or antivirus stall that measurement did not find: time to first MB 10-25 ms at p95 over 585 launches. The real cost was fold CPU under the TS slicer's fixed 0.6 duty | No longer applies. The fold moved to the Rust engine at full speed, and what is left is fold CPU: 89% of the 9 s is modules + combat, reading is 58 ms. A checkpoint skips exactly that. The cost grows with the log, and players meet it: 33-36 reads refused "engine is still folding" at each start (12-03 review) |
| It shipped OFF behind "on once the fleet's divergence count holds at zero", and the count of checks was zero on every build | A process fault, avoidable: ship it on with the full read as the fallback, and verify every resume in dev builds, where the owner plays |
| It taxed every fold change: a persistence seam in every module, a schema edit, a semantics bump, goldens, a census row, a differential run | Still true, smaller: Rust derives replace the hand schema, the build stamp replaces the bump; the differential test and the shared cores remain. The fork changes fold code in most releases (10 of 12), so the tax is paid often |

- Also on record, 2026-08-24, the same day: "the winner still folds from byte zero (no caching,
  owner ruling)" (JOS-457), and ruling 18 in `docs/plans/data-server.md` ("Cache transparency"):
  "The parse-once cache is a stated later goal, not a maybe": determinism is cacheability, state is
  addressed by (log identity, byte offset), impure inputs are part of the key, a cache invalidates
  by version, never by patching. The engine was built to allow this plan.
- The 12-03 review skipped it: "No checkpoint, by design: the creator removed it, and the log
  archive is the planned answer."

## Phases

| Phase | What | Size | Saves per launch |
| --- | --- | --- | --- |
| P0 | Inputs audit: every fold-time read that is not the log's bytes (five define families, session marks, sighting confirmations, knowledge answers, the two seeds, embedded data, time zone, `attached_at_ms`, the launch epoch), each put in the key or moved to serve time; the file layout and fingerprint written down | S-M | nothing |
| P1 | Save and restore, proven, not wired: serde on the fold state, `Fold::save`/`restore`, shared cores re-linked; the file (header, JSON body, SHA-256: `serde_json` and `sha2` are already in `Cargo.lock`); the differential test; `parity --resume-at <B>` on the owner's log. Measures the real size and restore time | L (several days) | nothing |
| P2 | Wired at the landing: serialize the state before the first heartbeat (est. 0.1-0.5 s more before live, once per attach), write it off the ingest thread, only when no setting changed during the read; at attach, restore when key and fingerprint match and scan from B. Only with a `stateDir`, so `parity`, the goldens and the archive's second engine stay file-free. stderr and `perf.snapshot` say "resumed at B" or "full read: <reason>". Dev builds verify each resume in the background | M | ~8 s on the 99 MB log: reads a day's play (~7 MB, ~0.7 s) plus the checkpoint (est. restore 0.1-0.5 s) instead of 99 MB; ~50 s on 480 MB. Each re-attach (switch back, Try again, R4, respawn) reads only what came since the last landing |
| P3 | Writes at quit and when idle, from live state: the heartbeat's effects, the archive-in-session refusal, its own differential cases | M | the remaining ~0.7 s; reads ~0 MB of log |
| P4 | Narrower invalidation: wiki data read at serve time, then a stamp per dependency group and a partial rebuild | L-XL | ~7 s once per update, when only some groups changed |

- Suggested: P0, P1, P2. P2 takes the owner's launch from ~9 s to about 1 s and a 480 MB player's
  from ~50 s to a few seconds; the first launch after an update stays a full read.
- Not chosen: keeping the last character's world in engine memory for switch-back (~170 MB per
  big log, helps no launch); checkpointing only combat, buffs and resist (their derived events feed
  the rest, so the cheap modules cannot re-fold alone; the 2026-08 lesson: uniform state, no tiers).

## Owner answers (2026-12-05)

- A1 (build P0-P2): "ok".
- A3 (one full read after every update): "is this engine checkpoint trying to eliminate reading the
  log on launch? if so, then sure 1 full read at launch is fine".
- A4 (full fight detail in the file): "that's fine, as long as it doesn't go into the archives
  unless it must, we should have summarized data for each archived log right?" The checkpoint is
  for the LIVE log only and is deleted when that log is archived; archives keep their own
  summaries as today.
- A5 (format): "i don't want to lose functionality so whatever makes us not lose".
- A6: "start with plain JSON" (a binary format is researched separately).
- A7 (when to write): "end of launch, we can't control when someone quits, and when i want to quit
  i don't want to wait for something to run". The landing write (P2); no write at quit.
- A8: dev builds verify every resume with a background full read: yes, dev only.
- A9: "performance panel; users just want to play EQL and this shouldn't burden them". No message
  to the player; anything shown goes in the performance panel.
- Coordinator defaults for the rest: the fingerprint is size + file id + hashes of the start, of
  the stretch before B and of sampled blocks, never a full-file read at launch; a changed fold
  setting is one full read on the next launch.

## P0: what the fold reads besides the log (audit 2026-12-05)

Every input below was traced from `engined::ingest::run` and `foldsink::FoldSink::new` through
`fold::registered`. A checkpoint is valid only when each one is the same as when it was written,
or is taken from the fold being restored into. Anything else is a full read.

| Input | Where it enters | Treatment |
| --- | --- | --- |
| The engine's code: `fold`, `eqlog`, `knowledge`, the zone rules jiff bundles | everything | KEY: the engine stamp (below) |
| Embedded data the fold reads while folding: `spells.json` + `eqlog/data/spell-overlay.json` + `messageOverlay.baseline.json` (the spell DB: `known_spell`, `spell_classes`, `SpellFacts`, the parser's candidates), `classes.json`, `respawns.json`, `mobs.json`, `bosses.json` (fold), `items.json`, `posky.json`, `quests.json` (knowledge: `known_mob`, `known_merchant`, `gap_index`, `item_names`, `identity_keys`, `imageless_mob`, read by `gaps`, `kills`, `bazaar` during a historical fold) | `include_str!` | KEY: the engine stamp. All 12 releases since test.53 changed this data, so in practice every update is one full read (A3) |
| The character and server, from the log's file name | `ClusterDeps.character`, roster, gaps, turnins, crawlKills, the combat engine's player name, the parser | KEY |
| The log's path (`character.logPath`, held in `character` and `gaps` state) | `ClusterDeps.character` | KEY: the path as attached; a moved install is one full read |
| The time zone, resolved once per attach (`clock::resolve_and_report`: the app's hint, the platform zone, the agreement rule) | every timestamp the parser makes; `launch_ms` (the launch epoch, a fixed local date) | KEY: the resolved zone's name or fixed offset. DST is not a change (the rules are in the stamp) |
| The five define families: `alerts`, `buffTrust`, `respawn`, `combo`, `roster` | held by the world and applied before the first byte; a define mid-read is taken mid-read | KEY: SHA-256 over the five payloads as applied before the first byte (fixed family order, compact JSON). A define during the read: no checkpoint that time. A define after the landing: the checkpoint was written under the old set, so the next launch is one full read (the coordinator's default, exact) |
| `attached_at_ms`, the wall clock at attach (`ClusterDeps.construction_now_ms`: the respawn module's clock before the first tick) | `RespawnModule` | NOT in the key: a construction input. The restored module keeps its own (`construction_now_ms`, `now_ms` are kept, not saved), so a resumed world reads as a full read built at the same instant |
| Knowledge handles and what modules build from them at install (gaps item/mob indexes, notices, quest givers, candidates, effects; bazaar's item index; the event feed's items) | `install_knowledge` | NOT saved: kept from the fold being restored into, which installed the same committed corpora |
| The knowledge overlay (`knowledge.define`, the app's answers to misses) | read only by the live probes (`consider`, `eventFeed`, behind `live`) | Not an input of a landing checkpoint. P3 (writes during play) must key it or leave it out |
| The persisted seeds: `resist-ledger.json` and `message-overlay.json` (other characters' and archives' buckets) | seeded before the first byte | NOT in the key: a fold writes only its own bucket (`bucket_mut(source_key)`, the miner's `current`) and reads the others only when serving (`counts()`, `build()`). P2 restores this log's bucket from the checkpoint and seeds every other bucket from the files as they are now (another character may have played). Needs one seam: restore, then replace the other sources |
| Session marks (`session.mark`) | the combat engine; refused while hydrating; stored nowhere | Not an input: a full read never has one and a landing checkpoint is written before any. P3 must not save a world holding one |
| Confirmed sightings (`respawn.confirmSighting`) | the respawn clock; live only, never replayed | as session marks |
| The heartbeat (`tick(now)`) | buffs, alerts, respawn, resist settle; the combat engine goes live | Not an input: the landing write is before the first tick, the state a full read reaches. P3 must prove its own |
| The `live` flag | every module | false for every line of a read, resumed or full |
| Parser state across lines | none (a stamp memo, a diagnostic counter) | the event seq continues from the checkpoint's event count |
| `self_name` (None), `respawn_prefs` (default, then the define) | `ClusterDeps` | fixed by code: the stamp |
| `stateDir` | whether seeds are read and files written | P2 writes only with one, so `parity`, the goldens and the archive's second engine stay file-free |

The key (all must match): checkpoint body format (`fold::CHECKPOINT_FORMAT`), the engine stamp,
character, server, log path, resolved zone, the defines hash.

- The engine stamp: SHA-256 of the engine's own executable (`std::env::current_exe`), read once per
  process (about 19 MB). It covers every source, every embedded file, the toolchain and the flags,
  needs no `build.rs` and nothing a person updates. Cost: any engine change, even one outside the
  fold, is one full read; a rebuild of the same code may also be one (the linker stamps a time).
  The dev app runs a copy (`engine-run/engined.exe`): the same bytes, the same stamp.

The fingerprint (the file is the same file and has only grown): the file id (volume serial + file
index), size at write and B with size now >= B, SHA-256 of the first 64 KiB, of the 64 KiB before
B, and of 16 blocks of 4 KiB at offsets fixed by B. A same-length edit between samples is missed
(Q1); no full-file read at launch.

The file: `<userData>/fold-checkpoint/<name>_<server>.json`, one per character log. Line 1 a header
(JSON: key, fingerprint, B, the event count, SHA-256 of the body); then the body
(`Fold::save_checkpoint`): one line per part, `<id> <compact JSON>`: `header`
(`{"format":1,"codec":"json"}`), every module in delivery order, then `combat`, then `fold`. The
header is always that first JSON line, so a binary codec (postcard + zstd is the recommendation of
`../audits/2026-12-05-checkpoint-binary-format.md`, pending the owner) can follow it later
without a format break. Written temp + fsync + rename off the ingest thread (the
`state.rs` writer). Deleted when its log is archived, or when its log is gone.

## P1: save and restore, proven (2026-12-05, branch `engine-checkpoint-1205`)

- `EqModule::save_state` / `restore_state` are required trait methods: a module cannot register
  without saying how it is saved. `persist_state!(keep: [...], shared: [...])` writes both for a
  struct that derives `Serialize` + `Deserialize`, so a new field that cannot be saved is a compile
  error. `keep`: construction inputs, knowledge handles, compiled rule sets and the shared cores a
  module does not own, taken from the fold being restored into. `shared`: the cores a module owns
  (`buffs` owns the buffs core and the overlay miner), restored INTO the existing `Rc` so the module
  that shares it (`buffTimers`, `messageOverlay`) still holds the same core. `met`'s slot and the
  con-marks slot are emptied every delivery and are kept, not saved.
- `fold/src/persist.rs` holds what a derive cannot say: `output_only` (a field the published shape
  leaves out but that is fold state: 17 such fields were `#[serde(skip)]`, among them
  `progression.killNameAt`, the crawl's `away_since`, the buff conflict keys, five in the gaps
  quest log, two in the death recaps; a plain skip would have lost them), `&'static str` (interned on read; spelled `persist::Static` so serde does not
  borrow it), maps with tuple or enum keys (`pairs`), `Rc<str>`, compiled `Regex` (its source),
  and the projected spell catalog (`SpellFacts` writes `null`; the restore hands back the restoring
  fold's own). `JsMap` writes its slot layout, holes included, in a checkpoint (the resist row cache
  holds slot numbers) and an object everywhere else. Caches (`stats_at`, `state_at`, `snap`,
  `built`, the gaps suggestions and threads cache, the resist counts and key memos) are skipped and
  rebuilt.
- `serde_json`'s `float_roundtrip` feature (of the crate already in the build): without it a
  fight's 17-digit `dps` read back one ULP off. Cargo unifies features, so every engine crate now
  parses floats exactly.
- `Fold::save_checkpoint` / `restore_checkpoint` (`fold/src/checkpoint.rs`): the body above. A
  missing, extra, repeated or unreadable part, another format or another codec is a refusal.
- `&'static str` (about 60 fields in fold; 27 of them, plus three maps and sets of them, are fold
  state, the rest are published views built at serve time): they stay `&'static str`, holding the
  code's own vocabulary (kinds, roles, sources). Read back, each string is interned once per process (`persist::intern`, a
  leaked copy per DISTINCT string, so bounded by the vocabulary, not by the file). No field type
  changed; a binary codec would read them the same way (the helpers are serde, not JSON).
- The law, `fold/tests/checkpoint_resume.rs`: 13 committed logs (combat, pets, procs, death bounds,
  loadout swaps, groups, the e2e combat/overlay/leveling logs, a crawl, factions, the bind point,
  the epoch wipe), each cut at its deciles and after its first zone line, session start, hit,
  landing, group line and cast (10 to 16 cuts per log). At every cut: the full read against a fold
  restored from the checkpoint and handed the rest, deep-equal on every module snapshot, every
  announce cursor, the combat snapshot and every fight's view, then again after the go-live tick;
  and every restored checkpoint saves again to the same length part by part. All pass. A 14th log,
  `kilva-skin-level.log`, cuts between a ding and a level-formula buff: the buffs core's `level`
  (trunk's `SpellStats.level`, merged 2026-12-05) is saved by the derive, and with it skipped the
  law fails (588,000 vs 780,000 ms, checked by hand).
- That law runs the parity world: no knowledge corpus (so the gaps module checks nothing), no
  define pushed, no bucket seeded. `engined/src/foldsink_checkpoint_tests.rs` is the same law in
  the production world: a `FoldSink` with the corpus, the five define families made from a first
  read (watches, trusted mates, two alerts, a roster edit, a class correction), and both files
  seeded with another character's bucket and a stale one of the log's own. Four committed logs
  chosen for what gaps files from them (a con pair run, a crawl, the faction log, a quest's kill
  credit), cut at the start, the middle and the end; compared on everything served, after the
  go-live tick, and on the whole saved state (canonical: a set's order is its hash's). About 35 s
  in a debug build (a sink with the corpus takes about a second to build). With the gaps rows
  skipped it fails (checked by hand). The reviewer's run of the same law over all 147 committed
  logs (about 13 minutes) passed and stays a dev check.
- The review's fix (`4b586bbac`): a quest step's line count skipped at one or less in the published
  row was skipped in a checkpoint too and read back as 0; the predicate now skips only outside a
  checkpoint. The trap is any `skip_serializing_if` on fold state whose skipped value is not the
  type's default; it must skip only outside a checkpoint (`persist::persisting()`). Audited the
  same day: of the 194 in fold, the custom predicates are `one_or_less` (that fix), `is_zero`
  (skips the default, 0) and `is_one_or_less` (on a type built only when served); the rest are
  `Option::is_none`, empty collections and `Not::not`, which skip the default.
- The law's steps are written once, beside `first_difference` in `fold/src/checkpoint.rs`:
  `feed` (the engine's scan: `TailCore`'s split, seq going on), `everything` (what a reader is
  served, the `factionLog/lines` part included) and `go_live`, used by both tests and by parity.
- `parity <log> --resume-check 10,25,50,75,95,100 [--checkpoint-dir <dir>]`: the same law on a
  real log, with sizes and timings (below).

Measured 2026-12-05 on a copy of the owner's live log (99,138,957 bytes, 1,145,620 events; release
`parity`, BelowNormal, the PC busy; the copy deleted after). Equal at all six cuts, before and
after the go-live tick.

| Cut | Checkpoint (JSON) | of it, combat | Save (to memory) | Restore (from memory) | Rest of the log folded |
| --- | --- | --- | --- | --- | --- |
| 10% | 11.0 MB | 9.1 MB | 52 ms | 103 ms | 10.8 s |
| 25% | 24.7 MB | 21.4 MB | 131 ms | 194 ms | 8.7 s |
| 50% | 36.9 MB | 30.5 MB | 169 ms | 311 ms | 5.3 s |
| 75% | 53.9 MB | 45.5 MB | 293 ms | 527 ms | 3.2 s |
| 95% | 60.3 MB | 50.8 MB | 244 ms | 444 ms | 0.55 s |
| 100% (the landing) | 50.3 MB | 39.5 MB | 227 ms | 368 ms | 0 |

- The whole read in the same run: 13.7 s. The landing checkpoint through the disk: written (temp,
  fsync, rename) in 31 ms, read in 17 ms, restored from the file in 316 ms.
- Beside combat at the landing: resist 4.0 MB, combo 1.7, buffs 1.5, loot 1.1, progression 0.7,
  factionLog 0.5, killFactionSamples 0.3, respawn 0.2, kills 0.2, every other part under 0.2.
- Against the estimate (25-50 MB): at the top. Combat is 79% of it (every fight's full detail,
  A4). It does not grow strictly with the log: 60 MB at 95%, 50 MB at the end (combat's part
  shrank by 11 MB over the last 5%; why is not traced yet).
- What P2 would save on this log: a launch restores in ~0.4 s and folds only what came since the
  last landing, instead of the 9-14 s whole read.

## P2: what the wiring must handle (built 2026-12-15; how, in "P2: built")

From the independent review of P1 (2026-12-05), E1 to E8, with this branch's own items folded in.

- E1 Failed restore: `restore_checkpoint` leaves the earlier modules and the shared cores replaced.
  Build a new `FoldSink`, seeds included, read the whole log; never fold on.
- E2 Check the key (P0), the fingerprint, then the body's SHA-256 (in the file's header) before a
  byte is parsed. Index-carrying state (JsMap slots, world-model handles, `Rows.at`, the faction
  log's name indexes) is not validated, so a body that parses but is wrong can panic later or
  allocate large. Interned strings leak once per distinct string.
- E3 After any panic or R4 recovery in a generation that began from a checkpoint, the next attach
  reads in full and deletes the file, so a bad checkpoint cannot loop.
- E4 The scan's seq starts at the restored `Fold::events()` and the tail at B (`TailStart::At`):
  cursors and combo observations hold seq values.
- E5 Save only at the landing, before the first tick (A7), only with a `stateDir`. The empty
  derived-queue check in `save_checkpoint` is debug-only; in release a save after a tick drops
  queued events silently. Never save after a session mark, a confirmed sighting, or a define
  during the read.
- E6 The resist and buffs parts hold every source's bucket (other characters, archives, the overlay
  baseline): about 19 + 4 MB more in the owner's install than parity measured, and stale by the
  next launch. The writer rewrites the whole store, so a restore that keeps them would write old
  buckets over newer ones on disk. Replace them from the files after the restore (bump the ledger
  generation and the overlay announce), or strip them at save. Branch `engine-state-writes-1205`
  is moving these files to a journal: follow whichever lands.
- E6b (review of `engine-state-writes-1205`, C6) The state files now take a journal: at attach
  `StateDir::seeded` settles the trackers (`state_track.rs`) to what memory holds right after the
  seed, and later records amend positions from there. A restore that replaces the resist or buffs
  state after that must call `seeded` again (or force a whole write of both files), or the next
  record amends rows the disk no longer has. BRANCH_NOTES, "Engine state files: a journal beside
  each". Since branch `state-no-startup-rewrite-1205` the attach keeps the journal (no fold-in) and
  `StateDir::read(own)` keeps the disk's copy of this log's bucket (`OnDisk`) until the first
  write, across a second `seeded`: after a restore, call `seeded` again and the first record still
  diffs the restored bucket against the disk.
- E7 `Fold` is not `Send`: the 230-290 ms serialize runs on the ingest thread; only the file write
  (temp + fsync + rename) moves off it. Memory: one 50-60 MB buffer at save; the file plus the state
  at restore.
- E8 The dev verifier (A8) compares the whole state (both saved, compared canonically), not only
  the snapshots, and runs with knowledge, defines and seeds. A difference goes to stderr and the
  performance panel only (A9).
- The file is deleted when its log is archived (A4) and swept when its log is gone.
- (E9, rebase onto trunk's `EventSink::take_written` and `StateDir::write`: done.)

The reviewer's doubts, to keep in mind (C3 to C7): `Persisting` is a flag, not a counter (a nested
`to_writer` would clear it); a non-finite f64 writes as `null` (no path found to one);
`CharacterModule.pending` `Some(None)` collapses to `None` (unreachable); constant regexes are
restored from their text (harmless while the key carries the engine stamp); the spell catalog is
deep-cloned three times per restore (a cost only).

## P2: built (2026-12-15, branch `engine-checkpoint-p2-1215`)

- Where: `engined/src/checkpoint.rs` (the file: key, print, read, durable write, sweep),
  `engined/src/ingest/resume.rs` (attach and landing), `ingest/landing.rs` (the landing, split out
  of `run` for the factoring ceilings), `ingest/verify.rs` (the dev verifier), `FoldSink::checkpoint`
  / `restore`; in `fold`, `Fold::save_checkpoint_for` and `restore_checkpoint_over_seeds`.
- The file: `<stateDir>/fold-checkpoint/<name>_<server>.json`, line 1 the header (format 1: key,
  the live log's print at B, each prior log's print, the event count, body length and SHA-256),
  then the P1 body. No `stateDir`, no file: `parity`, the goldens and every client that states none
  stay file-free. The archive's second engine has a temp `stateDir` since 2026-12-08, so it writes
  one into that folder (about 0.2 s and the file, removed with the folder).
- The key, as P0 has it, plus the bucket key (`characterKey`) and the prior logs (`priorLogs`) as
  the attach names them. The engine stamp is SHA-256 of `current_exe` (once per process). The
  defines are hashed per family (file format 2; a refusal names the families that moved). The push
  before an attach leaves out data that loads late (`buffTrust`'s spell-table formulas), so two
  launches with nothing changed key alike; it is sent when the fold begins and applied at the
  landing (2026-12-15, after the dev app's consecutive launches keyed differently).
- The print: size >= B, the file's creation time, SHA-256 of the first 64 KiB, the 64 KiB before B
  and 16 blocks of 4 KiB at offsets fixed by B (Q1's default; no file id: Rust's is not stable, and
  the head hash catches a new file that tunnelled the old creation time). A prior log must not have
  grown at all.
- Attach order (E2): a marker another engine process left (`<file>.resuming`, holding its token:
  it died in a resume) deletes the file; then the key; the live log's print; each prior log's print;
  the body's length and digest; only then the restore. Any refusal is a full read; one after the
  restore began builds the sink again (E1) and deletes the file. The event count must come back as
  the header says. The read goes on from B with the seq from the count (E4).
- Other sources (E6): the checkpoint holds only this log's resist and overlay buckets (the others
  are holes in the slot layout); the restore puts the seeded buckets of the day back around it, and
  the overlay's revision and announce cursor are rebased onto today's seeds, so a restore reads as
  a full read even when another character played between the launches
  (`a_restore_takes_every_other_source_from_the_files_as_they_are_now`). The state files' trackers
  are settled again after the restore (E6b, `StateDir::seeded`).
- Landing (A7, E5, E7): after the last progress frame, before the go-live beat, serialized on the
  ingest thread, written off it (temp + fsync + rename, one write at a time; an attach's read waits
  for the write in flight), then a sweep of files whose log is gone or unused 30 days. A define
  pushed during the read is held by the world and applied at the landing, after the checkpoint
  (`Resume::catch_up`): the history is folded under the set held at the attach, whenever a push
  arrives (2026-12-15: the real app pushes `buffTrust` again seconds into every read, when the
  client spell table lands, and the first wiring refused every checkpoint for it;
  `ingest/resume_push_tests.rs` replays those sends). Not written when a confirmed sighting moved a
  clock during the read (a session mark is refused while hydrating), when the path
  no longer names the file read (an archive under the read), when nothing came since the checkpoint
  it resumed from, or, for several logs, when a prior log grew during the read, did not open, or
  holds a line stamped at or after the live log's last (then a full read later would fold new live
  lines before it). No write at quit.
- Failure (E3): a generation that panics or errors deletes its log's checkpoint, after waiting for
  a write in flight, and any write handed over before the failure is dropped before its rename
  (`checkpoint::fail`): the landing's own checkpoint cannot land after the delete. The resume
  marker (this process's token, pid plus start instant, and the generation) stays until the world
  has gone live (the go-live beat and the first served rows, the likeliest panic point for a bad
  restored state), so a process that dies there leaves it and the next attach reads in full. A
  generation a newer attach takes cleanly clears its own marker (review 2026-12-15).
  `ingest/resume_tests.rs` panics a resumed world at go-live: no checkpoint survives, the next
  attach reads whole.
- Several logs: the stitch reports what it read of each prior log; a resumed attach skips the stitch
  and reads the live log from B.
- The performance panel (A9): `perf.snapshot`'s ingest has `resumedAt`, `restoreMs`, `fullRead`
  (why the read was whole), `checkpointMs`, `resumeCheck`; the panel shows "read: resumed at ..." or
  "whole log: <why>", "checkpoint: saved in ...", and the verifier's word. A resumed read leaves the
  fold-rate budget unmeasured. stderr says the same (`checkpoint: resumed at byte ...`, `full read:
  ...`, `written, ... bytes in ... ms`, `not written: ...`).
- Dev verifier (A8, E8): the dev app's spawn sets `EQC_VERIFY_RESUME=1` (`engineHost.ts`, only when
  not packaged). After a resumed landing a second fold on its own thread reads `[0, B)` whole with the
  corpus, the same defines and the seeds read without a write (`StateDir::peek`), and the two whole
  states are compared part by part, canonically. Stitched attaches are not verified.
- Tests: `engined/tests/checkpoint.rs` (real engine processes: a second launch resumes and serves
  every module snapshot and the combat snapshot as a full read does, the verifier says equal; every
  guard a full read with its reason: a setting changed, nothing new (resumed, not written), a damaged
  body, another engine's marker, a cut log, a replaced log; several logs resume, a grown prior log is
  a full read); `engined/src/checkpoint_tests.rs` (names, the print, damage, the marker, the sweep);
  `foldsink_checkpoint_tests.rs` (P1's production law over the engine's own path, plus other sources
  taken from today's files). A deliberate one-off seq broke the wire test at once.

Measured 2026-12-15 on a copy of the owner's live log (80,023,471 bytes; it was archived since the
99 MB of P1) and copies of his state files (21 MB ledger, 4.5 MB overlay), release engines, the game
running; `launch_read_before_and_after_on_a_real_log` (`#[ignore]`d, its header says how), two runs.
Attach to live is the whole launch as the app waits for it (spawn, spell DB, seeds, the read).

| Launch | Attach to live | Of it | Notes |
| --- | --- | --- | --- |
| Full read, 80 MB, no checkpoint | 9.26, 9.58 s | scan 8.10, 8.41 s; checkpoint 0.18, 0.19 s | today's launch plus the save |
| First 72.7 MB, no checkpoint | 8.73, 8.87 s | scan 7.52, 7.69 s; checkpoint 0.18 s | writes the checkpoint |
| Resumed, 7.3 MB since (a day's play) | 2.26, 2.32 s | restore 0.33, 0.36 s; whole read 1.11, 1.17 s; checkpoint 0.15 s | |
| Resumed, nothing since | 1.30, 1.37 s | restore 0.33, 0.34 s; whole read 0.35, 0.36 s | nothing written |

- The file: 49.5 MB (48.4 MB at the 80 MB end), written in 50-59 ms on the writer thread. The
  serialize before live: 0.15-0.19 s, the cost a full read pays now.
- The fixed ~1 s in every row is the engine's start, the spell DB and the 26 MB of seeds.
- Equality: the dev verifier said "equal to a full read" (14.6-15.2 s on its own thread) in both
  runs, and the resumed engine served every module snapshot and the combat snapshot as the full
  read's did.

Not done in P2, and why: the file is not deleted by the archive step itself (the next attach finds
the log is another file, reads in full and overwrites it); a body that parses but holds a wrong
index (E2) is caught by nothing before it is used (a panic deletes the file, E3); a same-length edit
between the samples is missed (Q1).

### Later: postcard + zstd (B1)

- F1 `skip_serializing_if` is the silent one: postcard reads by position, and about 175 attributes
  on state structs still skip in a checkpoint (`Option::is_none` 140, `Vec::is_empty` 22,
  `Not::not` 10, `is_zero`, `JsMap::is_empty`). Each must become checkpoint-aware, as
  `output_only` and `one_or_less` are; a shared `persist::skip_*` helper set would do it.
- F2 `#[serde(flatten)]` in state does not go through postcard: `GapRow.notice`, `FeedEvent.marks`,
  progression `Snap.ledger` and `Snap.crawls`. Each needs a checkpoint-side struct, as `Details`
  has.
- F3 `serde_json::Value` fields need `deserialize_any`, which postcard lacks:
  `CharacterModule.character` and `.pending`, `ConsiderRow.knowledge`. Store them as JSON text.
- F4 Framing and signatures are JSON-shaped: newline-delimited parts (`Parts`, `write_part`),
  `EqModule::save_state` returns `serde_json::Result`, `persist_state!` and
  `CombatEngine::restore_state` call serde_json. A binary codec needs length-prefixed parts; the
  change stays in `persist.rs`, `checkpoint.rs`, `combat/checkpoint.rs` and the trait.
- F5 `Details` writes through `PersistedDetails` and reads through the derived struct: JSON matches
  by name, postcard by field order, so the two field lists must stay in one order (they are).
- F6 No obstacle from: externally tagged enums (none untagged), JsMap's slot sequence, `pairs`,
  `rc_str_keys`, `shared`, `static_str*`, `regex*`, `SpellFacts` as unit, integer-keyed maps.
  postcard carries non-finite floats.
- F7 Before the switch: a postcard round trip of every module over the fixtures, knowledge
  installed. F2 and F3 then fail loudly; F1 shows as garbage.

## Open questions for the owner

- Q1. Fingerprint: sampled hashes (1.6 ms; misses a same-length edit between samples) or a full
  SHA-256 of [0, B) (65 ms to ~0.3 s on 99 MB; reads the whole file once, without parsing)?
  Default: sampled, plus file id and size.
- Q2. A setting changed since the checkpoint (alerts, buff trust, respawn watches, combo or roster
  edits): one full read on the next launch (default, exact), or apply it from the change onward
  (faster; what a change during play does today)?
- Q3. One full read on the first launch after every update (most updates change the fold): agreed?
  Default: yes.
- Q4. Keep every fight's full detail in the checkpoint (old fights open as today after a restart;
  most of the file) or fight summaries only (much smaller; an old fight's breakdown would need a
  full read)? Default: full detail.
- Q5. JSON with the crates already in the build (default), or a new crate for a binary format or
  compression (smaller file, faster restore; a new dependency)? Default: JSON in P1, decide on the
  measured size.
- Q6. Writes at quit and when idle (P3), or the landing write only? Default: landing only.
- Q7. Dev builds verify every resume with a background full fold (~9 s of CPU after launch)?
  Default: on in dev, off in releases.
- Q8. Show it to the player ("Read 6 MB of new log", and a "Read the whole log again" action), or
  only in the performance panel and the engine's own lines? Default: performance panel, plus the
  action in the log-read box.
