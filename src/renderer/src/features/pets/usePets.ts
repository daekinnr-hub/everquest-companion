// pets/usePets.ts: the Pets tab's inputs: the newest `/pet inventory check` (kept per character so
// an archived log does not lose it), the character's own inventory dump, the gear index, the
// loadout, the level, the pet spell ranks the log saw, and the tab's saved choices. The
// derivations are in shared/pets/.

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CharacterSnap } from '@shared/types'
import type { PetGearRead, PetSpellCast } from '@shared/characterTypes'
import type { ClassAbbr } from '@shared/classCombo'
import { observedRankRow } from '@shared/spellRanks'
import type { PetFamilyId } from '@shared/pets/petFacts'
import type { PetMode } from '@shared/pets/petScore'
import { defaultPetTypes, loadoutSince, petSetup, sanitizePetTypes, type PetSetup } from '@shared/pets/petSetup'
import { collectedNotOnPet, gearByKey, petWornRows, storageCandidates, type PetCandidate, type PetWornRow } from '@shared/pets/petPlan'
import { collectionCarryRows } from '@shared/owned'
import { ownedProcExaltations, refusedProcIds, type OwnedProcExaltation } from '@shared/pets/petProcs'
import { withoutPetCopies } from '@shared/pets/petSockets'
import type { CarryRow } from '@shared/carryAll'
import type { CharacterSheet } from '@shared/characterSheet'
import { useModule } from '../../lib/useModule'
import { useObservedSpellRanks } from '../../lib/useObservedSpellRanks'
import { useBoolPref, useRawPref } from '../combat/useCombatPrefs'
import { useComboSnap } from '../profiles/ClassComboData'
import { useCharacterSheet } from '../character/useCharacterSheet'
import { useGearIndex, useGearOwnership } from '../gear/gearData'
import { usePetClasses } from './usePetClasses'
import { parseStored, useKeptPetGear } from './keptPetGear'
import { useAutoReadout, usePetSockets, type PetSocketsApi } from './usePetSockets'

/** One live pet of yours, as the combat engine names it. */
export interface OwnPet {
  name: string
  kind: 'summoned' | 'charmed'
}

export interface PetsData {
  character: string | null
  /** your live claimed pets by name; empty when none is claimed yet */
  pets: OwnPet[]
  level: number | null
  /** the classes the Pet Den reads for: the ones set by hand on this tab, else the detected loadout */
  mine: ClassAbbr[]
  /** the loadout the app detects (log or /who), whether or not the tab follows it */
  detected: ClassAbbr[]
  /** true while the classes are set by hand for this character (Malkil, 2026-12-18); the tab says so */
  classesByHand: boolean
  /** set the classes by hand for this session: per character under `eq.pets.classes`, read by the Pet Den only; an empty list follows detection */
  setClasses: (next: ClassAbbr[]) => void
  /** drop the hand-set classes, so the tab follows detection again */
  followDetected: () => void
  /** keep the hand-set classes past the detection change the prompt asks about */
  keepClasses: () => void
  /** detection moved off the loadout it had when the classes were set by hand: the new classes, for the prompt; else null */
  classesMoved: ClassAbbr[] | null
  /** when the DETECTED loadout began (the class detection's current interval), or null */
  mineSince: number | null
  /** your observed rank number of a spell line (the cast line's suffix), or undefined */
  rankOf: (spell: string) => number | undefined
  gear: PetGearRead | null
  /** what sits in the pet's item sockets: a bag readout or notes by hand, per character */
  sockets: PetSocketsApi
  worn: PetWornRow[]
  storage: PetCandidate[]
  /** owned Proc Exaltations, for a pet weapon whose proc the pet is too low for */
  exaltations: OwnedProcExaltation[]
  /** the inventory dump's rows, the pet's own items left out while the newest dump is a socket readout's */
  carry: readonly CarryRow[]
  /** the inventory dump's time, or null when the character has none */
  dumpAt: string | null
  ready: boolean
  types: PetFamilyId[]
  setTypes: (ids: PetFamilyId[]) => void
  setup: PetSetup
  mode: PetMode
  setMode: (m: PetMode) => void
  includeWorn: boolean
  setIncludeWorn: (v: boolean) => void
  /** read off-hand swings from the logs' measures where they have one, else the guide's (owner, 2026-12-06: the guide is the default) */
  measuredDw: boolean
  setMeasuredDw: (v: boolean) => void
}

