// hotkeys.ts — the app's system-wide keys, one owner per action (shared/overlayHotkey.ts): "Bring
// overlays back" (owner, 2026-10-29) and "Cursor overlay on/off" (owner, 2026-11-27). Each key is
// off until the player sets one in Preferences > Hotkeys and is saved under its own store key. This
// is the only file that touches globalShortcut (tests/overlayHotkey.test.mts).

import { app, globalShortcut, ipcMain } from 'electron'
import { IPC } from '../shared/ipc'
import {
  HIDE_ALL_OFF,
  type HotkeyAction,
  type HotkeyPorts,
  hideAllStoredKey,
  isHotkeyAction,
  makeHotkeyBoard,
  pressHideAll
} from '../shared/overlayHotkey'
import { logInfo } from './errorLog'
import { toggleCursorOverlay } from './ipc/presence'
import { recoverOverlays } from './overlayRecover'
import { settingsStore } from './store'
import { getOverlayWindow, overlaysUserHidden, setOverlaysUserHidden } from './windows'

/** Where each action's key is saved, and what a press does. */
const ACTIONS: Record<HotkeyAction, { storeKey: 'overlayRecoverHotkey' | 'cursorToggleHotkey' | 'zoneInteractHotkey' | 'hideAllHotkey'; run: () => void }> = {
  recover: { storeKey: 'overlayRecoverHotkey', run: recoverOverlays },
  cursorToggle: {
    storeKey: 'cursorToggleHotkey',
    run: () => {
      const on = toggleCursorOverlay()
      logInfo('[everquest-companion]', `cursor overlay hotkey: turned ${on ? 'on' : 'off'}`)
    }
  },
  // The Zone & loot overlay toggles its own interact mode on the press (owner, 2026-11-28); a
  // closed overlay ignores it.
  zoneInteract: {
    storeKey: 'zoneInteractHotkey',
    run: () => {
      const w = getOverlayWindow('zoneLoot')
      if (w && !w.isDestroyed()) w.webContents.send(IPC.onZoneLootInteract)
    }
  },
  // Hide / show every open overlay (owner, 2026-12-10): opacity only, so which overlays are open,
  // enabled and where they sit never changes; per session. Defaults to Shift+F10 (hideAllStoredKey).
  hideAll: {
    storeKey: 'hideAllHotkey',
    run: () => {
      pressHideAll({ hidden: overlaysUserHidden, apply: setOverlaysUserHidden })
    }
  }
}

/** One action's ports over the real system and store. */
function portsFor(action: HotkeyAction): HotkeyPorts {
  const { storeKey, run } = ACTIONS[action]
  return {
    register: (accel) => globalShortcut.register(accel, run),
    unregister: (accel) => globalShortcut.unregister(accel),
    // The hide-all key alone has a default while its store key is absent; off is saved as ''.
    load: () => (action === 'hideAll' ? hideAllStoredKey(settingsStore.get(storeKey)) : settingsStore.get(storeKey)),
    save: (accel) => {
      settingsStore.set(storeKey, accel)
      logInfo('[everquest-companion]', `${action} hotkey: ${accel}`)
    },
    clear: () => (action === 'hideAll' ? settingsStore.set(storeKey, HIDE_ALL_OFF) : settingsStore.delete(storeKey))
  }
}

const board = makeHotkeyBoard({ recover: portsFor('recover'), cursorToggle: portsFor('cursorToggle'), zoneInteract: portsFor('zoneInteract'),
  hideAll: portsFor('hideAll')
})

export function registerHotkeysIpc(): void {
  // The keys the player set last time, taken again at start. A key now held elsewhere stays off and
  // stays saved; Preferences is told why on its next ask.
  board.start()
  for (const [action, answer] of Object.entries(board.get())) {
    if (answer.message !== undefined) logInfo('[everquest-companion]', `${action} hotkey off at start: ${answer.message}`)
  }
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
  })
  ipcMain.handle(IPC.hotkeysGet, () => board.get())
  ipcMain.handle(IPC.hotkeySet, (_e, action: unknown, accel: unknown) => {
    if (isHotkeyAction(action) && (typeof accel === 'string' || accel === null)) return board.set(action, accel)
    return { answer: { hotkey: null, message: 'That hotkey could not be set.' }, hotkeys: board.get() }
  })
}
