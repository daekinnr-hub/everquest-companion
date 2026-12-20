// useGapsData — everything the Gaps tab reads, joined once: the engine's rows, the derived domains
// (factions, drops, images) checked against the catalog here, and what the page builders need beside
// them (the wiki's zone spellings, which names are catalog mobs, the data's date).
//
// KEPT ACROSS REMOUNTS (perf audit, 2026-10-20: each Gaps visit 400–500 ms, as one long task):
// GapsView remounts on every tab switch and a `useMemo` starts empty on a mount, so each visit
// re-derived everything. The derivation now sits behind module-level one-entry caches keyed by its
// inputs' identities (gapDerive.ts `lastGapsSnap`, gapMemo.ts `memoLast`); useModule hands back the
// same object until a module changes, so a revisit with nothing new costs a key compare. That is
// why every `?? []` / `?? {}` below falls back to a module constant, never a fresh literal.

import { useDeferredValue, useMemo } from 'react'
import type { GapDomain, GapRow, GapsSnap } from '@shared/gaps'
import { outsideWindow } from '@shared/gapsDaysHidden'
import type { GapEditMap } from '@shared/gapEdits'
import { GAPS_MODULE_ID } from '@shared/gaps'
import { localDayOfIso } from '@shared/localDay'
import type { ConsiderSnap, LootSnap } from '@shared/types'
import { killIndex, type KillMap, type KillsSnap } from '@shared/kills'
import { lootedItemNames, type DropAliases, type DropGroups, type ItemMobs } from '@shared/gapDrops'
import { lastGapsSnap, type GapsWiki } from '@shared/gapDerive'
import { learnedOf, type LearnedEvidence } from '@shared/respawnLearn'
import { memoLast, perObject } from '@shared/gapMemo'
import { questZoneCheck, withoutForeignQuests, type QuestElsewhere } from '@shared/gapQuestZones'
import { catalogNameTest, commonLootNames, sellersOf, vendorFinder } from '@shared/gapMobPage'
import { catalogZoneCounts, wikiZoneNamer } from '@shared/gapWikiZone'
import type { PageExtras, ZoneNamer } from '@shared/wikiPage'
import dropGroupsJson from '../../data/eqlegends/dropGroups.json'
import mobsJson from '../../data/eqlegends/mobs.json'
import questsJson from '../../data/eqlegends/quests.json'
import { questCatalogFinder, questTitleKey, withQuestPages, type QuestCatalogEntry, type QuestJournalFacts } from '@shared/gapQuests'
import { MOB_CATALOG } from '../mobs/mobSearch'
import { gapsSince, joinCharacters, otherInputs, ownSince, type CharacterGaps, type JoinedGaps, type OwnGaps } from '@shared/gapsAllCharacters'
import { useHeldModule } from '../../lib/useModule'
import { useItemMobs } from '../../lib/gapItemMobs'
import { useThrottled } from '../../lib/useThrottled'
import { questJournalNow, useQuestJournals } from './itemShotsStore'
import { useItemForage } from '../../lib/gapItemForage'
import { forageProofNames } from '@shared/gapForage'
import { mobPageFinder } from '@shared/mobPageTitle'
import { catalogStates } from '@shared/gapMerchantDescription'
import { useQuestLivePages } from '../../lib/questLivePages'
import { questNameClash, withForcedQuests, withQuestLinks, type ForcedQuestMap, type QuestNameClash, type TalkSnap, type TalkVisit } from '@shared/gapForcedQuests'
import type { QuestThread } from '@shared/gapQuestThreads'
import { popupLinksOfRows } from '@shared/questPopup'
import { withZoneRedirects } from '@shared/gapZoneRedirects'
import { withNpcGifts } from '@shared/gapNpcGifts'
import { withQuestGifts, type QuestGiftIndex } from '@shared/gapQuestGifts'
import { givenProofNames, withGiftUpdates } from '@shared/gapGiftUpdates'
import { zoneKey } from '@shared/zones'
import { useForcedQuests, type ForcedQuests } from './useForcedQuests'
import { useQuestGifts } from './useQuestGifts'
import type { ForcedScope } from './ForcedQuests'
import { useEditedSnap, useGapEdits } from './gapEditsStore'

