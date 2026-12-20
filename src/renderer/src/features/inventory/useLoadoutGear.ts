// inventory/useLoadoutGear.ts — what each class loadout has equipped (fork #43; the rules are shared/loadoutGear.ts),
// live on the Inventory tab: main's memory for the active character, re-asked on a character switch and pushed on
// every change, and the player's moves on it. Nothing is filed without the player's click (the pending card).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { EMPTY_LOADOUT_GEAR, loadoutTags, staleDaysOf, type FileTarget, type LoadoutGearState, type LoadoutTag } from '@shared/loadoutGear'

export interface LoadoutGearView {
  state: LoadoutGearState
  /** item key (`gearItemKey`) -> the loadouts wearing it */
  tags: ReadonlyMap<string, readonly LoadoutTag[]>
  file: (at: number, to: FileTarget) => void
  add: (name: string) => void
  rename: (id: string, name: string) => void
  forget: (what: { loadout?: string; pending?: number }) => void
  /** a snapshot this many days old is called stale (this character's setting, STALE_DAYS until set) */
  staleDays: number
  setStaleDays: (days: number) => void
}

export function useLoadoutGear(): LoadoutGearView {
  const [state, setState] = useState<LoadoutGearState>(EMPTY_LOADOUT_GEAR)
  useEffect(() => {
    let alive = true
    const ask = (): void => {
      window.eq.getLoadoutGear().then(
        (s) => {
          if (alive) setState(s)
        },
        () => undefined
      )
    }
    ask()
    const offGear = window.eq.onLoadoutGear(setState)
    const offCharacter = window.eq.onCharacter(ask)
    return () => {
      alive = false
      offGear()
      offCharacter()
    }
  }, [])

  const file = useCallback((at: number, to: FileTarget) => {
    window.eq.fileLoadoutGear(at, to).then(setState, () => undefined)
  }, [])
  const add = useCallback((name: string) => {
    window.eq.editLoadoutGear({ add: true, name }).then(setState, () => undefined)
  }, [])
  const rename = useCallback((id: string, name: string) => {
    window.eq.editLoadoutGear({ rename: id, name }).then(setState, () => undefined)
  }, [])
  const forget = useCallback((what: { loadout?: string; pending?: number }) => {
    window.eq.forgetLoadoutGear(what).then(setState, () => undefined)
  }, [])
  const tags = useMemo(() => loadoutTags(state), [state])
  // per character, kept with its loadouts in main (owner, 2026-12-18: "Each character is separate I suppose")
  const staleDays = staleDaysOf(state)
  const setStaleDays = useCallback((days: number) => {
    window.eq.editLoadoutGear({ staleDays: days }).then(setState, () => undefined)
  }, [])
  return { state, tags, file, add, rename, forget, staleDays, setStaleDays }
}
