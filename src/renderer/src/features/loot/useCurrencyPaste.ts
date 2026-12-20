// useCurrencyPaste — the Currencies section's own picture intake (owner, 2026-12-06: "maybe a button they click to
// paste into, and a toast or small message showing 'image received, processing'"). Three ways in, one reader:
//   - the "Paste screenshot" button: the OS clipboard's picture through main (`shotClipboard`; the web Clipboard API
//     is denied in this app);
//   - Ctrl+V anywhere while the section is on screen;
//   - a picture dropped anywhere while it is on screen.
// Every picture is read as the currency window (main/shot/currencyShot.ts) and only the rows it saw are kept
// (useCurrencyReads.ts). While the section is mounted it carries `data-paste-owner`, so the app-wide paste and drop
// (gaps/usePictures.ts) leave these to it; the picture inbox and the Events overlay's camera still go app-wide.

import { useCallback, useEffect, useRef, useState } from 'react'
import { asPng } from '../gaps/pictureIntake'
import { recordCurrencyShot } from './useCurrencyReads'
import { NOT_A_CURRENCY_WINDOW as NOT_READ, type PasteState } from './currencyReads'

/** A text box: a paste there is typing unless the clipboard holds only a picture (usePictures.ts's rule). */
const typingIn = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA'].includes(t.tagName))

function imageFile(data: DataTransfer | null): File | null {
  const item = [...(data?.items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'))
  return item?.getAsFile() ?? [...(data?.files ?? [])].find((f) => f.type.startsWith('image/')) ?? null
}

/** The intake: its state line, and the button's click. */
export function useCurrencyPaste(): { state: PasteState; pasteClipboard: () => void } {
  const [state, setState] = useState<PasteState>({ kind: 'idle' })
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const set = useCallback((s: PasteState) => {
    if (live.current) setState(s)
  }, [])

  const readBytes = useCallback(
    async (bytes: Uint8Array | null, name = '') => {
      if (bytes === null) {
        set({ kind: 'none' })
        return
      }
      set({ kind: 'busy' })
      try {
        const read = await window.eq.shotReadCurrency(await asPng(bytes, name))
        const rows = read.error === undefined ? recordCurrencyShot(read, Date.now()) : 0
        set(rows > 0 ? { kind: 'done', rows } : { kind: 'failed', text: NOT_READ })
      } catch {
        set({ kind: 'failed', text: NOT_READ })
      }
    },
    [set]
  )

  const pasteClipboard = useCallback(() => {
    set({ kind: 'busy' })
    void window.eq
      .shotClipboard()
      .then((png) => readBytes(png))
      .catch(() => set({ kind: 'failed', text: NOT_READ }))
  }, [readBytes, set])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const file = imageFile(e.clipboardData)
      if (file === null || !e.isTrusted || !document.hasFocus()) return
      if (typingIn(e.target) && [...(e.clipboardData?.items ?? [])].some((i) => i.kind === 'string')) return
      e.preventDefault()
      void file.arrayBuffer().then((b) => readBytes(new Uint8Array(b), file.name))
    }
    const onDragOver = (e: DragEvent): void => e.preventDefault()
    const onDrop = (e: DragEvent): void => {
      e.preventDefault()
      const file = imageFile(e.dataTransfer)
      if (file !== null) void file.arrayBuffer().then((b) => readBytes(new Uint8Array(b), file.name))
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [readBytes])

  return { state, pasteClipboard }
}