/** Each drop group's members, and the drop-list links that redirect to an item (scrape-drop-groups.ts). */
const DROPS = dropGroupsJson as { groups: DropGroups; aliases?: DropAliases }
/** The wiki data's LOCAL date, `2026-10-19`: the chips' tooltips and the tab's caption say it. */
export const GAPS_DATA_DATE = localDayOfIso((mobsJson as { scrapedAt?: string }).scrapedAt)
/** When the wiki data was scraped, to the second: a Done mark made before it clears (keptDoneMarks). */
export const GAPS_DATA_STAMP = (mobsJson as { scrapedAt?: string }).scrapedAt ?? ''

// THE CATALOG FOLDS ARE LAZY (the 2026-11-06 renderer pass). Each of these walks the 5.4 MB mob
// catalog once per session; as module constants they all ran at the chunk's import, before the
// first row could be derived, and every importer of this module (the details panel, the zone
// links, the ready check) paid for all of them whether or not its reader needed any. Each fold now
// runs on its first read (`??=`), and `PAGE_EXTRAS` reads them through getters, so a surface that
// asks for the zone namer alone folds the zone counts alone. The answers are the same objects for
// the session, which is what the caches keyed on them need.
let zoneCounts: ReturnType<typeof catalogZoneCounts> | undefined
const zoneCountsOf = (): ReturnType<typeof catalogZoneCounts> => (zoneCounts ??= catalogZoneCounts(MOB_CATALOG))
let zoneName: ZoneNamer | undefined
const zoneNameOf = (): ZoneNamer => (zoneName ??= wikiZoneNamer(zoneCountsOf()))
/** The zone spellings the mob catalog links: a page by that name exists, so no redirect is offered (gapZoneRedirects.ts). */
let catalogZones: ReadonlySet<string> | undefined
const catalogZonesOf = (): ReadonlySet<string> => (catalogZones ??= new Set([...zoneCountsOf().keys()].map(zoneKey)))
let isMob: ReturnType<typeof catalogNameTest> | undefined
const isMobOf = (): ReturnType<typeof catalogNameTest> => (isMob ??= catalogNameTest(MOB_CATALOG))
/** A quest's catalog entry when the wiki has its page (the Quests rows' Make page / Update page). */
let questEntry: ReturnType<typeof questCatalogFinder> | undefined
const questEntryOf = (): ReturnType<typeof questCatalogFinder> => (questEntry ??= questCatalogFinder((questsJson as { quests: QuestCatalogEntry[] }).quests))
/** Whether a quest line starts where its NPC's page does not stand; the catalogs are walked at the first quest row. */
let questZones: QuestElsewhere | undefined
const questElsewhere: QuestElsewhere = (page, quest) => (questZones ??= questZoneCheck(MOB_CATALOG, (questsJson as { quests: QuestCatalogEntry[] }).quests))(page, quest)
/** Per snapshot object, so the tab and the overlay's held copy each keep their own stable answer. */
const placedQuests = perObject((snap: GapsSnap) => withoutForeignQuests(snap, questElsewhere))
const withPlacedQuests = (snap: GapsSnap | null): GapsSnap | null => (snap == null ? snap : placedQuests(snap))
let commonLoot: ReturnType<typeof commonLootNames> | undefined
let vendorAt: ReturnType<typeof vendorFinder> | undefined
let mobPage: ReturnType<typeof mobPageFinder> | undefined
let pageStates: ReturnType<typeof catalogStates> | undefined
/** The catalog's quest titles: names "Add quest" offers, so a page the wiki has can be picked. */
export const QUEST_TITLES: readonly string[] = (questsJson as { quests: QuestCatalogEntry[] }).quests.map((q) => q.page)
/** The catalog's entry, else a page a Copy click found on the wiki this session (questLivePages.ts). */
const questPageOf = (live: ReadonlyMap<string, string>) => (name: string): QuestCatalogEntry | undefined => {
  const entry = questEntryOf()
  const found = entry(name) === undefined ? live.get(questTitleKey(name)) : undefined
  return found === undefined ? entry(name) : { name: found, page: found }
}
export const PAGE_EXTRAS: PageExtras = {
  get zoneName() {
    return zoneNameOf()
  },
  get isMob() {
    return isMobOf()
  },
  get commonLoot() {
    return (commonLoot ??= commonLootNames(MOB_CATALOG))
  },
  get dropGroups() {
    return DROPS.groups
  },
  get vendorAt() {
    return (vendorAt ??= vendorFinder(MOB_CATALOG))
  },
  get sellersOf() {
    return sellersOf(MOB_CATALOG)
  },
  get mobPage() {
    return (mobPage ??= mobPageFinder(MOB_CATALOG))
  },
  get questEntry() {
    return questEntryOf()
  },
  questJournal: questJournalNow,
  get pageStates() {
    return (pageStates ??= catalogStates(MOB_CATALOG))
  }
}

