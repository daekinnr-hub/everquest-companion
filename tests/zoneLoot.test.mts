// The Zone & loot overlay (owner, 2026-11-28): sectioning, placeholder pairs, grouping, the stat tier
// filter, the reveal timing and the hidden list, each over its pure function (shared/zoneLoot*.ts).
// The e2e side (tests/e2e/zone-loot-overlay.e2e.mts) checks only the wiring.
import test from 'node:test'
import assert from 'node:assert/strict'
import type { HailRow } from '../src/shared/hails'
import type { ItemStatBlock } from '../src/shared/itemStats'
import type { KillInfo, KillMap } from '../src/shared/kills'
import type { TierBoard } from '../src/shared/planner/tierChips'
import { defaultBoard } from '../src/shared/planner/tierDefaults'
import type { ConsiderRow, LootEvent, MobEntry, TurnInEvent } from '../src/shared/types'
import {
  DEFAULT_ZONE_LOOT_CONFIG,
  applyZoneLootKnobs,
  migrateZoneLootBlob,
  normalizeZoneLootConfig,
  toggleHidden,
  type ZoneLootConfig,
  type ZoneLootDrop,
  type ZoneLootMob,
  type ZoneLootPack
} from '../src/shared/zoneLoot'
import {
  RAID_RESPAWN_SEC,
  buildZoneLootPack,
  guessGroupOf,
  isMagicItem,
  levelEnds,
  placeholderPairs,
  sectionOf,
  zoneCatalogMobs,
  type ZoneLootSources
} from '../src/shared/zoneLootBuild'
import { groupLooted, groupPreview, lootCounts, splitDrops, statChip, tierLens, tieredStats } from '../src/shared/zoneLootStats'
import {
  KILL_LIGHT_MS,
  REVEAL_MS,
  clockText,
  findZoneMob,
  flatTag,
  hiddenReason,
  interactionMap,
  lastConTs,
  levelConColor,
  liveReveal,
  metaLine,
  newKills,
  newestCon,
  revealFor,
  revealLeft,
  shortRespawn,
  slainTag,
  sortZoneMobs,
  zoneLootView
} from '../src/shared/zoneLootView'

// ---- fixtures -------------------------------------------------------------------------------

const block = (p: Partial<ItemStatBlock>): ItemStatBlock => ({ flags: [], stats: [], saves: [], effects: [], exaltationSlots: [], extras: [], ...p })

const ITEMS: Record<string, { stats?: ItemStatBlock; recipes?: boolean; quest?: boolean }> = {
  'cloak of flames': { stats: block({ slot: 'BACK', ac: 10, stats: [{ key: 'AGI', value: '+9' }, { key: 'HASTE', value: '+36%' }, { key: 'HP', value: '+50' }], saves: [{ key: 'SV FIRE', value: '+15' }] }) },
  'bronze helm': { stats: block({ slot: 'HEAD', ac: 3 }) },
  'bronze mask': { stats: block({ slot: 'FACE', ac: 2 }) },
  jade: { quest: true },
  'black henbane': { stats: block({}), recipes: true },
  'kobold hide': { stats: block({ flags: ['Quest Item'] }), quest: true },
  'rusty dagger': { stats: block({ slot: 'PRIMARY SECONDARY', stats: [{ key: 'CHARGES', value: '1' }] }) },
  'words of possession': { quest: true }
}

const SOURCES: ZoneLootSources = {
  item: (name) => ITEMS[name.toLowerCase()] ?? null,
  respawn: (name) => ({ 'lord nagafen': { seconds: 3 * 86400, text: '3 days' }, 'king tranix': { seconds: 8 * 3600, text: '8 hours' }, 'a sonic bat': { text: 'varies' } })[name.toLowerCase()] ?? null,
  raidMobs: new Set(['lady vox']),
  groups: { 'Bronze Armor': ['Bronze Helm', 'Bronze Mask'] },
  outOfEra: (m) => m.outOfEra === true
}

const mob = (p: Partial<MobEntry> & { name: string }): MobEntry => ({ page: p.name, zones: ["Nagafen's Lair"], ...p })

const CATALOG: MobEntry[] = [
  mob({ name: 'Lord Nagafen', level: '55', drops: ['Cloak of Flames'] }),
  mob({ name: 'Lady Vox', level: '55', zones: ['Permafrost Keep'] }),
  mob({ name: 'King Tranix', level: '47-50', loc: [{ ns: -1552, ew: -385, pct: 50 }], drops: ['Cloak of Flames'] }),
  mob({ name: 'Solusek kobold shaman', level: '36', loc: [{ ns: -1552.4, ew: -384.6, pct: 9 }], drops: ['Jade', 'Black Henbane'] }),
  mob({ name: 'a sonic bat', level: '30', loc: [{ ns: 100, ew: 100 }], drops: ['Bronze Armor', 'Kobold Hide', 'Rusty Dagger'] }),
  mob({ name: 'a lava beetle', level: '31', loc: [{ ns: 100, ew: 100 }], commonDrops: ['Jade'] }),
  mob({ name: 'an ancient drake', level: '60', outOfEra: true, eraTag: 'Velious' }),
  mob({ name: 'a sonic bat', level: '30', page: 'A sonic bat (35)' }),
  mob({ name: 'a greater kobold / greater kobold', level: '40' })
]

