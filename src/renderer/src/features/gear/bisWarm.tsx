// gear/bisWarm.tsx — WARM THE BEST IN SLOT SHEET (owner, 2026-12-15: "best in slot page loads REALLY slow";
// audits/2026-12-15-bis-speed.md). The first open of the tab searched the whole sheet (about 2 s blocked in a release
// build). Once the engine is up and the window is idle, `BisWarmWatch` is mounted for the window's life: it works the
// sheet out once, then again only when something the sheet is made of moved (an export, new loot, a board or slider
// change, the deity, the level), 5 s after it settles, and never while Best in slot is open. No timer: with nothing
// moved there is no work (the owner plays with the app open; audits/2026-12-05-resource-diet.md). Eager and small: the
// watch and the sheet's code are the lazy `BisWarmSheet` module, fetched with the rest of the tabs (lazyTab.tsx).

import { Suspense, useEffect, useState, type JSX } from 'react'
import type { View } from '../../appViews'
import { lazyView, whenEngineUp } from '../../lazyTab'

const Watch = lazyView(async () => ({ default: (await import('./BisWarmSheet')).BisWarmWatch }))

/** After the engine is up, how long before the watch starts (and warms the first time). */
const FIRST_MS = 5_000

/** Mounts the watch once the engine is up and the window idle; it does the rest. */
export function BisWarm({ view }: { view: View }): JSX.Element | null {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let idleId: number | undefined
    const off = whenEngineUp(() => {
      if (timer !== undefined) return
      timer = setTimeout(() => {
        if (typeof requestIdleCallback === 'function') idleId = requestIdleCallback(() => setOn(true), { timeout: 5_000 })
        else setOn(true)
      }, FIRST_MS)
    })
    return () => {
      off()
      clearTimeout(timer)
      if (idleId !== undefined) cancelIdleCallback(idleId)
    }
  }, [])
  if (!on) return null
  return (
    <Suspense fallback={null}>
      <Watch view={view} />
    </Suspense>
  )
}
