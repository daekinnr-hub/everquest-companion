// motes/useMoteScreen.ts — one press of "Read screen", for the Motes section and the overlay alike: ask main for one
// capture (shared/moteScreen.ts), hold what it found until a row is picked or the list is closed. MUI-free.

import { useState } from 'react'
import { putBackCounts } from '../../../../../shared/moteCalcState'
import type { MoteScreenItem, MoteScreenReply } from '../../../../../shared/moteScreen'
import { fillMoteCalc, setMoteCalc } from './moteStore'

export interface MoteScreen {
  busy: boolean
  /** what the last press found, until it is closed */
  found: MoteScreenReply | null
  read: () => void
  pick: (item: MoteScreenItem) => void
  close: () => void
}

export function useMoteScreen(ask: () => Promise<MoteScreenReply>): MoteScreen {
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<MoteScreenReply | null>(null)
  const read = (): void => {
    if (busy) return
    setBusy(true)
    setFound(null)
    void ask()
      .catch((e: unknown): MoteScreenReply => ({ items: [], error: `Could not read the screen: ${e instanceof Error ? e.message : String(e)}` }))
      .then((r) => {
        // The window's own numbers were asked for: counts typed over them go.
        if ((r.currencyRows ?? 0) > 0) setMoteCalc(putBackCounts)
        setFound(r)
        setBusy(false)
      })
  }
  const pick = (item: MoteScreenItem): void => {
    fillMoteCalc(item)
    setFound(null)
  }
  return { busy, found, read, pick, close: () => setFound(null) }
}
