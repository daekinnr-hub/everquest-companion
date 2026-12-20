// components/FindBar.tsx — Ctrl+F for the app window (owner, 2026-12-09: "I was on the quest page and wanted to find
// a quest step but can't search"). Mounted once in App.tsx, so the game overlays never get it.
//
// WHY NOT `webContents.findInPage`: Chromium's find matches the find box's own text (every search finds itself, so
// the count is one high and the first hit is the box), and it moves focus to the match, so typing stops after the
// first letter. Walking the page's text here and painting with the CSS Custom Highlight API (`CSS.highlights`,
// Chromium 105+) skips the bar's own subtree, keeps focus in the box, needs no IPC and changes no DOM: a highlight
// is paint, not markup, so React never sees it. Only RENDERED text is searched (`checkVisibility`): a collapsed
// section or a row a virtualized table has not drawn cannot be found, the same limit the browser's own find has.

import { useCallback, useEffect, useRef, useState, type JSX, type RefObject } from 'react'
import { Box, GlobalStyles, IconButton, InputBase, Paper, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import { findCountText, findKeyAction, matchOffsets, stepIndex } from '../lib/findInPage'

const ALL = 'eq-find'
const ACTIVE = 'eq-find-active'
/** Past this many hits the scan stops; the count says "1000+". Keeps a keystroke cheap on the biggest tables. */
const CAP = 1000
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION'])

/** Every rendered occurrence of `query` outside the bar, in document order, up to CAP. */
function collectRanges(query: string, bar: Element | null): { ranges: Range[]; capped: boolean } {
  const ranges: Range[] = []
  if (query.trim() === '') return { ranges, capped: false }
  const seen = new Map<Element, boolean>()
  const shown = (el: Element): boolean => {
    let v = seen.get(el)
    if (v === undefined) {
      v = !SKIP_TAGS.has(el.tagName) && el.checkVisibility({ visibilityProperty: true }) && bar?.contains(el) !== true
      seen.set(el, v)
    }
    return v
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const parent = n.parentElement
    const text = n.nodeValue ?? ''
    if (parent === null || text.length < query.length || !shown(parent)) continue
    for (const at of matchOffsets(text, query)) {
      const r = document.createRange()
      r.setStart(n, at)
      r.setEnd(n, at + query.length)
      ranges.push(r)
      if (ranges.length >= CAP) return { ranges, capped: true }
    }
  }
  return { ranges, capped: false }
}

function paint(ranges: Range[], active: number): void {
  CSS.highlights.set(ALL, new Highlight(...ranges))
  const hit = ranges[active]
  if (hit === undefined) {
    CSS.highlights.delete(ACTIVE)
    return
  }
  CSS.highlights.set(ACTIVE, new Highlight(hit))
}

function clearPaint(): void {
  CSS.highlights.delete(ALL)
  CSS.highlights.delete(ACTIVE)
}

/** Bring the active hit into view in whatever scroller holds it, without moving focus. */
function reveal(r: Range | undefined): void {
  const el = r?.startContainer.parentElement
  el?.scrollIntoView({ block: 'center', inline: 'nearest' })
}

const HIGHLIGHT_CSS = {
  [`::highlight(${ALL})`]: { backgroundColor: 'rgba(255, 213, 79, 0.35)', color: 'inherit' },
  [`::highlight(${ACTIVE})`]: { backgroundColor: '#ff9632', color: '#000' }
}

/**
 * The window keys: Ctrl/Cmd+F opens (or re-selects the box), F3 / Shift+F3 step. Bubble phase, so a control that took
 * the press first (the Preferences hotkey recorder) has already said so with preventDefault.
 */
function useFindKeys(openRef: RefObject<boolean>, onOpen: () => void, onStep: (dir: 1 | -1) => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const act = findKeyAction(e, openRef.current)
      if (act === null) return
      e.preventDefault()
      if (act === 'open') onOpen()
      else onStep(act === 'next' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openRef, onOpen, onStep])
}

