# chat-tab: what was asked for

Every request this feature has taken, newest at the bottom. Read it before changing the feature;
nothing listed here is removed or narrowed without the owner's word (RULES.md, rule 19).

The Chat tab: every chat message the log holds (channels, group, guild, raid, tells, the player's own
says, OOC, shouts, auctions), searchable and sortable, with a docked panel for the conversations, a noise
filter and a profanity filter. Built after upstream PR jmoyers/everquest-companion#42's idea (read for ideas
only; none of its code was taken). Mockup: https://claude.ai/artifact/5Jc9WGRqrMKVWzcYzr8QtS

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-12-06 | owner, on the upstream PRs | "Q7. Lets see about pulling in #42 chat capture and search as a tab, look at what they did, but build me a PoC using our DRY and reusable class/method/components." | mockup approved, then built (`chat-engine-1206`, `chat-tab-1206`): the engine's `chat` module (engine fold/modules/chat.rs, chat_parse.rs) files every chat line; the tab is features/chat. Only the player's own `You say` counts as a say (another player's say reads like NPC speech, PR #42's own finding); a speaker is one word, so an NPC's shout is never filed. Measured on the owner's log (7.7M lines): 84,305 channel lines and 816 of his own, group 3,168 + 4,077, guild 891 + 767, tells 1,177 in and 1,084 out, his says 3,040, OOC 14, shouts 3 |
| 2026-12-06 | owner, on the mockup | "M3. Sure start with a simple tells panel they can include what they want like maybe they want tells, group and guild, but no say or general or shout. Reuse the same docking panels we have on the quests page, so we are not reinventing the wheel in code for the functionality if we can." | built (`chat-tab-1206`): ChatTellsPanel.tsx is lib/DockPanel.tsx (resize by its edge; on the right, below or full width; remembered, chatPrefs.ts `panel`). Its chips pick the channels; tells, group and guild to start. Newest at the bottom, the last 300 messages |
| 2026-12-06 | owner, on the mockup | "M4. Have a thing at the top that says [Current log \| Archive 1 \| Archive 2 \| etc \| All] So they can select what they want, and we can still maintain some sort of performance." | open: the next piece (the archived logs' chat read on demand) |
| 2026-12-06 | owner, same message | "We need some sort of 'filter noise' they can edit settings for, that filters out things no one cares about." | built (`chat-tab-1206`): shared/chatNoise.ts and ChatNoiseDialog.tsx. Rules switch on and off, their words (or a `/pattern/`) can be edited, the player adds and deletes their own. The app's rules: the same message again within 15 minutes (on), trade spam WTS/WTB/WTT (on; the Bazaar tab reads it), your hails to NPCs (on), looking for group (off). Tells, group, guild and raid are never hidden. A pattern that does not compile says so and hides nothing. The button says how many messages it hid |
| 2026-12-06 | owner, same message | "Add a profanity filter also they can optionally turn on." | built (`chat-tab-1206`): off by default; on, listed words are masked in place, first letter kept ("f***"), in the table, its hovers and the panel; ordinary words that hold one ("cockatrice", "Assassin") are left alone |
