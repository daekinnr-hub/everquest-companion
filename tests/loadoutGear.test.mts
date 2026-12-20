// loadoutGear.test.mts — what each class loadout has equipped (fork #43; src/shared/loadoutGear.ts, loadoutWho.ts, the
// Inventory tab's words in loadoutWords.ts): the pending store (keep, dismiss sticks, caps, a damaged file), filing
// only on the player's click (under a named loadout or a new one; a newer snapshot is never replaced by an older
// export), rename and forget, the guess (gear, then /who classes and race, then a new name), the stale warning, the
// own /who row with its race, and the tags the Inventory tab draws, with the column, its default and its filter.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse'
import {
  EMPTY_LOADOUT_GEAR,
  PENDING_CAP,
  STALE_DAYS,
  addLoadout,
  fileExport,
  forgetGear,
  gearItemKey,
  hasFiledGear,
  loadoutTags,
  normalizeLoadoutGearState,
  normalizeLoadoutGearStore,
  noteExport,
  renameLoadout,
  setStaleDays,
  staleDaysOf,
  staleReason,
  withCharacter,
  wornSnapshot,
  type LoadoutGearState,
  type PendingExport
} from '../src/shared/loadoutGear'
import { ownWhoBefore, ownWhoRow } from '../src/shared/loadoutWho'
import { gearDiff, gearDiffLimit, guessedClassesAt, guessLoadout, unwearable, withClasses } from '../src/shared/loadoutGuess'
import type { ClassAbbr, ComboInterval, ComboProvenance } from '../src/shared/classCombo'
import { cellText, defaultHeldColumns, DEFAULT_HELD_COLUMNS, filterHeld, HELD_COLUMNS, heldTotals, judge, SOCKET_LANE, withLoadouts, type JudgedItem } from '../src/renderer/src/features/inventory/heldItems'
import { BETA_MARK, guessWords, loadoutsHover, NO_SNAPSHOT, PENDING_WARNING, slotLabel, staleWords, TAGS_NOTE, unwearableWords, whoWords } from '../src/renderer/src/features/inventory/loadoutWords'

const H = 3_600_000
const DAY = 24 * H
const T0 = Date.UTC(2026, 11, 18, 12)
const SLOTS = ['primary', 'secondary', 'head', 'ear1', 'chest', 'legs', 'arms', 'feet', 'hands', 'neck']

const exp = (at: number, names: string[], who?: PendingExport['who']): PendingExport => ({
  at,
  slots: names.map((name, i) => ({ slot: SLOTS[i] ?? `s${String(i)}`, name })),
  ...(who === undefined ? {} : { who })
})

/** One loadout's id by its name. */
const idOf = (s: LoadoutGearState, name: string): string => {
  const l = s.loadouts.find((x) => x.name === name)
  assert.ok(l, `no loadout ${name}`)
  return l.id
}

test('a snapshot is the export\'s worn slots and the exaltations and ornaments socketed in them, nothing from bags or banks', () => {
  const dump = parseInventoryDump(readFileSync(join(import.meta.dirname, 'fixtures', 'Primitive_freeport-Inventory.txt'), 'utf8'))
  const s = wornSnapshot(dump, T0)
  assert.equal(s.at, T0)
  const items = s.slots.filter((x) => !x.slot.includes('/'))
  assert.ok(items.length > 10 && items.length <= 24, String(items.length))
  assert.ok(items.every((x) => !x.name.endsWith('(Exaltation)') && x.name !== 'Empty'))
  assert.equal(new Set(s.slots.map((x) => x.slot)).size, s.slots.length, 'one entry per slot')
  assert.ok(s.slots.some((x) => x.slot === 'any1' && x.name === 'Brigandine Tunic +1'), 'the measured shape: Any Slot holds the tunic')
  assert.ok(s.slots.some((x) => x.slot === 'face/7' && x.name === 'Polished Mithril Mask (Exaltation)'), 'the exaltation in the worn face piece, by its socket')
  assert.ok(s.slots.filter((x) => x.slot.includes('/')).every((x) => / \((Exaltation|Ornamentation)\)$/.test(x.name)), 'a socket slot holds an exaltation or ornament, never an Empty')
  assert.equal(slotLabel('face/7'), 'Face socket')
  assert.equal(slotLabel('ear2'), 'Ear')
})