const zoneMobs = zoneCatalogMobs("Nagafen's Lair", CATALOG)
const PACK = buildZoneLootPack("Nagafen's Lair", zoneMobs, SOURCES)
const byKey = (k: string): ZoneLootMob => {
  const m = PACK.mobs.find((x) => x.key === k)
  assert.ok(m, `no mob ${k}`)
  return m
}
const cfg = (p: Partial<ZoneLootConfig> = {}): ZoneLootConfig => ({ ...DEFAULT_ZONE_LOOT_CONFIG, ...p })

// ---- the pack: zone join, sections, placeholders --------------------------------------------

test('the zone join keeps this zone only, and one entry per mob', () => {
  assert.ok(!zoneMobs.some((m) => m.name === 'Lady Vox'), 'another zone came in')
  assert.equal(PACK.mobs.filter((m) => m.key === 'sonic bat').length, 1, 'two pages of one mob are one row')
  assert.deepEqual(zoneCatalogMobs('', CATALOG), [], 'no zone matches nothing')
  assert.equal(byKey('greater kobold').name, 'a greater kobold', 'a page with two names shows the first')
})

test('sections: the roster or a day-long respawn is Raid, isNamed is Rare, a shared spot is PH, the rest Trash', () => {
  assert.equal(byKey('lord nagafen').section, 'raid', 'a three-day respawn is a raid target')
  assert.equal(byKey('king tranix').section, 'rare')
  assert.equal(byKey('solusek kobold shaman').section, 'ph')
  assert.deepEqual(byKey('solusek kobold shaman').phFor, ['King Tranix'])
  assert.equal(byKey('sonic bat').section, 'trash', 'two common mobs at one spot are nothing to each other')
  assert.equal(byKey('lava beetle').section, 'trash')
  assert.equal(sectionOf({ key: 'lady vox', name: 'Lady Vox' }, SOURCES, false), 'raid', 'the roster')
  assert.equal(sectionOf({ key: 'x', name: 'a thing', respawnSec: RAID_RESPAWN_SEC }, { raidMobs: new Set() }, false), 'raid')
  assert.equal(sectionOf({ key: 'x', name: 'a thing', respawnSec: RAID_RESPAWN_SEC - 1 }, { raidMobs: new Set() }, true), 'ph')
  assert.equal(sectionOf({ key: 'magus rokyl', name: 'magus rokyl' }, { raidMobs: new Set() }, false), 'trash')
  assert.equal(sectionOf({ key: 'magus rokyl', name: 'magus rokyl' }, { raidMobs: new Set(), soleDroppers: new Set(['magus rokyl']) }, false), 'rare', 'isNamed with the sole droppers: the only dropper of gear is named')
})

test('placeholder pairs come from shared catalog spots only, rounded to whole units', () => {
  const pairs = placeholderPairs([
    { key: 'king', name: 'King', rare: true, locs: [{ ns: 10.2, ew: 5 }] },
    { key: 'ph', name: 'ph', rare: false, locs: [{ ns: 9.8, ew: 5.1 }] },
    { key: 'far', name: 'far', rare: false, locs: [{ ns: 50, ew: 5 }] },
    { key: 'a', name: 'a', rare: false, locs: [{ ns: 1, ew: 1 }] },
    { key: 'b', name: 'b', rare: false, locs: [{ ns: 1, ew: 1 }] }
  ])
  assert.deepEqual([...pairs.entries()], [['ph', ['King']]])
})

test('a mob row carries its level ends, respawn, spot, era and words', () => {
  assert.deepEqual(levelEnds('47 - 50'), { lo: 47, hi: 50 })
  assert.deepEqual(levelEnds('Unknown'), { lo: null, hi: null })
  const tranix = byKey('king tranix')
  assert.equal(tranix.level, '47-50')
  assert.equal(tranix.respawnSec, 8 * 3600)
  assert.deepEqual(tranix.loc, { ns: -1552, ew: -385, pct: 50 })
  assert.equal(byKey('sonic bat').respawnText, 'varies', 'words that are not a duration ride as text')
  assert.equal(byKey('ancient drake').outOfEra, true)
  assert.equal(byKey('ancient drake').era, 'Velious')
})

