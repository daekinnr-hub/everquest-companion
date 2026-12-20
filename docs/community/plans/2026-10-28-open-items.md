# Open items after the 2026-10-27 sweep

State at 2026-10-29: test.38 is published (`community-0.1.0-test.38`); `main_community` matches
`origin`. Fork #4 is closed. The owner's answers of 2026-10-29 are folded in below; each piece of
agreed work has a row in its `requirements/` file.

Status on 2026-11-28 (docs review; the sections below are left as written):

- "Ruled 2026-10-29, work queued": all built. Map pins Slayer labels on hover, the `UNRELEASED`
  gate removed, census tests as floors and properties, the competitor quick wins (death recap,
  swing timer, heading arrow, crawl mode, recover-overlays hotkey, installed fonts, friends
  online), the performance leftovers, the dependency majors (2026-10-29, and again 2026-11-27:
  `audits/2026-11-27-deployment-size.md`). Each row's status is in its `requirements/` file.
- Fork #2 (the log-only rune count) was built, then the issue was closed as can't fix (owner,
  2026-11-22).
- Candidate work now built: Overview widgets Phase 1, and the 4-column grid with widths and drag
  and drop (2026-11-28, `plans/2026-11-27-overview-widgets.md`); the AA planner, as the Alt.
  Advancement tab (2026-11-25, `requirements/alt-advancement.md`); the census-test change.
- Still open from this file: the "Waiting on the owner" questions, the Linux build, the zone and
  loot overlay ("not yet"), publishing to the wiki and sending observations (rule 15 sign-off),
  a phone second screen, character sheet as a PNG (no sign of it in the code), the Overview
  one-line custom overlay and
  Phase 2, the Gaps-tab open points, and the next wiki delta before ~2027-01-16 (the last ran
  2026-11-28).

## Waiting on the owner

- Maps: the travel card (closest port, era, routes) floated over the map's top-left corner since
  2026-10-27. Ruled 2026-11-28: "No it should be a row/panel instead above it, they can collapse".
  Built 2026-11-28 (branch `small-fixes-1128`): a foldable row above the map, its height fixed by
  the fold so the map still does not move when it loads (requirements/map-improvements.md).
- Font reader at 1.5x UI scale: up to ~0.5-1 s slower per paste than OCR alone. Owner unsure;
  default kept (wait for the font read: accuracy over half a second).
- Upgrade maths: whether the regens qualify SV Void. Settled 2026-11-28 by the owner's Talisman of
  Kejaar Kerrath +10 window (its only stats are three regens, and it shows SV. Void 10): they do
  (requirements/gear-tab-improvements.md, the row of that day). Weight at whole tiers was settled
  2026-10-28; no Windstriker needed. Still open, no window yet: whether ONE qualifying stat is
  enough (the slider says two).
- Wiki edits for the owner (found by our checks, not suggested by the app): Enynti
  `| respawn_time = 8:50`, restore Sulgar, Clockwork Merchant `|name`. The app suggests missing
  pages and drops, not wrong values on a page that exists; a "wiki says X, your log says Y"
  respawn suggestion was offered, not asked for.
- Unconfirmed in the app: `heal-*` overlays character-aware; a charm bind still ends at the zone
  line. (Meter overlays read 4/s in a fight since test.37, `requirements/meter-cadence.md`.)

## Ruled 2026-10-29 (owner), work queued

- Map pins overlay: Slayer area labels hover-only (`requirements/map-waypoints.md`).
- Font reader on spell windows: measured 2026-10-29 (17 characters wrong of 2,085 against OCR's 43,
  page fields the same 61 of 61); recommended not wired. Waits on the owner (`requirements/screenshot-to-wiki.md`).
- Tradeskill Ingredient rows' one-time "needs refresh" (`SAVED_ROWS` 3): accepted, nothing to do.
- Spell-name corrections (audit 2026-10-11 §4): re-measured 2026-10-29 on 5.37 M lines; the log never
  prints any of the three names, so no row: Largo's kept as is, Cantata and GelatRoot dropped.
