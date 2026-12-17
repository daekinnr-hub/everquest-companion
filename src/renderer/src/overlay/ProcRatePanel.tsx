import { useRef, useState } from 'react'
import type { ProcsView } from '@shared/combat'
import type { CharacterSnap } from '@shared/types'
import { meleeProcRates, spellBladeRate } from '@shared/meleeProcRates'
import { fmtDur } from '../features/combat/copyTable'
import { useOverlayModule } from './useOverlayModule'

const NO_CHARACTER: CharacterSnap = { character: null }
const CHOOSE_SPELL = 'Choose a spell'
const fmtPpm = (value: number | null): string => value === null ? '—' : value.toFixed(1)
const countFormat = new Intl.NumberFormat()

function readSpell(key: string | null): string {
  try { return (key && localStorage.getItem(key))?.trim() ?? '' } catch { return '' }
}

function SpellPicker({ spell, choices, onPick }: { spell: string; choices: string[]; onPick: (name: string) => void }) {
  const [enteringName, setEnteringName] = useState(false)
  const select = useRef<HTMLSelectElement>(null)
  return <div className="accuracy-spell-picker">
    <label>Spell Blade spell
      <select ref={select} value={enteringName ? 'manual' : spell && 'spell:' + spell}
        onChange={(e) => {
          const value = e.currentTarget.value
          setEnteringName(value === 'manual')
          if (value !== 'manual') onPick(value.slice('spell:'.length))
        }}>
        <option value="">{CHOOSE_SPELL}</option>
        {spell && !choices.includes(spell) && <option hidden value={'spell:' + spell}>{spell}</option>}
        {choices.map((name) => <option key={name} value={'spell:' + name}>{name}</option>)}
        <option value="manual">Enter spell name…</option>
      </select>
    </label>
    {enteringName && <input autoFocus aria-label="Spell name" placeholder="Spell name" maxLength={100}
      onBlur={(e) => {
        const name = e.currentTarget.value.trim()
        if (name) onPick(name)
        setEnteringName(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.value = ''
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault()
          select.current?.focus()
        }
      }} />}
  </div>
}

interface PanelProps { data?: ProcsView; invocation?: string; locked: boolean; compact: boolean }

function invocationStatus(invocation?: string): string {
  if (!invocation) return 'unknown'
  return invocation.replace(/\s/g, '').toLowerCase() === 'spellblade' ? 'on' : 'off'
}

function RatesForCharacter({ data, invocation, locked, compact, storageKey }: PanelProps & { storageKey: string | null }) {
  const [spell, setSpell] = useState(() => readSpell(storageKey))
  const state = invocationStatus(invocation)
  if (compact) {
    const { bladePpm } = spellBladeRate(data, spell)
    return <div className="accuracy-proc-strip" data-testid="spellblade-strip"
      aria-description="Estimated triggers of the selected spell per melee minute with Spell Blade active.">
      <span>Spell Blade · {spell || CHOOSE_SPELL} · {state}</span><strong>{fmtPpm(bladePpm)} PPM</strong>
    </div>
  }
  const { bladeCount, bladePpm, rows, spellChoices } = meleeProcRates(data, spell)
  function pick(name: string): void {
    setSpell(name)
    if (!storageKey) return
    try {
      if (name) localStorage.setItem(storageKey, name)
      else localStorage.removeItem(storageKey)
    } catch { /* selection still applies this session */ }
  }
  return <div className="accuracy-procs">
    {!locked && storageKey && <SpellPicker spell={spell} choices={spellChoices} onPick={pick} />}
    <div className="accuracy-proc-summary" data-testid="spellblade-summary">
      <div><strong>{spell || 'Spell Blade'}</strong><small>Spell Blade estimate · invocation {state} now</small></div>
      <div><strong>{fmtPpm(bladePpm)} PPM</strong><small>{bladeCount ?? '—'} {bladeCount === 1 ? 'proc' : 'procs'} · {fmtDur(data?.spellBladeMeleeSec ?? 0)} melee</small></div>
    </div>
    <table className="accuracy-table accuracy-proc-table" aria-label="Your proc rates per active melee minute">
      <thead><tr><th>All player procs</th><th>Procs</th><th>PPM</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.origin + '/' + r.name} className="accuracy-actor" data-testid="proc-rate-row">
        <th scope="row">{r.name}</th><td>{countFormat.format(r.count)}</td><td>{fmtPpm(r.ppm)}</td>
      </tr>)}</tbody>
    </table>
    {rows.length === 0 && <div className="accuracy-empty">No player procs recorded in this selection.</div>}
    <div className="accuracy-proc-note">{fmtDur(data?.ownMeleeSec ?? 0)} active melee · Manual casts excluded</div>
  </div>
}

export function ProcRatePanel(props: PanelProps): React.JSX.Element {
  const { character } = useOverlayModule<CharacterSnap>('character', NO_CHARACTER)
  const storageKey = character && `eq.overlay.meleeAccuracy.spellBlade.${character.server.toLowerCase()}.${character.name.toLowerCase()}`
  return <RatesForCharacter key={storageKey} {...props} storageKey={storageKey} />
}
