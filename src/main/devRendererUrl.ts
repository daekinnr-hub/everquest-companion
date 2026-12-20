// The renderer dev server's address, for the windows that load the app's pages.
//
// `electron-vite dev` sets ELECTRON_RENDERER_URL when it stands the renderer dev server up, and
// every window loads from it instead of the built files on disk. A packaged build has no dev
// server, so it never reads the variable: a stray ELECTRON_RENDERER_URL in the user's environment
// (a shortcut, a launcher, HKCU\Environment) must not point the installed app's windows, and the
// window.eq bridge they carry, at some other page, nor make that origin count as internal for
// navigation (project review, 2026-12-07).

import { app } from 'electron'

/** The dev server's URL in an unpackaged run, else undefined (load the built pages). */
export function devRendererUrl(): string | undefined {
  return app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
}
