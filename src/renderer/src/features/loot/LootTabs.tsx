// loot/LootTabs.tsx — the Loot tab's two sections, "Ledger | Currencies" (owner, 2026-12-06: "we add currencies tab to
// the loot"). Ledger is LootView, unchanged; Currencies is CurrenciesView. The leveling/LevelingTabs.tsx shape: the
// section rides the history entry a link leaves, else the session's last. A deep link to an item opens Ledger, and so
// does a currency's "Open in Loot" (its item page, the ledger's pane takeover).
//
// WHY TWO SECTIONS AND NOT A CHIP ON THE LEDGER (owner, 2026-12-06: "maybe currencies ends up just being a chip ...
// so that it all remains in 1 spot"): the ledger's table is loot EVENTS (when, item, which mob, which zone), windowed
// at a fixed row height, cut by the timeslice and counted by "Count from". A currency row is a count, where it came
// from and when; none of the ledger's columns would mean anything on it, and a mote's "Unknown" would read as a
// missing loot line. So the section stays, with the ledger's own search box, icons, hover and click.

import { useState, type JSX } from 'react'
import { Box, Stack, Tab, Tabs } from '@mui/material'
import LootView, { type LootViewProps } from './LootView'
import CurrenciesView from './CurrenciesView'
import { useHistoryState } from '../../lib/useViewHistory'

type Section = 'ledger' | 'currencies'

let lastSection: Section = 'ledger'

/** The item the Ledger opens on arrival: the router's deep link, or a currency's "Open in Loot". `n` is the one nonce
 *  LootView keys its focus on, bumped by either. */
interface Focus {
  item: string | null
  n: number
}

export default function LootTabs(props: LootViewProps): JSX.Element {
  const nonce = props.focusNonce ?? 0
  const [section, setSection] = useHistoryState<Section>('loot', 'section', () => ((props.focusItem ?? null) !== null ? 'ledger' : lastSection))
  const [seenNonce, setSeenNonce] = useState(nonce)
  const [focus, setFocus] = useState<Focus>(() => ({ item: props.focusItem ?? null, n: nonce }))
  if (nonce !== seenNonce) {
    setSeenNonce(nonce)
    setFocus((f) => ({ item: props.focusItem ?? null, n: f.n + 1 }))
    lastSection = 'ledger'
    if (section !== 'ledger') setSection('ledger')
  }
  const openInLedger = (item: string): void => {
    setFocus((f) => ({ item, n: f.n + 1 }))
    lastSection = 'ledger'
    setSection('ledger')
  }
  const consumed = (): void => {
    setFocus((f) => ({ ...f, item: null }))
    props.onFocusConsumed?.()
  }
  return (
    <Stack spacing={1.5} sx={{ minWidth: 0, height: '100%', minHeight: 0 }}>
      <Tabs
        value={section}
        onChange={(_e, v: Section) => {
          lastSection = v
          setSection(v)
        }}
        sx={{ minHeight: 32, flexShrink: 0, '& .MuiTab-root': { minHeight: 32, py: 0.5 } }}
      >
        <Tab value="ledger" label="Ledger" data-testid="loot-tab-ledger" />
        <Tab value="currencies" label="Currencies" data-testid="loot-tab-currencies" />
      </Tabs>
      <Box sx={{ flex: 1, minHeight: 0 }}>
        {section === 'currencies' ? (
          <CurrenciesView onOpenLoot={openInLedger} />
        ) : (
          <LootView {...props} focusItem={focus.item} focusNonce={focus.n} onFocusConsumed={consumed} />
        )}
      </Box>
    </Stack>
  )
}
