// wishlist/WishStar.tsx — the wish list as a STAR, for dense rows (owner, 2026-12-06, on the
// Tradeskills tab: "maybe show favorites somewhere?", then "or wishlists or something"). The star
// is not a second list: it adds the item to the one wish list (useWishlist, the list Gear, Loot and
// the Wish list tab read) and a second click takes it off, exactly as WishToggle.tsx does. It
// exists only because a 168px "Add to wish list" button does not fit a recipe row, a search result
// or a tile's "Next:" line; where there is room (the recipe panel, the plan's head) the full button
// stays. Both spell their hover from WishToggle's one pair of sentences, so the two cannot drift.

import type { JSX } from 'react'
import { IconButton } from '@mui/material'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import { WISH_ADD_TITLE, WISH_REMOVE_TITLE } from './WishToggle'

/** The star's hover: the action the click takes, never the state (WishToggle's rule). */
export function wishStarTitle(wished: boolean): string {
  return wished ? WISH_REMOVE_TITLE : WISH_ADD_TITLE
}

export interface WishStarProps {
  /** the item's name, for the accessible label */
  name: string
  /** on the wish list now: the star is lit and a click removes it */
  wished: boolean
  testId: string
  onToggle: () => void
}

/**
 * A lit or hollow star. The click stops at the star: its hosts are rows whose own click picks or
 * opens something, and a wish must not do that too. `data-wished` is the machine-readable state.
 */
export default function WishStar({ name, wished, testId, onToggle }: WishStarProps): JSX.Element {
  return (
    <IconButton
      size="small"
      data-testid={testId}
      data-wished={wished ? 'true' : undefined}
      aria-label={wished ? `Remove ${name} from your wish list` : `Add ${name} to your wish list`}
      title={wishStarTitle(wished)}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      sx={{ color: wished ? 'warning.main' : 'text.disabled', p: 0.25, flexShrink: 0 }}
    >
      {wished ? <StarIcon fontSize="inherit" /> : <StarBorderIcon fontSize="inherit" />}
    </IconButton>
  )
}