test('an export is kept once as pending, newest first; the cap drops the oldest; nothing is filed by itself', () => {
  let s = noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['Sword']))
  assert.equal(noteExport(s, exp(T0, ['Sword'])), s, 'the same export (its time) again changes nothing')
  s = noteExport(s, exp(T0 + H, ['Axe']))
  assert.deepEqual(s.pending.map((p) => p.at), [T0 + H, T0])
  assert.deepEqual(s.loadouts, [], 'no loadout is made or filed without the click')
  for (let i = 2; i < PENDING_CAP + 5; i++) s = noteExport(s, exp(T0 + i * H, ['Axe']))
  assert.equal(s.pending.length, PENDING_CAP)
  assert.equal(s.pending[s.pending.length - 1].at, T0 + 5 * H)
})

test('filing on the click: a new named loadout, then a newer export replaces its gear, an older one never does', () => {
  const who = { at: T0 - 60_000, classes: ['PAL', 'BRD', 'ROG'] as const, race: 'Dark Elf' }
  let s = noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['Old Sword'], { ...who, classes: [...who.classes] }))
  s = fileExport(s, T0, { name: '  Tank  ' })
  assert.deepEqual(s.loadouts.map((l) => [l.name, l.classes.join('/'), l.race, l.snapshot?.at]), [['Tank', 'PAL/BRD/ROG', 'Dark Elf', T0]])
  assert.deepEqual(s.pending, [])
  const tank = idOf(s, 'Tank')
  s = noteExport(s, exp(T0 + H, ['New Sword']))
  s = fileExport(s, T0 + H, { id: tank })
  assert.equal(s.loadouts[0].snapshot?.slots[0].name, 'New Sword')
  assert.equal(s.loadouts[0].classes.join('/'), 'PAL/BRD/ROG', 'an export with no /who keeps the loadout\'s classes')
  assert.equal(fileExport(s, 12345, { id: tank }), s, 'an export that is not pending changes nothing')
  assert.equal(fileExport(s, T0 + H, { name: '   ' }), s)
  // an older export read late (dismissed or not) is not news: `seen`
  assert.equal(noteExport(s, exp(T0 + H / 2, ['x'])), s)
})

test('two loadouts with the same classes stay two, and each keeps its own gear', () => {
  const who = (at: number): PendingExport['who'] => ({ at, classes: ['WAR', 'CLR', 'SHM'] })
  let s = fileExport(noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['Shield'], who(T0))), T0, { name: 'Tank' })
  s = fileExport(noteExport(s, exp(T0 + H, ['Two Hander'], who(T0 + H))), T0 + H, { name: 'DPS' })
  assert.deepEqual(s.loadouts.map((l) => [l.name, l.snapshot?.slots[0].name]), [['Tank', 'Shield'], ['DPS', 'Two Hander']])
  assert.notEqual(idOf(s, 'Tank'), idOf(s, 'DPS'))
})

