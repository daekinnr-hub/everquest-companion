# Requirements: proc counting on the Combat tab (procs list, PPM)

Engine: `engine/crates/fold/src/combat/procdetect.rs` (`add_spell_proc`, `AreaFirings`).

| Date | Asked by | Ask | Status |
| --- | --- | --- | --- |
| 2026-12-07 | Krieg, from player feedback | Start each character's Spell Blade picker at “Choose a spell” and show all spell procs from the selected Fight or Overall view on the first click. Keep saved selections and allow manual spell entry. | Implemented for the next Krieg build. |
| 2026-12-04 | contributor (fork pull request #22, alathon) | An area proc that hits several mobs is one firing for PPM, not one per mob hit (Lightning Strike is the example). Damage totals are unchanged, and two firings close together still count as two. | built 2026-12-04 (`pr-22-review`, not merged, not seen on screen): a catalog area spell (`AE_TARGET_TYPES`, the twin of `shared/aoeSpells.ts`) groups its proc hits into firings; a hit joins the oldest firing opened within the last second that has not hit that target yet, else it opens one, so a repeat target is a new firing and a firing straddling a second boundary counts once. Every line still moves its amount. Limits: same-named mobs overcount; firings on disjoint targets within one second merge. Real-log fixture `tests/fixtures/aoe-proc-lightning.log` (three firings, 8 proc hits, 6 cast hits left out); tests `engine/crates/fold/tests/aoe_proc.rs` |
| 2026-12-16 | Krieg | Verify a saved Spirit Tap can be replaced. | Krieg.4 tests changing the old selection, reloading and clearing it. |
| 2026-12-16 | Krieg | Count each Earthquake proc once even if multiple targets have the same name. | Krieg.5 groups Earthquake hits through the second after the first hit, ending the group on the player's next swing or miss. Each hit still adds damage. Fight, Overall and Spell Blade share the count. Separate activations without an intervening swing in this window can still look identical in the log. |
