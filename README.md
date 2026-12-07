# Krieg’s EQ Companion

A Windows companion for EverQuest Legends with live melee accuracy for players and pets. Read the counts in the combat dashboard or keep a small floating meter on a second monitor while you play.

**[Download the Windows x64 ZIP](https://github.com/daekinnr-hub/everquest-companion/releases/download/v0.1.65-krieg.1/Krieg-EQ-Companion-v0.1.65-krieg.1-win-x64.zip)** · [Release notes and SHA-256 checksum](https://github.com/daekinnr-hub/everquest-companion/releases/tag/v0.1.65-krieg.1)

## First run

1. Extract the entire ZIP to a folder you want to keep. Open `EQ Companion - Krieg.exe` inside the extracted folder.
2. In EverQuest Legends, enable logging with `/log on`. Select your character from the dropdown in Companion’s title bar.
3. Go to **Combat → Dashboard → Outgoing → Swings**. **Fight** shows the selected encounter. **Overall** shows the selected zone visit, including misses before the first damage. The **You** scope includes your character and pets the log identifies as yours. Use **Everyone** for other visible attackers.
4. For a floating meter, open **Overlay → Melee accuracy** in the title bar. Drag the unlocked panel onto your preferred display, including a XENEON EDGE. Companion remembers its position. The panel starts on **Fight · Everyone** and has its own scope controls.

The Windows build is unsigned. You can compare `Get-FileHash .\Krieg-EQ-Companion-v0.1.65-krieg.1-win-x64.zip -Algorithm SHA256` with the value in the release’s `SHA256SUMS.txt`. This edition uses a separate settings folder and updates manually. To update, close this edition and extract the next release to a fresh folder.

## Reading the meter

**Swings = hits + plain misses + defended attempts.** Hit percentage is hits divided by swings. A parry, for example, adds one swing and one defended attempt. The detail beneath the actor shows which defenses occurred. The meter also recognizes dodge, riposte, block, absorption, and invulnerability.

Physical combat skills such as bash and kick count. Archery and spell damage are excluded, so a Siphon Life proc adds no extra swing. Each player and pet has a separate row. If the log cannot establish a pet’s owner, the **Everyone** scope can still show that attacker. Hidden combat messages can raise the displayed hit rate. If counts look low, check the game’s **My Misses**, **My Pet Misses**, and **Others’ Misses** filters.

## Source and credits

This release builds on Josh Moyers’ EQ Legends Companion and the Community Edition maintained by Kaltinril and contributors. The upstream guide lists its features and credits the projects and assets it uses. [Original project](https://github.com/jmoyers/everquest-companion) · [Community Edition 0.1.65](https://github.com/kaltinril/everquest-companion/releases/tag/community-0.1.65) · [Upstream guide and credits](COMMUNITY-README.md)

The original code and contributing changes retain their applicable FSL-1.1-MIT and MIT terms. Bundled content carries the notices supplied by its authors. [FSL terms](LICENSE) · [MIT terms](licenses/LICENSE-MIT) · [License guide](licenses/LICENSING.md)

For a Windows source build, install Node.js 24, the Rust toolchain pinned in `engine/rust-toolchain.toml`, and the Windows C++ build tools. Run these commands from the repository root. The unpacked desktop app is written under `../outputs/Krieg-Companion/win-unpacked/`.

```powershell
npm ci
npm run deps:electron
npm run build
npm run build:engine
npx --no-install electron-builder --win --dir --config electron-builder.personal.yml --publish never
```
