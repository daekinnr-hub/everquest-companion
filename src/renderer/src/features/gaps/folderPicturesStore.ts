// folderPicturesStore — the pictures already in the player's picture folders (the auto-save folder,
// then the last folder saved to), listed by main (src/main/ipc/shotPicture.ts). A picture put there by
// hand counts as saved (owner, 2026-10-22: "sometimes i may put an image in the directory, if I do,
// the tool should see that the image is there and not ask for it still in the app").
//
// Read when the first reader mounts, again whenever the window regains focus (the player dropped a
// file in Explorer and came back), and on `refreshFolderPictures()` after a save, a delete or a
// folder change. An overlay, which seldom takes focus, also reads every `everyMs`. Nothing is read
// while no reader is mounted.
//
// A save over a file already there lists the same names and paths, so the listing alone does not
// move: `refresh(true)` says a file's bytes changed, and the readers get a new listing object even
// when it matches the last (owner, 2026-12-13: an overlay capture of Tunic of Wrath +4 replaced the
// +1 window's file, and the open card kept drawing the +1 picture beside the +4 reading until he
// clicked another row and back).

import { useSyncExternalStore } from 'react'
// Types only, so the store loads under node for its test (tests/folderPicturesRefresh.test.mts).
import type { FolderPictures } from '@shared/mobPicture'

const NO_FOLDER_PICTURES: FolderPictures = { dirs: [], files: {} }

/** One window's view of the folders, read through `fetch` (the main window's bridge or an overlay's). */
export function folderPicturesStore(
  fetch: () => Promise<FolderPictures>,
  everyMs?: number
): { use: () => FolderPictures; refresh: (changed?: boolean) => void; snapshot: () => FolderPictures } {
  let now: FolderPictures = NO_FOLDER_PICTURES
  let ticket = 0
  /** A file was written since the readers last heard: the next answer reaches them even when it lists the same. */
  let written = false
  let timer: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()
  const refresh = (changed = false): void => {
    if (changed) written = true
    const mine = ++ticket
    fetch()
      .then((got) => {
        // An older answer never replaces a newer one.
        if (mine !== ticket) return
        // The same listing (every remount re-reads) keeps the held object, so no reader re-renders;
        // unless a file was written over, whose picture the readers must load again.
        if (!written && JSON.stringify(got) === JSON.stringify(now)) return
        written = false
        now = got === now ? { ...got } : got
        for (const l of listeners) l()
      })
      .catch(() => undefined)
  }
  const onFocus = (): void => refresh()
  const subscribe = (onChange: () => void): (() => void) => {
    listeners.add(onChange)
    if (listeners.size === 1) {
      window.addEventListener('focus', onFocus)
      if (everyMs !== undefined) timer = setInterval(refresh, everyMs)
      refresh()
    }
    return () => {
      listeners.delete(onChange)
      if (listeners.size > 0) return
      window.removeEventListener('focus', onFocus)
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
    }
  }
  const snapshot = (): FolderPictures => now
  return { use: () => useSyncExternalStore(subscribe, snapshot, snapshot), refresh, snapshot }
}

const mainWindow = folderPicturesStore(() => window.eq.shotFolderPictures())

/** The pictures in the folders, current for this window. */
export const useFolderPictures = (): FolderPictures => mainWindow.use()
/** Read the folders again now (after a save, a delete, or a folder change); `written`: a file was saved, maybe over one of the same name. */
export const refreshFolderPictures = (written = false): void => mainWindow.refresh(written)
