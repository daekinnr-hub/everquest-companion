# Quest AI review

Plan: `../plans/2026-12-01-quests.md`, "Q4 (revised 2026-12-02)" (D9 to D18). Asks: `../requirements/quests.md`.
Checklist form: the `quest-review` skill (`.claude/skills/quest-review/SKILL.md`).

- Rules first. A quest page goes to an AI reader only when a deterministic need signal says the
  rules may have misread it (D18); every other in-era page gets a `rules` stamp, no model.
- New or changed is a signal of its own (owner, 2026-12-05: "we need to ai review any new quests that
  come in or changes to quest pages"): `pageChanged` (`pageChangedWhy`, questReviewSignals.ts), from the
  store, not the page: no stored review, or the page's revision moved since its stored review (AI
  review, agree or rules stamp). `sortPages` adds it, so `prepare` and `status` count it. An owner or log
  override never takes it: a moved page still lists it for a re-check. A rules-only move at the same
  revision is no change (the stored reading is compared again, no model). The review runs after every
  delta (wiki-delta skill, "After").
- Haiku reads; a reading that only ADDS to the rules (and names only what the page states)
  becomes an override at once. Sonnet judges only a reading that CONTRADICTS the rules.
  - The 2026-12-05 override audit ([../audits/2026-12-05-quest-override-audit.md](../audits/2026-12-05-quest-override-audit.md))
    measured that bar ([its counts](../history/QUEST_REVIEW.md#quest-ai-review-override-audit-counts-2026-12-05)). The audit gives a proposed SERIOUS-only bar, the parser rules that would retire the most overrides, and
    owner questions F1 to F6.
- THE BAR (built 2026-12-05, branch `quest-serious-bar-1205`; owner: "rely on scripting and repeatable code
  first, and the AI review override only if it finds serious issues in our attempted step/node extraction"). Every
  difference `compareReading` finds has a `severity` and a `rule` (questReviewCompare.ts header, audit section D):
  - SERIOUS keeps an AI override's steps (as before). FACT only: the override is field patches that never replace a
    rule step (`factPatch`, questReviewStore.ts): quest gates, prereqs, misspellings, a hand-in no rule step carries
    as fields; a paired step's gate, faction hits, say, optional, danger, source NPC and a yield a later step uses
    as `override.stepFacts`, keyed by the rule step's id (an AI override applies only at its `rulesHash`, so the ids
    hold), with that step's note and label. MINOR only: `agrees`, the differences in the review's `minor` list
    ("<rule>: <what>"), which `collect` groups under "Patterns worth a parser rule".
  - Only a SERIOUS or FACT contradiction goes to a judge; a MINOR one leaves the rules standing (and stays out of
    the override). An override retires once nothing SERIOUS or FACT is left. Owner and log overrides are not held
    to it. `compareReading` takes the catalog's giver and items (`compareFor`): without them the bar cannot see the
    no-step fallback (`sparseGives`, questTemplate.ts, the same items `sparseTemplate` draws).
  - Owner rulings that set it: a hail to a known NPC is MINOR (F1); a step that only says where a handed item comes
    from is MINOR (F2); the no-step pages the fallback draws right drop their override, gates and prereqs kept (F3);
    FACT fields ride as patches (F4). Found while proving it, all SERIOUS: words to say, a standing or a danger
    (questWarnTriage.ts's shapes) on a step no rule step pairs with and that the rules state nowhere (Bread
    Shipment's "I am here to pick up some bread loaves", 9 standings on no-step hand-ins, 17 danger marks such as
    Become PvP's "you can now be harmed"). A reading's warn rides onto the rule steps where they are final
    (`withReadingRoles`, triaged on the step), as its notes and labels already did.
  - A step the page needs (2026-12-05, owner: "are these 273 steps needed, do any of the hails require happening before
    you can say your keywords or turn ins?"). (why: on the page text of every step the bar dropped, no page says a hail
    is needed; the shapes below held on 2 talks and 7 item sources on 5 pages, see
    [history](../history/QUEST_REVIEW.md#quest-ai-review-the-bar-needed-step-check-and-first-redecide-run-2026-12-05))
    - The rule (`questReviewNeeded.ts`, closed, from the wikitext, no model): a step is SERIOUS when its words to say are
      followed by "You have been assigned the task" before the next "You say" (a TASK); a talk or item source whose NPC a
      sentence names that says something spawns or appears after, once or when the player hands, gives, talks, hails,
      says, asks or tells, or calls an act the trigger of a spawn (a SPAWN; a spawn cycle, "until X spawns", is none); an
      item source whose NPC a sentence names that says the item from elsewhere will not work, only these drop the
      correct one, or each one's is unique (the ONLY SOURCE). The NPC counts by its whole name, or a proper name's first
      word of 4 letters or more that no title is and no other step NPC shares (`Grim`; `Duster` names neither Duster V
      nor Duster X). `compareFor` passes the page's wikitext (`ComparePage.wikitext`); no wikitext reads nothing.
  - The bar's proof scripts are kept as text beside the audit (`bar-*.mts.txt`); the kept form is `quest-review.sh
    loss` (below).
- Validation (D14, amended after the trial): a name NOT ON THE PAGE is an invention and rejects
  the reading. A name on the page that our data lacks is kept as the page writes it and listed as
  `unresolved`; a count the page does not state with the item is dropped and listed there too.
  A misspelling claim (`spellings`, 2026-12-05): "Names our data spells otherwise" below.
- A step's `factions` and `warn` (D20). The rules fill them first, no model
  (`questStepFacts.ts`): a kill takes its mob page's hits (`from: 'mob'`), receipt lines under one
  turn-in go on that give step, a quest's only hand-in takes the catalog's hits, a closed danger
  list on the step's own line gives `warn`. The reader adds what the rules could not tie. A faction
  it names must be on the page (hard); an amount the page does not state with the faction, or signed
  against the direction, is dropped and listed; a `warn` longer than 120 characters or with a word of
  four or more letters the page lacks (`warnFault`) is dropped and listed, never a rejection.
  Compare: a change or a warn the rules lack is additive (an override, no judge); another
  direction or amount, or a rule change left out while others are stated, goes to the judge; a
  reading that states no factions makes no claim; a kill's mob hits are never compared.
- Both are settled on the FINAL steps whoever read them (an override's steps get the same rules), so
  they are outside `rulesHash`: adding them moved no stored hash (2026-12-02, no `rehash`).
- A gate whose line names no faction (2026-12-03, owner: The Fiery Avenger's "Standing: Warmly" node) is
  named by RULE on the final details, after any override (`questGateFaction.ts`: the page's one faction
  for a required standing, else the NPC's primary faction, `factionFrom` 'page' / 'npc'). The review's
  corpus builds WITHOUT it (`loadCorpus`: `buildQuestPack(..., { nameGates: false })`), so a reader is
  shown only what the page states, the compare and `rulesHash` see the rule-read gates, and no stored hash
  moved. An owner or AI override that states a gate's faction wins (a named gate is never renamed); that
  is the route for a gate the rule leaves unnamed or names wrong, never a hand edit of the data.
- A step's `role` (2026-12-03; first run 2026-12-04, [history](../history/QUEST_REVIEW.md#quest-ai-review-role-labels-estimate-and-run-2026-12-03-to-2026-12-04)): on a line that names no NPC or item,
  `action`, `advice` or (since 2026-12-04, "Story lines" below) `story` (READER.md; owner: "the app only needs to show ACTION items"). Never compared, so
  it makes no override and sends no page to a judge; outside `rulesHash` (no rule step states one, so
  no stored hash moved and nothing became due: `status` unchanged). The pack carries a stored reading's
  labels onto the steps they pair with at the page's current revision (`withReadingRoles`,
  questReviewStore.ts); an override's own steps carry theirs. The app reads the label before its own
  rules (`src/shared/quests/questStepRole.ts`).
- The role run (2026-12-04, owner's go). Scope: the in-era pages (current eras and Kunark) whose FINAL
  pack steps hold a step `isUnlinkedStep` (questStepRole.ts) is true for. A page with none gains nothing from a label (the app reads `role` only on
  those steps), so the rest were not read. Pick them with a scratch loop over `loadQuestPack` and pass
  the page ids to `prepare --pages=` (one run reads any era); no selector flag exists.
- Traps seen in the run: a Haiku reader left out the required `handIns` / `factionGates` on 4 pages and a
  judge wrote a gate with no `standing` (malformed, the stored review stands); telling the retry's
  subagents so in the prompt fixed all 5.
- Story lines (owner 2026-12-04: "filter them out, but make sure our AI agents extract anything important from
  it"). App side: `src/shared/quests/questStoryNote.ts` (BRANCH_NOTES "STORY IS NO NOTE"), a closed-shape filter
  that drops a note sentence which only tells the story and says nothing a later step does not. AI side (built
  2026-12-04, branch `quest-story-label-1204`):
  - READER.md: `text` is the act only (never what the NPC says or hands back, never the writer's tale); before
    story is left out, every fact in it is taken: a pointer to an NPC or place no step names becomes its own
    `talk` / `travel` step, an asked item goes on its step's `gives` / `needs`, a danger is `warn`, a time, spawn,
    condition or place detail is the step key `note` (at most 120 characters, the page's words); where an NPC
    roams is a `note` on the step that meets him, never steps of its own, and a writer's own tale gives facts,
    never steps. `role` takes `story` for a line that only tells the story ("(narrative, not required)", "LOTS of
    running around"). JUDGE.md names the same keys.
  - Code: `STEP_ROLES` / `ReaderStep.role` in questReviewSchema.ts and `QuestStep.role` in types.ts widened
    together; `note` in the step schema, held to `warnFault` like `warn` (questReviewValidate.ts: dropped and
    listed, never a rejection). Never compared and outside `rulesHash` (no stored hash moved): the store carries a
    reading's `note`s onto the paired steps with its labels (`withReadingRoles`, joined to the step's own by
    `joinNotes`); an override's own steps carry theirs. `withTriagedWarn` joins a warn that is no danger to a
    stated note (it used to drop it); a stored note may therefore hold two short facts (validate-data `NOTE_MAX`,
    2 x 120 + 2). In the app a reader's `advice` keeps its whole line as its note, unsifted (questStepRole.ts
    `heldWords`), and `story` drops the line; the filter keeps serving rule-read text (an override's paired steps
    keep the RULES' text, `toOverrideSteps`) and readings stored before the brief changed.
  - The runs, their traps (the READER.md roaming / tale line and `NOTE_MAX` came from them) and token counts:
    [history](../history/QUEST_REVIEW.md#quest-ai-review-story-lines-runs-2026-12-04).
  - Owner rulings on that run (2026-12-04, via the coordinator): /loc and place lines stay as notes; a note of two
    facts up to `NOTE_MAX` is fine; Blessed Oil's Whysia Flock step stays; read again the pages the filter still cut.
  - The owner put that step back (2026-12-04, "it's a real act"): an owner override of Eye of Stormhammer, that
    reading's steps plus "Kill some Crushbone Orcs to prove your worth to Tylfon" before the Gem of Tunare ask (the
    store's first owner override).
- The danger mark means something that can hurt the player (owner, 2026-12-02). Every `warn`, rule or
  reading, is triaged on the final steps (`questWarnTriage.ts`, run by `withPageFacts`): it stays only
  in a shape of a closed list (an attack, aggro, KOS, being killed, guards that assist; items lost,
  eaten, stolen, consumed, not returned, no reward; all at once / same trade; a turn-in that fails;
  do not give; not while invisible / FD; becoming attackable; a spawned enemy; a trap). Otherwise it
  is a quiet `note` (a tip, a fight remark, a faction fact: the faction marks carry hits), or it goes
  when it is NPC dialogue (first person outside quotes) or empty. `note` is outside `rulesHash` like
  `warn`; `compare` counts a reading's warn against a rule step's warn or note alike (measured:
  [history](../history/QUEST_REVIEW.md#quest-ai-review-danger-triage-measurement-2026-12-02)). A new danger shape is a code change with a test (`tests/questPackWarnTriage.test.mts`).
- An override is keyed to the page's wiki revision (`pageRev`) and the rules' output
  (`rulesHash`). It is applied only at that revision; a moved revision sends the page back.
  When the rules catch up, the override retires to a stamp. Owner and log overrides are never
  dropped silently: a moved revision lists them for a re-check.
- Override policy (owner, 2026-12-13): "generally we want to eventually fall back to not using ANY override and use the WIKI guides. The overrides are only in [case] the ai reviews find gross (large) issues, or things that are not parsing correctly from our parser." So: no override by default; keep one only for a gross difference or a parse failure, say which in its `note`; a stale owner override is read again and retires unless one of those is found (the quest-review skill, "The override policy").
- After every delta (owner, 2026-12-13: "every time we get a delta and that delta refresh has updated quest page, shouldn't we be analyzing to see if we can drop or alter our overrides?"): every override whose page revision moved is read again under that policy. `wiki-delta.sh` prints `status` offline, which names them (`AI override whose page moved`, `owner override to re-check`). An AI override goes to a reader as `pageChanged`. An owner or log one used to be only listed; `prepare --recheck` now reads it too (candidates of the era, or the pages named with `--pages`, current revision included), with no stored review in the way. `collect` replaces it and prints `owner/log override read again, <page>: ... retired | replaced by an AI override (...)`, so nothing goes silently; a flagged reading never replaces it. The report then lists each with its edit link and "still needed" or "retirable". Tested in `tests/questReviewRun.test.mts`.
- An owner override read again: run `loss --base=main_community`; when the rewrite drops steps the owner override carries, put the owner override back from git and re-stamp it at the new revision with `owner --page=... --keep` (it re-validates, dropping what the page no longer states). Magician, Ranger and Shaman Epic Quest owner overrides have stood this way on every re-read (the parser still misses steps on all three; Magician's rewrite drops the Kihun Solstin hail and its say line each time). (why: the re-reads of 2026-12-13 and 2026-12-14, see [history](../history/QUEST_REVIEW.md#quest-ai-review-override-re-reads-after-deltas-2026-12-13-to-2026-12-14))
- A judge's prompt must say to leave a field it does not replace out of `final`, never empty. (why: 2026-12-14, `"sayLines": []` wiped 59 say lines, see [history](../history/QUEST_REVIEW.md#quest-ai-review-override-re-reads-after-deltas-2026-12-13-to-2026-12-14))
- An AI override that is wrong where the page and the wiki's other pages settle it becomes an owner override (the AI override's fields, one fix; `loss --base=main_community` must lose 0). A prerequisite the page states that an override dropped is put back (owner, 2026-12-15: "if we are missing a prereq that's supposed to be there yes fix it"). (why: Necromancer Epic Quest and Warrior Pike Quests, see [history](../history/QUEST_REVIEW.md#quest-ai-review-overrides-checked-against-the-cached-pages-2026-12-15))
- ON A SELF-CONTRADICTING PAGE, THE NEWEST EDIT WINS (owner, 2026-12-14, on the Rogue Epic Quest: "well it's more like
  the newest edit wins.."), whichever section the line sits in. When neither side changed in any revision we hold, the
  page's Checklist wins. A witness (the owner's log) still beats both. How the judge sees it: `compare` puts `newerLines`
  in each judge file (`scripts/sources/questPageEdits.ts`: `git blame` of the committed quest cache, the lines changed
  since our first copy of the page, newest first, each with the day its delta commit was made; zero wiki requests; no
  field when git cannot say), and JUDGE.md rule 6 applies it. Readers do not get it: an additive reading never reaches a
  judge, and a reader's contradiction is the judge's to settle. Tested in `tests/questPageEdits.test.mts`.
- Rogue Epic Quest (2026-12-14, branch `rogue-epic-1215`, no model; owner: "Reexamine the Rogue Epic Quest. The guide
  in the app is outdated"): an owner override, the owner's game fact (the rapier chain is "not required to spawn
  Stanos") over the page's outdated walkthrough: "we need to do a patch to fix this until someone fixes the
  walkthrough". The record: [history](../history/QUEST_REVIEW.md#quest-ai-review-rogue-epic-quest-2026-12-14).
  - The spawn matcher (src/shared/quests/questSpawn.ts) also matches a step NPC's short form (why: Rogue Epic's "to spawn
    Renux", see the history above): `questNpcShortForms`, a name's SHORT FORM is its first word when the name has two words or more and a
    capital, the word has 4 letters or more, is no article or title (`QUEST_NPC_TITLES`, the list questReviewNeeded.ts now
    reads too), and opens no other NPC name of the quest nor is one; the page must write it with a capital. Tested with the real lines in `tests/questsSpawn.test.mts`.
  - The epic keep list (owner's go): an owner override's `notNeeded` names catalog required items (`QuestEntry.requiredItems`,
    the page's links, a scraped engine input never hand-edited) the quest does not need; it rides onto
    `QuestDetail.notNeeded` and `questEpicKeep.ts` leaves them off while the override stands. `owner` refuses an item the
    catalog does not list, `owner --keep` one it no longer lists.
- An owner override's `guideCuts` (2026-12-14, the Rogue Epic patch): whole passages of the page's wikitext, verbatim,
  that the Quests tab's Wiki guide leaves out, each replaced by one line saying the app left a passage out
  (`QUEST_GUIDE_CUT_LINE`, src/shared/quests/questGuide.ts). `owner` refuses a cut that is not on the page exactly once;
  `owner --keep` refuses one the new revision no longer holds (the walkthrough was fixed: rewrite the override). It rides
  onto `QuestDetail.guideCuts` like any override field, so it applies only at the override's revision and goes stale with
  it; the guide's build plugin (`scripts/vite/questGuidePlugin.ts`) cuts only where the detail's `reviewRev` is the cached
  revision. A cut is no reading the rules can catch up with, so an override holding one never retires by itself.
- No script calls a model. No network, zero wiki requests. The app never calls a model.

## Before

- The delta is merged and `npm run build:quest-pack` has run (the cache and the pack are current).
- Any checkout: the quest cache and the pack are committed. Work in a branch off `main_community`.

## The loop

```
bash scripts/community/quest-review.sh prepare            # current eras; prints batches, tokens, the next step
#  spawn one Haiku subagent per batch in scripts/sources/cache/quest-review/todo/BATCHES.json
bash scripts/community/quest-review.sh compare            # schema, D14 validation, compare; additive -> override
#  spawn one Sonnet subagent per batch in scripts/sources/cache/quest-review/judge/BATCHES.json
bash scripts/community/quest-review.sh finish             # collect + build:quest-pack + validate-data + tests
git add scripts/sources/quest-review docs/community/ai-usage/ledger.jsonl src/renderer/src/data/eqlegends/quest*.json   # by name, with the data commit
```

- `prepare` flags: `--era=classic|nektropos|kunark|current` (default current: classic and
  Nektropos today, Kunark from `KUNARK_LAUNCH`), `--pages="A,B"` (titles or pageids; read even
  without a signal), `--limit=N` (neediest first: no steps, partial steps, prose steps),
  `--audit=N` (signal-free pages by a seeded shuffle, `--seed=`: N, default 20, but no more than
  10% of the pages selected, at least 5), `--fresh` (drop an open run), `--recheck` (read owner/log overrides whose page moved, or that `--pages` names, again; `collect` replaces them and says so). It refuses while a run is
  open (`run.json`).
- A page whose `{{Delete}}` tag gives a reason (`questHiddenByDefault`, hidden on screen by default) goes
  to no reader or audit unless `--pages` names it (2026-12-02); `prepare` lists them, `status` counts
  them ("wiki {{Delete}} with a reason left unread"). A stored reading is still compared again and a
  stamp still written, no model. A bare `{{Delete}}` is reviewed like any other page.
- A page whose revision is unchanged but whose rules moved is compared again against its stored
  `reading` inside `prepare` (its out file is written from the store): no model, no todo file.
  Trap: not when `--pages` names it. A named page is always sent to a reader (`planPage` `forced`).
  To compare a page again with no model, run `prepare --audit=0` on its era with no `--pages`. A page
  of that run left with no reader output is only flagged in the run, and its review file is not touched.
- Except a Sonnet ruling (2026-12-02): a judged review's `reading` is the READER's, so `compare`
  compares the stored override itself with the new rules (`carriedRuling`, questReviewDecide.ts):
  nothing left to differ retires it, only additive differences keep it re-stamped (cut to the
  fields that still differ), a contradiction goes to a judge again from the reading. Without this a
  rule change put the raw Haiku reading back over the judge's (The Cigar lost the judge's combine
  step). An AI override stored with no reading (3 older ones) is compared the same way and is never
  re-stamped away; one that contradicts the new rules is flagged with the `prepare --pages=` line
  that reads it again (Warrior Epic Quest lost its override to a plain stamp before this fix; the
  file was put back from git).
- A judge's ruling is carried across a rule change while its contradictions are the ones it was ruled on
  (2026-12-05, coordinator for the owner: "script first, as little AI as possible"). A judged override stores them
  as `ruled` (`contradictionKeys`: "<field>: <what>", the SERIOUS and FACT contradictions with the rules it was
  ruled at); when a rule change moves the page's hash, `carriedRuling` keeps it (re-stamped, cut by the bar) if
  every contradiction it has with the new rules is in `ruled`; a new or changed one sends the page to a judge, as
  before. Run for a moved page:
  `redecide` (any era) or `prepare --audit=0` per era; a page left for a judge: `prepare --audit=0`, `compare`,
  the Sonnet batches it names, `finish`.
  - Every ruling stores its own `ruled` (the older ones were backfilled once:
    [history](../history/QUEST_REVIEW.md#the-loop-delete-tagged-pages-and-ruled-carry-2026-12-02-to-2026-12-05)). A
    stored override's own step keeps its id and text when
    a re-cut pairs it anew (`toOverrideSteps`), so a carried ruling moves no tick.
- `compare` reads zones by the zone table's names (`zoneEntryFromCatalog`: a reading's `East Karana`
  is the pack's folded `Eastern Plains of Karana`) and factions spacing-insensitively.
- Subagents: one per batch (about 10 pages / 120 KB of wikitext for readers, 6 for judges);
  several at once within the session's size guideline. Prompt to wrap around the brief:

  > You are a reader for the EQ Legends Companion quest review. Read
  > `scripts/sources/quest-review/READER.md` (JUDGE.md for a judge) and follow it exactly. Your
  > work files: <the batch's files>. For each, write the JSON it asks for to its `outPath`
  > (`finalPath` for a judge) with the Write tool. Read nothing else, edit nothing else, no web,
  > no outside knowledge of EverQuest. Reply with one line per page.

- `compare` and `collect` never throw a run away: a missing or malformed output flags the page
  and the rules stand; a flagged page with no stored review is picked again by the next `prepare`.
- Runs after every delta (2026-12-05), before any release cut from it. Only if it cannot run does a
  release ship without it: a changed page then shows its rule-read version.

## The report (`collect` / `finish`)

- Counts: read, agreed, overrides (additive / judged), retired, flagged, stamps; need signals;
  the audit's error rate and, per wrong audit page, the differences ("signal to add?").
- `retired: <page>`: the rules now agree; the override became a stamp.
- Every LIVE override: page, by, reason, revision, note, `unresolved` when any, its eqlwiki edit
  link, then `wikiFix`, then one `wikiFix (spelling)` line per accepted misspelling claim ("write
  [[Shamus Felligan]] where the page writes "Seamus Felligan""). Hand these to the owner as the wiki
  edit list, the edit link above each suggested text. Once the page is fixed its revision moves and
  the claim goes with the old reading (a fixed spelling needs none).
- `unresolved` (advisory, never a rejection): `npc "lizardman": not in our data` means the page
  names it and our data has no page of that name: usually a Wiki Gaps row (a page the wiki or our
  scrape lacks), sometimes a spelling the parser should fold (a redirect). `count N of "X": ...
  dropped` means the page does not state the number with the item; the override keeps the item
  without the count. Pass the names on to the owner with the override; do not edit them away.
- `owner overrides to re-check`: owner or log overrides whose page moved; not applied until
  re-stamped (`owner --keep`) or rewritten.
- `Patterns worth a parser rule`: live overrides grouped by the signals that picked them and by
  reason, most common first. A common pattern is a parser fix, not a pile of overrides.

## Kunark ahead of the date

`bash scripts/community/quest-review.sh prepare --era=kunark --audit=0`, then the same loop. The
data ships and stays hidden by the era rule until Kunark is in (D13).

## Owner overrides (D15) and the log witness (D17)

- Write a JSON file: `{ "override": { <fields: steps, handIns, factionGates, prereqQuests,
  giverLoc, sayLines, options, guideCuts, notNeeded> }, "reason": "contradiction", "note": "...", "wikiFix": "..." }`, then
  `bash scripts/community/quest-review.sh owner --page="The Fiery Avenger" --file=<path>`.
  Validated like an AI override (names on the page and in our data). It REPLACES the page's AI
  review file: state every field you want overridden.
- Page moved: `owner --page="..." --keep` re-validates it against the new page and re-stamps it.
- An owner step may state its own `loc` (`{ "y": ..., "x": ... }`): kept only when both numbers are on the page
  (`locFault`, questReviewValidate.ts), and it wins over the NPC record's spot on the card (questWay.ts). For two NPCs of one
  name that one NPC record cannot tell apart (2026-12-17, Monk Epic Quest: mad Kaiaren in the undead ruins at -1609, -2679,
  sane Kaiaren at the lake hut, 305, 2470). The card names them by the page's word before the name ("To: mad Kaiaren",
  `questNpcQualifier.ts`). That override (`15741.json`) was written by an agent at the owner's request and is stored
  `by: "owner"` only because the format has no other hand-written value; its `note` says so.
- `by: "log"` with `evidence` (log lines) for an override the owner's log proves. The log export
  (F4.9) will write `scripts/sources/cache/quest-review/witness/<pageid>.json`; `compare` puts it
  in the judge file, a judge reading resting on it is stored `by: "log"`. Evidence may hold only NPC
  dialogue, the player's own says, trade, loot, task and faction lines; chat is refused.
- Trust on screen and in the pack: log, then owner, then AI, then the rules.
- What could feed the witness (2026-12-03, not wired): the engine's turn-in rows now carry each trade's
  faction lines (`TurnInEvent.factions`, turnins.rs), and the Quests tab already ties them to a step
  (`questLogHits.ts`: a catalog hit the page places at no step, moved by that step's logged hand-in). An
  export would write, per page, the hand-in (NPC, items, time) and its faction lines as `evidence`, the
  step it proves as the override's `factions`; trade and faction lines are already on the allowed list.

## Names our data spells otherwise (2026-12-02; misspellings 2026-12-05)

A reader writes a name as the page does (`bandage` for the item `Bandages`, `Mistmoore`,
`TempleofSolusekRo`). The pack resolves it with no model (`scripts/sources/questResolve.ts`), the same
way for rule-read and override steps:

- Order: exact, case (MediaWiki's title folding, so before a redirect), the redirect cache, a link's
  `#fragment`, a leading a / an / the, the last word singular or plural (items and NPCs only), spacing
  and punctuation ignored (zones only, as `zoneKey` folds them), then SPELLING (items, NPCs, zones;
  `spellingKey`): a possessive `'s` dropped or added, quotes and punctuation ignored, a / an / the
  anywhere, every word singular, `3rd` read as `third`, spaces ignored; zones also in any word order.
  The first step that finds anything decides; two different records at that step is AMBIGUOUS and the
  name stays unresolved.
- Items and NPCs found by the steps up to `spacing` keep the page's spelling on the step (D14, and step
  ids stay put; a misspelling is shown by our name, below); the record's facts
  ride on the name's info: `QuestItemInfo.page` / `QuestNpcInfo.page` name the page found, sources,
  zone and position come from it. An NPC found by a looser spelling (page title with the article off,
  a plural) counts only when the quest's zones settle ONE page, a single page too (`Mammoths` is not
  the Surefall Glade `Mammoth`).
- A step zone is rewritten to the zone table's name (`withResolvedNames`, questPack.ts:
  `zoneEntryFromCatalog`, then the redirect cache: `Everfrost` is `Everfrost Peaks`).
- A MISSPELLING (owner 2026-12-05: "correct typo's and other issues the users put into the guide") found
  by the spelling step or a reader's accepted claim resolves to OUR record, through the paths the app
  already has (no new look):
  - an NPC or zone is written as the record's name in the shipped pack (`withFixedNames`, the pack's
    last name step: step `npc` and `zone`, say-line `npc`), so its links and map pin show it;
  - an ITEM keeps the page's spelling on the step: a graph node is keyed by its item's name, and a
    rename would move a player's saved tick to an Old step (coordinator, 2026-12-05: no loss of
    progress). Its info carries `page` (the record), so the item card, the wiki link, the sources and a
    held count by the game's name are the record's (`recordFor`, `questItemAliases`), and `misspelt`, so
    the tab SHOWS the record's name in the step words and the node title (`questItemShownName`; owner
    2026-12-05) while the key stays the page's spelling;
  - no step id moves (an id hashes part + text) and no node key moves: `tests/questPackSpelling.test.mts`
    builds the real pack with and without the rename and checks ids, node keys and saved ticks.
  The page's words stay in the step's `text` ("The page says"). A name only the catalog writes (giver,
  required items) gets `page` on its info the same way. The page's list rides as `QuestDetail.spellings`
  at build time only (never in the files; outside `rulesHash`: no stored hash moved). The review's corpus
  builds with `fixSpellings: false`: its steps keep the page's spelling, as a reading writes them.
  (measured: [history](../history/QUEST_REVIEW.md#names-our-data-spells-otherwise-measurements-and-the-misspelling-re-read-2026-12-05))
- A slip no fold settles (`Seamus Felligan`, `Fironia Vie`) is a reader's call (READER.md `spellings`:
  `{ kind, page, means }`). `prepare` puts `near` in the work file: names of the rules, the infobox, the
  page's links and its stored review that no step finds, each with the records `NameIndex.near` finds
  close. Validation: the page's spelling on the page (hard); `means` a record of ours of that kind (hard,
  `recordsOf`, never the catalog's own spelling); a page spelling that is ours already, or one not
  `spellingClose`, dropped and listed. `spellingClose`, the stated rule: the spelling key or the word
  order meets, or word by word each word is the record's or a slip keeping its first letter (no slip
  in 4 letters or fewer or a number, 1 edit up to 7 letters, 2 beyond, or the same letters moved:
  `Fironia` / `Firiona`). Compare: a claim the rules lack is additive (an override, no judge); one the
  rules read as another record contradicts; a rule-found spelling the reading leaves out is no claim.
  The store joins a claim to the rules' own (the claim wins); it retires as any override does.
