// quests/QuestGraphHover.tsx - a hovered (or keyboard-focused) box lights up its own lines (owner 2026-12-16: "hovering over
// an item should show incoming and outgoing connections highlighted, incoming maybe yellow or orange and outgoing green?").
//
// WHAT IT LOOKS LIKE. Lines into the box (what it needs) are amber with a dash moving toward it; lines out (what it is for)
// are solid green; both end in an arrowhead, are thicker, and are drawn over everything else. The boxes at their other ends
// wear a thick ring of the colour and a word, "needs" or "used for", so nothing depends on telling amber from green, or
// this from the marks a box already has (gold double edge: a quest; thin green edge: held; orange dashes: danger). The rest
// steps back.
//
// NO RENDER. A hover moves attributes and draws a few paths by hand on a layer of its own (`questLinks` is one lookup); no
// React state changes, so no box renders again and nothing is laid out again. The hover words are a component of their own.
//
// THE HOVER WORDS were the browser's own tooltip, which sits right on the lines. They are the same words (`data-tip`), shown
// after the same short wait, no wider than the box (the lines run beside it), above or below it, whichever side fewer of
// its lines head to (`questTipPlace`).

import { type JSX, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Box } from '@mui/material'
import { questLinks, questTipPlace, type QuestLinks } from '@shared/quests/questLinks'
import type { QuestLayout } from '@shared/quests/questLayout'
import { QUEST_LINK_IN, QUEST_LINK_OUT } from './questColors'
import { questEdgePath } from './questEdgePath'

/** The attribute every box on the graph carries: the key its lines name it with. */
export const linkKeyOf = (key: string): { 'data-link-key': string } => ({ 'data-link-key': key })

/** How long the pointer rests on a box before its words show (the browser's own wait), and how long the lines outlive the
 *  pointer, so crossing the gap between two boxes does not flash. */
const TIP_WAIT_MS = 500
const LEAVE_MS = 60
/** Px: the tallest the words may stand at the box's own width, and the width they take past it. */
const TIP_TALL = 230
const TIP_WIDE = 360

const tag = (word: string, color: string): Record<string, unknown> => ({
  content: `"${word}"`,
  position: 'absolute',
  top: -9,
  left: 10,
  zIndex: 1,
  px: '5px',
  borderRadius: '6px',
  bgcolor: color,
  color: '#0f1115',
  fontSize: 10,
  fontWeight: 700,
  lineHeight: '13px',
  pointerEvents: 'none'
})

/** A linked box: the ring outside its own borders, a danger's dashes pushed out past it, and the word. */
const linked = (word: string, color: string): Record<string, unknown> => ({ opacity: 1, boxShadow: `0 0 0 4px ${color}`, outlineOffset: '6px !important', '&::after': tag(word, color) })

/** The graph's look while a box is lit (`data-lit` on the layer holding the boxes and the plain lines). */
export const QUEST_LIT_SX = {
  '& [data-link-key], & [data-edges]': { transition: 'opacity 90ms linear' },
  '&[data-lit] [data-link-key]': { opacity: 0.5 },
  '&[data-lit] [data-edges]': { opacity: 0.35 },
  '&[data-lit] [data-link="self"]': { opacity: 1, boxShadow: '0 0 0 3px #ffffffcc' },
  '&[data-lit] [data-link="in"]': linked('needs', QUEST_LINK_IN),
  '&[data-lit] [data-link="out"]': linked('used for', QUEST_LINK_OUT),
  '& .ql-in': { strokeDasharray: '9 5', animation: 'quest-link-flow 700ms linear infinite' },
  '@keyframes quest-link-flow': { to: { strokeDashoffset: -14 } },
  '@media (prefers-reduced-motion: reduce)': { '& .ql-in': { animation: 'none' }, '& [data-link-key], & [data-edges]': { transition: 'none' } }
} as const

const SVG = 'http://www.w3.org/2000/svg'

function Arrow({ id, color }: { id: string; color: string }): JSX.Element {
  return (
    <marker id={id} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={4.5} markerHeight={4.5} orient="auto">
      <path d="M0 0 L10 5 L0 10 z" fill={color} />
    </marker>
  )
}

/** The layer the lit lines are drawn on, over the boxes, taking no press. Its group is filled by hand (`light`). */
export function QuestLitLines({ layer, width, height }: { layer: RefObject<SVGGElement | null>; width: number; height: number }): JSX.Element {
  return (
    <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} aria-hidden data-testid="quest-lit">
      <defs>
        <Arrow id="quest-link-in" color={QUEST_LINK_IN} />
        <Arrow id="quest-link-out" color={QUEST_LINK_OUT} />
      </defs>
      <g ref={layer} />
    </svg>
  )
}

function drawLines(layer: SVGGElement, own: QuestLinks): void {
  const line = (e: QuestLinks['into'][number], way: 'in' | 'out'): SVGPathElement => {
    const p = document.createElementNS(SVG, 'path')
    p.setAttribute('d', questEdgePath(e))
    p.setAttribute('class', `ql-${way}`)
    p.setAttribute('fill', 'none')
    p.setAttribute('stroke', way === 'in' ? QUEST_LINK_IN : QUEST_LINK_OUT)
    p.setAttribute('stroke-width', '3')
    p.setAttribute('marker-end', `url(#quest-link-${way})`)
    p.dataset.way = way
    p.dataset.from = e.from
    p.dataset.to = e.to
    return p
  }
  layer.replaceChildren(...own.into.map((e) => line(e, 'in')), ...own.out.map((e) => line(e, 'out')))
}

