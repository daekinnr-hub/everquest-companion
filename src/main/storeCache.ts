// storeCache.ts — the settings store, read once.
//
// `electron-store` (conf 15) keeps NO copy of the store in memory: every `get` is a `readFileSync`
// plus a `JSON.parse` of the whole file (95 KB on the owner's machine), and every `set` reads it
// again before the atomic write. Those reads sat inside every module read the renderer makes
// (serveShim → history → `logArchiveOn()`), every foreground change (~15 overlay-config reads per
// presence event), every alert fire and every con card — 0.3-0.8 ms of main-thread file IO each
// (docs/community/audits/2026-11-06-whole-app-review.md, item 1).
//
// This wrapper holds the parsed object and hands out a COPY per read, exactly what the file-backed
// read gave: accessors mutate what they get and write it back, and a shared reference would let a
// mutation that was never written back leak into the next read. Writes go through to the file
// and then into the copy. Nothing else writes the file while the app runs: the schema migration
// and the legacy seed both run before `new Store()`.
//
// WRITE-BEHIND (docs/community/audits/2026-12-03-efficiency-review.md, Main process). A slider
// (background alpha, cursor ring, voice, trail, crosshair) sets its key on every input event, and
// each write is a whole-file write with fsync (8.2 ms measured), so a 1 s drag held main for
// 250-500 ms. With `writeBehindMs` set, a `set` lands in the copy at once (every read sees it) and
// the file is written once the sets have been quiet that long, or `maxWriteBehindMs` after the
// first pending one, whichever comes first. `flush()` writes what is pending NOW: the quit path
// (index.ts `flushStoreForQuit`, which the updater runs before `quitAndInstall`), `will-quit`,
// `exit` and the crash guard call it (store.ts). Without the option every `set` is still its own
// write, as before.

/** The slice of `electron-store`'s API the accessors use, so a test can hand in a fake. */
export interface StoreBacking<T extends object> {
  /** The whole store, parsed fresh from disk. */
  readonly store: T
  set<K extends keyof T>(key: K, value: T[K]): void
  /** Several keys in ONE file write (conf's object form); what `batch` flushes through. */
  set(patch: Partial<T>): void
  delete(key: keyof T): void
}

export interface CachedStore<T extends object> {
  get<K extends keyof T>(key: K): T[K]
  get<K extends keyof T>(key: K, defaultValue: Required<T>[K]): Required<T>[K]
  set<K extends keyof T>(key: K, value: T[K]): void
  /**
   * The stored value ITSELF, not a copy: for a reader that copies only the part it needs, or reads and never
   * mutates (perf review, 2026-12-06: a turn-in write cloned every character's progress three times).
   */
  peek<K extends keyof T>(key: K): Readonly<T[K]> | undefined
  /** `set`, taking ownership of `value`: the caller built it fresh and never touches it again, so no copy is kept. */
  setOwned<K extends keyof T>(key: K, value: T[K]): void
  delete(key: keyof T): void
  /**
   * Run `fn` with every `set` landing in the copy only; the keys it touched reach the file in ONE
   * write when the outermost batch ends (a nested batch joins the outer one). The attach path
   * wrote the 141 KB store six times back to back, 11 ms of fsync each (audit item 1).
   */
  batch<R>(fn: () => R): R
  /** Write every pending key to the file now, synchronously; a no-op when nothing is pending. */
  flush(): void
  /** How many times the file was read — the test's proof, and nothing else reads it. */
  readonly reads: number
}

/** A value as the file-backed `get` returned it: a fresh object per call, `undefined` as absent. */
function copy<V>(value: V): V {
  return value === undefined || value === null || typeof value !== 'object'
    ? value
    : structuredClone(value)
}

export interface CachedStoreOptions {
  /** Quiet time before pending sets reach the file; absent or 0 = every `set` writes at once. */
  writeBehindMs?: number
  /** The longest a pending set waits, however busy the sets keep coming. Default 2000 ms. */
  maxWriteBehindMs?: number
  /** A timed flush that threw (the keys stay pending for the next try); a direct call rethrows. */
  onFlushError?: (err: unknown) => void
}

export function cachedStore<T extends object>(backing: StoreBacking<T>, options: CachedStoreOptions = {}): CachedStore<T> {
  const behindMs = options.writeBehindMs ?? 0
  const maxBehindMs = options.maxWriteBehindMs ?? 2000
  let snapshot: T | undefined
  let reads = 0
  let batchDepth = 0
  // Keys set inside the open batch, or waiting out the write-behind, flushed together.
  const dirty = new Set<keyof T>()
  let timer: ReturnType<typeof setTimeout> | undefined
  // When the oldest pending write-behind set landed: the cap on how long the file can lag.
  let firstPendingAt = 0
  const loaded = (): T => {
    if (snapshot === undefined) {
      snapshot = backing.store
      reads += 1
    }
    return snapshot
  }
  const flush = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    if (dirty.size === 0) return
    const keys = [...dirty]
    const patch: Partial<T> = {}
    for (const key of keys) patch[key] = loaded()[key]
    dirty.clear()
    try {
      backing.set(patch)
    } catch (err) {
      // Still owed: a later set, the next timer or the quit flush tries again.
      for (const key of keys) dirty.add(key)
      throw err
    }
  }
  const timedFlush = (): void => {
    timer = undefined
    try {
      flush()
    } catch (err) {
      options.onFlushError?.(err)
    }
  }
  const scheduleFlush = (): void => {
    const now = Date.now()
    if (timer === undefined) firstPendingAt = now
    else clearTimeout(timer)
    const wait = Math.max(0, Math.min(behindMs, firstPendingAt + maxBehindMs - now))
    timer = setTimeout(timedFlush, wait)
    // Never what keeps a quitting process (or a test) alive: the quit path flushes by hand.
    timer.unref?.()
  }
  const put = <K extends keyof T>(key: K, value: T[K], keep: (v: T[K]) => T[K]): void => {
    // conf's own refusal, said to the caller now: written behind, it would fail every later
    // flush and take the other pending keys with it.
    if (value === undefined) throw new TypeError('Use `delete()` to clear values')
    if (batchDepth > 0 || behindMs > 0) {
      loaded()[key] = keep(value)
      dirty.add(key)
      if (batchDepth === 0) scheduleFlush()
      return
    }
    backing.set(key, value)
    loaded()[key] = keep(value)
  }
  return {
    get<K extends keyof T>(key: K, defaultValue?: Required<T>[K]) {
      const value = loaded()[key]
      return value === undefined ? defaultValue : copy(value)
    },
    set(key, value) {
      put(key, value, copy)
    },
    peek(key) {
      return loaded()[key]
    },
    setOwned(key, value) {
      put(key, value, (v) => v)
    },
    delete(key) {
      // A delete mid-batch flushes the pending sets first, so the file never sees them reordered.
      flush()
      backing.delete(key)
      Reflect.deleteProperty(loaded(), key)
    },
    batch(fn) {
      batchDepth += 1
      try {
        return fn()
      } finally {
        batchDepth -= 1
        if (batchDepth === 0) flush()
      }
    },
    flush,
    get reads() {
      return reads
    }
  }
}
