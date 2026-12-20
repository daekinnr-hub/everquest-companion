// BossLoot — the detail panel's loot table: every drop the boss's wiki page lists, each with its icon,
// name (hover = the item window), what it is for (a quest needs it), its slot, a blue name when one of
// your loadout's classes can use it, and the wish star (the one wish list). Out-of-era drops are left out
// and counted, by the mob page's own era split (mobs/dropEra.ts), so the panel and the page agree.
//
// The list is bossDrops.ts's (main's mob lookup with the item pages' era evidence when it resolves the
// same page, else the catalog's), the same list every row and indicator of the board reads.

import { type JSX, useEffect, useMemo, useState } from 'react'
import { Box, Typography } from '@mui/material'
import type { ItemKnowledge } from '@shared/types'
import { hasWish } from '@shared/planner/wishlist'
import { itemBaseName } from '@shared/itemStats'
import type { ClassAbbr } from '@shared/classCombo'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip, lookupItemCached } from '../../lib/KnownItemTooltip'
import { sourceItemKey } from '../../lib/itemSources'
import { outOfEraLabel } from '../mobs/dropEra'
import type { ShownDrops } from './bossDrops'
import { useMyClasses } from './useBossFacts'
import WishStar from '../wishlist/WishStar'
import { useWishlist } from '../wishlist/useWishlist'
import { wishFromGear } from '../wishlist/wishSearch'
import { questNeeds, yoursToUse, type QuestsByItem } from './raidIntel'

/** One item's page record (slot, classes), from the window's one item cache. */
function useItemRecord(name: string): ItemKnowledge | null {
  const [k, setK] = useState<ItemKnowledge | null>(null)
  useEffect(() => {
    let alive = true
    void lookupItemCached(name).then((rec) => {
      if (alive) setK(rec)
    })
    return () => {
      alive = false
    }
  }, [name])
  return k
}

function LootRow({ item, quest, mine }: { item: string; quest: boolean; mine: readonly ClassAbbr[] }): JSX.Element {
  const rec = useItemRecord(item)
  const wishlist = useWishlist()
  const key = sourceItemKey(item)
  const wished = wishlist.ready && hasWish(wishlist.list, key)
  const yours = yoursToUse(rec?.stats?.classes, mine)
  return (
    <Box data-testid="boss-loot-row" data-yours={yours ? 'true' : undefined} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: 12, px: 0.4, py: 0.1, borderRadius: 0.5, '&:hover': { bgcolor: 'action.hover' } }}>
      <ItemIcon name={item} />
      <KnownItemTooltip name={item}>
        <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: yours ? 'secondary.main' : 'text.primary', cursor: 'default' }}>
          {item}
        </Box>
      </KnownItemTooltip>
      {quest && (
        <Typography component="span" sx={{ fontSize: 10, color: 'text.disabled', flexShrink: 0 }}>
          quest
        </Typography>
      )}
      <Typography component="span" noWrap title={rec?.stats?.slot} sx={{ fontSize: 10, color: 'text.disabled', flexShrink: 0, maxWidth: 76 }}>
        {rec?.stats?.slot ?? ''}
      </Typography>
      {wishlist.ready && (
        <WishStar
          name={item}
          wished={wished}
          testId="boss-loot-wish"
          onToggle={() => (wished ? wishlist.remove(key) : wishlist.add(wishFromGear({ key, name: itemBaseName(item) }, Date.now())))}
        />
      )}
    </Box>
  )
}

export function BossLoot({ drops, byItem }: { drops: ShownDrops; byItem: QuestsByItem }): JSX.Element {
  const mine = useMyClasses()
  const wishlist = useWishlist()
  const shown = useMemo(() => {
    const rank = (item: string): number =>
      (wishlist.ready && hasWish(wishlist.list, sourceItemKey(item)) ? 2 : 0) + (questNeeds(byItem, item) ? 1 : 0)
    return drops.shown.map((item, i) => ({ item, i, r: rank(item) })).sort((a, b) => b.r - a.r || a.i - b.i)
  }, [drops, wishlist, byItem])
  if (drops.shown.length + drops.out.length === 0) {
    return (
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        The wiki page lists no loot for this boss.
      </Typography>
    )
  }
  return (
    <Box data-testid="boss-loot" sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
      {shown.map(({ item }) => (
        <LootRow key={item} item={item} quest={questNeeds(byItem, item)} mine={mine} />
      ))}
      {drops.out.length > 0 && (
        <Typography variant="caption" title={drops.out.join(', ')} sx={{ color: 'text.disabled', px: 0.4 }}>
          {outOfEraLabel(drops.out.length)} (not shown)
        </Typography>
      )}
    </Box>
  )
}
