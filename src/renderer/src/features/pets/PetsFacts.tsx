// pets/PetsFacts.tsx: the Pet Den's Pet facts section: each pet type at the tier your level casts
// (the Pet Guide, rev 201842), and a closed "How this tab works" fold of the rules it leans on. The Exaltations
// section is PetExaltations.tsx.

import { useMemo, useState, type JSX } from 'react'
import { Box, Link, Paper, Slider, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { levelCapNow, spellMaxRankNow } from '@shared/eraScope'
import { romanRank } from '@shared/spellLines'
import { Tooltip } from '../../lib/Tooltip'
import { SpellName } from '../../lib/SpellName'
import { petFactRows, PET_RULE_LINES, type PetFactRow } from '@shared/pets/petRules'
import { wikiPageUrl } from '@shared/wiki'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import type { PetsData } from './usePets'

type FactCol = 'pet' | 'pair' | 'spell' | 'own' | 'at' | 'level' | 'dmg' | 'delay' | 'dw' | 'duals' | 'cleave'
const FACT_SORT: ColumnSortSpec<FactCol> = { keys: ['pet', 'pair', 'spell', 'own', 'at', 'level', 'dmg', 'delay', 'dw', 'duals', 'cleave'], initial: null, natural: namesUpNumbersDown<FactCol>(['pet', 'pair', 'spell', 'duals']) }
const FACT_VALUE: Record<FactCol, (r: PetFactRow) => SortValue> = {
  pet: (r) => r.family.name,
  pair: (r) => r.family.pair.join('/'),
  spell: (r) => r.tier.spell,
  own: (r) => r.ownRank,
  at: (r) => r.tier.at,
  level: (r) => r.petLevel,
  dmg: (r) => r.damage,
  delay: (r) => r.tier.delay,
  dw: (r) => r.dw,
  duals: (r) => r.dualsYet,
  cleave: (r) => r.cleave
}
const factValue = (r: PetFactRow, k: FactCol): SortValue => FACT_VALUE[k](r)
const rankWord = (rank: number): string => (rank > 0 ? romanRank(rank) : 'base')

/** The two "what if" sliders: your level and the pet spell's rank, opening at yours. */
function LevelRankSliders({ level, rank, cap, onLevel, onRank }: { level: number; rank: number; cap: number; onLevel: (n: number) => void; onRank: (n: number) => void }): JSX.Element {
  return (
    <Stack direction="row" sx={{ gap: 3, flexWrap: 'wrap', mb: 1 }} data-testid="pets-facts-sliders">
      <Box sx={{ minWidth: 220, flex: '1 1 220px' }}>
        <Typography variant="caption" color="text.secondary">{`Your level: ${String(level)}`}</Typography>
        <Slider size="small" min={1} max={cap} step={1} value={level} aria-label="Your level" data-testid="pets-facts-level" onChange={(_e, v) => onLevel(typeof v === 'number' ? v : v[0])} />
      </Box>
      <Box sx={{ minWidth: 220, flex: '1 1 220px' }}>
        <Typography variant="caption" color="text.secondary">{`Pet spell rank: ${rankWord(rank)}`}</Typography>
        <Slider size="small" min={0} max={spellMaxRankNow()} step={1} marks value={rank} aria-label="Pet spell rank" data-testid="pets-facts-rank" onChange={(_e, v) => onRank(typeof v === 'number' ? v : v[0])} />
      </Box>
    </Stack>
  )
}

/** The off-hand rate the score reads: the guide's Dual Wield %, or the log's measure when that box is ticked; the other one in the hover. */
function DwCell({ r, measured }: { r: PetFactRow; measured: boolean }): JSX.Element {
  const guide = r.tier.dw === null ? 'unknown' : `${String(r.tier.dw)}%`
  const seen = r.dwSeen
  const text = r.dw === null ? 'unknown' : `${String(r.dw)}%${measured && seen ? ' (seen)' : ''}`
  const tip = seen === undefined ? 'The Pet Guide\'s Dual Wield measure' : `Guide ${guide}; seen in a log ${String(Math.round(seen.dw * 100))}% over ${seen.swings.toLocaleString()} main-hand swings`
  return (
    <Tooltip title={tip}>
      <TableCell align="right">{text}</TableCell>
    </Tooltip>
  )
}

function FactsTable({ d }: { d: PetsData }): JSX.Element {
  const cap = levelCapNow()
  const [level, setLevel] = useState(() => Math.min(cap, Math.max(1, d.level ?? cap)))
  const [rank, setRank] = useState(() => d.setup.pets[0]?.rank ?? 0)
  const sort = useColumnSort(TABLE_SORT_KEYS.petsFacts, FACT_SORT)
  const rows = useMemo(
    () => sortByColumn(petFactRows({ mine: d.mine, level, rank, rankOf: d.rankOf, measuredDw: d.measuredDw }), sort.sort, factValue, (r) => r.family.name),
    [d.mine, d.rankOf, d.measuredDw, level, rank, sort.sort]
  )
  const head = (c: FactCol, label: string, right = false): JSX.Element => (
    <SortHeadCell col={c} state={sort} align={right ? 'right' : 'left'} testid={`pets-facts-sort-${c}`}>{label}</SortHeadCell>
  )
  return (
    <>
      <LevelRankSliders level={level} rank={rank} cap={cap} onLevel={setLevel} onRank={setRank} />
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" data-testid="pets-facts" sx={{ '& .MuiTableCell-root': { px: 0.5, fontSize: 13 } }}>
          <TableHead>
            <TableRow>
              {head('pet', 'Pet')}{head('pair', 'Classes')}{head('spell', 'Spell')}{head('own', 'Your rank')}{head('at', 'Cast at', true)}{head('level', 'Pet lvl', true)}
              {head('dmg', 'Damage', true)}{head('delay', 'Delay', true)}{head('dw', 'Dual wield', true)}{head('duals', 'Duals yet')}{head('cleave', 'Cleave', true)}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.family.id} selected={d.types.includes(r.family.id)} sx={{ opacity: r.yours ? 1 : 0.7 }} data-testid="pets-facts-row">
                {r.family.from === undefined ? (
                  <TableCell>{r.family.name}</TableCell>
                ) : (
                  <Tooltip title={r.family.from}>
                    <TableCell>{r.family.name}</TableCell>
                  </Tooltip>
                )}
                <TableCell>{r.family.pair.join('/')}</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>
                  <SpellName name={`${r.tier.spell}${r.rank > 0 ? ` ${romanRank(r.rank)}` : ''}`} testId="pets-facts-spell" />
                </TableCell>
                <TableCell>{r.ownRank === null ? <Typography variant="caption" color="text.secondary">not seen</Typography> : rankWord(r.ownRank)}</TableCell>
                <TableCell align="right">{r.tier.at}</TableCell>
                <Tooltip title={`Spell pet level ${String(r.tier.petLevel)} + rank ${String(r.rank)}, never above your level`}>
                  <TableCell align="right">{r.petLevel}</TableCell>
                </Tooltip>
                <Tooltip title={r.damage === null ? 'Not known yet: no source states this pet\'s damage' : `Base ${String(r.tier.dmg)} x (1 + ${String(r.rank)}/10), before the weapon`}>
                  <TableCell align="right">{r.damage === null ? 'unknown' : Math.round(r.damage * 10) / 10}</TableCell>
                </Tooltip>
                <TableCell align="right">{r.tier.delay === null ? 'unknown' : `${(r.tier.delay / 10).toFixed(1)} s`}</TableCell>
                <DwCell r={r} measured={d.measuredDw} />
                <TableCell>{r.dualsYet === 'unknown' ? 'unknown' : r.dualsYet === 'yes' ? 'yes' : `no (from lvl ${String(r.family.dualWieldFrom)})`}</TableCell>
                <Tooltip title="Cleave hits at the target per main-hand swing, measured for this kind of pet">
                  <TableCell align="right">{r.petLevel < 5 ? 'none yet' : r.cleave.toFixed(2)}</TableCell>
                </Tooltip>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </>
  )
}