- The in-our-data checks (`unresolved`) fold as the pack does (2026-12-05; before, they read exact
  names and redirects only): `recordsOf` / `resolverFor` take questResolve.ts's tables (`indexes` on
  the page context) and a faction through `questFactionName` + `squashFactionName` (`knowsFaction`).
  A stored line goes when its page is decided again.
- A faction name keeps the page's spelling (D14). Every lookup reads it through
  `questFactionName` (src/shared/quests/questFactionNames.ts): the `(Faction)` suffix off, then a
  committed alias table whose every row a committed source proves (a wiki redirect to the faction
  dump fixture's name, or the wiki's faction page; `tests/questsFactionNames.test.mts` checks each
  row), then `factionSquash` (questMarks.ts) for spelling. `standingFor`, `isIgnored` and any link
  call those. A faction the dump lacks (Kunark, Velious) is no misspelling and stays as written.
- The step zone is inside `rulesHash`: the fold moved 9 rule hashes when it came in (rule zones
  `Permafrost` and `Dalnir`, the mob catalog's spellings); `prepare` re-compares those with no model.
  `compare` keys factions spacing-insensitively (`TempleofSolusekRo` is `Temple of Solusek Ro`).
- What is left: `npx tsx scripts/quest-unresolved.mts` (wiki gap / generic / ambiguous / spell / not an
  NPC / place), kept in `../audits/2026-12-02-quest-data.md` for the Wiki Gaps list. Its last section,
  "Likely misspellings", lists the names a record is `spellingClose` to and prints the
  `prepare --audit=0 --pages=...` line that reads their pages (5 names on 5 pages on 2026-12-05; their re-read:
  [history](../history/QUEST_REVIEW.md#names-our-data-spells-otherwise-measurements-and-the-misspelling-re-read-2026-12-05)).
- Open owner question: Bard Mail's NPC (the page writes `Tascar Tissleplay`, our record is `Tacar tissleplay`);
  its earlier review is kept until the owner rules.

## Parser rules the first review's overrides asked for (2026-12-02 data pass)

Patterns the judges named, fixed in the rules so overrides can retire (measured on the rule output of
all 913 pages, the stored reviews re-compared by `prepare` with no model):

- A coin with a thousands comma and its unit run on (`Give 2,000pp`) was cut at the comma into `000
  platinum` by the step reader (`questStepLine.ts thingsOf`): 1 page (The Etched Stone). The catalog's
  `parseCoinCost` already read it whole (`quests.json` says `2000 platinum`), so no engine input moves.
- A combine whose result is handed in (`questCombine.ts`): the result is the hand-in, the ingredients
  are not. 12 pages read differently, all checked against the page: the 5 the judges named plus
  Collect Drops of Shadow, Ice Goblin Necklaces, Piranha Hunting, Skeleton Killing, The Painting,
  Trueshot Longbow Quest, Zombie Flesh Quest. Narrow on purpose: pages whose steps hand items over,
  checklist pages and pages of several quests (`... Quests`) are left alone; a warning or "completes
  the quest" after the combine is no hand-in (Shestar's Scaled Coif Quest keeps its Loose Scales).
- A hand-in bracket that says how the item is made (`(made via [[Blacksmithing]] 2 [[Small Pieces of
  Ore]] ...`, even unclosed) is no hand-in: part of the 12 (Supplies for the New Sebilisian Expedition).
- The giver's position in the giver's own sentence also reads `is located at -206, -677`, `may be
  found at 981.29, -101.52`, `located at (201,-243)` (`questInfo.ts`): 180 pages gain `giverLoc`; on the
  59 of them an override had read, 58 agree and one (The Seax) has the AI's x and y swapped against
  the page's `(553, -414)` in `/loc` order.
- 2026-12-05 (Malkil, Magician Epic): a kill with its drops listed under it yields them and the list
  lines are no steps (`yieldLists`, BRANCH_NOTES "Quests tab data"); READER.md and JUDGE.md say so,
  and that a kill's drops are never its `needs` (the run that followed:
  [history](../history/QUEST_REVIEW.md#parser-rules-the-first-reviews-overrides-asked-for-runs-2026-12-05)).

- 2026-12-18 (owner yes to the Monk Shackle Quests review, A to E; measured on all quest pages, only that page reads
  differently, its override unchanged): A, a generic `=== Checklist ===` / `=== Checkbox ===` over a block names its part
  by the `==` section above it (`questChecklist.ts headingAbove`); B, on a page whose `==` sections each hold a checklist
  and name a quest of it, a quest section with none is read from its walkthrough, a hand-in whose thing no name reads
  kept in the page's words (`questSectionSteps.ts`; Quest No. 0 (Dust)); C, `Talk to [[an Iksar master]] "Rinmark"`:
  a capitalised name quoted right after an NPC link, with no verb of saying, is a nickname, not a say (`questStepSaid.ts
  withoutNickname`); D, `{{X Era Inline}}` under a heading gives that part's steps `era` (`questPartEra.ts`, on the final
  steps, outside `rulesHash`), and the Quests tab marks them "Out of era" by `eraBadgeOverrides` at today's era, hidden
  never (`questStepEra.ts`, `QuestEraMark.tsx`); E, `for another [[X]]` is a loot (`FOR_LINK`). Not reached: Clay's
  hand-in (prose after Clay's own checklist) and Copper's `;*` lines (read as `;` titles, so the section has no steps).
  The override `15184.json`, written by an agent and stored `by: "owner"`, is stored `by: "ai"` since (its note says
  so): it now applies only at its `rulesHash`, `redecide` re-stamps it with no model while the rules only add to it,
  and it retires by itself once the rules read all it states (an owner override never does).
- 2026-12-05 (owner F6, audit B9): a combine's ingredients are its needs (questCombine.ts `withRecipeNeeds`). A
  combine step (or a plain line that says combine and yields one item) whose result has ONE items.json recipe takes
  it as `needs` (summed quantities, the container when it is an item one holds: `Tome Binder`, never `Dalnir
  Forge`), when the line's own linked ingredients are all in it (a leading article ignored); else the line's links
  stand. Runs on the rule-read steps (`DetailContext.recipesOf`) and on an applied override's own steps (questPack.ts
  `withOverrideRecipes`). The step reader reads a combine's result after `to craft`, `for [[X]]`, `into`
  (`COMBINE_RECEIVE_RE`). READER.md and JUDGE.md: "a combine stays its own step; its ingredients are its needs". The
  compare: a combine that states no ingredients makes no claim about them, and a count a reading leaves unstated is
  MINOR (validation drops a count the page does not state). Not by rule: Crusader's Tests' Sarnak Head Pack combine (its line
  names no result and Full Pack of Sarnak Heads has no recipe), Monk Shackle Quests' Full Sack for Master and Pebble
  Filled Box (no recipe), and a prose combine not on a step line (`handedCombines` still writes no step).

## When the bar or the decide rules change

`bash scripts/community/quest-review.sh redecide` once (no model): every AI review at the page's current revision is
decided again from what the store holds (`redecided`, questReviewDecide.ts: a Sonnet ruling or a reading-less override
compared as it stands, its contradictions kept as rulings under the same rules and carried across moved rules while
they are its `ruled` ones; a Haiku review from its stored reading), any era. Only a review whose decision changed is
written; a second run changes nothing; a ruling its moved rules contradict anew is listed for a judge. A page whose
revision moved is left for `prepare` (a reader). Then `npm run build:quest-pack`, validate-data,
`bash scripts/community/quest-review.sh loss` (below), and commit the changed review files and the pack by name.

`bash scripts/community/quest-review.sh loss [--base=<ref>]` (scripts/quest-review-loss.mts, questReviewLoss.ts): the
rebuilt pack against the one committed at a ref (default `main_community`), every page whose final details changed.
It fails (exit 1, a LOST line each) on a step whose act the page no longer carries anywhere, a step the page ties a
task, a spawn or the only working source to (`questReviewNeeded.ts`, the page read from the quest cache) with no head
step of its kind and NPC, a quest gate, a prereq, a hand-in no longer drawn, a standing, words to say or a danger mark
no longer stated, a faction hit on no step and not on the catalog line; it notes the rest (steps that went by why, hits now only on the catalog line, notes and
optional marks on steps that went, step ids gone). Run it after every `redecide`, parser rule or review run. Its
runs: [history](../history/QUEST_REVIEW.md#when-the-bar-or-the-decide-rules-change-loss-runs-2026-12-05).
- Words to say are keyed without the joiner `then` ("what mail, then I am interested" is "what mail; I am interested");
  a step whose id, kind, items and words are still drawn is the same step whatever its NPC is now written as (an accepted
  misspelling renames it). Both were false LOST lines on the 2026-12-05 misspelling re-read.

## When `rulesHash`'s definition changes

`rulesHash` is a hash of what the rules READ (no `pageId`, `pageRev`, `reviewRev`, `wikiDeleted`, step `id`
or `order`), so a change to how the files store a detail does not move it. When the definition itself
changes, run `bash scripts/community/quest-review.sh rehash` once and commit the re-stamped files:
every review at the page's current revision takes the new hash, no model. A flagged review with no
stored reading is left alone and listed with the `prepare --pages=...` command that reads it again.
Never run `rehash` to hide a change in what the rules read: that is what `prepare` re-compares.

## Into the pack

`applyQuestReviews(details, reviews, revs)` (`scripts/sources/questReviewStore.ts`) is the pack
builder's step: the override's fields replace the rule-read ones, `reviewRev` set, `stepsFrom`
`ai` / `owner` / `log` when steps are overridden. Stale (revision, or AI rules hash) and retired
overrides are skipped and counted.

## File map

- `scripts/community/quest-review.sh`: the one entry (`npm run quest:review -- <stage>`).
- `scripts/quest-review.mts`: the stages' CLI.
- `scripts/sources/questReviewSchema.ts`: reader / judge / owner / witness shapes and checkers.
- `scripts/sources/questReviewValidate.ts`: D14 names on the page (hard) and in our data (advisory), dropped counts, log evidence filter.
- `scripts/sources/questReviewText.ts`: the page as searchable text; where a count is stated.
- `scripts/sources/questReviewCompare.ts`: field-by-field compare, additive vs contradicting, the bar's weight of each difference, `rulesHash`.
- `scripts/sources/questReviewSignals.ts`: the ten need signals (2026-12-02: `getNeverHandedIn`, a get /
  needs step whose item no step hands in or combines; `factionHitNoStep`, catalog changes, two or
  more give / kill steps, none carrying one from the page; 2026-12-05: `pageChanged`, new or changed).
  `status` prints what each of the three adds on its own (measured:
  [history](../history/QUEST_REVIEW.md#file-map-signal-counts-2026-12-02-2026-12-05)).
- `scripts/sources/questStepFacts.ts`: the rules for a step's `factions` and `warn` (D20).
- `scripts/sources/questReviewTrim.ts`: the reader's cut of the page.
- `scripts/sources/questReviewSelect.ts`: era scope, page plan, audit shuffle, batches.
- `scripts/sources/questReviewDecide.ts`: what one output makes of a page.
- `scripts/sources/questReviewRun.ts`: `prepare`, `compare`. `questReviewCollect.ts`: `collect`, `status`, `rehash`, `redecide`, `owner`.
- `scripts/quest-review-loss.mts`, `scripts/sources/questReviewLoss.ts`: `loss`, the pack against a ref's, what a player loses.
- `scripts/sources/questReviewNeeded.ts`: the steps a page ties a task, a spawn or the only working source to (the bar's SERIOUS, `loss`'s LOST).
- `scripts/sources/questPageEdits.ts`: a cached page's lines newer than our first copy (`git blame`), the judge file's `newerLines`.
- `scripts/sources/questReviewWork.ts`: scratch paths, run state, corpus, ledger.
- `scripts/sources/questReviewStore.ts`: the review files, `applyQuestReviews`.
- `scripts/sources/questResolve.ts`: a name as the page spells it, found in our data; the spelling step, `spellingClose`, `NameIndex.near`; `scripts/quest-unresolved.mts`: what is left and the likely misspellings.
- `scripts/sources/quest-review/<pageid>.json`: the store (committed). `READER.md`, `JUDGE.md`: the briefs.
- `scripts/sources/cache/quest-review/{todo,out,judge,final,witness}/`, `run.json`: scratch (gitignored;
  `collect` empties all but `witness/`).
- `docs/community/ai-usage/ledger.jsonl`: one line per run.
- `tests/questReview*.test.mts`: recorded outputs, no model.

## When something goes wrong

- A subagent work file is written by `writeWorkFile` (`questReviewWork.ts`): valid JSON, one short line per
  value, the page text one line per list entry. Never write one compact: a file on one line cannot be
  read in parts, and a reader given 66 KB saw the first 52 KB and never the end of the page
  (2026-12-02, Qeynos Badge Quests; found by a judge that said so). The briefs tell the subagent to
  keep reading with `offset` until the file's last line.

- A reader wrote malformed JSON: `compare` prints `flagged: <page>: reader output malformed: ...`.
  Hand that page alone to a new reader (`prepare --pages="<page>" --fresh` after this run's
  `finish`), or leave it: the rules stand and the next run picks it again.
- Validation rejected a name: the flag lists `item "X": not on the page`: the subagent invented or
  "corrected" it. The override is not written (an additive reading is flagged, a judged one stays
  on the rules); the reading is stored, so a later rule change re-decides it with no model.
  `not in our data` is never a rejection: see `unresolved` above.
- A zone written as a list ("The Feerrott, Rathe Mountains"): checked place by place; the briefs
  say a zone is one place.
- The cache is behind the pack, or the data moved mid-run: `compare` flags `the page or the
  rules moved since prepare`. Run `npm run build:quest-pack`, then `prepare --fresh`.
- An override will not retire: the rules still read the page differently. `status` shows it
  live; the report's `wikiFix` is the page edit that retires it, or a parser rule (see Patterns).
  An owner override never retires by itself: rewrite or delete its file.