export function FindBar(): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<{ ranges: Range[]; capped: boolean }>({ ranges: [], capped: false })
  const [active, setActive] = useState(0)
  const bar = useRef<HTMLDivElement | null>(null)
  const input = useRef<HTMLInputElement | null>(null)
  const openRef = useRef(open)
  openRef.current = open
  const activeRef = useRef(active)
  activeRef.current = active
  const hitsRef = useRef(hits)
  hitsRef.current = hits

  const focusBox = useCallback(() => {
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
    })
  }, [])

  const step = useCallback((dir: 1 | -1) => {
    const { ranges } = hitsRef.current
    const next = stepIndex(activeRef.current, ranges.length, dir)
    setActive(next)
    reveal(ranges[next])
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    clearPaint()
  }, [])

  const openBar = useCallback(() => {
    setOpen(true)
    focusBox()
  }, [focusBox])
  useFindKeys(openRef, openBar, step)

  // Search on a short pause after typing, and again when the page under the bar changes (a tab switch, a quest
  // opened, a live table update) while it is open. Mutations inside the bar itself do not count.
  useEffect(() => {
    if (!open) return
    let timer = 0
    const run = (keepActive: boolean): void => {
      const found = collectRanges(query, bar.current)
      const next = keepActive ? Math.min(activeRef.current, Math.max(0, found.ranges.length - 1)) : 0
      setHits(found)
      setActive(next)
      if (!keepActive) reveal(found.ranges[next])
    }
    timer = window.setTimeout(() => run(false), 120)
    const obs = new MutationObserver((records) => {
      if (records.every((r) => bar.current?.contains(r.target) === true)) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => run(true), 250)
    })
    obs.observe(document.body, { childList: true, subtree: true, characterData: true })
    return () => {
      window.clearTimeout(timer)
      obs.disconnect()
    }
  }, [open, query])

  // Repaint the active hit when it moves by a step.
  useEffect(() => {
    if (open) paint(hits.ranges, active)
  }, [open, hits, active])

  useEffect(() => clearPaint, [])

  if (!open) return <GlobalStyles styles={HIGHLIGHT_CSS} />
  const count = findCountText(active, hits.ranges.length, query, hits.capped)
  return (
    <>
      <GlobalStyles styles={HIGHLIGHT_CSS} />
      <Paper
        ref={bar}
        elevation={8}
        data-testid="find-bar"
        role="search"
        sx={{ position: 'fixed', top: 44, right: 16, zIndex: (t) => t.zIndex.modal + 1, display: 'flex', alignItems: 'center', gap: 0.5, pl: 1.5, pr: 0.5, py: 0.25, borderRadius: 1, border: 1, borderColor: 'divider' }}
      >
        <InputBase
          inputRef={input}
          value={query}
          placeholder="Find on page"
          inputProps={{ 'aria-label': 'Find on page', 'data-testid': 'find-input', spellCheck: false }}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              step(e.shiftKey ? -1 : 1)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              close()
            }
          }}
          sx={{ width: 200, fontSize: 14 }}
        />
        <Box sx={{ minWidth: 72, textAlign: 'right' }}>
          <Typography variant="caption" data-testid="find-count" sx={{ color: hits.ranges.length === 0 && query.trim() !== '' ? 'error.main' : 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
            {count}
          </Typography>
        </Box>
        <IconButton size="small" title="Previous (Shift+Enter)" aria-label="Previous match" disabled={hits.ranges.length === 0} onClick={() => step(-1)}>
          <KeyboardArrowUpIcon fontSize="small" />
        </IconButton>
        <IconButton size="small" title="Next (Enter)" aria-label="Next match" disabled={hits.ranges.length === 0} onClick={() => step(1)}>
          <KeyboardArrowDownIcon fontSize="small" />
        </IconButton>
        <IconButton size="small" title="Close (Esc)" aria-label="Close find" onClick={close}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Paper>
    </>
  )
}
