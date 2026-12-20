import { useCallback, useEffect, useRef, useState } from 'react'
import type { SpellCopytextFilters, SpellCopytextResult } from '@shared/spellCopytext'

/**
 * The scrolls that match. A filter change or a fresh export keeps the list that is up until the new one lands; another
 * character's list goes at once. `null` filters (a range nothing can match) ask nothing and change nothing.
 */
export function useSpellCopytext(filters: SpellCopytextFilters | null): {
  result: SpellCopytextResult | null
  refresh: () => void
} {
  const [result, setResult] = useState<SpellCopytextResult | null>(null)
  const sequence = useRef(0)
  const forget = useCallback(() => { ++sequence.current }, [])
  const refresh = useCallback(() => {
    const request = ++sequence.current
    if (filters === null) return
    const land = (next: SpellCopytextResult): void => {
      if (sequence.current === request) setResult(next)
    }
    void window.eq.spellCopytext(filters).then(land, () => land({ status: 'error', rows: [], loadedAt: null }))
  }, [filters])
  useEffect(() => {
    refresh()
    const offInventory = window.eq.onInventoryReload(refresh)
    const offCharacter = window.eq.onCharacter(() => {
      setResult(null)
      refresh()
    })
    return () => {
      forget()
      offInventory()
      offCharacter()
    }
  }, [refresh, forget])
  return { result, refresh }
}