/** The wiki side, one object for the session: the caches key on it. */
const WIKI: GapsWiki = { catalog: MOB_CATALOG, groups: DROPS.groups, aliases: DROPS.aliases ?? {} }
/** The fallbacks before a module has state: one object each, so a cache key stays the same. */
const NO_LOOT: LootSnap = []
const NO_KILLS: KillMap = {}
const NO_CONS: ConsiderSnap = []
const snapOf = lastGapsSnap()
const snapOfOnly = lastGapsSnap()
const lastLooted = memoLast<readonly string[]>()
const lastForaged = memoLast<string[]>()
const lastGiven = memoLast<readonly string[]>()
const lastKills = memoLast<KillMap>()
const lastOwnCut = memoLast<OwnGaps>()
const lastOwnCutOnly = memoLast<OwnGaps>()
const lastShown = memoLast<GapsSnap | null | undefined>()
const lastShownOnly = memoLast<GapsSnap | null | undefined>()
/** After the derivation: the named quests, quest pages and Zones joined (the tab's slot and the overlay's). */
const lastJoined = memoLast<GapsSnap>()
const lastJoinedOnly = memoLast<GapsSnap>()

export interface GapsData {
  /** The engine's snapshot with the derived domains joined in; undefined until it lands. */
  snap: GapsSnap | null | undefined
  /** The engine's own snapshot: its kill factions and mob points feed the pages. */
  engine: GapsSnap | null | undefined
  loot: LootSnap
  /** The attached character's own loot, never joined: what it holds is its own export plus this. */
  ownLoot: LootSnap
  kills: KillMap
  /** All characters: `domain|name` lower-cased -> who saw it; undefined in the one-character view. */
  seenBy?: ReadonlyMap<string, readonly string[]>
  /** All characters: the join is still being worked on; the list shows the last one meanwhile. */
  joining: boolean
  /** The quests the player named by hand (the attached character's), the visits to pick from and the names offered. */
  forced: ForcedScope
  /** The attached character's hand edits: the rows added after this hook (captured items, pasted spells) take them too. */
  edits: GapEditMap
  /** The rows Days back alone left out (gapsDaysHidden.ts), for the tab's count; none on the overlay's one-domain copy. */
  older: readonly GapRow[]
}

const NO_ROWS: readonly GapRow[] = []

/** A saved state's gaps snapshot, or null when it holds none. */
const gapsOf = (x: unknown): GapsSnap | null => (x !== null && typeof x === 'object' && Array.isArray((x as GapsSnap).rows) ? (x as GapsSnap) : null)

/** What Days back keeps off the list: the uncut log's, the derived list's and each other character's rows before the cut. */
function useOlderRows(
  window: { stamp: string } | null | undefined,
  sources: { only: GapDomain | undefined; live: GapsSnap | null; derived: GapsSnap | null | undefined; joined: JoinedGaps | null; all: AllCharacters | null },
  kept: GapsSnap | null | undefined
): readonly GapRow[] {
  const { live, derived } = sources
  // The tab alone asks, not the overlay's one-domain copy.
  const cut = sources.only === undefined ? window : null
  // Under All characters, each other character's save too.
  const others = sources.joined === null ? undefined : sources.all?.others
  return useMemo(() => {
    if (!cut || !kept) return NO_ROWS
    return outsideWindow([live, derived, ...(others ?? []).map((o) => gapsOf(o.gaps))], kept.rows, cut.stamp)
  }, [cut, live, derived, others, kept])
}

const NO_TALKS: readonly TalkVisit[] = []
/** A snapshot's talks and character (gaps.rs `snapshot`), which `GapsSnap` does not type. */
const talkSnapOf = (snap: object | null | undefined): TalkSnap | null => snap ?? null
/** The character a TalkSnap is for: whose hand edits the rows take. */
const characterOf = (snap: TalkSnap | null): string | null | undefined => snap?.character
/** Whether this read derives the Items rows (the tab, or the overlay's Items copy): only then is the quest data loaded. */
const readsItems = (only: GapDomain | undefined): boolean => only === undefined || only === 'item'
const NO_THREADS: readonly QuestThread[] = []

