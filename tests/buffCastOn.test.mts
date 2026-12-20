// Where each checked buff was last cast (owner, 2026-12-17: "it should remember where we cast it,
// unless it was quick buff or group buff right?"): the memory (shared/buffCastOn.ts) and the
// reminder it places (shared/buffOverlayOptions.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyBuffOverlayOptions } from '../src/shared/buffOverlayOptions'
import { mergeCastOn, normalizeCastOnMap, normalizeCastOnStore, noteCastTargets, type CastOnMap } from '../src/shared/buffCastOn'
import { buildTimerRows } from '../src/shared/buffTimers'
import type { ActiveBuff, BuffStat, BuffsSnap } from '../src/shared/buffTypes'

const stat = (spell: string, extra: Partial<BuffStat> = {}): BuffStat => ({
  spell, cls: 'buff', n: 0, medianMs: null, p25: null, p75: null, minMs: null, maxMs: null, ...extra
})
const on = (spell: string, where: 'self' | 'pet' | string, startedTs = 1000, extra: Partial<ActiveBuff> = {}): ActiveBuff => ({
  spell, cls: 'buff', startedTs, estimatedMs: null, p25: null, p75: null, n: 0,
  ...(where === 'self' ? { self: true } : where === 'pet' ? { self: false, target: 'Vaner', disposition: 'summoned' as const } : { self: false, target: where }),
  ...extra
})
const stats = { avatar: stat('Avatar'), haste: stat('Haste'), valor: stat('Valor', { landsOnGroup: true }), burnout: stat('Burnout', { petOnly: true }) }
const snap = (active: ActiveBuff[]): BuffsSnap => ({ active, stats })
const prefs = { optIn: true, showMissing: true, lines: { avatar: true, valor: true, burnout: true } }
const all = (): boolean => true
const missing = (buffs: BuffsSnap, castOn: CastOnMap, p: typeof prefs & { selfOnly?: boolean } = prefs): string[] =>
  applyBuffOverlayOptions(buildTimerRows(buffs, { holds: [], ends: [] }), buffs, p, castOn)
    .filter((r) => r.missing)
    .map((r) => `${r.name}@${r.group === 'self' ? 'you' : r.target}`)

test('cast on the pet, then worn off: missing on the pet only, never on you', () => {
  const castOn = noteCastTargets(snap([on('Avatar', 'pet'), on('Haste', 'pet')]), all, {})
  assert.deepEqual(castOn.avatar, { on: 'pet', ts: 1000 })
  const worn = snap([on('Haste', 'pet'), on('Valor', 'self'), on('Burnout', 'pet')])
  assert.deepEqual(missing(worn, castOn), ['Avatar@Vaner'])
  assert.deepEqual(missing(snap([on('Avatar', 'pet'), on('Valor', 'self'), on('Burnout', 'pet')]), castOn), [], 'up on the pet: not missing, not on you')
})

test('cast on you: missing on you', () => {
  const castOn = noteCastTargets(snap([on('Avatar', 'self')]), all, {})
  assert.deepEqual(castOn.avatar, { on: 'self', ts: 1000 })
  assert.deepEqual(missing(snap([on('Haste', 'pet'), on('Valor', 'self'), on('Burnout', 'pet')]), castOn), ['Avatar@you'])
})

test('a group buff is never remembered and is judged on you', () => {
  assert.deepEqual(noteCastTargets(snap([on('Valor', 'pet')]), all, {}), {})
  const stale: CastOnMap = { valor: { on: 'pet', ts: 5 } }
  assert.deepEqual(missing(snap([on('Avatar', 'self'), on('Valor', 'pet'), on('Burnout', 'pet')]), stale), ['Valor@you'])
})

test('never cast keeps the first rule: on you, a pet-only buff on your pet', () => {
  assert.deepEqual(missing(snap([on('Haste', 'pet')]), {}), ['Avatar@you', 'Valor@you', 'Burnout@Vaner'])
})

test('remembered on the pet with no pet in the model: no reminder anywhere', () => {
  assert.deepEqual(missing(snap([on('Valor', 'self')]), { avatar: { on: 'pet', ts: 1 } }), [])
})

