# perf-tab-switch: what was asked for

Every request this feature has taken, newest at the bottom. Read it before changing the feature;
nothing listed here is removed or narrowed without the owner's word (RULES.md, rule 19).

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-10-20 | owner | "the entire app takes 500ms or more whenever i click on a new tab"; "look for other ways to improve performance and efficiency". | built (date formatters cached; Loot's notable-item lookups committed together; memoized rows on Loot, Buffs and the Maps mob pane: Loot 576 to 82 ms, Overview 463 to 66 ms a repeat visit) |
| 2026-12-06 | owner ("proven bugs get fixed", on the version benchmark) | The first visit of a tab costs about 300 ms more since 0.1.64 (Combat 52 to 355 ms, Skills 20 to 333 ms): fix it, keep the lazy loading that helps launch, and launch to the Overview must not get slower. | built on branch `perf-fixes-1206`: every lazy tab's chunk is fetched at idle once the engine is up, and a loaded chunk renders without a Suspense fallback (`lazyView`, BRANCH_NOTES "Lazy tabs"). perfTour on the owner's data, trunk against the branch: Combat 351 to 46 ms, Skills 334 to 24, Alerts 351 to 45, Loot 380 to 177, Gear 630 to 320, Sky 420 to 135, Quests 405 to 104; all first visits 14.5 to 5.5 s; second visits unchanged. Launch to Overview ready 13.0-13.4 s to 2.0-2.3 s. |