/** All characters ticked: the others' inputs, the attached one's label, and the day window. */
export interface AllCharacters {
  others: readonly CharacterGaps[]
  liveLabel: string
  cut: { stamp: string; ms: number }
}

const NO_NAMES: readonly string[] = []

/** How the list is built when nobody is looking at it (the Wiki Gaps overlay's publisher). */
export interface GapsDataOptions {
  /** Derive only this domain's rows (the overlay shows one domain); every domain when absent. */
  only?: GapDomain
  /** Take the game's new data at most this often, in ms; 0 (the tab) takes every push. */
  holdMs?: number
  /** The day window (owner, 2026-10-21: every view, not only All characters); none when absent. */
  cut?: { stamp: string; ms: number } | null
}

/**
 * The four feeds, held together on one clock when `holdMs` is set (owner, 2026-10-20: the
 * overlay's background copy re-derived the whole list on every kill, loot and /con, and every tab
 * click in the app waited behind it). The fallbacks are module constants, so the caches keyed on
 * these objects keep hitting across remounts.
 */
function useGapsFeeds(holdMs: number): { engine: GapsSnap | null; loot: LootSnap; kills: KillsSnap | null; cons: ConsiderSnap } {
  // The reads hold too (efficiency review 2026-12-03): a held copy's four modules are re-read once
  // per hold rather than on every cursor, unless another reader takes every push.
  const fed = {
    engine: useHeldModule<GapsSnap>(GAPS_MODULE_ID, holdMs),
    loot: useHeldModule<LootSnap>('loot', holdMs) ?? NO_LOOT,
    kills: useHeldModule<KillsSnap>('kills', holdMs),
    cons: useHeldModule<ConsiderSnap>('consider', holdMs) ?? NO_CONS
  }
  const fresh = useMemo(() => fed, [fed.engine, fed.loot, fed.kills, fed.cons]) // eslint-disable-line react-hooks/exhaustive-deps
  return useThrottled(fresh, holdMs)
}

/**
 * What the derivation reads for the attached character alone, cut to the day window when one is
 * given. Kept across the tab's remounts while the inputs are the same objects: a cut builds new
 * arrays, and a new array would miss every derivation cache keyed on it. The overlay's one-domain
 * copy passes its own `memo`, so it and the tab never evict each other.
 */
function ownInputs(
  feeds: { engine: GapsSnap | null; loot: LootSnap; kills: KillsSnap | null },
  cut: { stamp: string; ms: number } | null,
  memo: ReturnType<typeof memoLast<OwnGaps>>
): { engine: GapsSnap | null; loot: LootSnap; killMobs: KillMap } {
  const { engine, loot, kills } = feeds
  if (engine == null || cut === null) return { engine, loot, killMobs: kills?.mobs ?? NO_KILLS }
  const own = memo([engine, loot, kills, cut.stamp], () => ownSince({ gaps: engine, loot, kills }, cut))
  return { engine: own.gaps, loot: own.loot, killMobs: own.kills?.mobs ?? NO_KILLS }
}

/** What the derivation reads with All characters joined. */
function joinedInputs(joined: JoinedGaps): { engine: GapsSnap | null; loot: LootSnap; killMobs: KillMap } {
  return { engine: joined.gaps, loot: joined.loot, killMobs: joined.kills?.mobs ?? NO_KILLS }
}

/**
 * The rows the day window keeps: it chooses rows only, each derived from whole loot and kills
 * (ownSince). The overlay's one-domain copy keeps its own slot.
 */
function inWindow(snap: GapsSnap | null | undefined, cut: { stamp: string } | null | undefined, only: GapDomain | undefined): GapsSnap | null | undefined {
  return (only === undefined ? lastShown : lastShownOnly)([snap, cut?.stamp], () => (snap && cut ? gapsSince(snap, cut.stamp) : snap))
}

/** What the join after the derivation reads beside the rows (`joinedSnap`). */
interface JoinInputs {
  live: TalkSnap | null
  forced: ForcedQuestMap
  livePages: ReadonlyMap<string, string>
  /** The pasted Quest Journal and popup readings, by quest key (itemShotsStore.ts). */
  journals: Readonly<Record<string, QuestJournalFacts>>
  /** What each item's page names under `|dropsfrom` (gapItemMobs.ts): a known item's giver is checked against it. */
  itemMobs: ItemMobs | undefined
  /** The quest data's talk-step givers (gapQuestGifts.ts), once it has loaded. */
  questGifts: QuestGiftIndex | undefined
  only: GapDomain | undefined
}