test('cast on another player: missing on that player, hidden by "Only show my buffs"', () => {
  const castOn = noteCastTargets(snap([on('Avatar', 'Bob')]), all, {})
  assert.deepEqual(castOn.avatar, { on: 'other', name: 'Bob', ts: 1000 })
  const worn = snap([on('Valor', 'self'), on('Haste', 'bob'), on('Burnout', 'pet')])
  assert.deepEqual(missing(worn, castOn), ['Avatar@Bob'])
  assert.deepEqual(missing(worn, castOn, { ...prefs, selfOnly: true }), [])
  assert.deepEqual(missing(snap([on('Valor', 'self'), on('Avatar', 'BOB'), on('Burnout', 'pet')]), castOn), [], 'the same player in any casing')
})

test('a Quick Buff burst, another caster\'s landing, a family and an unchecked line move nothing', () => {
  assert.deepEqual(noteCastTargets(snap([on('Avatar', 'self', 1000), on('Avatar', 'pet', 2000)]), all, {}), {}, 'burst')
  assert.deepEqual(noteCastTargets(snap([on('Avatar', 'self', 1000, { caster: 'Kelda' })]), all, {}), {})
  assert.deepEqual(noteCastTargets(snap([on('Avatar', 'pet', 1000, { candidates: ['Avatar', 'Haste'] })]), all, {}), {})
  assert.deepEqual(noteCastTargets(snap([on('Avatar', 'pet')]), (k) => k !== 'avatar', {}), {})
  const spaced = noteCastTargets(snap([on('Avatar', 'self', 1000), on('Avatar', 'pet', 60_000)]), all, {})
  assert.equal(spaced.avatar?.on, 'pet', 'two casts a minute apart: the newer one')
})

test('an older landing still up never replaces a newer memory', () => {
  const known: CastOnMap = { avatar: { on: 'other', name: 'Bob', ts: 9000 } }
  assert.deepEqual(noteCastTargets(snap([on('Avatar', 'pet', 1000)]), all, known), {})
  assert.equal(mergeCastOn(known, { avatar: { on: 'pet', ts: 1000 } }), known)
  assert.deepEqual(mergeCastOn(known, { avatar: { on: 'self', ts: 9001 } }), { avatar: { on: 'self', ts: 9001 } })
})

test('the stored memory is rebuilt, never trusted', () => {
  assert.deepEqual(normalizeCastOnMap({ Avatar: { on: 'pet', ts: 1 }, x: { on: 'moon', ts: 1 }, y: { on: 'other', ts: 2 }, z: 'pet' }), { avatar: { on: 'pet', ts: 1 } })
  assert.deepEqual(normalizeCastOnStore([1]), {})
  assert.deepEqual(normalizeCastOnStore({ vaner_server: { avatar: { on: 'self', ts: 3 } } }), { vaner_server: { avatar: { on: 'self', ts: 3 } } })
})

test('a pet the engine binds with no buff on it: a buff remembered on it and worn off is missing under it', () => {
  const buffs: BuffsSnap = { ...snap([on('Valor', 'self')]), pets: [{ name: 'Vaner', disposition: 'summoned' }] }
  assert.deepEqual(missing(buffs, { avatar: { on: 'pet', ts: 1 } }), ['Avatar@Vaner', 'Burnout@Vaner'])
  const rows = applyBuffOverlayOptions(buildTimerRows(buffs, { holds: [], ends: [] }), buffs, prefs, { avatar: { on: 'pet', ts: 1 } })
  assert.deepEqual(rows.filter((r) => r.missing).map((r) => [r.group, r.targetKey]), [['target', 'vaner'], ['target', 'vaner']], 'a block of its own')
})

test('no pet bound and none carrying a buff: a buff remembered on the pet is missing nowhere', () => {
  const buffs: BuffsSnap = { ...snap([on('Valor', 'self')]), pets: [] }
  assert.deepEqual(missing(buffs, { avatar: { on: 'pet', ts: 1 } }), [])
})
