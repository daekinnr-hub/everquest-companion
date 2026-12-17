import { Fragment } from 'react'
import type { CombatSnapshot, SegmentView } from '@shared/combat'
import { SWING_COLUMNS, swingRows, type SwingRow } from '@shared/combatSwingRows'
import type { ProcScope } from '@shared/meleeProcRates'
import { OVERLAY_FONT } from '@shared/overlayFont'
import { EMPTY_ROSTER } from '@shared/roster'
import { scopeSources } from '../features/combat/meterScope'
import { useBoolPref, useRawPref } from '../features/combat/useCombatPrefs'
import { BgFooter } from './BgFooter'
import { OverlayHeader } from './OverlayHeader'
import { OverlayContent } from './overlayScale'
import { ProcRatePanel } from './ProcRatePanel'
import { useOverlayChrome } from './useOverlayChrome'
import { useOverlayCombat } from './useOverlayCombat'
import './meleeAccuracy.css'

const ACCENT = '#91d6db'
const integer = new Intl.NumberFormat()
const PROC_SCOPES: [ProcScope, string][] = [['you', 'You'], ['group', 'Group'], ['pets', 'Pets']]

function useProcScope() {
  const [legacyGroup] = useBoolPref('eq.overlay.meleeAccuracy.groupProcs', false)
  const [saved, setProcScope] = useRawPref('eq.overlay.meleeAccuracy.procScope')
  const [procScope, procLabel] = PROC_SCOPES.find(([key]) => key === saved)
    ?? PROC_SCOPES[saved === null && legacyGroup ? 1 : 0]
  return { procScope, procLabel, setProcScope }
}

function AccuracyTable({ rows }: { rows: SwingRow[] }): React.JSX.Element {
  return (
    <table className="accuracy-table" aria-label="Logged melee attacks by actor">
      <thead><tr>{SWING_COLUMNS.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((r) => (
        <Fragment key={r.id}>
          <tr className="accuracy-actor" data-testid="melee-accuracy-row">
            <th scope="row">{r.name}<small>{r.role}{r.legacy && ' · Legacy estimate'}</small></th>
            <td>{integer.format(r.swings)}</td><td>{integer.format(r.hits)}</td>
            <td className="accuracy-misses">{integer.format(r.misses)}</td>
            <td>{integer.format(r.defended)}</td><td>{r.hitRate}</td>
          </tr>
          {r.detail && <tr><td colSpan={SWING_COLUMNS.length} className="accuracy-detail">{r.detail}</td></tr>}
        </Fragment>
      ))}</tbody>
    </table>
  )
}

function Choice<T extends boolean | string>({ value, options, onChange }: {
  value: T; options: [T, string][]; onChange: (value: T) => void
}): React.JSX.Element {
  return <div className="accuracy-choice">{options.map(([option, label]) => (
    <button key={label} type="button" aria-pressed={value === option} onClick={() => onChange(option)}>{label}</button>
  ))}</div>
}

interface MeterBodyProps {
  snap: CombatSnapshot | null
  seg: SegmentView | null
  procs: boolean
  procScope: ProcScope
  ownOnly: boolean
  locked: boolean
}

function MeterBody({ snap, seg, procs, procScope, ownOnly, locked }: MeterBodyProps): React.JSX.Element {
  if (!snap || snap.hydrating) return <div className="accuracy-empty">Reading combat log…</div>
  return <>
    <ProcRatePanel compact={!procs} data={seg?.procs} invocation={snap.stance.invocation} locked={locked}
      scope={procScope} roster={snap.roster ?? EMPTY_ROSTER} />
    {!procs && <SwingResults snap={snap} seg={seg} ownOnly={ownOnly} />}
  </>
}

function SwingResults({ snap, seg, ownOnly }: { snap: CombatSnapshot; seg: SegmentView | null; ownOnly: boolean }) {
  const sources = scopeSources(seg?.entities ?? [], ownOnly ? 'you' : 'everyone', snap.roster ?? EMPTY_ROSTER)
  const rows = seg ? swingRows(sources, seg.kind) : []
  return rows.length ? <AccuracyTable rows={rows} /> : <div className="accuracy-empty">No outgoing attacks recorded in this scope.</div>
}

function selection(snap: CombatSnapshot | null, overall: boolean): SegmentView | null {
  const kind = overall ? 'zone' : 'fight'
  return snap?.selected?.kind === kind ? snap.selected : null
}

export default function MeleeAccuracyOverlay(): React.JSX.Element {
  const [overall, setOverall] = useBoolPref('eq.overlay.meleeAccuracy.overall', false)
  const [ownOnly, setOwnOnly] = useBoolPref('eq.overlay.meleeAccuracy.ownOnly', false)
  const [procs, setProcs] = useBoolPref('eq.overlay.meleeAccuracy.procs', false)
  const { procScope, procLabel, setProcScope } = useProcScope()
  const snap = useOverlayCombat(overall ? 'zone' : undefined)
  const seg = selection(snap, overall)
  const { locked, bgAlpha, textScale, hovering, patch, toggleLock, capture, dragRegion, noDrag } = useOverlayChrome()
  const scope = procs ? procLabel : (ownOnly ? 'You' : 'Everyone')
  const scopeLabel = `${overall ? 'Overall' : 'Fight'} · ${scope}`
  return (
    <div className="accuracy-window" data-testid="melee-accuracy-overlay"
      style={{ fontFamily: OVERLAY_FONT, background: `rgba(14,17,21,${bgAlpha})` }}>
      <OverlayHeader tag={procs ? 'PPM' : 'ACC'} title={procs ? 'Proc rates' : 'Melee accuracy'} tail={scopeLabel} titleColor={ACCENT}
        tailTitle={seg?.name ?? scopeLabel} iconAccentBg="rgba(145,214,219,0.20)"
        chrome={{ locked, hovering, dragRegion, noDrag, toggleLock, capture }} />
      {!locked && <div className="accuracy-controls" style={noDrag}>
        <Choice value={procs} options={[[false, 'Swings'], [true, 'Procs']]} onChange={setProcs} />
        <Choice value={overall} options={[[false, 'Fight'], [true, 'Overall']]} onChange={setOverall} />
        {procs
          ? <Choice value={procScope} options={PROC_SCOPES} onChange={setProcScope} />
          : <Choice value={ownOnly} options={[[false, 'Everyone'], [true, 'You']]} onChange={setOwnOnly} />}
      </div>}
      <OverlayContent textScale={textScale} testId="melee-accuracy-body" locked={locked} capture={capture}>
        <MeterBody snap={snap} seg={seg} procs={procs} procScope={procScope} ownOnly={ownOnly} locked={locked} />
      </OverlayContent>
      {!locked && <BgFooter accent={ACCENT} bgAlpha={bgAlpha} textScale={textScale} patch={patch} noDrag={noDrag} />}
    </div>
  )
}
