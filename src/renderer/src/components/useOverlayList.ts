// useOverlayList.ts: the stars, "favorites only" and the folds of an overlay on/off list (shared/overlayList.ts
// has the rules), read through the localStorage subscription the sidebar's folds use: a star pressed in the
// title bar's menu shows on the Overlays page at once.

import { useCallback, useMemo } from 'react'
import { OVERLAY_CATEGORY_ORDER, type OverlayCategory } from '@shared/overlayCategories'
import {
  OVERLAY_FAVORITES_KEY,
  overlayFavoritesOnlyKey,
  overlayFoldsKey,
  readFolds,
  readStoredIds,
  toggledIds,
  type OverlayListPlace
} from '@shared/overlayList'
import { OVERLAY_KINDS, type OverlayKind } from '@shared/types'
import { useBoolPref, useRawPref } from '../features/combat/useCombatPrefs'

export interface OverlayListState {
  favorites: readonly OverlayKind[]
  star: (kind: OverlayKind) => void
  only: boolean
  setOnly: (on: boolean) => void
  folded: readonly OverlayCategory[]
  fold: (category: OverlayCategory) => void
  foldAll: (folded: boolean) => void
}

export function useOverlayList(place: OverlayListPlace): OverlayListState {
  const [rawStars, setStars] = useRawPref(OVERLAY_FAVORITES_KEY)
  const [only, setOnly] = useBoolPref(overlayFavoritesOnlyKey(place), false)
  const [rawFolds, setFolds] = useRawPref(overlayFoldsKey(place))
  const favorites = useMemo(() => readStoredIds(rawStars, OVERLAY_KINDS), [rawStars])
  const folded = useMemo(() => readFolds(rawFolds), [rawFolds])
  const star = useCallback((kind: OverlayKind) => setStars(toggledIds(favorites, kind)), [favorites, setStars])
  const fold = useCallback((category: OverlayCategory) => setFolds(toggledIds(folded, category)), [folded, setFolds])
  const foldAll = useCallback((on: boolean) => setFolds(on ? JSON.stringify(OVERLAY_CATEGORY_ORDER) : null), [setFolds])
  return { favorites, star, only, setOnly, folded, fold, foldAll }
}
