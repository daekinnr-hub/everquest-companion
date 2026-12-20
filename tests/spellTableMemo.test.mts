// The spell table follows the EverQuest folder (src/main/resist/spellTableMemo.ts).
//
// THE DEFECT: the table loaded once per app run. A player whose EverQuest folder was not found at
// launch opened a Spells tab (the load ran and found no spells_us.txt), then picked the folder in
// Preferences or typed /log on. The log attached, and the table stayed "missing" until restart:
// no durations, no stacking rows, and a note that said there was no file at the folder they had
// just picked.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spellTableIsStale, spellTableMemo, type SpellTableLoad } from '../src/main/resist/spellTableMemo'

type Table = Record<string, number>

const OLD = 'C:/Default/spells_us.txt'
const NEW = 'D:/EQ/spells_us.txt'

/** A memo over a fake disk: `files` is what exists, `root.path` is where the app is pointed. */
function rig(files: Record<string, Table>): {
  memo: ReturnType<typeof spellTableMemo<Table>>
  root: { path: string }
  loads: string[]
} {
  const root = { path: OLD }
  const loads: string[] = []
  const load = (path: string): Promise<SpellTableLoad<Table>> => {
    loads.push(path)
    return Promise.resolve(
      path in files ? { table: files[path], state: 'ok', mtimeMs: 7 } : { table: null, state: 'missing', mtimeMs: null }
    )
  }
  return { memo: spellTableMemo<Table>(() => root.path, load), root, loads }
}

test('a table that was missing is loaded once the folder is set', async () => {
  const { memo, root, loads } = rig({ [NEW]: { odium: 1 } })
  assert.equal(await memo.table(), null)
  assert.deepEqual(memo.status(), { state: 'missing', path: OLD })

  root.path = NEW
  assert.deepEqual(await memo.table(), { odium: 1 })
  assert.deepEqual(memo.status(), { state: 'ok', path: NEW })
  assert.deepEqual(memo.now(), { odium: 1 })
  assert.equal(memo.mtime(), 7)
  assert.deepEqual(loads, [OLD, NEW])
})

test('the same folder loads once, however often the table is asked for', async () => {
  const { memo, loads } = rig({ [OLD]: { odium: 1 } })
  const first = memo.table()
  const second = memo.table()
  assert.deepEqual(loads, [OLD], 'a second ask while loading shares the first load')
  assert.equal(await second, await first)
  assert.equal(memo.table(), first)
  assert.deepEqual(loads, [OLD])
})

test('the status never pairs the old verdict with the new folder', async () => {
  const { memo, root } = rig({ [NEW]: { odium: 1 } })
  await memo.table()
  root.path = NEW
  // Nobody has asked for the table yet: "no file at D:/EQ" would be false.
  assert.deepEqual(memo.status(), { state: 'loading', path: NEW })
})

test('a move to a folder with no client file drops the old table', async () => {
  const { memo, root } = rig({ [OLD]: { odium: 1 } })
  assert.deepEqual(await memo.table(), { odium: 1 })
  root.path = NEW
  const reload = memo.table()
  assert.deepEqual(memo.now(), { odium: 1 }, 'readers keep the old table until the new load settles')
  assert.equal(await reload, null)
  assert.equal(memo.now(), null)
  assert.equal(memo.mtime(), null)
  assert.deepEqual(memo.status(), { state: 'missing', path: NEW })
})

test('a folder change during a load waits for that load, then loads again', async () => {
  const { memo, root, loads } = rig({ [NEW]: { odium: 1 } })
  const first = memo.table()
  root.path = NEW
  const second = memo.table()
  assert.deepEqual(loads, [OLD], 'never two loads at once')
  assert.equal(await first, null)
  assert.deepEqual(await memo.table(), { odium: 1 })
  assert.deepEqual(loads, [OLD, NEW])
  // The renderer re-pulls once per folder change: an ask made after the change gets the new folder.
  assert.deepEqual(await second, { odium: 1 })
})

