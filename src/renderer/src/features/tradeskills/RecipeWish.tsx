// tradeskills/RecipeWish.tsx — a crafted item on the wish list, from the Tradeskills section
// (owner, 2026-11-20: "perhaps people can 'wishlist' a crafted item in some way so they can work
// towards it").
//
// The control is the app's one wish control (`wishlist/WishToggle.tsx`), the same words and the
// same toggle as on the Gear table and the Loot item page; this file only says which item. The
// wish is the plain item wish those two write (`wishSearch.wishFromGear`, keyed by the item's
// key), so the Wish list tab reads it as it reads theirs, and one item is one wish whichever tab
// added it. Home's "Working towards" panel (HomeWished.tsx) lists the wished items a recipe makes.
//
// Nothing is drawn until the wish list has loaded: before that "not wished" would be a default,
// and the control would offer the wrong action (the Loot item page's rule).

import type { JSX } from 'react'
import { hasWish } from '@shared/planner/wishlist'
import type { BookRecipe } from '@shared/tradeskillBook'
import WishStar from '../wishlist/WishStar'
import WishToggle from '../wishlist/WishToggle'
import { useWishlist } from '../wishlist/useWishlist'
import { wishFromGear } from '../wishlist/wishSearch'

type WishedItem = Pick<BookRecipe, 'key' | 'item'>

/** The wish list's state for one item and the one door that flips it; null until the list has loaded. */
function useRecipeWish(recipe: WishedItem): { wished: boolean; toggle: () => void } | null {
  const wishlist = useWishlist()
  if (!wishlist.ready) return null
  const wished = hasWish(wishlist.list, recipe.key)
  return {
    wished,
    toggle: () => {
      if (wished) wishlist.remove(recipe.key)
      else wishlist.add(wishFromGear({ key: recipe.key, name: recipe.item }, Date.now()))
    }
  }
}

/** Adds the recipe's item to the wish list, or takes it off. `testId` names the surface it sits on. */
export function RecipeWish({ recipe, testId }: { recipe: WishedItem; testId: string }): JSX.Element | null {
  const wish = useRecipeWish(recipe)
  if (wish === null) return null
  return <WishToggle name={recipe.item} wished={wish.wished} testId={testId} onToggle={wish.toggle} />
}

/**
 * The same wish as a star, for the dense places (owner, 2026-12-06: "maybe show favorites
 * somewhere?" / "or wishlists or something"): a workbench row, a search result, a tile's "Next:"
 * line, a Working towards row. A starred item is on the wish list, so it is on Working towards.
 */
export function RecipeWishStar({ recipe, testId }: { recipe: WishedItem; testId: string }): JSX.Element | null {
  const wish = useRecipeWish(recipe)
  if (wish === null) return null
  return <WishStar name={recipe.item} wished={wish.wished} testId={testId} onToggle={wish.toggle} />
}