test('rename, add by name, forget a loadout, dismiss a pending export: each sticks', () => {
  let s = fileExport(noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['A'])), T0, { name: 'Tank' })
  const tank = idOf(s, 'Tank')
  s = renameLoadout(s, tank, 'Main tank')
  assert.equal(s.loadouts[0].name, 'Main tank')
  assert.equal(renameLoadout(s, tank, ''), s)
  s = addLoadout(s, 'Crafting', T0 + 1)
  assert.equal(s.loadouts.find((l) => l.name === 'Crafting')?.snapshot, null, 'named before any export is filed')
  assert.equal(hasFiledGear(addLoadout(EMPTY_LOADOUT_GEAR, 'X', T0)), false)
  assert.equal(hasFiledGear(s), true)
  s = forgetGear(s, { loadout: tank })
  assert.deepEqual(s.loadouts.map((l) => l.name), ['Crafting'])
  assert.equal(noteExport(s, exp(T0, ['A'])), s, 'the forgotten loadout\'s export, read again at startup, does not come back')
  let p = noteExport(s, exp(T0 + H, ['B']))
  p = forgetGear(p, { pending: T0 + H })
  assert.equal(noteExport(p, exp(T0 + H, ['B'])), p, 'nor a dismissed one')
  assert.equal(noteExport(p, exp(T0 + 2 * H, ['B'])).pending.length, 1, 'a newer export is')
})

test('a damaged or hand-edited store reads as what is valid in it; the first build\'s shape is named by its classes', () => {
  const s = normalizeLoadoutGearState({
    loadouts: [
      { id: 'a', name: ' ', snapshot: null },
      { id: 'b', name: 'Tank', classes: ['WAR', 'WAR'], snapshot: { at: T0, slots: [{ slot: 'primary', name: 'Sword' }, { slot: '', name: 'x' }, 7] } },
      { id: 'b', name: 'Dup', snapshot: null },
      { at: T0 - H, classes: ['CLR', 'WAR'], slots: [{ slot: 'primary', name: 'Older' }] }
    ],
    pending: [{ at: T0, slots: [] }, { at: T0 + H, slots: [], who: { at: T0, classes: ['XYZ'] } }, { at: T0 + H, slots: [] }, null]
  })
  assert.deepEqual(s.loadouts.map((l) => [l.id, l.name, l.classes.join('/'), l.snapshot?.slots.map((x) => x.name)]), [
    ['b', 'Tank', '', ['Sword']],
    ['c:CLR/WAR', 'CLR/WAR', 'CLR/WAR', ['Older']]
  ])
  assert.deepEqual(s.pending, [{ at: T0 + H, slots: [] }], 'a filed time is not pending, a bad /who is dropped, a repeat kept once')
  assert.equal(s.seen, T0 + H)
  assert.deepEqual(normalizeLoadoutGearState('nope'), EMPTY_LOADOUT_GEAR)
  assert.deepEqual(normalizeLoadoutGearStore([1, 2]), {})
  const store = withCharacter(withCharacter({}, 'a_oggok', s), 'b_oggok', EMPTY_LOADOUT_GEAR)
  assert.deepEqual(Object.keys(withCharacter(store, 'a_oggok', s)), ['b_oggok', 'a_oggok'], 'the last written is filed last')
})

