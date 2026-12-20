// pets/PetsYour.tsx: "Your pets": the pets you run (1 now, up to 3 from Kunark, all wearing the
// one shared pet inventory), your slots, and what the pet wears from the newest
// `/pet inventory check`. When the loadout was seen and the check made sit in the hover; a check over
// a week old wears a warning chip (owner, 2026-12-05: less text on the face, the commands stand out).

import { useMemo, type JSX } from 'react'
import { Alert, Box, Button, Link, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { CLASS_ABBRS, MAX_COMBO_SLOTS } from '@shared/classCombo'
import { classDisplayName } from '@shared/spellLevels'
import ChipMultiSelect from '../../components/ChipMultiSelect'
import { PET_FAMILIES, PET_SLOT_BONUS, PET_SLOTS_MAX, petSlotCount } from '@shared/pets/petFacts'
import { petNotes, petUse, type PetWornRow } from '@shared/pets/petPlan'
import { petCheckStale, togglePetType } from '@shared/pets/petSetup'
import { sortByColumn, namesUpNumbersDown, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { Tooltip } from '../../lib/Tooltip'
import { SpellName } from '../../lib/SpellName'
import { GameCommand } from '../../lib/GameCommand'
import { TagChip } from '../../lib/TagChip'
import { formatAge } from '../../lib/formatDate'
import { GOLD, ItemCell, NoteChips, PetCheck, num, stamp } from './petsBits'
import { showDetected } from './petClassPick'
import type { PetsData } from './usePets'

function PetPicker({ d }: { d: PetsData }): JSX.Element {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 0.75, mb: 1.5 }} data-testid="pets-picker">
      {PET_FAMILIES.map((f) => {
        const on = d.types.includes(f.id)
        const can = d.mine.includes(f.who)
        return (
          <Tooltip key={f.id} title={`${f.from === undefined ? '' : `${f.from}. `}${on ? 'Click to stop gearing for this pet' : 'Click to gear for this pet too (up to 3 from Kunark)'}`}>
            <Box
              component="button"
              type="button"
              aria-pressed={on}
              data-testid={`pets-type-${f.id}`}
              onClick={() => d.setTypes(togglePetType(d.types, f.id))}
              sx={{
                textAlign: 'left', p: '6px 10px', borderRadius: '8px', cursor: 'pointer', font: 'inherit', minHeight: 44,
                // every button is live, so none is drawn dim (the visual review, 2026-12-12: they read as disabled);
                // the gold border says picked, and "needs SHM" says whose pet it is
                color: 'text.primary', background: on ? 'rgba(255,255,255,.05)' : 'transparent',
                border: `1px solid ${on ? GOLD : 'rgba(255,255,255,.12)'}`,
                '&:hover': { borderColor: on ? GOLD : 'rgba(255,255,255,.3)' }
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{f.name}</Typography>
              <Typography variant="caption" color="text.secondary">{`${f.pair.join('/')}${can ? '' : `  needs ${f.who}`}`}</Typography>
            </Box>
          </Tooltip>
        )
      })}
    </Box>
  )
}

/** The pet's slots: any slot takes any item; numbered, filled from the check, dim past your count. */
function SlotBoxes({ n, filled }: { n: number; filled: number }): JSX.Element {
  return (
    <Stack direction="row" sx={{ gap: 0.5, flexWrap: 'wrap', mb: 0.75 }} data-testid="pets-slot-boxes">
      {Array.from({ length: PET_SLOTS_MAX }, (_, i) => (
        <Box key={i} sx={{
          width: 28, height: 28, borderRadius: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11,
          border: `1px solid ${i < filled && i < n ? GOLD : 'rgba(255,255,255,.15)'}`, color: i < filled && i < n ? GOLD : 'text.disabled', opacity: i < n ? 1 : 0.3
        }}>
          {i + 1}
        </Box>
      ))}
    </Stack>
  )
}

function SlotLine({ d }: { d: PetsData }): JSX.Element {
  const n = petSlotCount(d.mine)
  const bonus = d.mine.flatMap((c) => (PET_SLOT_BONUS[c] ? [`${c} +${String(PET_SLOT_BONUS[c])}`] : []))
  return (
    <>
    <SlotBoxes n={n} filled={d.gear?.items.length ?? 0} />
    <Typography variant="body2" sx={{ mb: 1 }} data-testid="pets-slots">
      <b>{`${String(n)} pet slots`}</b>
      <Box component="span" sx={{ color: 'text.secondary', ml: 1 }}>{`4 base${bonus.length ? ` + ${bonus.join(' + ')}` : ''}`}</Box>
    </Typography>
    <LoadoutLine d={d} />
    </>
  )
}

/**
 * Which classes the class rule used; when the loadout was seen is the hover (owner, 2026-12-05:
 * "Your loadout: WAR/MNK/SHM      To update type /who", the date in the hover). Since 2026-12-18
 * (Malkil: "allow the user to override their character's classes by selecting them manually") the
 * classes are a picker holding a loadout's three, kept for this character for the session and read by
 * the Pet Den only; "Classes set by hand" says so while it is on and "Use detected classes" goes back
 * (so does removing every chip). The owner, the same day: "show classes using, and show detected
 * classes only if they differ" (`showDetected`), and "always prompt if we detect something different
 * after that point" (`ClassesMoved`). With no character known there is nothing to keep a pick under,
 * so the line shows the detected classes as before.
 */
function LoadoutLine({ d }: { d: PetsData }): JSX.Element {
  const seen = d.detected.length === 0
    ? 'Not seen yet: items your classes wear count for the pet once the app has seen your loadout'
    : d.mineSince !== null ? `Loadout seen ${stamp(d.mineSince)}` : 'When the loadout was seen is not known'
  return (
    <Box sx={{ mb: 1 }} data-testid="pets-classes">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 0.75 }}>
        <Tooltip title={seen}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="pets-loadout">Your loadout:</Typography>
        </Tooltip>
        {d.character === null ? (
          <Typography variant="body2"><b>{d.mine.length ? d.mine.join('/') : 'not seen yet'}</b></Typography>
        ) : (
          <ChipMultiSelect
            options={CLASS_ABBRS}
            value={d.mine}
            onChange={d.setClasses}
            label={d.classesByHand ? 'Classes (set by hand)' : 'Classes (detected)'}
            placeholder="not seen yet"
            optionLabel={classDisplayName}
            max={MAX_COMBO_SLOTS}
            minWidth={300}
            testId="pets-class-pick"
          />
        )}
        {d.classesByHand && (
          <Tooltip title="The Pet Den reads the classes you picked, not the loadout the app detects, until the app restarts. Only the Pet Den uses them.">
            <TagChip variant="outlined" color="warning" label="Classes set by hand" data-testid="pets-classes-byhand" />
          </Tooltip>
        )}
        {d.classesByHand && (
          <Link component="button" type="button" underline="hover" onClick={d.followDetected} sx={{ fontSize: 14 }} data-testid="pets-classes-reset">
            Use detected classes
          </Link>
        )}
      </Stack>
      <Stack direction="row" sx={{ gap: 3, alignItems: 'baseline', flexWrap: 'wrap' }}>
        {showDetected(d.mine, d.detected) && (
          <Tooltip title={seen}>
            <Typography variant="body2" data-testid="pets-classes-detected">
              <Box component="span" sx={{ color: 'text.secondary' }}>Detected: </Box>
              {d.detected.join(' / ')}
            </Typography>
          </Tooltip>
        )}
        <Typography variant="body2" color="text.secondary">To update type <GameCommand cmd="/who" /></Typography>
      </Stack>
      <ClassesMoved d={d} />
    </Box>
  )
}

