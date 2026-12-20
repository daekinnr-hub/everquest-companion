// maps/world/WorldPanel.tsx — the World map's side panel: the route (stops, the steps done at each, the
// walk between) or, with a zone picked, that zone (its steps, the Wish list and Where to level lines when
// those layers are on, its neighbours, the nearest zones further on with something ready). A step opens
// its panel on the Quests tab; a zone's header jumps to its map.

import { type JSX } from 'react'
import { Box, Button, Chip, Link, Stack, Typography } from '@mui/material'
import type { LevelHere, WishHere } from '@shared/worldMap/layers'
import { levelLine } from '@shared/worldMap/layers'
import type { FurtherRow, NeighbourRow, StopRow } from '@shared/worldMap/panel'
import type { WorldStep } from '@shared/worldMap/steps'
import { ItemIcon } from '../../../lib/ItemIcon'
import { KnownItemTooltip } from '../../../lib/KnownItemTooltip'

/** The plan's quest colours (the Quests tab's plan dots). */
export const PLAN_COLORS = ['#d9b25f', '#6fb3d2', '#e07a6a', '#b39ddb', '#5fc4b8', '#e0a94a']

const dim = { color: 'text.secondary', fontSize: 12 } as const

export interface StepRowsProps {
  steps: readonly WorldStep[]
  plan: readonly string[]
  questName: (page: string) => string
  /** step key -> the stop it waited on */
  unlockedBy?: ReadonlyMap<string, number>
  onOpenStep: (key: string) => void
}

function Tag({ s, unlock }: { s: WorldStep; unlock: number | undefined }): JSX.Element {
  if (unlock !== undefined) return <Chip size="small" color="info" variant="outlined" label={`Unlocked at stop ${String(unlock)}`} sx={{ height: 18, fontSize: 11 }} />
  return s.ready ? <Chip size="small" color="success" variant="outlined" label="Ready" sx={{ height: 18, fontSize: 11 }} /> : <Chip size="small" color="warning" variant="outlined" label="Waits" sx={{ height: 18, fontSize: 11 }} />
}

