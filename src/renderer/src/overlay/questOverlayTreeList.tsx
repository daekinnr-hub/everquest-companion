// questOverlayTreeList — the Quests overlay's "Next" sort (owner, 2026-12-02: "I meant a tree view list,
// with indented substeps"; then, on the first tree: "Ready should HIDE quests that are not doable" and
// "This tree view makes me feel like I need to do 3 things before I can do the 500 platinum turn-in").
// It draws the lines shared/quests/questOverlayTree.ts worked out, in doing order: the ONE Next step in a gold
// box at the top (owner, 2026-12-05: "is it obvious what i need to do next from this?"), a header per planned
// quest (its done count, how many steps Ready holds back; a click folds it, remembered), its steps numbered
// with what you do first at the top and the final hand-in last, flat, and a quiet "→ then: <that step>" only
// where the step a run leads to is not drawn. With Ready off the not-ready steps show in place, dimmed.
//
// MUI-FREE, plain divs and inline styles, like every file in this bundle. No `title` (the overlay
// tooltip rule): rows keep their hover card, headers their aria-labels.

import type { JSX } from 'react'
import type { QuestMarkColors } from '@shared/quests/questLegend'
import type { QuestOverlayRow } from '@shared/quests/questOverlay'
import type { QuestOverlayNext, QuestOverlayTreeLine } from '@shared/quests/questOverlayTree'
import { QuestOverlayRowLine, TreeIndent, TWO_LINES } from './questOverlayRow'
import type { QuestSayCopyState } from './questSayCopy'

type QuestSaySeam = Pick<QuestSayCopyState, 'copied' | 'copy'>

const DIM = 'rgba(255,255,255,0.5)'
const ACCENT = '#e2c96b'

/** The header's "N not ready": its own target, apart from the fold (owner, 2026-12-02): a click shows
 *  this quest's held-back steps in place, dimmed; again hides them. Only while the overlay takes clicks. */
function NotReadyButton({ line, onReveal, interactive }: { line: QuestOverlayTreeLine; onReveal: (page: string) => void; interactive: boolean }): JSX.Element {
  const t = line.tree
  const open = line.revealed === true
  const n = String(line.notReady ?? 0)
  return (
    <button
      type="button"
      data-testid="quest-overlay-quest-not-ready"
      data-revealed={open ? 'true' : 'false'}
      aria-pressed={open}
      aria-label={open ? `Hide the ${n} steps of ${t.verb ?? t.quest} that are not ready` : `Show the ${n} steps of ${t.verb ?? t.quest} that are not ready`}
      disabled={!interactive}
      onClick={() => onReveal(t.quest)}
      style={{ flexShrink: 0, font: 'inherit', fontSize: 10, fontStyle: 'italic', color: open ? ACCENT : DIM, background: 'transparent', border: 'none', borderBottom: interactive ? `1px dotted ${open ? ACCENT : DIM}` : 'none', padding: '0 2px', cursor: interactive ? 'pointer' : 'default' }}
    >
      {open ? `${n} not ready: hide` : `${n} not ready`}
    </button>
  )
}

function QuestHeader({ line, onToggle, onReveal, interactive }: { line: QuestOverlayTreeLine; onToggle: (page: string) => void; onReveal: (page: string) => void; interactive: boolean }): JSX.Element {
  const t = line.tree
  const folded = line.collapsed === true
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(226,201,107,0.08)', borderTop: '1px solid rgba(226,201,107,0.25)', padding: '0 4px 0 0' }}>
      <button
        type="button"
        data-testid="quest-overlay-quest"
        data-quest={t.quest}
        data-collapsed={folded ? 'true' : 'false'}
        aria-expanded={!folded}
        aria-label={`${t.verb ?? t.quest}: ${folded ? 'show its steps' : 'fold its steps'}`}
        disabled={!interactive}
        onClick={() => onToggle(t.quest)}
        style={{ display: 'flex', alignItems: 'center', gap: 4, flexGrow: 1, minWidth: 0, font: 'inherit', fontSize: 10, fontWeight: 700, color: ACCENT, background: 'transparent', border: 'none', padding: '3px 4px', textAlign: 'left', cursor: interactive ? 'pointer' : 'default' }}
      >
        <span aria-hidden style={{ width: 9, flexShrink: 0 }}>{folded ? '▸' : '▾'}</span>
        <span style={{ ...TWO_LINES, flexGrow: 1, minWidth: 0 }}>{t.verb ?? t.quest}</span>
      </button>
      {line.notReady !== undefined && <NotReadyButton line={line} onReveal={onReveal} interactive={interactive} />}
      {t.total !== undefined && <span style={{ flexShrink: 0, fontSize: 10, color: DIM, fontVariantNumeric: 'tabular-nums' }}>{`${String(t.done ?? 0)}/${String(t.total)}`}</span>}
    </div>
  )
}

