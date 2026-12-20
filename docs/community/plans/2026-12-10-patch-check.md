# Patch check, 2026-12-10

Status: checked 2026-12-10. No code change needed; one wording change built (row 3).

Client diff: snapshots `2026-12-08_2109` -> `2026-12-09_1640` (`client-files-diff.mts`), 5 of 21 files changed.
Patch notes: pasted by the owner 2026-12-10 (not kept word for word here).

| # | Game change | What the app does | Action |
| --- | --- | --- | --- |
| 1 | `spells_us.txt`: one spell changed, Torment of Argli (slot 1, effect 9: base 1 -> 0, calc 108 -> 1002). Layout unchanged (191 fields, shift 18), 47798 keys. | The spell readers read the install; the layout line matches both readers. | None. |
| 2 | `eqstr_us.txt` 15534 now ", further upgrades require a Void Fragment of the Beyond." (was "a beyond potential mote"); 15535 removed; id 0 count 7320 -> 7319. | No parser reads 15534/15535; `itemStats.ts` cites them only in a comment. `RAID_ITEM_TIER_TEXT` already names the Fragment for +11. | None. The client now confirms the owner's 12-08 call that the Fragment crosses +11. |
| 3 | Notes: Void Fragment of the Beyond also works like a Void-Touched Potential, and can break the Tier 11 barrier. | The Void motes tab and the currency tooltip speak of Void-Touched Potential only; the ranking counts only those. | Built 2026-12-10: the Void motes hint says a Fragment does the same and also crosses +11 (`VoidMotePanel.tsx` HINT). |
| 4 | Notes: more spellbook slots. | No spellbook size is coded anywhere. | None. |
| 5 | `Resources/Faction/FactionBaseData.txt` id 318 range -2000..2000 -> -2000..-501; `FactionAssociations.txt` 440, 442-445 with 180: -1000 -> -50 (notes: Cabilis factions' reaction to Kerrans). | No reader takes `Resources/Faction/*` (CLIENT_FILES.md). The Factions tab reads standings from the log. | None. |
| 6 | `dbstr_us.txt` +1 id 74154: the Drolvarg disguise description (notes: VP Drolvarg illusion fixes). | Not read. | None. |
| 7 | Notes: Dragon Punch / Tail Rake tooltip by race. | The engine names the special from the log's own "You will now use ..." line (`combat/others.rs`), not the tooltip. | None. |
| 8 | Notes: Fragment of the Void task gating, mouse look, three-digit stats on the item window, client stability, Karnor door, City of Mist keys, epic fixes (Monk, Magician, Paladin, Wizard, Berserker; Magician spellbook-room check). | Nothing in the app depends on these. | None. Wiki edits for the quest pages are the owner's (keys no longer needed in City of Mist, Karnor door unlocked). |

## Quest review skipped for release 0.1.70 (owner, 2026-12-10: "don't run the quest changes ... we don't have time or tokens")

The delta of 2026-12-10 (`e931f8975`) changed these quest pages; the AI quest review did not run on them
before 0.1.70. Run it tonight or tomorrow (`quest-review` skill): it finds them by itself (`pageChanged`,
the page's revision moved since its stored review), so nothing is lost; until then they show their rule-read version.

- page 15188: Master Xydoz (Kunark era)
- page 15202: Rogue Epic
- page 15440: Emperor Ganak (Kunark era)
- page 56658: Shadowknight Epic
- page 7: the quest listing page (index, not a quest)
