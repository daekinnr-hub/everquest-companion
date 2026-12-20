// The Maps tab's client-only zone filter (owner 2026-12-13): a map stem is a zone this client has
// when <stem>.s3d or <stem>.eqg is in the install root. Pure parts only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientZoneStems, hiddenZoneStems } from '../src/shared/clientZones'
import { filterPickerZones } from '../src/renderer/src/features/maps/zoneOptions'

const FILES = ['chardok.s3d', 'chardok_obj.s3d', 'chardokb.s3d', 'CSHome.s3d', 'bazaar.eqg', 'kael_obj.s3d', 'freeport.mp3']
const STEMS = ['bazaar', 'chardok', 'chardokb', 'chardoktwo', 'cshome', 'kael', 'freeport']

test('a stem is a client zone when <stem>.s3d or .eqg exists, any case, and not by _obj files', () => {
  assert.deepEqual(clientZoneStems(STEMS, FILES), ['bazaar', 'chardok', 'chardokb', 'cshome'])
})

test('hidden stems: not in the client set, minus the zone on screen and the log zone; null hides nothing', () => {
  const client = clientZoneStems(STEMS, FILES)
  assert.deepEqual([...hiddenZoneStems(STEMS, client, [null, null])].sort(), ['chardoktwo', 'freeport', 'kael'])
  assert.deepEqual([...hiddenZoneStems(STEMS, client, ['kael', null])].sort(), ['chardoktwo', 'freeport'])
  assert.equal(hiddenZoneStems(STEMS, null, []).size, 0)
})

test('the picker hides them, shows them when asked, and when the typed text is exactly the stem', () => {
  const hidden = new Set(['chardoktwo', 'kael'])
  const rows = (showAll: boolean, q: string) => filterPickerZones(STEMS, hidden, showAll, q)
  assert.ok(!rows(false, 'chardok').includes('chardoktwo'))
  assert.ok(rows(false, 'chardok').includes('chardokb'))
  assert.ok(rows(false, 'chardoktwo').includes('chardoktwo'))
  assert.ok(rows(false, ' ChardokTwo ').includes('chardoktwo'))
  assert.ok(rows(true, 'chardok').includes('chardoktwo'))
  assert.ok(!rows(false, '').includes('kael'))
  assert.ok(rows(true, '').includes('kael'))
})