/** A "(shown above)" repeat: a step another quest of the plan already lists. */
function RepeatLine({ line }: { line: QuestOverlayTreeLine }): JSX.Element {
  const t = line.tree
  return (
    <div data-testid="quest-overlay-repeat" data-key={t.key} data-level={line.level} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '2px 4px', minHeight: 16, fontSize: 10.5, color: DIM, opacity: 0.8 }}>
      <TreeIndent level={line.level} />
      <span aria-hidden style={{ width: 13, flexShrink: 0, textAlign: 'center' }}>↑</span>
      <span style={{ ...TWO_LINES, minWidth: 0 }}>{`${t.verb ?? t.key} (shown above)`}</span>
    </div>
  )
}

/** The one step to do now, highlighted at the top (owner, 2026-12-05: "is it obvious what i need to do next from
 *  this?"): the same row line as the list (Done box, words, zone, what is in hand, icons, waypoint), its note on
 *  its face (no hover needed), and what it leads to when that step is not drawn below. */
function NextBox({ next, m, interactive, onTick, onWay, say }: { next: QuestOverlayNext; m: QuestMarkColors; interactive: boolean; onTick: (row: QuestOverlayRow) => void; onWay?: (row: QuestOverlayRow) => void; say?: QuestSaySeam }): JSX.Element {
  const note = next.row.marks.note
  const sub: React.CSSProperties = { fontSize: 9.5, lineHeight: 1.35, color: DIM, padding: '0 6px 3px 22px' }
  return (
    <div data-testid="quest-overlay-next" data-key={next.row.key} style={{ margin: '3px 0 5px', border: `1px solid ${ACCENT}99`, borderRadius: 4, background: 'rgba(226,201,107,0.1)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '2px 6px 0', fontSize: 9, fontWeight: 700, letterSpacing: 0.6, color: ACCENT }}>
        <span>NEXT</span>
        {next.quest !== undefined && <span style={{ ...TWO_LINES, minWidth: 0, fontWeight: 400, letterSpacing: 0, color: DIM }}>{next.quest}</span>}
      </div>
      <QuestOverlayRowLine row={next.row} index={1} m={m} sub="zone" interactive={interactive} onTick={onTick} onWay={onWay} say={say} whole />
      {note !== undefined && (
        <div data-testid="quest-overlay-next-note" style={{ ...sub, ...TWO_LINES, WebkitLineClamp: 3 }}>
          {note}
        </div>
      )}
      {next.then !== undefined && (
        <div data-testid="quest-overlay-next-then" style={{ ...sub, ...TWO_LINES }}>
          {`then: ${next.then}`}
        </div>
      )}
    </div>
  )
}

/** "→ then: Talk to Dason Goldblade": what the rows above lead to, when that step is not drawn. */
function ThenLine({ line }: { line: QuestOverlayTreeLine }): JSX.Element {
  return (
    <div data-testid="quest-overlay-then" data-key={line.tree.key} data-level={line.level} style={{ display: 'flex', alignItems: 'baseline', gap: 5, padding: '1px 4px 4px', fontSize: 9.5, lineHeight: 1.4, color: DIM }}>
      <TreeIndent level={line.level} />
      <span style={{ ...TWO_LINES, minWidth: 0, paddingLeft: 18 }}>{`→ then: ${line.then ?? ''}`}</span>
    </div>
  )
}

export interface QuestTreeListProps {
  lines: readonly QuestOverlayTreeLine[]
  /** the one step to do now, drawn above the quests */
  next?: QuestOverlayNext
  m: QuestMarkColors
  interactive: boolean
  onTick: (row: QuestOverlayRow) => void
  onToggleQuest: (page: string) => void
  /** the header's "N not ready": show or hide that quest's held-back steps */
  onRevealQuest: (page: string) => void
  /** a row's map-marker button: copy a waypoint to its spot */
  onWay?: (row: QuestOverlayRow) => void
  /** a row's `/say` chips: copy the words to say */
  say?: QuestSaySeam
}

export function QuestTreeList({ lines, next, m, interactive, onTick, onToggleQuest, onRevealQuest, onWay, say }: QuestTreeListProps): JSX.Element {
  let stripe = 0
  // Keys by what a line IS, not where it sits: a line put in or taken out above (a tick, a fold) must not
  // re-mount every row below it (owner, 2026-12-03: rows seemed to flicker one after another). A line that
  // repeats (a "then" after two runs) takes its occurrence.
  const seen = new Map<string, number>()
  return (
    <div data-testid="quest-overlay-tree">
      {next !== undefined && <NextBox key={`next:${next.row.key}`} next={next} m={m} interactive={interactive} onTick={onTick} onWay={onWay} say={say} />}
      {lines.map((l) => {
        const base = `${l.kind}:${l.tree.key}`
        const n = seen.get(base) ?? 0
        seen.set(base, n + 1)
        const id = `${base}:${String(n)}`
        if (l.kind === 'quest') return <QuestHeader key={id} line={l} onToggle={onToggleQuest} onReveal={onRevealQuest} interactive={interactive} />
        if (l.kind === 'then') return <ThenLine key={id} line={l} />
        if (l.row === undefined || l.kind === 'repeat') return <RepeatLine key={id} line={l} />
        return <QuestOverlayRowLine key={id} row={l.row} index={stripe++} m={m} sub="zone" interactive={interactive} onTick={onTick} level={l.level} onWay={onWay} say={say} num={l.num} />
      })}
    </div>
  )
}