- Cracked Darkwood Shield, and any page the wiki's pack has that our scrape never listed: picked up
  before a release (`requirements/scrape-delta-tool.md`). A delta re-reads only edited pages, so an
  unedited page the baseline missed is never seen. Drake Lava Powder is not one of these: its wiki
  page is free text with no item box, so it has no record to fold until the wiki page is fixed (the
  Gaps tab's "Fix page" opens it).
- Fork #2: a log-only rune count as one more option; the default stays
  (`requirements/sky-rune-count.md`).
- `UNRELEASED` gate removed outright (`requirements/unreleased-gate.md`). Last, after the other
  branches merge: it touches 48 files.
- Census tests: floors or property checks, no exact corpus counts (`requirements/test-hygiene.md`).
- Competitor-scan quick wins (`requirements/competitor-quick-wins.md`).
- Performance leftovers (`requirements/performance-leftovers.md`).
- Every major dependency bump, one branch each (`requirements/deps-refresh.md`).
- Not yet: publishing to the wiki from the app; sending observations to the wiki.
- A delta (with the pack compare) runs before every release (RULES.md rule 10); test.38 had one.

## Candidate work (owner to pick; the ones ruled above are queued)

- **Backlog: the DST fall-back hour can run log time backwards** (owner, 2026-12-06: "backlog, worst case it screws
  stuff up for an hour"). `engine/crates/eqlog/src/timestamp.rs` maps both passes through the repeated 01:00-01:59
  hour to the first instant, so a line from the second pass sorts an hour early (numbers review 2026-12-06, finding
  3). A fix needs a parser that remembers the previous line, which the one-line-at-a-time design (and the Rust and
  app-side parity) does not have. Not seen in the owner's logs.

- **Armor set tracking. Document only, do not build yet** (owner, 2026-11-28: "the game is going to
  allow people to track armor sets for achievements or something (see the announcements for eql) so
  we should build out (not now in documents) a section for set tracking so users can go get set
  items to complete their sets").
  - Data we already have: `src/renderer/src/data/eqlegends/lootSets.json`, 279 wiki sets (274
    complete), taken from the Eye of Zomm pack on 2026-11-28. Each set lists its pieces, every
    piece is in items.json, and 383 mob drop entries name a set (for example "Bronze Weapons")
    rather than a piece.
  - The idea:
    - A Sets section listing each set with the pieces the character has (inventory dump, bank,
      worn) and the ones still missing.
    - For each missing piece, where it drops (mob and zone) and whether it is in era.
    - A "go get" view grouped by zone.
    - Tie-in with the Zone & loot overlay: a set name in a drop list expands into its pieces, and
      pieces you still need are marked.
  - Wait for the game's own set-tracking announcement to see its shape (achievements?) before
    designing the screen.
- **Kill reports to the wiki, as an option the player ticks** (owner, 2026-11-28: "check the api
  docs, if it's a valid thing to send, and he can ingest the data, i say why not send it as an
  option (users can checkmark the data they want to include in their wiki feeds)").
  - Checked against the API docs 2026-11-28 (WIKI.md): `eozobservations` accepts `kind: kill`
    (npc, no item, quantity 1, sourceKind `kill-line`), and the wiki stores them.
  - Nothing public reads kills yet. Today's drop database shows corpse loot only, as a share of
    reported loot.
  - Build:
    - Preferences > Loot to the wiki gets checkboxes for what to send: Loot (on, today's
      behaviour) and Kills (off by default).
    - The engine needs a per-kill row with time, zone and mob; `kills.rs` keeps counts only today.
    - The ID scheme must keep loot IDs unchanged.
    - Same pacing and receipts as loot.
  - Also worth adding at the same time: the `zoneTitle` / `npcTitle` / `itemTitle` fields, before
    more loot is sent. Adding fields later turns a resend into a conflict.
- **Lettered item icon IDs** (found 2026-11-28): Wurm Egg's page uses `|lucy_img_ID = 969a`, and
  the wiki really has a separate `Item_969a.png` (it shows on the page). It is not a typo: the
  wiki added a variant icon. It is the only lettered ID in the cache. Our parser takes only digits,
  so Wurm Egg has no icon. Accept `<digits><letters>` and load `Item_<id>.png` as written.

- 0.1.59 installer cuts (owner, 2026-11-28: "get 0.1.58 out there and we can surprise them with a
  reduction in 0.1.59"). Queued with voice-pack (branch voice-pack, session everquest-companion-c4,
  what is left in agent/VOICE_PACK.md). The owner's voice-pack answers: A no, the VC++ runtime
  keeps coming from Microsoft; B yes, the pack auto-downloads for players who already use natural
  voice (Windows-voice players download nothing). The cuts:
  (1) downscale and re-encode the 32 boss portraits in resources/wiki-images at fetch time (4.9 MB;
  four full-size PNGs are 2.8 MB; Raid Targets shows them small), re-encoding the local files
  rather than re-reading the wiki. Built 2026-11-28 (branch `small-fixes-1128`): JPEG, at most
  480 px wide (twice the widest Raid Targets card), in `fetch-wiki-images.mts` through
  `sources/portraitShrink.ts`; the 32 went from 4,928,833 to 643,309 bytes, and an unlisted
  168,216-byte portrait left on disk since 2026-10-18 was removed. No wiki request
  (`npm run fetch:images -- --offline`);
  (2) electronLanguages: [en-US] (about 7.5 MB of download). Declined by the owner 2026-11-28:
  "i don't want to remove language packs if people were using them";
  (3) compression: maximum (about 9 MB). Declined by the owner 2026-11-28: "Maximum compression
  will slow down extraction".
  The earlier estimate of about 120 MB assumed all three; with (2) and (3) declined it is higher
  (0.1.57: 149.3 MB; sizes per release in audits/2026-11-27-deployment-size.md).
- Overview widgets (owner, 2026-11-27): Phase 1 (show/hide every card, per install, first batch
  buffs, respawns, motes, coin) and the backlog one-line custom overlay. All in
  `plans/2026-11-27-overview-widgets.md`; nothing built yet.

- Count-pinned census tests (owner, 2026-10-28: "having random count tests is a bit dumb it forces us
  to update the test every time because counts change"): replace exact corpus counts with
  property checks or floors so a wiki delta stops turning tests red. Not urgent; a future change.

- From the competitor scan 2026-10-27 (EQBuddy, eqltools, Loadout Legends, SEQO, eql-log-reader,
  eql-tooltip): death recap (easy), friends online from `/who` (easy), item lookup hotkey via the
  existing OCR (moderate), AA planner (data only), phone/tablet second screen (moderate, EQBuddy's
  edge), leaderboards/profiles (needs a backend; skip for now).
- From EQL-EOZ (the wiki owner's own Electron companion, `Maergoth/EQL-EOZ`, v1.0.9 2026-10-27,
  several releases a day), scanned 2026-10-28, owner's answers the same day. Read as data; nothing
  of it is run.
  - Cheap, no network: heading arrow on the 2D map marker (last two logged positions); "crawl
    mode" (dim mobs you killed on the map and loot list until you re-zone); melee swing timer;
    overlay polish (drag a docked overlay to detach, a hotkey to recover overlays, any installed
    font); character sheet as a PNG (copy/save).
  - Zone & loot overlay (raid sources first, row jumps to the mob on /con or kill): owner, "could
    add it, not yet".
  - Upgrade maths checked against the wiki's tier formulas (`Maergoth/EQLWiki`): owner, do it now;
    their maths is not taken as fact, a disagreement is settled by our own data. Done 2026-10-28
    (branch fix-upgrade-math): three rules fixed on game windows (requirements/gear-tab-improvements.md).
    Open: weight at whole tiers (needs a +0 Windstriker or another weight reading) and whether the
    regens qualify Void. Both settled since: weight 2026-10-28, the regens 2026-11-28 (they qualify).
  - Linux build (AppImage/.deb for Wine/Proton players): owner asked if it can be done. Assessed
    2026-10-28: moderate, mostly packaging. The engine builds as-is (one `cfg(unix)` read in
    `eqlog/src/tail.rs`), the engine name is already per-platform (`ENGINE_BIN_NAME`), and the
    Windows-only parts already switch off (presence watcher, GDI font reader, process stats,
    registry lookup). Work: a `linux:` target and `engined` in `electron-builder.yml`; an
    `ubuntu-latest` job in `community-release.yml` and the AppImage plus `test-linux.yml` in
    `publish-release.sh`; log discovery probing Wine/Lutris/Steam prefixes (the folder picker
    already works); overlays forced to X11. Lost on Linux: overlay hiding when the game is not in
    front, the font reader, the Kokoro voice. Nobody here can test it on Linux yet.
  - Not wanted: a live "wiki is missing this" check (we answer from the shipped cache; their pack is
    a cache too, refreshed at most daily, and we compare against it before each release); refreshing
    the data inside the app (we keep wiki traffic down).
  - Needs the owner's sign-off (rule 15): publishing to the wiki from the app instead of Copy, and
    sending kill/loot observations to the wiki's `action=eozobservations`. Both are documented on
    the wiki's API page (WIKI.md has the summary). Our drop data is the wiki's own drop lists plus
    the player's own log; EOZ's observations are a private, attributed store on the wiki's server,
    with no public read and no drop rates yet.
  - Not a gap: our data already has map locations (6,456 mobs), levels (8,049), drops (4,835) and
    zone/leveling recommendations; the pack's equivalents only matter as a cross-check.
  - Ours, not theirs: respawn timers, DPS timeline and proc breakdowns, buff timers, voice/sound
    alerts, Sky tracker, bazaar watchlist, factions, spellbook and loadouts, AA/leveling ledger,
    bosses of the week, exaltation optimizer.
- Performance audit 2026-10-20 leftovers: an engine "met" module (loot/kills re-fetch per kill), one
  engine connection served in order.
- Major dependency bumps (`requirements/deps-refresh.md`), one branch each.
- Next wiki delta before ~2027-01-16 (the wiki keeps ~90 days of changes).
- Gaps tab, after the 2026-11-10/11 night (requirements/gaps-tab.md has the rows): the tabs stay split
  by purpose (the one Mobs list was reverted). Open: a `location` or `items sold` gap for a merchant
  whose page exists is derived by nothing, so such a page shows no row; Drops rows are per item and never
  folded into a mob's page work; the Gray Jr Apprentice Robe near-miss ("Fix wiki title: Gray Sr
  Apprentice Robe") needs the owner's screen; the Oct 6 Warrens kobold loot on the Rathe Mountains kobold
  page came from the archived segment through the history merge (traced 2026-11-28, BRANCH_NOTES.md,
  Gaps; factions, coin and kills crossed the same way and are guarded for zone-titled rows). The owner threw away wiki edits that night because the pages
  the app handed over could not be trusted: every Copy text must stand on its own before it is handed over.
