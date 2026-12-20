# Gaps: Publish to wiki, with a review (2026-11-29)

Owner, 2026-11-29: "8 with the review" (item 8 of the wiki API review: let the player send a Gaps
page from the app instead of Copy and paste, with a review step). Requirements: `gaps-tab.md` and
`wiki-traffic.md`, rows of 2026-11-29. Wiki edit API rules: `agent/WIKI.md`, Links.

## The design

- Sign-in: the Bot password already saved for Loot to the wiki (Preferences; `wiki-observations.json`,
  read only, never written by Publish). Its own session, apart from the loot sender's. After
  `action=login`, `meta=userinfo&uiprop=rights|blockinfo`: no `edit` right asks for the grant
  "Edit existing pages", no `createpage` for "Create, edit, and move pages" (Special:BotPasswords
  names). Never the main password.
- Review, before anything is written: one GET reads the exact title (no `redirects`: a redirect page
  is read as itself and refused), its newest revision id, timestamp and text, `curtimestamp` as the
  `starttimestamp`, and a title search in the same request so a page under other capitals is found
  and refused rather than duplicated. The dialog shows the account, the page with a link, the summary,
  the diff (the whole text for a new page), one "I reviewed these changes" tick, then Publish.
- Publish: `createonly=1` for a new page; `nocreate=1` + `baserevid` + `starttimestamp` for an
  update (the wiki's API_Documentation, rev 201451); never both; `assert=user`, `assertuser`, CSRF
  token, `md5`. Never `basetimestamp` (dropped 2026-12-05): with it MediaWiki ignores a conflict
  with the same account's own later edit (paraminfo: "Self-conflicts are ignored"; ApiEditPage
  REL1_43 sets no edit time when `baserevid` is given), so a change the player made in the browser
  after the review would be overwritten.
  A review publishes once, only its own text, by the account that reviewed it, within 30 minutes.
  The text regenerated at the click must equal the reviewed draft (the log moves on).
- Stops, in words, never retried: editconflict, articleexists, missingtitle, protectedpage,
  permissiondenied, badtoken, assertuserfailed, captcha, ratelimited, blocked, filters.
- A lost answer after the POST (network, timeout, 5xx, 429): the page is read again; our text there
  is success with its revision, absent is "not published, review again", unreadable is "open the
  page before you try again".
- Every request in `wiki-requests.jsonl` as `wiki publish` (`wikiUsage.ts`), WIKI_UA, 1 s apart.

## Phases

| Phase | What | Status |
| --- | --- | --- |
| P1 | Create a missing page: item, spell, redirect rows, and Mobs/Merchants rows whose page is missing. Review dialog, sign-in with grant check, all guards. | built 2026-11-29, branch `gaps-publish`; not tried against the real wiki (zero requests in development) |
| P2 | Update a Mobs/Merchants page: only its EMPTY template fields filled (`gapPageMerge.ts mergeMobPage`, as Copy does), the rest word for word; description never written. Rows: Mobs, Merchants, their Add level / Add location rows. | built 2026-11-29 with P1 |
| P3 | Update other existing pages: item pages (forage, icon, recipe, dropsfrom field rows), quest pages (`gapQuestMerge.ts`), mob-page loot and faction lines (Drops, Factions), respawn, AA table rows. Each needs a field-level merge against the fresh text like P2's. | not built |
| P4 | Upload (images) and the Eye of Zomm style automatic drop-source edit. | not built; owner's call |

## What is built (P1 + P2)

- `src/shared/wikiPublish.ts`: `planPublish` (create, update or refuse with the reason), `lineDiff`,
  `foldDiff`, grant and refusal words.
- `src/main/wikiEdit/client.ts` (the one door to `action=edit`, pinned by `tests/wikiTraffic.test.mts`),
  `publish.ts` (sign-in, review ticket, publish, lost-answer re-read), `service.ts` (saved Bot password).
- `src/main/ipc/wikiPublish.ts`, `src/preload/wikiPublish.ts`, channels `wikiPublish:*`.
- `PublishDialog.tsx`; "Publish to wiki" in the Gaps details pane (not on the row icons).
- `src/main/dropObs/client.ts`: four helpers exported, no behaviour change.
- Tests: `tests/wikiPublish.test.mts` (fake fetch), `tests/wikiTraffic.test.mts` pin.
- 2026-12-07 (branch `wiki-signout`): the dialog shows the saved sign-in's state (`components/WikiSignInLine.tsx`: "Signed in as <bot>", "Saved, not signed in", "Nothing saved") with Sign out and Delete stored credentials. Both are the saved sign-in's (`dropObs:signOut`, `dropObs:forget`) and end this session and the loot sender's; the unused `wikiPublish:signOut` channel is gone. Delete is checked on disk by `state.ts saveSignInErased` (`tests/wikiSignOut.test.mts`).

## Left

- P3 and P4.
- Not seen on screen; not tried against the real wiki. The first real publish is the owner's.
- The loot sender and Publish pace themselves apart, so both busy at once can make two requests in
  one second.
- Item, spell and redirect rows refuse any page that exists, even a near-empty one.

## Questions for the owner

1. First real try: create one missing page you choose (default: a missing item from your Gaps list)?
2. Bot password grants: add "Edit existing pages" and "Create, edit, and move pages" to the same
   Bot password as loot (default), or a second Bot password just for publishing?
3. Edit summary: "New page from in-game observations, via EQ Legends Companion" and "Filled empty
   fields (level) from in-game observations, via EQ Legends Companion". Keep, or let the player type
   one?
4. P3 order: item field rows first (forage, dropsfrom), then quests (default)?
5. Should Publish also sit on the row icons, or stay in the details pane only (default)?
