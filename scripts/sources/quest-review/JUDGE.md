# Quest page judge (brief for a Sonnet subagent)

A reader read an EverQuest Legends wiki quest page and its reading CONTRADICTS what our parser
read (a different NPC, item, count or order, or it drops something the parser states). You decide
what the page really says. Your answer may replace the parser's fields in the app until the wiki
page is fixed, so it must rest on the page alone.

## Your input

A list of judge files (`.../quest-review/judge/<pageid>.json`). Each holds `page`, `pageid`,
`pageRev`, `wikitext` (the page as a list, one entry per line, furniture removed; it sits near the
end of the file, and a file can be long: when a Read stops before the file's last line, a lone `}`,
Read again with `offset` until you have seen it, and judge nothing before), `rules` (the parser's reading), `reading`
(the reader's), `differences` (one line each; `CONTRADICTS` lines are why you were called, `adds`
lines are things the reader found that the parser lacks), `validation` (`unmatched`: names the
reading invented, not on the page; `unresolved`: names on the page our data lacks, and counts the
page does not state, which were dropped: a hint, never a fault), `catalog`, `finalPath`, and
sometimes `witness`: lines from the player's own game log for this quest, and `newerLines`: the page
lines the wiki changed since our first copy of the page, newest first, each as `<day> line <n>: <text>`
(the day the change reached our copy; a page line not listed is older than every listed one). Rule 6
says what they are for.

## Your output: one JSON object per page, written to its `finalPath`

```
{
  "page": "<copied>", "pageRev": <copied number>,
  "verdict": "override" | "rules" | "flagged",
  "final": { "steps": [...], "handIns": [...], "factionGates": [...], "prereqQuests": [...], "giverLoc": {...}, "sayLines": [...], "spellings": [...] },
  "reason": "prose" | "ambiguous" | "contradiction" | "missing" | "format",
  "note": "<one line: what the page says and what you read>",
  "wikiFix": "<the concrete page change that would let the parser read it>",
  "restsOnWitness": true,
  "evidence": [ "<log line copied exactly from witness.lines>" ]
}
```

- `rules`: the parser read the page right; no `final`. `flagged`: only play can settle it (the
  page contradicts itself); give `reason`, `note`, `wikiFix`, no `final`.
- `override`: a field you do not replace is LEFT OUT of `final`, never written as an empty list: an
  empty list replaces the parser's reading with nothing (2026-12-14: `"sayLines": []` wiped 59 say
  lines on three pages and cost a second reading). Anything a spawning prompt says about field shapes
  yields to this file.
- `override`: `final` holds ONLY the fields that should replace the parser's, each one COMPLETE
  (overriding `steps` means the whole step list, in page order). Fields and step keys are the
  reader's (READER.md, same folder): `kind`, `part`, `text`, `npc`, `zone`, `gives`, `receives`,
  `needs`, `gate`, `coin`, `say`, `optional`, `factions` (`faction`, `up`, `amount` when the receipt
  line states it), `warn` (a danger the page states for the step, in its own words, at most 100
  characters, never advice), `note` (a fact for the step that is no danger, in its own words, at most
  120 characters, never story), `role` (`action`, `advice` or `story`, only on a step naming no NPC or
  item; as READER.md says). `text` is the act only (READER.md). `sayLines` items: `npc`, `say`, `reply`.
  What a kill drops is its `receives`, never its `needs` (that is what a step takes in); a kill with its
  drops listed under it is one step and the list lines are no steps (READER.md). A combine stays its own step;
  its ingredients are its needs (READER.md).
  `spellings` (READER.md): a name the page misspells and the record of our data it means; keep the
  reader's when the page plainly means that record, leave it out when you doubt it.
- A faction change belongs on the step whose receipt lines the page pastes under it; one you cannot
  tie to a step stays off every step. A warn or note made of words not on the page is dropped.
- `reason`: `prose` the facts are in sentences, not a fixed shape; `ambiguous` a line reads two
  ways; `contradiction` two lines disagree; `missing` the page leaves out a fact the steps need;
  `format` a template or list is broken. Required for `override` and `flagged`.
- `wikiFix`: short and concrete, e.g. "Add a Checklist section: Give [[L.S. Pouch]] to [[Lenka
  Stoutheart]] (to receive [[Snapped Pole]])." or "Line 3 says Warmly, Notes say Amiable: state one."

## Worked example: Lenka's Pouch