/** Lights the box `key` up, or puts everything back (undefined). */
function light(root: HTMLElement, layer: SVGGElement, links: ReadonlyMap<string, QuestLinks>, key: string | undefined): void {
  for (const el of root.querySelectorAll('[data-link]')) el.removeAttribute('data-link')
  if (key === undefined) {
    delete root.dataset.lit
    layer.replaceChildren()
    return
  }
  const own = links.get(key) ?? { into: [], out: [] }
  const way = new Map<string, string>([...own.into.map((e): [string, string] => [e.from, 'in']), ...own.out.map((e): [string, string] => [e.to, 'out']), [key, 'self']])
  for (const el of root.querySelectorAll<HTMLElement>('[data-link-key]')) {
    const w = way.get(el.dataset.linkKey ?? '')
    if (w !== undefined) el.dataset.link = w
  }
  root.dataset.lit = key
  drawLines(layer, own)
}

/** The box an event is on, and its words when they are the box's to say (an item name and the Done box have their own). */
function boxOf(target: EventTarget | null): { box: HTMLElement; tip: string } | undefined {
  if (!(target instanceof Element)) return undefined
  const box = target.closest<HTMLElement>('[data-link-key]')
  if (box === null) return undefined
  const own = target.closest('[title]')
  const words = target.closest<HTMLElement>('[data-tip]')
  return { box, tip: own !== null && box.contains(own) ? '' : (words?.dataset.tip ?? '') }
}

interface Tip {
  words: string
  box: DOMRect
  links: QuestLinks | undefined
}
export type QuestShowTip = (t: Tip | null) => void

/** The hover words: measured, then placed clear of the box's lines. Its own state, so only it renders. */
export function QuestGraphTip({ show }: { show: RefObject<QuestShowTip | null> }): JSX.Element | null {
  const [tip, setTip] = useState<Tip | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    show.current = setTip
    return () => {
      show.current = null
    }
  }, [show])
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null || tip === null) return
    // as wide as the box, so the lines running beside it stay in sight; long words get a wider one, not a tower
    el.style.width = `${String(tip.box.width)}px`
    if (el.offsetHeight > TIP_TALL) el.style.width = `${String(TIP_WIDE)}px`
    const at = questTipPlace(tip.box, { w: el.offsetWidth, h: el.offsetHeight }, tip.links, { w: window.innerWidth, h: window.innerHeight })
    el.style.left = `${String(at.left)}px`
    el.style.top = `${String(at.top)}px`
    el.dataset.side = at.side
    el.style.visibility = 'visible'
  }, [tip])
  if (tip === null) return null
  return createPortal(
    <Box ref={ref} aria-hidden data-testid="quest-graph-tip" sx={{ position: 'fixed', visibility: 'hidden', boxSizing: 'border-box', zIndex: 'tooltip', pointerEvents: 'none', whiteSpace: 'pre-line', fontSize: 12, lineHeight: 1.4, px: 1, py: 0.75, borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary', boxShadow: 6 }}>
      {tip.words}
    </Box>,
    document.body
  )
}

/** Listens on the layer holding the boxes: a pointer over a box, or the keyboard's focus on it, lights it up. */
export function useQuestLinkHover(root: RefObject<HTMLDivElement | null>, layer: RefObject<SVGGElement | null>, tip: RefObject<QuestShowTip | null>, lay: QuestLayout): void {
  const links = useMemo(() => questLinks(lay.edges), [lay])
  useEffect(() => {
    const el = root.current
    const g = layer.current
    if (el === null || g === null) return
    let lit: string | undefined
    let leave = 0
    let wait = 0
    const words = (t: Tip | null): void => {
      window.clearTimeout(wait)
      tip.current?.(null)
      if (t !== null && t.words !== '') wait = window.setTimeout(() => tip.current?.(t), TIP_WAIT_MS)
    }
    const set = (key: string | undefined): void => {
      window.clearTimeout(leave)
      if (key === lit) return
      lit = key
      light(el, g, links, key)
    }
    const away = (): void => {
      words(null)
      window.clearTimeout(leave)
      leave = window.setTimeout(() => set(undefined), LEAVE_MS)
    }
    let said = ''
    const over = (e: PointerEvent): void => {
      const at = e.pointerType === 'touch' ? undefined : boxOf(e.target)
      if (at === undefined) {
        said = ''
        away()
        return
      }
      const key = at.box.dataset.linkKey
      set(key)
      const now = `${key ?? ''}|${at.tip}`
      if (now === said) return
      said = now
      words({ words: at.tip, box: at.box.getBoundingClientRect(), links: links.get(key ?? '') })
    }
    const out = (): void => {
      said = ''
      away()
    }
    const focus = (e: FocusEvent): void => {
      // the keyboard's focus only: a press focuses the box too, and would leave it lit behind the pointer
      const at = e.target instanceof Element && e.target.matches(':focus-visible') ? boxOf(e.target) : undefined
      if (at !== undefined) set(at.box.dataset.linkKey)
    }
    const quiet = (): void => words(null)
    el.addEventListener('pointerover', over)
    el.addEventListener('pointerleave', out)
    el.addEventListener('pointerdown', quiet)
    el.addEventListener('focusin', focus)
    el.addEventListener('focusout', away)
    window.addEventListener('scroll', quiet, { capture: true, passive: true })
    return () => {
      el.removeEventListener('pointerover', over)
      el.removeEventListener('pointerleave', out)
      el.removeEventListener('pointerdown', quiet)
      el.removeEventListener('focusin', focus)
      el.removeEventListener('focusout', away)
      window.removeEventListener('scroll', quiet, { capture: true })
      words(null)
      window.clearTimeout(leave)
      light(el, g, links, undefined)
    }
  }, [root, layer, tip, links])
}