/** The prompt when detection moved after the classes were set by hand; "Keep mine" holds until the next change. */
function ClassesMoved({ d }: { d: PetsData }): JSX.Element | null {
  if (d.classesMoved === null) return null
  return (
    <Alert
      severity="info"
      variant="outlined"
      sx={{ mt: 1, py: 0 }}
      data-testid="pets-classes-moved"
      action={
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button color="inherit" size="small" onClick={d.followDetected} data-testid="pets-classes-moved-use">Use detected</Button>
          <Button color="inherit" size="small" onClick={d.keepClasses} data-testid="pets-classes-moved-keep">Keep mine</Button>
        </Stack>
      }
    >
      {`Detected classes changed to ${d.classesMoved.join(' / ')}. Use them?`}
    </Alert>
  )
}

/** "Pets Gear:", the command that refreshes it, and the check's time in the hover; a chip once it is a week old. */
function GearHead({ d }: { d: PetsData }): JSX.Element {
  const ts = d.gear?.ts ?? null
  const stale = petCheckStale(d.gear, Date.now())
  return (
    <Stack direction="row" sx={{ alignItems: 'baseline', gap: 3, flexWrap: 'wrap', mt: 1, mb: 0.5 }}>
      <Tooltip title={ts === null ? 'Never checked' : `Last checked ${stamp(ts)}`}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }} data-testid="pets-gear-head">Pets Gear:</Typography>
      </Tooltip>
      <Typography variant="caption" color="text.secondary" data-testid="pets-checked">
        type <PetCheck /> to update
      </Typography>
      {stale && ts !== null && (
        <Tooltip title={`Last checked ${stamp(ts)}. The pet's gear may have changed since.`}>
          <TagChip variant="outlined" color="warning" label={`last checked ${formatAge(ts, Date.now(), 'long', { weeks: true })}`} data-testid="pets-check-stale" />
        </Tooltip>
      )}
    </Stack>
  )
}

