// motes/MoteTargetPanel.tsx — what is being upgraded, from where to where, and what there is to spend on it.

import type { JSX } from 'react'
import { Box, Button, IconButton, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { ITEM_MERGE_MAX_TIER } from '@shared/itemStats'
import { BEYOND_LEVEL, type VoidMote } from '@shared/moteCalc'
import { barMax, beyondRoom, MOTE_COUNT_MAX, MOTE_VOIDS_MAX, settleMoteCalc, voidRoom, withKind, withoutCopies, type MoteCalcState, type SpareCopies, type VoidHeld } from '@shared/moteCalcState'
import { MOTE_KINDS, VOID_NAME, voidHeldText } from '@shared/moteCalcText'
import DraftNumberField from '../../../components/DraftNumberField'
import { ViewToggle } from '../../../components/ViewToggle'
import { ItemIcon } from '../../../lib/ItemIcon'
import { KnownItemTooltip } from '../../../lib/KnownItemTooltip'
import { MoteHoldings, wholeUpTo } from './MoteHoldings'
import { setMoteCalc, useMoteCalc, useMoteFeed } from './moteStore'

const KINDS = MOTE_KINDS.map((k) => ({ value: k.kind, label: k.label, testId: `mote-kind-${k.kind}` }))

const patch = (p: Partial<MoteCalcState>): void => setMoteCalc((s) => settleMoteCalc({ ...s, ...p }))

interface LevelPickProps {
  label: string
  value: number
  from: number
  to: number
  testId: string
  onPick: (n: number) => void
}

function LevelPick({ label, value, from, to, testId, onPick }: LevelPickProps): JSX.Element {
  return (
    <TextField select size="small" label={label} value={value} onChange={(e) => onPick(Number(e.target.value))} sx={{ width: 84 }} data-testid={testId}>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => (
        <MenuItem key={n} value={n}>
          {`+${String(n)}`}
        </MenuItem>
      ))}
    </TextField>
  )
}

function Levels({ s }: { s: MoteCalcState }): JSX.Element {
  const max = barMax(s.kind, s.cur)
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
      <LevelPick label="Now" value={s.cur} from={0} to={ITEM_MERGE_MAX_TIER} testId="mote-now" onPick={(cur) => patch({ cur, x: 0 })} />
      {max > 0 && (
        <DraftNumberField
          key={s.cur}
          size="small"
          label={`Progress, of ${(max + 1).toLocaleString('en-US')}`}
          value={s.x}
          parse={wholeUpTo(max)}
          delayMs={200}
          onCommit={(x) => patch({ x })}
          slotProps={{ htmlInput: { min: 0, max, inputMode: 'numeric', 'data-testid': 'mote-progress' } }}
          sx={{ width: 130 }}
        />
      )}
      <LevelPick label="Want" value={s.want} from={s.cur + 1} to={BEYOND_LEVEL} testId="mote-want" onPick={(want) => patch({ want })} />
    </Stack>
  )
}

/** How many of one kind of void mote to spend. */
function VoidPick({ by, value, room, onPick }: { by: VoidMote; value: number; room: number; onPick: (n: number) => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <ItemIcon name={VOID_NAME[by]} />
        <KnownItemTooltip name={VOID_NAME[by]}>
          <Typography variant="body2" component="span">
            {VOID_NAME[by]}
          </Typography>
        </KnownItemTooltip>
      </Stack>
      <ViewToggle
        label={`${VOID_NAME[by]}, how many to spend`}
        value={String(value)}
        options={Array.from({ length: MOTE_VOIDS_MAX + 1 }, (_, n) => ({
          value: String(n),
          label: String(n),
          disabled: n > room,
          title: n > room ? 'More than the steps shown' : undefined,
          testId: `mote-${by === 'touched' ? 'voids' : 'beyonds'}-${String(n)}`
        }))}
        onChange={(n) => onPick(Number(n))}
      />
    </Stack>
  )
}

/** The void motes held, as many as the steps have room for. */
const spendHeld = (s: MoteCalcState, held: VoidHeld): MoteCalcState => settleMoteCalc({ ...s, voids: held.touched ?? s.voids, beyonds: held.beyond ?? s.beyonds })