test('the guess: at most 3 worn slots differ, else the /who classes and race, else a new loadout named after them', () => {
  const war = (at: number): PendingExport['who'] => ({ at, classes: ['WAR', 'CLR', 'SHM'], race: 'Ogre' })
  const tankGear = ['Shield', 'Mace', 'Helm', 'Ear', 'Plate', 'Greaves', 'Sleeves', 'Boots', 'Gloves', 'Torc']
  let s = fileExport(noteExport(EMPTY_LOADOUT_GEAR, exp(T0, tankGear, war(T0))), T0, { name: 'Tank' })
  s = fileExport(noteExport(s, exp(T0 + H, ['Axe', 'Dagger', 'Cap', 'Ear2', 'Leather', 'Pants', 'Bands', 'Shoes', 'Mitts', 'Chain'], war(T0 + H))), T0 + H, { name: 'DPS' })
  const tank = idOf(s, 'Tank')
  const three = exp(T0 + 2 * H, [...tankGear.slice(0, 7), 'x', 'y', 'z'], war(T0 + 2 * H))
  assert.deepEqual(gearDiff(three, s.loadouts[0].snapshot ?? { at: 0, slots: [] }), { differ: 3, of: 10 })
  assert.deepEqual(guessLoadout(s, three), { kind: 'gear', id: tank, differ: 3, of: 10 }, 'same classes as DPS, but the gear says Tank')
  const four = exp(T0 + 2 * H, [...tankGear.slice(0, 6), 'w', 'x', 'y', 'z'], war(T0 + 2 * H))
  assert.deepEqual([gearDiffLimit(10), gearDiffLimit(20), gearDiffLimit(21), gearDiffLimit(27), gearDiffLimit(40)], [3, 3, 3, 4, 6], '15% rounded down, never below 3')
  assert.deepEqual(guessLoadout(s, four), { kind: 'new', name: 'WAR/CLR/SHM', closest: { id: tank, differ: 4, of: 10 } }, 'four differ: not by gear, and two loadouts share the classes')
  assert.equal(guessWords(guessLoadout(s, four), s), 'No saved loadout matches, so a new one is suggested. 4 of 10 slots differ from Tank\'s last export.')
  const fewer = exp(T0 + 2 * H, tankGear.slice(0, 7), war(T0 + 2 * H))
  assert.deepEqual(gearDiff(fewer, s.loadouts[0].snapshot ?? { at: 0, slots: [] }), { differ: 3, of: 10 }, 'a slot emptied counts as differing')
  const solo = forgetGear(s, { loadout: idOf(s, 'DPS') })
  assert.deepEqual(guessLoadout(solo, four), { kind: 'who', id: tank, closest: { id: tank, differ: 4, of: 10 } })
  assert.equal(guessLoadout(solo, { ...four, who: { at: T0, classes: ['WAR', 'CLR', 'SHM'], race: 'Troll' } }).kind, 'new', 'another race is another loadout')
  assert.deepEqual(guessLoadout(EMPTY_LOADOUT_GEAR, four), { kind: 'new', name: 'WAR/CLR/SHM' })
  assert.deepEqual(guessLoadout(EMPTY_LOADOUT_GEAR, exp(T0, ['x'])), { kind: 'new', name: 'Loadout 1' })
  const named = fileExport(noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['q'])), T0, { name: 'WAR/CLR/SHM' })
  assert.deepEqual(guessLoadout(named, { ...four, who: { at: T0, classes: ['WAR', 'CLR', 'SHM'], race: 'Troll' } }), { kind: 'new', name: 'WAR/CLR/SHM (2)', closest: { id: idOf(named, 'WAR/CLR/SHM'), differ: 10, of: 10 } })
  assert.equal(guessWords({ kind: 'gear', id: tank, differ: 2, of: 10 }, s), "Picked because only 2 of 10 slots differ from Tank's last export.")
  assert.equal(guessWords({ kind: 'gear', id: tank, differ: 0, of: 10 }, s), "Picked because all 10 slots match Tank's last export.")
  // exaltations and ornaments in the sockets count too (owner: "you'd have to expand it to more then 3 if we include exaltations")
  const socketed = { at: T0 + 3 * H, slots: [...three.slots, { slot: 'head/7', name: 'Bat Wing (Exaltation)' }] }
  assert.deepEqual(gearDiff(socketed, s.loadouts[0].snapshot ?? { at: 0, slots: [] }), { differ: 4, of: 11 })
  // 20 items and 7 exaltations: 4 may differ (15% of 27), 5 may not
  const big = Array.from({ length: 20 }, (_, i) => ({ slot: `i${String(i)}`, name: `Item ${String(i)}` }))
  const exalts = Array.from({ length: 7 }, (_, i) => ({ slot: `i${String(i)}/7`, name: `Ex ${String(i)} (Exaltation)` }))
  const big1 = fileExport(noteExport(EMPTY_LOADOUT_GEAR, { at: T0, slots: [...big, ...exalts] }), T0, { name: 'Main' })
  const swap = (n: number): PendingExport => ({ at: T0 + H, slots: [...big.map((x, i) => (i < n ? { ...x, name: `Other ${String(i)}` } : x)), ...exalts] })
  assert.deepEqual(guessLoadout(big1, swap(4)), { kind: 'gear', id: idOf(big1, 'Main'), differ: 4, of: 27 })
  assert.equal(guessLoadout(big1, swap(5)).kind, 'new')
})

