// gear/VoidMoteView.tsx — where a void mote is best spent on what you wear: the gear area's Void motes tab, and the
// Mote calculator's Best use (owner, 2026-12-16: "can we somehow merge their functionality ?"; loot/motes/MotesView.tsx).
// One component, one stored choice: both show the same thing.
//
// A TAB OF ITS OWN (owner, 2026-11-19). The list first shipped as a panel over the Gear tab's
// table, opened by a chip on its count line: a second list, with its own picks and order, on a
// page whose subject is the whole item catalog. It asks about the handful of things you WEAR, so it
// sits beside Exaltations and Character, with the whole tab to itself.
//
// IT OWNS NOTHING BUT THE LAYOUT. What is worn is the Gear tab's own join (`useGearCompare`, read
// at base: a mote row scales its item at the item's own `+N`), the classes are the area's shared
// pick (`useGearClasses`), and the list is `VoidMotePanel`, which any other host could mount.

import { useMemo, type JSX } from 'react'
import { Box } from '@mui/material'
import { ITEM_UPGRADE_BASE } from '@shared/itemUpgrade'
import OutputKindLine from '../../components/OutputKindLine'
import { useMotesLink } from '../../lib/motesLink'
import { fillMoteCalc } from '../loot/motes/moteStore'
import { useTokenStatus } from '../loot/useTokenStatus'
import { useGearClasses, useGearCompare, useGearIndex } from './gearData'
import { useVoidMotePrefs } from './useGearPrefs'
import VoidMotePanel, { type MoteItem } from './VoidMotePanel'

export interface VoidMoteViewProps {
  /** an item name opens its Loot drill-down, as everywhere in the gear area */
  onOpenLoot?: (item: string) => void
  /** it is drawn inside the mote calculator, so a row's "Cost" needs no way there */
  inCalculator?: boolean
}

/** A row's "Cost": the calculator's steps for that item. Undefined where no app publishes the way there. */
function useCost(inCalculator: boolean): ((item: MoteItem) => void) | undefined {
  const openMotes = useMotesLink()
  if (!inCalculator && openMotes === null) return undefined
  return (item) => {
    fillMoteCalc(item)
    if (!inCalculator) openMotes?.()
  }
}

export default function VoidMoteView({ onOpenLoot, inCalculator = false }: VoidMoteViewProps = {}): JSX.Element {
  const { rows, ready, refused } = useGearIndex()
  const classes = useGearClasses()
  const compare = useGearCompare(rows, ITEM_UPGRADE_BASE)
  const [motes, setMotes] = useVoidMotePrefs()
  const { motesHeld: touched, beyondHeld: beyond } = useTokenStatus().void
  const held = useMemo(() => ({ touched, beyond }), [touched, beyond])
  const onCost = useCost(inCalculator)

  return (
    <Box data-testid="void-motes-view" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, height: '100%', minHeight: 0 }}>
      {/* The list is only as true as the dump is fresh: the Gear tab's own line, for the same file. */}
      <OutputKindLine kind="inventory" quiet testId="void-motes-dump-line" />
      <VoidMotePanel
        compare={compare}
        indexReady={ready}
        indexRefused={refused}
        classes={classes.classes}
        motes={motes}
        setMotes={setMotes}
        held={held}
        onOpenLoot={onOpenLoot}
        onCost={onCost}
      />
    </Box>
  )
}