/** Your live pets by name: from Kunark several, all wearing the one pet inventory below. */
function OutNow({ d }: { d: PetsData }): JSX.Element {
  return (
    <Typography variant="body2" sx={{ mb: 0.75 }} data-testid="pets-names">
      <Box component="span" sx={{ color: 'text.secondary' }}>Out now: </Box>
      {d.pets.length === 0 ? (
        <>
          <Tooltip title="A pet is named once it says it is yours: /pet leader, a Master tell, or a pet buff landing">
            <Box component="span" sx={{ color: 'text.secondary' }}>no pet named yet; type</Box>
          </Tooltip>
          <GameCommand cmd="/pet leader" />
        </>
      ) : (
        d.pets.map((p, i) => (
          <Box component="span" key={p.name} data-testid="pets-name">
            {i > 0 ? ', ' : ''}
            <b>{p.name}</b>
            {p.kind === 'charmed' ? ' (charmed)' : ''}
          </Box>
        ))
      )}
    </Typography>
  )
}

function PetLines({ d }: { d: PetsData }): JSX.Element {
  return (
    <Stack spacing={0.5} sx={{ mb: 1.5 }} data-testid="pets-list">
      {d.setup.pets.map((p) => (
        <Typography key={p.family.id} variant="body2">
          <b>{p.family.name}</b>{'  '}
          <SpellName name={p.tier.spell} testId="pets-spell" />
          <Box component="span" sx={{ color: 'text.secondary' }}>
            {`${p.rank ? ` rank ${String(p.rank)}` : ''}, ${p.family.pair.join('/')}, level ${String(p.level)}`}
          </Box>
          {!p.rankSeen && (
            <Tooltip title="Cast the pet spell once and the app reads its rank from the log">
              <Box component="span" sx={{ color: 'warning.main', ml: 1 }}>rank not seen</Box>
            </Tooltip>
          )}
        </Typography>
      ))}
    </Stack>
  )
}

type WornCol = 'n' | 'slot' | 'item' | 'ac' | 'hp' | 'str' | 'sta' | 'haste' | 'notes'
const WORN_SORT: ColumnSortSpec<WornCol> = { keys: ['n', 'slot', 'item', 'ac', 'hp', 'str', 'sta', 'haste', 'notes'], initial: null, natural: namesUpNumbersDown<WornCol>(['slot', 'item', 'notes']) }

