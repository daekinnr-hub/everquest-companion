// mainCardDrops — the mob hover card's drop lines as the MAIN window draws them: each with its item
// icon before the name (owner, 2026-12-15: "find all pages we are not showing item icons and fix
// it"). The card itself (lib/hoverCards.tsx) is MUI-free and shared with the overlays, which have no
// item-marks bridge, so the icon is the caller's to hand in. Module scope: one identity for the
// window's life, like `mainMobLookup`, so a Timers row's once-a-second render rebuilds nothing.

import type { ReactNode } from 'react'
import type { MobCardDrops } from './hoverCards'
import { ItemIcon } from './ItemIcon'

/** The icon on a card's drop line: 16 px, centred on the line, a small gap before the name. */
export const mainCardIcon = (item: string): ReactNode => <ItemIcon name={item} size={16} inline sx={{ mr: 0.5 }} />

/** A main-window card's drops: the card's own lists and counts, with the icons. */
export const MAIN_CARD_DROPS: MobCardDrops = { icon: mainCardIcon }
