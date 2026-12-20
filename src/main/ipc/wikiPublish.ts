// ipc/wikiPublish.ts — Publish to wiki's channels (plans/2026-11-29-gaps-publish.md). Thin: every
// decision is in main/wikiEdit/. Arguments come from a renderer, so they are checked here first.

import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import type { PublishMode } from '../../shared/wikiPublish'
import { wikiPublishReview, wikiPublishSend, wikiPublishSignIn, wikiPublishStatus } from '../wikiEdit/service'

/** A page's text on the wiki is capped at 2 MB; a title at 255 bytes. */
const MAX_TEXT = 2 * 1024 * 1024
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

export function registerWikiPublishIpc(): void {
  ipcMain.handle(IPC.wikiPublishStatus, () => wikiPublishStatus())
  ipcMain.handle(IPC.wikiPublishSignIn, () => wikiPublishSignIn())
  ipcMain.handle(IPC.wikiPublishReview, (_e, title: unknown, draft: unknown, mode: unknown) => {
    const t = text(title, 255).trim()
    if (t === '') return { ok: false, message: 'No page title.' }
    // Anything but 'mob' only ever makes a new page.
    return wikiPublishReview(t, text(draft, MAX_TEXT), mode === 'mob' ? 'mob' : ('create' satisfies PublishMode))
  })
  ipcMain.handle(IPC.wikiPublishSend, (_e, ticket: unknown, body: unknown) => wikiPublishSend(text(ticket, 64), text(body, MAX_TEXT)))
}
