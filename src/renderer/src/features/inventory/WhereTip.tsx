// inventory/WhereTip.tsx — a held count wrapped in its "Where: ..." hover (owner 2026-12-07: "can we say on hover where
// they are please?"). No hover, and no hand cursor, when the exports hold none of the item.

import type { JSX, ReactElement } from 'react'
import { Tooltip } from '../../lib/Tooltip'
import { useHeldWhere } from './useHeldWhere'

export function WhereTip({ name, sinceExport, children }: { name: string; sinceExport?: number; children: ReactElement }): JSX.Element {
  const where = useHeldWhere()
  const line = where(name, sinceExport)
  return line === '' ? children : <Tooltip title={line}>{children}</Tooltip>
}
