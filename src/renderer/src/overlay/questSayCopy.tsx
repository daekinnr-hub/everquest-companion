// questSayCopy — the quest overlay's `/say` copy (owner, 2026-12-08, on 'Talk to Brother Balatin (say "I follow the
// brotherhood of the Lost Circle.")': "give me a copy command for the text to say"). A row whose step has words to say
// ends in a small `/say` chip per say line; a click puts `/say <the words>` on the clipboard (shared/quests/questSay.ts,
// the one builder; main's clipboard, `eqOverlay.writeClipboard`, as the waypoint copy does) and leaves the green note at
// the foot (CopyNote.tsx) naming whom to target first, since /say reaches only the targeted NPC. The chip itself reads
// "copied" for a moment.
//
// A STEP WITH SEVERAL LINES lists them under its words, each with its own chip before it (`QuestSayList`; owner, 2026-12-16,
// "this overlay is all messed up": Reyia Beslin's ten chips stood side by side at the row's end and left the step's words a
// column one letter wide). The row's end takes one chip, never more.
//
// Like the waypoint button: drawn only while the overlay takes clicks (a locked overlay is click-through, so no dead
// button), its click stops at the chip (never ticks the row), no `title` (the overlay tooltip rule; the aria-label names
// it, the row's hover card shows the whole command). MUI-free, like every file in this bundle.

import { type JSX, useEffect, useRef, useState } from 'react'
import type { QuestOverlayRow } from '../../../shared/quests/questOverlay'
import { questSayCommand, questSayTip } from '../../../shared/quests/questSay'
import { COPY_NOTE_MS } from './CopyNote'

/** The note after a say copy: what went on the clipboard, then whom to target. */
export function questSayNote(ok: boolean, command: string, npc: string | undefined): string {
  return ok ? `Copied ${command}${/[.!?]$/.test(command) ? '' : '.'} ${questSayTip(npc)}.` : `The clipboard refused: ${command}`
}

export interface QuestSayCopyState {
  note: string | null
  /** `<row key>|<line index>` of the chip copied last, while its note lasts */
  copied: string | null
  copy: (row: QuestOverlayRow, i: number) => void
}

/** The copy click and the note it leaves for COPY_NOTE_MS. */
export function useQuestSayCopy(): QuestSayCopyState {
  const [shown, setShown] = useState<{ note: string; copied: string | null } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current)
    },
    []
  )
  const copy = (row: QuestOverlayRow, i: number): void => {
    const say = row.says?.[i]
    if (say === undefined) return
    const command = questSayCommand(say)
    void window.eqOverlay.writeClipboard(command).then((ok) => {
      setShown({ note: questSayNote(ok, command, row.sayTo), copied: ok ? `${row.key}|${String(i)}` : null })
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = setTimeout(() => setShown(null), COPY_NOTE_MS)
    })
  }
  return { note: shown?.note ?? null, copied: shown?.copied ?? null, copy }
}

const CHIP: React.CSSProperties = {
  flexShrink: 0,
  alignSelf: 'center',
  height: 16,
  padding: '0 4px',
  borderRadius: 3,
  border: '1px solid rgba(255,255,255,0.22)',
  background: 'transparent',
  color: 'rgba(255,255,255,0.7)',
  fontFamily: 'Consolas, "Cascadia Mono", monospace',
  fontSize: 9.5,
  lineHeight: '14px',
  cursor: 'pointer',
  whiteSpace: 'nowrap'
}
const DONE = '#7fd18b'
/** Lines a step shows before "N more": a long talk must not push the next steps off a small overlay. */
export const QUEST_SAY_LINES = 4

type SayCopy = Pick<QuestSayCopyState, 'copied' | 'copy'>

function SayChip({ row, i, line, say }: { row: QuestOverlayRow; i: number; line: string; say: SayCopy }): JSX.Element {
  const done = say.copied === `${row.key}|${String(i)}`
  return (
    <button
      type="button"
      data-act="say"
      aria-label={`Copy ${questSayCommand(line)}. ${questSayTip(row.sayTo)}`}
      onClick={(e) => {
        e.stopPropagation()
        say.copy(row, i)
      }}
      style={done ? { ...CHIP, color: DONE, borderColor: DONE } : CHIP}
    >
      {done ? 'copied' : '/say'}
    </button>
  )
}

/** Does the row list its lines under its words: several to say, on an overlay that takes clicks. */
export const questSayListed = (row: QuestOverlayRow, interactive: boolean, say: SayCopy | undefined): boolean => interactive && say !== undefined && row.state !== 'done' && (row.says?.length ?? 0) > 1

/** Several lines to say, in the order the NPC wants them: each on its own line, its chip first, then the words whole. */
export function QuestSayList({ row, say }: { row: QuestOverlayRow; say: SayCopy }): JSX.Element {
  const [all, setAll] = useState(false)
  const lines = row.says ?? []
  // One line over the limit is drawn rather than counted: "1 more" takes the same room.
  const cut = !all && lines.length > QUEST_SAY_LINES + 1
  const shown = cut ? lines.slice(0, QUEST_SAY_LINES) : lines
  return (
    <span data-testid="quest-overlay-say-list" data-key={row.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, marginTop: 2, minWidth: 0 }}>
      {shown.map((line, i) => (
        <span key={`${String(i)}:${line}`} data-testid="quest-overlay-say-line" style={{ display: 'flex', gap: 5, alignItems: 'center', minWidth: 0 }}>
          <SayChip row={row} i={i} line={line} say={say} />
          <span style={{ flex: '1 1 0', minWidth: 0, whiteSpace: 'normal', fontSize: 9.5 }}>{line}</span>
        </span>
      ))}
      {lines.length > QUEST_SAY_LINES + 1 && (
        <button
          type="button"
          data-testid="quest-overlay-say-more"
          onClick={(e) => {
            e.stopPropagation()
            setAll(!all)
          }}
          style={{ ...CHIP, alignSelf: 'flex-start' }}
        >
          {cut ? `${String(lines.length - QUEST_SAY_LINES)} more` : 'fewer'}
        </button>
      )}
    </span>
  )
}

/** The row's one `/say` chip; none on a locked overlay, a step with nothing to say, or one that lists its lines (`QuestSayList`). */
export function QuestSayButtons({ row, interactive, say }: { row: QuestOverlayRow; interactive: boolean; say: SayCopy | undefined }): JSX.Element | null {
  const lines = row.says ?? []
  if (!interactive || say === undefined || lines.length === 0 || questSayListed(row, interactive, say)) return null
  return (
    <span data-testid="quest-overlay-say" data-key={row.key} style={{ display: 'inline-flex', flexShrink: 0 }}>
      <SayChip row={row} i={0} line={lines[0]} say={say} />
    </span>
  )
}
