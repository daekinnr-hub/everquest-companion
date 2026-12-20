// lib/GameCommand.tsx: THE look of a game command in running text (owner, 2026-12-05: "The /who
// should be somehow different so they can easily see it's a command in all the text"). A small
// monospace chip on the app's one tag chip (TagChip), so a command reads as a thing to type, not as
// prose. A click copies it (copyText: the main-process clipboard) to paste into the game's chat; the
// hover says so, and says "Copied" for a moment after, the CopyButton idiom (no toast).
//
// Three sizes, one look:
//   - `inline` (default): the 18 px tag, in a sentence ("Type /loc in game ...").
//   - `loud`: MUI's small chip (24 px), bold: the command a card is about (OutputFileLine's full line).
//   - `quiet`: caption-sized and in the disabled grey, so a quiet OutputFileLine stays no louder than
//     the stamps beside it (JOS-268; `sky-inventory-autoload` measures it) while still reading as a
//     command.
// `tip` replaces the hover's first sentence (the quiet line's why-clause lives there). `label` shows shorter words on
// the chip (a quest step's `/say`, QuestSayCommands.tsx) while the click still copies the whole command.
//
// Every player-facing instruction to type a command uses it (rolled out 2026-12-05, "in all the
// text"). Left as words on purpose: a command inside a hover's text (a chip cannot sit in a tooltip
// string) and a mention of where data came from ("from your last /outputfile inventory").
//
// NOT ON OVERLAYS: overlays carry no tooltip (JOS-358, `overlayTooltipPolicy.test.mts`), and this
// chip's hover is half of it, so overlay text keeps its plain words.

import { useEffect, useState, type JSX } from 'react'
import type { SxProps, Theme } from '@mui/material/styles'
import { copyText } from './clipboard'
import { TagChip } from './TagChip'
import { Tooltip } from './Tooltip'

export type GameCommandSize = 'inline' | 'loud' | 'quiet'

const SIZE_SX: Record<GameCommandSize, SxProps<Theme>> = {
  inline: {},
  loud: { '& .MuiChip-label': { fontWeight: 700 } },
  quiet: { '&, & .MuiChip-label': { fontSize: '0.75rem' } }
}

export interface GameCommandProps {
  /** the command as the player types it, verbatim */
  cmd: string
  size?: GameCommandSize
  /** the hover's first sentence; "Type this in game." when absent */
  tip?: string
  testId?: string
  /** the chip's words when the command is too long to show in a row (a quest step's `/say ...`); the hover then
   *  names the whole command. The command itself when absent. */
  label?: string
}

export function GameCommand({ cmd, size = 'inline', tip, testId = 'game-command', label }: GameCommandProps): JSX.Element {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(t)
  }, [done])
  const idle = size === 'quiet' ? 'text.disabled' : 'text.primary'
  return (
    <Tooltip title={done ? 'Copied' : `${tip ?? 'Type this in game'}. Click to copy it.`}>
      <TagChip
        component="span"
        size={size === 'loud' ? 'clickable' : 'tag'}
        variant="outlined"
        color={done ? 'success' : 'default'}
        label={label ?? cmd}
        data-testid={testId}
        onClick={() => void copyText(cmd).then(setDone)}
        sx={[
          { mx: 0.25, verticalAlign: 'baseline', flexShrink: 0, color: done ? undefined : idle, '& .MuiChip-label': { fontFamily: 'monospace' } },
          SIZE_SX[size]
        ] as SxProps<Theme>}
      />
    </Tooltip>
  )
}

/**
 * A sentence kept as a plain string (a registry's step, a helper's note) with each exact occurrence
 * of the given commands drawn as the chip, so the words stay where they are owned and only the
 * command changes look. Only whole, listed commands: no guessing at what looks like one.
 */
export function CommandText({ text, cmds, size }: { text: string; cmds: readonly string[]; size?: GameCommandSize }): JSX.Element {
  const out: (string | JSX.Element)[] = []
  let rest = text
  while (rest !== '') {
    const hit = nextCommand(rest, cmds)
    if (hit === null) {
      out.push(rest)
      break
    }
    if (hit.at > 0) out.push(rest.slice(0, hit.at))
    out.push(<GameCommand key={out.length} cmd={hit.cmd} size={size} />)
    rest = rest.slice(hit.at + hit.cmd.length)
  }
  return <>{out}</>
}

/** The first listed command in `text` (the longest where two start at one place), or null. */
function nextCommand(text: string, cmds: readonly string[]): { at: number; cmd: string } | null {
  let best: { at: number; cmd: string } | null = null
  for (const cmd of cmds) {
    const at = cmd === '' ? -1 : text.indexOf(cmd)
    if (at !== -1 && (best === null || at < best.at || (at === best.at && cmd.length > best.cmd.length))) best = { at, cmd }
  }
  return best
}
