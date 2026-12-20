# log-parsing: what was asked for

Every request about how the engine reads a log line (the parser, `engine/crates/eqlog`, and what
the fold does with a line it reads), newest at the bottom. Read it before changing the parser;
nothing listed here is removed or narrowed without the owner's word (RULES.md, rule 19). Pet
ownership asks are in `pet-rules.md`, healing asks in `healing-meter.md`.

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-12-13 | owner | "kick off an agent to review [EQLogParser] … are we doing anything wrong" (an independent log parser for live EverQuest, read as a reference only). Ruling the same day, after the review: "for now how about we document it all and not change anything beyond proven issues already found"; EQLogParser is written for live EverQuest, so only issues proven from the owner's own logs are fixed. | The review and everything not fixed: `plans/2026-12-13-review-queue.md`. Six proven issues fixed on branch `parse-fixes-1213` (merged 2026-12-13 in 25278a816, not seen on screen), each counted on the owner's logs Aug 12 to Dec 13 (MEASURED.md, "EQLogParser review: six parsing fixes"): (1) `(Riposte Strikethrough)` on your hit is a strikethrough of the mob's riposte, no longer your riposte (918 of your hits); (2) a pet named after its owner (`` X`s warder ``) is credited to that owner (`pet-rules.md`); (3) other casters' `X's Y spell is interrupted.` / `fizzles!` are read (48,415 lines) and cancel that caster's waiting pet summon or charm (`pet-rules.md`); (4) `X has been healed over time for N ...` is a heal on X with no healer (23 lines, `healing-meter.md`); (5) Critical Mend is Mend (918 lines, `healing-meter.md`); (6) `Double Bow Shot` is one modifier, not three (108,261 lines). Tests: `eqlog/src/taxonomy.rs` tests, `eqlog/tests/heal_lines.rs`, `eqlog/tests/other_cast_failed.rs`, `fold/tests/riposte_strikethrough.rs`, `fold/tests/other_cast_failed.rs`, `fold/tests/owner_named_pet.rs` |
