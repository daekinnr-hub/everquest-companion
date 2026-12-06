import { strict as assert } from 'node:assert'
import { describe, it, mock } from 'node:test'
import { cachedStore, type StoreBacking } from '../src/main/storeCache'

interface Shape extends Record<string, unknown> {
  overlays?: Record<string, { open: boolean }>
  count?: number
  gone?: string
}

/** A backing that counts its file reads, as conf's `store` getter is one. */
function fake(initial: Shape): StoreBacking<Shape> & { reads: number; writes: string[] } {
  const file: Shape = structuredClone(initial)
  const backing = {
    reads: 0,
    writes: [] as string[],
    get store(): Shape {
      backing.reads += 1
      return structuredClone(file)
    },
    set<K extends keyof Shape>(key: K | Partial<Shape>, value?: Shape[K]): void {
      if (typeof key === 'object') {
        backing.writes.push('{' + Object.keys(key).join(',') + '}')
        for (const [k, v] of Object.entries(key)) file[k] = structuredClone(v)
        return
      }
      backing.writes.push(String(key))
      file[key] = structuredClone(value)
    },
    delete(key: keyof Shape): void {
      backing.writes.push('-' + String(key))
      Reflect.deleteProperty(file, key)
    }
  }
  return backing
}

describe('storeCache', () => {
  it('reads the file once however many times it is asked', () => {
    const backing = fake({ overlays: { toast: { open: true } }, count: 2 })
    const store = cachedStore(backing)
    assert.equal(store.get('count'), 2)
    assert.deepEqual(store.get('overlays'), { toast: { open: true } })
    assert.equal(store.get('count'), 2)
    assert.equal(backing.reads, 1)
    assert.equal(store.reads, 1)
  })

  it('hands out a copy per read, as the file-backed read did', () => {
    const store = cachedStore(fake({ overlays: { toast: { open: true } } }))
    const a = store.get('overlays')
    a!.toast.open = false
    assert.deepEqual(store.get('overlays'), { toast: { open: true } }, 'a mutation never written back stays private')
  })

  it('a write reaches the file and the next read', () => {
    const backing = fake({ count: 1 })
    const store = cachedStore(backing)
    store.set('count', 5)
    assert.equal(store.get('count'), 5)
    assert.deepEqual(backing.writes, ['count'])
    assert.equal(backing.store.count, 5)
    assert.equal(backing.reads, 2, 'the test itself read the file; the cache did not')
  })

  it('the default applies to an absent key and not to a present one', () => {
    const store = cachedStore(fake({ count: 0 }))
    assert.deepEqual(store.get('overlays', {}), {})
    assert.equal(store.get('count', 9), 0)
  })

  it('delete reaches the file and the next read', () => {
    const backing = fake({ gone: 'x' })
    const store = cachedStore(backing)
    store.delete('gone')
    assert.equal(store.get('gone'), undefined)
    assert.deepEqual(backing.writes, ['-gone'])
    assert.equal(backing.store.gone, undefined)
  })

  it('a batch lands every key it set in one write, and reads inside it see the pending values', () => {
    const backing = fake({ count: 1 })
    const store = cachedStore(backing)
    const seen = store.batch(() => {
      store.set('count', 2)
      store.set('count', 3)
      store.set('overlays', { toast: { open: true } })
      store.batch(() => {
        store.set('gone', 'inner')
      })
      assert.deepEqual(backing.writes, [], 'nothing reaches the file before the outer batch ends')
      return store.get('count')
    })
    assert.equal(seen, 3)
    assert.deepEqual(backing.writes, ['{count,overlays,gone}'])
    assert.equal(backing.store.count, 3)
    assert.equal(backing.store.gone, 'inner')
    store.set('count', 4)
    assert.deepEqual(backing.writes, ['{count,overlays,gone}', 'count'], 'outside a batch a set is its own write')
  })

  it('a batch that throws still flushes what it set', () => {
    const backing = fake({ count: 1 })
    const store = cachedStore(backing)
    assert.throws(() =>
      store.batch(() => {
        store.set('count', 9)
        throw new Error('boom')
      })
    )
    assert.equal(backing.store.count, 9)
  })

  describe('write-behind', () => {
    const withClock = (fn: () => void): void => {
      mock.timers.enable({ apis: ['setTimeout', 'Date'] })
      try {
        fn()
      } finally {
        mock.timers.reset()
      }
    }

    it('a slider drag is one write after the quiet time, and every read in between sees the newest value', () => {
      withClock(() => {
        const backing = fake({ count: 0 })
        const store = cachedStore(backing, { writeBehindMs: 400 })
        for (let i = 1; i <= 20; i += 1) {
          mock.timers.tick(16)
          store.set('count', i)
          assert.equal(store.get('count'), i)
        }
        assert.deepEqual(backing.writes, [], 'nothing reaches the file while the sets keep coming')
        mock.timers.tick(399)
        assert.deepEqual(backing.writes, [])
        mock.timers.tick(1)
        assert.deepEqual(backing.writes, ['{count}'])
        assert.equal(backing.store.count, 20)
      })
    })

    it('a set that never goes quiet still reaches the file by the cap', () => {
      withClock(() => {
        const backing = fake({ count: 0 })
        const store = cachedStore(backing, { writeBehindMs: 400, maxWriteBehindMs: 1000 })
        for (let i = 1; i <= 15; i += 1) {
          store.set('count', i)
          mock.timers.tick(100)
        }
        assert.deepEqual(backing.writes, ['{count}'], 'one write at the 1 s cap')
        assert.equal(backing.store.count, 10)
      })
    })

    it('flush writes what is pending at once and then has nothing left to do', () => {
      withClock(() => {
        const backing = fake({ count: 0 })
        const store = cachedStore(backing, { writeBehindMs: 400 })
        store.set('count', 7)
        store.set('gone', 'y')
        store.flush()
        assert.deepEqual(backing.writes, ['{count,gone}'])
        mock.timers.tick(1000)
        store.flush()
        assert.deepEqual(backing.writes, ['{count,gone}'], 'the timer was cancelled; a second flush is a no-op')
      })
    })

    it('a delete writes the pending sets first, so the file never sees them reordered', () => {
      withClock(() => {
        const backing = fake({ gone: 'x' })
        const store = cachedStore(backing, { writeBehindMs: 400 })
        store.set('count', 3)
        store.delete('gone')
        assert.deepEqual(backing.writes, ['{count}', '-gone'])
      })
    })

    it('an undefined value is refused at the set, as conf refuses it, and never poisons the pending keys', () => {
      withClock(() => {
        const backing = fake({ count: 0 })
        const store = cachedStore(backing, { writeBehindMs: 400 })
        store.set('count', 2)
        assert.throws(() => store.set('gone', undefined), /delete\(\)/)
        mock.timers.tick(400)
        assert.deepEqual(backing.writes, ['{count}'])
      })
    })

    it('a failed timed write is reported and stays owed for the next flush', () => {
      withClock(() => {
        const backing = fake({ count: 0 })
        const realSet = backing.set.bind(backing)
        let fail = true
        backing.set = ((...args: Parameters<typeof realSet>) => {
          if (fail) throw new Error('EPERM')
          realSet(...args)
        }) as typeof backing.set
        const errors: unknown[] = []
        const store = cachedStore(backing, { writeBehindMs: 400, onFlushError: (err) => errors.push(err) })
        store.set('count', 4)
        mock.timers.tick(400)
        assert.equal(errors.length, 1)
        assert.equal(backing.store.count, 0)
        fail = false
        store.flush()
        assert.equal(backing.store.count, 4)
      })
    })
  })
})

describe('storeCache peek and setOwned (perf review, 2026-12-06)', () => {
  it('peek hands back the stored object itself; get still copies', () => {
    const store = cachedStore(fake({ overlays: { toast: { open: true } } }))
    assert.equal(store.peek('overlays'), store.peek('overlays'))
    assert.notEqual(store.get('overlays'), store.peek('overlays'))
    assert.deepEqual(store.peek('overlays'), { toast: { open: true } })
  })

  it('setOwned keeps the given object without a copy and writes it through', () => {
    const backing = fake({})
    const store = cachedStore(backing)
    const next = { toast: { open: false } }
    store.setOwned('overlays', next)
    assert.equal(store.peek('overlays'), next)
    assert.deepEqual(store.get('overlays'), { toast: { open: false } })
    assert.deepEqual(backing.writes, ['overlays'])
  })

  it('setOwned in a batch lands in one write like set', () => {
    const backing = fake({})
    const store = cachedStore(backing)
    store.batch(() => {
      store.setOwned('overlays', { a: { open: true } })
      store.set('count', 3)
    })
    assert.deepEqual(backing.writes, ['{overlays,count}'])
  })
})
