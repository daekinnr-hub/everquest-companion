// leveling/guide/useGuidePrefs.ts — the guide's settings, remembered (localStorage, machine-local,
// live across windows through `useRawPref`). One key for the whole set; `sanitizeGuidePrefs` reads
// a stale or broken value as the defaults. Shared by the Leveling Guide tab and the Maps tab.
//
// SPEED (owner, 2026-11-29: "VERY SLOW to change between level, gold, and motes"): a pick keeps
// every part it did not change the same object (`sharePrefParts`), so the log's guide rows are not
// folded again, and `set` is one function for the hook's life, so memoized views keep their props.

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { GuidePrefs } from '@shared/levelingGuide'
import { sanitizeGuidePrefs, sharePrefParts } from '@shared/levelingGuidePrefs'
import { useRawPref } from '../../combat/useCombatPrefs'

const KEY = 'eq.leveling.guide'

function parse(raw: string | null): unknown {
  if (raw === null || raw === '') return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

export function useGuidePrefs(): [GuidePrefs, (patch: Partial<GuidePrefs>) => void] {
  const [raw, setRaw] = useRawPref(KEY)
  // the stored text and what it read as; a new text is read against the last settings
  const [held, setHeld] = useState(() => ({ raw, prefs: sanitizeGuidePrefs(parse(raw)) }))
  let prefs = held.prefs
  if (held.raw !== raw) {
    prefs = sharePrefParts(held.prefs, sanitizeGuidePrefs(parse(raw)))
    setHeld({ raw, prefs })
  }
  const latest = useRef(prefs)
  useLayoutEffect(() => {
    latest.current = prefs
  }, [prefs])
  const set = useCallback(
    (patch: Partial<GuidePrefs>) => {
      try {
        setRaw(JSON.stringify({ ...latest.current, ...patch }))
      } catch {
        // storage refused: the click does nothing this time rather than throwing in a handler
      }
    },
    [setRaw]
  )
  return [prefs, set]
}
