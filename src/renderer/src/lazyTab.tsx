// lazyTab — a self-gating tab (`SkillsTab`, `AaTab`, …: the component that answers `null` for every
// view but its own) loaded on first use rather than in the main window's boot chunk.
//
// WHY THE VIEW CHECK IS REPEATED HERE. Those tabs are rendered UNCONDITIONALLY by App's `PlainView`
// (it sits at its complexity ceiling, so each one owns its own `view === …` test). A bare
// `lazy(…)` of such a component would be rendered on every view and so fetch its chunk at boot,
// which is exactly what the split is for. The gate answers first, and the chunk is fetched the
// first time its own view opens. The tab's own check then passes, as it always did.
//
// The Suspense boundary is App's, around the whole content column (efficiency review 2026-12-03,
// "About 25 of 35 tabs imported eagerly").
//
// EVERY TAB'S CHUNK IS FETCHED AT IDLE ONCE THE ENGINE IS UP (version benchmark 2026-12-06: the first
// visit of a tab cost about 300 ms more since the split). React 19 holds a Suspense fallback on screen
// for at least 300 ms once it shows one, however fast the chunk arrives, and a `lazy(…)` suspends on
// its first render even when its module is already loaded. `lazyView` is `lazy` with both fixed: its
// loader is kept so `preloadLazyViews` can fetch it at idle, and a module already in hand is handed
// to React at once, so the first visit after the preload never suspends. The boot chunk is unchanged.

import { type ComponentType, type JSX, type LazyExoticComponent, lazy } from 'react'
import type { View } from './appViews'

/** Every `lazyView`'s loader, in the order the modules declared them (a chunk can add more). */
const loaders: (() => Promise<unknown>)[] = []

/**
 * A thenable that calls back at once. React's lazy initializer reads the module in the same call, so
 * the first render of a view whose chunk is already loaded does not suspend.
 */
function settled<V>(value: V): Promise<V> {
  return { then: (resolve: (v: V) => unknown) => resolve(value) } as unknown as Promise<V>
}

/** `lazy(load)`, preloadable: `preloadLazyViews` fetches it at idle, and a loaded module renders at once. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- React's own `lazy` signature
export function lazyView<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): LazyExoticComponent<T> {
  let loaded: { default: T } | null = null
  let pending: Promise<{ default: T }> | null = null
  const fetch = (): Promise<{ default: T }> =>
    (pending ??= load().then(
      (m) => (loaded = m),
      (err: unknown) => {
        // A failed fetch is asked again by the next render, as a plain `lazy` would on a remount.
        pending = null
        throw err
      }
    ))
  loaders.push(fetch)
  return lazy(() => (loaded !== null ? settled(loaded) : fetch()))
}

let preloading = false

/**
 * Fetch every `lazyView`'s chunk, one per idle moment, never blocking input. Once per window; a chunk
 * that declares lazy views of its own (the World map inside Maps) has them fetched too.
 */
export function preloadLazyViews(): void {
  if (preloading) return
  preloading = true
  const idle = (fn: () => void): void => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(fn)
    else setTimeout(fn, 50)
  }
  let next = 0
  const step = (): void => {
    if (next >= loaders.length) return
    const fetch = loaders[next++]
    void fetch().then(
      () => idle(step),
      () => idle(step)
    )
  }
  idle(step)
}

/**
 * Preload the tabs once the engine has answered (or will not): the launch's own work comes first.
 * Returns the unsubscribe for an effect's cleanup.
 */
export function preloadLazyViewsOnceEngineUp(): () => void {
  return whenEngineUp(preloadLazyViews)
}

/** Call `fn` once the engine has answered (or will not), and again on each later launch report past folding; the unsubscribe. */
export function whenEngineUp(fn: () => void): () => void {
  const up = (phase: string): boolean => phase !== 'starting' && phase !== 'folding'
  const off = window.eq.onEngineLaunch((say) => {
    if (up(say.phase)) fn()
  })
  void window.eq
    .engineLaunchState()
    .then((say) => {
      if (up(say.phase)) fn()
    })
    .catch(() => undefined)
  return off
}

/** `Tab` for `own`, behind a lazy import; nothing at all on any other view. */
export function lazyTab<P extends { view: View }>(
  own: View,
  load: () => Promise<ComponentType<P>>
): (props: P) => JSX.Element | null {
  const Lazy = lazyView(async () => ({ default: await load() }))
  return function LazyTab(props: P): JSX.Element | null {
    // A plain cast: React's lazy() widens the props to its own intrinsic-attribute shape.
    const Tab = Lazy as unknown as ComponentType<P>
    return props.view === own ? <Tab {...props} /> : null
  }
}
