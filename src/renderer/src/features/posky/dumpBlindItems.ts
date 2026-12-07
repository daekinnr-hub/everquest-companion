// posky/dumpBlindItems.ts — THE QUEST ITEMS NO `/outputfile inventory` CAN EVER SEE (JOS-409).
//
// A Wind Rune is looted straight into the CURRENCY TAB, and the game does not put currency-tab
// items in an inventory dump. That is a GAME FACT and this repo already states it, in the place a
// game fact belongs: `shared/outputs/kinds.ts`, as the last of the `/outputfile inventory` steps —
// the one step "that cannot be fixed by typing anything". Everything here is that same fact, said
// on the two surfaces where a player meets its consequence.
//
// WHY IT NEEDS SAYING AT ALL, and why a fix did not remove the need. JOS-409 fixed the arithmetic
// that was zeroing runes the log HAD seen. It cannot fix the case underneath it: for a rune, the
// log is the ONLY witness there is, so a rune looted before this log begins — a fresh install, a
// deleted log, a character epoch, a log the player rotated — reads 0 and no amount of dumping will
// ever raise it. Three 1.5.0 reporters tried exactly that (`I tried re-exporting my inventory file.
// It doesn't work`, feedback 01M0CVBWRBXZ3DVDY7CMXQ7SXE), because nothing on screen said the file
// they were re-exporting could not answer. A zero has to explain itself, and it has to point at the
// one control that CAN answer: the per-item hand statement (JOS-186's pencil), which is already the
// app's standing answer for an acquisition no witness saw.
//
// THE PREDICATE IS `isCurrencyWindowItem` (shared/currencyLedger.ts) since 2026-12-06, the currency ledger's own:
// Wind Runes, Motes and Fragments of Potential. It was `isCurrencyItem` (sharedItems.ts, Wind Runes only), which
// still answers the contention map's different question.

import { isCurrencyWindowItem } from '../../../../shared/currencyLedger'

/**
 * Is this quest item one the inventory dump structurally cannot report?
 *
 * Precisely the currency window: Wind Runes, Motes and Fragments of Potential (the day a second dump-blind
 * storage turned up, 2026-12-06, the motes, this stopped agreeing with the contention map's `isCurrencyItem`).
 */
export function isDumpBlindItem(name: string): boolean {
  // the currency window: Wind Runes, and since 2026-12-06 Motes and Fragments of Potential too (the currency
  // ledger counts all three, shared/currencyLedger.ts)
  return isCurrencyWindowItem(name)
}

/**
 * The caveat on an item ROW, for a hover (JOS-143: no poppers on this tab — a native `title` has no
 * hit area at all).
 *
 * It says the game fact, says what follows from it for this number, and ends on the control that
 * fixes it — in that order, because a player reading it is looking at a count they believe is wrong
 * and the last sentence is the one they act on. Plain dashes, per JOS-106.
 */
export const DUMP_BLIND_ITEM_NOTE =
  'Wind Runes, Motes and Fragments sit in the currency window, and the game never puts those in an /outputfile inventory dump - re-exporting cannot help. A rune counts from your loot and hand-ins in the log, so one that dropped before this log began reads low. Motes and Fragments are spent on upgrades without a log line, so the app never counts them from the log: snapshot or paste the currency window (Loot > Currencies). Use the pencil to state how many you hold.'

/**
 * The same fact on the READY tab, where the consequence is a quest that is MISSING rather than a
 * number that is low — so the sentence has to start from the absence the player is staring at.
 *
 * Drawn only while the count source actually reads the export (`countsFromInventory`): under `log`
 * the dump is not consulted for anything and its blindness explains nothing at all.
 */
export const DUMP_BLIND_READY_NOTE =
  'Wind Runes, Motes and Fragments are never in an /outputfile inventory dump - the game leaves currency-window items out. Runes count from the looted log; motes and fragments only from a snapshot or paste of the currency window. If a quest is missing here because one reads 0, expand it and state the count by hand.'