// ---- drops and groups ------------------------------------------------------------------------

test('magic gear counts as rare (no drop rates are committed); charges alone are not a stat', () => {
  assert.equal(isMagicItem(ITEMS['cloak of flames'].stats), true)
  assert.equal(isMagicItem(block({ flags: ['MAGIC ITEM'] })), true)
  assert.equal(isMagicItem(ITEMS['rusty dagger'].stats), false)
  assert.equal(isMagicItem(undefined), false)
  const cloak = byKey('lord nagafen').drops[0]
  assert.deepEqual(cloak.stats.map((s) => s.key), ['AC', 'AGI', 'HASTE', 'HP', 'SV FIRE'], 'AC first, then stats, then saves')
  assert.equal(cloak.slot, 'BACK')
})

test('a named wiki group opens into its members; guessed groups carry the guess flag', () => {
  const bat = byKey('sonic bat').drops
  const helm = bat.find((d) => d.name === 'Bronze Helm')
  assert.equal(helm?.group, 'Bronze Armor')
  assert.equal(helm?.guess, undefined)
  assert.equal(bat.find((d) => d.name === 'Kobold Hide')?.group, 'Quest parts')
  assert.equal(bat.find((d) => d.name === 'Kobold Hide')?.guess, true)
  const shaman = byKey('solusek kobold shaman').drops
  assert.equal(shaman.find((d) => d.name === 'Jade')?.group, 'Gems')
  assert.equal(shaman.find((d) => d.name === 'Black Henbane')?.group, 'Tradeskill reagents')
  assert.equal(byKey('lava beetle').drops[0]?.name, 'Jade', 'common loot is loot')
  assert.equal(guessGroupOf('Words of Possession', { quest: true }), 'Spell research')
  assert.equal(guessGroupOf('Cloak of Flames', ITEMS['cloak of flames']), undefined, 'gear is never guessed')
  assert.equal(guessGroupOf('Mystery', null), undefined)
})

const drop = (name: string, p: Partial<ZoneLootDrop> = {}): ZoneLootDrop => ({ name, key: name.toLowerCase(), stats: [], magic: false, ...p })

test('splitDrops: a group of one is a single, magic leads', () => {
  const drops = [drop('Pebble'), drop('Ring', { magic: true }), drop('Bronze Helm', { group: 'Bronze Armor' }), drop('Bronze Mask', { group: 'Bronze Armor' }), drop('Jade', { group: 'Gems', guess: true })]
  const all = splitDrops(drops)
  assert.deepEqual(all.singles.map((d) => d.name), ['Ring', 'Pebble', 'Jade'])
  assert.deepEqual(all.groups.map((g) => [g.name, g.items.length, g.guess]), [['Bronze Armor', 2, false]])
  assert.equal(groupPreview(all.groups[0]), 'Helm, Mask', 'the shared word comes off')
})

test('looted counts come from the loot log by item key, coin left out', () => {
  const loot: LootEvent[] = [
    { ts: 1, item: 'Bronze Helm' },
    { ts: 2, item: 'bronze helm', count: 2 },
    { ts: 3, item: 'Bronze Mask +2' },
    { ts: 4, item: 'Platinum', disposition: 'currency' }
  ]
  const counts = lootCounts(loot)
  assert.equal(counts.get('bronze helm'), 3)
  assert.equal(counts.get('bronze mask'), 1)
  assert.equal(counts.has('platinum'), false)
  const g = splitDrops([drop('Bronze Helm', { group: 'B' }), drop('Bronze Mask', { group: 'B' })]).groups[0]
  assert.equal(groupLooted(g, counts), 4)
})

// ---- the stat tier filter --------------------------------------------------------------------

test('statChip maps item stats to the board, mana by the class and resists by the split', () => {
  const caster = { manaStats: ['INT'] as const, split: false }
  assert.equal(statChip('STA', caster), 'HP')
  assert.equal(statChip('INT', caster), 'MANA_INT')
  assert.equal(statChip('WIS', caster), null, 'a wizard has no use for WIS')
  assert.equal(statChip('INT', { manaStats: [], split: false }), null)
  assert.equal(statChip('SV FIRE', caster), 'RESISTS')
  assert.equal(statChip('SV FIRE', { manaStats: [], split: true }), 'SV_FIRE')
  assert.equal(statChip('SV VOID', caster), 'SV_VOID')
  assert.equal(statChip('HP REGEN', caster), 'HP_REGEN')
  assert.equal(statChip('WEIGHT', caster), null)
})

