// loot/LootTabs.tsx — the Loot tab's two sections, "Ledger | Currencies" (owner, 2026-12-06: "we add currencies tab to
// the loot"). Ledger is LootView, unchanged; Currencies is CurrenciesView. The leveling/LevelingTabs.tsx shape: the
// section rides the history entry a link leaves, else the session's last. A deep link to an item opens Ledger.

import { useState, type JSX } from 'react'
import { Box, Stack, Tab, Tabs } from '@mui/material'
import LootView, { type LootViewProps } from './LootView'
import CurrenciesView from './CurrenciesView'
import { useHistoryState } from '../../lib/useViewHistory'

type Section = 'ledger' | 'currencies'

let lastSection: Section = 'ledger'

export default function LootTabs(props: LootViewProps): JSX.Element {
  const nonce = props.focusNonce ?? 0
  const [section, setSection] = useHistoryState<Section>('loot', 'section', () => ((props.focusItem ?? null) !== null ? 'ledger' : lastSection))
  const [seenNonce, setSeenNonce] = useState(nonce)
  if (nonce !== seenNonce) {
    setSeenNonce(nonce)
    lastSection = 'ledger'
    if (section !== 'ledger') setSection('ledger')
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
      <Box sx={{ flex: 1, minHeight: 0 }}>{section === 'currencies' ? <CurrenciesView /> : <LootView {...props} />}</Box>
    </Stack>
  )
}
