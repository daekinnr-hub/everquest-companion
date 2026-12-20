# loot-epic-items: what was asked for

Every request this feature has taken, newest at the bottom. Read it before changing the feature;
nothing listed here is removed or narrowed without the owner's word (RULES.md, rule 19).

The Loot tab's epic chip and "Only epic items" chip: which looted (or held) items an epic takes, and
which epic. Related: the epic keep list in quests.md (2026-12-04), whose warnings speak for the keep
choice; this chip is identification and reads the whole list.

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-12-09 | a player (Null, Discord), brought to us by the owner as "New feature request" (owner: "I'll have to add that ... this would also be nice") | "in the Loot window - I'd like to be able to just, at a glance, see there what items I looted are part of an epic (and which epic). That way I can loot everything, and worry about sorting it afterwards, and not worry about throwing out epic items" | built (`loot-epic-chip`): every Loot row (flat ledger, grouped, owned-only tail) whose item an epic takes shows a green chip with the epic's name ("Magician Epic"; "+N" when more epics take it); its hover lists each epic and how many it needs; it stands in for the plain `quest` chip (features/loot/KnowledgeBadge.tsx). The source is the WHOLE epic list (shared/quests/questEpicKeep.ts `epicOwnersIndex`, the item warning's keys and the pack's page alias, so `Head of Sir Edwin Motte` is the Necromancer epic's Head), not the keep choice or the plan. A toolbar switch "Only epic items" beside "Only Plane of Sky items" filters all three tables and is remembered like that switch (LootChrome.tsx `useLootKindSwitches`). The Loot tab now loads the quest data once per session to know the epics (the same store the Quests tab and the item warning read); until it lands no chip shows and the switch shows nothing |