test('tieredStats keeps the slider span, best tier first, each with its letter', () => {
  const board = defaultBoard('classes', ['WAR'])
  const lens = tierLens(board, ['WAR'], false)
  const cloak = byKey('lord nagafen').drops[0].stats
  const sa = tieredStats(cloak, lens, 1)
  assert.ok(sa.every((s) => s.tier === 'S' || s.tier === 'A'), JSON.stringify(sa))
  assert.deepEqual(sa.map((s) => s.key).slice(0, 2).sort(), ['AC', 'HP'], 'a warrior ranks AC and HP at S')
  const all = tieredStats(cloak, lens, 5)
  assert.ok(all.length >= sa.length)
  for (let i = 1; i < all.length; i++) assert.ok('SABCDF'.indexOf(all[i - 1].tier) <= 'SABCDF'.indexOf(all[i].tier), 'best tier first')
  const off = { ...board, HASTE: 'Off' } as TierBoard
  assert.ok(!tieredStats(cloak, tierLens(off, ['WAR'], false), 5).some((s) => s.key === 'HASTE'), 'Off never shows')
})

// ---- what is shown: sections, era, filter, hidden, pins --------------------------------------

test('the view: current era only by default, the chip reveals it, sections in order', () => {
  const v = zoneLootView(PACK, cfg(), '')
  assert.deepEqual(v.sections.map((s) => s.id), ['raid', 'rare', 'ph', 'trash'])
  assert.equal(v.outOfEra, 1)
  assert.ok(!v.sections.some((s) => s.rows.some((m) => m.outOfEra)))
  const withOoe = zoneLootView(PACK, cfg({ showOoe: true }), '')
  assert.equal(withOoe.shown, v.shown + 1)
  assert.equal(withOoe.sections.find((s) => s.id === 'trash')?.rows.at(-1)?.key, 'ancient drake', 'out of era sinks last')
})

test('the filter matches mob or drop names; chips narrow; Hidden is its own list', () => {
  assert.deepEqual(zoneLootView(PACK, cfg(), 'cloak').sections.flatMap((s) => s.rows.map((m) => m.key)), ['lord nagafen', 'king tranix'])
  const ids = (c: Partial<ZoneLootConfig>): string[] => zoneLootView(PACK, cfg(c), '').sections.map((s) => s.id)
  assert.ok(ids({}).includes('raid') && ids({}).includes('rare'), 'Raid and Rare start on: both sections shown')
  assert.ok(!ids({ showRaid: false }).includes('raid'), 'Raid off takes the section away')
  assert.ok(!ids({ showRare: false }).includes('rare'), 'Rare off takes the section away')
  assert.deepEqual(ids({ showRare: false, showTrash: false }).filter((s) => s !== 'ph'), ['raid'], 'Raid alone left on: the raid targets')
  assert.equal(hiddenReason(byKey('lord nagafen'), cfg({ showRaid: false }), ''), 'raid off')
  assert.ok(!zoneLootView(PACK, cfg({ showTrash: false }), '').sections.some((s) => s.id === 'trash'), 'Trash off takes the section away')
  assert.equal(hiddenReason(byKey('lava beetle'), cfg({ showTrash: false }), ''), 'trash off')
  const hid = zoneLootView(PACK, cfg({ hidden: ['lava beetle'] }), '')
  assert.deepEqual(hid.hidden.map((m) => m.key), ['lava beetle'])
  assert.ok(!hid.sections.some((s) => s.rows.some((m) => m.key === 'lava beetle')))
  const pinned = zoneLootView(PACK, cfg({ pins: ['lava beetle'] }), 'cloak')
  assert.ok(pinned.sections.some((s) => s.rows.some((m) => m.key === 'lava beetle')), 'a pin shows through the filter')
  assert.equal(hiddenReason(byKey('lava beetle'), cfg(), 'cloak'), 'filter')
})

test('the hidden list: hiding drops the pin, un-hiding brings the mob back; the store keeps only safe keys', () => {
  const pinnedThenHidden = toggleHidden(cfg({ pins: ['lava beetle'] }), 'lava beetle')
  assert.deepEqual(pinnedThenHidden.hidden, ['lava beetle'])
  assert.deepEqual(pinnedThenHidden.pins, [])
  assert.deepEqual(toggleHidden(pinnedThenHidden, 'lava beetle').hidden, [])
  const n = normalizeZoneLootConfig({ hidden: ['a', 'a', 7, ''], pins: 'x', closed: ['raid', 'bogus'], tierMax: 9, stats: 'yes' })
  assert.deepEqual(n.hidden, ['a'])
  assert.deepEqual(n.pins, [])
  assert.deepEqual(n.closed, ['raid'])
  assert.equal(n.tierMax, 5)
  assert.equal(n.stats, true, 'a non-boolean takes the default: Stats on, as the mockup opens')
  assert.deepEqual(normalizeZoneLootConfig(undefined).closed, ['hidden'], 'Hidden starts folded')
  const other = { open: false, locked: false, bgAlpha: 1, bounds: undefined, drill: null, zoneLoot: n }
  applyZoneLootKnobs('fight', other)
  assert.equal(other.zoneLoot, undefined, 'no other kind grows the blob')
})

