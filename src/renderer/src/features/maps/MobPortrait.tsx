// MobPortrait.tsx — the mob's picture on the Maps zone view (owner, 2026-12-15, Chardok: "I can barely see the mob's
// picture, the side list doesn't show one, I can't enlarge it"; requirements/map-improvements.md).
//
// THE PICTURES ARE THE ONES THE APP SHIPS: the raid roster's portraits (mobArt.ts, bosses.json, `eqimg://` served from
// `resources/wiki-images/`). No other mob has a picture in the box, and fetching one per mob from the wiki would be new
// wiki traffic (AGENTS.md "The wiki art ships in the box"); a row with no picture gets a neutral placeholder, never a
// fetch. Three sizes: a 36 px thumbnail on each mob row (its hover shows it at 192 px), 112 px on the pinned card, and
// the full picture in a lightbox on a click (Escape, a click or the close button shut it).

import { useState, type JSX, type MouseEvent } from 'react'
import { Box, Dialog } from '@mui/material'
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined'
import { getBossData } from '../../data'
import { Tooltip } from '../../lib/Tooltip'
import { mobPortraitUrl } from './mobArt'

/** The attribute on the lightbox: a click inside it is not a click outside the pinned card (MapMobCard.tsx). */
export const LIGHTBOX_ATTR = 'data-portrait-lightbox'

/** The `eqimg://` portrait for a mob, or null for every mob the app ships no picture of. */
export function portraitOf(name: string): string | null {
  return mobPortraitUrl(name, getBossData().targets)
}

/** Is a portrait lightbox open? The pinned card's Escape leaves the card alone while one is. */
export const lightboxOpen = (): boolean => document.querySelector(`[${LIGHTBOX_ATTR}]`) !== null

/** The full picture over everything: Escape, a click anywhere on it, or its backdrop close it. */
function Lightbox({ src, name, onClose }: { src: string; name: string; onClose: () => void }): JSX.Element {
  return (
    <Dialog open onClose={onClose} maxWidth={false} slotProps={{ paper: { sx: { bgcolor: 'transparent', boxShadow: 'none', m: 1 } } }}>
      <Box {...{ [LIGHTBOX_ATTR]: '' }} data-testid="mob-portrait-lightbox" onClick={onClose} sx={{ cursor: 'zoom-out', lineHeight: 0 }}>
        <img src={src} alt={name} title={`${name} (click or Escape to close)`} style={{ maxWidth: '90vw', maxHeight: '90vh', borderRadius: 6 }} />
      </Box>
    </Dialog>
  )
}

/** A picture that opens the lightbox on a click (the click goes no further: a row or card click stays its own). */
function ZoomImg({ src, name, size, testId }: { src: string; name: string; size: number; testId: string }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [broken, setBroken] = useState(false)
  const zoom = (e: MouseEvent): void => {
    e.stopPropagation()
    setOpen(true)
  }
  if (broken) return <Placeholder size={size} />
  return (
    <>
      <img
        src={src}
        alt=""
        data-testid={testId}
        onClick={zoom}
        onError={() => {
          setBroken(true)
        }}
        style={{ width: size, height: size, objectFit: 'cover', borderRadius: 4, cursor: 'zoom-in', flexShrink: 0, boxShadow: '0 0 0 1px rgba(0,0,0,0.85)', pointerEvents: 'auto' }}
      />
      {open && (
        <Lightbox
          src={src}
          name={name}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

/** The neutral square a mob with no shipped picture gets. */
function Placeholder({ size }: { size: number }): JSX.Element {
  return (
    <Box
      data-testid="mob-portrait-none"
      title="No picture: the app ships portraits for raid targets only"
      sx={{ width: size, height: size, flexShrink: 0, borderRadius: 1, bgcolor: 'action.hover', color: 'text.disabled', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto' }}
    >
      <PersonOutlineIcon sx={{ fontSize: size * 0.6 }} />
    </Box>
  )
}

/** The mob row's thumbnail: the picture (bigger on hover, the lightbox on a click), or the placeholder. */
export function MobPortraitThumb({ name, size = 36 }: { name: string; size?: number }): JSX.Element {
  const src = portraitOf(name)
  if (src === null) return <Placeholder size={size} />
  return (
    <Tooltip title={<img src={src} alt="" style={{ width: 192, height: 192, objectFit: 'cover', borderRadius: 4, display: 'block' }} />} placement="left" enterDelay={250} disableInteractive slotProps={{ tooltip: { sx: { p: 0.5 } } }}>
      <Box component="span" sx={{ display: 'flex', flexShrink: 0 }}>
        <ZoomImg src={src} name={name} size={size} testId="mob-portrait-thumb" />
      </Box>
    </Tooltip>
  )
}

/** The pinned card's picture, large; nothing for a mob the app ships no picture of. */
export function MobPortraitLarge({ name }: { name: string }): JSX.Element | null {
  const src = portraitOf(name)
  if (src === null) return null
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mb: 0.5 }}>
      <ZoomImg src={src} name={name} size={112} testId="mob-portrait-large" />
    </Box>
  )
}

/** A pane row's thumbnail: a mob row's picture or placeholder; a map label row has none. */
export function RowPortrait({ row }: { row: { kind: 'mob' | 'label'; name: string } }): JSX.Element | null {
  return row.kind === 'mob' ? <MobPortraitThumb name={row.name} /> : null
}
