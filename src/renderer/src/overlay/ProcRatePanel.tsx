import { useRef, useState } from 'react'
import type { ProcsView } from '@shared/combat'
import type { CharacterSnap } from '@shared/types'
import type { RosterSnap } from '@shared/roster'
import { groupProcRates, meleeProcRates, petProcRates, spellBladeRate, type ProcScope } from '@shared/meleeProcRates'
import { fmtDur } from '../features/combat/copyTable'
import { useOverlayModule } from './useOverlayModule'

const NO_CHARACTER: CharacterSnap = { character: null }
const CHOOSE_SPELL = 'Choose a spell'
const fmtPpm = (value: number | null): string => value === null ? '-' : value.toFixed(1)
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

interface PanelProps {
  data?: ProcsView
  invocation?: string
  locked: boolean
  compact: boolean
  scope: ProcScope
  roster: RosterSnap
}

function ActorRates({ name, seconds, rows, empty }: {
  name: string
  seconds?: number
  rows: ReturnType<typeof meleeProcRates>['rows']
  empty?: string
}) {
  return <table className="accuracy-table accuracy-proc-table" aria-label={`Proc rates for ${name}`}>
    <thead><tr>
      <th scope="col">{name} <span>· {fmtDur(seconds ?? 0)} melee</span></th>
      <th scope="col">Procs</th><th scope="col">PPM</th>
    </tr></thead>
    <tbody>
      {rows.map((r) => <tr key={r.origin + '/' + r.name} className="accuracy-actor" data-testid="proc-rate-row">
        <th scope="row">{r.name}</th><td>{countFormat.format(r.count)}</td><td>{fmtPpm(r.ppm)}</td>
      </tr>)}
      {!rows.length && empty && <tr><td className="accuracy-detail" colSpan={3}>{empty}</td></tr>}
    </tbody>
  </table>
}

function invocationStatus(invocation?: string): string {
  if (!invocation) return 'unknown'
  return invocation.replace(/\s/g, '').toLowerCase() === 'spellblade' ? 'on' : 'off'
}

function GroupRates({ data, group }: { data?: ProcsView; group: RosterSnap }) {
  const members = groupProcRates(data, group)
  if (!members.length) return <div className="accuracy-empty">
    {group.members.some((m) => !m.stale) ? 'No procs attributed to other group members.' : 'No group members detected.'}
  </div>
  return <>
    {members.map((m) => <ActorRates key={m.key} name={m.name} seconds={m.meleeSec} rows={m.rows} />)}
    <div className="accuracy-proc-note">Member rates are estimates. Some casts may be missing from your log.</div>
  </>
}

function PetRates({ data, roster }: Pick<PanelProps, 'data' | 'roster'>) {
  const pets = petProcRates(data, roster)
  if (!pets.length) return <div className="accuracy-empty">No pet activity detected for you or your group.</div>
  return <div className="accuracy-procs">
    {pets.map((p) => <ActorRates key={p.key} name={`${p.name} (${p.owner})`} seconds={p.meleeSec}
      rows={p.rows} empty="No procs observed." />)}
    <div className="accuracy-proc-note">Estimated procs per pet melee minute. Counts may include innate effects.</div>
  </div>
}

function SpellBladeStrip({ data, spell, state }: { data?: ProcsView; spell: string; state: string }) {
  const { bladePpm } = spellBladeRate(data, spell)
  return <div className="accuracy-proc-strip" data-testid="spellblade-strip"
    aria-description="Estimated triggers of the selected spell per melee minute with Spell Blade active.">
    <span>Spell Blade · {spell || CHOOSE_SPELL} · {state}</span><strong>{fmtPpm(bladePpm)} PPM</strong>
  </div>
}

function RatesForCharacter({ data, invocation, locked, compact, storageKey, scope, roster }: PanelProps & { storageKey: string | null }) {
  const [spell, setSpell] = useState(() => readSpell(storageKey))
  const state = invocationStatus(invocation)
  if (compact) return <SpellBladeStrip data={data} spell={spell} state={state} />
  if (scope === 'pets') return <PetRates data={data} roster={roster} />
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
      <div><strong>{spell || 'Spell Blade'}</strong><small>Your Spell Blade estimate · invocation {state} now</small></div>
      <div><strong>{fmtPpm(bladePpm)} PPM</strong><small>{bladeCount ?? '-'} {bladeCount === 1 ? 'proc' : 'procs'} · {fmtDur(data?.spellBladeMeleeSec ?? 0)} melee</small></div>
    </div>
    <ActorRates name="You" seconds={data?.ownMeleeSec} rows={rows} />
    {!rows.length && <div className="accuracy-empty">No procs attributed to you.</div>}
    {scope === 'group' ? <GroupRates data={data} group={roster} />
      : <div className="accuracy-proc-note">Excludes logged manual casts and effects without a named source.</div>}
  </div>
}

export function ProcRatePanel(props: PanelProps): React.JSX.Element {
  const { character } = useOverlayModule<CharacterSnap>('character', NO_CHARACTER)
  const storageKey = character && `eq.overlay.meleeAccuracy.spellBlade.${character.server.toLowerCase()}.${character.name.toLowerCase()}`
  return <RatesForCharacter key={storageKey} {...props} storageKey={storageKey} />
}