// ---- the reveal ------------------------------------------------------------------------------

test('a /con on a hidden mob reveals it for 10 s with a countdown; a pin or a shown mob needs none', () => {
  const now = 1_000_000
  const hidden = cfg({ hidden: ['lava beetle'] })
  const r = revealFor(byKey('lava beetle'), hidden, '', now)
  assert.deepEqual(r, { key: 'lava beetle', until: now + REVEAL_MS })
  assert.equal(revealLeft(r, now), 10)
  assert.equal(revealLeft(r, now + 1500), 9, 'rounded up')
  assert.equal(revealLeft(r, now + REVEAL_MS), 0)
  assert.equal(liveReveal(r, now + REVEAL_MS), null, 'over at ten seconds')
  assert.equal(revealFor(byKey('lava beetle'), cfg(), '', now), null, 'already shown')
  assert.equal(revealFor(byKey('lava beetle'), { ...hidden, pins: ['lava beetle'] }, '', now), null, 'pinned')
  const v = zoneLootView(PACK, hidden, '', { reveal: r })
  assert.ok(v.sections.find((s) => s.id === 'trash')?.rows.some((m) => m.key === 'lava beetle'), 'shown in its own section')
  assert.equal(v.hidden.length, 0)
  assert.ok(revealFor(byKey('ancient drake'), cfg(), '', now), 'out of era is hidden too')
})

// ---- log events and tags ---------------------------------------------------------------------

const con = (mob: string, ts: number, difficulty = 'looks kind of dangerous.'): ConsiderRow => ({ id: mob.toLowerCase(), mob, ts, rare: false, faction: 'scowls' as ConsiderRow['faction'], difficulty, cons: 1 })
const kill = (display: string, lastTs: number): KillInfo => ({ count: 1, bestTier: 0, firstTs: lastTs, lastTs, credited: 1, display, tiers: {} })

test('a con is the row whose time moved; the first snapshot is a baseline', () => {
  const rows = [con('King Tranix', 100), con('a sonic bat', 50)]
  assert.equal(lastConTs(rows), 100)
  assert.equal(newestCon(rows, 100), null)
  const next = newestCon([...rows, con('Solusek kobold shaman', 120)], 100)
  assert.equal(next?.mob, 'Solusek kobold shaman')
  assert.equal(next?.color, 'lightBlue')
  assert.equal(findZoneMob(PACK, 'A Sonic Bat')?.key, 'sonic bat', 'article and case fold')
  assert.equal(findZoneMob(PACK, 'Lasershark'), null)
})

test('a kill is a mob whose last kill moved; nothing before the first snapshot', () => {
  const before: KillMap = { 'a sonic bat': kill('a sonic bat', 10) }
  assert.deepEqual(newKills(null, before), [])
  const after: KillMap = { ...before, 'king tranix': kill('King Tranix', 20), 'a sonic bat': kill('a sonic bat', 30) }
  assert.deepEqual(newKills(before, after).map((k) => k.name), ['King Tranix', 'a sonic bat'], 'newest last')
})

test('short tags and the quiet line', () => {
  assert.equal(shortRespawn(8 * 3600), '8h')
  assert.equal(shortRespawn(1800), '30m')
  assert.equal(clockText(8 * 3600 - 48), '7:59:12')
  assert.equal(clockText(245), '4:05')
  const tranix = byKey('king tranix')
  assert.deepEqual(slainTag(tranix, 0, 48_000), { text: 'back in 7:59:12', back: true })
  assert.deepEqual(slainTag(tranix, 0, 9 * 3600_000), { text: 'may be up', back: true })
  assert.deepEqual(slainTag(byKey('lava beetle'), 0, 1000), { text: 'slain', back: false })
  assert.equal(levelConColor(50, 50), 'white')
  assert.equal(levelConColor(50, 54), 'red')
  assert.equal(levelConColor(50, 30), 'gray')
  assert.equal(levelConColor(null, 30), null)
  assert.equal(metaLine(tranix, 5, '(-1552, -385, ?)'), '(-1552, -385, ?) · 50% here · ×5 killed')
  assert.equal(metaLine(byKey('solusek kobold shaman'), 0, null).includes('PH for King Tranix'), true)
})

test('a pack for an unknown zone is empty, not everything', () => {
  const empty: ZoneLootPack = buildZoneLootPack('Nowhere', zoneCatalogMobs('Nowhere', CATALOG), SOURCES)
  assert.deepEqual(empty.mobs, [])
})

