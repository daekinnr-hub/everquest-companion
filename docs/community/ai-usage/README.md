# AI usage ledger

`ledger.jsonl`: one line per run of a data-build step that used AI subagents, committed with the
data it produced. Today the only such step is the quest review (`docs/community/agent/QUEST_REVIEW.md`,
plan `docs/community/plans/2026-12-01-quests.md`, Q4 revised). No script and no part of the app
calls a model: the agent running the refresh spawns the subagents; the scripts write this line.

A quest-review line (written by `bash scripts/community/quest-review.sh collect` or `finish`):

- `date`, `kind: "quest-review"`, `models` (the subagent models used: `haiku`, `sonnet`).
- `started` (when `prepare` opened the run) and `ended` (when `collect` wrote the line), ISO times in
  UTC, since 2026-12-15; earlier lines have only `date`.
- `pages` read, `agreed`, `overrides` (`direct`: additive, no judge; `judged`: sent to Sonnet),
  `retired`, `flagged`, `stamps` (signal-free pages stamped with no model).
- `byEra`: the same counts per review era (classic, nektropos, kunark).
- `signals`: how many pages each need signal selected.
- `audit`: signal-free pages read on purpose, how many the rules got wrong, the shuffle seed.
- `budget`: work files, bytes and rough input tokens (4 bytes a token), trimmed against whole pages.

Wiki requests are a different ledger: `docs/community/wiki-usage/`.
