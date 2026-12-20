---
name: quest-review
description: Run the AI review of the Quests tab's data (Haiku readers, Sonnet judges, overrides keyed to the wiki revision) with scripts/community/quest-review.sh. Use after every wiki delta (new and changed quest pages), when the owner asks to review quests with AI, to pre-analyse an era (Kunark), to write or re-check an owner override, or to see which overrides can retire.
---

# The quest review

The checklist. Detail, file map and troubleshooting: `docs/community/agent/QUEST_REVIEW.md`.
Plan: `docs/community/plans/2026-12-01-quests.md`, Q4 revised (D9 to D18).

## Before

- Runs after every delta (owner, 2026-12-05): every new or changed in-era page is read (`pageChanged`:
  no stored review, or its revision moved), plus the pages another need signal names.
- The delta is merged and `npm run build:quest-pack` has run. Work on a branch off `main_community`.
- Cache only: zero wiki requests, no network. No script calls a model; you spawn the subagents.

## After a delta: the override re-check (owner, 2026-12-13)

The delta prints `quest-review.sh status` (offline); every override (AI, owner, log) whose page revision moved is named there.

1. AI overrides: `pageChanged` already sends them to a reader in the normal run below; the result retires or rewrites them.
2. Owner and log overrides: `prepare --recheck` (add `--era=` for Kunark) reads them again (a named `--pages` owner override is read too, even at its current revision). The normal run, judge and `finish` follow.
3. `finish` prints one line per page: `owner/log override read again, <page>: ... retired` or `... replaced by an AI override (reason; note)`. List each to the owner with its edit link and "still needed" or "retirable"; a flagged reading never replaces the owner override (it stands, read it again).

## Run it

```
bash scripts/community/quest-review.sh status                 # what is due, per signal and era
bash scripts/community/quest-review.sh prepare                # or --era=kunark --audit=0 to pre-analyse Kunark
```

1. `prepare` prints the batches, the input tokens and the next step. Tell the owner the token
   figure before a big first run.
2. Spawn one **Haiku** subagent (`model: haiku`) per batch in
   `scripts/sources/cache/quest-review/todo/BATCHES.json`, several at once within the session's
   size guideline, with `scripts/sources/quest-review/READER.md` and that batch's files (prompt
   in QUEST_REVIEW.md, "The loop"). Wait for all of them.
   Since 2026-12-14 a small run is spread one or a few pages to a batch (`READER_CAPS.spread` 8,
   `JUDGE_CAPS.spread` 6): spawn every batch at once.
3. `bash scripts/community/quest-review.sh compare`.
4. Spawn one **Sonnet** subagent (`model: sonnet`) per batch in
   `scripts/sources/cache/quest-review/judge/BATCHES.json` with `JUDGE.md`. None listed: skip.
   The spawn prompt names the batch and its files and adds nothing about the output's shape: JUDGE.md is
   the contract (2026-12-14: a prompt that said "write empty lists" wiped 59 say lines and cost a re-read).
5. `bash scripts/community/quest-review.sh finish` (collect, pack build, validate-data, the
   focused tests, the files to commit).
6. Commit by name with the data: `scripts/sources/quest-review/`,
   `docs/community/ai-usage/ledger.jsonl`, the three `quest*.json` pack files. Merge as usual.

## Flagged pages

- Malformed or missing output: the rules stand; the next `prepare` picks the page again. Retry
  once with `prepare --pages="<page>" --fresh` and one new reader, then leave it.
- A name rejected by validation (`not on the page`): an invention. Never hand-edit it in. Report it.
- `unresolved` (`not in our data`, or a count dropped): advisory, the override stands with the name
  as the page writes it. Pass the list to the owner: usually a Wiki Gaps row (a page our data lacks).
- A misspelling (`Seamus Felligan` for Shamus Felligan): the rules' spelling step settles the plain slips
  and the app shows the record (an NPC or zone by our name, an item by its card and sources); the rest are a reader's `spellings` claim, from the work file's `near`
  (READER.md). `npx tsx scripts/quest-unresolved.mts` ends with the likely misspellings and the
  `prepare --audit=0 --pages=...` line that reads their pages. A dropped claim (`not close by the
  spelling rule`) is listed like any `unresolved` line.

## After a change to the bar or the decide rules

`bash scripts/community/quest-review.sh redecide` once (no model; only changed decisions are written; a judged ruling
is carried across moved rules while its contradictions are its stored `ruled` ones), then `npm run build:quest-pack`,
`bash scripts/community/quest-review.sh loss` (must say lost 0, or the LOST lines go to the owner), and commit the
changed review files and the pack. The bar (QUEST_REVIEW.md "THE BAR"): an
AI override keeps its steps only on a SERIOUS difference; FACT only is field patches; MINOR only is `agrees`.

## After a change to `rulesHash`'s definition

`bash scripts/community/quest-review.sh rehash` once, commit the re-stamped review files; read the
pages it lists again with the `prepare --pages=...` line it prints. Never to paper over a rule change.

## Owner overrides and the log

- `bash scripts/community/quest-review.sh owner --page="<title>" --file=<json>` (shape in QUEST_REVIEW.md).
- Page moved: `prepare --recheck` reads it again under the override policy (below); `owner --page="<title>" --keep` only when the owner says it still holds.
- A log witness (`scripts/sources/cache/quest-review/witness/<pageid>.json`, from the later log
  export) goes to the judge; a reading resting on it is stored `by: "log"`.

## The override policy (owner, 2026-12-13)

> "generally we want to eventually fall back to not using ANY override and use the WIKI guides. The overrides are only in [case] the ai reviews find gross (large) issues, or things that are not parsing correctly from our parser."

- The default is no override: the app uses the wiki guide as the parser reads it.
- Keep or write an override only for a gross (large) difference or a parse failure. Say exactly which in its `note`.
- A stale owner override: read the page again (`prepare --recheck --pages="<title>"`, reader, `compare`, judge if listed, `finish`; no file to take out). No gross difference and no parse failure: leave it retired. Otherwise the AI override that results replaces it.
- A minor slip, a spelling or a wording is a wiki fix (`wikiFix`) or a parser rule, never an override.
- A page that contradicts itself: the newest edit wins (owner 2026-12-14: "well it's more like the newest edit wins..");
  the judge file's `newerLines` says which lines are newer (JUDGE.md rule 6); neither side newer: the Checklist. A walkthrough
  passage the owner rules out stays out of the Wiki guide by an owner override's `guideCuts` (QUEST_REVIEW.md).
- A parse failure the parser could read is reported with the page and its eqlwiki edit link, never covered by a silent override.
- Owner and log overrides are still never dropped silently: list each with "still needed" or "retirable" for the owner.

## Report to the owner

- The counts line, retired pages, the audit's error rate, the patterns worth a parser rule.
- Every live override: page, reason, note, its `unresolved` names, then its eqlwiki edit link on its
  own line ABOVE the `wikiFix` text and its `wikiFix (spelling)` lines (fix the page's spelling and the
  claim retires with the old revision). The owner's re-check list (owner or log overrides whose page moved).

## Never

- No model call from a script, no network, no wiki request.
- Never apply or hand-edit a stale override (another revision); never edit a review file by hand
  except an owner override the owner asked for.
- Never drop an owner or log override silently: list it for a re-check.
- Never skip it after a delta. Only if it cannot run does a release ship without it: a changed page
  then shows its rule-read version.
