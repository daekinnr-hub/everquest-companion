# pet-rules: what was asked for

Every request about whose pet a pet is, newest at the bottom. Read it before changing the pet
code; nothing listed here is removed or narrowed without the owner's word (RULES.md, rule 19).

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-11-19 | owner | Malkil's pet Xabantik was not on the meter, and four pets (Jasekab, Gebarn, Genober, Xekn) were listed as members of his group. "we need a set of rules that are smarter". | Five rules were proposed to him that night (below). |
| 2026-11-20 | owner | On the two open questions (show strangers' pets? may the engine infer an owner from summon timing?): "i'll go by your opinion for now on pets". | The opinion given him: a pet with no known owner gets its own row and is never dropped; an owner is inferred from timing only for a group mate, only when exactly one summoned just before the pet appeared; a leader line always wins. Batch 1 built 2026-11-20 (rules 1 and 2), batch 2 the same evening (rule 3). Rule 4 not reviewed. |

| 2026-11-20 | owner | "i've done pet who leader over and overr and over and it's not showingf malkils pet damge". | Fixed the same night: a leader line moved a pet's earlier damage in every fight and the current stay, never in a CLOSED zone stay, so those kept it as "owner unknown", which Group hides (162k of Zarartik's 204k). Closed stays from the pet's first unowned action now move too. |

