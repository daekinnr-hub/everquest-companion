// components/DraftNumberField.tsx — A NUMBER BOX THAT DOES NOT RECOMPUTE ITS PAGE ON EVERY KEY.
//
// The Best in Slot board re-ranks every slot when its level, haste or margin changes; the boxes used
// to hand each keystroke straight to the board, so typing "45" ran the whole sheet twice and the
// caret lagged behind the keys (owner, 2026-12-13: "typing numbers into the haste field ... is SUPER
// SUPER SLOW"). This box keeps what is typed as its own text, and hands the value on once typing
// pauses (`delayMs`), or at once on Enter or when the box loses focus. A value the parser refuses
// (an empty box, a half-typed number) is never handed on; on blur the box shows the value in force.
// A box that may stand empty takes `number | null` and a parser that reads '' as null (LevelRange.tsx).

import { useEffect, useRef, useState, type JSX } from 'react'
import { TextField, type TextFieldProps } from '@mui/material'

const shown = (value: number | null): string => (value === null ? '' : String(value))

export interface DraftNumberFieldProps<V extends number | null = number> extends Omit<TextFieldProps, 'value' | 'onChange' | 'onBlur' | 'onKeyDown' | 'type'> {
  /** the value in force */
  value: V
  /** the typed text as a value, or undefined while it is not one (clamping goes here) */
  parse: (text: string) => V | undefined
  /** called with a parsed value that differs from `value` */
  onCommit: (value: V) => void
  /** quiet time before a typed value is handed on (default 400 ms) */
  delayMs?: number
}

export default function DraftNumberField<V extends number | null = number>({ value, parse, onCommit, delayMs = 400, ...rest }: DraftNumberFieldProps<V>): JSX.Element {
  const [text, setText] = useState(shown(value))
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // the latest props for the timer and the unmount flush, so neither hands on a stale value
  const latest = useRef({ value, parse, onCommit, text })
  latest.current = { value, parse, onCommit, text }

  const cancel = (): void => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
  }
  const flush = (): void => {
    cancel()
    const { value: inForce, parse: read, onCommit: commit, text: typed } = latest.current
    const next = read(typed)
    if (next !== undefined && next !== inForce) commit(next)
  }

  // the value changed from outside (a chip, a reset, another window): show it, unless a commit is pending
  useEffect(() => {
    if (timer.current === null) setText(shown(value))
  }, [value])
  // leaving the page mid-typing still keeps what was typed (through a ref: the unmount must see the last props)
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => () => flushRef.current(), [])

  return (
    <TextField
      {...rest}
      type="number"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        latest.current.text = e.target.value
        cancel()
        timer.current = setTimeout(flush, delayMs)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') flush()
      }}
      onBlur={() => {
        flush()
        const next = latest.current.parse(latest.current.text)
        setText(shown(next === undefined ? latest.current.value : next))
      }}
    />
  )
}
