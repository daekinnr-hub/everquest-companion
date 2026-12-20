// questOverlayRow — one step on the quest overlay (plan D30): its Done box, the step's verb line, the
// zone (Next sort only; Closest zone puts it in the group header), the item count, and the marks as
// ICONS in the player's legend colours (QuestMarkIcon, the same shapes as the tab). A step that lowers
// a faction or carries a danger wears the tab's loud stripe down its left (solid lowers, dashed
// danger). Hovering a row, while the overlay takes the mouse, opens a card that starts with what
// the step takes and gives ("Turn in: X → Reward: Y", have / need each: the step panel's focus block in
// one line), then the words behind the icons, what is missing, the quest it serves and the NPC's spot. No `title` anywhere (the overlay
// tooltip rule, tests/overlayTooltipPolicy.test.mts): the card is the hover, aria-labels the names.
// A step whose spot the quest data states ends in the Zone & loot overlay's map-marker button, which
// copies a `/waypoint` to it (questWayCopy.ts), drawn only while the overlay takes clicks. A step with words to say
// has a `/say` chip before it that copies the game command (questSayCopy.tsx); the card shows the whole command.
//
// MUI-FREE, plain divs and inline styles, like every file in this bundle.

import { type JSX, type ReactNode, useEffect, useRef, useState } from 'react'
import type { QuestMarkColors } from '@shared/quests/questLegend'
import { questMarkBadges, questMarkLines } from '@shared/quests/questMarks'
import type { QuestOverlayRow } from '@shared/quests/questOverlay'
import { questSpawnFirstLine, type QuestLack } from '@shared/quests/questReady'
import { QUEST_FACTION_NOTE_SHORT } from '@shared/quests/questFactionCon'
import { questOverlayAfterLine, questOverlayPlaceLine, questOverlayWarnLine, questOverlayLackTag, questOverlayRowReady, questOverlaySayLine, questOverlayShort, questOverlayStripe, questOverlayUnknownWord, type QuestOverlayViewRow } from '@shared/quests/questOverlayView'
import { QuestMarkIcon } from '../features/quests/QuestMarkIcons'
import { HoverCardLayer } from './hoverCardLayer'
import { ICONS, RowIcon } from './zoneLootIcons'
import { QuestSayButtons, QuestSayList, questSayListed, type QuestSayCopyState } from './questSayCopy'
import { questSayCommand, questSayTip } from '@shared/quests/questSay'
import { GOOD_BAD_STANDARD, goodBadVar } from '@shared/goodBad'
import { questRaidShort } from '@shared/quests/questRaidMark'
import { questZonesFull } from '@shared/quests/questZoneWords'
import { QUEST_WIKI_DELETED_MARK } from '@shared/quests/questWikiDeleted'

const DIM = 'rgba(255,255,255,0.5)'
const TEXT = '#f2f2f2'
const SHORT = '#f0b45a'
/** held but not on you ("In bank"): the app's caution yellow, which follows the colorblind look (owner 2026-12-08) */
const AWAY = goodBadVar('warn', GOOD_BAD_STANDARD.warn)
/** The Done box's size, the tab's 14 less a pixel for the narrow row. */
const BOX = 13

function MarkIcons({ row, m }: { row: QuestOverlayRow; m: QuestMarkColors }): JSX.Element | null {
  const badges = questMarkBadges(row.marks)
  if (badges.length === 0) return null
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
      {badges.map((b) => (
        <span key={b.kind} data-testid="quest-overlay-mark" data-mark={b.kind} data-need={b.need} data-quiet={b.quiet === true ? 'true' : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: 1, color: m[b.kind], fontSize: 9, opacity: b.quiet === true ? 0.45 : 1 }}>
          <QuestMarkIcon kind={b.kind} color={m[b.kind]} need={b.need} size={12} />
          {b.count > 1 && <span>{String(b.count)}</span>}
        </span>
      ))}
    </span>
  )
}

/** The card's first line, the step panel's focus block in one line (questFocus.ts): "Turn in: SoulFire (0 of
 *  1; from: Zimel's Blades) → Reward: Blessing of Nobility". Several inputs are ticked under "Turn in, 1 of 3
 *  in hand:"; an input still short reads in the short colour, one in hand dim. */
