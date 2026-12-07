import { Fragment } from 'react'
import { SWING_COLUMNS, swingRow, type SwingRow } from '@shared/combatSwingRows'
import { OVERLAY_FONT } from '@shared/overlayFont'
import { EMPTY_ROSTER } from '@shared/roster'
import { scopeSources } from '../features/combat/meterScope'
import { useBoolPref } from '../features/combat/useCombatPrefs'
import { BgFooter } from './BgFooter'
import { OverlayHeader } from './OverlayHeader'
import { OverlayContent } from './overlayScale'
import { useOverlayChrome } from './useOverlayChrome'
import { useOverlayCombat } from './useOverlayCombat'
import './meleeAccuracy.css'

const ACCENT = '#91d6db'
const integer = new Intl.NumberFormat()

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

function Choice({ value, labels, onChange }: {
  value: boolean; labels: readonly [string, string]; onChange: (value: boolean) => void
}): React.JSX.Element {
  return <div className="accuracy-choice">{labels.map((label, i) => (
    <button key={label} type="button" aria-pressed={value === (i === 1)} onClick={() => onChange(i === 1)}>{label}</button>
  ))}</div>
}

function useAccuracyView(overall: boolean, ownOnly: boolean): { rows: SwingRow[]; name?: string; emptyText: string } {
  const snap = useOverlayCombat(overall ? 'zone' : undefined)
  const kind = overall ? 'zone' : 'fight'
  const scope = ownOnly ? 'you' : 'everyone'
  if (!snap || snap.hydrating) return { rows: [], emptyText: 'Reading combat log…' }
  const seg = snap.selected
  const entities = seg?.kind === kind ? seg.entities : []
  const rows = scopeSources(entities, scope, snap.roster ?? EMPTY_ROSTER).map(swingRow)
  return { rows, name: seg?.name, emptyText: 'No outgoing attacks recorded in this scope.' }
}

export default function MeleeAccuracyOverlay(): React.JSX.Element {
  const [overall, setOverall] = useBoolPref('eq.overlay.meleeAccuracy.overall', false)
  const [ownOnly, setOwnOnly] = useBoolPref('eq.overlay.meleeAccuracy.ownOnly', false)
  const { rows, name, emptyText } = useAccuracyView(overall, ownOnly)
  const { locked, bgAlpha, textScale, hovering, patch, toggleLock, capture, dragRegion, noDrag } = useOverlayChrome()
  const scopeLabel = `${overall ? 'Overall' : 'Fight'} · ${ownOnly ? 'You' : 'Everyone'}`
  return (
    <div className="accuracy-window" data-testid="melee-accuracy-overlay"
      style={{ fontFamily: OVERLAY_FONT, background: `rgba(14,17,21,${bgAlpha})` }}>
      <OverlayHeader tag="ACC" title="Melee accuracy" tail={scopeLabel} titleColor={ACCENT}
        tailTitle={name ?? scopeLabel} iconAccentBg="rgba(145,214,219,0.20)"
        chrome={{ locked, hovering, dragRegion, noDrag, toggleLock, capture }} />
      {!locked && <div className="accuracy-controls" style={noDrag}>
        <Choice value={overall} labels={['Fight', 'Overall']} onChange={setOverall} />
        <Choice value={ownOnly} labels={['Everyone', 'You']} onChange={setOwnOnly} />
      </div>}
      <OverlayContent textScale={textScale} testId="melee-accuracy-body" locked={locked} capture={capture}>
        {rows.length > 0 ? <AccuracyTable rows={rows} /> : <div className="accuracy-empty">{emptyText}</div>}
      </OverlayContent>
      {!locked && <BgFooter accent={ACCENT} bgAlpha={bgAlpha} textScale={textScale} patch={patch} noDrag={noDrag} />}
    </div>
  )
}
