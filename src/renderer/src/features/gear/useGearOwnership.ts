// gear/useGearOwnership.ts: what this character owns, joined to the gear corpus. Out of gearData.ts
// (2026-12-12) so a reader that only asks what is owned (posky/ownedProgress.ts, which the app's
// always-mounted celebrations read) does not bring the era join's mob data (mobs.json, about 3.5 MB)
// into the file the app loads at startup. gearData.ts hands it on, so the Gear tab's readers import it there.

import { useCallback, useEffect, useRef, useState } from 'react'
import { NO_OWNERSHIP, type OwnershipPayload } from '@shared/planner/ownership'
import { withCollection } from '@shared/owned'
import { OWNED_LOG_MODULE, withLoggedKeys, type OwnedLogSnap } from '@shared/ownedLog'
import { useCollectedItems } from '../collections/useCollected'
import type { CollectedItem } from '@shared/collections/view'
import { isKept } from '@shared/lootDisposition'
import { useLootHistory } from '../loot/useLootHistory'
import { type Kept, kept } from '../../lib/kept'
import { characterEpoch, heldNow, holdFor, type Held } from '../../lib/characterEpoch'
import { useModule } from '../../lib/useModule'
import { gearOwnershipMap, type GearOwnershipMap } from './gearOwnership'

/**
 * WHAT THIS CHARACTER OWNS, joined to the corpus by `row.key`.
 *
 * TWO WITNESSES, TWO CADENCES, ONE MAP. The dump crosses IPC and is re-asked ONLY on
 * `inventory:autoReloaded` (the plannerInventory precedent — main is the one thing that knows
 * which dump belongs to the active character, so the answer is re-asked rather than patched from
 * the push). The loot history is already in this window as a module snapshot and moves with every
 * kill. Both feed ONE memo, so the join is rebuilt when either witness moves and NEVER on a
 * keystroke, a sort, or a drag of the plus-state slider — ownership does not depend on any of
 * those, and a 6,814-row table would re-join on all three.
 *
 * MAIN MEMOIZES ITS HALF ON THE FILE'S IDENTITY (ipc/planner.ts), so re-asking is a stat and not
 * a re-fold. The two caches answer different questions: main's says "the dump has not moved",
 * this one says "neither witness has moved".
 */
export interface GearOwnershipState {
  /** the join, or `null` when this character has never written a dump AND has looted nothing */
  map: GearOwnershipMap | null
  /** the dump's provenance — the path/mtime the payload arrived with, for the freshness line — and its rows,
   *  plus one `collection` row per piece in the collection book (shared/owned.ts) */
  payload: OwnershipPayload
  /** when THIS WINDOW last read the payload (epoch ms), or null before the first read settles */
  readAt: number | null
  /** the pieces in the collection book (shared/owned.ts), for readers of held counts (`useOwnedProgress`) */
  collected: readonly CollectedItem[]
}

/** The last payload this window read, for its character, so a remount paints with it instead of re-rendering on the read. */
let heldPayload: Held<OwnershipPayload> | null = null
const LOOTED_NAMES: Kept<string[]> = { last: null }

/** The same names in the same order (first-loot order, so a grown ledger of known names keeps it). */
const sameNames = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((n, i) => n === b[i])
const OWNERSHIP_MAP: Kept<GearOwnershipMap | null> = { last: null }
/** The export's payload with the collection book's pieces added (shared/owned.ts), kept across instances by content. */
const WITH_COLLECTION: Kept<OwnershipPayload> = { last: null }
/** The export's payload with the keys the log put on the key ring after it (shared/ownedLog.ts), kept across instances. */
const WITH_LOGGED_KEYS: Kept<OwnershipPayload> = { last: null }

/** The same dump (path and mtime) as the held one: keep the held object, so nothing downstream moves. */
const sameDump = (a: OwnershipPayload, b: OwnershipPayload): boolean => a.path === b.path && a.loadedAt === b.loadedAt

