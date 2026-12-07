// chatColors.ts — the Chat tab's channel colours, read from the game's own settings (owner, 2026-12-06: "their
// actual in game colors if it's in their INI"). `eqclient.ini` in the game folder (beside the Logs folder, as
// gameMapWatch.ts finds it), section `[TextColors]`; shared/chatColors.ts maps the slots and lifts dark colours
// for the app's background. READ ONLY: the file is the game's, never written here.
//
// Cached by the file's modification time, so a colour the player changes in game shows on the next ask, and
// the file is read at most once per change. No character log, or no file: the stock colours.

import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { resolveActiveCharacter } from './log/config'
import { chatColorsFrom, parseTextColors, STOCK_CHAT_COLORS, type ChatColors } from '../shared/chatColors'

const FILE = 'eqclient.ini'

let cached: { path: string; mtimeMs: number; colors: ChatColors } | null = null

/** The game's chat colours, or the stock ones. Never throws. */
export async function chatColors(): Promise<ChatColors> {
  const character = resolveActiveCharacter()
  if (character === null) return STOCK_CHAT_COLORS
  const path = join(dirname(dirname(character.logPath)), FILE)
  try {
    const info = await stat(path)
    if (cached !== null && cached.path === path && cached.mtimeMs === info.mtimeMs) return cached.colors
    const colors = chatColorsFrom(parseTextColors(await readFile(path, 'utf8')))
    cached = { path, mtimeMs: info.mtimeMs, colors }
    return colors
  } catch {
    return STOCK_CHAT_COLORS
  }
}