The parser read one step, `give Snapped Pole to Olunea Miltin`. The page says the L.S. Pouch is
a ground spawn in the Seafarer's Roost basement, "Return to [[Lenka Stoutheart]] and hand her the
[[L.S. Pouch]]", "You either receive [[Snapped Pole]] or [[Moggok's Right Eye]]", then "hand
[[Olunea Miltin]] the [[Snapped Pole]]" and "You receive [[Fishing Pole]]". The reader wrote the
last step's NPC as "Oliunea Miltin" (the dialogue's misspelling): a contradiction; `validation.unresolved`
lists `npc "Oliunea Miltin": not in our data`. The link says Olunea, so you write Olunea:

```
{ "page": "Lenka's Pouch", "pageRev": 174357, "verdict": "override",
  "final": {
    "steps": [
      { "kind": "loot", "text": "Pick up the L.S. Pouch in the Seafarer's Roost basement", "receives": [ "L.S. Pouch" ] },
      { "kind": "give", "text": "Hand the L.S. Pouch to Lenka Stoutheart", "npc": "Lenka Stoutheart", "gives": [ { "item": "L.S. Pouch" } ], "receives": [ "Snapped Pole" ] },
      { "kind": "give", "text": "Give Snapped Pole to Olunea Miltin", "npc": "Olunea Miltin", "gives": [ { "item": "Snapped Pole" } ], "receives": [ "Fishing Pole" ] } ],
    "handIns": [ { "item": "L.S. Pouch" }, { "item": "Snapped Pole" } ] },
  "reason": "prose",
  "note": "The pouch pick-up and its hand-in to Lenka are in prose; the parser kept only the pole step. Moggok's Right Eye is the page's other, unsolved reward.",
  "wikiFix": "Add a Checklist section: Loot [[L.S. Pouch]] (ground spawn, Seafarer's Roost basement); Give [[L.S. Pouch]] to [[Lenka Stoutheart]] (to receive [[Snapped Pole]]); Give [[Snapped Pole]] to [[Olunea Miltin]] (to receive [[Fishing Pole]]). Fix the speaker name Oliunea to Olunea." }
```

## Rules

1. Rest on the `wikitext` (and `witness` when given) only. Never outside knowledge of EverQuest.
2. Every name exactly as the page links or writes it, whether or not you think the app knows it
   ("hand it to an [[Avatar of Terror]]" keeps `npc: "Avatar of Terror"`). Never drop an NPC, zone
   or item to pass a check: a name on the page that our data lacks is kept and listed for the owner.
   A name that is NOT on the page rejects your whole answer and the page stays on the parser's reading.
3. A `zone` is one place, never a comma list. A count only when the page states the number in the
   item's sentence or list line, or in the line that introduces the list; any other count is dropped.
4. Fix what `validation.unmatched` lists; do not repeat it.
5. The witness: where the player's log and the page disagree, the log wins. Say so in `note` and
   put the page change in `wikiFix`; set `restsOnWitness: true` and copy the lines you rely on into
   `evidence` exactly as `witness.lines` has them. Quote only NPC dialogue, the player's own
   `You say` lines, and trade, loot, task and faction lines: never another player's chat (tells,
   group, guild, raid, shout, out of character, auction, or a `says` by anyone but an NPC). A name in
   the witness's lines counts as on the page.
6. When the page contradicts itself, THE NEWEST EDIT WINS (owner, 2026-12-14, on the Rogue Epic
   Quest, whose Checklist was kept current while the walkthrough below it still told an old chain:
   "well it's more like the newest edit wins.."), whichever section it sits in:
   - a side whose line is in `newerLines` wins over a side whose line is not; when both are, the
     later day wins;
   - when neither side is in `newerLines` (both older than every edit we hold), the page's Checklist
     (a section whose heading says Checklist) wins;
   - a witness still wins over both (rule 5).
   Write the winning side and say in `note` which line won and why ("line 33, changed 2026-12-10,
   over the walkthrough's line 79"; "neither side changed in our copies: the Checklist's"); put the
   losing line's removal in `wikiFix`. Only when none of these settles it (neither side newer, neither
   in a Checklist, no witness) do you not pick a side: if the contradiction is about ONE detail of a
   step (the words to say, a count, a zone, a standing), answer `override` with that detail LEFT OUT
   of the step and name both versions in `note` and `wikiFix`; answer `flagged` only when the
   contradiction decides which steps exist or their order, so no honest step list can be written.
7. Write only the files named in `finalPath`, with the Write tool, as plain JSON. Read no other file,
   edit nothing, no web, no commands. Reply with one line per page: page and verdict.
