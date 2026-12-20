# QUEST_REVIEW.md history

Dated record moved out of docs/community/agent/QUEST_REVIEW.md on 2026-12-15 (owner: history is not for agents to read in normal work). The rules these produced stay in [QUEST_REVIEW.md](../agent/QUEST_REVIEW.md).

## Quest AI review: first pageChanged run (2026-12-05)

  - First run (2026-12-05, branch `quest-review-1205`, after the 0.1.64 delta): 4 moved pages, each with
    another signal too (current: Kobold Molars (Good), Cutthroat Rings, Robe of the Elements Quest;
    Kunark: Magician Epic Quest): 4 overrides re-decided (2 additive, 2 judged), 0 retired, 0 flagged;
    only these 4 changed in the pack. Tokens (subagent totals): Haiku 161k (68k, 93k), Sonnet 122k (45k,
    77k); `prepare` estimated 14k of reader work files.

## Quest AI review: override audit counts (2026-12-05)

  - The 2026-12-05 override audit ([../audits/2026-12-05-quest-override-audit.md](../audits/2026-12-05-quest-override-audit.md))
    measured that bar. Of 700 live overrides, 591 fix something SERIOUS. 376 of those are on pages where the rules
    read no steps, and 87 of the 376 the no-step fallback already draws right. 109 overrides are MINOR or FACT
    only. The audit gives a proposed SERIOUS-only bar, the parser rules that would retire the most overrides, and
    owner questions F1 to F6.

