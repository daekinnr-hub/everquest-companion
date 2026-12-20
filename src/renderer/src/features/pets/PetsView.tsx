// pets/PetsView.tsx: the Pets tab, headed "Pet Den" (owner, 2026-12-04): your pets and what they
// wear, the best gear for them from your own storage, everything in storage they can wear, and
// the pet wishlist. A Best in slot section ranks every item in the game for them. One search box and slot filter serve the storage table and the wishlist.
// Plan: docs/community/plans/2026-12-04-pets-tab.md. Fork issue #18.

import { memo, useCallback, useMemo, useState, type JSX, type ReactNode } from 'react'
import { Box, CircularProgress, Link, MenuItem, Stack, Tab, TextField } from '@mui/material'
import { SectionTabs } from '../../components/SectionTabs'
import { AreaTitle } from '../../components/AreaTitle'
import { EQUIP_SLOTS, type EquipSlot } from '@shared/planner/types'
import { wikiPageUrl } from '@shared/wiki'
import type { AppRouting } from '../../appRouting'
import { OriginBack } from '../../lib/OriginBack'
import { useFilterState } from '../../lib/useViewHistory'
import { SearchField } from '../../lib/SearchField'
import { PetsNavContext, type PetsFilter, type PetsNav } from './petsBits'
import { PetsYour } from './PetsYour'
import { PetsPlan } from './PetsPlan'
import { PetsStorage } from './PetsStorage'
import { PetsWish } from './PetsWish'
import { PetsFacts } from './PetsFacts'
import { PetExaltations } from './PetExaltations'
import { PetsBis } from './PetsBis'
import { PetsOpenExaltContext } from './PetExaltationsProcs'
import { useRawPref } from '../combat/useCombatPrefs'
import { usePets, type PetsData } from './usePets'
import { useWhileShown } from './useWhileShown'
import { ClearFilters } from '../../lib/ClearFilters'

/** The tab's doors out: pet buffs, the pet's damage on Combat, the Pet Guide. */
function OutLinks({ nav }: { nav: PetsNav }): JSX.Element {
  const guide = wikiPageUrl('Pet Guide')
  return (
    <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', ml: 'auto', fontSize: 12 }} data-testid="pets-out-links">
      {/* one link colour for the three (the visual review, 2026-12-12): the header's links are links, not row names */}
      {nav.openView && (
        <Link component="button" type="button" underline="hover" onClick={() => nav.openView?.('buffs')} sx={{ fontSize: 12, verticalAlign: 'baseline' }}>
          Pet buffs
        </Link>
      )}
      {nav.openView && (
        <Link component="button" type="button" underline="hover" onClick={() => nav.openView?.('combat')} sx={{ fontSize: 12, verticalAlign: 'baseline' }}>
          Pet damage
        </Link>
      )}
      {guide && (
        <Link href={guide} target="_blank" rel="noreferrer" underline="hover" sx={{ fontSize: 12 }}>
          Pet Guide (wiki)
        </Link>
      )}
    </Stack>
  )
}

function SearchBar({ f, setF }: { f: PetsFilter; setF: (f: PetsFilter) => void }): JSX.Element {
  return (
    <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }} data-testid="pets-search-bar">
      <SearchField
        query={f.query}
        onChange={(query) => setF({ ...f, query })}
        placeholder="Search storage and wishlist: name, slot, stat (haste, str)"
        testid="pets-search"
        clearTestid="pets-search-clear"
        ariaLabel="Search the pet's storage and wishlist"
        clearLabel="Clear the search"
        sx={{ width: 380 }}
      />
      <TextField select size="small" label="Slot" value={f.slot} onChange={(e) => setF({ ...f, slot: e.target.value as EquipSlot | 'ALL' })} sx={{ minWidth: 130 }} slotProps={{ htmlInput: { 'data-testid': 'pets-slot' } }}>
        <MenuItem value="ALL">All slots</MenuItem>
        {EQUIP_SLOTS.map((s) => (
          <MenuItem key={s} value={s}>{s}</MenuItem>
        ))}
      </TextField>
      <ClearFilters view="pets" />
    </Stack>
  )
}

type Section = 'gear' | 'bis' | 'facts' | 'exalt'
const SECTIONS: readonly [Section, string][] = [['gear', 'Gear'], ['bis', 'Best in slot'], ['facts', 'Pet facts'], ['exalt', 'Exaltations']]

/** A setter that writes one value to a pref, the same function every render. */
function useRawSetter(key: string, value: string): () => void {
  const [, setRaw] = useRawPref(key)
  return useCallback(() => setRaw(value), [setRaw, value])
}

/** The section in view, remembered; anything unknown reads as Gear. */
function useSection(): [Section, (s: Section) => void] {
  const [raw, setRaw] = useRawPref('eq.pets.section')
  const s: Section = raw === 'bis' || raw === 'facts' || raw === 'exalt' ? raw : 'gear'
  return [s, (v) => setRaw(v)]
}

