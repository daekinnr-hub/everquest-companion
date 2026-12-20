// overlay/useBuffCastOn.ts — where each checked buff was last cast, as this window knows it
// (owner, 2026-12-17: "it should remember where we cast it, unless it was quick buff or group buff
// right?"). The rule is shared/buffCastOn.ts; this is its wiring.
//
// The memory is main's (the settings store, `buffCastOn`, filed under the tailed character), so it
// is read on mount, again on every character notice (a switch is another character's memory), and
// taken from main's push. This window is also the one that NOTES a newer cast: it holds the landings
// (`buffs.active`), and main keeps a note only when it is newer than what it has, so a note sent
// before the first read lands, or sent twice, changes nothing. Only lines checked in the opt-in mode
// are noted: the reminder reads nothing else.

import { useEffect, useState } from 'react'
import { buffAllowAllowed, type BuffAllowPrefs } from '../../../shared/buffAllow'
import { normalizeCastOnMap, noteCastTargets, type CastOnMap } from '../../../shared/buffCastOn'
import type { BuffsSnap } from '../../../shared/buffTypes'

export function useBuffCastOn(buffs: BuffsSnap, allow: BuffAllowPrefs): CastOnMap {
  const [memory, setMemory] = useState<CastOnMap>({})
  useEffect(() => {
    let live = true
    const take = (m: unknown): void => {
      if (live) setMemory(normalizeCastOnMap(m))
    }
    const read = (): void => void window.eqOverlay.getBuffCastOn().then(take, () => undefined)
    read()
    const offPush = window.eqOverlay.onBuffCastOn(take)
    const offChar = window.eqOverlay.onCharacter(read)
    return () => {
      live = false
      offPush()
      offChar()
    }
  }, [])
  useEffect(() => {
    if (!allow.optIn) return
    const notes = noteCastTargets(buffs, (key) => buffAllowAllowed(allow, key), memory)
    if (Object.keys(notes).length === 0) return
    void window.eqOverlay.noteBuffCastOn(notes).then((m) => setMemory(normalizeCastOnMap(m)), () => undefined)
  }, [buffs, allow, memory])
  return memory
}
