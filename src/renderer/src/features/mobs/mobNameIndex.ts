// mobs/mobNameIndex.ts — catalog rows by any name they answer to: the page title, every redirect title
// (`otherNames`), and the in-game name several pages can share, all `mobKey`ed. Shared by the quest NPC
// pin (quests/questNpcPin.ts) and the spawn line (MobSpawnLine.tsx).
//
// React-free and node-tested: RELATIVE value imports (tests/zoneLinkOpener.test.mts, mobSpawnLine).

import type { MobEntry } from '@shared/types'
import { mobKey } from '../../../../shared/mobKey'

type NameIndex = Map<string, MobEntry[]>

const INDEXES = new WeakMap<readonly MobEntry[], NameIndex>()

function nameIndex(catalog: readonly MobEntry[]): NameIndex {
  const known = INDEXES.get(catalog)
  if (known !== undefined) return known
  const ix: NameIndex = new Map()
  const put = (name: string, m: MobEntry): void => {
    const key = mobKey(name)
    const list = ix.get(key)
    if (list === undefined) ix.set(key, [m])
    else if (!list.includes(m)) list.push(m)
  }
  for (const m of catalog) {
    put(m.page, m)
    put(m.name, m)
    for (const other of m.otherNames ?? []) put(other, m)
  }
  INDEXES.set(catalog, ix)
  return ix
}

/** Every catalog row a name may be, as a page title, a redirect title or an in-game name. */
export function mobRowsNamed(name: string, catalog: readonly MobEntry[]): readonly MobEntry[] {
  return nameIndex(catalog).get(mobKey(name)) ?? []
}

/** The one row a name is (a stated page first), or undefined when it names none or several. */
export function mobRowFor(name: string, catalog: readonly MobEntry[], page?: string): MobEntry | undefined {
  const byPage = page === undefined ? [] : mobRowsNamed(page, catalog)
  const rows = byPage.length > 0 ? byPage : mobRowsNamed(name, catalog)
  return rows.length === 1 ? rows[0] : undefined
}