/**
 * A section stays mounted once opened and is only hidden while another is in view, so a switch back
 * shows it at once instead of building its tables and plans again (owner, 2026-12-06: "The pet den
 * tab is RIDICULOUSLY slow switching between tabs"; tests/e2e/petsSwitchProbe.mts has the numbers).
 * Plain `display: none`, not React's `Activity`: Activity takes a hidden section's effects down and
 * puts them back on every switch, which cost about 80 ms of script for the storage table's rows. A
 * section never opened is not built at all; the sections are memoized and a hidden one keeps the data it
 * had (useWhileShown.ts), so it renders again only when it is next in view.
 */
function Kept({ on, children }: { on: boolean; children: ReactNode }): JSX.Element | null {
  const [seen, setSeen] = useState(on)
  if (on && !seen) setSeen(true)
  if (!seen && !on) return null
  return <Box sx={{ display: on ? 'flex' : 'none', flexDirection: 'column', gap: 2 }}>{children}</Box>
}

/** The Gear section: your pets, Best gear, storage and the pet wishlist. Memoized: a section switch passes the same props. */
const GearSection = memo(function GearSection({ d, filter, setFilter, openExalt }: { d: PetsData; filter: PetsFilter; setFilter: (f: PetsFilter) => void; openExalt: () => void }): JSX.Element {
  return (
    <>
      {/* Side by side while both fit; the Best gear card asks for its table's width (PetsPlan `planCardPx`), so
          under it the row wraps and the card stacks below Your pets (owner, 2026-12-12), never squeezing its table. */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start' }}>
        <Box sx={{ flex: '1 1 460px', minWidth: 0 }}>
          <PetsYour d={d} />
        </Box>
        {/* Best gear's proc swap list links to the Exaltations section. */}
        <PetsOpenExaltContext.Provider value={openExalt}>
          <PetsPlan d={d} />
        </PetsOpenExaltContext.Provider>
      </Box>
      <SearchBar f={filter} setF={setFilter} />
      <PetsStorage storage={d.storage} setup={d.setup} includeWorn={d.includeWorn} dumpAt={d.dumpAt} filter={filter} />
      <PetsWish d={d} filter={filter} />
    </>
  )
})
const BisSection = memo(PetsBis)
const FactsSection = memo(PetsFacts)
const ExaltSection = memo(PetExaltations)

export default function PetsView({ routing }: { routing?: AppRouting }): JSX.Element {
  const d = usePets()
  const [section, setSection] = useSection()
  // The search and the slot ride the history entry a link leaves (lib/viewHistory.ts).
  const [filter, setFilter] = useFilterState<PetsFilter>('pets', 'filter', { query: '', slot: 'ALL' })
  const nav = useMemo<PetsNav>(
    () => (routing ? { openLoot: routing.openLoot, openView: routing.openViewBack, openMob: routing.openMob, openZone: routing.openMapZone } : {}),
    [routing]
  )
  // Stable, so the memoized sections see the same props across a switch.
  const toExalt = useRawSetter('eq.pets.section', 'exalt')
  const toGear = useRawSetter('eq.pets.section', 'gear')
  const gearData = useWhileShown(d, section === 'gear')
  const factsData = useWhileShown(d, section === 'facts')
  const exaltData = useWhileShown(d, section === 'exalt')
  return (
    <PetsNavContext.Provider value={nav}>
      <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2 }} data-testid="pets-view" data-stable-gutter>
        <AreaTitle
          title="Pet Den"
          caption={`Gear your pet from ${d.character ? `${d.character}'s` : 'your'} own storage: worn, bags, bank, shared bank, key rings.`}
          // Reached by a link (Combat's PET row, Buffs, a spell set): Back returns there.
          start={routing !== undefined ? <OriginBack nav={routing.nav} testId="pets-origin-back" /> : undefined}
        >
          {!d.ready && <CircularProgress size={14} />}
          <OutLinks nav={nav} />
        </AreaTitle>
        <SectionTabs value={section} onChange={(_, v: Section) => setSection(v)}>
          {SECTIONS.map(([id, label]) => (
            <Tab key={id} value={id} label={label} data-testid={`pets-section-${id}`} />
          ))}
        </SectionTabs>
        <Kept on={section === 'gear'}>
          <GearSection d={gearData} filter={filter} setFilter={setFilter} openExalt={toExalt} />
        </Kept>
        <Kept on={section === 'bis'}>
          <BisSection d={d} on={section === 'bis'} onOpenGear={toGear} />
        </Kept>
        <Kept on={section === 'facts'}>
          <FactsSection d={factsData} />
        </Kept>
        <Kept on={section === 'exalt'}>
          <ExaltSection d={exaltData} onOpenGear={toGear} />
        </Kept>
      </Box>
    </PetsNavContext.Provider>
  )
}