function FocusLine({ row }: { row: QuestOverlayViewRow }): JSX.Element | null {
  const f = row.focus
  if (f === undefined) return null
  const several = f.inputs.length > 1
  return (
    <div data-testid="quest-overlay-card-focus" style={{ lineHeight: 1.35, marginBottom: 3 }}>
      <b>{f.inHand === undefined ? `${f.inVerb}: ` : `${f.inVerb}, ${f.inHand}: `}</b>
      {f.inputs.length === 0 && <span style={{ color: DIM }}>nothing named</span>}
      {f.inputs.map((h, i) => (
        <span key={`h${String(i)}`} data-testid="quest-overlay-card-input" data-done={h.done ? 'true' : undefined} data-away={h.away} style={{ color: h.away !== undefined ? AWAY : h.done ? DIM : SHORT }}>
          {(i > 0 ? ', ' : '') + (several ? `${!h.done ? '○' : h.away === undefined ? '✓' : '▲'} ` : '') + h.label}
        </span>
      ))}
      {f.tail !== undefined && <span>{` ${f.tail}`}</span>}
      {f.outVerb !== undefined && f.outputs !== undefined && (
        <>
          <b>{` → ${f.outVerb}: `}</b>
          <span data-testid="quest-overlay-card-gives">{f.outputs.join(' + ')}</span>
        </>
      )}
      {f.spawns !== undefined && <div data-testid="quest-overlay-card-spawns">{f.spawns}</div>}
    </div>
  )
}

/** One lack on the card; a faction one carries the short note: the game's tier moves with race, deity, illusion (2026-12-04). */
function questOverlayLackLine(l: QuestLack): string {
  if (l.kind === 'spawn') return questSpawnFirstLine(l.label)
  if (l.kind === 'standing') return `${l.likely === true ? 'Likely' : l.unknown === true ? 'Cannot tell' : 'Missing'}: ${l.label} · ${QUEST_FACTION_NOTE_SHORT}`
  return l.unknown === true ? `Cannot tell: ${l.label}` : `Missing: ${l.label}`
}

/** The hover card: what the step takes and gives (its first line), the step, the marks in words (loud
 *  first), what is missing, the quest, the NPC's spot. */
