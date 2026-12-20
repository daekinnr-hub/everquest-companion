// itemIconBox — the size and style of an item icon's box (lib/ItemIcon.tsx), pure so a test can pin
// it: 22 px in cards and the usual rows, 18 px in a dense list of caption-sized rows (owner,
// 2026-12-15: every list that names an item shows its icon; requirements/item-icons-pack.md), and
// the icon's URL. Free of MUI and of `@shared` so a unit test can load a panel that draws icons.

/** The default box, the Gear tab's. */
export const ITEM_ICON_PX = 22
/** A dense list's box: a one-line row of caption text (mob drops, quest items, recipe lines). */
export const ITEM_ICON_DENSE_PX = 18

/** The box's style: a square of `size` that never shrinks; `inline` sits centred on a line of text
 *  (or in a baseline-aligned row) instead of on its baseline. */
export function itemIconSx(size: number, inline = false): Record<string, string | number> {
  return {
    width: size,
    height: size,
    flexShrink: 0,
    ...(inline ? { display: 'inline-block', verticalAlign: 'middle', alignSelf: 'center' } : {})
  }
}

/**
 * Item icons come from the app's PERMANENT image cache, never straight off the network.
 *
 * `eqimg://item/<id>` is served by the main process (src/main/imageCache.ts): a disk hit in
 * `<userData>/image-cache/` when we've seen the icon before, otherwise ONE polite fetch of
 * the eqlwiki redirect (`…Special:Redirect/file/Item_<id>.png`) that is then stored forever.
 * Every consumer — hover tooltip, loot dialog, overlay windows — goes through this one
 * function, so they all share the same cache and no window can re-download an icon another
 * one already has. A miss that fails to fetch responds 404 and the `<img onError>` below
 * hides the icon, exactly as a dead https URL used to.
 */
export function itemIconUrl(iconId: number): string {
  return `eqimg://item/${iconId}`
}