function interval(startTs: number, endTs: number | null, classes: ClassAbbr[], provenance: ComboProvenance): ComboInterval {
  return {
    id: `ci${String(startTs)}`,
    startTs,
    endTs,
    startLo: startTs,
    startHi: startTs,
    endLo: endTs,
    endHi: endTs,
    startReason: provenance === 'who' ? 'who' : 'evidenceShift',
    expectedSlots: 3,
    slots: classes.map((c) => ({ candidates: [c], confidence: 1, provenance, because: [] })),
    levelLo: 50,
    levelHi: 50,
    evidenceCount: 10,
    userLocked: false
  }
}

test('no /who: the class detection\'s classes at the export\'s time, labelled guessed, race unknown', () => {
  const intervals = [interval(T0 - H, T0 + H, ['SHD', 'RNG', 'SHM'], 'inferred'), { ...interval(T0 + H, null, ['WAR'], 'inferred'), slots: [{ candidates: ['WAR', 'PAL'] as ClassAbbr[], confidence: 0.5, provenance: 'inferred' as const, because: [] }] }]
  assert.deepEqual(guessedClassesAt(intervals, T0), ['SHD', 'RNG', 'SHM'])
  assert.equal(guessedClassesAt(intervals, T0 + 2 * H), null, 'a slot still ambiguous guesses nothing')
  const p = withClasses(exp(T0, ['Sword']), intervals)
  assert.deepEqual(p.who, { at: T0, classes: ['SHD', 'RNG', 'SHM'], guessed: true })
  assert.equal(whoWords(p), 'Classes guessed from your log, no /who found: SHD/RNG/SHM.')
  const stated = exp(T0, ['Sword'], { at: T0, classes: ['PAL'] })
  assert.equal(withClasses(stated, intervals), stated, 'a /who wins')
  assert.equal(whoWords(withClasses(exp(T0 + 2 * H, ['x']), intervals)), 'No /who of yours found before this export, and your log did not show its classes.')
  // filing stores only /who-stated classes, never a guess
  const filed = fileExport(noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['Sword'])), T0, { name: 'Tank' })
  assert.deepEqual(filed.loadouts[0].classes, [])
})

test('the class check: a worn item none of the classes can wear is named; sockets and unknown lists never are', () => {
  const lists: Record<string, string[]> = { 'Shield of War': ['WAR', 'PAL'], 'Robe of Night': ['NEC', 'WIZ', 'MAG', 'ENC'] }
  const of = (name: string): readonly string[] | undefined => lists[name]
  const e = { at: T0, slots: [{ slot: 'primary', name: 'Shield of War' }, { slot: 'chest', name: 'Robe of Night' }, { slot: 'legs', name: 'Mystery Pants' }, { slot: 'chest/7', name: 'Robe of Night' }] }
  assert.deepEqual(unwearable(e, ['PAL', 'MNK', 'ENC'], of), [], 'any one class that can wear it is enough')
  assert.deepEqual(unwearable(e, ['WAR', 'CLR', 'SHM'], of), ['Robe of Night'])
  assert.deepEqual(unwearable(e, [], of), [])
  assert.equal(unwearableWords(['Robe of Night'], ['WAR', 'CLR', 'SHM']), "Robe of Night can't be worn by WAR/CLR/SHM. Is this the right loadout?")
  assert.equal(unwearableWords(['A', 'B', 'C'], ['WAR']), "A and 2 more can't be worn by WAR. Is this the right loadout?")
  assert.equal(unwearableWords([], ['WAR']), null)
})