/**
 * After the derivation: the named quests (and the visits left to pick from), each NPC's gifts, each quest's popup rewards
 * on their item rows (questPopup.ts `popupLinksOfRows`), quest pages and Zones (a zone's redirect to
 * copy), in their own slot so a remount hits; the overlay's one-domain copy apart.
 */
function joinedSnap(derived: GapsSnap, x: JoinInputs): GapsSnap {
  return (x.only === undefined ? lastJoined : lastJoinedOnly)([derived, x.live?.talks, x.live?.questThreads, x.forced, x.livePages, x.journals, x.itemMobs, x.questGifts], () => {
    // The live snapshot's talks and chains: a joined or day-cut snapshot is rebuilt without them.
    const named = withForcedQuests({ ...derived, talks: x.live?.talks ?? [], questThreads: x.live?.questThreads ?? [] }, x.forced)
    // An item an NPC handed over for a keyword: its giver from every visit, picked for a quest or not (gapNpcGifts.ts).
    // Then a sourceless item the log names no giver for: the quest page's talk step that hands it over (gapQuestGifts.ts).
    const gifted = withQuestGifts(withNpcGifts(named.rows, x.live?.talks), x.questGifts)
    // A known item an NPC handed over whose page lacks the giver: a Drops row; the engine's proof rows go (gapGiftUpdates.ts).
    const updated = withGiftUpdates(gifted, { itemMobs: x.itemMobs, mobPage: PAGE_EXTRAS.mobPage, drops: x.only === undefined || x.only === 'drop' })
    const totals = updated.added === 0 ? named.totals : { ...named.totals, drop: (named.totals.drop ?? 0) + updated.added }
    const linked = { ...named, totals, rows: withQuestLinks(updated.rows, popupLinksOfRows(updated.rows, (q) => x.journals[questTitleKey(q)]?.popups)) }
    return withZoneRedirects(withQuestPages(linked, questPageOf(x.livePages)), catalogZonesOf())
  })
}

/** "Add quest" and "Add talk"'s scope: the named quests, the visits left to pick from, the names offered. */
function useForcedScope(forced: ForcedQuests, snap: (GapsSnap & TalkSnap) | null | undefined, livePages: ReadonlyMap<string, string>): ForcedScope {
  const talks = snap?.talks ?? NO_TALKS
  // The chains the log rebuilt (gaps_threads.rs), for Suggested quests.
  const threads = snap?.questThreads ?? NO_THREADS
  const rows = snap?.rows
  // A new quest name is checked against the player's, the log's and the wiki's quests before Accept.
  return useMemo(() => {
    const pageOf = questPageOf(livePages)
    const nameClash = (name: string): QuestNameClash | undefined => questNameClash(name, forced.forced, rows ?? [], (n) => pageOf(n)?.page)
    return { ...forced, talks, threads, titles: QUEST_TITLES, nameClash }
  }, [forced, talks, threads, rows, livePages])
}

const lastRespawn = memoLast<{ learned: readonly LearnedEvidence[] }>()
const lastRespawnSnap = memoLast<{ learned: readonly LearnedEvidence[] }>()
/**
 * The respawn snapshot's evidence, held by identity while no mob's gap count moved, across remounts
 * too: the derivation is keyed on this object, so a fresh one per visit re-derived the whole tab.
 * The signature is read once per SNAPSHOT (the outer slot): it was rebuilt on every render of the
 * tab, a walk over every learned mob for an answer the snapshot's identity already decides.
 */
function learnedRespawn(snap: unknown): { learned: readonly LearnedEvidence[] } {
  return lastRespawnSnap([snap], () => {
    const learned = learnedOf(snap)
    const sig = learned.map((l) => `${l.id}:${String(l.gapsMs.length)}:${String(l.gapsMs[0] ?? 0)}`).join('|')
    return lastRespawn([sig], () => ({ learned }))
  })
}