function RowCard({ row, m, listed }: { row: QuestOverlayViewRow; m: QuestMarkColors; listed: boolean }): JSX.Element {
  const line: React.CSSProperties = { display: 'flex', gap: 5, alignItems: 'baseline', lineHeight: 1.35 }
  return (
    <div data-testid="quest-overlay-card" style={{ background: 'rgba(14,17,21,0.97)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 6, padding: '6px 8px', fontSize: 10.5, color: TEXT, maxWidth: 260 }}>
      <FocusLine row={row} />
      <div style={{ color: DIM, marginBottom: 3 }}>{row.verb}</div>
      {questMarkLines(row.marks).map((l, i) => (
        <div key={`m${String(i)}`} style={{ ...line, color: m[l.kind], opacity: l.quiet === true ? 0.55 : 1 }}>
          <QuestMarkIcon kind={l.kind} color={m[l.kind]} need={l.need} size={11} />
          <span>{l.words}</span>
        </div>
      ))}
      {row.lacks.map((l, i) => (
        <div key={`l${String(i)}`} data-testid={l.kind === 'spawn' ? 'quest-overlay-card-spawn-first' : undefined} style={{ ...line, color: l.unknown === true ? DIM : SHORT }}>
          {questOverlayLackLine(l)}
        </div>
      ))}
      {row.quests.length > 0 && <div style={{ ...line, color: DIM }}>{`${row.quests.length === 1 ? 'Quest' : 'Quests'}: ${row.quests.join(', ')}`}</div>}
      {row.gone === true && <div style={{ ...line, color: SHORT }}>{QUEST_WIKI_DELETED_MARK}</div>}
      {(listed ? [] : (row.says ?? [])).map((s, i) => (
        <div key={`s${String(i)}`} data-testid="quest-overlay-card-say" style={{ ...line, fontFamily: 'Consolas, "Cascadia Mono", monospace' }}>
          {questSayCommand(s)}
        </div>
      ))}
      {row.says !== undefined && <div style={{ ...line, color: DIM }}>{`${questSayTip(row.sayTo)}; the /say chip on the row copies it`}</div>}
      {row.npc !== undefined && <div style={{ ...line, color: DIM }}>{`NPC: ${row.npc}`}</div>}
      {row.zone !== undefined && <div data-testid="quest-overlay-card-zone" style={{ ...line, color: DIM }}>{`${row.zones === undefined ? 'Zone' : 'Zones'}: ${questZonesFull(row)}`}</div>}
      {row.for !== undefined && <div style={{ ...line, color: DIM }}>{`For: ${row.for}`}</div>}
      {row.togetherSize !== undefined && <div style={{ ...line, color: TOGETHER }}>{`Goes with the ${row.togetherSize === 2 ? 'other bracketed step' : `other ${String(row.togetherSize - 1)} bracketed steps`}: any order`}</div>}
    </div>
  )
}

/** The Done box: the tab's tick law (questDoneBox), written through the main window. */
function DoneBox({ row, onTick }: { row: QuestOverlayRow; onTick: (row: QuestOverlayRow) => void }): JSX.Element {
  const box = row.box
  if (box === null) return <span aria-hidden style={{ width: BOX, height: BOX, flexShrink: 0 }} />
  return (
    <input
      type="checkbox"
      data-testid="quest-overlay-done"
      data-key={row.key}
      aria-label={box.label}
      checked={box.checked}
      disabled={box.disabled}
      onChange={() => {
        onTick(row)
      }}
      style={{ width: BOX, height: BOX, margin: 0, flexShrink: 0, accentColor: '#5fbf72', cursor: box.disabled ? 'default' : 'pointer' }}
    />
  )
}

/** The bracket's colour: the overlay's quest gold, dimmed (it groups, it never warns). */
const TOGETHER = 'rgba(226,201,107,0.7)'

/** Focus: a bracket down the left of steps that can be done at the same time (Malkil: "a way to show
 *  which steps are concurrent with each other"); an empty edge of the same width on other rows. */
function TogetherBracket({ at }: { at: QuestOverlayViewRow['together'] }): JSX.Element {
  const edge = `2px solid ${TOGETHER}`
  return (
    <span
      aria-hidden
      data-testid={at === undefined ? undefined : 'quest-overlay-together'}
      style={{ alignSelf: 'stretch', width: 4, flexShrink: 0, marginTop: at === 'first' ? 3 : 0, marginBottom: at === 'last' ? 3 : 0, borderLeft: at === undefined ? 'none' : edge, borderTop: at === 'first' ? edge : 'none', borderBottom: at === 'last' ? edge : 'none' }}
    />
  )
}

export interface QuestOverlayRowProps {
  row: QuestOverlayViewRow
  index: number
  m: QuestMarkColors
  /** the second line under the verb: the zone (the Next sort), what the step is for (Closest zone, whose
   *  group header names the zone), or none */
  sub: 'zone' | 'for'
  /** the overlay takes the mouse: the hover card may open */
  interactive: boolean
  onTick: (row: QuestOverlayRow) => void
  /** Focus is on: leave room for the together bracket */
  focus?: boolean
  /** the tree's indent level (the Next sort); 0 or absent: none */
  level?: number
  /** drawn as context: a switch left the step out but a step under it shows */
  context?: boolean
  /** copy a waypoint to the row's spot (the map-marker button, on rows with a `way`) */
  onWay?: (row: QuestOverlayRow) => void
  /** the `/say` copy (the chips on rows with `says`) */
  say?: Pick<QuestSayCopyState, 'copied' | 'copy'>
  /** its place in the Next sort's numbered list (owner, 2026-12-05: the order, now the list is flat) */
  num?: number
  /** the step's words whole, never cut (the Next box) */
  whole?: boolean
}

/** "3": a row's place in its quest's list, before its Done box. */
function RowNumber({ num }: { num: number | undefined }): JSX.Element | null {
  if (num === undefined) return null
  return (
    <span data-testid="quest-overlay-num" style={{ width: 12, flexShrink: 0, textAlign: 'right', fontSize: 9, color: DIM, fontVariantNumeric: 'tabular-nums' }}>
      {String(num)}
    </span>
  )
}

/** px per tree level: at the overlay's 300 px an 11-level chain (1 + QUEST_TREE_MAX_LEVEL) still leaves the text its
 *  room: 77 px, where 7 levels at 9 px took 63. */
export const QUEST_OVERLAY_INDENT = 7

/** The tree's indent, with a thin guide line per level so the nesting reads at a glance. */
export function TreeIndent({ level }: { level: number }): JSX.Element | null {
  if (level <= 0) return null
  return (
    <span
      aria-hidden
      data-testid="quest-overlay-indent"
      data-level={level}
      style={{ alignSelf: 'stretch', width: level * QUEST_OVERLAY_INDENT, flexShrink: 0, backgroundImage: `repeating-linear-gradient(to right, transparent 0 4px, rgba(255,255,255,0.14) 4px 5px, transparent 5px ${String(QUEST_OVERLAY_INDENT)}px)` }}
    />
  )
}

const CLIP: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
/** Long step text: two lines, then an ellipsis; the hover card has it whole. */
export const TWO_LINES: React.CSSProperties = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- Chromium clamps lines only inside a vertical -webkit-box; the standard line-clamp does not apply on its own yet
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere'
}

/** The say lines the step's words do not show, whole and in order, as text (no tooltips on overlays; `listed`: they stand
 *  under it with a chip each instead): a wrong answer
 *  ends the talk (owner 2026-12-08, the Shaman Epic's lesser spirit). */
function SayLine({ row, listed }: { row: QuestOverlayRow; listed: boolean }): JSX.Element | null {
  const say = row.state === 'done' || listed ? '' : questOverlaySayLine(row)
  // a hand-in's follow-up: what to do before the say, visible (owner 2026-12-08, Bondl Felligan)
  const after = row.state === 'done' ? '' : questOverlayAfterLine(row)
  // the walkthrough's warnings, one short line in the danger colour (owner 2026-12-08, Ooglyn's wait spot)
  const warn = row.state === 'done' ? '' : questOverlayWarnLine(row)
  if (say === '' && after === '' && warn === '') return null
  return (
    <>
      {warn !== '' && (
        <span data-testid="quest-overlay-warn" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 9.5, color: AWAY, fontWeight: 600 }}>
          {warn}
        </span>
      )}
      {after !== '' && (
        <span data-testid="quest-overlay-after" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 9.5, color: TEXT }}>
          {after}
        </span>
      )}
      {say !== '' && (
        <span data-testid="quest-overlay-says" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 9.5, color: TEXT, fontFamily: 'Consolas, "Cascadia Mono", monospace' }}>
          {say}
        </span>
      )}
    </>
  )
}