// ---- the sort inside each section (owner, 2026-11-28: Name, Level, Interaction) -----------------

const row = (name: string, hi: number | null, p: Partial<ZoneLootMob> = {}): ZoneLootMob => ({
  key: name.toLowerCase().replace(/^(?:an?|the) /, ''),
  name,
  aliases: [],
  level: hi === null ? '' : String(hi),
  lo: hi,
  hi,
  section: 'trash',
  outOfEra: false,
  drops: [],
  ...p
})
const ROWS: ZoneLootMob[] = [
  row('a fire giant', 44),
  row('Zordak Ragefire', 52),
  row('an ancient drake', 60, { outOfEra: true }),
  row('a burning nymph', null),
  row('Cinder', 30, { aliases: ['cinder the flame'] }),
  row('a lava beetle', 30),
  row('Gabbie Mardoddle', 20)
]
const order = (sort: ZoneLootConfig['sort'], levelAsc = false, seen: ReadonlyMap<string, number> = new Map()): string[] =>
  sortZoneMobs(ROWS, sort, levelAsc, seen).map((m) => m.key)

test('sort by level: the top of the range, highest first by default; no level after; out of era last', () => {
  assert.equal(DEFAULT_ZONE_LOOT_CONFIG.sort, 'level')
  assert.equal(DEFAULT_ZONE_LOOT_CONFIG.levelAsc, false, 'highest first, the order the overlay opened in before')
  assert.deepEqual(order('level'), ['zordak ragefire', 'fire giant', 'cinder', 'lava beetle', 'gabbie mardoddle', 'burning nymph', 'ancient drake'], 'ties by name')
  assert.deepEqual(order('level', true), ['gabbie mardoddle', 'cinder', 'lava beetle', 'fire giant', 'zordak ragefire', 'burning nymph', 'ancient drake'], 'lowest first keeps no-level and out of era last')
})

test('sort by name: article and case folded, out of era still last', () => {
  assert.deepEqual(order('name'), ['burning nymph', 'cinder', 'fire giant', 'gabbie mardoddle', 'lava beetle', 'zordak ragefire', 'ancient drake'])
})

const traded = (npc: string, ts: number): TurnInEvent => ({ ts, npc, items: ['Bone Chips'] })

test('sort by interaction: the newest con, kill or trade first, the rest after by name; another name counts', () => {
  const seen = interactionMap({
    kills: { 'a lava beetle': kill('a lava beetle', 500), 'zordak ragefire': kill('Zordak Ragefire', 100), 'an ancient drake': kill('an ancient drake', 9999) },
    cons: [con('Zordak Ragefire', 700), con('Cinder the Flame', 300)],
    trades: [traded('Gabbie Mardoddle', 800)],
    bought: [{ item: 'Water Flask', qty: 1, copper: 5, lastQty: 1, lastCopper: 5, merchant: 'a fire giant', ts: 50 }],
    sold: []
  })
  assert.equal(seen.get('lava beetle'), 500, 'keyed by the folded mob key')
  assert.equal(seen.get('zordak ragefire'), 700, 'a con after the kill is the newer interaction')
  assert.deepEqual(order('interaction', false, seen), ['gabbie mardoddle', 'zordak ragefire', 'lava beetle', 'cinder', 'fire giant', 'burning nymph', 'ancient drake'])
  assert.deepEqual(order('interaction', true, seen), order('interaction', false, seen), 'the level direction does not touch it')
  const sold = interactionMap({ kills: {}, cons: null, sold: [{ item: 'Rat Ears', lines: 1, copper: 2, lastCopper: 2, merchant: 'Cinder', ts: 900 }] })
  assert.equal(sold.get('cinder'), 900, 'a sale to a merchant counts')
  const twice = interactionMap({ kills: { 'a fire giant': kill('a fire giant', 10), 'fire giant': kill('Fire giant', 40) }, cons: null })
  assert.equal(twice.get('fire giant'), 40, 'two records of one mob: the newer wins')
})

const hailed = (name: string, ts: number): HailRow => ({ key: name.toLowerCase(), name, ts })

test('sort by interaction: a hail counts like a con, under any name of the mob', () => {
  const seen = interactionMap({
    kills: { 'a lava beetle': kill('a lava beetle', 500) },
    cons: [con('Zordak Ragefire', 700)],
    hails: [hailed('Gabbie Mardoddle', 900), hailed('Cinder the Flame', 600), hailed('A lava beetle', 100)]
  })
  assert.equal(seen.get('gabbie mardoddle'), 900)
  assert.equal(seen.get('lava beetle'), 500, 'an older hail does not undo a newer kill')
  assert.deepEqual(order('interaction', false, seen), ['gabbie mardoddle', 'zordak ragefire', 'cinder', 'lava beetle', 'burning nymph', 'fire giant', 'ancient drake'])
})