export function useGapsData(all: AllCharacters | null = null, opts: GapsDataOptions = {}): GapsData {
  const { only, holdMs = 0, cut = null } = opts
  const { engine: liveEngine, loot: liveLoot, kills: liveKills, cons } = useGapsFeeds(holdMs)
  // The join runs a beat behind the box, so the tab stays live and can say it is working (owner, 2026-10-19).
  const deferredAll = useDeferredValue(all)
  // All characters (owner, 2026-10-19): the attached character's live inputs joined with every other
  // character's saved ones, each one's rows cut to the day window (loot and kills join whole).
  const joined = useMemo(() => {
    if (deferredAll === null || liveEngine == null) return null
    const live = { label: deferredAll.liveLabel, gaps: liveEngine, loot: liveLoot, kills: liveKills ?? null }
    return joinCharacters([live, ...otherInputs(deferredAll.others, isMobOf())], deferredAll.cut)
  }, [deferredAll, liveEngine, liveLoot, liveKills])
  const feeds = { engine: liveEngine, loot: liveLoot, kills: liveKills }
  const inputs = joined === null ? ownInputs(feeds, cut, only === undefined ? lastOwnCut : lastOwnCutOnly) : joinedInputs(joined)
  const { loot, killMobs } = inputs
  // One place for the live rows, the day window and the other characters' saved rows (gapQuestZones.ts).
  const engine = withPlacedQuests(inputs.engine)
  // The item pages' side of each drop, asked of main (the corpus is main-only), and only when Drops
  // is derived. The same array while the loot is the same, so useItemMobs' effect does not rerun.
  const wantDrops = only === undefined || only === 'drop'
  const looted = lastLooted([loot, wantDrops], () => (wantDrops ? lootedItemNames(loot) : NO_NAMES))
  // The respawn evidence (gapRespawns.ts), the same object until a mob learns a gap: the respawn
  // module republishes on every sighting of a watched mob, which must not re-derive the whole tab.
  const respawn = learnedRespawn(useHeldModule<unknown>('respawn', holdMs))
  const itemMobs = useItemMobs(looted)
  // The known items an NPC handed over, their pages asked the same way; the answer joins `itemMobs` (gapGiftUpdates.ts).
  useItemMobs(lastGiven([engine, wantDrops], () => (engine && wantDrops ? givenProofNames(engine.rows) : NO_NAMES)))
  // The foraged known items' own pages, asked of main the same way (shared/gapForage.ts).
  const foraged = lastForaged([engine], () => (engine ? forageProofNames(engine) : []))
  const itemForage = useItemForage(foraged)
  // The overlay's one-domain copy keeps its own cache slot, so it and the tab never evict each other.
  const derive = only === undefined ? snapOf : snapOfOnly
  // A page the wiki answered with on a Copy click turns its row into Update page (owner, 2026-10-23).
  const livePages = useQuestLivePages()
  // The quests the player named (owner, 2026-10-23: "force a quest association"): the attached
  // character's, from its own snapshot, also under All characters (another character's are not loaded).
  const live = talkSnapOf(liveEngine)
  const forced = useForcedQuests(live?.character)
  // A popup's reward joins its item's page as soon as the popup is pasted (useQuestJournals is live).
  const journals = useQuestJournals()
  // The quest data's givers, loaded only where Items rows are read (owner, 2026-12-10: the Shaman Epic's Small Gem).
  const questGifts = useQuestGifts(readsItems(only))
  const snap = useMemo(
    () => (engine ? joinedSnap(derive(engine, { loot, kills: killMobs, cons, itemMobs, itemForage, respawn }, WIKI, only), { live, forced: forced.forced, livePages, journals, itemMobs, questGifts, only }) : engine),
    [derive, engine, loot, killMobs, itemMobs, itemForage, respawn, cons, only, livePages, live, forced.forced, journals, questGifts]
  )
  const kills = lastKills([killMobs], () => killIndex(killMobs))
  const window = joined === null ? cut : deferredAll?.cut
  const shown = inWindow(snap, window, only)
  // The rows the player corrected by hand (owner, 2026-10-23: "EDIT values in the gaps tab").
  const edited = useEditedSnap(shown, live)
  const edits = useGapEdits(characterOf(live))
  // Days back says how many it keeps off (owner, 2026-12-15).
  const older = useOlderRows(window, { only, live: liveEngine, derived: snap, joined, all: deferredAll }, shown)
  return { snap: edited, edits, engine, loot, ownLoot: liveLoot, kills, seenBy: joined?.seenBy, joining: all !== deferredAll, forced: useForcedScope(forced, snap, livePages), older }
}