test('stale: older than an unfiled export of the same classes, or the player\'s days; the words say which', () => {
  const who = (at: number): PendingExport['who'] => ({ at, classes: ['PAL', 'BRD', 'ROG'] })
  const s = fileExport(noteExport(EMPTY_LOADOUT_GEAR, exp(T0, ['Sword'], who(T0))), T0, { name: 'Tank' })
  const tank = s.loadouts[0]
  assert.equal(staleReason(s, tank, T0 + DAY), null)
  assert.deepEqual(staleReason(s, tank, T0 + STALE_DAYS * DAY), { kind: 'old', days: STALE_DAYS })
  assert.deepEqual(staleReason(setStaleDays(s, 3), tank, T0 + 3 * DAY), { kind: 'old', days: 3 }, 'the character\'s own setting')
  assert.equal(staleWords(s, tank, T0 + 9 * DAY), 'Check: 9 days old (stale after 7).')
  assert.equal(staleWords(setStaleDays(s, 14), tank, T0 + 9 * DAY), null)
  assert.equal(staleWords(setStaleDays(s, 3), tank, T0 + 9 * DAY), 'Check: 9 days old (stale after 3).')
  assert.deepEqual([staleDaysOf(s), staleDaysOf(setStaleDays(s, 14)), staleDaysOf(setStaleDays(s, 0)), staleDaysOf(setStaleDays(s, 9999)), staleDaysOf(setStaleDays(s, 'x'))], [7, 14, 1, 365, 7])
  assert.equal(setStaleDays(s, 7), s, 'the default changes nothing')
  assert.equal(normalizeLoadoutGearState({ ...setStaleDays(s, 14) }).staleDays, 14, 'kept with the character\'s loadouts')
  assert.equal(normalizeLoadoutGearState({ loadouts: [], pending: [], staleDays: 'soon' }).staleDays, undefined)
  const store = withCharacter(withCharacter({}, 'a_oggok', setStaleDays(s, 14)), 'b_oggok', s)
  assert.deepEqual([staleDaysOf(store.a_oggok), staleDaysOf(store.b_oggok)], [14, 7], 'each character is separate')
  const newer = noteExport(s, exp(T0 + H, ['Axe'], who(T0 + H)))
  assert.deepEqual(staleReason(newer, tank, T0 + 2 * H), { kind: 'newer', at: T0 + H })
  assert.match(staleWords(newer, tank, T0 + 2 * H) ?? '', /^Check: an unfiled export of PAL\/BRD\/ROG from .+ is newer\.$/)
  assert.equal(staleReason(noteExport(s, exp(T0 + H, ['Axe'], { at: T0 + H, classes: ['WAR'] })), tank, T0 + 2 * H), null, 'another class set is not this loadout')
})

test('the own /who row: classes in their order, the race, any of the character\'s names; the newest before the export', () => {
  const names = new Set(['primitive'])
  assert.deepEqual(ownWhoRow('[Tue Jul 28 20:16:48 2026] [17 PAL/MNK/ENC] Primitive (Dark Elf)  ZONE: The City of Guk (guktop)  ', names), {
    at: new Date(2026, 6, 28, 20, 16, 48).getTime(),
    classes: ['PAL', 'MNK', 'ENC'],
    race: 'Dark Elf'
  })
  assert.equal(ownWhoRow('[Tue Jul 28 20:16:48 2026] [17 PAL/MNK/ENC] Someoneelse (Dark Elf)  ZONE: guk', names), null, 'another player')
  assert.equal(ownWhoRow('[Tue Jul 28 20:16:48 2026] AFK [17 WAR] Primitive (Ogre) <Guild Name>  ZONE: guk', names)?.race, 'Ogre')
  const log = [
    '[Tue Jul 28 14:11:26 2026] [7 CLR/BER] Primitive (Froglok)  ZONE: West Commonlands (commons)  ',
    '[Tue Jul 28 14:14:48 2026] [7 PAL/ENC] Primitive (Froglok)  ZONE: West Commonlands (commons)  ',
    '[Tue Jul 28 17:25:15 2026] [10 PAL/ROG/ENC] Primitive (Froglok)  ZONE: The Ocean of Tears (oot)  '
  ].join('\r\n')
  const at = new Date(2026, 6, 28, 15, 0, 0).getTime()
  assert.deepEqual(ownWhoBefore(log, ['Primitive'], at)?.classes, ['PAL', 'ENC'], 'the newest before, never one after')
  assert.equal(ownWhoBefore(log, ['Primitive'], new Date(2026, 6, 28, 14, 0, 0).getTime()), null)
  assert.equal(whoWords(exp(at, ['x'], { at: at - 30_000, classes: ['PAL', 'ENC'], race: 'Froglok' })), '/who just before it: PAL/ENC, Froglok.')
  assert.equal(whoWords(exp(at, ['x'])), 'No /who of yours found before this export, and your log did not show its classes.')
})

