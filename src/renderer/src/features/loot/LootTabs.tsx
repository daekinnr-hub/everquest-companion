// loot/LootTabs.tsx — the Loot tab's sections, "Ledger | Currencies | Motes". Ledger is LootView, unchanged; Motes is the
// mote and fragment calculator (motes/MotesView.tsx, Malkil via the owner, 2026-12-16), which an item's page opens too
// (lootSection.ts). Currencies was the currency window here from 2026-12-06 ("we add currencies tab to the loot") until
// the owner moved it to the Inventory tab, 2026-12-17 ("maybe loot currencies should move to inventory and incorporated
// into that ?"): it is the Currencies place there (inventory/useCurrencyItems.ts). The tab came back the same day as a
// signpost only ("put the currencies tab back and just say the 'moved to inventory' style link thing"): one line and
// the one link into Inventory > Currencies (lib/currenciesLink.tsx, the item page's door), so Back returns here.
// The leveling/LevelingTabs.tsx shape: the section rides the history entry a link leaves, else the session's last.
// A deep link to an item opens Ledger, and so does a mote's "Open in Loot" (its item page, the ledger's pane takeover).

import { useState, type JSX } from 'react'
import { Box, Link, Stack, Tab, Typography } from '@mui/material'
import { SectionTabs } from '../../components/SectionTabs'
import LootView, { type LootViewProps } from './LootView'
import { lastLootSection, setLastLootSection, useMotesAsks, type LootSection } from './lootSection'
import MotesView from './motes/MotesView'
import { useHistoryState } from '../../lib/useViewHistory'
import { useCurrenciesLink } from '../../lib/currenciesLink'

/** The item the Ledger opens on arrival: the router's deep link, or a mote's "Open in Loot". `n` is the one nonce
 *  LootView keys its focus on, bumped by either. */
interface Focus {
  item: string | null
  n: number
}

export default function LootTabs(props: LootViewProps): JSX.Element {
  const nonce = props.focusNonce ?? 0
  const [section, setSection] = useHistoryState<LootSection>('loot', 'section', () => ((props.focusItem ?? null) !== null ? 'ledger' : lastLootSection()))
  const asks = useMotesAsks()
  const [seenAsks, setSeenAsks] = useState(asks)
  if (asks !== seenAsks) {
    setSeenAsks(asks)
    setSection('motes')
  }
  const [seenNonce, setSeenNonce] = useState(nonce)
  const [focus, setFocus] = useState<Focus>(() => ({ item: props.focusItem ?? null, n: nonce }))
  if (nonce !== seenNonce) {
    setSeenNonce(nonce)
    setFocus((f) => ({ item: props.focusItem ?? null, n: f.n + 1 }))
    setLastLootSection('ledger')
    if (section !== 'ledger') setSection('ledger')
  }
  const openInLedger = (item: string): void => {
    setFocus((f) => ({ item, n: f.n + 1 }))
    setLastLootSection('ledger')
    setSection('ledger')
  }
  const consumed = (): void => {
    setFocus((f) => ({ ...f, item: null }))
    props.onFocusConsumed?.()
  }
  return (
    <Stack spacing={1.5} sx={{ minWidth: 0, height: '100%', minHeight: 0 }}>
      <SectionTabs
        value={section}
        onChange={(_e, v: LootSection) => {
          setLastLootSection(v)
          setSection(v)
        }}
      >
        <Tab value="ledger" label="Ledger" data-testid="loot-tab-ledger" />
        <Tab value="currencies" label="Currencies" data-testid="loot-tab-currencies" />
        <Tab value="motes" label="Motes" data-testid="loot-tab-motes" />
      </SectionTabs>
      <Box sx={{ flex: 1, minHeight: 0 }}>
        {section === 'currencies' && <CurrenciesMoved />}
        {section === 'motes' && <MotesView onOpenLoot={openInLedger} />}
        {section === 'ledger' && <LootView {...props} focusItem={focus.item} focusNonce={focus.n} onFocusConsumed={consumed} />}
      </Box>
    </Stack>
  )
}

/** The Currencies section's whole body since it moved: one line, one link (the Inventory tab with Currencies pressed). */
function CurrenciesMoved(): JSX.Element {
  const open = useCurrenciesLink()
  return (
    <Typography variant="body2" color="text.secondary" data-testid="loot-currencies-moved">
      Currencies moved to the Inventory tab.{' '}
      {open !== null && (
        <Link component="button" variant="body2" onClick={open} data-testid="loot-currencies-open" sx={{ verticalAlign: 'baseline' }}>
          Open Inventory &gt; Currencies
        </Link>
      )}
    </Typography>
  )
}