test('sort by interaction: each merchant keeps its own newest trade, though an item row names only the newest', () => {
  const bought = [{ item: 'Water Flask', qty: 2, copper: 10, lastQty: 1, lastCopper: 5, merchant: 'Gabbie Mardoddle', ts: 800 }]
  const without = interactionMap({ kills: {}, cons: null, bought })
  assert.equal(without.get('cinder'), undefined, 'the item row lost the older merchant')
  const seen = interactionMap({ kills: {}, cons: null, bought, merchants: [{ merchant: 'Cinder', ts: 400 }, { merchant: 'Gabbie Mardoddle', ts: 800 }] })
  assert.equal(seen.get('cinder'), 400)
  assert.deepEqual(order('interaction', false, seen).slice(0, 2), ['gabbie mardoddle', 'cinder'])
})

test('the sort applies inside each section; the section order and a reveal stay in place', () => {
  const byName = zoneLootView(PACK, cfg({ sort: 'name' }), '')
  assert.deepEqual(byName.sections.map((s) => s.id), ['raid', 'rare', 'ph', 'trash'])
  assert.deepEqual(byName.sections.find((s) => s.id === 'trash')?.rows.map((m) => m.key), ['greater kobold', 'lava beetle', 'sonic bat'])
  const lowFirst = zoneLootView(PACK, cfg({ levelAsc: true }), '')
  assert.deepEqual(lowFirst.sections.find((s) => s.id === 'trash')?.rows.map((m) => m.key), ['sonic bat', 'lava beetle', 'greater kobold'])
  const seen = interactionMap({ kills: { 'a sonic bat': kill('a sonic bat', 50) }, cons: null })
  const hidden = cfg({ sort: 'interaction', hidden: ['lava beetle'] })
  const r = revealFor(byKey('lava beetle'), hidden, '', 0)
  const trash = zoneLootView(PACK, hidden, '', { reveal: r, seen }).sections.find((s) => s.id === 'trash')?.rows.map((m) => m.key)
  assert.deepEqual(trash, ['sonic bat', 'greater kobold', 'lava beetle'], 'the revealed mob sits at its sorted place in its own section')
})

test('the config keeps the sort safe; a kill lights its row only briefly', () => {
  assert.ok(KILL_LIGHT_MS > 0 && KILL_LIGHT_MS < REVEAL_MS)
  const n = normalizeZoneLootConfig({ sort: 'interaction', levelAsc: true })
  assert.deepEqual([n.sort, n.levelAsc], ['interaction', true])
  const bad = normalizeZoneLootConfig({ sort: 'loot', levelAsc: 'yes' })
  assert.deepEqual([bad.sort, bad.levelAsc], ['level', false], 'an unknown value takes the default')
})

// ---- Categories off: one flat list (owner, 2026-11-28) -----------------------------------------

test('Categories off: one flat list of every shown row, in the chosen sort, the kinds kept as tags', () => {
  const sectioned = zoneLootView(PACK, cfg({ sort: 'name' }), '')
  const flat = zoneLootView(PACK, cfg({ sort: 'name', categories: false }), '')
  assert.deepEqual(flat.sections.map((s) => s.id), ['all'], 'one list, no section headers')
  const rows = flat.sections[0].rows
  assert.equal(flat.shown, sectioned.shown, 'the same rows, only not grouped')
  assert.deepEqual(new Set(rows.map((m) => m.key)), new Set(sectioned.sections.flatMap((s) => s.rows.map((m) => m.key))))
  assert.deepEqual(rows.map((m) => m.key), [...rows.map((m) => m.key)].sort((a, b) => a.localeCompare(b)), 'Name sorts across the kinds')
  assert.ok(new Set(rows.map((m) => m.section)).size > 1, 'raid, rare, PH and trash rows stand mixed')
  const byLevel = zoneLootView(PACK, cfg({ categories: false }), '').sections[0].rows.map((m) => m.hi ?? -1)
  assert.deepEqual(byLevel, [...byLevel].sort((a, b) => b - a), 'Level sorts the whole list, highest first')
  assert.deepEqual(rows.map((m) => flatTag(m)).filter((t) => t !== null).sort(), rows.filter((m) => m.section !== 'trash').map((m) => (m.section === 'ph' ? 'PH' : m.section)).sort())
  assert.equal(flatTag(byKey('lava beetle')), null, 'trash carries no tag')
})

