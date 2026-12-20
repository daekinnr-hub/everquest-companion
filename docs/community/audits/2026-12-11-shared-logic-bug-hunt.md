# Shared-logic bug hunt (2026-12-11)

Owner's ask: "do a bugfix round evaluating the different screens and code that is similar and related,
like spell code on multiple pages, upgrade code for items". Open issues #27 (skill-mod weights) and #17
(DDD Echo) both wait on in-game tests and were left alone.

Method (WORKFLOW.md "Bug hunts that worked"): five read-only hunters by cross-cutting area, two models
(Opus: spells, item upgrades; Sonnet: era filters, held items / character identity, mob-zone-drop data);
one skeptic on the other model per report; one fixer per branch (worktree off `main_community`), a test that
fails before each fix; a reviewer on the other model per branch before the merge.

## Results

| Area | Found | Confirmed and fixed | Refuted / decided | Branch |
| --- | --- | --- | --- | --- |
| Era / class filters | 4 | ER2, ER3, ER1 wording | ER1 (law: unknowns are not passes), ER4 (owner question) | `fix-era-1211` |
| Held items, character identity | 7 | OW1, OW2, OW3, OW4, OW5 | OW6 (decided limit), OW7 | `fix-held-1211`, `fix-alias-keys-1211` |
| Mob / zone / drop data | 6 | MZ1, MZ2, MZ3 | MZ4, MZ5 (decided), MZ6 (owner, in game) | `fix-mobkeys-1211` |
| Item upgrades | 7 | UP1-UP7 | none | `fix-plan-owned-1211`, `fix-zoneloot-mana-1211`, `fix-plan-ratio-deity-1211` |
| Spells | 5 | SP1-SP5 (SP1 by the narrow additive fix) | none | `fix-spell-table-1211`, `fix-spell-ranks-1211`, `fix-spell-lineage-1211`, SP4 in `fix-held-1211` |

Reviews: 1 of 9 branches came back FIX-FIRST (`fix-held-1211`: reuse of `parseItemName` and `foldName`,
a misplaced doc comment, an untested lookup), 1 needed a one-line follow-up (`fix-spell-lineage-1211`: the
Suggest Alerts chip read "recent" for Clarity II). The SP1 skeptic refuted the hunter's own fix (re-keying the
client spell table would have dropped 49 debuffs with no base row) and gave the additive one that shipped.

## Common cause

Most findings were one rule fixed in one place and not carried to its siblings:
- the numeral-owning spell names (`spellUpgrade`, 2026-12-06) vs readers still on `spellCanonKey` /
  `spellLineKey` / `parseSpellRank` (SP1-SP5);
- the alias group's primary (`useAliasAware`, 2026-12-08) vs per-character keys still on the snapshot name
  (OW2, OW3, OW4);
- the shared quote fold (`src/shared/mobKey.ts`) vs local mob keys (MZ2, MZ3);
- the BiS gates (`ratioCounts`, Temporary / Class: NONE, deity) vs the Plan route and advisory (UP2, UP3, UP6).

## Open questions for the owner

1. Raid Targets with Rulers of Kunark unticked in Preferences > Expansions: hide the Kunark panel and its tally, or
   keep every era?
2. Tradeskills "Have": make it exact (`dump.count - dumpDepot[item] + depot.left`) instead of the depot-only count
   when the log line is newer?
3. Chardok and Karnor's Castle trash: raid-zone supply in the gear planner (`RAID_ZONES`), or camps (today)?
4. Lady-Regent Drusella: Karnor's Castle (roster) or Howling Stones (wiki page)? Which zone the log names at her death.
5. The Gear tab's class filter still ignores deity (Plan and BiS check it now): extend it?

Reports and verifications were kept in the session scratchpad; what a later session needs is in BRANCH_NOTES.md,
"Shared-logic bug hunt 2026-12-11: what changed".

## Gate over the merged work

Typecheck (node, web) exit 0; eslint over every src/tests file the round changed exit 0; the 354 test files that
name a changed module, 4198 tests, 0 fail (Node 24.19).
