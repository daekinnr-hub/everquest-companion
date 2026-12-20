// ipc/wikiDrops.ts — the mob page's drop-database read and its switch (requirements/drop-db-submit.md,
// 2026-11-29). Thin: every decision is in main/wikiDrops.ts. Arguments come from a renderer and are
// checked there (names) or here (the switch: only a real `true` turns it on).

import { app, ipcMain } from 'electron'
import { join } from 'path'
import { IPC } from '../../shared/ipc'
import { createWikiClient } from '../wikiClient'
import { createWikiDrops } from '../wikiDrops'
import { getWikiDropsOn, setWikiDropsOn } from '../storeWikiDrops'

export function registerWikiDropsIpc(): void {
  // Its own client and queue; every request waits its turn on the app's shared one-per-second budget
  // (wikiClient.ts WIKI_REQUEST_GAP_MS, agent/WIKI.md).
  const wiki = createWikiClient('wiki drops')
  const drops = createWikiDrops({
    file: join(app.getPath('userData'), 'wiki-drops-cache.json'),
    isOn: getWikiDropsOn,
    fetchDrops: (npc) => wiki.enqueue(() => wiki.fetchDrops(npc))
  })
  ipcMain.handle(IPC.wikiDropsRead, (_e, names: unknown, zone: unknown) => drops.read(Array.isArray(names) ? names : [], zone))
  ipcMain.handle(IPC.wikiDropsGetOn, () => getWikiDropsOn())
  ipcMain.handle(IPC.wikiDropsSetOn, (_e, on: unknown) => setWikiDropsOn(on === true))
}
