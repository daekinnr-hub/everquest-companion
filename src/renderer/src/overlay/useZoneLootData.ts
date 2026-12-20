// useZoneLootData — what the Zone & loot overlay reads (owner, 2026-11-28): the zone's pack from
// main, the wish list's keys, and the stat board in force. The modules (character, kills, consider,
// loot, respawn, combo) are read in ZoneLootOverlay.tsx with the shared `useOverlayModule`.

import { useEffect, useReducer, useState } from 'react'
import type { ClassAbbr } from '@shared/classCombo'
import { EMPTY_ZONE_LOOT_PACK, type ZoneLootPack } from '@shared/zoneLoot'
import { tierLens, type TierLens } from '@shared/zoneLootStats'
import { BIS_KEY, activeSetup, readBisPrefs } from '../features/gear/bisPrefs'
import { MANA_SIDE_KEY, readManaSide } from '../features/gear/manaSide'
import { useMetVersion } from '../lib/useMetInLog'

/** The zone's pack, asked again on every zone line and when the eras in play move (a box in
 *  Preferences > Expansions, or a release date passing: `useMetVersion`); empty before the log names
 *  a zone. */
export function useZonePack(zone: string): ZoneLootPack {
  const [pack, setPack] = useState<ZoneLootPack>(EMPTY_ZONE_LOOT_PACK)
  const era = useMetVersion()
  useEffect(() => {
    if (zone === '') {
      setPack(EMPTY_ZONE_LOOT_PACK)
      return
    }
    let alive = true
    void window.eqOverlay.getZoneLoot(zone).then(
      (p) => {
        if (alive) setPack(p)
      },
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [zone, era])
  return pack
}

/** The active character's wish list as item keys, kept fresh across windows, and the heart's toggle. */
export function useWishKeys(): { keys: ReadonlySet<string>; toggle: (name: string) => void } {
  const [keys, setKeys] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    let alive = true
    const read = (): void => {
      void window.eqOverlay.getWishKeys().then((k) => {
        if (alive) setKeys(new Set(k))
      })
    }
    read()
    const offChanged = window.eqOverlay.onWishlistChanged(read)
    const offChar = window.eqOverlay.onCharacter(read)
    return () => {
      alive = false
      offChanged()
      offChar()
    }
  }, [])
  const toggle = (name: string): void => {
    void window.eqOverlay.toggleWish(name).then((k) => setKeys(new Set(k)))
  }
  return { keys, toggle }
}

/**
 * The stat tiers: the player's Best in Slot board when they made one, else the board's default for
 * the current character's classes (Gear > Best in Slot, `eq.gear.tiers`). Read again when that tab
 * saves, in either window (a `storage` event).
 */
export function useTierLens(classes: readonly ClassAbbr[], enabled: boolean): TierLens | null {
  const [prefs, setPrefs] = useState(readBisPrefs)
  // Which of INT and WIS gives the mana (the sheet's answer, `manaSide.ts`) is read on each render; this asks for one.
  const [, sideMoved] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!enabled) return
    setPrefs(readBisPrefs())
    const onStorage = (e: StorageEvent): void => {
      if (e.key === BIS_KEY) setPrefs(readBisPrefs())
      if (e.key === MANA_SIDE_KEY) sideMoved()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [enabled])
  if (!enabled) return null
  const setup = activeSetup(prefs, classes)
  return tierLens(setup.board, classes, setup.split, readManaSide(classes))
}