test('an ask made during a slow load of the old folder is answered from the new one', async () => {
  // The first launch after a cache bump parses for seconds. The folder is changed meanwhile.
  const root = { path: OLD }
  const loads: string[] = []
  const release: (() => void)[] = []
  const files: Record<string, Table> = { [OLD]: { odium: 1 }, [NEW]: { odium: 2 } }
  const load = (path: string): Promise<SpellTableLoad<Table>> => {
    loads.push(path)
    return new Promise((resolve) => {
      release.push(() => resolve({ table: files[path], state: 'ok', mtimeMs: 7 }))
    })
  }
  const memo = spellTableMemo<Table>(() => root.path, load)

  void memo.table()
  root.path = NEW
  const repull = memo.table()
  const other = memo.table()
  assert.deepEqual(loads, [OLD])

  release[0]()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(loads, [OLD, NEW], 'every waiter shares the one new load')
  release[1]()
  assert.deepEqual(await repull, { odium: 2 })
  assert.deepEqual(await other, { odium: 2 })
  assert.deepEqual(memo.status(), { state: 'ok', path: NEW })
  assert.deepEqual(loads, [OLD, NEW])
})

test('a load in flight is not restarted by a folder change, and an installed table never is', async () => {
  const at = (path: string, stamp: string | null = null): { path: string; stamp: string | null } => ({ path, stamp })
  assert.equal(spellTableIsStale('missing', at(OLD), at(NEW)), true)
  assert.equal(spellTableIsStale('ok', at(OLD), at(NEW)), true)
  assert.equal(spellTableIsStale('unloadable', at(OLD), at(NEW)), true)
  assert.equal(spellTableIsStale('missing', at(OLD), at(OLD)), false)
  assert.equal(spellTableIsStale('loading', at(OLD), at(NEW)), false)
  assert.equal(spellTableIsStale('ok', null, at(NEW)), false)

  const { memo, root, loads } = rig({})
  memo.install({ odium: 2 }, 'unloadable')
  root.path = NEW
  assert.deepEqual(await memo.table(), { odium: 2 })
  assert.deepEqual(loads, [])
})

// A GAME PATCH REWRITES THE SAME FILE (app review 2026-12-13, architecture-3). The memo followed
// the path alone, so an app left in the tray across a patch kept the old table, and the buff
// timers' formulas that ride `buffTrust.define`, until restart. It now keeps the file's stamp too.

/** A memo over a fake disk whose files carry a stamp the test can move. */
function stampedRig(files: Record<string, { table: Table; stamp: string }>): {
  memo: ReturnType<typeof spellTableMemo<Table>>
  root: { path: string }
  loads: string[]
  stats: { count: number }
} {
  const root = { path: OLD }
  const loads: string[] = []
  const stats = { count: 0 }
  const load = (path: string): Promise<SpellTableLoad<Table>> => {
    loads.push(path)
    const file = files[path]
    return Promise.resolve(file ? { table: file.table, state: 'ok', mtimeMs: 7 } : { table: null, state: 'missing', mtimeMs: null })
  }
  const stampOf = (path: string): string | null => {
    stats.count++
    return files[path]?.stamp ?? null
  }
  return { memo: spellTableMemo<Table>(() => root.path, load, stampOf), root, loads, stats }
}

test('a patch that rewrites the same file is read again at the next ask', async () => {
  const files = { [OLD]: { table: { odium: 1 }, stamp: '100:1000' } }
  const { memo, loads } = stampedRig(files)
  assert.deepEqual(await memo.table(), { odium: 1 })
  assert.deepEqual(await memo.table(), { odium: 1 })
  assert.deepEqual(loads, [OLD], 'an unchanged file is not read twice')

  files[OLD] = { table: { odium: 2, tashan: 3 }, stamp: '120:2000' }
  assert.deepEqual(memo.status(), { state: 'loading', path: OLD }, 'the old verdict is not reported against the new file')
  const reload = memo.table()
  assert.deepEqual(memo.now(), { odium: 1 }, 'readers keep the old table until the new load settles')
  assert.deepEqual(await reload, { odium: 2, tashan: 3 })
  assert.deepEqual(memo.now(), { odium: 2, tashan: 3 })
  assert.deepEqual(memo.status(), { state: 'ok', path: OLD })
  assert.deepEqual(loads, [OLD, OLD], 'one load per stamp: this second load is what tells onSpellTableLoaded, so buffTrust.define goes again')
  assert.deepEqual(await memo.table(), { odium: 2, tashan: 3 })
  assert.deepEqual(loads, [OLD, OLD])
})

