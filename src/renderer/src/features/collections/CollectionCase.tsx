// collections/CollectionCase.tsx — ONE PAGE AS A DISPLAY CASE (mockup v5, owner 2026-12-02): a
// mannequin with the page's own slots on the one fixed body layout, a rack under it for weapons,
// or, folded, a compact grid of at most five columns. What the character holds hangs on a hook
// with its tier and a stripe for where it is; a slot still missing is a closed door with the
// slot's name. Every cell opens the item card on hover.

import { type JSX, type ReactNode } from 'react'
import { Box } from '@mui/material'
import type { BodySpot, CollectionSlot } from '@shared/collections/catalogue'
import { drawnSlot, slotLabel } from '@shared/collections/catalogue'
import { heldLine, moveInHint, type HeldPlace } from '@shared/collections/held'
import { collectionCopyLine } from '@shared/owned'
import type { ItemView } from '@shared/collections/view'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { itemIconUrl } from '../../lib/ItemWindow'
import { useItemMarks } from '../../lib/itemMarks'
import { useItemOpenProps } from './collectionsOpen'

export const CELL = 50
const GAP = 6
const BODY_W = CELL * 5 + GAP * 4
const BODY_H = CELL * 7 + GAP * 6

/** The stripe colour of each place; the legend reads the same table. */
export const PLACE_COLOR: Readonly<Record<HeldPlace, string>> = {
  collection: '#e0b24f',
  worn: '#5fbf72',
  bag: '#6fb3d2',
  bank: '#4fa89a',
  sharedBank: '#4fa89a',
  depot: '#a68bd9',
  hoard: '#a68bd9',
  keyring: '#a68bd9',
  other: '#9aa0ad'
}

const caseSx = {
  position: 'relative',
  borderRadius: '10px',
  p: '10px 12px 12px',
  background: 'linear-gradient(180deg,#3a2a1c,#22180f)',
  border: '1px solid #5a4330',
  boxShadow: 'inset 0 0 0 3px #1a120b',
  display: 'flex',
  flexDirection: 'column',
  gap: 1.25
} as const

const backSx = {
  position: 'relative',
  borderRadius: '6px',
  background: 'radial-gradient(120% 90% at 50% 20%,#1d232c,#0d1014)',
  boxShadow: 'inset 0 2px 10px rgba(0,0,0,.8)',
  p: '10px',
  overflow: 'hidden'
} as const

