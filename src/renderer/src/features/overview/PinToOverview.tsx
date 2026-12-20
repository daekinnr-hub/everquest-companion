// PinToOverview — "Pin to Overview": a tab's current filters, frozen into a new Overview widget of
// that tab's type (plan Phase 2; Bazaar first, Loot and Timers on 2026-11-28). Each press adds
// another widget, so a player can keep several there.

import { type JSX, useState } from 'react'
import { Button, Snackbar } from '@mui/material'
import PushPinIcon from '@mui/icons-material/PushPin'
import { addOverviewWidget, overviewAddedRoom } from '@shared/overviewLayout'
import type { OverviewAddableType, OverviewSettingsByType } from '@shared/overviewAddable'
import { Tooltip } from '../../lib/Tooltip'
import { useOverviewLayout } from './useOverviewLayout'

interface Props<T extends OverviewAddableType> {
  type: T
  /** The tab's filters as the widget's settings, read at the press. */
  settings: () => OverviewSettingsByType[T]
  /** The button's tooltip: what gets pinned. */
  hint: string
  /** Why the tab has nothing to pin right now; the button is disabled while set. */
  blocked?: string | null
  testId: string
  /** A native `title` instead of a tooltip popper: for a toolbar that mounts none (the Loot
   *  ledger's JOS-127 rule: a popper over the toolbar ate clicks aimed at its controls). */
  plainTitle?: boolean
}

export interface OverviewPin {
  /** Adds the widget. */
  pin: () => void
  disabled: boolean
  /** What pinning adds, or why it cannot. */
  title: string
  /** "Pinned to Overview", for a moment after a press: draw it wherever the press was made from. */
  said: JSX.Element
}

/** The pin itself, for a control that is not this file's button (the Auction House tab's menu line). */
export function usePinToOverview<T extends OverviewAddableType>({ type, settings, hint, blocked = null }: Pick<Props<T>, 'type' | 'settings' | 'hint' | 'blocked'>): OverviewPin {
  const { layout, save } = useOverviewLayout()
  const [done, setDone] = useState(false)
  const full = layout !== null && overviewAddedRoom(layout) <= 0
  return {
    disabled: layout === null || full || blocked !== null,
    title: full ? 'Overview is full - remove a widget there first.' : (blocked ?? hint),
    pin: () => {
      if (layout === null) return
      const next = addOverviewWidget(layout, type, settings())
      if (next.id === null) return
      save(next.layout)
      setDone(true)
    },
    said: (
      <Snackbar
        open={done}
        autoHideDuration={2500}
        onClose={() => {
          setDone(false)
        }}
        message="Pinned to Overview"
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    )
  }
}

export function PinToOverview<T extends OverviewAddableType>({ testId, plainTitle = false, ...of }: Props<T>): JSX.Element {
  const { pin, disabled, title, said } = usePinToOverview(of)
  const button = (
    <span title={plainTitle ? title : undefined}>
      <Button
        size="small"
        variant="outlined"
        startIcon={<PushPinIcon sx={{ fontSize: 16 }} />}
        disabled={disabled}
        data-testid={testId}
        onClick={pin}
      >
        Pin to Overview
      </Button>
    </span>
  )
  return (
    <>
      {plainTitle ? button : <Tooltip title={title}>{button}</Tooltip>}
      {said}
    </>
  )
}
