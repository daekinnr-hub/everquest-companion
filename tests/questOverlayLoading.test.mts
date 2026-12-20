// The quest overlay's "Loading your quests…" (owner, 2026-12-08: "it was long long minutes it shouldn't
// take minutes for the overlay to display what's already showing on the quests page").
//
// The overlay feed (QuestOverlayPublisher) marks its payload loaded once the stored progress and the quest
// data are there. The quest data reached it through `useQuestData`, which copied the data into each
// component's own state and loaded it in an effect that returned early when the data had already landed: a
// reader rendered while the load was out and committed after another reader's load landed kept
// `loading: true` for as long as it stayed mounted. These pin the store that replaced it, and that the
// payload's loaded flag waits on nothing from the log.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useSyncExternalStore } from 'react'
import { mountHook } from './hookHost.mjs'
import { createQuestDataStore, type QuestTabData } from '../src/renderer/src/features/quests/questData.ts'
import { buildQuestOverlayPayload, parseQuestOverlay, type QuestOverlayRow } from '../src/shared/quests/questOverlay.ts'
import { questOverlayEmptyText } from '../src/shared/quests/questOverlayView.ts'
import { LOG_STILL_READING } from '../src/shared/logReadWords.ts'

const ROOT = join(import.meta.dirname, '..')

const DATA: QuestTabData = { quests: [], byPage: new Map(), details: {}, items: {}, npcs: {} }

/** A reader the test resolves or fails by hand. */
function deferred(): { read: () => Promise<QuestTabData>; resolve: (d: QuestTabData) => void; reject: (e: unknown) => void; calls: () => number } {
  let n = 0
  let resolve: (d: QuestTabData) => void = () => undefined
  let reject: (e: unknown) => void = () => undefined
  return {
    read: () => {
      n++
      return new Promise<QuestTabData>((res, rej) => {
        resolve = res
        reject = rej
      })
    },
    resolve: (d) => resolve(d),
    reject: (e) => reject(e),
    calls: () => n
  }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

test('a reader mounted while the data loads sees it the moment it lands, and every reader shares one object', async () => {
  const d = deferred()
  const store = createQuestDataStore(d.read)
  const a = mountHook(() => useSyncExternalStore(store.subscribe, store.snapshot))
  const b = mountHook(() => useSyncExternalStore(store.subscribe, store.snapshot))
  assert.equal(a.value.loading, true)
  assert.equal(d.calls(), 1, 'two readers, one read')
  d.resolve(DATA)
  await tick()
  assert.equal(a.render().loading, false)
  assert.equal(b.render().loading, false)
  assert.equal(a.value, b.value, 'one snapshot for the window')
  assert.equal(a.value.details, DATA.details)
  assert.equal(store.now(), DATA)
})

test('THE STUCK READER: a load that lands after a render and before its subscription is still seen', async () => {
  // The old hook: rendered while the load was out (`loading: true` captured), and by the time its
  // effect ran another reader's load had landed, so the effect returned early and nothing set it again.
  const d = deferred()
  const store = createQuestDataStore(d.read)
  const first = store.snapshot()
  assert.equal(first.loading, true)
  // another reader (the Quests tab) starts the load; it lands before this reader subscribes
  void store.load()
  d.resolve(DATA)
  await tick()
  let told = 0
  const off = store.subscribe(() => told++)
  // useSyncExternalStore re-reads the snapshot after subscribing: it has moved, so React draws it
  assert.notEqual(store.snapshot(), first)
  assert.equal(store.snapshot().loading, false)
  assert.equal(d.calls(), 1, 'subscribing after the load reads nothing again')
  off()
  // and a reader mounted from here on starts loaded
  const late = mountHook(() => useSyncExternalStore(store.subscribe, store.snapshot))
  assert.equal(late.value.loading, false)
  assert.equal(told, 0)
})

test('a failed read says so, and the next reader tries again', async () => {
  const d = deferred()
  const store = createQuestDataStore(d.read)
  const a = mountHook(() => useSyncExternalStore(store.subscribe, store.snapshot))
  d.reject(new Error('no file'))
  await tick()
  const failed = a.render()
  assert.equal(failed.loading, false)
  assert.match(failed.error ?? '', /Could not read the quest data/)
  const b = mountHook(() => useSyncExternalStore(store.subscribe, store.snapshot))
  assert.equal(d.calls(), 2, 'a new reader asks again')
  assert.equal(b.value.loading, true, 'and it says loading while it reads')
  d.resolve(DATA)
  await tick()
  assert.equal(a.render().loading, false)
  assert.equal(a.value.error, undefined)
})

const row: QuestOverlayRow = { key: 'Q|n1', verb: 'Talk to Bob', quests: ['Q'], state: 'todo', marks: { needs: [], hurts: [], helps: [] }, lacks: [], box: null }

test('loaded with the log still being read: the rows are drawn with the quiet note, never "Loading"', () => {
  const payload = parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload({ loaded: true, character: 'Drywrought', plan: 1, rows: [row], logNote: LOG_STILL_READING })))
  assert.equal(payload.loaded, true)
  assert.equal(payload.rows.length, 1)
  assert.equal(payload.logNote, LOG_STILL_READING)
  assert.equal(questOverlayEmptyText({ loaded: true, plan: 1, rows: 1, shown: 1 }), '')
  assert.notEqual(questOverlayEmptyText({ loaded: true, plan: 1, rows: 0, shown: 0 }), 'Loading your quests…')
})

test('WIRING, from source: the feed is loaded on the stored progress and the quest data alone', () => {
  const feed = readFileSync(join(ROOT, 'src/renderer/src/features/quests/QuestOverlayPublisher.tsx'), 'utf8')
  const loaded = /loaded: ([^,]+),/.exec(feed.slice(feed.indexOf('buildQuestOverlayPayload({ loaded:') - 1))?.[1]
  assert.equal(loaded, '!loading && !data.loading')
  // `loading` is the seam's: main's stored progress and the quest data, nothing the log serves
  const seam = readFileSync(join(ROOT, 'src/renderer/src/features/quests/questProgressSeam.ts'), 'utf8')
  assert.match(seam, /const ready = stored !== null && !data\.loading/)
  assert.match(seam, /loading: !ready,/)
  // and the quest data is the window's one store, read through useSyncExternalStore
  const data = readFileSync(join(ROOT, 'src/renderer/src/features/quests/questData.ts'), 'utf8')
  assert.match(data, /return useSyncExternalStore\(store\.subscribe, store\.snapshot\)/)
})
