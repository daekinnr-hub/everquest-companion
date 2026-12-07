// shared/chatColors.ts — the Chat tab's channel colours, the game's own (owner, 2026-12-06: "can we match the
// default in game colors, or better yet, their actual in game colors if it's in their INI?"). PURE, relative
// imports only, so the node test runner loads it.
//
// WHERE THEY LIVE (measured on the owner's install, 2026-12-06): `eqclient.ini` in the game folder, section
// `[TextColors]`, one `User_<n>_Red` / `_Green` / `_Blue` triple per colour slot (157 slots there). The slot
// numbers are the client's user-colour list, and the owner's file confirms the chat ones by their stock values:
//   1 say (255,255,255)  2 tell (190,40,190)  3 group (0,255,255)  4 guild (127,255,40)  5 OOC (0,128,0)
//   6 auction (0,128,0)  7 shout (255,0,0)  36-45 chat channels 1-10 (125,75,175)  72 raid (0,200,200)
// A numbered channel (General, NewPlayers) takes slot 36: the log names the channel, not the slot it joined in.
// Main reads the file (main/chatColors.ts); a slot it lacks keeps the stock colour below.
//
// READABLE ON THE APP'S DARK BACKGROUND: the game draws on its own window, so a dark green OOC (0,128,0) is
// lifted here, keeping its hue, until it reads on the app's #121212 at a contrast of at least 4.5.

export type Rgb = readonly [number, number, number]

/** The client's colour slot per chip kind (a numbered channel is `channel`). */
export const CHAT_COLOR_SLOT: Record<string, number> = {
  say: 1,
  tell: 2,
  group: 3,
  guild: 4,
  ooc: 5,
  auction: 6,
  shout: 7,
  channel: 36,
  raid: 72
}

/** The client's stock colours for those slots (the values a fresh eqclient.ini carries). */
export const STOCK_CHAT_RGB: Record<number, Rgb> = {
  1: [255, 255, 255],
  2: [190, 40, 190],
  3: [0, 255, 255],
  4: [127, 255, 40],
  5: [0, 128, 0],
  6: [0, 128, 0],
  7: [255, 0, 0],
  36: [125, 75, 175],
  72: [0, 200, 200]
}

/** Every `User_<n>` triple a `[TextColors]` section holds, complete ones only, each part clamped to 0-255. */
export function parseTextColors(ini: string): Record<number, Rgb> {
  const parts = new Map<number, { r?: number; g?: number; b?: number }>()
  let inSection = false
  for (const raw of ini.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('[')) {
      inSection = line.toLowerCase() === '[textcolors]'
      continue
    }
    if (!inSection) continue
    const m = /^User_(\d+)_(Red|Green|Blue)\s*=\s*(-?\d+)/i.exec(line)
    if (m === null) continue
    const slot = Number(m[1])
    const value = Math.max(0, Math.min(255, Number(m[3])))
    const p = parts.get(slot) ?? {}
    const which = m[2].toLowerCase()
    if (which === 'red') p.r = value
    else if (which === 'green') p.g = value
    else p.b = value
    parts.set(slot, p)
  }
  const out: Record<number, Rgb> = {}
  for (const [slot, p] of parts) {
    if (p.r !== undefined && p.g !== undefined && p.b !== undefined) out[slot] = [p.r, p.g, p.b]
  }
  return out
}

/** The app's page background the colours must read on (theme.ts, dark). */
export const CHAT_BACKGROUND: Rgb = [0x12, 0x12, 0x12]

function channelLuminance(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b)
}

/** WCAG contrast of two colours, 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255]
  const max = Math.max(rr, gg, bb)
  const min = Math.min(rr, gg, bb)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4
  return [h / 6, s, l]
}

function hue(p: number, q: number, t: number): number {
  const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t
  if (tt < 1 / 6) return p + (q - p) * 6 * tt
  if (tt < 1 / 2) return q
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
  return p
}

function fromHsl(h: number, s: number, l: number): Rgb {
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [Math.round(hue(p, q, h + 1 / 3) * 255), Math.round(hue(p, q, h) * 255), Math.round(hue(p, q, h - 1 / 3) * 255)]
}

/** The colour, its hue kept, lightened until it reads on the background at `min` contrast (unchanged if it does). */
export function readableOn(c: Rgb, background: Rgb = CHAT_BACKGROUND, min = 4.5): Rgb {
  if (contrast(c, background) >= min) return c
  const [h, s, l] = toHsl(c)
  for (let step = l; step <= 1; step += 0.02) {
    const next = fromHsl(h, s, step)
    if (contrast(next, background) >= min) return next
  }
  return [255, 255, 255]
}

export function hex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/** The colour per chip kind (`tell`, `group`... and `channel`), from the player's INI where it says, else stock;
 *  each made readable on the dark page. `fromIni` true when at least one slot came from the player's file. */
export interface ChatColors {
  colors: Record<string, string>
  fromIni: boolean
}

export function chatColorsFrom(user: Record<number, Rgb> | null): ChatColors {
  const colors: Record<string, string> = {}
  let fromIni = false
  for (const [kind, slot] of Object.entries(CHAT_COLOR_SLOT)) {
    const own = user?.[slot]
    if (own !== undefined) fromIni = true
    colors[kind] = hex(readableOn(own ?? STOCK_CHAT_RGB[slot]))
  }
  return { colors, fromIni }
}

/** The stock colours, before main has answered (and when it cannot find the file). */
export const STOCK_CHAT_COLORS: ChatColors = chatColorsFrom(null)

/** A chip key's colour: `chan:<name>` takes the numbered-channel colour. */
export function chatKeyColor(colors: ChatColors, key: string): string {
  return colors.colors[key.startsWith('chan:') ? 'channel' : key] ?? colors.colors.channel
}