/** "How this tab works": each rule the tab leans on as one plain sentence, closed by default. How sure we
 *  are and the evidence are developer notes (owner 2026-12-06: "These feel like developer messages that no one
 *  cares about"): they live in docs/community/agent/MEASURED.md and shared/pets/petRules.ts, not on screen. */
function HowItWorks(): JSX.Element {
  return (
    <details data-testid="pets-how-it-works">
      <summary style={{ cursor: 'pointer' }}>
        <Typography component="span" variant="subtitle2" sx={{ fontWeight: 700 }}>How this tab works</Typography>
      </summary>
      <Box component="ul" sx={{ m: 0, mt: 1, pl: 3 }}>
        {PET_RULE_LINES.map((rule) => (
          <Typography component="li" variant="body2" key={rule} sx={{ mb: 0.5 }}>{rule}</Typography>
        ))}
      </Box>
    </details>
  )
}

export function PetsFacts({ d }: { d: PetsData }): JSX.Element {
  const guide = wikiPageUrl('Pet Guide')
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }} data-testid="pets-facts-section">
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Pet facts</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          {'From the wiki '}
          {guide ? <Link href={guide} target="_blank" rel="noreferrer">Pet Guide</Link> : 'Pet Guide'}
          {'. Move the sliders to see the pet at another level or rank. Each rank adds a pet level (never above yours) and 10% fist damage; delay is fixed per pet.'}
        </Typography>
        <FactsTable d={d} />
      </Paper>
      <Paper variant="outlined" sx={{ p: 2 }}>
        <HowItWorks />
      </Paper>
    </Box>
  )
}