export function useGearOwnership(): GearOwnershipState {
  // Another character's payload is never held over (lib/characterEpoch.ts): such a remount starts empty.
  const seed = heldNow(heldPayload)
  const [payload, setPayload] = useState<OwnershipPayload>(seed ?? NO_OWNERSHIP)
  // A remount with a held payload has read it: the re-read below only replaces a dump that moved.
  const [readAt, setReadAt] = useState<number | null>(() => (seed === undefined ? null : Date.now()))
  const history = useLootHistory()
  // The payload object this instance shows; null until it has one.
  const shown = useRef<OwnershipPayload | null>(seed ?? null)

  const read = useCallback((alive: () => boolean) => {
    const asked = characterEpoch()
    void window.eq
      .gearOwnership()
      .then((next) => {
        if (!alive()) return
        const held = heldNow(heldPayload)
        const show = held !== undefined && sameDump(held, next) ? held : next
        if (show === next) heldPayload = holdFor(asked, next)
        if (shown.current === show) return
        shown.current = show
        setPayload(show)
        setReadAt(Date.now())
      })
      .catch(() => {
        /* main never rejects; no dump is an empty payload, not a failure to render */
        if (alive()) setReadAt(Date.now())
      })
  }, [])

  useEffect(() => {
    let alive = true
    const live = (): boolean => alive
    read(live)
    const off = window.eq.onInventoryReload(() => read(live))
    return () => {
      alive = false
      off()
    }
  }, [read])

  // The loot names, deduped before the join so a thousand `Bone Chips` lines cost one key.
  //
  // DESTROYS ARE NOT NAMES HERE (JOS-401, the census). This set answers "does this character OWN
  // one", so a line saying an item left the bags must not be the reason the app says it is owned.
  // It costs nothing in the ordinary case — an item you looted and then destroyed one of is still
  // in the set through its own loot rows — and it is only decisive for an item this log has seen
  // exclusively as a destroy, which is exactly the one the Owned column must not claim.
  //
  // AND NEITHER ARE AUTO-SELLS (JOS-453). `isAcquisition` was the wrong predicate here: it answers
  // "did this drop off a mob", which an auto-sold item did. The Owned column asks something else,
  // and `shared/lootDisposition.ts isKept` is that question — the same law as the destroy, one step
  // earlier, since the item never reached the bags at all. It is not a rounding error: 73% of the
  // owner's 12,045 loot events are `sold`, and 467 distinct base names appear in his log ONLY that
  // way. Each one of them used to print `Looted` in a column that means "you have one".
  // Both kept across remounts (lib/kept.ts): every tab that reads ownership re-asked them per visit.
  // A loot push of a name already held leaves the same list: the last one is kept, so the ownership
  // map below (and every reader memoized on it) does not rebuild for it (efficiency review 2026-12-03).
  const prevNames = LOOTED_NAMES.last
  const lootedNames = kept(LOOTED_NAMES, [history, characterEpoch()], () => {
    // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 3: no served view source answers this yet, so the renderer still derives LootEvent. Becomes a view descriptor when the source lands.
    const next = [...new Set(history.filter(isKept).map((e) => e.item))]
    return prevNames !== null && sameNames(prevNames.value, next) ? prevNames.value : next
  })

  // A piece on a completed collection page is owned though the export never names it (owner, 2026-12-08:
  // collected items "can be take out and put back in at will"): every reader of this hook sees it as a
  // `collection` row (shared/owned.ts). Keyed by the pieces' ids, so every instance shares one payload.
  // A key the log put on the key ring after the export (`<item> has been added to your key ring.`) is on the key ring
  // now: its bag row moves there, or a key ring row is added (shared/ownedLog.ts; the export stays the authority when newer).
  const keyRing = useModule<OwnedLogSnap>(OWNED_LOG_MODULE)?.keyRing
  const exported = kept(WITH_LOGGED_KEYS, [payload, keyRing, characterEpoch()], () => withLoggedKeys(payload, keyRing === undefined ? null : { scribed: [], keyRing, depot: [] }))
  const collected = useCollectedItems(exported)
  const collectedKey = collected.map((c) => `${String(c.itemId)}:${String(c.tier ?? '')}:${c.tierSeenAt ?? ''}:${c.tierFromLog === true ? 'log' : ''}`).join(',')
  const owned = kept(WITH_COLLECTION, [exported, collectedKey, characterEpoch()], () => withCollection(exported, collected))

  const map = kept(OWNERSHIP_MAP, [owned.entries, lootedNames, characterEpoch()], () => {
    if (owned.entries.length === 0 && lootedNames.length === 0) return null
    return gearOwnershipMap(owned.entries, lootedNames)
  })

  return { map, payload: owned, readAt, collected }
}
