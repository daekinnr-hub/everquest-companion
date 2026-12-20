import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { PublishMode, WikiPublishReply, WikiPublishStatus, WikiReviewReply, WikiSignInReply } from '../shared/wikiPublish'

/** Publish to wiki from the Gaps tab (plans/2026-11-29-gaps-publish.md). Writes only on wikiPublishSend. */
export const wikiPublishBridge = {
  wikiPublishStatus: (): Promise<WikiPublishStatus> => ipcRenderer.invoke(IPC.wikiPublishStatus),
  /** Sign in with the saved Bot password and check its edit and create grants. */
  wikiPublishSignIn: (): Promise<WikiSignInReply> => ipcRenderer.invoke(IPC.wikiPublishSignIn),
  /** Read the page fresh and plan the edit; nothing is written. */
  wikiPublishReview: (title: string, draft: string, mode: PublishMode): Promise<WikiReviewReply> => ipcRenderer.invoke(IPC.wikiPublishReview, title, draft, mode),
  /** The Publish click: the reviewed text, against the reviewed revision. */
  wikiPublishSend: (ticket: string, text: string): Promise<WikiPublishReply> => ipcRenderer.invoke(IPC.wikiPublishSend, ticket, text)
  // Sign out and Delete stored credentials are the saved sign-in's, so they are dropObsSignOut and
  // dropObsForget (preload/dropObs.ts), which end this session too.
}
