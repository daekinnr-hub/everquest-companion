import { useState } from 'react'
import type { ProcsView } from '@shared/combat'
import type { CharacterSnap } from '@shared/types'
import { meleeProcRates, spellBladeRate } from '@shared/meleeProcRates'
import { fmtDur } from '../features/combat/copyTable'
import { useOverlayModule } from './useOverlayModule'

const NO_CHARACTER: CharacterSnap = { character: null }
const DEFAULT_SPELL = 'Spirit Tap'
const fmtPpm = (value: number | null): string => value === null ? '—' : value.toFixed(1)
const countFormat = new Intl.NumberFormat()

function readSpell(key: string | null): string {
  try { return (key && localStorage.getItem(key)) ?? DEFAULT_SPELL } catch { return DEFAULT_SPELL }
}

function SpellPicker({ spell, choices, onPick }: { spell: string; choices: string[]; onPick: (name: string) => void }) {
  return <label className="accuracy-spell-picker">
    Spell Blade spell
    <input key={spell} defaultValue={spell} list="accuracy-proc-spells" maxLength={100}
      onBlur={(e) => {
        const name = e.currentTarget.value.trim()
        if (name) onPick(name)
        e.currentTarget.value = name || spell
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    <datalist id="accuracy-proc-spells">{choices.map((name) => <option key={name} value={name} />)}</datalist>
  </label>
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
      title="Estimated triggers of the selected spell per melee minute with Spell Blade active.">
      <span>Spell Blade · {spell} · {state}</span><strong>{fmtPpm(bladePpm)} PPM</strong>
    </div>
  }
  const { bladeCount, bladePpm, rows, spellChoices } = meleeProcRates(data, spell)
  function pick(name: string): void {
    setSpell(name)
    try { if (storageKey) localStorage.setItem(storageKey, name) } catch { /* selection still applies this session */ }
  }
  return <div className="accuracy-procs">
    {!locked && storageKey && <SpellPicker spell={spell} choices={spellChoices} onPick={pick} />}
    <div className="accuracy-proc-summary" data-testid="spellblade-summary">
      <div><strong>{spell}</strong><small>Spell Blade estimate · invocation {state} now</small></div>
      <div><strong>{fmtPpm(bladePpm)} PPM</strong><small>{bladeCount ?? '—'} procs · {fmtDur(data?.spellBladeMeleeSec ?? 0)} melee</small></div>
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
