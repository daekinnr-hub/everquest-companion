// lib/useSpellbookDump.ts — THE CHARACTER'S SPELLBOOK AS THE APP KNOWS IT: the last `/outputfile spellbook`
// plus every spell the log saw scribed after it (shared/ownedLog.ts; the dump stays the authority when
// newer). The Spellbook's "I have" chips and the World map's ports read it here.
//
// Asked fresh when `on` turns true, on Refresh, on a character switch, and whenever the game writes the export again
// (main follows the file, src/main/outputs/spellbookWatch.ts; owner, 2026-12-17: "just update?"). An answer belongs to the
// character it was asked for (characterEpoch.ts) and to the last ask, so a late reply shows nobody
// else's book.

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SpellbookSnapshot } from '@shared/outputs/spellbook'
import { bookWithScribed, OWNED_LOG_MODULE, type OwnedLogSnap } from '@shared/ownedLog'
import { characterEpoch, heldNow, holdFor, type Held } from './characterEpoch'
import { useModule } from './useModule'

interface Answer {
  book: SpellbookSnapshot | null
  /** epoch ms the answer arrived: when the app last read the file */
  readAt: number
}

export interface SpellbookDump {
  /** the book; null when this character has no readable dump; undefined until the answer */
  book: SpellbookSnapshot | null | undefined
  /** when the app read it, for the freshness line; null before that and with no dump */
  readAt: number | null
  refresh: () => void
}

/**
 * The last answer, kept for the next mount (owner, 2026-12-15: "best in slot page loads REALLY slow"): a remount shows it
 * while it asks again, so a reader does not draw "no book yet" and then the book, working out everything it feeds twice
 * (Best in slot's buffs searched the sheet again on every visit). Another character's answer is never shown (`heldNow`).
 */
let LAST: Held<Answer> | null = null

export function useSpellbookDump(on = true): SpellbookDump {
  const [held, setHeld] = useState<Held<Answer> | null>(() => LAST)
  const [asks, setAsks] = useState(0)
  const refresh = useCallback(() => setAsks((n) => n + 1), [])
  useEffect(() => (on ? window.eq.onCharacter(refresh) : undefined), [on, refresh])
  useEffect(() => (on ? window.eq.onSpellbookChanged(refresh) : undefined), [on, refresh])
  useEffect(() => {
    if (!on) return undefined
    let live = true
    const epoch = characterEpoch()
    const answer = (book: SpellbookSnapshot | null): void => {
      const next = holdFor(epoch, { book, readAt: Date.now() })
      if (next !== null) LAST = next
      if (live) setHeld(next)
    }
    // A failed read is no book: every reader then says what to type rather than guessing.
    void window.eq.getSpellbook().then(answer, () => answer(null))
    return () => {
      live = false
    }
  }, [on, asks])
  const got = heldNow(held)
  const log = useModule<OwnedLogSnap>(OWNED_LOG_MODULE)
  const dump = got?.book
  const book = useMemo(() => (dump === undefined ? undefined : bookWithScribed(dump, log)), [dump, log])
  return { book, readAt: dump ? (got?.readAt ?? null) : null, refresh }
}