const doorSx = {
  position: 'absolute',
  inset: 0,
  borderRadius: '6px',
  background: 'linear-gradient(135deg,#6b4c30,#4a321e 60%,#3b2716)',
  border: '1px solid #7d5b3b',
  boxShadow: 'inset 0 0 0 4px rgba(0,0,0,.18),inset 0 0 0 5px rgba(255,220,160,.10)',
  transformOrigin: 'left center',
  transition: 'transform .25s ease',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  color: '#e5c88f',
  fontWeight: 600,
  fontSize: 10,
  lineHeight: 1.1,
  px: '2px',
  textShadow: '0 1px 0 #000',
  '&::after': { content: '""', position: 'absolute', right: 5, bottom: 5, width: 5, height: 5, borderRadius: '50%', background: '#d9b25f' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' }
} as const

const nicheSx = {
  position: 'absolute',
  inset: 0,
  borderRadius: '6px',
  background: 'linear-gradient(180deg,#252b35,#151920)',
  border: '1px solid #39404c',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  '&::before': {
    content: '""', position: 'absolute', top: 3, left: '50%', width: 10, height: 6, ml: '-5px',
    border: '2px solid #8a8f99', borderBottom: 0, borderRadius: '6px 6px 0 0'
  }
} as const

function Hung({ name, top, place }: { name: string; top: number; place: HeldPlace }): JSX.Element {
  const iconId = useItemMarks(name)?.iconId
  return (
    <Box sx={nicheSx}>
      {iconId !== undefined ? (
        <Box component="img" src={itemIconUrl(iconId)} alt="" sx={{ width: 34, height: 34, mt: '6px', imageRendering: 'pixelated', filter: 'drop-shadow(0 3px 3px rgba(0,0,0,.7))' }} />
      ) : (
        <Box sx={{ width: 28, height: 28, mt: '6px', borderRadius: '6px', border: '1px dashed #9aa0ad', color: '#9aa0ad', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>?</Box>
      )}
      {top > 0 && (
        <Box component="b" sx={{ position: 'absolute', right: 3, bottom: 2, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.65)', borderRadius: '3px', px: '3px' }}>+{top}</Box>
      )}
      <Box sx={{ position: 'absolute', left: 4, right: 4, bottom: 0, height: 3, borderRadius: '2px', background: PLACE_COLOR[place] }} />
    </Box>
  )
}

/** A cell holding one collection item: hung if held, a closed door with its slot name if not. */
export function ItemCell({ view, at }: { view: ItemView; at?: { row: number; col: number } }): JSX.Element {
  const { item, copies, place, topTier: top } = view
  const dim = !view.shows
  const open = useItemOpenProps(item.name)
  const hint = moveInHint(copies) ?? collectionCopyLine(copies)
  return (
    <KnownItemTooltip name={item.name} clickThrough extra={<span>{heldLine(copies)}{hint && <><br />{hint}</>}</span>}>
      <Box
        {...open}
        tabIndex={0}
        data-testid="collections-cell"
        data-item-id={item.itemId}
        data-held={place ?? 'missing'}
        data-dim={dim ? '1' : '0'}
        aria-label={`${item.name}: ${heldLine(copies)}${hint ? `. ${hint}` : ''}`}
        sx={{
          position: 'relative', width: CELL, height: CELL, borderRadius: '6px', perspective: '300px', opacity: dim ? 0.22 : 1, cursor: open.onClick ? 'pointer' : undefined,
          ...(at ? { gridRow: at.row, gridColumn: at.col } : {}),
          '&:hover .door, &:focus-visible .door': { transform: 'rotateY(-22deg)' },
          '&:focus-visible': { outline: '2px solid #6fb3d2', outlineOffset: '2px' }
        }}
      >
        {place ? <Hung name={item.name} top={top} place={place} /> : <Box className="door" sx={doorSx}>{slotLabel(drawnSlot(item.slotMask))}</Box>}
      </Box>
    </KnownItemTooltip>
  )
}

/** A person in the body grid's own pixels: head, neck, shoulders, a torso to the waist, arms with
 *  elbows and hands, legs with knees, feet. Soft so the slots stay the focus (owner, 2026-12-02). */
function Mannequin(): JSX.Element {
  return (
    <svg viewBox={`0 0 ${BODY_W} ${BODY_H}`} preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      <ellipse cx="137" cy="376" rx="64" ry="6" fill="#191e25" />
      <g fill="#20262f">
        <ellipse cx="137" cy="30" rx="19" ry="23" />
        <path d="M129 49 L145 49 L148 66 L126 66 Z" />
        <path d="M126 64 Q137 61 148 64 L176 70 Q187 74 186 88 L178 132 Q170 162 166 196 Q172 212 177 230 L97 230 Q102 212 108 196 Q104 162 96 132 L88 88 Q87 74 98 70 Z" />
        <ellipse cx="59" cy="245" rx="8" ry="13" transform="rotate(10 59 245)" />
        <ellipse cx="215" cy="245" rx="8" ry="13" transform="rotate(-10 215 245)" />
        <ellipse cx="114" cy="362" rx="15" ry="7" />
        <ellipse cx="160" cy="362" rx="15" ry="7" />
      </g>
      <g stroke="#20262f" strokeLinecap="round" fill="none">
        <path d="M93 82 L75 160" strokeWidth="20" />
        <path d="M75 160 L62 228" strokeWidth="15" />
        <path d="M181 82 L199 160" strokeWidth="20" />
        <path d="M199 160 L212 228" strokeWidth="15" />
        <path d="M119 226 L120 298" strokeWidth="31" />
        <path d="M120 298 L121 352" strokeWidth="21" />
        <path d="M155 226 L154 298" strokeWidth="31" />
        <path d="M154 298 L153 352" strokeWidth="21" />
      </g>
    </svg>
  )
}

function FoldButton({ compact, onFold }: { compact: boolean; onFold: () => void }): JSX.Element {
  return (
    <Box
      component="button"
      type="button"
      onClick={onFold}
      aria-expanded={!compact}
      aria-label={compact ? 'Expand this case' : 'Collapse this case'}
      title={compact ? 'Expand' : 'Collapse'}
      data-testid="collections-fold"
      sx={{
        position: 'absolute', top: 8, right: 10, width: 26, height: 26, p: 0, borderRadius: '6px', cursor: 'pointer',
        background: '#2a1f16', border: '1px solid #5a4330', color: '#e5c88f', fontWeight: 700, fontSize: 16, lineHeight: 1,
        '&:hover': { color: '#fff', borderColor: '#d9b25f' }
      }}
    >
      {compact ? '+' : '−'}
    </Box>
  )
}

function Plate({ title, tally }: { title: string; tally?: string }): JSX.Element {
  return (
    <Box sx={{ alignSelf: 'center', background: 'linear-gradient(180deg,#e2c27a,#a8843f)', color: '#24180c', borderRadius: '4px', px: 1.5, py: '3px', fontSize: 12, fontWeight: 700, maxWidth: 'calc(100% - 64px)', textAlign: 'center' }}>
      {title}
      {tally ? <Box component="span" sx={{ fontWeight: 500, opacity: 0.8 }}>{` ${tally}`}</Box> : null}
    </Box>
  )
}

export interface CaseProps {
  title: string
  tally?: string
  foot?: string
  compact: boolean
  onFold: () => void
  /** body cells, each already placed on its spot (`at`) */
  body: ReactNode
  /** rack cells */
  rack: ReactNode
  /** every cell in reading order, for the compact grid */
  flat: ReactNode[]
  testId?: string
  pageId?: number
}

/** The case frame: plate, fold button, then the mannequin and rack, or the compact grid. */
export function CollectionCase(p: CaseProps): JSX.Element {
  const cols = Math.min(5, Math.max(1, p.flat.length))
  return (
    <Box sx={caseSx} data-testid={p.testId ?? 'collections-case'} data-page-id={p.pageId} data-compact={p.compact ? '1' : '0'}>
      <FoldButton compact={p.compact} onFold={p.onFold} />
      <Plate title={p.title} tally={p.tally} />
      {p.compact ? (
        <Box sx={{ ...backSx, minHeight: 126, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, ${CELL}px)`, gridAutoRows: `${CELL}px`, gap: `${GAP}px` }}>{p.flat}</Box>
        </Box>
      ) : (
        <Box sx={backSx}>
          <Box sx={{ position: 'relative', width: BODY_W, height: BODY_H, mx: 'auto' }}>
            <Mannequin />
            <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: `repeat(5, ${CELL}px)`, gridTemplateRows: `repeat(7, ${CELL}px)`, gap: `${GAP}px` }}>{p.body}</Box>
          </Box>
          <Box
            title="Weapon rack"
            sx={{ display: 'flex', gap: `${GAP}px`, justifyContent: 'center', alignItems: 'center', height: 66, mt: 1.25, borderRadius: '6px', backgroundColor: '#151a21', backgroundImage: 'radial-gradient(circle,#2c333d 1.5px,transparent 2px)', backgroundSize: '14px 14px' }}
          >
            {p.rack}
          </Box>
        </Box>
      )}
      {p.foot && <Box sx={{ fontSize: 12, color: '#d8c6a4', textAlign: 'center' }}>{p.foot}</Box>}
    </Box>
  )
}

export type { BodySpot, CollectionSlot }
