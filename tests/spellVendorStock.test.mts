// The resell guard (shared/spellVendorStock.ts; owner, 2026-12-08: "sometimes i click on an item and don't realize
// it's a player sold item into the vendor, so we have to be careful"): a (scroll, merchant) the log saw is the
// merchant's stock only on evidence, else "seen once: may be a player resell", left out of the Gaps list until
// Show seen-once and marked on the Spellbook. Real lines: the owner's log (archives and live log); the classes
// and wiki vendor rows as spells.json states them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { judgeSpellVendors, judgedVendorRowsBySpell, LATER_VISIT_MS } from '../src/shared/spellVendorStock'
import { spellNameKey, spellSourceOf, spellSourceText, spellWhereAddText, missingWikiVendors } from '../src/shared/spellSource'
import { spellVendorUpdates } from '../src/shared/spellVendorUpdates'
import type { SpellVendorRow } from '../src/shared/spellVendors'
import type { UnlockSpell } from '../src/shared/levelUnlocks'

const at = (s: string): number => Date.parse(s)
/** `[item, merchant, zone, copper per one]`, first sight, and `{ lastAt, quotes, bought }` when not one quote. */
const row = (
  [item, merchant, zone, copper]: [string, string, string, number],
  firstAt: number,
  more: { lastAt?: number; quotes?: number; bought?: number } = {}
): SpellVendorRow => ({
  item,
  merchant,
  zone,
  copper,
  quotes: more.quotes ?? 1,
  bought: more.bought ?? 0,
  firstAt,
  lastAt: more.lastAt ?? firstAt
})

const CATALOG = [
  { name: 'Talisman of Kragg', at: [{ cls: 'SHM', level: 55 }] },
  { name: 'Ice Strike', at: [{ cls: 'SHM', level: 54 }] },
  {
    name: 'Annul Magic',
    at: [
      { cls: 'CLR', level: 53 },
      { cls: 'DRU', level: 55 },
      { cls: 'SHM', level: 55 },
      { cls: 'NEC', level: 53 },
      { cls: 'WIZ', level: 53 },
      { cls: 'MAG', level: 53 }
    ]
  },
  { name: 'Bolt of Flame', at: [{ cls: 'MAG', level: 18 }] },
  {
    name: 'Elemental Shield',
    at: [
      { cls: 'MAG', level: 19 },
      { cls: 'WIZ', level: 20 }
    ]
  },
  { name: 'Lesser Summoning: Air', at: [{ cls: 'MAG', level: 20 }] },
  { name: 'Minor Summoning: Air', at: [{ cls: 'MAG', level: 16 }] },
  {
    name: 'Summon Dead',
    at: [
      { cls: 'NEC', level: 29 },
      { cls: 'SHD', level: 46 }
    ]
  },
  {
    name: 'Symbol of Transal',
    at: [
      { cls: 'CLR', level: 11 },
      { cls: 'PAL', level: 24 }
    ]
  },
  { name: 'Alter Plane: Hate', at: [{ cls: 'WIZ', level: 46 }] },
  { name: 'Lure of Flame', at: [{ cls: 'WIZ', level: 55 }] },
  // A Wizard page naming Jabitzu as its vendor: what makes him the wiki's Wizard spell vendor.
  {
    name: 'Concussion',
    at: [{ cls: 'WIZ', level: 37 }],
    obtain: {
      vendors: [{ zone: 'New Sebilis Expedition', vendor: 'Defector Jabitzu' }]
    }
  }
] as UnlockSpell[]

// Hierophant Sebanlea, New Sebilis Expedition, 2026-12-08 (Kunark launch):
//   [Tue Dec 08 10:05:54 2026] Hierophant Sebanlea told you, 'That'll be 77 platinum 6 gold 1 copper per Spell: Ice Strike.'
//   [Tue Dec 08 10:05:55 2026] You purchased 1 Spell: Ice Strike from Hierophant Sebanlea for  77 platinum 6 gold 1 copper.
//   [Tue Dec 08 10:05:57 2026] Hierophant Sebanlea told you, 'That'll be 137 platinum 4 gold 7 copper per Spell: Talisman of Kragg.'
//   [Tue Dec 08 10:05:57 2026] You purchased 1 Spell: Annul Magic from Hierophant Sebanlea for  70 platinum 2 gold 8 silver 2 copper.
//   [Tue Dec 08 10:07:07 2026] You purchased 1 Spell: Annul Magic from Hierophant Sebanlea for  70 platinum 2 gold 8 silver 2 copper.
const NSE = 'New Sebilis Expedition'
const SEBANLEA = [
  row(['Spell: Ice Strike', 'Hierophant Sebanlea', NSE, 77_601], at('2026-12-08T10:05:54'), {
    lastAt: at('2026-12-08T10:05:55'),
    quotes: 1,
    bought: 1
  }),
  row(['Spell: Talisman of Kragg', 'Hierophant Sebanlea', NSE, 137_407], at('2026-12-08T10:05:57'), {
    lastAt: at('2026-12-08T10:05:58'),
    quotes: 1,
    bought: 1
  }),
  row(['Spell: Annul Magic', 'Hierophant Sebanlea', NSE, 70_282], at('2026-12-08T10:05:42'), {
    lastAt: at('2026-12-08T10:07:07'),
    quotes: 3,
    bought: 2
  })
]

