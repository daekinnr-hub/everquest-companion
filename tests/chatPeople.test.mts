// People markers (src/shared/chatPeople.ts): a colour, an icon and a tag on a player's name, per server.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MARKER_COLORS,
  MARKER_COLORS_COLORBLIND,
  markerColor,
  markerFor,
  markerKey,
  markerTagLabel,
  markersOn,
  readPeopleMarkers,
  withMarker,
  withoutMarker,
  type PersonMarker
} from '../src/shared/chatPeople'

const malkil: PersonMarker = { name: 'Malkil', server: 'Thornblade', color: 1, icon: 'star', tag: 'guild' }

test('a marker is found by its name in any case, on its own server only', () => {
  const m = withMarker({}, malkil)
  assert.equal(markerFor(m, 'Thornblade', 'malkil')?.tag, 'guild')
  assert.equal(markerFor(m, 'thornblade', 'MALKIL')?.icon, 'star')
  assert.equal(markerFor(m, 'Other', 'Malkil'), undefined)
  assert.equal(markerKey('Thornblade', ' Malkil '), 'thornblade|malkil')
})

test('a marker set with no server known shows on every server until one is set there', () => {
  let m = withMarker({}, { ...malkil, server: '', tag: 'friend' })
  assert.equal(markerFor(m, 'Thornblade', 'Malkil')?.tag, 'friend')
  m = withMarker(m, malkil)
  assert.equal(markerFor(m, 'Thornblade', 'Malkil')?.tag, 'guild')
  assert.equal(markerFor(m, 'Other', 'Malkil')?.tag, 'friend')
  assert.equal(markersOn(m, 'Thornblade').length, 1)
  assert.equal(markersOn(m, 'Thornblade')[0].tag, 'guild')
})

test('You never wears a marker, and one cannot be set on it', () => {
  assert.deepEqual(withMarker({}, { ...malkil, name: 'You' }), {})
  assert.equal(markerFor({ [markerKey('Thornblade', 'You')]: { ...malkil, name: 'You' } }, 'Thornblade', 'You'), undefined)
})

test('removing a marker drops it on that server and a server-less one the name wore', () => {
  let m = withMarker(withMarker({}, malkil), { ...malkil, server: '' })
  m = withoutMarker(m, 'Thornblade', 'malkil')
  assert.equal(markerFor(m, 'Thornblade', 'Malkil'), undefined)
  assert.deepEqual(m, {})
})

test('markers on a server list by name', () => {
  const m = withMarker(withMarker(withMarker({}, malkil), { ...malkil, name: 'Notchopain' }), { ...malkil, name: 'Aaron', server: 'Other' })
  assert.deepEqual(
    markersOn(m, 'Thornblade').map((x) => x.name),
    ['Malkil', 'Notchopain']
  )
})

test('the stored markers are checked one by one; a bad entry is dropped, never the lot', () => {
  const read = readPeopleMarkers({
    a: malkil,
    b: { name: '', server: 'x' },
    c: { name: 'Odd', color: 99, icon: 'skull', tag: 'boss' },
    d: 'nope'
  })
  assert.equal(Object.keys(read).length, 2)
  assert.deepEqual(read[markerKey('', 'Odd')], { name: 'Odd', server: '', color: 0, icon: 'star', tag: 'other' })
  assert.deepEqual(readPeopleMarkers(null), {})
  assert.deepEqual(readPeopleMarkers([malkil]), {})
})

test('a colour slot follows the colorblind look', () => {
  assert.equal(markerColor(2, false), MARKER_COLORS[2])
  assert.equal(markerColor(2, true), MARKER_COLORS_COLORBLIND[2])
  assert.equal(markerColor(42, false), MARKER_COLORS[0])
  assert.equal(MARKER_COLORS.length, MARKER_COLORS_COLORBLIND.length)
  assert.equal(markerTagLabel('group'), 'Groupmate')
})
