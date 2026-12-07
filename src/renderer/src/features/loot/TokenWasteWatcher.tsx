// loot/TokenWasteWatcher.tsx — the overlay toast when a crawl earns no token progress (owner, 2026-12-06, on the token
// card mockup: "M1. Maybe B and C?"; C carried this alert). It fires on the game's own line, `You were unable to receive
// the task for a new Dungeon Crawlers Reincarnation Token because you already have a token.`, so nothing is guessed.
//
// THE CELEBRATIONS LAW (useLevelUpToast): once per LIVE line, and the first snapshot is a silent baseline, so launch
// replays none of the 36 old refusals. A character switch rebuilds the world, so its first snapshot is a baseline too.

import { useEffect, useRef } from 'react'
import type { ProgressionSnap } from '@shared/types'
import { CRAWL_WASTED_TOAST, newestRefusal, refusalsAfter } from '@shared/reincarnationTokens'
import { useModule } from '../../lib/useModule'

export default function TokenWasteWatcher(): null {
  const prog = useModule<ProgressionSnap>('progression')
  const tokenTs = prog?.tokenTs
  const tokenStep = prog?.tokenStep
  // undefined = no baseline yet; null = a baseline of "no refusal in the log"
  const baseline = useRef<number | null | undefined>(undefined)

  useEffect(
    () =>
      window.eq.onCharacter(() => {
        baseline.current = undefined
      }),
    []
  )

  useEffect(() => {
    if (prog === undefined || prog === null) return
    const ts = tokenTs ?? []
    const steps = tokenStep ?? []
    const before = baseline.current
    baseline.current = newestRefusal(ts, steps) ?? before ?? null
    if (before === undefined) return
    for (const t of refusalsAfter(ts, steps, before ?? -Infinity)) {
      window.eq.showToast({
        id: `tokenWasted:${String(t)}`,
        kind: 'tokenWasted',
        title: CRAWL_WASTED_TOAST.title,
        subtitle: CRAWL_WASTED_TOAST.subtitle,
        // the Leveling tab carries the token card's zones and rules
        focus: { view: 'leveling' }
      })
    }
  }, [prog, tokenTs, tokenStep])

  return null
}
