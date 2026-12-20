// useStatLineValues.ts — the data behind the one-line overlay (owner, 2026-11-27).
//
// One hook per source, each switched off unless a picked stat needs it: an unpicked stat costs no
// read and no poll (the combat poll, the loot frames, the seconds clock). The values come from
// statLineCells.ts, which reads each from the code its home surface runs.

import { useMemo } from 'react'
import type { BuffsSnap, CharacterSnap, LootEvent, LootSnap } from '@shared/types'
import type { BuffTimersSnap } from '@shared/buffTimers'
import { EMPTY_RESPAWN_SNAP, type RespawnSnap } from '@shared/respawn'
import { EMPTY_ROSTER } from '@shared/roster'
import { buffsRunningOut, respawnsHere } from '@shared/overviewCards'
import { newestSessionMark, resolveSlice, resolveSliceId } from '@shared/timeslice'
import { attributeSales } from '@shared/coinAttribution'
import type { StatLineId } from '@shared/statLine'
import type { XpRowId } from '@shared/xpOverlay'
import { dataBounds } from '../features/leveling/zoneBands'
import { useScopeSelection } from '../features/timeslice/useScopeSelection'
import { useSessionMarks } from '../features/timeslice/useSessionMarks'
import { useBuffAllow } from '../features/buffs/useBuffAllow'
import { fmtDuration } from '../features/buffs/format'
import { useSecondsClock } from '../lib/useSecondsClock'
import { useOverlayModule } from './useOverlayModule'
import { useOverlayCombat } from './useOverlayCombat'
import { useDpsMode } from '../features/combat/useCombatPrefs'
import { useOverlayProgression, useSettledProgression, useSlowClock } from './XpOverlay'
import { xpOverlayView } from './xpRows'
import {
  buffValue,
  dpsValue,
  paceValues,
  respawnValue,
  xpValues,
  zoneValue,
  type StatValue
} from './statLineCells'

type Values = Partial<Record<StatLineId, StatValue>>

const NO_LOOT: LootEvent[] = []
const NO_CHARACTER: CharacterSnap = { character: null }
const NO_EXTRA: readonly number[] = []
const EMPTY_BUFFS: BuffsSnap = { active: [], stats: {} }
const EMPTY_TIMERS: BuffTimersSnap = { holds: [], ends: [] }
/** The stats read off the progression record. */
const PROGRESS_IDS: readonly StatLineId[] = ['xp', 'aa', 'eta', 'coin', 'kills', 'motes', 'frags']
/** The per-hour counts over the slice (`paceValues`). */
const PACE_IDS: readonly StatLineId[] = ['kills', 'motes', 'frags']
/** The XP overlay rows the line reads (its 'xp' row carries both the level and the AA pace). */
const XP_ROWS: XpRowId[] = ['xp', 'eta', 'coin']

/**
 * XP, AA, time to level and coin: the XP overlay's own rows; kills, motes and fragments per hour:
 * counts over the same slice. All over the XP overlay's default slice (this zone this session), on
 * the app-wide basis and tier choice. The zone rides along: it is the character module, which this
 * hook reads anyway for the level.
 */
function useProgressValues(ids: readonly StatLineId[]): Values {
  const progOn = PROGRESS_IDS.some((id) => ids.includes(id))
  const lootOn = ids.includes('coin') || ids.includes('motes') || ids.includes('frags')
  const paceOn = PACE_IDS.some((id) => ids.includes(id))
  const now = useSlowClock()
  const prog = useSettledProgression(useOverlayProgression(progOn), now)
  const loot = useOverlayModule<LootSnap>('loot', NO_LOOT, lootOn)
  const who = useOverlayModule<CharacterSnap>('character', NO_CHARACTER)
  const { zoneScope, basis } = useScopeSelection(window.eqOverlay)
  // The newest New session press starts the session too (fork #16; `sessionStartOf`).
  const mark = newestSessionMark(useSessionMarks(window.eqOverlay).marks)
  const slice = useMemo(() => {
    const bounds = dataBounds(prog, NO_EXTRA)
    return resolveSlice({ snap: prog, bounds, id: resolveSliceId('zoneSession', prog, bounds, mark), zoneScope, sessionMark: mark })
  }, [prog, zoneScope, mark])
  return useMemo(() => {
    const zone = zoneValue(who.zone)
    if (!progOn) return { zone }
    const view = xpOverlayView({ snap: attributeSales(prog, loot), loot, slice, visible: XP_ROWS, level: who.level, basis })
    const pace = paceOn ? paceValues({ snap: prog, loot, slice, basis }) : {}
    return { zone, ...xpValues(view), ...pace }
  }, [progOn, paceOn, prog, loot, slice, who.zone, who.level, basis])
}

/** Your DPS in the fight the meters show; no combat poll unless DPS is picked. */
function useDpsValue(on: boolean): StatValue {
  const snap = useOverlayCombat(undefined, on)
  // The meters' DPS mode (Fight | Active | Both), so the line states the number the meter shows.
  const [mode] = useDpsMode()
  return useMemo(() => dpsValue(snap?.selected, snap?.roster ?? EMPTY_ROSTER, mode), [snap, mode])
}

/** The buff ending soonest, from the Buffs overlay's rows and allow-list. */
function useBuffValue(on: boolean): StatValue {
  const buffs = useOverlayModule<BuffsSnap>('buffs', EMPTY_BUFFS, on)
  const timers = useOverlayModule<BuffTimersSnap>('buffTimers', EMPTY_TIMERS, on)
  const { prefs: allow } = useBuffAllow(window.eqOverlay)
  const nowMs = useSecondsClock(on && (buffs.active.length > 0 || timers.holds.length > 0))
  return useMemo(() => buffValue(buffsRunningOut({ buffs, timers, allow }, nowMs, 1)[0]), [buffs, timers, allow, nowMs])
}

/** The first watched mob with a live clock in this zone, in the Timers tab's order. */
function useRespawnValue(on: boolean): StatValue {
  const snap = useOverlayModule<RespawnSnap>('respawn', EMPTY_RESPAWN_SNAP, on)
  const nowMs = useSecondsClock(on && snap.rows.length > 0)
  return useMemo(() => respawnValue(respawnsHere(snap, nowMs, fmtDuration, 1).rows[0]), [snap, nowMs])
}

/** Every picked stat's reading. Unpicked ones are absent or the em-dash. */
export function useStatLineValues(ids: readonly StatLineId[]): Values {
  const progress = useProgressValues(ids)
  const dps = useDpsValue(ids.includes('dps'))
  const buff = useBuffValue(ids.includes('buff'))
  const respawn = useRespawnValue(ids.includes('respawn'))
  return useMemo(() => ({ ...progress, dps, buff, respawn }), [progress, dps, buff, respawn])
}
