// knowledge.ts — the slice of the main app's bridge that asks main WHAT SOMETHING IS: a spell, an
// item, a mob. The renderer-side twin of src/main/ipc/knowledge.ts, method for method.
//
// A separate file for FILE MASS, not for scope: src/preload/index.ts sits at the measured
// 400-code-line ceiling and the rule here is to SPLIT rather than ratchet (roster.ts, windows.ts,
// sounds.ts and perf.ts are the same pattern). This object is spread into that bridge, so every
// method below is an ordinary member of the one `window.eq` surface and no call site moved.
//
// THEY SHARE ONE PROPERTY AND IT IS WHY THEY ARE ONE FILE: none of them ever rejects. Main
// degrades an unknown spell to a `found:false` record and a failed item/mob fetch to a cached
// negative or offline one, so a card body can render the answer instead of a spinner that never
// resolves. A renderer that has to handle a rejection here is a renderer reading a bug.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { SpellOffer } from '../shared/spellOffers'
import type { SpellCopytextFilters, SpellCopytextResult } from '../shared/spellCopytext'
import type { ItemKnowledge, MobKnowledge, SpellCatalog } from '../shared/types'
import type { ItemMarks } from '../shared/itemKnowledge'
import type { ItemRowFacts } from '../shared/itemUse'
import type { ItemSpan } from '../shared/itemTextMatch'
import type { MentionSpan } from '../shared/chatMentions'
import type { TradeskillBookPayload } from '../shared/tradeskillBook'
import type { GuidePayload } from '../shared/tradeskillGuide'
import type { MobResistCell, MobResistProfile, ResistAxis } from '../shared/resistTypes'
import type { ResistPrefs } from '../shared/resistPrefs'
import type { ExpansionPrefs } from '../shared/expansions'
import type { LevelUnlockData } from '../shared/levelUnlocks'
// The rich spell card's record (JOS-293) — one definition for main's join, this bridge and the card.
import type { SpellDetail } from '../shared/spellDetail'
import type { StackSource } from '../shared/spellStack'
import type { GapVerdicts } from '../shared/gaps'

