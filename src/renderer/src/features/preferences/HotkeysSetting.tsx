// HotkeysSetting — Preferences → Hotkeys: every app hotkey in one place (owner, 2026-11-27: "add a
// toggle button to turn the mouse overlay features on/off ... Should go in a hotkeys area"). Two
// rows: "Bring overlays back" (also still in Overlays, the same control and state) and "Cursor
// overlay on/off", which flips the Cursor overlay tab's master switch from anywhere, the game
// included. Both are off until the player sets one (shared/overlayHotkey.ts, main/hotkeys.ts).
//
// The descriptor lives beside its card, as PerfSetting's does: PreferencesView.tsx is at its ceiling.

import type { JSX } from 'react'
import KeyboardIcon from '@mui/icons-material/Keyboard'
import { HOTKEY_LABELS } from '@shared/overlayHotkey'
import { HotkeyField } from './HotkeyField'
import { OverlayRecoverSetting, RECOVER_KEYWORDS } from './OverlayRecoverSetting'
import type { PrefSection } from './PreferencesView'

/** The cursor overlay's on/off row. */
function CursorToggleSetting(): JSX.Element {
  return (
    <HotkeyField
      action="cursorToggle"
      label="Cursor overlay on/off hotkey"
      caption="Turns the whole cursor overlay on or off, even while you play."
      testid="pref-hotkey-cursorToggle"
    />
  )
}

/** The Zone & loot overlay's interact row (owner, 2026-11-28). */
function ZoneInteractSetting(): JSX.Element {
  return (
    <HotkeyField
      action="zoneInteract"
      label="Zone & loot overlay: interact hotkey"
      caption="Lets you click a pinned Zone & loot overlay; press again to pin it. Try Ctrl+Shift+Z."
      testid="pref-hotkey-zoneInteract"
    />
  )
}

/** Hide / show every overlay (owner, 2026-12-10); on by default as Shift+F10. */
function HideAllSetting(): JSX.Element {
  return (
    <HotkeyField
      action="hideAll"
      label="Hide / show all overlays hotkey"
      caption="Hides every open overlay; press again to show them. Bring overlays back shows them too. Default Shift+F10."
      testid="pref-hotkey-hideAll"
    />
  )
}

export function hotkeysSection(): PrefSection {
  return {
    id: 'hotkeys',
    label: 'Hotkeys',
    icon: <KeyboardIcon fontSize="small" />,
    items: [
      {
        id: 'hotkey-recover',
        label: HOTKEY_LABELS.recover,
        keywords: `${RECOVER_KEYWORDS} keyboard`,
        content: <OverlayRecoverSetting testid="pref-hotkey-recover" />
      },
      {
        id: 'hotkey-cursor-toggle',
        label: HOTKEY_LABELS.cursorToggle,
        keywords: 'hotkey shortcut key keyboard toggle on off cursor mouse pointer overlay ring crosshair trail',
        content: <CursorToggleSetting />
      },
      {
        id: 'hotkey-zone-interact',
        label: HOTKEY_LABELS.zoneInteract,
        keywords: 'hotkey shortcut key keyboard zone loot overlay interact click pinned locked',
        content: <ZoneInteractSetting />
      },
      {
        id: 'hotkey-hide-all',
        label: HOTKEY_LABELS.hideAll,
        keywords: 'hotkey shortcut key keyboard hide show all overlays toggle shift f10',
        content: <HideAllSetting />
      }
    ]
  }
}
