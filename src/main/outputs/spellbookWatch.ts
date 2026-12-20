// outputs/spellbookWatch.ts — FOLLOW THE SPELLBOOK EXPORT, the way the inventory one is followed (owner, 2026-12-17:
// "or, ya know, just update? don't other pages update once they see the inventory file update? automatically?").
//
// The book's readers (lib/useSpellbookDump.ts: the Spellbook's "I have" chips, the World map's ports, Best in slot's
// buffs, the spell-offer watcher) asked main for the file on mount, on a character switch and on Refresh, and never
// when the game wrote it. So a player who typed `/outputfile spellbook` with the Spellbook open saw the chips stay
// greyed until a tab switch remounted the view. This watches the file through the registry's watch (the same one the
// inventory, achievements and factions dumps use, `registry.ts watchOutputKind`: a first dump, a rewrite, a delete and
// write again) and tells the main window; the readers ask afresh. Main stores nothing: `mapsSpellbook` reads per ask.

import { IPC } from '../../shared/ipc'
import { logConsoleError } from '../errorLog'
import { sendToMain } from '../windows'
import { watchOutputKind, type OutputCharacter, type OutputKindWatch } from './registry'

let watch: OutputKindWatch | null = null

/** Follow this character's spellbook export; null stops. `active` is the session's guard against a watcher that outlives a switch. */
export function followSpellbook(who: OutputCharacter | null, active: () => boolean): void {
  watch?.close()
  watch = null
  if (who === null) return
  watch = watchOutputKind('spellbook', who, {
    onChange: () => sendToMain(IPC.onSpellbookChanged),
    onError: (err) => logConsoleError('[everquest-companion] spellbook watch error', err),
    active
  })
}