export const knowledgeBridge = {
  spellCopytext: (filters: SpellCopytextFilters): Promise<SpellCopytextResult> =>
    ipcRenderer.invoke(IPC.spellCopytext, filters),
  /** Another player offered spell scrolls in chat, live. Returns the unsubscribe. */
  onSpellOffer: (cb: (o: SpellOffer) => void): (() => void) => {
    const listener = (_e: unknown, o: SpellOffer): void => cb(o)
    ipcRenderer.on(IPC.onSpellOffer, listener)
    return () => ipcRenderer.removeListener(IPC.onSpellOffer, listener)
  },
  /** Suggested-alerts wizard (Task #38): the searchable spell catalog + live usage. */
  getSpellCatalog: (): Promise<SpellCatalog> => ipcRenderer.invoke(IPC.spellsCatalog),
  /**
   * ONE spell, in full (JOS-293) — what the rich hover card draws: every field spells.json states
   * for this name, the effect classes derived from its effect list, and the ranks of its line that
   * a source names. A name no page carries comes back as a `found: false` record.
   *
   * A DEDICATED CHANNEL rather than another flag on the catalog: it takes an argument and answers
   * about one row. See `getLevelUnlocks` below for the arrangement this one is deliberately not.
   */
  lookupSpell: (name: string): Promise<SpellDetail> => ipcRenderer.invoke(IPC.spellsDetail, name),
  /**
   * THE STACKING VIEWS for a bounded list of spells (docs/plans/spell-upgrades-and-loadout.md §3.5).
   *
   * Keyed by the name as ASKED, so a caller can look its own strings back up without re-folding a
   * key. A name the player's client file does not carry is simply absent, and an install with no
   * `spells_us.txt` answers an empty object - both of which the Loadout tab reads as "no exact
   * verdict here" rather than as an error.
   */
  getSpellStackViews: (names: readonly string[]): Promise<Record<string, StackSource>> =>
    ipcRenderer.invoke(IPC.spellsStackViews, names),
  /** The macro editor's spell lookup: game spell ids by name, and names by id. Never rejects. */
  spellIdLookup: (ask: import('../shared/macros/spellIds').SpellIdAsk): Promise<import('../shared/macros/spellIds').SpellIdReply> =>
    ipcRenderer.invoke(IPC.spellIdLookup, ask),
  /** The game's saved spell sets, per character file, read only (fork #13). Never rejects. */
  spellSetFiles: (): Promise<import('../shared/spellSetsFile').SpellSetFiles> => ipcRenderer.invoke(IPC.spellSetFiles),
  /** The active character's saved /advl loot filters: the names set to Sell, read only (PR #21). Never rejects. */
  lootFilters: (): Promise<import('../shared/lootFilters').LootFilterResult> => ipcRenderer.invoke(IPC.lootFilters),
  /** Keep a copy of a character file in the app's folder now, when its sets changed. Never rejects. */
  spellSetBackupNow: (file: string): Promise<import('../shared/spellSetBackups').SpellSetBackupResult> =>
    ipcRenderer.invoke(IPC.spellSetBackupNow, file),
  /** The app's copies of a character file, newest first, with their set counts. Never rejects. */
  spellSetBackups: (file: string): Promise<import('../shared/spellSetBackups').SpellSetBackupList> =>
    ipcRenderer.invoke(IPC.spellSetBackups, file),
  /** One copy's sets, named; null when it is not one of the file's copies. Never rejects. */
  spellSetBackupView: (file: string, name: string): Promise<import('../shared/spellSetBackups').SpellSetBackupView | null> =>
    ipcRenderer.invoke(IPC.spellSetBackupView, file, name),
  /** The spell set editor (beta): write a working copy into the file's sets. Never rejects. */
  spellSetSend: (
    file: string,
    sets: readonly import('../shared/spellSetsWrite').SpellSetToWrite[],
    expect: string
  ): Promise<import('../shared/spellSetsEdit').SpellSetWriteResult> => ipcRenderer.invoke(IPC.spellSetSend, file, sets, expect),
  /** Put one of the app's copies' sets back into the file. Never rejects. */
  spellSetRestore: (file: string, copy: string, expect: string): Promise<import('../shared/spellSetsEdit').SpellSetWriteResult> =>
    ipcRenderer.invoke(IPC.spellSetRestore, file, copy, expect),
  /**
   * "What's new at this level" (docs/plans/levelup-whats-new.md): every (class, level) unlock the
   * committed DBs state — spells from spells.json, skills/discs/innates from classes.json.
   *
   * The SAME channel as the catalog above, with a flag, because shared/ipc.ts belonged to a
   * concurrent wave the day this landed. Two questions of one door, both about the spell DB; the
   * flag is re-validated in main. A dedicated channel is the right shape and is three lines away.
   */
  getLevelUnlocks: (): Promise<LevelUnlockData> => ipcRenderer.invoke(IPC.spellsCatalog, { unlocks: true }),
  /**
   * Item knowledge (Task #53): "what's this lore/quest item for" — local posky-first, then a
   * cached, politely-throttled wiki lookup. Never rejects (degrades to a cached-negative/offline
   * record that still carries local posky associations).
   */
  lookupItem: (name: string): Promise<ItemKnowledge> => ipcRenderer.invoke(IPC.itemsLookup, name),
  /** The list-row marks for many item names in one call: `{ [name]: ItemMarks }` for the names the DB knows. */
  itemMarks: (names: string[]): Promise<Record<string, ItemMarks>> => ipcRenderer.invoke(IPC.itemsMarks, names),
  /** What every item of an inventory export is for (the Inventory tab): `{ [name]: ItemRowFacts }`, every name answered. */
  itemRowFacts: (names: string[]): Promise<Record<string, ItemRowFacts>> => ipcRenderer.invoke(IPC.itemsRowFacts, names),
  /** The item names inside each text, one list per text (the Chat tab's links, for the rows on screen only). */
  itemsInText: (texts: string[]): Promise<ItemSpan[][]> => ipcRenderer.invoke(IPC.itemsInText, texts),
  /** The Chat tab's quick filters: the name bits (item, NPC, zone) of each text, at most 2,000 a call. */
  chatMentionBits: (texts: string[]): Promise<number[]> => ipcRenderer.invoke(IPC.chatMentionBits, texts),
  /** The NPC and zone names in each text on screen, for the highlight. */
  chatMentionSpans: (texts: string[]): Promise<MentionSpan[][]> => ipcRenderer.invoke(IPC.chatMentionSpans, texts),
  /** The Tradeskills section's recipe book: every wiki recipe and where its materials come from.
   *  Committed data, built once in main: fetch once and keep. */
  tradeskillBook: (): Promise<TradeskillBookPayload> => ipcRenderer.invoke(IPC.tradeskillBook),
  /** An older pull of the two community guides, by its date (one of the book's `guideVersions`); null for one main does not hold. Read only when picked. */
  tradeskillGuideVersion: (date: string): Promise<GuidePayload | null> => ipcRenderer.invoke(IPC.tradeskillGuideVersion, date),
  /**
   * Mob knowledge (Task #63): "what does this thing drop" — your own loot history + the local
   * quest catalog first, then a cached, politely-throttled wiki lookup. Never rejects.
   */
  lookupMob: (name: string): Promise<MobKnowledge> => ipcRenderer.invoke(IPC.mobsLookup, name),
  /**
   * Resist knowledge (JOS-382): "what does this thing shrug off" — the five axis rows for one mob,
   * derived on the spot from the shipped baseline plus whatever this user's own logs have taught.
   * Null for a name main will not accept; a profile with `spellDataAvailable: false` when the
   * player's EverQuest install has no `spells_us.txt` behind it. Never rejects.
   *
   * THE LEDGER ITSELF NEVER CROSSES. What comes back is the answer to the question the screen
   * asked, never the ~700 kB register those answers are derived from — which is also why there is
   * no subscription here: the resist module is read by pulling (shared/ipc.ts states why).
   */
  resistProfile: (mob: string): Promise<MobResistProfile | null> =>
    ipcRenderer.invoke(IPC.resistProfile, mob),
  /** The evidence behind ONE axis row: the estimate, its per-spell lines, and the rows. */
  resistCell: (mob: string, axis: ResistAxis): Promise<MobResistCell | null> =>
    ipcRenderer.invoke(IPC.resistCell, mob, axis),
  /**
   * Which casters teach those profiles (JOS-385). One boolean today; a blob so the feature can
   * grow one without a second schema shape.
   */
  getResistPrefs: (): Promise<ResistPrefs> => ipcRenderer.invoke(IPC.resistPrefsGet),
  /** Preferences > Expansions (shared/expansions.ts): the releases unticked from the current era. */
  getExpansionPrefs: (): Promise<ExpansionPrefs> => ipcRenderer.invoke(IPC.expansionsGet),
  setExpansionPrefs: (next: ExpansionPrefs): Promise<ExpansionPrefs> => ipcRenderer.invoke(IPC.expansionsSet, next),
  /** main's push when the choice changed (any window). Returns the unsubscribe. */
  onExpansionPrefs: (cb: (p: ExpansionPrefs) => void): (() => void) => {
    const listener = (_e: unknown, p: ExpansionPrefs): void => cb(p)
    ipcRenderer.on(IPC.onExpansions, listener)
    return () => ipcRenderer.removeListener(IPC.onExpansions, listener)
  },
  /** Merge-patch it. Returns what was actually stored, after the shared normalizer had its say. */
  setResistPrefs: (patch: Partial<ResistPrefs>): Promise<ResistPrefs> =>
    ipcRenderer.invoke(IPC.resistPrefsSet, patch),
  /**
   * The Gaps tab's one read: what the item and mob knowledge CACHES already say about a set of
   * names - `{ [name]: 'noPage' | 'hasPage' | 'unchecked' }` - read by main off the cache files,
   * never fetched (src/main/ipc/gapVerdicts.ts).
   */
  gapVerdicts: (domain: 'item' | 'mob', names: readonly string[]): Promise<GapVerdicts> =>
    ipcRenderer.invoke(IPC.gapVerdicts, domain, [...names]),
  /** The item names the wiki data has no page for (src/main/gapUnknownItems.ts): the export's, a capture's. */
  gapUnknownItems: (names: readonly string[]): Promise<string[]> => ipcRenderer.invoke(IPC.gapUnknownItems, [...names]),
  /** The spell names the wiki data has no page for: a pasted spell window's (src/main/gapUnknownItems.ts). */
  gapUnknownSpells: (names: readonly string[]): Promise<string[]> => ipcRenderer.invoke(IPC.gapUnknownSpells, [...names]),
  /** The Drops domain's other side: the mobs each item page names (src/main/gapItemMobs.ts). */
  gapItemMobs: (names: readonly string[]): Promise<Record<string, string[] | null>> => ipcRenderer.invoke(IPC.gapItemMobs, [...names]),
  /** The forage rows' other side: what each item page states of foraging (src/main/gapItemForage.ts). */
  gapItemForage: (names: readonly string[]): Promise<Record<string, import('../shared/gapForage').ItemPageForage | null>> =>
    ipcRenderer.invoke(IPC.gapItemForage, [...names]),
  /** The item pages the wiki data holds with no icon id (src/main/gapItemIcons.ts; shared/gapIcons.ts). */
  gapIconlessItems: (): Promise<import('../shared/gapIcons').IconlessPage[]> => ipcRenderer.invoke(IPC.gapIconlessItems),
  /** Of the items the player combined, the pages that state no materials (src/main/gapRecipes.ts; shared/gapRecipe.ts). */
  gapRecipelessItems: (names: readonly string[]): Promise<import('../shared/gapRecipe').RecipelessPage[]> => ipcRenderer.invoke(IPC.gapRecipelessItems, [...names]),
  /** The recipe form's item search, with each item's icon and source words. */
  gapRecipeSearch: (query: string): Promise<import('../shared/gapRecipe').GapRecipeMaterial[]> => ipcRenderer.invoke(IPC.gapRecipeSearch, query),
  /** The recipe form's offers for one item: tradeskills, containers, a community guide's materials. */
  gapRecipeHelp: (item: string): Promise<import('../shared/gapRecipe').GapRecipeHelp> => ipcRenderer.invoke(IPC.gapRecipeHelp, item),
  /** A new merchant page's description: the tradeskills each item's recipes name (src/main/gapItemTrades.ts). */
  gapItemTrades: (names: readonly string[]): Promise<Record<string, string[]>> => ipcRenderer.invoke(IPC.gapItemTrades, [...names]),
  /** A faction row's proof lines, by pair key, asked when it is opened or copied (src/main/gapKillFactionSamples.ts). */
  gapKillFactionSamples: (keys: readonly string[]): Promise<Record<string, string[]>> => ipcRenderer.invoke(IPC.gapKillFactionSamples, [...keys]),
  /** A quest page as it stands on the wiki, read once per Copy click (src/main/gapQuestLive.ts); null offline. */
  gapQuestPage: (title: string): Promise<import('../shared/gapQuestMerge').LiveQuestPage | null> => ipcRenderer.invoke(IPC.gapQuestPage, title),
  /** An item or mob row's Copy click: its wiki lookup, cached, and the row's verdict after it (src/main/gapCopyLookup.ts). */
  gapCopyLookup: (domain: 'item' | 'mob', name: string): Promise<import('../shared/gaps').GapVerdict> => ipcRenderer.invoke(IPC.gapCopyLookup, domain, name),
  /** A Mobs or Merchants row's Copy click: the mob's live page, read fresh, for the copy that fills only its empty fields (owner, 2026-11-10). */
  gapMobPageRead: (name: string, title?: string): Promise<import('../shared/gapPageMerge').MobPageRead> => ipcRenderer.invoke(IPC.gapMobPageRead, name, title),
  /** A copied spell page's fill: what the install's spell files state (src/main/gapSpellFacts.ts). */
  // The type is named inline so the import line spell-upgrades also edits stays untouched.
  gapSpellFacts: (names: readonly string[]): Promise<Record<string, import('../shared/gaps').ClientSpellFacts>> =>
    ipcRenderer.invoke(IPC.gapSpellFacts, [...names]),
  /** Wiki Gaps' Spell figures: the pages the install's spell file contradicts, and the table's state (src/main/gapSpellFigures.ts). */
  gapSpellFigures: (): Promise<import('../shared/gapSpellFigures').SpellFigureGaps> => ipcRenderer.invoke(IPC.gapSpellFigures),
  /** The picture inbox (<userData>/picture-inbox): its folder and the pictures waiting, in name order. */
  pictureInboxList: (): Promise<{ dir: string; files: string[]; failed: string[] }> => ipcRenderer.invoke(IPC.pictureInboxList),
  /** A picture in failed/ goes back to the inbox to be read again; false when it is not there. */
  pictureInboxRetry: (name: string): Promise<boolean> => ipcRenderer.invoke(IPC.pictureInboxRetry, name),
  /** One waiting picture's bytes; null when it is gone or too large. */
  pictureInboxRead: (name: string): Promise<Uint8Array | null> => ipcRenderer.invoke(IPC.pictureInboxRead, name),
  /** A waiting picture was read: moved to done/ (ok) or failed/, the reason in the dev log. */
  pictureInboxDone: (name: string, ok: boolean, reason: string): Promise<boolean> => ipcRenderer.invoke(IPC.pictureInboxDone, name, ok, reason),
  /** A line for the dev log about a paste, drop or inbox picture. */
  pictureLog: (line: string): void => ipcRenderer.send(IPC.pictureLog, line),
  /** A picture landed in the inbox; the returned function stops listening. */
  onPictureInbox: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.onPictureInbox, listener)
    return () => ipcRenderer.removeListener(IPC.onPictureInbox, listener)
  },
  /** The clipboard's picture as PNG bytes (a click on a paste box); null when it holds none. */
  shotClipboard: (): Promise<Uint8Array | null> => ipcRenderer.invoke(IPC.shotClipboard),
  /**
   * A pasted item-window screenshot, read on this machine: page fields and icon ids (src/main/ipc/shotIpc.ts).
   * `icon`: the picture is a cropped icon, matched alone (the picker's "Search by icon image").
   */
  shotReadItem: (png: Uint8Array, mode?: 'icon'): Promise<import('../shared/itemWindow').ItemShotReply> => ipcRenderer.invoke(IPC.shotReadItem, png, mode),
  /** A pasted picture's text lines, read on this machine (a spell display window). */
  shotReadText: (png: Uint8Array, mode?: 'journal' | 'popup'): Promise<import('../shared/spellWindow').ShotTextReply> => ipcRenderer.invoke(IPC.shotReadText, png, mode),
  /** A pasted picture read as the currency window, on this machine: each row's name and quantity (main/shot/currencyShot.ts). */
  shotReadCurrency: (png: Uint8Array): Promise<import('../shared/currencyWindow').CurrencyShotReply> => ipcRenderer.invoke(IPC.shotReadCurrency, png),
  /** A capture read the currency window; the returned function stops listening. */
  onShotCurrency: (cb: (read: import('../shared/currencyWindow').CurrencyShotReply & { at: number }) => void): (() => void) => {
    const listener = (_e: unknown, read: import('../shared/currencyWindow').CurrencyShotReply & { at: number }): void => cb(read)
    ipcRenderer.on(IPC.onShotCurrency, listener)
    return () => ipcRenderer.removeListener(IPC.onShotCurrency, listener)
  },
  /** A pasted picture read as the Merchant > Parcels window, on this machine: each parcel's row (main/shot/parcelsShot.ts). */
  shotReadParcels: (png: Uint8Array): Promise<import('../shared/parcelsWindow').ParcelsShotReply> => ipcRenderer.invoke(IPC.shotReadParcels, png),
  /** A capture read the Parcels window; the returned function stops listening. */
  onShotParcels: (cb: (read: import('../shared/parcelsWindow').ParcelsShotReply) => void): (() => void) => {
    const listener = (_e: unknown, read: import('../shared/parcelsWindow').ParcelsShotReply): void => cb(read)
    ipcRenderer.on(IPC.onShotParcels, listener)
    return () => ipcRenderer.removeListener(IPC.onShotParcels, listener)
  },
  /** The captures (the macro's line, an overlay's button) waiting to be filed; the call takes them. */
  shotCaptures: (): Promise<import('../shared/shotTrigger').Captured[]> => ipcRenderer.invoke(IPC.shotCaptures),
  /** The latest Channels line's numbers by channel name, for the capture macro. */
  shotChannels: (): Promise<Record<string, number>> => ipcRenderer.invoke(IPC.shotChannels),
  /** A capture is waiting; the returned function stops listening. */
  onShotCaptured: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.onShotCaptured, listener)
    return () => ipcRenderer.removeListener(IPC.onShotCaptured, listener)
  },
  /** A capture started; the returned function stops listening. */
  onShotCapturing: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.onShotCapturing, listener)
    return () => ipcRenderer.removeListener(IPC.onShotCapturing, listener)
  },
  /** An item icon drawn from the install's own sheets, as a data URL; null when it is not there. */
  shotIcon: (id: number): Promise<string | null> => ipcRenderer.invoke(IPC.shotIcon, id),
  /** Save a pasted mob picture under the wiki's file name: the auto-save folder, else a save dialog. */
  shotSaveImage: (png: Uint8Array, fileName: string, overwrite = false): Promise<import('../shared/mobPicture').PictureSave> =>
    ipcRenderer.invoke(IPC.shotSaveImage, png, fileName, overwrite),
  /** Whether the mob's name shows in the saved picture (`checkId` from the save), and for a merchant the role under it; null when it could not be read. */
  shotCheckMob: (checkId: number, name: string, wantSubtitle = false): Promise<{ shown: boolean; subtitle?: string } | null> =>
    ipcRenderer.invoke(IPC.shotCheckMob, checkId, name, wantSubtitle),
  /** The mob-picture auto-save folder: read, pick (a folder dialog) or turn off; the folder or null. */
  shotAutoDir: (action: 'get' | 'pick' | 'clear'): Promise<string | null> => ipcRenderer.invoke(IPC.shotAutoDir, action),
  /** A picture this run saved: show it in its folder, or delete it. A picture found in a picture folder: show only. */
  shotSavedFile: (action: 'show' | 'delete', path: string): Promise<boolean> => ipcRenderer.invoke(IPC.shotSavedFile, action, path),
  /** The .png files in the picture folders, by lower-cased name: a picture put there by hand counts. */
  shotFolderPictures: (): Promise<import('../shared/mobPicture').FolderPictures> => ipcRenderer.invoke(IPC.shotFolderPictures),
  /** A picture in a picture folder as a data URL, for a row's details; null when it is not one. */
  shotPictureData: (path: string): Promise<string | null> => ipcRenderer.invoke(IPC.shotPictureData, path),
  /** Keep an item window, Lore tab or spell window picture under the picture root, replacing that part's earlier copy. */
  shotKeepPicture: (kind: 'item' | 'lore' | 'spell', name: string, png: Uint8Array): Promise<import('../shared/mobPicture').PictureKeep> =>
    ipcRenderer.invoke(IPC.shotKeepPicture, kind, name, png)
}