/**
 * Your live pets' names, read once from the combat snapshot when the tab opens, again when a new
 * check lands and when the window gets focus: pet names change only on a summon, so the tab does
 * not poll the meter.
 */
function useOwnPets(again: number | undefined): OwnPet[] {
  const [pets, setPets] = useState<OwnPet[]>([])
  const [focus, setFocus] = useState(0)
  useEffect(() => {
    const onFocus = (): void => setFocus((n) => n + 1)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])
  useEffect(() => {
    let alive = true
    window.eq
      .getCombatSnapshot({ maxSegments: 1, recent: false })
      .then((s) => {
        if (alive) setPets(s.ownPets ?? [])
      })
      .catch(() => {
        /* no engine yet: no names, the list says so */
      })
    return () => {
      alive = false
    }
  }, [again, focus])
  return pets
}

const NO_ROWS: readonly CarryRow[] = []
const NO_CASTS: readonly PetSpellCast[] = []

/** Your pet summon casts, newest first (engine `pet_summons.rs`): the pet you run and its rank. */
const petCastsOf = (who: CharacterSnap | null): readonly PetSpellCast[] => who?.petSpells ?? NO_CASTS

/**
 * The casts as one array while their names and times stay the same: every character snapshot (a zone,
 * a /loc) is a fresh copy, and a new array would set up the pets and climb Best gear's plan again.
 */
function useCasts(who: CharacterSnap | null): readonly PetSpellCast[] {
  const casts = petCastsOf(who)
  const key = casts.map((c) => `${c.name}@${String(c.ts)}`).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key is the content
  return useMemo(() => casts, [key])
}

/** The export's time, or null when there is none or it does not parse. */
function exportTime(sheet: CharacterSheet | null): number | null {
  const t = sheet ? Date.parse(sheet.loadedAt) : NaN
  return Number.isFinite(t) ? t : null
}

/**
 * The dump's rows, the pet's own items left out while the newest dump is a socket readout's (petSockets
 * `withoutPetCopies`). The guided bag readout is kept here by itself when the export is one
 * (usePetSockets `useAutoReadout`), read from the export's own rows. Then the collection book's pieces
 * (owner, 2026-12-08: collected items "can be take out and put back in at will"), from the one ownership
 * read every screen shares (shared/owned.ts), as an `In collection` lane, less any the pet wears.
 */
function usePetCarry(sheet: CharacterSheet | null, sockets: PetSocketsApi, gear: PetGearRead | null): readonly CarryRow[] {
  const exportAt = exportTime(sheet)
  const rows = sheet?.carry.rows ?? NO_ROWS
  useAutoReadout(sockets, gear, rows, exportAt)
  const rec = sockets.record
  const entries = useGearOwnership().payload.entries
  return useMemo(() => [...withoutPetCopies(rows, rec, exportAt, gear), ...collectedNotOnPet(collectionCarryRows(entries), gear)], [rows, rec, exportAt, gear, entries])
}

/** The pet's rows, its weapons marked where the game refused their proc since the check (petProcs `refusedProcIds`). */
function markRefused(rows: PetWornRow[], petLevel: number | null, refusedAt: number | undefined, checkAt: number | null): PetWornRow[] {
  const ids = refusedProcIds(rows, petLevel, refusedAt, checkAt)
  if (ids.size === 0) return rows
  return rows.map((r) => (r.candidate !== null && ids.has(r.candidate.id) ? { ...r, candidate: { ...r.candidate, refused: true } } : r))
}

