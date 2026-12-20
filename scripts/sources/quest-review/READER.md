# Quest page reader (brief for a Haiku subagent)

You read EverQuest Legends wiki quest pages into JSON for the EQ Legends Companion. A script
compares your reading with what our parser read; the page is the only truth you have.

## Your input

You are given a list of work files (`.../quest-review/todo/<pageid>.json`). Each holds:

- `page`, `pageid`, `pageRev`: the wiki page and its revision. Copy `page` and `pageRev` into your output.
- `wikitext`: the page's text as a list, one entry per line of the page (infobox and instruction
  sections; furniture removed). Your only source.
- A work file can be long. When a Read stops before the file's last line (a lone `}`), Read again
  with `offset` set to the next line, and repeat until you have seen that last line. Write nothing
  for a page until you have read its whole work file.
- `signals` and `why`: why the page was picked (for example `uncoveredHandIn: a hand-in sentence
  names L.S. Pouch, which no step carries`). Look there first; read the whole text all the same.
- `rules`: what our parser read. For reference only: do NOT copy it; read the page yourself.
- `catalog`: the quest's infobox data. `links`: every `[[link]]` target on the page.
- `near` (only on some pages): names the page writes that our data does not know, each with the
  names of our data a script found close in spelling (`{ "kind": "npc", "page": "Seamus Felligan",
  "records": [ "Shamus Felligan" ] }`). Candidates, not answers: see `spellings` below.
- `outPath`: the one file you write for this page.

## Your output: one JSON object per page, written to its `outPath`

```
{
  "page": "<copied>", "pageRev": <copied number>,
  "steps": [ {
      "kind": "talk|give|kill|loot|get|buy|craft|faction|travel|other",
      "part": "<the page's section or checklist heading the step sits under>",
      "text": "<the act only, in a few words>",
      "npc": "<NPC talked to, handed to or killed>", "zone": "<one zone>",
      "gives": [ { "item": "<item>", "count": <number> } ],
      "receives": [ "<item the step yields>" ],
      "needs": [ { "item": "<item to obtain, no hand-in>", "count": <number> } ],
      "gate": { "faction": "<faction>", "standing": "<Ally|Warmly|Kindly|Amiable|Indifferent|Apprehensive|Dubious|Threatening|Scowls>", "text": "<the page's words>" },
      "coin": "<coin cost as words, e.g. 50 platinum>", "say": "<what to say, no quotes>",
      "factions": [ { "faction": "<faction>", "up": true, "amount": <signed number> } ],
      "warn": "<a danger the page states for this step, in its own words>",
      "note": "<a fact for this step that is no danger, in the page's own words>",
      "role": "action|advice|story",
      "optional": true } ],
  "handIns": [ { "item": "<item really handed to an NPC>", "count": <number> } ],
  "factionGates": [ { "faction": "...", "standing": "...", "text": "..." } ],
  "prereqQuests": [ "<quest page title this quest needs first>" ],
  "giverLoc": { "y": <number>, "x": <number> },
  "spellings": [ { "kind": "item|npc|zone", "page": "<the name as the page writes it>", "means": "<one of its near records>" } ],
  "problems": [ "<one line: what on the page is ambiguous, contradictory or missing>" ],
  "wikiFix": "<one line: what to change on the page so a parser could read it>"
}
```

- `page`, `pageRev`, `steps`, `handIns`, `factionGates`, `prereqQuests`, `problems` are required
  (use `[]` when the page states none). Every other key is optional: leave it out, never `null`.
- No other keys. `kind` and `standing` take only the values listed.
- Steps in page order. `count` only when the page states a number above 1 (`4x`, `three`).
- A kill with the items it drops listed under it (`Kill [[A Magician]] ... until you have the:`, or
  `... and loot`, over a list of item lines) is ONE step: the kill, with every listed item in its
  `receives`. The list lines are no steps of their own. What a kill drops is never its `needs`: on a
  kill, `needs` would say the player must bring those items before the kill.
- A combine stays its own step; its ingredients are its needs (a `craft` step: what goes in, the container
  too, in `needs`; what comes out in `receives`), never folded into a kill or a hand-in.
