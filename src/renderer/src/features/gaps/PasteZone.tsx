// PasteZone — the dashed "click here and paste" box the Gaps row's screenshot panels share (owner,
// 2026-10-21): a click reads the clipboard, Ctrl+V works anywhere while the row is open, a file can be
// dropped on it.

import { type JSX, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Box, Button, ButtonBase, Chip, CircularProgress, Stack, Typography } from '@mui/material'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'

/** The picture on the clipboard event or in the dropped files, as PNG/JPEG bytes. */
async function pictureFrom(items: DataTransferItemList | null, files: FileList | null): Promise<Uint8Array | null> {
  const file = [...(items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile() ?? [...(files ?? [])].find((f) => f.type.startsWith('image/'))
  return file === undefined || file === null ? null : new Uint8Array(await file.arrayBuffer())
}

/** Why a drop gave nothing to read, in the player's words. */
const DROPPED_NONE = 'What was dropped is not a picture file: drop a PNG or JPEG, or snip with Win+Shift+S and click here.'
const DROPPED_LINK = 'A picture dragged from a web page arrives as a link, not the picture: save it and drop the file, or copy the image and click here.'

/** A paste in a text box is the player's typing, not a screenshot. */
const typingIn = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA'].includes(t.tagName))

/** The attribute of a box that takes Ctrl+V only while it has focus (`own`). */
const OWN_ATTR = 'data-paste-own'
/** Focus is in an `own` box: that box's paste, not every row's. */
const inOwnBox = (): boolean => document.activeElement instanceof HTMLElement && document.activeElement.closest(`[${OWN_ATTR}]`) !== null

interface PasteZoneProps {
  label: string
  busy: boolean
  onPicture: (png: Uint8Array) => void
  /**
   * Ctrl+V only while this box has focus (a click on it gives it focus), and the other boxes leave that
   * paste to it: a second box in a row (owner, 2026-12-10: "Search by icon image" beside the icon picker).
   */
  own?: boolean
  /** As wide as its words, for a box beside other controls. */
  compact?: boolean
  testId?: string
}

/** The dashed box: click reads the clipboard, Ctrl+V anywhere while the row is open (`own`: while it has focus), or a drop. */
export function PasteZone({ label, busy, onPicture, own = false, compact = false, testId = 'gaps-shot-zone' }: PasteZoneProps): JSX.Element {
  const [note, setNote] = useState<string | null>(null)
  const box = useRef<HTMLButtonElement | null>(null)
  const take = useCallback(
    (png: Uint8Array | null) => {
      // A paste while the last one is still being read is ignored (review, 2026-10-21: a window paste
      // then a Lore paste inside the OCR time lost one of them).
      if (busy) return
      setNote(png === null ? 'No image on the clipboard: snip one with Win+Shift+S first.' : null)
      if (png !== null) onPicture(png)
    },
    [onPicture, busy]
  )
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      // Only the player's own paste into the focused window (owner, 2026-10-23: a save dialog "out of nowhere").
      if (typingIn(e.target) || !e.isTrusted || !document.hasFocus()) return
      // An `own` box takes the paste only with focus in it; the other boxes leave that paste to it.
      if (own ? !(document.activeElement instanceof HTMLElement && box.current?.contains(document.activeElement) === true) : inOwnBox()) return
      window.eq.pictureLog("paste into a row's paste box")
      void pictureFrom(e.clipboardData?.items ?? null, null).then((png) => png !== null && take(png))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [take, own])
  return (
    <ButtonBase
      ref={box}
      {...(own ? { [OWN_ATTR]: '' } : {})}
      onClick={() => void window.eq.shotClipboard().then(take).catch(() => setNote('Could not read the clipboard.'))}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const fromPage = e.dataTransfer.types.includes('text/uri-list')
        void pictureFrom(e.dataTransfer.items, e.dataTransfer.files).then((png) => {
          if (png !== null) take(png)
          else if (!busy) setNote(fromPage ? DROPPED_LINK : DROPPED_NONE)
        })
      }}
      disabled={busy}
      sx={{ display: 'block', width: compact ? 'auto' : '100%', textAlign: 'left', border: '1px dashed', borderColor: 'warning.main', borderRadius: 1, px: compact ? 1 : 1.5, py: compact ? 0.5 : 0.75 }}
      data-testid={testId}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {busy && <CircularProgress size={14} />}
        <Typography variant="body2">{busy ? 'Reading…' : label}</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          (snip: Win+Shift+S)
        </Typography>
      </Stack>
      {note !== null && (
        <Typography variant="caption" sx={{ color: 'warning.main' }} component="div">
          {note}
        </Typography>
      )}
    </ButtonBase>
  )
}

/**
 * A reading's checks as warning chips, one a check, kept on the row until a new window replaces them
 * (owner, 2026-10-24: "the warning needs to be more important than a yellow text that goes away").
 */
export function CheckChips({ checks }: { checks: readonly string[] }): JSX.Element | null {
  if (checks.length === 0) return null
  return (
    <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }} data-testid="gaps-shot-checks">
      {checks.map((c) => (
        <Chip key={c} size="small" color="warning" variant="outlined" icon={<WarningAmberIcon />} label={c} sx={{ height: 'auto', py: 0.25, '& .MuiChip-label': { whiteSpace: 'normal' } }} />
      ))}
    </Stack>
  )
}

export function Line({ children, warn = false }: { children: ReactNode; warn?: boolean }): JSX.Element {
  return (
    <Typography variant="caption" sx={{ color: warn ? 'warning.main' : 'text.secondary' }} component="div">
      {children}
    </Typography>
  )
}

/**
 * Where the pasted picture was kept (owner, 2026-10-22: item and spell pictures under the picture
 * root's item and spell folders), one quiet line with Open folder; nothing when none was kept.
 */
export function KeptPicture({ path }: { path: string | null }): JSX.Element | null {
  if (path === null) return null
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-testid="gaps-shot-kept-picture">
      <Line>Picture saved to {path}.</Line>
      <Button size="small" onClick={() => void window.eq.shotSavedFile('show', path).catch(() => false)}>
        Open folder
      </Button>
    </Stack>
  )
}

/** A picture's bytes as an image URL for as long as it is shown; null without one. */
function usePictureUrl(png: Uint8Array | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (png === undefined) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(new Blob([png.slice()], { type: 'image/png' }))
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [png])
  return url
}

/**
 * A window whose name is another row's, or whose name was not read (item or spell): nothing is kept
 * until the player says (owner, 2026-10-21). `note` says which (shared/itemShotKeep.ts otherItemNote).
 * The picture it was read from is shown beside the question (owner, 2026-10-24: a camera capture asked
 * "is it the correct picture?" without showing it).
 */
export function WrongItem({ note, png, onUse, onDiscard }: { note: string; png?: Uint8Array; onUse: () => void; onDiscard: () => void }): JSX.Element {
  const url = usePictureUrl(png)
  return (
    <Stack spacing={0.5} data-testid="gaps-shot-wrong-item">
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Line warn>{note}</Line>
        <Button size="small" onClick={onUse}>
          Use it anyway
        </Button>
        <Button size="small" onClick={onDiscard}>
          Discard
        </Button>
      </Stack>
      {url !== null && <Box component="img" src={url} alt="The picture that was read" sx={{ maxWidth: 320, maxHeight: 360, alignSelf: 'flex-start', border: 1, borderColor: 'divider' }} data-testid="gaps-shot-wrong-item-picture" />}
    </Stack>
  )
}