/** The void motes to spend, and one press for the ones the inventory export holds. */
function Voids({ s }: { s: MoteCalcState }): JSX.Element {
  const { voidHeld } = useMoteFeed()
  const all = spendHeld(s, voidHeld)
  const text = voidHeldText(voidHeld)
  return (
    <Stack spacing={0.75}>
      <Typography variant="subtitle2">Void motes to spend</Typography>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
        Each does a whole step. They go on the dearest steps, the last ones.
      </Typography>
      <VoidPick by="touched" value={s.voids} room={voidRoom(s)} onPick={(voids) => patch({ voids })} />
      <VoidPick by="beyond" value={s.beyonds} room={beyondRoom(s)} onPick={(beyonds) => patch({ beyonds })} />
      {text !== '' && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }} title="Your inventory export's count" data-testid="mote-void-held">
            {text}
          </Typography>
          {(all.voids !== s.voids || all.beyonds !== s.beyonds) && (
            <Button size="small" onClick={() => setMoteCalc((now) => spendHeld(now, voidHeld))} title="As many as the steps here have room for" data-testid="mote-void-own">
              Spend them
            </Button>
          )}
        </Stack>
      )}
    </Stack>
  )
}

/** One pile of spare copies: how many, at which level. */
function CopiesRow({ c, onEdit, onRemove }: { c: SpareCopies; onEdit: (c: SpareCopies) => void; onRemove: () => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-testid="mote-copies">
      <DraftNumberField
        size="small"
        label="Spare"
        value={c.n}
        parse={wholeUpTo(MOTE_COUNT_MAX)}
        delayMs={200}
        onCommit={(n) => onEdit({ ...c, n })}
        slotProps={{ htmlInput: { min: 0, inputMode: 'numeric' } }}
        sx={{ width: 80 }}
      />
      <LevelPick label="At" value={c.tier} from={0} to={ITEM_MERGE_MAX_TIER - 1} testId="mote-copies-at" onPick={(tier) => onEdit({ ...c, tier })} />
      <Typography variant="caption" sx={{ color: 'text.secondary', flex: 1 }}>
        {`worth ${(2 ** c.tier).toLocaleString('en-US')} each`}
      </Typography>
      <IconButton size="small" aria-label="Remove these copies" onClick={onRemove}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Stack>
  )
}

/** Spare copies of the item: a +N copy merges for 2^N points. */
function Copies({ s }: { s: MoteCalcState }): JSX.Element {
  return (
    <Stack spacing={1}>
      {s.copies.map((c, i) => (
        <CopiesRow
          key={`${String(i)}/${String(s.copies.length)}`}
          c={c}
          onEdit={(next) => patch({ copies: s.copies.map((x, k) => (k === i ? next : x)) })}
          onRemove={() => setMoteCalc((now) => withoutCopies(now, i))}
        />
      ))}
      <Box>
        <Button size="small" variant="outlined" onClick={() => patch({ copies: [...s.copies, { tier: 4, n: 1 }] })} data-testid="mote-copies-add">
          Add spare copies of the item
        </Button>
      </Box>
    </Stack>
  )
}

/** The item the numbers came from, when one did. */
function ItemLine({ name }: { name: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-testid="mote-item">
      <ItemIcon name={name} />
      <KnownItemTooltip name={name}>
        <Typography variant="subtitle2" component="span">
          {name}
        </Typography>
      </KnownItemTooltip>
      <IconButton size="small" aria-label="Forget this item" title="Keep the numbers, drop the name" onClick={() => patch({ name: '' })}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Stack>
  )
}

export function MoteTargetPanel(): JSX.Element {
  const s = useMoteCalc()
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Stack spacing={1.75}>
        <ViewToggle label="What to upgrade" value={s.kind} options={KINDS} onChange={(kind) => setMoteCalc((now) => withKind(now, kind))} />
        {s.kind === 'item' && s.name !== '' && <ItemLine name={s.name} />}
        <Levels s={s} />
        <MoteHoldings />
        <Voids s={s} />
        {s.kind === 'item' && <Copies s={s} />}
      </Stack>
    </Paper>
  )
}
