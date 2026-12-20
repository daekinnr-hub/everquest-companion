# find-in-page: what was asked for

Every request this feature has taken, newest at the bottom. Read it before changing the feature;
nothing listed here is removed or narrowed without the owner's word (RULES.md, rule 19).

Ctrl+F in the app window: a find bar that searches the text on screen (`components/FindBar.tsx`, the pure
rules in `lib/findInPage.ts`). The game overlays do not get it.

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-12-09 | owner | "can we add a find feature CTRL+F to let people search for text on the page, I was on the quest page and wanted to find a quest step but can't search" | built (`find-in-page`), not yet seen on screen: Ctrl+F (Cmd+F on a Mac) opens a bar at the top right with the box, "n of m", previous, next and close; Enter / Shift+Enter and F3 / Shift+F3 step, Esc closes and clears. Matches are painted with the CSS Custom Highlight API (no DOM change) over the rendered text only, outside the bar; case-insensitive; the scan stops at 1000 hits ("1000+"). It re-runs on a short pause after typing and when the page changes under it (tab switch, a quest opened, a live table). Not `webContents.findInPage`: that matches the find box's own text and moves focus off the box. Limit, the same as a browser's find: text not drawn is not found, so a folded card (the quest page's fact panels), a sub-quest not expanded in the steps, a node's side panel not opened, or rows a table has not drawn are skipped. On a quest page every step line the "What to do" section shows (graph or list view) is drawn, so it is found. |
