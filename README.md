# Krieg’s EQ Companion

A Windows companion for EverQuest Legends with live melee accuracy for players and pets. The floating meter also tracks your Spell Blade, Puma and other logged spell and weapon procs per active melee minute.

**[Download the Windows x64 ZIP](https://github.com/daekinnr-hub/everquest-companion/releases/download/v0.1.80-krieg.9/Krieg-EQ-Companion-v0.1.80-krieg.9-win-x64.zip)** · [Release notes](https://github.com/daekinnr-hub/everquest-companion/releases/tag/v0.1.80-krieg.9) · [SHA-256 checksum](https://github.com/daekinnr-hub/everquest-companion/releases/download/v0.1.80-krieg.9/Krieg-EQ-Companion-v0.1.80-krieg.9-win-x64.zip.sha256)

## What changed in Krieg.9

- **See each player's combined DPS.** The Combat dashboard and floating damage meters rank players by their combined damage rate with their pets. Click a total to expand or collapse the individual rows.
- **Identify pets without `/pet who leader`.** Companion uses owner names, pet-specific spells and summon timing. Timing matches show **guessed**. A pet's leader message takes priority. Pets with no clear owner stay separate.
- **Correct a match.** Right-click an inferred or unassigned pet on the dashboard or an unlocked meter. Changes apply to the current zone visit and sync between meters. Choose **Use automatic detection** to undo.
- Fixed a damage shield issue that could count an enemy as a player and hide damage dealt to that enemy.

## Using the meter

Choose **Preferences → Combat → With its owner**. New profiles use this layout automatically. Existing profiles keep their saved choice. For raid totals, choose **Combat → Overall → Outgoing → Everyone** and select **Fight** for a shared clock.

## Community Edition 0.1.80

Thank you to [Jeremy Swartwood (Kaltinril)](https://github.com/kaltinril) for maintaining [EQ Legends Companion Community Edition](https://github.com/kaltinril/everquest-companion/releases/tag/community-0.1.80) and to everyone who contributed to releases 0.1.66 through 0.1.80. [Josh Moyers](https://github.com/jmoyers/everquest-companion) created the original EQ Legends Companion.

- **Combat** now offers Fight, Active and Both. Fight divides damage by the full encounter. Active uses each attacker’s own time attacking. Choose Both to see when downtime explains a gap. Krieg’s proc rates still use active melee minutes.
- **Pet Den** lets you set classes for the session and asks before switching to a newly detected loadout. Krieg retains separate You, Group and Pets proc tables and combines confirmed warder summons in Overall.
- **Dungeon Crawl** shows rare spawns alongside kill progress, fragment rewards and time in the zone. A chest drop can update the finished run.
- **Maps and quests** add known succor points, routes that can use eligible escape spells, alternative quest steps and Trials of Cabilis tracking. After Start over, a quest waits for a new item receipt.
- **Inventory** can associate exports with named loadouts (beta). Auction House compares transactions with chat offers, and the Mote calculator estimates upgrade costs.

## Tracking player and pet procs

Unlock **Overlay → Melee accuracy** and select **Procs**. Choose **Fight** for one encounter or **Overall** for the zone visit.

- **You** shows your character’s procs and Spell Blade estimate.
- **Group** adds separate results for current group members. Each player has their own melee timer.
- **Pets** lists your pets first, then pets belonging to current group members. Each table identifies the pet and owner, shows active melee time, and lists counts and procs per minute (PPM) for each effect.

A pet with 18 Lifedraw triggers in 16 minutes and 22 seconds of melee shows **1.1 PPM**. The damage and heal from one Lifedraw count once. If the pet attacks without a recorded proc, the table says **No procs observed**. A dash means there is no measured melee time.

Companion starts counting when it recognizes the pet’s owner. If a pet is missing, target it and use `/pet who leader`. The meter joins melee attempts up to ten seconds apart. Missing log lines, innate abilities, and buff effects can affect estimates, so a row alone cannot identify which weapon caused a proc.

The panel remembers the selected tab separately from **Swings**. [Read the Krieg.9 release notes](docs/releases/v0.1.80-krieg.9.md).

## First run

1. Close any running copy of Krieg’s Companion. Extract the entire ZIP, open the `Krieg-EQ-Companion` folder and run `EQ Companion - Krieg.exe`. Keep that folder together.
2. In EverQuest Legends, enable logging with `/log on`. Select your character from the dropdown in Companion’s title bar.
3. Go to **Combat → Dashboard → Outgoing → Swings**. **Fight** shows the selected encounter. **Overall** shows the selected zone visit, including misses before the first damage. The **You** scope includes your character and pets the log identifies as yours. Use **Everyone** for other visible attackers.
4. For a floating meter, open **Overlay → Melee accuracy** in the title bar. Drag the unlocked panel onto your preferred display, including a XENEON EDGE. Companion remembers its position. The **Swings** view starts on **Fight · Everyone** and has its own scope controls.
5. Unlock **Melee accuracy** and select **Procs**. Choose **Overall** for the zone visit or **Fight** for a single encounter. On **You** or **Group**, click **Spell Blade spell** to pick an observed spell or **Enter spell name** to type a name and press Enter. Select **Choose a spell** to clear the selection. Each character keeps its own setting.
6. Enable **Motes** in the XP overlay. Each tier shows its total and latest pickup. For example, **8 gained (+4)** includes the last four fragments in the total of eight. Select **Zone + Session** for the current zone’s rewards this session. Open **Dungeon Crawl** to see the reward on completion, or click the crawl count in **Overview** to compare fragment totals and time in the zone across runs.

The Windows build is unsigned. To verify your ZIP, run `Get-FileHash .\Krieg-EQ-Companion-v0.1.80-krieg.9-win-x64.zip -Algorithm SHA256` and compare the result with the release checksum. This edition keeps your Krieg settings and panel positions between manual updates. The first launch after updating may take longer while Companion rebuilds combat history from your log.

## Reading the meter

**Earthquake** counts one proc per volley, including when several enemies have the same name. Every target still contributes its damage. A new swing or miss separates two volleys even within one second. The log lacks cast IDs, so two activations in the same or adjacent seconds with no swing between them can still look like one.

Spell Blade PPM divides your estimated triggers by your active melee minutes with the invocation on. Other proc rows use each player’s or pet’s active melee minutes in the selected fight or zone visit. The panel excludes logged manual casts and counts a lifetap’s damage and healing once. A matching manual cast and proc can share a timestamp, so the estimate may run low.

**Swings = hits + plain misses + defended attempts.** Hit percentage is hits divided by swings. A parry, for example, adds one swing and one defended attempt. The detail beneath the actor shows which defenses occurred. The meter also recognizes dodge, riposte, block, absorption, and invulnerability.

In **Overall → You**, your confirmed Beastlord warders share one row for the zone visit, even after a resummon. **Fight** keeps separate warder lifetimes. An NPC counts as your pet when the log provides ownership evidence, such as its reply to `/pet leader`. Other players’ pets and your other pet types keep their own rows.

Physical combat skills such as bash and kick count. Archery and spell damage are excluded, so a Siphon Life proc adds no extra swing. If the log cannot establish a pet’s owner, the **Everyone** scope can still show that attacker. Hidden combat messages can raise the displayed hit rate. If counts look low, check the game’s **My Misses**, **My Pet Misses**, and **Others’ Misses** filters.

## Source and credits

This release builds on Josh Moyers’ EQ Legends Companion and the Community Edition maintained by Kaltinril and contributors. The upstream guide lists its features and credits the projects and assets it uses. [Original project](https://github.com/jmoyers/everquest-companion) · [Community Edition 0.1.80](https://github.com/kaltinril/everquest-companion/releases/tag/community-0.1.80) · [Upstream guide and credits](COMMUNITY-README.md)

The original code and contributing changes retain their applicable FSL-1.1-MIT and MIT terms. Bundled content carries the notices supplied by its authors. [FSL terms](LICENSE) · [MIT terms](licenses/LICENSE-MIT) · [License guide](licenses/LICENSING.md)

For a Windows source build, install Node.js 24, the Rust toolchain pinned in `engine/rust-toolchain.toml`, and the Windows C++ build tools. Run these commands from the repository root. The unpacked desktop app is written under `../package-krieg9/win-unpacked/`.

```powershell
npm ci
npm run deps:electron
npm run build
npm run build:engine
npx --no-install electron-builder --win --dir --config electron-builder.personal.yml --publish never
```
