// fontPick.ts — the player's overlay font, applied to this overlay window (shared/overlayFont.ts).
// A pick sets the custom property every panel's `OVERLAY_FONT` reads; no pick removes it, so the
// panels draw the default stack. The body font is `OVERLAY_FONT` either way, so a card that names no
// font (the alert banner, the con card) draws the pick or the app's sans default, never the
// browser's serif (2026-12-12, the banner read in Times New Roman with no pick).

import { OVERLAY_FONT, OVERLAY_FONT_KEY, OVERLAY_FONT_VAR, overlayFontStack } from '../../../shared/overlayFont'

function apply(): void {
  let stack = ''
  try {
    stack = overlayFontStack(localStorage.getItem(OVERLAY_FONT_KEY))
  } catch {
    // A blocked store is the default font.
  }
  if (stack) document.documentElement.style.setProperty(OVERLAY_FONT_VAR, stack)
  else document.documentElement.style.removeProperty(OVERLAY_FONT_VAR)
  document.body.style.fontFamily = OVERLAY_FONT
}

/** Apply the pick now and on every change Preferences makes. */
export function installOverlayFont(): void {
  apply()
  window.addEventListener('storage', (e) => {
    if (e.key === OVERLAY_FONT_KEY || e.key === null) apply()
  })
}
