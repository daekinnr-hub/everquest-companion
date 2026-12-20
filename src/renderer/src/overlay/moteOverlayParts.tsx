// moteOverlayParts — the mote calculator overlay's controls, drawn while it is unpinned (MoteOverlay.tsx): the kind, the
// two levels and the bar, and the list Read screen found. MUI-free.

import type { JSX, ReactNode } from 'react'
import { ITEM_MERGE_MAX_TIER } from '@shared/itemStats'
import { BEYOND_LEVEL } from '@shared/moteCalc'
import { barMax, settleMoteCalc, withKind, type MoteCalcState } from '@shared/moteCalcState'
import { MOTE_KINDS } from '@shared/moteCalcText'
import { moteScreenLine, moteScreenSays, type MoteScreenReply } from '@shared/moteScreen'
import { setMoteCalc } from '../features/loot/motes/moteStore'
import type { MoteScreen } from '../features/loot/motes/useMoteScreen'

const DIM = 'rgba(255,255,255,0.6)'
const LINE = '1px solid rgba(255,255,255,0.14)'

interface TextButtonProps {
  children: ReactNode
  onClick: () => void
  /** lit: the choice in force, or the window's one action */
  on?: boolean
  /** an aria-pressed choice */
  pressed?: boolean
  wide?: boolean
  disabled?: boolean
  label?: string
  testId?: string
}

/** The window's button: 24 px tall, lit in the overlay's gold when on. */
export function TextButton({ children, onClick, on = false, pressed, wide = false, disabled = false, label, testId }: TextButtonProps): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      data-testid={testId}
      style={{
        minHeight: 24,
        minWidth: 26,
        padding: '2px 9px',
        width: wide ? '100%' : undefined,
        marginBottom: wide ? 6 : 0,
        background: on ? 'rgba(217,178,95,0.22)' : 'rgba(255,255,255,0.07)',
        border: on ? '1px solid rgba(217,178,95,0.55)' : LINE,
        borderRadius: 6,
        color: 'inherit',
        opacity: disabled ? 0.45 : 1,
        fontFamily: 'inherit',
        fontSize: 12,
        cursor: disabled ? 'default' : 'pointer'
      }}
    >
      {children}
    </button>
  )
}

const patch = (p: Partial<MoteCalcState>): void => setMoteCalc((s) => settleMoteCalc({ ...s, ...p }))

/** One level between − and +. */
function Stepper({ name, value, from, to, onStep }: { name: 'Now' | 'Want'; value: number; from: number; to: number; onStep: (n: number) => void }): JSX.Element {
  const id = `mote-overlay-${name.toLowerCase()}`
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
      <TextButton onClick={() => onStep(value - 1)} disabled={value <= from} label={`${name}, one lower`} testId={`${id}-down`}>
        −
      </TextButton>
      <b data-testid={id} style={{ minWidth: 32, textAlign: 'center', fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>{`+${String(value)}`}</b>
      <TextButton onClick={() => onStep(value + 1)} disabled={value >= to} label={`${name}, one higher`} testId={`${id}-up`}>
        +
      </TextButton>
    </span>
  )
}

/** The bar's points. The box shows a digit at a time as typed; an empty box is 0. */
function Progress({ s, max }: { s: MoteCalcState; max: number }): JSX.Element {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginBottom: 6 }}>
      Progress
      <input
        type="text"
        inputMode="numeric"
        data-testid="mote-overlay-progress"
        value={s.x === 0 ? '' : String(s.x)}
        placeholder="0"
        onChange={(e) => patch({ x: Number(e.target.value.replace(/\D/g, '')) })}
        style={{ width: 56, padding: '3px 6px', background: 'rgba(0,0,0,0.35)', border: LINE, borderRadius: 4, color: 'inherit', fontFamily: 'inherit', fontSize: 12 }}
      />
      {`/ ${(max + 1).toLocaleString('en-US')}`}
    </label>
  )
}

export function MoteControls({ s }: { s: MoteCalcState }): JSX.Element {
  const max = barMax(s.kind, s.cur)
  return (
    <>
      <div style={{ display: 'flex', gap: 5, marginBottom: 6 }} role="group" aria-label="What to upgrade">
        {MOTE_KINDS.map((k) => (
          <TextButton key={k.kind} on={s.kind === k.kind} pressed={s.kind === k.kind} onClick={() => setMoteCalc((now) => withKind(now, k.kind))} testId={`mote-overlay-kind-${k.kind}`}>
            {k.label}
          </TextButton>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <Stepper name="Now" value={s.cur} from={0} to={ITEM_MERGE_MAX_TIER} onStep={(cur) => patch({ cur, x: 0 })} />
        <span style={{ fontSize: 12, color: DIM }}>to</span>
        <Stepper name="Want" value={s.want} from={s.cur + 1} to={BEYOND_LEVEL} onStep={(want) => patch({ want })} />
      </div>
      {max > 0 && <Progress s={s} max={max} />}
    </>
  )
}

/** What Read screen found: a row fills the calculator. */
export function MoteFound({ found, screen }: { found: MoteScreenReply; screen: MoteScreen }): JSX.Element {
  return (
    <div data-testid="mote-overlay-found">
      <div role="status" style={{ fontSize: 12, marginBottom: 6 }}>
        {moteScreenSays(found)}
      </div>
      {found.items.map((i) => (
        <TextButton key={`${i.name}|${String(i.tier)}|${String(i.fraction)}`} wide disabled={i.fixed === true} onClick={() => screen.pick(i)} testId="mote-overlay-found-item">
          <span style={{ display: 'block', fontWeight: 600, color: '#5fe08a' }}>{i.name}</span>
          <span style={{ display: 'block', fontSize: 11, color: DIM }}>{moteScreenLine(i)}</span>
        </TextButton>
      ))}
      <TextButton onClick={screen.close} testId="mote-overlay-found-close">
        Back
      </TextButton>
    </div>
  )
}
