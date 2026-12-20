import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findCountText, findKeyAction, matchOffsets, stepIndex } from '../src/renderer/src/lib/findInPage'

const key = (k: string, o: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; defaultPrevented: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...o
})

test('Ctrl+F and Cmd+F open; F3 steps only while open', () => {
  assert.equal(findKeyAction(key('f', { ctrlKey: true }), false), 'open')
  assert.equal(findKeyAction(key('F', { ctrlKey: true }), true), 'open')
  assert.equal(findKeyAction(key('f', { metaKey: true }), false), 'open')
  assert.equal(findKeyAction(key('F3'), true), 'next')
  assert.equal(findKeyAction(key('F3', { shiftKey: true }), true), 'prev')
  assert.equal(findKeyAction(key('F3'), false), 'open')
})

test('keys that are not ours, or already taken, are left alone', () => {
  assert.equal(findKeyAction(key('f'), false), null)
  assert.equal(findKeyAction(key('f', { ctrlKey: true, shiftKey: true }), false), null)
  assert.equal(findKeyAction(key('f', { ctrlKey: true, altKey: true }), false), null)
  assert.equal(findKeyAction(key('f', { ctrlKey: true, defaultPrevented: true }), false), null)
  assert.equal(findKeyAction(key('F3', { ctrlKey: true }), true), null)
})

test('the count reads n of m, No results, or nothing before typing', () => {
  assert.equal(findCountText(0, 0, ''), '')
  assert.equal(findCountText(0, 0, '   '), '')
  assert.equal(findCountText(0, 0, 'zzz'), 'No results')
  assert.equal(findCountText(2, 12, 'bone'), '3 of 12')
  assert.equal(findCountText(0, 1000, 'a', true), '1 of 1000+')
})

test('matches are case-insensitive and non-overlapping', () => {
  assert.deepEqual(matchOffsets('Give Bone Chips to the bone collector', 'bone'), [5, 23])
  assert.deepEqual(matchOffsets('aaaa', 'aa'), [0, 2])
  assert.deepEqual(matchOffsets('anything', ''), [])
  assert.deepEqual(matchOffsets('short', 'longer query'), [])
})

test('stepping wraps at both ends', () => {
  assert.equal(stepIndex(0, 3, 1), 1)
  assert.equal(stepIndex(2, 3, 1), 0)
  assert.equal(stepIndex(0, 3, -1), 2)
  assert.equal(stepIndex(0, 0, 1), 0)
})
