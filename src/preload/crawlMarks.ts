// preload/crawlMarks.ts — the Dungeon Crawl 100% marks on the app bridge (shared/crawlMark.ts),
// spread into `api` in index.ts.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { CrawlMark } from '../shared/crawlMark'

export const crawlMarksBridge = {
  /** The kept marks, newest first. */
  getCrawlMarks: (): Promise<CrawlMark[]> => ipcRenderer.invoke(IPC.crawlMarksGet),
  /** Keep a mark (its run's older copy replaced); resolves to the marks after. */
  putCrawlMark: (mark: CrawlMark): Promise<CrawlMark[]> => ipcRenderer.invoke(IPC.crawlMarksPut, mark)
}