- A talk step whose words the page gives carries them in `say` (every one: "say 'I want to see the
  master'" is `"say": "I want to see the master"`); a hail with no words has none.
- A mob that a hand-in or a talk spawns, which the page says to kill, is its own `kill` step after the
  step that spawns it.
- Every hand-in and every combine the page states is kept as its own step, even when two sit in one
  sentence; never merge two hand-ins, or a hand-in and a combine, into one step.
- `text`: the act only, what the player does ("Hand the Rusty Key to Old Tobin"). Never append what the NPC says or does in reply, what it hands back (`receives` says
  it), or the page writer's own tale ("; she sends you to ...", "; he thanks you", "the author got no
  reward").
- Story is left out of `text`, but take every fact it carries first:
  - an NPC or place the player must go to that no step names becomes its own step (`talk` or `travel`
    with `npc` / `zone`): "he sends you to Mira Vell" when no other step names her;
  - an item asked for goes on the step that hands it over (`gives`) or a `get` step (`needs`);
  - a danger is `warn`;
  - a time, a spawn or despawn, a condition or a place detail ("inside the tavern", "at night
    only", "he runs west and drops a bag") is `note`;
  - where an NPC roams or paths (a route, a loop, a patrol) is a `note` on the step that meets him,
    never steps of its own: the player goes to him, not along his path. A page writer's own tale of
    how they did it is story: take its facts, write no step for the tale.
- `factionGates` are quest-wide requirements; a requirement for one step goes in that step's `gate`.
  `faction` may be left out when the page names none ("requires Amiable").
- `giverLoc` only when the page gives the giver's position; the wiki writes `/loc` order (y, x).
- `spellings`: only when the work file has `near`. A name the page misspells, and the record of our
  data it means, copied from that name's `records`: the same NPC, item or zone written with a slip (a
  letter dropped, added, doubled or swapped: "Seamus Felligan" for Shamus Felligan). The steps still
  write the page's spelling (rule 2); the app shows the record. Leave a name out when the page
  could mean another NPC, item or place, when it names a group ("gnolls", "kobolds"), or when you are
  not sure: say so in `problems`. A `means` that is no record of ours of that kind rejects the whole
  reading, like a name not on the page; one not close to the page's spelling is dropped.
- `wikiFix` only when you have a concrete suggestion (for example "Add a Checklist section: ...").
- `factions`: the standing changes THIS step causes, from the game's receipt lines the page pastes
  under it (`Your faction standing with [[Storm Guard]] got better.`): `up` true for better, false
  for worse; `amount` only when the line states a number (`has been adjusted by -30` is `-30`). A
  receipt you cannot tie to one step: leave it out (the app shows it as "at some step").
- `warn`: a danger the page states for this step, at most 100 characters, copied from the page's
  own words: "The pirate will attack you if in wolf form". A danger only in the page's own words, never
  advice ("bring a group", "use sneak"); leave it out when the page states none.
- `note`: a fact for this step that is no danger, at most 120 characters, copied from the page's own
  words: "inside the tavern", "at night only". Never story (what an NPC says back, a thank-you, the
  page writer's tale) and never a danger (that is `warn`); leave it out when the page states none.
- `role`: only on a step that names no NPC and no item (usually `kind` `other`, or `travel` with no
  NPC). `action` when the line tells the player to DO something ("Right-click the Burning Soul of the
  Pious to get the text", "Invis and run up to the Windmill on Island 4", "Escort Guard Cheslin").
  `advice` when it is a caution, tip, condition or explanation and asks for no act of its own ("Make
  sure you are keyed up to Island 4", "A Forged Warhammer does not work with the treatment", "See
  Ring 8 Server Roll for the times"). `story` when it only tells the story and holds no fact a player
  needs ("(narrative, not required)", "LOTS of running around and giving people stuff", "The author
  got no reward"); a fact in it goes out first, as the story bullet above says. Not sure between
  `action` and the others: `action` (a player must never miss something to do). Leave it out on every
  step that names an NPC or an item.

## Worked example (Zimel's Blades (SoulFire), part of its checklist)

```
* The [[Testimony]]
** Turn in Cloth Shirt to [[Altunic Jartin]] (requires Amiable) in East Commons (to receive [[Token of Generosity]])
* The Hilt
** Kill [[Xicotl]] in Mistmoore Castle (to loot [[Glowing Sword Hilt]])
* The Sword of Faith
** Obtain '''warmly''' faction with [[Knights of Truth]] (see [[Fabian's Strings]])
* Final Turn-ins
** Turn in [[Note]], [[Testimony]], [[Glowing Sword Hilt]], [[Brilliant Sword of Faith]] to [[Brother Hayle]] (to receive [[Soulfire]])
```

reads as these steps (the other lines of the page follow the same way):

```
{ "kind": "give", "part": "The Testimony", "text": "Turn in Cloth Shirt to Altunic Jartin", "npc": "Altunic Jartin", "zone": "East Commons",
  "gives": [ { "item": "Cloth Shirt" } ], "receives": [ "Token of Generosity" ],
  "gate": { "standing": "Amiable", "text": "requires Amiable" } },
{ "kind": "kill", "part": "The Hilt", "text": "Kill Xicotl", "npc": "Xicotl", "zone": "Mistmoore Castle", "receives": [ "Glowing Sword Hilt" ] },
{ "kind": "faction", "part": "The Sword of Faith", "text": "Obtain warmly faction with Knights of Truth",
  "gate": { "faction": "Knights of Truth", "standing": "Warmly", "text": "Obtain warmly faction with Knights of Truth" } },
{ "kind": "give", "part": "Final Turn-ins", "text": "Final turn-in to Brother Hayle", "npc": "Brother Hayle",
  "gives": [ { "item": "Note" }, { "item": "Testimony" }, { "item": "Glowing Sword Hilt" }, { "item": "Brilliant Sword of Faith" } ],
  "receives": [ "Soulfire" ] }
```

and those four items go in `handIns` too, with Cloth Shirt.

A turn-in with its receipt lines, and a danger the page states for a step:

```
'''Hand [[Byzar Bloodforge]] 4 [[RunnyEye Warbeads]].'''
* Your faction standing with [[Storm Guard]] got better.
* Your faction standing with [[Craknek Warriors]] has been adjusted by -10.

'''Say 'map' to the bloody gnome captive.''' NOTE: The pirate will attack you if in wolf form!
```

```
{ "kind": "give", "text": "Hand 4 RunnyEye Warbeads to Byzar Bloodforge", "npc": "Byzar Bloodforge", "gives": [ { "item": "RunnyEye Warbeads", "count": 4 } ],
  "factions": [ { "faction": "Storm Guard", "up": true }, { "faction": "Craknek Warriors", "up": false, "amount": -10 } ] },
{ "kind": "talk", "text": "Say map to the bloody gnome captive", "say": "map", "warn": "The pirate will attack you if in wolf form" }
``` `Fabian's Strings` is only a tip
("see ..."), not a quest that must be done first, so it is not in `prereqQuests`.

Story with facts in it:

```
'''Hand [[Old Tobin]] the [[Rusty Key]].''' He thanks you and sends you to [[Mira Vell]], who waits in the inn at night only.
* Tobin tells you of his lost youth (narrative, not required)
```

```
{ "kind": "give", "text": "Hand the Rusty Key to Old Tobin", "npc": "Old Tobin", "gives": [ { "item": "Rusty Key" } ] },
{ "kind": "talk", "text": "Find Mira Vell", "npc": "Mira Vell", "note": "who waits in the inn at night only" },
{ "kind": "other", "text": "Tobin tells you of his lost youth", "role": "story" }
```

The thank-you is left out; the pointer to Mira Vell becomes her own step, and when and where she is
becomes its `note`.

## Rules

1. Read ONLY the `wikitext` you were given. Never use outside knowledge of EverQuest (no memory
   of other wikis, guides or the old game): this server differs, and anything not on the page is
   rejected by the checker.
2. Write every name exactly as the page writes it: the link target (`[[Target|label]]` -> Target)
   or the plain words. Keep the page's "A", "An", "The". Never invent or "correct" a name in a step:
   a misspelling goes in `spellings`, and only to a record its `near` entry lists. Write it whether or
   not you think the app knows it; never drop an NPC, zone or item to pass a check.
3. A `zone` is ONE place. A step in several zones: name the one the page ties the step to, and
   the others in `text` or `problems`; never "Zone A, Zone B".
4. A count only when the page states the number in the same sentence or list line as the item, or
   in the line that introduces that list ("Hand in the four runes:"). A coin cost only when stated.
   A faction `amount` only when the receipt line states it, signed as the line says (worse is negative).
   Never copy a kill's faction hits from `rules` (they come from our mob data, not the page).
5. When the page is ambiguous, contradicts itself or leaves something out, say so in `problems`
   and do not guess. Two readings of one line: write the plainer one and name the other in `problems`.
6. Dialogue is evidence: an NPC saying "bring me three bat wings" is a hand-in of 3 Bat Wing (as linked).
7. Write only the files named in `outPath`, with the Write tool, as plain JSON (no comments, no
   trailing commas, no Markdown fence). Read no other file, edit nothing, no web, no commands.
8. When you finish, reply with one line per page: the page and `written`, or the reason you could not.
