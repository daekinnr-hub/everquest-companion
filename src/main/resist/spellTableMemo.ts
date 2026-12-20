// The spell table's memo, kept apart from Electron so a node test can run it. `spellTable.ts`
// binds it to the real path and the real load.
//
// ONE LOAD PER CLIENT FILE PATH, not one per app run. A player whose EverQuest folder was not found
// at launch, and who then picked it in Preferences or typed /log on, kept "no spells_us.txt" until
// restart: the load had run once, against the folder that was wrong. The memo remembers the path it
// loaded from and loads again when the resolved path has moved.
//
// AND AGAIN WHEN THE FILE ITSELF CHANGES (app review 2026-12-13, architecture-3). A game patch
// rewrites `spells_us.txt` in place: same path, new size and mtime. The memo also keeps the file's
// stamp (`stampOf`, size and mtime) from when its load began and loads again when the stamp has
// moved, so an app left in the tray across a patch reads the new table at the next ask instead of
// at the next restart, and the load's listeners (`onSpellTableLoaded`) push `buffTrust.define`
// again. A file that appears where none was is a moved stamp too. The stat costs what the path's
// own existence check already costs on every ask (`spellFiles.ts`).

import type { SpellTableState } from './spellTable'

/** What one load came back with. */
export interface SpellTableLoad<T> {
  table: T | null
  state: Exclude<SpellTableState, 'loading'>
  /** The source file's mtime, when there was a file. */
  mtimeMs: number | null
}

export interface SpellTableMemo<T> {
  table: () => Promise<T | null>
  status: () => { state: SpellTableState; path: string }
  now: () => T | null
  mtime: () => number | null
  install: (table: T | null, why: SpellTableState) => void
}

/**
 * Has the client file's path moved, or the file at it changed, since this memo settled?
 *
 * Never while a load is in flight (two loads at once would race for the cache file), and never for
 * an installed table, which was loaded from no path at all. A stamp is the file's size and mtime,
 * or null when there is no file; two nulls are the same stamp.
 */
export interface SpellFileAt {
  path: string
  stamp: string | null
}

export function spellTableIsStale(state: SpellTableState, loadedFrom: SpellFileAt | null, current: SpellFileAt): boolean {
  return state !== 'loading' && loadedFrom !== null && (loadedFrom.path !== current.path || loadedFrom.stamp !== current.stamp)
}

/**
 * `stampOf` names the file's state at a path (size and mtime), or null when there is none. The
 * default never changes, which is a memo that follows the path alone.
 */
export function spellTableMemo<T>(
  currentPath: () => string,
  load: (path: string) => Promise<SpellTableLoad<T>>,
  stampOf: (path: string) => string | null = () => null
): SpellTableMemo<T> {
  let pending: Promise<T | null> | null = null
  let loaded: T | null = null
  let sourceMtime: number | null = null
  let state: SpellTableState = 'loading'
  let loadedFrom: SpellFileAt | null = null
  const stale = (): boolean => {
    // No stat while a load is in flight or for an installed table: neither can be stale.
    if (state === 'loading' || loadedFrom === null) return false
    const path = currentPath()
    return spellTableIsStale(state, loadedFrom, { path, stamp: stampOf(path) })
  }
  const memo: SpellTableMemo<T> = {
    table: () => {
      // AN ASK DURING A LOAD WAITS FOR IT, THEN LOOKS AT THE PATH AGAIN. The renderer re-pulls once
      // per folder change and is never signalled twice: handed the old folder's load, it kept the
      // old install's figures all session. `pending !== mine` is the second waiter: the first one
      // has already started the new load, so `stale()` reads false again.
      const mine = pending
      if (mine && !stale()) {
        return state === 'loading' ? mine.then((t) => (pending !== mine || stale() ? memo.table() : t)) : mine
      }
      const path = currentPath()
      state = 'loading'
      // The stamp is taken BEFORE the load reads the file: a file rewritten during the load leaves
      // this stamp behind, so the next ask loads again rather than keeping a half-written read.
      loadedFrom = { path, stamp: stampOf(path) }
      // `loaded` is kept until this settles, so the synchronous readers never see a gap.
      const created = load(path).then((res) => {
        loaded = res.table
        sourceMtime = res.mtimeMs
        state = res.state
        return res.table
      })
      pending = created
      return created
    },
    // A stale verdict is not reported against the new path: "no file at <the folder just picked>"
    // would be false. Every reader of this asks for the table as well, which starts the load.
    status: () => ({ state: stale() ? 'loading' : state, path: currentPath() }),
    now: () => loaded,
    mtime: () => sourceMtime,
    install: (table, why) => {
      loaded = table
      pending = Promise.resolve(table)
      state = table ? 'ok' : why
      loadedFrom = null
    }
  }
  return memo
}