// Elesseryl Terussar, The Ocean of Tears, one browse on 2026-12-03:
//   [Thu Dec 03 22:05:07 2026] Elesseryl Terussar told you, 'That'll be 1 platinum 1 gold 3 silver 3 copper per Spell: Bolt of Flame.'
//   ... Elemental Shield, Lesser Summoning: Air, Minor Summoning: Air ...
//   [Thu Dec 03 22:05:14 2026] Elesseryl Terussar told you, 'That'll be 6 platinum 1 gold 4 silver 8 copper per Spell: Summon Dead.'
const OOT = 'The Ocean of Tears'
const ELESSERYL = [
  row(['Spell: Bolt of Flame', 'Elesseryl Terussar', OOT, 1_133], at('2026-12-03T22:05:07')),
  row(['Spell: Elemental Shield', 'Elesseryl Terussar', OOT, 1_388], at('2026-12-03T22:05:08')),
  row(['Spell: Lesser Summoning: Air', 'Elesseryl Terussar', OOT, 1_627], at('2026-12-03T22:05:08')),
  row(['Spell: Minor Summoning: Air', 'Elesseryl Terussar', OOT, 770], at('2026-12-03T22:05:10')),
  row(['Spell: Summon Dead', 'Elesseryl Terussar', OOT, 6_148], at('2026-12-03T22:05:14'))
]

const verdicts = (rows: SpellVendorRow[]): Record<string, string> =>
  Object.fromEntries(judgeSpellVendors(rows, CATALOG).map((r) => [`${r.item} @ ${r.merchant}`, r.standing ?? 'seen once']))

test("a merchant's class: 3+ scrolls of it in the log's browse; bought twice is still listed after a purchase", () => {
  assert.deepEqual(verdicts(SEBANLEA), {
    'Spell: Ice Strike @ Hierophant Sebanlea': 'class vendor',
    'Spell: Talisman of Kragg @ Hierophant Sebanlea': 'class vendor',
    'Spell: Annul Magic @ Hierophant Sebanlea': 'bought again'
  })
})

test('a scroll of no class the merchant sells, seen on one browse, is seen once (Summon Dead at a Magician vendor)', () => {
  const v = verdicts(ELESSERYL)
  assert.equal(v['Spell: Summon Dead @ Elesseryl Terussar'], 'seen once')
  assert.equal(v['Spell: Bolt of Flame @ Elesseryl Terussar'], 'class vendor')
  // A Wizard share of one (Elemental Shield) does not make him a Wizard vendor.
  assert.equal(
    judgeSpellVendors([...ELESSERYL, row(['Spell: Lure of Flame', 'Elesseryl Terussar', OOT, 1], at('2026-12-03T22:05:20'))], CATALOG).at(-1)
      ?.standing,
    undefined
  )
})

test('seen again on a later visit: first and last sight 12 h apart or more (Symbol of Transal, Alter Plane: Hate)', () => {
  // [Thu Aug 27 18:39:48 2026] Zealot Zorshais told you, 'That'll be 2 gold 4 silver 9 copper per Spell: Symbol of Transal.'
  // [Sun Dec 06 16:28:47 2026] Zealot Zorshais told you, 'That'll be 2 gold 4 silver 9 copper per Spell: Symbol of Transal.'
  const transal = row(['Spell: Symbol of Transal', 'Zealot Zorshais', NSE, 249], at('2026-08-27T18:39:48'), {
    lastAt: at('2026-12-06T16:28:47'),
    quotes: 2,
    bought: 1
  })
  // [Fri Sep 11 22:08:47 2026] / [Tue Dec 08 10:29:30 2026] Defector Jabitzu told you, 'That'll be 36 platinum 2 gold 5 silver 8 copper per Spell: Alter Plane: Hate.'
  const hate = row(['Spell: Alter Plane: Hate', 'Defector Jabitzu', NSE, 36_258], at('2026-09-11T22:08:47'), {
    lastAt: at('2026-12-08T10:29:30'),
    quotes: 2,
    bought: 0
  })
  const [t, h] = judgeSpellVendors([transal, hate], [])
  assert.equal(t.standing, 'later visit')
  assert.equal(h.standing, 'later visit')
  // One browse, however many clicks, is one visit: the history has nothing between 5 minutes and 12 hours.
  const same = row(['Spell: Symbol of Transal', 'Zealot Zorshais', NSE, 249], at('2026-08-27T18:39:48'), {
    lastAt: at('2026-08-27T18:39:48') + LATER_VISIT_MS - 1,
    quotes: 3,
    bought: 0
  })
  assert.equal(judgeSpellVendors([same], []).at(0)?.standing, undefined)
})