test('a file that appears where there was none is read', async () => {
  const files: Record<string, { table: Table; stamp: string }> = {}
  const { memo, loads } = stampedRig(files)
  assert.equal(await memo.table(), null)
  assert.equal(await memo.table(), null)
  assert.deepEqual(loads, [OLD], 'a missing file is not looked for again while it stays missing')
  files[OLD] = { table: { odium: 1 }, stamp: '100:1000' }
  assert.deepEqual(await memo.table(), { odium: 1 })
  assert.deepEqual(loads, [OLD, OLD])
})

test('a file rewritten during its load is read again, and a load in flight is never stat-ed', async () => {
  const files = { [OLD]: { table: { odium: 1 }, stamp: '100:1000' } }
  const root = { path: OLD }
  const loads: string[] = []
  const release: (() => void)[] = []
  let stats = 0
  const memo = spellTableMemo<Table>(
    () => root.path,
    (path) => {
      loads.push(path)
      const table = files[path].table
      return new Promise((resolve) => release.push(() => resolve({ table, state: 'ok', mtimeMs: 7 })))
    },
    (path) => {
      stats++
      return files[path]?.stamp ?? null
    }
  )
  const first = memo.table()
  assert.equal(stats, 1, 'the stamp is taken as the load begins')
  files[OLD] = { table: { odium: 2 }, stamp: '120:2000' }
  void memo.table()
  memo.status()
  assert.equal(stats, 1, 'asks during a load do not stat')
  release[0]()
  assert.deepEqual(await first, { odium: 1 })
  const second = memo.table()
  assert.deepEqual(loads, [OLD, OLD], 'the stamp the load began with is behind the file, so it loads again')
  release[1]()
  assert.deepEqual(await second, { odium: 2 })
})

test('an unloadable file is not retried until it changes, and an installed table is never stat-ed', async () => {
  const stamps: Record<string, string> = { [OLD]: '100:1000' }
  const loads: string[] = []
  let stats = 0
  const memo = spellTableMemo<Table>(
    () => OLD,
    (path) => {
      loads.push(path)
      return Promise.resolve({ table: null, state: 'unloadable', mtimeMs: 7 })
    },
    (path) => {
      stats++
      return stamps[path] ?? null
    }
  )
  assert.equal(await memo.table(), null)
  assert.equal(await memo.table(), null)
  assert.deepEqual(loads, [OLD])
  stamps[OLD] = '120:2000'
  await memo.table()
  assert.deepEqual(loads, [OLD, OLD])

  memo.install({ odium: 9 }, 'unloadable')
  const before = stats
  stamps[OLD] = '130:3000'
  assert.deepEqual(await memo.table(), { odium: 9 })
  assert.equal(stats, before)
  assert.deepEqual(loads, [OLD, OLD])
})

test('the stamp joins the path in the stale verdict', () => {
  const at = (stamp: string | null): { path: string; stamp: string | null } => ({ path: OLD, stamp })
  assert.equal(spellTableIsStale('ok', at('1:1'), at('1:1')), false)
  assert.equal(spellTableIsStale('ok', at('1:1'), at('2:2')), true)
  assert.equal(spellTableIsStale('missing', at(null), at('2:2')), true)
  assert.equal(spellTableIsStale('ok', at('1:1'), at(null)), true)
  assert.equal(spellTableIsStale('missing', at(null), at(null)), false)
  assert.equal(spellTableIsStale('loading', at('1:1'), at('2:2')), false)
  assert.equal(spellTableIsStale('ok', null, at('2:2')), false)
})

test('the app binds the memo to the file stamp, and every load that produced a table re-pushes buffTrust', () => {
  // `spellTable.ts` imports Electron, so its wiring is pinned by its source: the memo is given the
  // stamp, every load goes through `loadAndTell`, and index.ts re-pushes the define on each tell.
  const table = readFileSync(new URL('../src/main/resist/spellTable.ts', import.meta.url), 'utf8')
  assert.match(table, /spellTableMemo\(spellTablePath, loadAndTell, stampText\)/)
  assert.match(table, /if \(res\.table\) setImmediate\(\(\) => loadedListeners\.forEach\(\(fn\) => fn\(\)\)\)/)
  const index = readFileSync(new URL('../src/main/index.ts', import.meta.url), 'utf8')
  assert.match(index, /onSpellTableLoaded\(\(\) => pushAppKnowledge\('buffTrust\.define'\)\)/)
})