| 2026-11-20 | owner | Screenshot: Malkil's pet on no meter at all, "i've done pet who leader over and overr and over". | Fixed the same night: the pet's own Lifebite (`Zarartik hit Zarartik ... by Lifebite`) was read as a second pet of that name, which stops all credit for good, and a repeated leader line kept that mark. A spell landing on its own caster is no longer twin evidence. Reproduced on the real log: 454 dps with the pet missing, the screenshot's numbers. |
| 2026-11-21 | backlog (open-work plan) | Measure how often an inferred pet owner is right. | measured on 3 archives: 91 guesses, 25 right, 0 wrong, 57 with no later leader line, 9 not judged. All 25 are one group mate, so the rule is not shown for other owners or strangers' pets (MEASURED.md) |
| 2026-12-02 | owner (relayed by the owner's coordinator chat) | From Rulers of Kunark (Dec 8) a player can hold several summoned pets in certain loadouts, and the engine kept one per player. Asked whether to wait for a real multi-pet log or build now from the stated rules: "make your best guess. We'll fix it on go-live day." | built as a best guess on branch `pets-several-summoned` (2026-12-02, merged 2026-12-02 in e86caf8a5, not seen on screen), date-switched by each line's own stamp (`fold/src/combat/petcap.rs`): before 2026-12-08 nothing changes (rules 3 and 4 as written); from it a claim no longer retires your earlier summoned pets until you would hold more than 3 (`KUNARK_SUMMONED_PET_CAP`, from the Artes page: Summoner Arte, one pet from each of three pet classes), and then the one seen least lately goes; a pet's death retires that pet only; a zone line keeps them all; a group mate's back-to-back summons each explain one pet and a new guess adds a pet (up to 3) instead of ending the last. What to check on launch day: Kunark readiness plan, item 17 |
| 2026-12-08 | owner (relayed by the owner's coordinator chat) | Build parsers from the game client's own message table instead of waiting for a logged line: "if we can get real data from eqstr_us.txt why not?" Applied to the pet limit lines. | built on branch `eqstr-pet-limit-1208` from the client text (`eqstr_us.txt` 15785, 15786, 15790-15795; the Arte lines 15638, 15642-15646), unconfirmed by a log line yet: your own `You cannot have more pets: you have N, and ... allow(s) M.` makes M your summoned-pet cap (in place of the dated 3) until a stance, invocation or Arte line; a group mate's pets keep the dated cap |
| 2026-12-13 | owner | From the EQLogParser review ("kick off an agent to review [EQLogParser] … are we doing anything wrong"; `log-parsing.md`): a pet the game names after its owner (`` Brindle`s warder ``) was on no meter when the owner was a stranger, and yours waited for its first claim; a group mate's interrupted pet summon kept waiting 10 minutes for a pet. | built on branch `parse-fixes-1213` (merged 2026-12-13 in 25278a816, not seen on screen): `` <Owner>`s warder|pet|ward|familiar `` binds to that owner on the pet's first damage or miss line (yours through the claim door, anybody else's as an ally pet row under them, Everyone scope, and Group scope when the owner is on the roster); a leader line or an existing bind is never overruled, and a buff burst no longer lists such a pet as a group member. Every fight in the owner's logs: others' owner-named pets 0 to 1,013,665 damage under their owners (547,874 of it a group mate's warder that had been listed as a group member); Dec 12: one stranger's warder, 815 lines, 11,812 damage over the zone stays, now under its owner. `X's <summon> spell is interrupted.` or `fizzles!` takes back that caster's newest waiting summon, and an interrupted charm arms no charm window. Tests: `fold/tests/owner_named_pet.rs`, `fold/tests/other_cast_failed.rs` |
| 2026-12-07 | Krieg | Combine the logged character’s warder lifetimes in Overall swings and require ownership evidence before listing NPCs as their pets. | Overall groups confirmed warder swings. A warder’s possessive name identifies its owner. For NPCs, explicit command replies, named leaders and first-person pet-only heals confirm ownership. When a matching own charm wears off, eligible swings during that candidate’s lifetime can also be credited. |

## The five rules proposed on 2026-11-19

1. Recognise pet names. A name from the game's summoned-pet table is a summoned pet: never guessed
   to be a player or a group member. BUILT 2026-11-20 for the group list (the buff-burst rung).
2. Never drop pet damage. A pet with no known owner gets its own row; when the owner is learned,
   that damage moves to the owner's pet row, including what came before. BUILT 2026-11-20: the row
   reads `Pet (Xabantik) - owner unknown`.
3. Learn the owner without `/pet leader`. When exactly one group member cast a pet summon and a new
   pet-named attacker then joins the group's fights, credit it to that member and mark it as
   inferred. Two members summoning at once stays unknown until a leader line. BUILT 2026-11-20
   (`fold/tests/pet_summon_owner.rs`). As built:
   - Waited on: a `begins casting <a pet summon>` line by someone on the group roster at that
     moment, for 10 minutes.
   - The guess is made when a table name with no owner swings (hit or miss) at something the group
     is fighting, the name first acted at least 2 s after that cast, and exactly one summon is
     waiting. Your own unanswered summon counts as a second one: the new pet may be yours.
   - The row reads `Pet (Jeber) - Malkil (guessed)` and what the pet did before moves into it.
   - A leader line or a claim replaces the guess and takes the row with it, whoever it names.
   - One summon explains one pet. A second summon by the same group mate ends their earlier guess.
     From 2026-12-08 (best guess, row of 2026-12-02): their summons wait side by side, up to 3, and a
     new guess ends only their guesses past 3, oldest first.
4. "Yours" ends. Your claim on a name ends when that pet dies, when you summon another, or when it
   names someone else its leader. PARTLY THERE already (death, succession); not reviewed yet. From
   2026-12-08 (best guess, row of 2026-12-02) "when you summon another" reads "when you summon a
   fourth": the pet seen least lately goes.
5. The leader line stays the strongest evidence. It overrides any inference, and a pet you have
   right now cannot be taken by a chat line. ALREADY SO (`fold/tests/ally_pet_reused_name.rs`).

## Limits the owner has not ruled on

- The table also holds names a player could pick (Karn, Garn, Kaber). A player with such a name
  who is in the group only by having been buffed is not listed until a join line, group chat, a
  stated membership or the owner's own add. Outside the group their row reads `Pet (Karn) - owner
  unknown`.
- A guess can be wrong: a stranger's new pet that joins the group's fight inside the 10 minutes,
  before the group mate's own pet has swung, is credited to the group mate until a leader line.
- A summon cast before the app started reading, or more than 10 minutes before the pet's first
  swing at the group's target, is not guessed: the pet stays `owner unknown` until `/pet leader`.
- An unclaimed pet's row is kind `other`, which the Group view hides. The opinion given the owner
  was "shown only while it hits your group's targets"; what is built is "shown under Everyone, and
  under Group once tied to a group member". Rule 3 is what brings a group mate's pet into Group
  without a leader line.