/** The verb line, struck once ticked here, a little dim while something known is missing; the zone
 *  under it in small type (the Next sort; Closest zone names it in the group header), so neither
 *  is cut to make room for the other. */
/** "Raid target: Queen Velazul Di`zok": the wiki files the step's mob under Raid Encounters, as text (no tooltips on
 *  overlays, JOS-358; owner Q50 2026-12-08). */
function RaidLine({ row }: { row: QuestOverlayRow }): JSX.Element | null {
  const raid = row.state === 'done' ? '' : questRaidShort(row.raid)
  if (raid === '') return null
  return (
    <span data-testid="quest-overlay-raid" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 9.5, color: SHORT, fontWeight: 600 }}>
      {raid}
    </span>
  )
}

/** The line under the words: where (the Next sort), or how the item is got there when the words do not say and what the
 *  step is for (Closest zone, whose group header names the zone). */
function UnderVerb({ row, sub, whole }: { row: QuestOverlayRow; sub: 'zone' | 'for'; whole: boolean }): JSX.Element | null {
  const small = { fontSize: 9, color: DIM }
  if (sub === 'zone') return row.zone === undefined ? null : <span data-testid="quest-overlay-place" style={{ ...(whole ? {} : CLIP), ...small }}>{questOverlayPlaceLine(row)}</span>
  return (
    <>
      {row.at !== undefined && <span data-testid="quest-overlay-at" style={{ ...CLIP, ...small }}>{row.at}</span>}
      {row.for !== undefined && <span data-testid="quest-overlay-for" style={{ ...CLIP, ...small }}>{`for: ${row.for}`}</span>}
    </>
  )
}