test('Categories off: the chips, the filter and out of era still narrow it; Hidden stays its own fold', () => {
  const flat = cfg({ categories: false })
  assert.ok(!zoneLootView(PACK, cfg({ categories: false, showRaid: false }), '').sections[0].rows.some((m) => m.section === 'raid'))
  assert.ok(!zoneLootView(PACK, cfg({ categories: false, showRare: false }), '').sections[0].rows.some((m) => m.section === 'rare'))
  assert.ok(!zoneLootView(PACK, cfg({ categories: false, showTrash: false }), '').sections[0].rows.some((m) => m.section === 'trash'))
  assert.deepEqual(zoneLootView(PACK, flat, 'cloak').sections[0].rows.map((m) => m.key).sort(), ['king tranix', 'lord nagafen'])
  assert.ok(!zoneLootView(PACK, flat, '').sections[0].rows.some((m) => m.outOfEra))
  assert.equal(zoneLootView(PACK, cfg({ categories: false, showOoe: true }), '').sections[0].rows.at(-1)?.key, 'ancient drake', 'out of era sinks last')
  const hid = zoneLootView(PACK, cfg({ categories: false, hidden: ['lava beetle'] }), '')
  assert.deepEqual(hid.hidden.map((m) => m.key), ['lava beetle'], 'a hidden mob stays in the Hidden fold')
  assert.ok(!hid.sections[0].rows.some((m) => m.key === 'lava beetle'), '…and out of the flat list')
  const r = revealFor(byKey('lava beetle'), cfg({ categories: false, hidden: ['lava beetle'] }), '', 0)
  const revealed = zoneLootView(PACK, cfg({ categories: false, hidden: ['lava beetle'] }), '', { reveal: r })
  assert.ok(revealed.sections[0].rows.some((m) => m.key === 'lava beetle'), 'a reveal shows it in the flat list at its sorted place')
  assert.deepEqual(zoneLootView(PACK, cfg({ categories: false }), 'no such thing').sections, [], 'nothing shown: no empty header')
})

// ---- the config migration: Hide trash became Trash, Categories is new (owner, 2026-11-28) --------

test('the migration: a stored Hide trash flips into Trash, so nobody sees a change; Categories starts on', () => {
  assert.equal(normalizeZoneLootConfig({ hideTrash: true }).showTrash, false, 'trash hidden stays hidden')
  assert.equal(normalizeZoneLootConfig({ hideTrash: false }).showTrash, true, 'trash shown stays shown')
  assert.equal(normalizeZoneLootConfig({}).showTrash, true, 'the default keeps the old default: trash shown')
  assert.equal(normalizeZoneLootConfig({ hideTrash: true, showTrash: true }).showTrash, true, 'a blob already migrated keeps its own word')
  assert.equal(normalizeZoneLootConfig({ hideTrash: 'yes' }).showTrash, true, 'a non-boolean takes the default')
  assert.equal('hideTrash' in normalizeZoneLootConfig({ hideTrash: true }), false, 'the old key is not written back')
  assert.equal(normalizeZoneLootConfig({}).categories, true, 'Categories absent reads as on: the sections as before')
  assert.equal(normalizeZoneLootConfig({ categories: false }).categories, false)
  assert.deepEqual(migrateZoneLootBlob({ hideTrash: true, raidOnly: true, hidden: ['x'] }), { showTrash: false, hidden: ['x'], categories: true })
  const inc = normalizeZoneLootConfig({ raidOnly: true, rareOnly: true })
  assert.deepEqual([inc.showRaid, inc.showRare, 'raidOnly' in inc, 'rareOnly' in inc], [true, true, false, false], 'the old Raid only and Rare only come back as everything shown')
  const old = { hidden: ['a'], pins: [], closed: ['hidden'], raidOnly: true, hideTrash: true, showOoe: false, showDrops: false, rareOnly: true, stats: false, tierMax: 3, sort: 'name', levelAsc: true }
  const n = normalizeZoneLootConfig(old)
  assert.deepEqual(
    { ...n },
    { hidden: ['a'], pins: [], closed: ['hidden'], showRaid: true, showRare: true, showTrash: false, showOoe: false, showDrops: false, stats: false, categories: true, tierMax: 3, sort: 'name', levelAsc: true },
    'every other setting comes through untouched'
  )
  const stored = { open: true, locked: false, bgAlpha: 1, bounds: undefined, drill: null, zoneLoot: old as unknown as ZoneLootConfig }
  applyZoneLootKnobs('zoneLoot', stored)
  assert.deepEqual(stored.zoneLoot, n, "main's write stores the migrated shape")
  assert.deepEqual(normalizeZoneLootConfig(undefined).closed, ['hidden'])
  assert.deepEqual(normalizeZoneLootConfig({ closed: ['all', 'hidden'] }).closed, ['all', 'hidden'], 'the flat list folds and is saved like a section')
})