/** The pet's check joined to the item data with its socket record, the refused weapons marked. */
function useWorn(rows: PetWornRow[], petLevel: number | null, who: CharacterSnap | null, gear: PetGearRead | null): PetWornRow[] {
  const refusedAt = who?.petProcRefusedAt
  const checkAt = gear?.ts ?? null
  return useMemo(() => markRefused(rows, petLevel, refusedAt, checkAt), [rows, petLevel, refusedAt, checkAt])
}

export function usePets(): PetsData {
  const who = useModule<CharacterSnap>('character')
  const gear = useKeptPetGear(who)
  const sockets = usePetSockets(who)
  const pets = useOwnPets(gear?.ts)
  const combo = useComboSnap()
  const ranks = useObservedSpellRanks()
  const { sheet, ready: sheetReady } = useCharacterSheet()
  const index = useGearIndex()
  const level = who?.level?.level ?? null
  // THE PET DEN'S OWN CLASS PICK (Malkil, 2026-12-18): the shared per-character pin under the tab's
  // own key, for the session, so a pick here moves the slot count, the class rule, the pet spells and
  // the wanted focus card here only. While nothing is set it follows the detected loadout, the same
  // array as before. A detection change after a pick is asked about (usePetClasses).
  const classPick = usePetClasses()
  const { mine, detected, byHand: classesByHand, set: setClasses, follow: followDetected, keep: keepClasses, moved: classesMoved } = classPick
  const byKey = useMemo(() => gearByKey(index.rows), [index.rows])
  const rows = useMemo(() => petWornRows(gear, byKey, sockets.record), [gear, byKey, sockets.record])
  const carry = usePetCarry(sheet, sockets, gear)
  const storage = useMemo(() => storageCandidates(carry, byKey), [carry, byKey])
  const exaltations = useMemo(() => ownedProcExaltations(carry, byKey), [carry, byKey])

  const [typesRaw, setTypesRaw] = useRawPref('eq.pets.types')
  const picked = useMemo(() => sanitizePetTypes(parseStored(typesRaw)), [typesRaw])
  const casts = useCasts(who)
  const types = useMemo(() => picked ?? defaultPetTypes(mine, level, casts), [picked, mine, level, casts])
  const typesKey = types.join(',')
  const rankOf = useCallback((spell: string) => observedRankRow(ranks, spell)?.rank, [ranks])
  const [measuredDw, setMeasuredDw] = useBoolPref('eq.pets.measuredDw', false)
  const setup = useMemo(() => petSetup(typesKey ? (typesKey.split(',') as PetFamilyId[]) : [], mine, level, { rankOf, casts, measuredDw }), [typesKey, mine, level, rankOf, casts, measuredDw])
  const worn = useWorn(rows, setup.petLevel, who, gear)
  const [tank, setTank] = useBoolPref('eq.pets.tankMode', false)
  const [includeWorn, setIncludeWorn] = useBoolPref('eq.pets.includeWorn', false)
  const setTypes = useCallback((ids: PetFamilyId[]) => setTypesRaw(JSON.stringify(ids)), [setTypesRaw])
  const setMode = useCallback((m: PetMode) => setTank(m === 'tank'), [setTank])
  const character = who?.character?.name ?? null
  const mineSince = loadoutSince(combo)
  const dumpAt = sheet?.loadedAt ?? null
  const ready = sheetReady && index.ready
  const mode: PetMode = tank ? 'tank' : 'damage'
  // One object while nothing in it changed: the Pet Den's sections are memoized on it, so a section
  // switch re-renders only the section coming into view (PetsView `Kept`).
  return useMemo(
    () => ({ character, pets, level, mine, detected, classesByHand, setClasses, followDetected, keepClasses, classesMoved, mineSince, rankOf, gear, sockets, worn, storage, exaltations, carry, dumpAt, ready, types, setTypes, setup, mode, setMode, includeWorn, setIncludeWorn, measuredDw, setMeasuredDw }),
    [character, pets, level, mine, detected, classesByHand, setClasses, followDetected, keepClasses, classesMoved, mineSince, rankOf, gear, sockets, worn, storage, exaltations, carry, dumpAt, ready, types, setTypes, setup, mode, setMode, includeWorn, setIncludeWorn, measuredDw, setMeasuredDw]
  )
}