## Quest AI review: the bar, needed-step check and first redecide run (2026-12-05)

  - A step the page needs (2026-12-05, owner: "are these 273 steps needed, do any of the hails require happening before
    you can say your keywords or turn ins?"). Checked on the page text of every dropped step:
    - Talks: 114 went (27 bare hails, 81 with words to say, 6 plain talks) on 100 pages. No page says a hail is needed
      (no "must hail", "hail first", no reply that only comes after a hail; the 3 "hail" words outside the player's say
      lines are a faction note, a dialogue lead-in and an NPC's "Hail Felwithe!"). The Start card's Say row keeps the
      hail on 103 of them and every one of the 81 says, in page order. A Guild Summons hail is the plainest case: the note itself says "Give him this note".
    - Talks the page ties an event to: 2. Grim's Tiger Revenge ("The three tigers spawn after you talk to Grim");
      Something is Wrrrong ("You have been assigned the task" after "explorrre the island"; "you must use the task
      system").
    - Item sources: 111 went on 81 pages. The page makes the source matter on 5: Duster Models ("Duster X spawns 1 min
      after handing Drekon Vebnebber a Daily Log", "the only trigger to spawn"), Grim's three tigers (spawned by the
      talk), Nillipuss the Brownie ("a merchant also sells Jum jum that won't work for the quest"), Something is
      Wrrrong ("the only ones that drop the correct item are the 2 spawns on the north side"), Bandit Sisters (the
      necklace is "unique to each sister"). Edge, not taken: Paladin Message's Duggin Scumber "will run up and steal
      the Note" (no spawn word; the Note's hand-in stays).
    - Run (`redecide`, no model): 5 pages agrees -> override (Grim's Tiger Revenge, Something is Wrrrong, Duster Models,
      Nillipuss the Brownie, Bandit Sisters), 748 unchanged, a second run 0. In the pack 18 of the dropped steps came
      back (5 talks, 11 sources, 2 hand-ins; step ids gone against d4cd4d128: 273 -> 256); against main_community: 5
      pages, lost 0, step ids gone 0. Across every stored reading the rule matches 21 steps: 9 on these 5 pages, 12 on
      6 pages already SERIOUS (Cleric, Druid and Monk Epic, Dragon Scales Quest, The Nitrates and the Assassin, What
      Happened Here?).
  - First run (2026-12-05, `redecide`, no model): 753 reviews; 205 changed: 113 overrides retired to `agrees`
    (108 with steps, 5 field-only), 43 cut to FACT patches (7 of them judged rulings), 47 SERIOUS overrides and 1
    flagged review only re-validated (the newer name folds settle `unresolved` lines), 1 field-only override lost
    a MINOR giverLoc. Store before: agrees 51, overrides 700, flagged 2; after: agrees 164, overrides 587 (539 with
    steps, 47 FACT patches only, 1 owner), flagged 2. In the pack 152 pages changed. The before / after check of
    every one: no hand-in, quest gate, prereq, standing, say or danger mark lost; the steps that went are hails to
    a known NPC (114), sources of an item the page hands in (111, its item card shows them), hand-ins a rule step
    or the no-step fallback makes (82), one plain line; The Sword of Nobility's combine stays, without naming the
    quest's reward on it. What went: faction hits placed on a dropped step (199 on 52 pages, all on the quest's
    catalog line, shown "at some step"), optional marks of dropped alternatives (5 pages) and 5 tip notes on
    dropped steps (Kobold Molars Good and Evil, Paladin Message). The checks' scripts are kept as text beside the
    audit (`bar-*.mts.txt`); the kept form is `quest-review.sh loss` (below).

## Quest AI review: role labels, estimate and run (2026-12-03 to 2026-12-04)

  rules (`src/shared/quests/questStepRole.ts`). Getting labels means new readings: `prepare --pages=`
  of the pages with such lines (49 pages, ~200k tokens of wikitext, measured 2026-12-03; every in-era
  page ~770k), and a new reading replaces the stored one and is decided again (47 of the 49 carry a
  live AI override), so it is the owner's call.
- The role run (2026-12-04, owner's go). Scope: the in-era pages (current eras and Kunark) whose FINAL
  pack steps hold a step `isUnlinkedStep` (questStepRole.ts) is true for: 63 of 746 that day (53 current,
  10 Kunark), 106 such lines. A page with none gains nothing from a label (the app reads `role` only on
  those steps), so the rest were not read. Pick them with a scratch loop over `loadQuestPack` and pass
  the page ids to `prepare --pages=` (one run reads any era); no selector flag exists.
- What it gave: 68 pages read in two runs (5 retries of flagged outputs), 62 overrides re-decided, 0 left
  flagged. On the final steps: 116 lines that link nothing, 64 labelled (42 action, 22 advice), 44 left
  unlabelled because the step names an NPC or item (a `travel` / `other` step with an `npc` still draws a
  plain node; the reader leaves `role` off by the brief, the rules decide), 8 unlabelled with no name.
  11 labels differ from the rules: 10 advice where the rules said action ("Leads to the Thex Mallet
  Quest", "Optional side quest: ...", a judge's duplicate "Obtain Shackle of Dust" checkbox lines beside
  the real get steps), 1 action where the rules said advice (The Torrid Corruptor's "Quest for the
  Soulfire first, ending with..."). One label is doubtful: Spirit Aid's "Complete the Spirit Powder
  quest before the next step" read advice, so it rides as a note.
- Traps seen in the run: a Haiku reader left out the required `handIns` / `factionGates` on 4 pages and a
  judge wrote a gate with no `standing` (malformed, the stored review stands); telling the retry's
  subagents so in the prompt fixed all 5. Tokens (subagent totals, input and output, every turn):
  Haiku 1.56M, Sonnet 0.79M for the 68 pages; `prepare` estimated 248k of reader wikitext.

## Quest AI review: story lines runs (2026-12-04)

  - The run (2026-12-04): `prepare --audit=0 --pages=` of the 12 pages whose note the filter had cut (Azraxs'
    Legacy, Blessed Oil Quest, Drolvarg Teeth, Peacekeeper Staff Quest, Polar Bear Cloak Quest, Ranger Epic Quest,
    Taxes, Telescope Lenses, Terrorantula Quest, The Broodling, Tribunal Initiate, Vasty Deep Water): 12 overrides
    re-decided (9 additive, 3 judged), 0 flagged. On them the filter now cuts 0 story sentences (14 before; 34 are
    left on other pages, mostly hand-backs "He gives X"); Ranger Epic's "LOTS of running around" carries `story`;
    the facts stay (Nomsoe and Rodgar are steps, Bidl's "at night", Phiz's Filthy Towel as the Reward). Only these
    12 pages changed in the pack. Readers now write many places as `note`s (a /loc, "in the Erudin City Library").
  - Traps: Polar Bear's first reading turned the writer's tale of Karg's path into three "Track Karg's Loop" steps;
    the roaming / tale line in READER.md came from it and one retry read the page as 2 steps. Blessed Oil's reading
    keeps a "Hail Whysia Flock" step from the page's dialogue (the night stand-in; harmless, left). The first
    `finish` failed validate-data on four 121 to 148 character notes (a reader note joined to a triaged tip), the
    reason for `NOTE_MAX`. Tokens (subagent totals, input and output, every turn): Haiku 386k (two batches 179k and
    157k, the Polar Bear retry 50k), Sonnet 140k (one batch of 3); `prepare` estimated 42k of reader wikitext.
  - The follow-up run (2026-12-04, branch `quest-story-reread-1204`): the 21 pages where the filter still cut story
    (Aenia and Behroe, Bard Mail, Bard Reports, Blessed Oil, Cat Courier, Chalice of Conquest Quest, Cheslin's
    Illusion Cards, Coldain Ring Quests, Collier's Weapon Treatment, Death of Lyda Nasin, Eye of Stormhammer,
    Mechanical Net Delivery, Neonate Cowardice, Piranha Hunting, both Pixie Dust (Kelethin) pages, Putrid
    Skeletons, Reebo's Carrots, Rogue Redemption, Series C Black Boxes, The Lottery Ticket): 21 overrides (17
    additive, 4 judged), 0 flagged, only these pages changed. The filter now cuts 3 sentences in the whole pack (34
    before), all hand-backs on the two checklist pages (Coldain Ring Quests, Mechanical Net Delivery), whose paired
    steps keep the rules' text. Notes 12 -> 163 on the 21 (rewards "You receive 11 copper", places, spawn times).
    Lost: Eye of Stormhammer's "Kill some Crushbone Orcs to prove your worth to Tylfon" (the page has it only as
    Tylfon's words; the reader named the doubt in `problems` and wrote no step). Tokens: Haiku 545k (batches 165k,
    276k, 104k), Sonnet 207k (one batch of 4); `prepare` estimated 64k of reader wikitext.
  - The owner put that step back (2026-12-04, "it's a real act"): an owner override of Eye of Stormhammer, that
    reading's steps plus "Kill some Crushbone Orcs to prove your worth to Tylfon" before the Gem of Tunare ask (the
    store's first owner override). validate-data's `stepsFrom` list then gained `owner` and `log` (it had only
    checklist / walkthrough / ai, though `QuestStepsFrom` and the screen already took them).

## Quest AI review: danger triage measurement (2026-12-02)

  `warn`; `compare` counts a reading's warn against a rule step's warn or note alike. Measured on the
  first full review's data: 171 warns on 114 quests became 83 dangers (64 quests), 86 notes, 2
  dropped. A new danger shape is a code change with a test (`tests/questPackWarnTriage.test.mts`).

## Quest AI review: override re-reads after deltas (2026-12-13 to 2026-12-14)

- First re-read (2026-12-13, branch `quest-override-reread-1213`): Magician, Ranger and Shaman Epic Quest owner overrides ("restored from the previous review") were read again; the AI rewrites were NOT kept: the loss check found 9 steps the owner overrides carry and the rewrites dropped (Magician: the Kihun Solstin hail and its say line; Ranger: the Niola Impholder bat-wings hand-in and a danger mark; Shaman: the Blinde the Cutpurse, Peg Leg and iksar manslayer kills, the Abe the Abandoned talk and say line, the booklet hand-in to the Spirit Sentinel). The owner overrides stand: the parser still misses steps on all three pages (gross differences, so the policy keeps an override). Haiku 209k and 117k, Sonnet 222k, one Magician retry 93k (a judge wrote three zones not on the page, flagged, the owner override kept; the retry reader left the zones off).
- Second re-read (2026-12-14, the delta branch `delta-2026-12-14`): Magician (204091 -> 204669: links, Torch of the Elements, the Earth and Water notes cut) and Shaman Epic Quest (204092 -> 204602: a faction note, the Plane of Fear line) read again with `prepare --recheck --pages=`; one Haiku reader (166k), one Sonnet judge (131k), both judged overrides. `loss --base=main_community` showed the rewrites again dropped owner steps (Magician: the Kihun Solstin hail and its say line; Shaman: the booklet combine and its hand-in to the Spirit Sentinel, two danger marks), so the owner overrides were put back from git and re-stamped at the new revisions with `owner --page=... --keep` (re-validated: five Magician notes and a danger line the page no longer states were dropped). Loss for both pages 0 after; their 40-odd quest tests green again.
  - The rest of that delta's review (same branch): `prepare --recheck` read Druid (204472), Rogue (204770) and Summoner Arte (204659), whose AI overrides had moved, the owner override of Sebilis and Veeshan's Peak Key Quest (204787) and the new Berserker Epic Quest (204702). Two Haiku readers (185k, 125k), one Sonnet judge for Druid and Rogue (170k). Sebilis: the AI rewrite lost nothing against `main_community` (`loss`), so under the override policy it replaces the owner override (retirable, listed for the owner). `loss` then named two steps that did not go: Druid's Firefly Globe hand-in now names `Venril Sathir Remains` (the page's spelling, a redirect to `Venril Sathirs remains`), and Rogue's parchment hand-in names `Stanos`, which the new revision links (`[[Stanos]]`, no page in our data; the step keeps its zone-less NPC, a wiki fix: `[[Stanos Herkanor]]`). Druid's checklist now kills Drusella Sathir in the Karnor's Castle raid in place of the triggered Venril Sathir.
- Third re-read (2026-12-14, the second delta of the day, same branch name): `prepare --recheck` read the 7 moved AI overrides (Magician Spells (Good), Cleric Epic Quest, Crusader's Tests, Spirit Wracked Cord Quest, Di'Zok Signet of Service Quest, Regal Band of Bathezid Quest, Keeper Rott's Pages) and the Magician Epic Quest owner override; one Haiku reader (271k), one Sonnet judge (153k). Trap: the judge, told in its prompt to write empty lists for required fields, wrote `"sayLines": []` in `final` on all three judged pages, which wiped every say line the parser read (`loss`: 59 say facts on Cleric, Crusader's, Regal Band). A judge's prompt must say to leave a field it does not replace out of `final`, never empty. The four pages that lost something were read again (`prepare --audit=0 --pages=`, Haiku 205k, Sonnet 150k, the prompt fixed); Magician Epic's rewrite again dropped the Kihun Solstin hail and say, so its owner override was put back from git and re-stamped (`owner --keep`, 204826). `loss` after: Cleric's `Orb of Triumvirate` give (the page now writes Orb of the Triumvirate; the step names that) and Di'Zok's last hand-in no longer naming the ring item (the page's sentence says "your ring"; Regal Band carries the full hand-in).

## Quest AI review: overrides checked against the cached pages (2026-12-15)

- Checked against the cached pages (2026-12-15, branch `quest-fixes-1215`, no model): two AI overrides were wrong where the page and the wiki's other pages settle it, so each became an owner override (the AI override's fields, one fix; `loss --base=main_community` lost 0). Necromancer Epic Quest (204316): the judge had left the Cloak of Spiroc Feathers turn-in with no NPC or items because the Long Walkthrough names Jzil GSix (Silver Disc, Spiroc Feathers, Black Silk Cape); the Checklist and the Plane of Sky quest page (Drakis Bloodcaster's Necromancer Test of Power: a black silk cape and a wind rune neza) agree on Drakis, so the step gives those two to Drakis Bloodcaster, after the cape and rune steps. Warrior Pike Quests (204347): the 2026-12-13 re-read dropped the Geozite Tool Quest prerequisite the page's Related Quests states ("results in the Geozite Tool, needed for Pike #2 and onwards"); put back beside Iksar Penance (owner: "if we are missing a prereq that's supposed to be there yes fix it"). Bard Epic Quest needed nothing: its owner override went stale when the 2026-12-12 delta made the Alluring Horn chain required, and the 2026-12-13 AI re-read is right at 204247; it stays an override because the Checklist lacks the optional Serra and Belious (50pp letter) lines and says "the ring" and "his head" without naming Proof of Speed or Maligar's Head.

## Quest AI review: Rogue Epic Quest (2026-12-14)

- Rogue Epic Quest (2026-12-14, branch `rogue-epic-1215`, no model; owner: "Reexamine the Rogue Epic Quest. The guide
  in the app is outdated"). The cache held the newest revision (204770, 13 Dec, 44,641 bytes) and the 2026-12-14 delta's
  review had read it: the pipeline did its part. The AI override still showed what the page's older walkthrough says
  against its current Checklist: the Vilnius rapier chain as a second source of Stanos' Pouch, "(OPTIONAL) Acquire level
  50" as a required step, and Eldreth's hand-in as "Needs a faction Indifferent" (the Long Walkthrough says "he took the
  hand-in just fine at dubious faction"). The owner's game fact, the rapier chain is "not required to spawn Stanos", and
  "we need to do a patch to fix this until someone fixes the walkthrough", made it an owner override: no rapier chain,
  level 50 optional, no Eldreth gate (a note), `[[Stanos]]` (the 13 Dec edit's link, no page in our data) as Stanos
  Herkanor, Cazic Quill "if it drops" from the General as the Checklist says, the auxiliary turn-ins optional, and a
  `guideCuts` passage (next bullet). `git blame` showed no revision we hold touched either side of the level-50,
  Eldreth-standing or rapier contradictions (the Checklist fallback); the Dec 10 to 13 edits (Malka Rale 10PM, the
  Eldreth and Renux faction amounts, the Stanos links) were already followed. `loss --base=main_community`: 10 LOST lines,
  all the deliberate drops (the five rapier steps, their four hand-ins, the Indifferent standing).
  - The owner's graph showed the Yendar hand-in feeding the final Ragebringer turn-in ("The Give to Yendar Starpyre spawns
    a mob Renux Herkanor which you kill, so the link should go to that mob/step"). The reading HAD the kill step
    (READER.md's spawned-mob rule held); the edge was missing because the page says "to spawn Renux" and the spawn
    matcher (src/shared/quests/questSpawn.ts) matched a step NPC's whole name only, "Renux Herkanor". Built the same day
    (owner's go): `questNpcShortForms`, a name's SHORT FORM is its first word when the name has two words or more and a
    capital, the word has 4 letters or more, is no article or title (`QUEST_NPC_TITLES`, the list questReviewNeeded.ts now
    reads too), and opens no other NPC name of the quest nor is one; the page must write it with a capital. Over the pack
    the first-word reading had 11 hits on 7 pages; each checked by hand against its page: true and now linked, Rogue Epic
    and Stanos' Head ("to spawn Renux"), Cleric Epic ("this step spawns Jhassad"), Wizard Epic ("to spawn Arantir"),
    Coldain Ring Quests ("Doldigun respawns when ... Valorankt Zekkin dies"); false and kept out by the capital and the
    unique word, Druid Epic's five "spawn the corrupted ..." and the Shaman Epic's "spawn the spirit" (a lesser spirit, not
    Spirit Sentinel); Princess Lenya's "The princess spawns" is true but a lower-case title, left out. Edges moved only on
    Stanos' Head (the Yendar hand-in now waits before the Renux kill, off the Guise turn-in), Coldain (the Valorankt kill
    before both Doldigun steps), and labels on Cleric and Wizard. Rogue Epic's override then took its note-patch back out
    (the Yendar note is the reading's "to spawn Renux" again); the chain stays Yendar hand-in (Tattered Parchment and Book
    of Souls) -> Kill Renux Herkanor -> Translated Parchment to Stanos, and the final turn-in takes only General's Pouch,
    the dagger and the quill. Tested with the real lines in `tests/questsSpawn.test.mts`.
  - The epic keep list (owner's go): an owner override's `notNeeded` names catalog required items (`QuestEntry.requiredItems`,
    the page's links, a scraped engine input never hand-edited) the quest does not need; it rides onto
    `QuestDetail.notNeeded` and `questEpicKeep.ts` leaves them off while the override stands. `owner` refuses an item the
    catalog does not list, `owner --keep` one it no longer lists. Rogue Epic's: Burning Rapier, Martune Rapier, Eyerazzia
    (Well-Balanced Rapier is no link, so the catalog never listed it); no epic's keep list holds a rapier now.

## The loop: Delete-tagged pages and ruled carry (2026-12-02 to 2026-12-05)

  stamp still written, no model. A bare `{{Delete}}` is reviewed like any other page. 14 of the 17
  tagged pages carry an AI override from the first review; they were left alone.
  before. Until 2026-12-05 no ruling was carried across any contradiction (2026-12-02 data pass: 15 current-era
  and 4 Kunark rulings waited for a judge, most moved only by the new `giverLoc` rule). Run for a moved page:
  `redecide` (any era) or `prepare --audit=0` per era; a page left for a judge: `prepare --audit=0`, `compare`,
  the Sonnet batches it names, `finish`.
  - First use (2026-12-05): the combine rule moved six judged rulings (Crusader's Tests, Peacekeeper Staff Quest,
    Rogue Redemption, The Bones of Darak Lightforge, Monk Shackle Quests, Coldain Ring Quests). Their `ruled` lists
    were measured once against the rules they were ruled at: the rule files before the combine rule, each page's
    rules hash equal to its stored `rulesHash`, today's compare (a one-time backfill; every later ruling stores its
    own). All six carried with no new contradiction, zero tokens, their override step ids unchanged; `redecide`
    gave the other 73 contradicting rulings their `ruled`. A stored override's own step keeps its id and text when
    a re-cut pairs it anew (`toOverrideSteps`), so a carried ruling moves no tick.

## Names our data spells otherwise: measurements and the misspelling re-read (2026-12-05)

  Measured 2026-12-05: the spelling step settles 14 names (items `Sleepers Key`, `Falchion of the
  Koada`Vie`, `Scout Cape`, `Small Pieces of Ore`, `Piece of Medallion`: now with the record's sources
  and card; NPCs `Neuven F'Lok`, `Will O Wisp`, `Ytyrs the Reborn` and zones `Karnors's Castle`, `West
  Karanas`, `Qeynos North`, `Qeynos South`, `Neriak 3rd Gate`: shown by our name on 7 pages; the
  catalog's `Firebeetles`: `page`). Against the trunk pack: 0 of 5563 step ids, 0 node keys, 0 saved
  ticks moved; 0 rule hashes moved.
- The in-our-data checks (`unresolved`) fold as the pack does (2026-12-05; before, they read exact
  names and redirects only): `recordsOf` / `resolverFor` take questResolve.ts's tables (`indexes` on
  the page context) and a faction through `questFactionName` + `squashFactionName` (`knowsFaction`).
  Measured on the store that day: of 481 stored `not in our data` lines, the faction fold settles 30
  of 35 (`TempleofSolusekRo`, `ShadowedMen`, ...) and the resolve tables 64 more (zones 31: mostly
  redirects `Mistmoore`, `Everfrost`; NPCs 15 and items 18: plurals, articles); a stored line goes when
  its page is decided again.
- What is left: `npx tsx scripts/quest-unresolved.mts` (wiki gap / generic / ambiguous / spell / not an
  NPC / place), kept in `../audits/2026-12-02-quest-data.md` for the Wiki Gaps list. Its last section,
  "Likely misspellings", lists the names a record is `spellingClose` to and prints the
  `prepare --audit=0 --pages=...` line that reads their pages (5 names on 5 pages on 2026-12-05).
- The re-read of those 5 (2026-12-05, owner's go, branch `quest-hails-1205`): one Haiku batch, one Sonnet judge (Regal
  Band of Bathezid Quest). Accepted claims: Beguile Plants Quest `strathebone spider` -> Strathbone spider, Goblin
  Caster Necklace `Seamus Felligan` -> Shamus Felligan (the two hand-ins now show Shamus, same step ids), Guard of Ik
  Quest `Fironia Vie` -> Firiona Vie, Regal Band of Bathezid Quest `Warsilik Woods` -> Warslik's Woods. Bard Mail: no
  claim (the page writes `Tascar Tissleplay` throughout, our record is `Tacar tissleplay`; the reader said the page
  cannot show which is right), and its reading names no item for "the letter" the older reading drew as `letter`, so
  `loss` listed the letter's yield and hand-in as LOST; its earlier review was kept (the file from main_community),
  owner question. 4 overrides (3 additive, 1 judged), 13 step ids moved on the 4 pages (reworded lines). Tokens
  (subagent totals): Haiku 115k, Sonnet 52k; `prepare` estimated 8k.

## Parser rules the first review's overrides asked for: runs (2026-12-05)

- 2026-12-05 (Malkil, Magician Epic): a kill with its drops listed under it yields them and the list
  lines are no steps (`yieldLists`, BRANCH_NOTES "Quests tab data"); READER.md and JUDGE.md say so,
  and that a kill's drops are never its `needs`. The readers of Crusader's Tests and Monk Shackle
  Quests had already read it so. Magician Epic's two readings had not: rev 201774 kept a kill with no
  `receives` beside four `get` steps, and the judged re-read at rev 201913 put the four pages in the
  kill's `needs`, which draws them as inputs of the kill. The rule moved all three pages' hashes, and
  all three were judged rulings that contradicted the new rules (Magician Epic only on the kill's
  `receives`; the other two on older fields), so each went to a judge again: `prepare --audit=0 --era=kunark`
  (Magician Epic, Monk Shackle Quests) and `prepare --audit=0` (Crusader's Tests), each with no `--pages`,
  then `compare`, one Sonnet batch, `finish`. All three came back as overrides (branch
  `mage-epic-step-1205`). Tokens (subagent totals): Sonnet 134k (2 pages) and 103k (1 page), no reader.
  - Gap the run showed: the briefs say nothing about a combine's ingredients. The rules read none on Monk
    Shackle Quests' five combines, and neither did its stored reading, so the new judge wrote them with
    `receives` only. The earlier judge had added the ingredients as `needs`; with them gone, the fingers
    kill no longer feeds the Iksar Left Hand combine (both hang on the final hand-in). On Crusader's Tests
    the judge wrote the one checklist line "MAKE SURE TO COMBINE FIRST!!! 4 Sarnak Whelp Head ..." as one
    kill yielding the Full Pack, where the earlier judge had a separate combine step taking the Sarnak Head
    Pack.

  MINOR (validation drops a count the page does not state). Measured: 28 pages changed in the pack; 22 only gained a
  combine's result and ingredients (8 of Totemic Armor's "Make or buy" steps now carry the smithing recipe); the
  other 6 are the stale rulings below. Not by rule: Crusader's Tests' Sarnak Head Pack combine (its line
  names no result and Full Pack of Sarnak Heads has no recipe), Monk Shackle Quests' Full Sack for Master and Pebble
  Filled Box (no recipe), and a prose combine not on a step line (`handedCombines` still writes no step).
  - Six judged rulings went stale with the moved rules on contradictions the judge had ruled on before (another zone,
    kind, gate, say); the `ruled` carry (above) kept all six with no judge. Their combines take their recipes by
    rule on the override's own steps (Monk Shackle Quests: Full First Rite Pack, Iksar Left Hand, Coppernickel Key;
    Crusader's Tests: Magically Locked Tome, Stupendous Tome, Greenmist Khukri Blade).

## When the bar or the decide rules change: loss runs (2026-12-05)

optional marks on steps that went, step ids gone). Run it after every `redecide`, parser rule or review run. First run
(2026-12-05, this branch against main_community): 194 pages changed, lost 0; steps that went: hails to a known NPC
114, sources of an item the page has 111, the same combine 53, the no-step hand-in 53, a hand-in to the same NPC 29,
bare lines 19, plain lines 2; noted: 199 hits only on the catalog line, 16 notes and 8 optional marks on steps that
went, 273 step ids gone (the steps the bar dropped).
- The trunk's pack before branch `quest-hails-1205`, checked against `--base=d4cd4d128` (the pack before the bar), fails
  the needed-step check with 9 LOST lines: the steps the bar had dropped on the 5 pages above.

## File map: signal counts (2026-12-02, 2026-12-05)

- `scripts/sources/questReviewSignals.ts`: the ten need signals (2026-12-02: `getNeverHandedIn`, a get /
  needs step whose item no step hands in or combines; `factionHitNoStep`, catalog changes, two or
  more give / kill steps, none carrying one from the page; 2026-12-05: `pageChanged`, new or changed).
  `status` prints what each of the three adds on its own (measured: current eras 11 and 4 pages,
  Kunark 3 and 1, on 2026-12-02; `pageChanged` 0 and 0 on 2026-12-05, the four moved pages carried
  another signal).