function Verb({ row, sub, whole, says }: { row: QuestOverlayRow; sub: 'zone' | 'for'; whole: boolean; says: ReactNode }): JSX.Element {
  const done = row.state === 'done'
  const dim = !done && !questOverlayRowReady(row)
  // what a waiting step waits on, on its own small line (owner, 2026-12-05: a bare "lacks 1" said nothing)
  const tag = done ? '' : questOverlayLackTag(row)
  return (
    <span style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0, lineHeight: 1.25 }}>
      <span data-testid="quest-overlay-verb" style={{ ...(whole ? { whiteSpace: 'normal', overflowWrap: 'anywhere' } : TWO_LINES), fontSize: 11, color: done ? DIM : TEXT, opacity: dim ? 0.72 : 1, textDecoration: done ? 'line-through' : undefined }}>{row.verb}</span>
      <UnderVerb row={row} sub={sub} whole={whole} />
      <SayLine row={row} listed={says !== null} />
      {says}
      <RaidLine row={row} />
      {tag !== '' && (
        <span data-testid="quest-overlay-missing" style={{ ...CLIP, fontSize: 9, color: SHORT }}>
          {tag}
        </span>
      )}
    </span>
  )
}

/** The right end: the count, "1 of 3 in hand" on a step taking several things, what cannot be judged
 *  ("faction?", "coin?"; owner 2026-12-05: a bare "?" said nothing), the icons. What a waiting step waits on
 *  is under its words (`Verb`). */
function RowTail({ row, m }: { row: QuestOverlayRow; m: QuestMarkColors }): JSX.Element | null {
  if (row.state === 'done') return null
  const unknown = questOverlayUnknownWord(row)
  return (
    <>
      {row.count !== undefined && (
        <span data-testid="quest-overlay-count" style={{ flexShrink: 0, fontSize: 9.5, fontVariantNumeric: 'tabular-nums', color: row.short === true ? SHORT : m.held }}>
          {row.count}
        </span>
      )}
      {row.inHand !== undefined && (
        <span data-testid="quest-overlay-in-hand" style={{ flexShrink: 0, fontSize: 9.5, fontVariantNumeric: 'tabular-nums', color: row.fetch !== undefined ? AWAY : questOverlayShort({ inHand: row.inHand }) ? SHORT : m.held }}>
          {row.inHand}
        </span>
      )}
      {unknown !== '' && (
        <span data-testid="quest-overlay-unknown" aria-label="something it needs cannot be checked" style={{ flexShrink: 0, fontSize: 9, color: DIM }}>
          {unknown}
        </span>
      )}
      <MarkIcons row={row} m={m} />
    </>
  )
}

/** The loud stripe: dashed for a danger, solid for a faction lowered, else an empty edge of the same width. */
function stripeEdge(stripe: 'danger' | 'hurts' | null, m: QuestMarkColors): string {
  if (stripe === 'danger') return `3px dashed ${m.danger}`
  return stripe === 'hurts' ? `3px solid ${m.hurts}` : '3px solid transparent'
}

/** The row box: the alternating ground, the marked stripe, dimmed as context. */
function rowStyle(index: number, stripe: 'danger' | 'hurts' | null, m: QuestMarkColors, context: boolean): React.CSSProperties {
  return { display: 'flex', alignItems: 'center', gap: 5, padding: '2px 4px', minHeight: 18, overflow: 'hidden', opacity: context ? 0.5 : 1, background: index % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'transparent', borderLeft: stripeEdge(stripe, m) }
}

/** The map-marker button: the Zone & loot overlay's, same box, icon and words. Only on a row whose spot the
 *  data states, and only while the overlay takes clicks (a locked overlay is click-through: no dead
 *  button). Its click stops at the button, so it never ticks the row or opens anything. */
function WayButton({ row, interactive, onWay }: { row: QuestOverlayRow; interactive: boolean; onWay: ((row: QuestOverlayRow) => void) | undefined }): JSX.Element | null {
  if (!interactive || row.way === undefined || onWay === undefined) return null
  return (
    <span data-testid="quest-overlay-way" data-key={row.key} style={{ display: 'inline-flex', flexShrink: 0 }}>
      <RowIcon act="way" tone="plain" label={`Copy a waypoint to ${row.way.who}`} onClick={() => onWay(row)}>
        {ICONS.loc}
      </RowIcon>
    </span>
  )
}

function NotInGame({ row }: { row: QuestOverlayRow }): JSX.Element | null {
  if (row.gone !== true) return null
  return (
    <span data-testid="quest-overlay-not-in-game" style={{ flexShrink: 0, fontSize: 9, color: SHORT, opacity: 0.85 }}>
      not in game
    </span>
  )
}

