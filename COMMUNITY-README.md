<p align="center"><img src="build/icon.png" width="112" height="112" alt="The Community Edition's logo: a gold compass rose on a round navy badge"></p>

# EQ Legends Companion: Community Edition

[![Latest release](https://img.shields.io/github/v/release/kaltinril/everquest-companion?label=release&color=d4a017)](https://github.com/kaltinril/everquest-companion/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/kaltinril/everquest-companion/total?color=2ea44f)](https://github.com/kaltinril/everquest-companion/releases)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)
[![License: MIT and FSL-1.1-MIT](https://img.shields.io/badge/license-MIT%20%2B%20FSL--1.1--MIT-lightgrey)](licenses/LICENSING.md)
[![Open issues](https://img.shields.io/github/issues/kaltinril/everquest-companion)](https://github.com/kaltinril/everquest-companion/issues)

<p align="center">
  <a href="https://github.com/kaltinril/everquest-companion/releases/latest"><img alt="Download for Windows" src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20DOWNLOAD%20FOR%20WINDOWS-latest%20release-2ea44f?style=for-the-badge&labelColor=1a7f37"></a>
</p>
<p align="center">On the release page, under <b>Assets</b>, click the file ending in <code>Setup-&lt;version&gt;.exe</code>.<br>
Your browser or Windows warns about it? <a href="docs/INSTALL.md"><b>How to install, step by step</b></a>.</p>

A Windows desktop companion for **EverQuest Legends**. It reads the log file the game already
writes and turns it into live, useful views: a DPS meter, floating overlays, quest, loot and gear
tracking, trade-chat prices, tradeskills, maps and alerts.

**[Download the latest release](https://github.com/kaltinril/everquest-companion/releases/latest)** ·
[What it does](#what-it-does) · [A look around](#a-look-around) ·
[First run](#download-and-first-run) · [Install help](docs/INSTALL.md) ·
[Report a problem](https://github.com/kaltinril/everquest-companion/issues)

![The Combat tab: a Nagafen's Lair fight with the group's damage meter, procs per minute and the combat log](docs/screenshots/combat.png)

**It only reads files the game writes.** Your log, and a few files in your EverQuest folder, such
as the `/outputfile` lists, your UI settings, your macros and the spell data. Nothing is injected
into EverQuest, no memory is read, and nothing is automated or played for you. It changes no game
file unless you ask it to, in one of two ways:

- **Summarize and archive log** (off until you turn it on) moves a full log file into a
  `companion-archive` folder inside the game's Logs folder, so a fresh one starts.
- **Macros:** when you send a macro set to a character, the app writes it into that character's
  game file. It makes a copy of the file first, and refuses while EverQuest is running.

If you turned off logging, the app simply has nothing to show.

This project began as a fork of [**EQ Legends Companion**](https://github.com/jmoyers/everquest-companion)
by **Josh Moyers**. He built the app and its engine, the credit for that is his, and so is the
copyright on the original app (© 2026 Josh Moyers). He is no longer active on it, so this repo
runs the app as its own project, with its own releases, its own issue tracker and its own
direction.

## What it does

Everything is per-character: switch characters and the app re-reads that log.

**What your log says**

- **Overview:** the at-a-glance page the app opens on. **Customize** picks its cards (damage,
  leveling, target, DPS over time, recent drops and kills, buffs running out, respawns here, motes
  and coin), and **Edit layout** lets you drag them into place and set each card from one to four
  columns wide.
- **Combat:** a live DPS meter with per-fight and per-zone numbers, fight history, a drill-down
  into each attack and spell, procs per minute, a timeline of the pull, and a death recap when
  you die. Healing has its own meters.
- **Loot:** a running history of what you looted, and what each item is for: which quests use
  it, what it turns in for, which recipes consume it.
- **Auction House:** what you sold and bought there, with a running total, beside what trade chat
  asks and offers, per item: price by day and by time of day, a predicted price, who is buying or
  selling, and a watchlist that alerts.
- **Wiki Gaps:** the names your log mentions that the wiki data has no record of, with a Copy
  button that drafts the wiki page.
- **Buffs:** remaining time on your buffs and debuffs, learned from the log, and which of your
  spells did not take hold and what blocked them.
- **Leveling:** XP and AA progress per character, with history, and the best spells of each type
  at your level.
- **Skills:** every skill your log has seen go up, at its newest level.
- **Alt. Advancement:** what your AAs give you, what is left to buy and what it costs, for your classes or any combination; your stat cap and reincarnation lines; a warning before the 50-point cap.

**Looking things up**

- **Mobs:** look up a mob and what it drops.
- **Gear** (beta): drop sources, worth scores and the +0 to +10 upgrade slider. Its other tabs:
  **Best in slot** (rank the stats you care about from S to F and it fills every slot with the
  best item, from what you own or from the whole game), **Recommended** (a level route with the
  gear to aim for), **Exaltations** (the socket board optimizer), **Void motes** (where the week's
  three are best spent), **Character** and **Wish list**.
- **Maps:** clickable zone links, mob pins, travel routes, ports, and where to level.
- **Tradeskills:** one card per tradeskill with your level from the log and the next recipe to
  raise it, a workbench with the wiki's recipe book, what foraging has found, and a search over
  every craftable item. It builds on the wiki's recipes and two guides written by players (see
  [Thanks](#thanks)).
- **Raid Targets:** which named and raid mobs you have killed and when.
- **Achievements:** your open achievements, with a Slayer planner that ranks the zones to work in.
- **Unlocks:** the races, classes and deities you have not unlocked yet, and what each still needs.
- **Plane of Sky:** every class's Test quests with "have / need" chips per item, item stats on
  hover, and sorting by closest-to-done.
- **Spells** (beta): a spellbook, the upgrades each spell line has, and loadouts with buff
  stacking.
- **Factions:** your standings, read from the game's `/outputfile faction`.

**Alerts, macros and timers**

- **Alerts:** play a sound, speak a line or show a banner when something happens: a charm break,
  a buff fading, a raid target dying, or any log line you write a rule for.
- **Macros:** your own macro library, kept in sets, beside what each character's game file holds.
  Send a set to a character when you are ready (see above).
- **Timers:** respawn clocks started by your own kills.

**Overlays**

Small always-on-top windows you can leave over the game, turned on from the **Overlay** menu in
the title bar: damage and healing meters (the current fight or the whole zone), buff and debuff
timers, XP per hour, respawn countdowns, your next weapon swing, a mob card when you `/con`, the
Plane of Sky quests you starred, map pins over the game's map, and the top of the Wiki Gaps list.
Lock one and it becomes click-through. The same menu resets every overlay's position.

A **cursor overlay** (in **Preferences**) marks your mouse pointer over the game with a shape,
your own icon or drawing, crosshair lines or a trail. **Hotkeys** (in **Preferences**, off until
you set them) bring every overlay back to the front, or turn the cursor overlay on and off while
you play.

**Your log file**

- **Summarize and archive log** (in **Preferences**, off until you turn it on): once your log
  passes 100 MB the app moves it into a `companion-archive` folder inside the game's Logs folder
  and keeps your history showing, and the game carries on in a fresh, small log file.

## A look around

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/bazaar.png"><img src="docs/screenshots/bazaar.png" alt="The Bazaar tab: Mithril Champion Arrows with the asking price, a predicted price, price by day and by time of day, and who has been buying"></a><br><b>Auction House (before it read your own sales).</b> Trade-chat prices per item, by day and by time of day, a predicted price, and who is buying or selling.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/leveling.png"><img src="docs/screenshots/leveling.png" alt="The Leveling tab: AA points earned, spent and unspent, AA pace, level over time, the best spells at level 50, and the AA abilities held"></a><br><b>Leveling.</b> Level and AA pace, the AA ranks you hold, and your best spells at your level.</td>
  </tr>
  <tr>
    <td colspan="2"><a href="docs/screenshots/best-in-slot.png"><img src="docs/screenshots/best-in-slot.png" alt="The Gear tab's Best in slot board: stats ranked from S to F on the left, and the best item for each of 23 slots on the right, marked worn or owned"></a><br><b>Gear, Best in slot.</b> Rank the stats you care about from S to F; it picks the best item for every slot and marks what you already wear or own.</td>
  </tr>
  <tr>
    <td colspan="2"><a href="docs/screenshots/tradeskills.png"><img src="docs/screenshots/tradeskills.png" alt="The Tradeskills tab: where you left off, a search over every craftable item, and one card per tradeskill with its level and next recipe"></a><br><b>Tradeskills.</b> Pick up where you left off: your level in each tradeskill, the next recipe to raise it, and what foraging has found.</td>
  </tr>
</table>

## Download and first run

**Requires 64-bit Windows 10 or 11.** Windows 8.1 and older cannot run it: the installer checks
and stops with a message.

1. Download the newest `everquest-companion-ce-Setup-<version>.exe` from this repo's
   [**Releases**](https://github.com/kaltinril/everquest-companion/releases/latest) page.
2. Keep it and run it. The app is new and not code-signed yet, so your browser and Windows warn
   about it the first time:
   - **Edge:** in the Downloads panel, click **...** beside the file, then **Keep**, then the arrow
     next to **Delete**, then **Keep anyway**.
   - **"Windows protected your PC":** click **More info**, then **Run anyway**.

   Step by step, with pictures (and Chrome): [**Installing on Windows**](docs/INSTALL.md). It is a
   one-click, per-user install with no admin prompt. It adds a Start-menu and a desktop shortcut
   named **EQ Legends Companion CE**.
3. In EverQuest, type `/log on`.

The app finds your log by itself, usually in
`C:\Users\Public\Daybreak Game Company\Installed Games\EverQuest Legends\Logs\`. If your install
lives somewhere else, set the **EverQuest install folder** in **Preferences**.

Overlays sit on top of the game in **windowed** or **borderless** mode. Exclusive fullscreen
cannot be overlaid by anything, so use borderless if you want them.

## If you have the original app installed

The app installs **beside** the original app, never over it. It has its own name, its own install
folder and its own settings folder (`%AppData%\everquest-companion-test\`), so the two never
overwrite each other and can run at the same time.

On its first launch, if the original app's settings folder is there, the app copies these from it
once: your settings, the learned spell messages, the item cache, the sound-pack list and your
installed sound packs, the learned resists, and the choices you made in each view. It is a copy:
the original app and its folder are never changed.

## Updates

The app updates itself in the background from this repo's Releases page, and from nowhere else.
When a new version has downloaded, a **Restart to update** button appears at the bottom of the left
menu. Click it to update now, or the update installs the next time you quit the app (if the app
closes to the tray, use **Quit** on the tray icon). To stay on the version you have, turn off
**Update automatically** in **Preferences**.

Updates are not code-signed either. They rest on this repo's GitHub account and the HTTPS download,
the same as a download by hand.

## Make it yours

- **Sound and voice packs.** Alert sounds come from packs. One voice pack installs itself on first
  launch, and you can browse and install more from inside the app (**Alerts**, then
  **Sound packs…**). To add your own: drop a folder into
  `%AppData%\everquest-companion-test\soundpacks\<your-pack>\` containing your `.wav`, `.mp3` or
  `.ogg` files and a small `manifest.json` naming them. It then shows up in every sound picker.
- **Share alerts.** An alert, or all of them at once, copies to a short paste-safe string. Whoever
  pastes it back in gets a preview before anything is added. Imports only add: they never
  overwrite your alerts.
- **Share your setup.** Export your settings as one string or a file (**Preferences**, under
  **Profiles**). It carries no file paths, no window positions and no character progress.

## Privacy

The app sends no usage counts and no feedback reports: the code that did is removed from this
project. What it does ask the network for:

- **Updates:** a check against this repo's Releases page, and the installer when there is a newer
  one.
- **The EverQuest Legends wiki:** only when you click **Copy** on a row of the Wiki Gaps tab, to
  read the page that row is about. Everything else the app shows comes from data and pictures
  shipped inside it.
- **Your loot, sent to the wiki's drop database:** only if you turn on **Send my loot to the
  wiki** (**Preferences**, under **Game**; off until you do). It sends the loot your log records,
  so the wiki can work out drop rates, and signs in with a wiki bot password you make for it,
  never your main password. Your character's name is not sent.
- **Sound and voice files:** the first voice pack on first launch; the list of packs, and any
  sound you preview, when you open **Sound packs…**; and any sound pack or spoken-alert voice you
  choose to install. These come from GitHub (and, for the spoken-alert voice, a Microsoft runtime
  download when your PC does not already have it).

[`.github/SECURITY.md`](.github/SECURITY.md) in this repo was written for the original app. It does not describe this build.

## Reporting a problem

Open an issue on [**this repo's Issues page**](https://github.com/kaltinril/everquest-companion/issues).
The **Open GitHub issue** row in the app's menu opens the page for a new one.

## Development

Contributions are welcome as pull requests to this repo. Each one is read in full before it is
taken in. Read these in order:

1. [docs/community/README.md](docs/community/README.md): how the project is run (branches, the
   checks every change must pass).
2. [docs/community/RULES.md](docs/community/RULES.md): the rules that bind every change.
3. [`AGENTS.md`](AGENTS.md): the code manual, written by the original author. Where it and the
   rules disagree, the rules win.

Building from source: install Node 24 and Rust from [rustup.rs](https://rustup.rs), then run
`npm ci` and `npm run deps:electron` ([docs/community/README.md](docs/community/README.md), step 1,
has the details). `npm run dev` and `npm start` first check that the data engine
(`engine/target/release/engined.exe`) was built from the current engine sources, and rebuild it
when it was not.

## License

The fork's own work is MIT: see [`licenses/LICENSE-MIT`](licenses/LICENSE-MIT). The original code by Josh Moyers
stays under his FSL-1.1-MIT (Functional Source License, converting to MIT two years after each
version, about August-September 2028): see [`LICENSE`](LICENSE), Copyright © 2026 Josh Moyers.
[`licenses/LICENSING.md`](licenses/LICENSING.md) explains which code is under which, and how to tell.

## Thanks

EQ Legends Companion was created by **Josh Moyers**. The original app and its code, engine
included, are his work, and he holds the copyright on them (© 2026 Josh Moyers, FSL-1.1-MIT):
[jmoyers/everquest-companion](https://github.com/jmoyers/everquest-companion). That repo is no
longer updated (its last release is v1.16.0). This Community Edition builds on his work and is
maintained by Kaltinril and contributors. It would not exist without him. Thank you, Josh.

The compass logo is the Community Edition's own; it took the place of the original app's "EQC"
tile.

The item icons and raid-boss portraits this app draws come from two volunteer-run EverQuest wikis:
[**wiki.project1999.com**](https://wiki.project1999.com/) (boss portraits) and
[**eqlwiki.com**](https://eqlwiki.com/) (item icons, and the item, spell and quest knowledge behind
them). Those images are **copied into the app at build time** (`resources/wiki-images/`,
regenerated with `npm run fetch:images`), so the running app never asks either site for a picture,
and [`resources/wiki-images/manifest.json`](resources/wiki-images/manifest.json) records the exact
source URL, byte length and SHA-256 of every file it ships. Neither wiki is affiliated with this
app. The same credit is in the app itself, under **Preferences**, then **Thanks**.

The text of the **EverQuest Legends Wiki** (eqlwiki.com) is licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as its
[About page](https://eqlwiki.com/index.php?title=Project:About) states; the item, mob, spell
and quest data this app builds from it is credited to that wiki. A few item fields the scrape lacks
are filled from the wiki's own **Eye of Zomm** data pack
([Maergoth/EQL-EOZ](https://github.com/Maergoth/EQL-EOZ), its `dataset` branch). The Quests tab's
**Wiki guide** shows quest pages' own text under that license, with the page, its revision, its
contributors and the license named on every page shown.

The **Tradeskills** section builds on two guides written by players, copied into the app at
build time and checked again at every release (`scripts/community/guides-pull.mts`):
the [**EQ Legends Tradeskill Guide**](https://docs.google.com/spreadsheets/d/e/2PACX-1vTNj3GiLZ4nXBfLkGEB2iGkJy_WV4Mfkth5nwyg3pSfjJEiEreIsspJhIcSZAIS5hbSDwZbawzk4jEz/pubhtml)
by **Zakarsis Moonstalker** (Neriak), for its leveling routes, and
[**EQL Myztikal's Kerran Kornerstore**](https://drive.google.com/file/d/1VcUmqXTclXafiMxQvCr2G5HvtgRc7ew5/view)
by **Myztikal** (Halas), for its recipes with the merchant and location of each material. The
work of finding those out is theirs. Neither author is affiliated with this app. The same credit
is in the app under **Preferences**, then **Thanks**.

The default **Alan Rickman** voice pack, which the app downloads on first launch, comes from
[utensils/openpeon-alan-rickman-soundpack](https://github.com/utensils/openpeon-alan-rickman-soundpack)
and is licensed CC-BY-4.0. Packs you install from the in-app browser carry their own
licenses and attribution (see each pack's manifest); none of them are part of this
repository. The **natural voice** for spoken alerts is the **Kokoro-82M** model by hexgrad
(Apache-2.0), downloaded when you turn it on from this fork's byte-identical mirror of
[thewh1teagle/kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx)'s `model-files-v1.0` (MIT).

Other guides and tools the app learned from (none of them is affiliated with this app; the same
credits are in the app under **Preferences**, then **Thanks**, and on the screen that uses each):

- [**Almar's Guides**](https://almarsguides.com/) by **Almar**: Best in
  slot's starting stat tiers for your classes are our reading of his classic class guides (they give
  advice in prose, not tiers). On screen: the (i) beside **Start from**.
- [**EQLogParser**](https://github.com/kauffman12/EQLogParser) by **kauffman12**: the damage meter's
  **Fight** DPS mode times a fight as its raid time does, and our log reader was checked against its
  rules (ripostes, pets named after their owner, heals, fizzles). On screen: **Preferences**,
  **Combat**, *How DPS is timed*.
- [**EQL Info**](https://amerzel.github.io/eql-info/) by **Amerzel**: the spell upgrade rates marked
  *Reported* come from its tooltip captures, and its port of the stacking check was read beside ours.
  On screen: a spell's upgrade table.
- [**EQEmu**](https://github.com/EQEmu/Server): the buff stacking check is a port of its stacking rules
  (`CheckStackConflict`), run over your own EverQuest spell file. On screen: the (i) beside the
  stacking line of the suggested buffs.
- [**TrioForge**](https://github.com/dumpstering/trioforge) by **dumpstering**: it pointed us to the
  game's own class tables. Best in slot reads HP and mana a point from your EverQuest's
  `Resources/basedata.txt` (our own reading of the file and your log; nothing of theirs is copied).
  On screen: the menus of the **HP** and **Mana** chips on **Best in slot**.
- The official [**EverQuest Legends patch notes**](https://www.everquestlegends.com/patch-notes) by
  **Daybreak**: rules and changes the app applies where the wiki has not caught up, such as AA
  corrections on the **AAs** tab, the weekly raid lockout reset (Tuesday 8 AM Pacific), the Void
  Fragment of the Beyond's line on **Void motes**, renamed spells and a removed voidling.
- The **Maps** tab draws the map files in your own EverQuest folder (such as Brewall's maps) and shows
  the credit each map file carries; no map is shipped with the app.
