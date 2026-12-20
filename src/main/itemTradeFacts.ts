// itemTradeFacts.ts — what the Auction House tab's Class and Item type filters read of an item (shared/bazaarFacts.ts):
// the classes that can use it and what sort of thing it is. Off the committed item and spell data, no request.
//
// Apart from `items:marks` on purpose: a spell scroll has no page in the item data, and a mark for one would tell every
// other reader of the marks that it does.

import type { ItemTradeFacts } from '../shared/bazaarFacts'
import { marksOf } from '../shared/itemKnowledge'
import { classesForSpell } from './data/spellClasses'
import { heldKnowledge } from './itemLookup'

const SCROLL = /^(?:Spell|Song|Tome): (.+)$/

function factsOf(name: string): ItemTradeFacts {
  const scroll = SCROLL.exec(name)
  if (scroll !== null) return { kind: 'spell', classes: classesForSpell(scroll[1]) }
  const record = heldKnowledge(name).record
  const classes = record?.stats?.classes ?? []
  if (record === null) return { kind: 'other', classes }
  if (record.stats?.dmg !== undefined) return { kind: 'weapon', classes }
  const marks = marksOf(record)
  return { kind: marks.worn === true ? 'worn' : marks.tradeskills.length > 0 ? 'trade' : 'other', classes }
}

export function itemTradeFacts(names: unknown): Record<string, ItemTradeFacts> {
  if (!Array.isArray(names)) return {}
  return Object.fromEntries(names.filter((n): n is string => typeof n === 'string').map((n) => [n, factsOf(n)]))
}
