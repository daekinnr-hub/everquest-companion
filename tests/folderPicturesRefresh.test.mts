// The open Gaps card's picture loads again when a save writes over its file (owner, 2026-12-13: "i had
// clicked the image button in app in game and it took the +4 and didn't refresh the app since i was
// already had the item selected on the wiki gaps page, that's a bug"). The overlay capture of Tunic of
// Wrath +4 was kept under the same file name as the +1 paste before it (item_Tunic_of_Wrath.png), so
// the folder listing named the same file at the same path, the store kept its old listing object, and
// RowPicture (which loads the picture again when the listing changes) went on drawing the +1 window
// beside the +4 reading. A save now says a file was written, and the readers get a new listing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { folderPicturesStore } from '../src/renderer/src/features/gaps/folderPicturesStore'
import type { FolderPictures } from '../src/shared/mobPicture'

const LISTING: FolderPictures = { dirs: ['C:/pics/item'], files: { 'item_tunic_of_wrath.png': 'C:/pics/item/item_Tunic_of_Wrath.png' } }
/** Main answers with a fresh copy each time, as IPC does. */
const fromMain = (): Promise<FolderPictures> => Promise.resolve(structuredClone(LISTING))
const settled = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

test('a re-read that lists the same files keeps the held listing: nothing draws again', async () => {
  const store = folderPicturesStore(fromMain)
  store.refresh()
  await settled()
  const first = store.snapshot()
  assert.deepEqual(first, LISTING)
  store.refresh()
  await settled()
  assert.equal(store.snapshot(), first)
})

test('a save over the same file name hands the readers a new listing, so the open card loads the new picture', async () => {
  const store = folderPicturesStore(fromMain)
  store.refresh()
  await settled()
  const before = store.snapshot()
  // The overlay capture kept the +4 window as item_Tunic_of_Wrath.png, over the +1's.
  store.refresh(true)
  await settled()
  const after = store.snapshot()
  assert.notEqual(after, before, 'the same names and paths, but the file was written: a new object')
  assert.deepEqual(after, LISTING)
  // Once heard, an ordinary re-read (a focus) is quiet again.
  store.refresh()
  await settled()
  assert.equal(store.snapshot(), after)
})

test('a write is not lost when a newer re-read (a focus) answers in its place', async () => {
  const store = folderPicturesStore(fromMain)
  store.refresh()
  await settled()
  const before = store.snapshot()
  store.refresh(true)
  store.refresh()
  await settled()
  assert.notEqual(store.snapshot(), before)
})

test('every item, Lore tab and spell picture keep, and the mob save, tell the store a file was written', () => {
  const src = (f: string): string => readFileSync(new URL(`../src/renderer/src/features/gaps/${f}`, import.meta.url), 'utf8')
  assert.match(src('itemShotsStore.ts'), /refreshFolderPictures\(true\)/, 'keepPartPicture: the capture, paste and inbox paths all keep through it')
  assert.match(src('MobPicture.tsx'), /r\.status === 'saved'\) refreshFolderPictures\(true\)/)
})
