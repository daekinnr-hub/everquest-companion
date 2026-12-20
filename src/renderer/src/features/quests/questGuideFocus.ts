// quests/questGuideFocus.ts — the step a Wiki guide Checklist line points at, shown in the Graph or List view
// beside the guide (owner, 2026-12-07: checklist lines tied to steps; a click "highlights the step in the
// List/Graph"). The guide stays open: opening the step's own panel would replace it (one side panel), so the
// click only rings the step and scrolls it into view. One small store, not page state: it lives while the
// guide does (QuestWikiGuide.tsx clears it when it closes) and nothing remembers it.

import { type RefObject, useEffect, useRef, useSyncExternalStore } from 'react'

interface Focus {
  keys: readonly string[]
  /** bumped on every click, so a second click on the same line scrolls to the step again */
  seq: number
}

let focus: Focus | null = null
const subs = new Set<() => void>()

function notify(): void {
  for (const f of subs) f()
}

function subscribe(f: () => void): () => void {
  subs.add(f)
  return () => subs.delete(f)
}

/** Ring these steps (a line tied to several: all of them) and scroll the first into view. */
export function showQuestGuideSteps(keys: readonly string[]): void {
  focus = { keys, seq: (focus?.seq ?? 0) + 1 }
  notify()
}

export function clearQuestGuideSteps(): void {
  if (focus === null) return
  focus = null
  notify()
}

/** The click number when this step is rung (0 when not), so a node can scroll itself into view on each click. */
export function useQuestGuideFocus(key: string): number {
  return useSyncExternalStore(subscribe, () => (focus?.keys.includes(key) === true ? focus.seq : 0))
}

/** The first rung step, for the graph pane to keep it clear of the side panel. */
export function useQuestGuideFocusKey(): string | null {
  return useSyncExternalStore(subscribe, () => focus?.keys[0] ?? null)
}

/** The ring a focused step wears in the graph and the list. */
export const QUEST_GUIDE_FOCUS_SX = { outline: '2px solid', outlineColor: 'secondary.main', outlineOffset: '2px', borderRadius: '7px' } as const

/** A step's ring: its ref (the first rung step scrolls itself into view on each click) and whether it is rung. */
export function useQuestGuideRing<T extends HTMLElement>(key: string): { ref: RefObject<T | null>; rung: boolean } {
  const seq = useQuestGuideFocus(key)
  // a boolean snapshot, so a node re-renders only when its own ring changes
  const first = useSyncExternalStore(subscribe, () => focus?.keys[0] === key)
  const ref = useRef<T>(null)
  useEffect(() => {
    // instant, so the graph pane's own keep-in-view (QuestGraphChart.tsx) can then slide it clear of the panel
    if (seq > 0 && first) ref.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [seq, first])
  return { ref, rung: seq > 0 }
}
