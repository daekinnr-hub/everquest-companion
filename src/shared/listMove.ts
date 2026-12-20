// shared/listMove.ts — ONE ENTRY OF AN ORDERED LIST MOVED TO ANOTHER PLACE (2026-12-17, owner: the
// wanted focus picks reorder by "drag"). The pure half of `lib/useChipReorder.ts`: a drop or an
// arrow key names where the entry was and where it goes; this returns the new list. Pure and
// node-tested (tests/listMove.test.mts).

/**
 * The list with the entry at `from` taken out and put back at `to` (the index it holds afterwards).
 * Out-of-range indexes are clamped; a move to where it already is returns the same array.
 */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return [...list]
  const at = Math.max(0, Math.min(list.length - 1, to))
  if (at === from) return [...list]
  const out = [...list]
  const [moved] = out.splice(from, 1)
  out.splice(at, 0, moved)
  return out
}

/** The index an arrow key moves an entry to: Left/Up one earlier, Right/Down one later, Home/End
 *  to either end; null for any other key, or a move that would leave the list. */
export function keyMoveTarget(key: string, index: number, length: number): number | null {
  const to =
    key === 'ArrowLeft' || key === 'ArrowUp'
      ? index - 1
      : key === 'ArrowRight' || key === 'ArrowDown'
        ? index + 1
        : key === 'Home'
          ? 0
          : key === 'End'
            ? length - 1
            : null
  if (to === null || to < 0 || to >= length || to === index) return null
  return to
}