test('the tags: by the player\'s name, on the name with its +N; an exaltation is its own key; the hover counts worn against held', () => {
  let s = noteExport(EMPTY_LOADOUT_GEAR, { at: T0, slots: [{ slot: 'primary', name: 'Fine Steel Sword +3' }, { slot: 'ear1', name: 'Gold Earring*' }, { slot: 'ear2', name: 'Gold Earring*' }, { slot: 'ear1/7', name: 'Gold Earring (Exaltation)' }] })
  s = fileExport(s, T0, { name: 'Tank' })
  s = noteExport(s, { at: T0 + H, slots: [{ slot: 'secondary', name: 'Fine Steel Sword +3' }], who: { at: T0 + H, classes: ['PAL', 'BRD', 'ROG'] } })
  s = fileExport(s, T0 + H, { name: 'DPS' })
  s = addLoadout(s, 'Crafting', T0 + 2 * H)
  const tags = loadoutTags(s)
  assert.deepEqual(tags.get('fine steel sword +3')?.map((t) => [t.label, t.classes, t.slots]), [['DPS', 'PAL/BRD/ROG', ['secondary']], ['Tank', '', ['primary']]])
  assert.deepEqual(tags.get('gold earring')?.map((t) => t.slots), [['ear1', 'ear2']], 'one tag per loadout, both its slots; the exaltation is not the earring')
  assert.deepEqual(tags.get('gold earring (exaltation)')?.map((t) => [t.label, t.slots]), [['Tank', ['ear1/7']]])
  assert.equal(tags.get('fine steel sword'), undefined, 'a +0 spare is not the +3 worn')
  assert.equal(gearItemKey('Cloak of Flames +7 (Exaltation)'), 'cloak of flames +7 (exaltation)')
  assert.equal(gearItemKey('Cloak of Flames +0'), 'cloak of flames')
  assert.equal(gearItemKey('Silk Sash (Ornamentation)'), 'silk sash (ornamentation)')
  const hover = loadoutsHover({ loadouts: tags.get('fine steel sword +3'), heldTotal: 3 }, s, T0 + 3 * H) ?? ''
  assert.match(hover, /^Equipped in these loadouts, as their last export showed:\nDPS \(PAL\/BRD\/ROG\): Secondary, export of .+\. DPS wears 1 · you hold 3\n/)
  assert.ok(hover.includes('Tank wears 1 · you hold 3'))
  assert.ok(hover.includes(`Crafting: not checked. ${NO_SNAPSHOT}`), 'a loadout with no export says so instead of showing no tag')
  assert.ok(hover.endsWith(TAGS_NOTE))
  assert.ok(loadoutsHover({ loadouts: tags.get('gold earring') }, s, T0)?.includes('Tank: Ear, export of'), 'two ears read once, counted twice')
  assert.ok(loadoutsHover({ loadouts: tags.get('gold earring') }, s, T0)?.includes('Tank wears 2 · you hold 2'))
  assert.ok((loadoutsHover({}, s, T0) ?? '').startsWith('No saved loadout had it equipped in its last export.'))
  assert.equal(loadoutsHover({}, EMPTY_LOADOUT_GEAR, T0), undefined)
})

