// HiddenByFiltersNote — "N items hidden by filters": the one line a list says when a filter that is set once and
// remembered (a tab's Era chip) keeps rows off it that the player would look for (owner, 2026-12-14, on his own
// looted and held items leaving a list when their expansion is unticked: "just say N items hidden by filters or
// something"). Draws nothing at 0. One look for every list that says it: Gear, Loot, the Wish list, Tradeskills.
// The count leads the line, after the dot when asked (the Wish list e2e reads it back as a number).
//
// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15, AGENTS.md "UI conventions"): a rule that takes rows off
// a list names itself here. With `reason` the line reads "N hidden: <reason>", and with `onShow` it ends in a
// "Show" link that switches the rule off, so the count and the way back sit together.

import type { JSX } from 'react'
import { Link, Typography } from '@mui/material'

export interface HiddenByFiltersNoteProps {
  count: number
  /** What is hidden, one and many: "item"/"items" unless said ("of your items", "recipes"). */
  one?: string
  many?: string
  /** Which rule hid them, in a few words ("not for your deity (Tunare)"): the line reads "N hidden: <reason>". */
  reason?: string
  /** Switches the rule off; draws a "Show" link after the line. */
  onShow?: () => void
  /** The hover: which filter, and how to list them again. */
  title?: string
  testId?: string
  /** In a line of "·"-separated pieces (the Gear count line): lead with the dot. */
  dot?: boolean
}

export function HiddenByFiltersNote({ count, one = 'item', many = 'items', reason, onShow, title, testId, dot = false }: HiddenByFiltersNoteProps): JSX.Element | null {
  if (count <= 0) return null
  const said = reason === undefined ? `${String(count)} ${count === 1 ? one : many} hidden by filters` : `${String(count)} hidden: ${reason}`
  return (
    <Typography variant="caption" title={title} data-testid={testId} sx={{ color: 'text.secondary', flexShrink: 0, whiteSpace: 'nowrap' }}>
      {`${dot ? '· ' : ''}${said}`}
      {onShow !== undefined && (
        <>
          {' · '}
          <Link
            component="button"
            variant="caption"
            onClick={onShow}
            data-testid={testId === undefined ? undefined : `${testId}-show`}
            sx={{ verticalAlign: 'baseline' }}
          >
            Show
          </Link>
        </>
      )}
    </Typography>
  )
}