/** The ready dot: everything the step needs is in hand; a yellow "get from bank" when an input is held but not on you. */
function ReadyDot({ row, m }: { row: QuestOverlayRow; m: QuestMarkColors }): JSX.Element | null {
  if (row.state !== 'ready') return null
  if (row.fetch !== undefined) {
    return (
      <span data-testid="quest-overlay-fetch" aria-label={row.fetch} style={{ color: AWAY, fontSize: 9, flexShrink: 0, whiteSpace: 'nowrap' }}>
        {`▲ ${row.fetch.split(' first')[0].toLowerCase()}`}
      </span>
    )
  }
  return (
    <span aria-label="ready" style={{ color: m.ready, fontSize: 9, flexShrink: 0 }}>
      ●
    </span>
  )
}

/** The mouse rests on a row this long before its card opens: crossing rows on the way to a button opens none. */
const CARD_WAIT_MS = 500

/** The row's hover card: the element it stands by while open, and the two ways in and out. */
function useRowCard(): { anchor: HTMLElement | null; enter: (el: HTMLElement) => void; leave: () => void } {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const leave = (): void => {
    clearTimeout(timer.current)
    setAnchor(null)
  }
  const enter = (el: HTMLElement): void => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setAnchor(el), CARD_WAIT_MS)
  }
  return { anchor, enter, leave }
}

type SaySeam = Pick<QuestSayCopyState, 'copied' | 'copy'> | undefined

/** The lines to say under the step's words, or null. THE CARD GOES WHILE THE MOUSE IS ON SOMETHING TO PRESS (`leave`), here
 *  and on the row's end: on a small overlay it stands over the row (owner, 2026-12-16: "i can't click on the say commands
 *  because the popup is in the way"). */
function sayList(row: QuestOverlayRow, interactive: boolean, say: SaySeam, leave: () => void): JSX.Element | null {
  if (say === undefined || !questSayListed(row, interactive, say)) return null
  return (
    <span onMouseEnter={leave} style={{ display: 'block', minWidth: 0 }}>
      <QuestSayList row={row} say={say} />
    </span>
  )
}

/** What the row's end can copy: its one line to say, its spot. */
function RowActs({ row, interactive, say, onWay, leave }: Pick<QuestOverlayRowProps, 'row' | 'interactive' | 'say' | 'onWay'> & { leave: () => void }): JSX.Element {
  return (
    <span onMouseEnter={leave} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
      <QuestSayButtons row={row} interactive={interactive} say={say} />
      <WayButton row={row} interactive={interactive} onWay={onWay} />
    </span>
  )
}

export function QuestOverlayRowLine({ row, index, m, sub, interactive, onTick, focus = false, level = 0, context = false, onWay, say, num, whole = false }: QuestOverlayRowProps): JSX.Element {
  const { anchor, enter, leave } = useRowCard()
  const stripe = questOverlayStripe(row.marks)
  const says = sayList(row, interactive, say, leave)
  return (
    <div
      data-testid="quest-overlay-row"
      data-key={row.key}
      data-state={row.state}
      data-stripe={stripe ?? ''}
      data-together={row.together ?? ''}
      data-level={level}
      data-zone={row.zone ?? ''}
      data-context={context ? 'true' : undefined}
      onMouseEnter={interactive ? (e) => enter(e.currentTarget) : undefined}
      onMouseLeave={interactive ? leave : undefined}
      style={rowStyle(index, stripe, m, context)}
    >
      <TreeIndent level={level} />
      {focus && <TogetherBracket at={row.together} />}
      <RowNumber num={num} />
      <DoneBox row={row} onTick={onTick} />
      <ReadyDot row={row} m={m} />
      <Verb row={row} sub={sub} whole={whole} says={says} />
      <NotInGame row={row} />
      <RowTail row={row} m={m} />
      <RowActs row={row} interactive={interactive} say={say} onWay={onWay} leave={leave} />
      {anchor !== null && (
        <HoverCardLayer anchor={anchor} onDismiss={leave}>
          <RowCard row={row} m={m} listed={says !== null} />
        </HoverCardLayer>
      )}
    </div>
  )
}
