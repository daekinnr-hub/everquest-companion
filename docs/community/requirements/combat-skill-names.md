# Requirements: the names your swings get on the Combat tab (special-attack lanes)

Engine: `engine/crates/fold/src/combat/others.rs` (`SpecialAttacks`), fed from
`combat/ingest.rs` (`You will now use ...` and the self `/who` row).

| Date | Asked by | Ask | Status |
| --- | --- | --- | --- |
| 2026-12-12 | player, relayed by the owner | "Flying Kick when I'm no longer on a monk": after a loadout swap away from Monk, the Combat tab still names the new loadout's kicks as Flying Kick (or Round Kick). | built 2026-12-13 (branch `special-lanes-1212`, merged 2026-12-13 in b1dcd2d9e, not seen on screen): a lane set by `You will now use X` answers only while the last self `/who` row holds a class classes.json `skills` gives X (Round Kick, Flying Kick, Tiger Claw, Eagle Strike, Dragon Punch and Tail Rake are Monk only; plain Kick is also Warrior, Ranger, Shadow Knight and others). The lane is held back, not forgotten: a later `/who` with the monk back names the kicks again, because the game keeps the choice across a swap. A swap the player never `/who`s is not seen; before any `/who` the old behaviour stands. Owner's log: the Dec 6 Cleric/Ranger/Shadow Knight stretch's 301 kicks (209 hits) now read Kick, its 528 strikes no longer read Tail Rake, and nothing else moves (MEASURED.md, "Specials auto-fire"). Tests: `engine/crates/fold/tests/special_lanes_loadout.rs`, `others.rs` lane tests |
