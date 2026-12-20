// The World map's icon legend lists the marks on the map and no others (owner, 2026-12-12;
// renderer/src/features/maps/world/worldMarkKeys). What each row draws is the layer's own code.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { worldMarkKeys } from '../src/renderer/src/features/maps/world/worldMarkKeys'
import { firepotTitles, type WorldNet } from '../src/shared/worldMap/net'
import type { ZoneDraw } from '../src/shared/worldMap/scene'

const zone = (over: Partial<ZoneDraw>): ZoneDraw => ({ n: 0, ready: 0, region: '#fff', stops: [], lit: false, sel: false, start: false, dim: false, ...over }) as ZoneDraw
const keys = (...zones: Partial<ZoneDraw>[]): string[] => [...worldMarkKeys(zones.map(zone))].sort()

test('a bare map has no layer rows', () => {
  assert.deepEqual(keys({}, {}), [])
})

test('each mark on any zone is one row', () => {
  const ports = { druid: ['Ring of X'], wizard: [], title: '' } as unknown as ZoneDraw['ports']
  const items = { click: ['Wand'], consumable: [], owned: { click: true, consumable: false }, title: {} } as unknown as ZoneDraw['items']
  assert.deepEqual(keys({ ports }, { ports, items }), ['click', 'druid', 'owned'])
  assert.deepEqual(keys({ n: 2, start: true, stops: [1] }), ['quests', 'start', 'stop'])
  assert.deepEqual(keys({ level: { fit: 'hard', best: 1 } as ZoneDraw['level'] }, { level: { fit: 'even' } as ZoneDraw['level'] }), ['best', 'fit-even', 'fit-hard'])
})

test('the portal room names its cities, each city the room; both and the bind point are legend rows', () => {
  const byId = new Map([['halas', { name: 'Halas' }], ['cabeast', { name: 'Cabilis' }]]) as unknown as WorldNet['byId']
  const titles = firepotTitles({ byId, links: [{ a: 'halas', b: 'timorous', kind: 'p', quiet: true }, { a: 'cabeast', b: 'timorous', kind: 'p', quiet: true }, { a: 'butcher', b: 'timorous', kind: 'd' }] })
  assert.deepEqual([...titles.keys()].sort(), ['cabeast', 'halas', 'timorous'], 'a dock is no firepot')
  assert.match(titles.get('timorous') ?? '', /one way to Cabilis, Halas$/)
  assert.equal(firepotTitles({ byId, links: [] }).size, 0)
  assert.deepEqual(keys({ firepot: 'x' }, { bind: 'y' }), ['bind', 'firepot'])
})

test('a voidling your log saw and one only reported are two rows', () => {
  assert.deepEqual(keys({ voidling: { lastTs: 5 } as ZoneDraw['voidling'] }, { voidling: {} as ZoneDraw['voidling'] }), ['voidling', 'voidling-told'])
  assert.deepEqual(keys({ wish: [] }), [], 'an empty wish list is no mark')
})