test("the wiki's spell pages make a class vendor: one Wizard page names Jabitzu, so a Wizard scroll seen once there is stock", () => {
  // [Tue Dec 08 10:29:11 2026] Defector Jabitzu told you, 'That'll be 82 platinum 5 gold 9 silver per Spell: Lure of Flame.'
  const lure = row(['Spell: Lure of Flame', 'Defector Jabitzu', NSE, 82_590], at('2026-12-08T10:29:11'), {
    lastAt: at('2026-12-08T10:30:15'),
    quotes: 2,
    bought: 0
  })
  // Not a line of his log: a Necromancer scroll seen once at the Wizard vendor.
  const dead = row(['Spell: Summon Dead', 'Defector Jabitzu', NSE, 6_148], at('2026-12-08T10:31:00'))
  const [l, d] = judgeSpellVendors([lure, dead], CATALOG)
  assert.equal(l.standing, 'class vendor')
  assert.equal(d.standing, undefined)
})

test('the Spellbook marks a seen-once seller unconfirmed and never "sold by"; the spell page leaves it out of the paste', () => {
  const seen = judgedVendorRowsBySpell(ELESSERYL, CATALOG).get(spellNameKey('Summon Dead'))
  const src = spellSourceOf(undefined, seen)
  assert.equal(src.kind, 'sold')
  assert.equal(src.sellers[0].standing, false)
  assert.equal(spellSourceText(src), 'Seen once at Elesseryl Terussar (The Ocean of Tears), 6p 1g 4s 8c: may be a player resell')
  assert.equal(spellWhereAddText(src, false), '')
  assert.deepEqual(
    missingWikiVendors(src, true).map((s) => s.merchant),
    ['Elesseryl Terussar']
  )
  // On a page that says it drops, the wiki's word stands and the sighting is named as a maybe-resell.
  assert.equal(spellSourceText(spellSourceOf({ drop: true }, seen)), 'Drop only (seen once at Elesseryl Terussar: may be a player resell)')
  // A standing seller is listed before a seen-once one.
  const both = spellSourceOf(undefined, [
    ...(seen ?? []),
    {
      ...ELESSERYL[4],
      merchant: 'Heretic Mkoriku',
      standing: 'class vendor' as const
    }
  ])
  assert.deepEqual(
    both.sellers.map((s) => [s.merchant, s.standing]),
    [
      ['Heretic Mkoriku', true],
      ['Elesseryl Terussar', false]
    ]
  )
})

test('the Gaps list leaves seen-once pairs out until Show seen-once, then marks them; the chip counts them', () => {
  const seen = judgedVendorRowsBySpell([...ELESSERYL, ...SEBANLEA], CATALOG)
  const hidden = spellVendorUpdates(CATALOG, seen)
  assert.equal(hidden.seenOnce, 1)
  assert.ok(!hidden.groups.some((g) => g.updates.some((u) => u.spell === 'Summon Dead')))
  assert.ok(hidden.groups.every((g) => g.updates.every((u) => !u.seenOnce)))
  const shown = spellVendorUpdates(CATALOG, seen, { showSeenOnce: true })
  assert.equal(shown.total, hidden.total + 1)
  const dead = shown.groups.flatMap((g) => g.updates).find((u) => u.spell === 'Summon Dead')
  assert.equal(dead?.seenOnce, true)
  assert.equal(dead?.merchant, 'Elesseryl Terussar')
  // A Done seen-once entry is not counted on the chip.
  assert.equal(spellVendorUpdates(CATALOG, seen, { done: new Set([dead?.key ?? '']) }).seenOnce, 0)
  // ...nor on Show done's while seen-once entries are hidden: Show done alone would not bring it back.
  assert.equal(spellVendorUpdates(CATALOG, seen, { done: new Set([dead?.key ?? '']) }).done, 0)
  assert.equal(spellVendorUpdates(CATALOG, seen, { done: new Set([dead?.key ?? '']), showSeenOnce: true }).done, 1)
})
