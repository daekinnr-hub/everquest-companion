// loadoutGear.ts — the main half of WHAT EACH LOADOUT HAS EQUIPPED (fork #43; the rules are shared/loadoutGear.ts).
//
// Every inventory read (startup, the watch, the manual Reload) keeps the export's worn slots as a PENDING snapshot for
// the active character, at the file's own time, with the character's own `/who` row nearest before it, read from the
// log's tail (shared/loadoutWho.ts). Nothing is filed here: the player files each export on the Inventory tab
// (`loadoutGear:file`, ipc/loadoutGear.ts). The app only reads the export and the log; it writes nothing to game files.
//
// Kept in the settings store under `loadoutGear`, by main's `characterId` (the `buffCastOn` precedent): additive
// and optional, absent reads as nothing remembered, no schema bump. The renderer's payloads are checked in the IPC.

import { IPC } from '../shared/ipc'
import { groupNames } from '../shared/characterAliases'
import { normalizeLoadoutGearStore, noteExport, withCharacter, EMPTY_LOADOUT_GEAR, type GearSnapshot, type LoadoutGearState, type PendingExport } from '../shared/loadoutGear'
import { ownWhoBefore } from '../shared/loadoutWho'
import type { CharacterRef } from '../shared/types'
import { readTail } from './inventory/logOutflow'
import { settingsStore } from './store'
import { sendToMain } from './windows'

/** How much of the live log is searched for the export's `/who`: the player types it just before the export. */
const WHO_TAIL_BYTES = 8 * 1024 * 1024

export function getLoadoutGear(charId: string): LoadoutGearState {
  if (charId === '') return EMPTY_LOADOUT_GEAR
  return normalizeLoadoutGearStore(settingsStore.get('loadoutGear'))[charId] ?? EMPTY_LOADOUT_GEAR
}

/** Apply one move to a character's state; writes, and pushes when `announce`, only when it moved. */
export function updateLoadoutGear(charId: string, move: (s: LoadoutGearState) => LoadoutGearState, announce = true): LoadoutGearState {
  if (charId === '') return EMPTY_LOADOUT_GEAR
  const all = normalizeLoadoutGearStore(settingsStore.get('loadoutGear'))
  const prev = all[charId] ?? EMPTY_LOADOUT_GEAR
  const next = move(prev)
  if (next === prev) return prev
  settingsStore.set('loadoutGear', withCharacter(all, charId, next))
  if (announce) sendToMain(IPC.onLoadoutGear, next)
  return next
}

/** The export with its `/who`: the character's own row nearest before it in the log's tail, when there is one. */
function withWho(worn: GearSnapshot, ref: CharacterRef | null): PendingExport {
  const tail = ref === null ? null : readTail(ref.logPath, WHO_TAIL_BYTES)
  const who = tail === null || ref === null ? null : ownWhoBefore(tail.text, groupNames(ref), worn.at)
  return who === null ? worn : { ...worn, who }
}

/**
 * Keep an inventory read's worn slots (`InventoryLoadResult.worn`) as a pending export for the character; a no-op
 * when that export is not newer than the newest ever kept, or wears nothing. Never throws into the read.
 *
 * `announce` is false for the read inside a character switch (session.ts `attachCharacter`): that read runs BEFORE
 * `onCharacter` goes out, so a push then would reach a window still showing the OLD character. The window asks
 * again on `onCharacter` (useLoadoutGear.ts).
 */
export function noteInventoryGear(charId: string, worn: GearSnapshot, announce: boolean, ref: CharacterRef | null): void {
  try {
    if (!Number.isFinite(worn.at) || worn.slots.length === 0 || worn.at <= (getLoadoutGear(charId).seen ?? 0)) return
    const exp = withWho(worn, ref)
    updateLoadoutGear(charId, (s) => noteExport(s, exp), announce)
  } catch {
    // a remembered loadout is a convenience: a failure here must never cost the inventory read
  }
}