interface WornLine {
  /** the pet slot it fills: the check lists them in order */
  n: number
  r: PetWornRow
  notes: ReturnType<typeof petNotes>
}

const wornValue = (w: WornLine, k: WornCol): SortValue => {
  const s = w.r.candidate?.row.stats
  if (k === 'n') return w.n
  if (k === 'slot') return w.r.slotWord
  if (k === 'item') return w.r.label
  if (k === 'notes') return w.notes[0]?.text ?? null
  const key = ({ ac: 'AC', hp: 'HP', str: 'STR', sta: 'STA', haste: 'HASTE' } as const)[k]
  return s?.[key] ?? null
}

function WornTable({ d }: { d: PetsData }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.petsWorn, WORN_SORT)
  const lines = useMemo(
    () => d.worn.map((r, i) => ({ n: i + 1, r, notes: r.candidate ? petNotes(r.candidate, petUse(r.candidate.row, d.setup.rule)) : [] })),
    [d.worn, d.setup]
  )
  const rows = useMemo(() => sortByColumn(lines, sort.sort, wornValue, (w) => w.r.label), [lines, sort.sort])
  const head = (col: WornCol, label: string, right = false): JSX.Element => (
    <SortHeadCell col={col} state={sort} align={right ? 'right' : 'left'} testid={`pets-worn-sort-${col}`}>{label}</SortHeadCell>
  )
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" data-testid="pets-worn">
        <TableHead>
          <TableRow>
            {head('n', 'Pet slot', true)}{head('slot', 'Wears')}{head('item', 'Item')}{head('ac', 'AC', true)}{head('hp', 'HP', true)}{head('str', 'STR', true)}{head('sta', 'STA', true)}{head('haste', 'Haste', true)}{head('notes', 'Notes')}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ n, r, notes }) => {
            const s = r.candidate?.row.stats
            return (
              <TableRow key={`${r.slotWord}:${r.label}`} data-testid="pets-worn-row">
                <TableCell align="right" sx={{ color: 'text.secondary' }}>{n}</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>{r.slotWord}</TableCell>
                <TableCell><ItemCell cand={r.candidate} label={r.label} petLevel={d.setup.petLevel} /></TableCell>
                <TableCell align="right">{num(s?.AC)}</TableCell>
                <TableCell align="right">{num(s?.HP)}</TableCell>
                <TableCell align="right">{num(s?.STR)}</TableCell>
                <TableCell align="right">{num(s?.STA)}</TableCell>
                <TableCell align="right">{s?.HASTE ? `${String(s.HASTE)}%` : ''}</TableCell>
                <TableCell>{r.candidate === null ? <Typography variant="caption" color="text.secondary">not in the item data</Typography> : <NoteChips notes={notes} />}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Box>
  )
}

function Wearing({ d }: { d: PetsData }): JSX.Element {
  if (d.gear === null) {
    return (
      <Box sx={{ border: '1px dashed rgba(255,255,255,.2)', borderRadius: 2, p: 1.5, color: 'text.secondary' }} data-testid="pets-no-check">
        <Typography variant="body2">
          {'No pet gear read yet. Summon your pet, then type '}
          <PetCheck />
          {'. Best gear below still works against empty slots.'}
        </Typography>
      </Box>
    )
  }
  return d.gear.items.length === 0 ? (
    <Typography variant="body2" color="text.secondary" data-testid="pets-worn-empty">Your pet wears nothing.</Typography>
  ) : (
    <WornTable d={d} />
  )
}

export function PetsYour({ d }: { d: PetsData }): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-your">
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Your pets</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        Pick the pets you run. From Kunark every pet wears the same pet inventory, so gear must suit all of them.
      </Typography>
      <PetPicker d={d} />
      <OutNow d={d} />
      <PetLines d={d} />
      <SlotLine d={d} />
      <GearHead d={d} />
      <Wearing d={d} />
    </Paper>
  )
}