export function StepRows({ steps, plan, questName, unlockedBy, onOpenStep }: StepRowsProps): JSX.Element {
  return (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {steps.map((s) => {
        const qi = plan.indexOf(s.quests[0] ?? '')
        const unlock = unlockedBy?.get(s.key)
        const waits = !s.ready && unlock === undefined && s.lacks.length > 0 ? ` on ${s.lacks.slice(0, 3).join('; ')}${s.lacks.length > 3 ? ' …' : ''}` : ''
        return (
          <Box component="li" key={s.key} sx={{ display: 'grid', gridTemplateColumns: '10px minmax(0,1fr)', gap: 1, py: 0.6, borderTop: 1, borderColor: 'divider', '&:first-of-type': { borderTop: 0 } }}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', mt: 0.9, bgcolor: qi >= 0 ? PLAN_COLORS[qi % PLAN_COLORS.length] : 'text.disabled' }} />
            <Box>
              <Link component="button" type="button" color="inherit" underline="hover" onClick={() => onOpenStep(s.key)} data-testid="world-step" data-key={s.key} sx={{ textAlign: 'left', fontSize: 13 }}>
                {s.verb}
              </Link>
              <Box sx={{ ...dim, display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}>
                <Tag s={s} unlock={unlock} />
                {waits !== '' && <span>{waits}</span>}
              </Box>
              <Box sx={dim}>
                {s.quests.map(questName).join(', ')}
                {s.npc === undefined ? '' : ` · ${s.npc}`}
              </Box>
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

export function StopCards({ rows, onZone, ...rest }: { rows: readonly StopRow[]; onZone: (zone: string) => void } & Omit<StepRowsProps, 'steps'>): JSX.Element {
  return (
    <>
      {rows.map((r) => (
        <Box key={r.no}>
          {r.travel !== '' && (
            <Box sx={{ ...dim, pl: 3.75, pt: 0.5 }} data-testid="world-stop-travel" data-ports={r.ports.length}>
              {r.travel}
            </Box>
          )}
          {r.trick !== undefined && (
            <Box sx={{ ...dim, pl: 3.75, color: 'info.main', cursor: 'help' }} title={r.trick.why} data-testid="world-stop-trick">
              {r.trick.text}
            </Box>
          )}
          <Box data-testid="world-stop" data-zone={r.zone} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, mt: 0.75, bgcolor: 'action.hover' }}>
            <Stack direction="row" spacing={1} onClick={() => onZone(r.zone)} sx={{ alignItems: 'center', px: 1.25, py: 0.75, cursor: 'pointer' }}>
              <Box sx={{ width: 22, height: 22, borderRadius: '50%', bgcolor: '#d9b25f', color: '#15130d', fontWeight: 700, fontSize: 12, display: 'grid', placeItems: 'center', flex: 'none' }}>{r.no}</Box>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{r.name}</Typography>
              <Box sx={{ ml: 'auto', fontSize: 12, color: 'success.main', whiteSpace: 'nowrap' }}>
                {r.steps.length} {r.steps.length === 1 ? 'step' : 'steps'}
                {r.unlocked > 0 ? ` (${String(r.unlocked)} unlocked)` : ''}
              </Box>
            </Stack>
            <Box sx={{ px: 1.25, pb: 0.75 }}>
              <StepRows steps={r.steps} {...rest} />
            </Box>
          </Box>
        </Box>
      ))}
    </>
  )
}

const KIND_WORD: Readonly<Record<NeighbourRow['kind'], string>> = { w: '', d: ', dock', p: ', portal' }

export function ZoneLists({ near, further, onZone }: { near: readonly NeighbourRow[]; further: readonly FurtherRow[]; onZone: (z: string) => void }): JSX.Element {
  const row = (id: string, name: string, counts: { n: number; ready: number }, right: string): JSX.Element => (
    <Box component="li" key={id}>
      <Box component="button" type="button" onClick={() => onZone(id)} data-testid="world-neighbour" sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', width: '100%', gap: 1, alignItems: 'baseline', px: 1, py: 0.6, borderRadius: 1, cursor: 'pointer', '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }}>
        <span>{name}</span>
        {counts.n > 0 && <Box component="span" sx={{ fontSize: 12, color: 'success.main' }}>{counts.ready} ready</Box>}
        {counts.n > 0 && <Box component="span" sx={dim}>of {counts.n}</Box>}
        <Box component="span" sx={{ ...dim, ml: 'auto', whiteSpace: 'nowrap' }}>{right}</Box>
      </Box>
    </Box>
  )
  return (
    <>
      {near.length > 0 && <Heading>Neighbours</Heading>}
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {near.map((x) => row(x.id, x.name, x, `1 hop${KIND_WORD[x.kind]}`))}
      </Box>
      {further.length > 0 && <Heading>Nearest further on</Heading>}
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {further.map((x) => row(x.id, x.name, x, `${String(x.hops)} hops via ${x.via}`))}
      </Box>
    </>
  )
}

export function Heading({ children }: { children: React.ReactNode }): JSX.Element {
  return <Typography sx={{ fontSize: 13, fontWeight: 600, color: 'text.secondary', mt: 2, mb: 0.75 }}>{children}</Typography>
}

export function WishList({ wishes, onOpenItem }: { wishes: readonly WishHere[]; onOpenItem: (name: string) => void }): JSX.Element {
  return (
    <>
      <Heading>On your wish list: {wishes.length}</Heading>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }} data-testid="world-wishes">
        {wishes.map((w) => (
          <Box component="li" key={w.itemKey} sx={{ py: 0.4, fontSize: 13 }}>
            <ItemIcon name={w.item} size={16} inline sx={{ mr: 0.5 }} />
            <KnownItemTooltip name={w.item} clickThrough>
              <Link component="button" type="button" color="secondary" onClick={() => onOpenItem(w.item)} data-testid="world-wish-item">
                {w.item}
              </Link>
            </KnownItemTooltip>
            <Box component="span" sx={dim}>{` · ${w.mob}`}</Box>
          </Box>
        ))}
      </Box>
    </>
  )
}

export function LevelHereLine({ level, onOpenLeveling }: { level: LevelHere; onOpenLeveling: () => void }): JSX.Element {
  return (
    <Box sx={{ mt: 1.25, fontSize: 13 }} data-testid="world-level-line">
      {levelLine(level)}{' '}
      <Link component="button" type="button" color="secondary" onClick={onOpenLeveling} sx={{ fontSize: 12 }}>
        Leveling tab
      </Link>
    </Box>
  )
}

export function ZoneHeader({ name, sub, onJump, onBack, back }: { name: string; sub: string; onJump: () => void; onBack: () => void; back: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
      <Box sx={{ minWidth: 0 }}>
        <Link component="button" type="button" color="inherit" underline="hover" onClick={onJump} data-testid="world-zone-jump" title="Open this zone's map" sx={{ fontSize: 18, fontWeight: 700, textAlign: 'left' }}>
          {name}
        </Link>
        <Box sx={dim}>{sub}</Box>
      </Box>
      <Box sx={{ ml: 'auto', display: 'flex', gap: 1, flex: 'none' }}>
        <Button size="small" variant="outlined" onClick={onJump} data-testid="world-zone-map">
          Zone map
        </Button>
        <Button size="small" color="inherit" onClick={onBack} data-testid="world-zone-back">
          {back}
        </Button>
      </Box>
    </Stack>
  )
}