test('the warnings read as the owner asked', () => {
  assert.equal(PENDING_WARNING, "Check this is the loadout you're wearing. The app can't see loadout swaps.")
  assert.ok(TAGS_NOTE.startsWith('Tags come from your last export of each loadout. Before destroying an item, check it in game.'))
  assert.equal(BETA_MARK, '(beta)')
})

test('Equipped in: in the picker, a default once an export is filed, and a filter that counts', () => {
  assert.ok(HELD_COLUMNS.includes('loadouts'))
  assert.ok(!DEFAULT_HELD_COLUMNS.includes('loadouts'), 'not before anything is filed: the defaults fit 1100 px')
  assert.deepEqual(defaultHeldColumns(false), DEFAULT_HELD_COLUMNS)
  assert.deepEqual(defaultHeldColumns(true), [...DEFAULT_HELD_COLUMNS, 'loadouts'])
  const row = (name: string, loadouts?: JudgedItem['loadouts']): JudgedItem => ({
    ...judge({ id: `bags|${name}`, name, item: name, lane: 'bags', count: 1, spots: [], hosts: [] }, undefined, new Map(), new Map()),
    ...(loadouts === undefined ? {} : { loadouts })
  })
  const items = [row('Sword', [{ id: 'a', label: 'DPS', classes: 'WAR/BER', at: T0, slots: ['primary'] }, { id: 'b', label: 'Tank', classes: '', at: T0, slots: ['secondary'] }]), row('Junk')]
  assert.equal(cellText(items[0], 'loadouts'), 'DPS, Tank')
  assert.equal(cellText(items[1], 'loadouts'), '')
  assert.deepEqual(filterHeld(items, { query: '', place: null, use: 'loadout' }).shown.map((i) => i.name), ['Sword'])
  assert.equal(filterHeld(items, { query: '', place: null, use: null }).uses.get('loadout'), 1)
})

test('a row is tagged by the item it is: a spare copy is, a socketed or spare exaltation only by its own key, with the held total', () => {
  const s = fileExport(noteExport(EMPTY_LOADOUT_GEAR, { at: T0, slots: [{ slot: 'face', name: 'Polished Mithril Mask' }, { slot: 'face/7', name: 'Batfang Headband (Exaltation)' }] }), T0, { name: 'Tank' })
  const tags = loadoutTags(s)
  const row = (name: string, lane: string, count = 1, gem?: 'Exaltation' | 'Ornament'): JudgedItem =>
    judge({ id: `${lane}|${name}`, name, item: name, lane, count, spots: [], hosts: [], ...(gem === undefined ? {} : { gem }) }, undefined, new Map(), new Map())
  const rows = [row('Polished Mithril Mask', 'bank'), row('Polished Mithril Mask (Exaltation)', 'keyring', 2, 'Exaltation'), row('Batfang Headband (Exaltation)', SOCKET_LANE, 1, 'Exaltation'), row('Batfang Headband (Exaltation)', 'bags', 2, 'Exaltation')]
  const totals = heldTotals(rows)
  const [mask, spareMaskExaltation, socketed, spareExaltation] = rows.map((r) => withLoadouts(r, tags, totals))
  assert.deepEqual(mask.loadouts?.map((t) => t.label), ['Tank'])
  assert.equal(spareMaskExaltation.loadouts, undefined, 'a spare mask exaltation is not the worn mask')
  assert.deepEqual([socketed.loadouts?.map((t) => t.label), socketed.heldTotal], [['Tank'], 3], 'the socketed exaltation is worn; 3 held in all')
  assert.deepEqual([spareExaltation.loadouts?.map((t) => t.label), spareExaltation.heldTotal], [['Tank'], 3], 'a spare copy names the loadout too, and the counts tell them apart')
})
