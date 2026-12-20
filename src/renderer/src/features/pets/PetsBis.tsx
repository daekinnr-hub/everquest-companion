// pets/PetsBis.tsx: the Pet Den's Best in slot section (Malkil, 2026-12-12: "Include a BiS tab as
// well, structured similar to the Gear BiS tab"): one card per pet slot with the best set from every
// item in the game the pets can use, by the Pet Den's own Damage / Tank scores (shared/pets/petSheet.ts).
// The cards, buttons and hover are the Gear sheet's (gear/BisParts.tsx); the excluded items are the
// pets' own list, since an item bad for you may be right for a pet.
//
// IT SEARCHES ALL THE GAME'S ITEMS, so it is worked out when the section is first opened, after the
// section has drawn (the deferred value starts empty), and while another section shows it keeps the
// data it had: a Damage / Tank click on the Gear section does not pay for a sheet nobody sees.

import { memo, useContext, useDeferredValue, useMemo, type JSX } from 'react'
import { Box, CircularProgress, Paper, Stack, Typography } from '@mui/material'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { petSlotCount } from '@shared/pets/petFacts'
import { petNotes, petUse } from '@shared/pets/petPlan'
import { isAmplified, type ItemUpgradeState } from '@shared/itemUpgrade'
import type { PetSheet, PetSheetCard, PetSheetItem, PetSheetWorn } from '@shared/pets/petSheet'
import type { PetMode } from '@shared/pets/petScore'
import { isLoreRow } from '@shared/planner/bisSheet'
import { sourceMob, sourceText } from '@shared/planner/sourceText'
import type { EquipSlot } from '@shared/planner/types'
import { CellLink } from '../../lib/CellLink'
import { placeLabel, useItemPlaceOf } from '../../lib/mobPlaces'
import { CardTags, CompareLine, CompareTable, ItemLine, NextBestList, NextBestRow, ownedTag, SheetCard, SheetGrid, SourceLine, useSheetCardMin, type CardTag, type ItemDoors } from '../gear/BisParts'
import { ExcludedChip } from '../gear/BisExcluded'
import { replacedTag, tradeTag, unknownSourceTag, type LootedItem } from '../gear/BisTags'
import { useLootedItem } from '../../lib/lootedByYou'
import { hasteNote, plusHead } from '../gear/bisText'
import { usePetExcludedItems } from '../gear/excludedItems'
import { useGearIndex, useUpgradeState } from '../gear/gearData'
import { EraFilterChip } from '../../components/EraFilterChip'
import UpgradeSlider from '../gear/UpgradeSlider'
import { useBisWishes } from '../gear/useBisWishes'
import { HANDS_WEAPON_WORDS, petStatPairs, petStats, petStatText } from './petBisText'
import { isHandsWeapon } from '../../../../shared/planner/handsWeapon'
import { NOTE_COLOR, PetCheck, PetModeToggle, PetsNavContext, SCORE_TIP } from './petsBits'
import { useWhileShown } from './useWhileShown'
import { usePetSheet } from './usePetSheet'
import { usePetEraSwitch } from './usePetEra'
import type { PetsData } from './usePets'

const PETS_LIKE_FOR_LIKE = "Every item, your pet's too, is scored at this tier."

/** What a card reads beside its own item. */
interface CardContext {
  d: PetsData
  doors: ItemDoors
  /** the tier both sides are scored at */
  plus: number
  /** the slider's Amplified box is on (+11 only) */
  amplified: boolean
  /** has this character looted the item (the "?" stays off then) */
  looted: LootedItem
}

/** Why an item's haste counts less than it states in this set; Tank counts no haste at all. */
function hasteWords(item: PetSheetItem, mode: PetMode): string | undefined {
  const haste = item.cand.row.stats.HASTE
  return mode === 'tank' ? undefined : hasteNote(haste, Math.max(0, (haste ?? 0) - item.otherHaste), item.otherHaste)
}

/**
 * On your pet, Lore, owned (with its place in the hover), and the pets' own notes: your class, deity, you wear it. The
 * Gear sheet's order (2026-12-16 review), and as there one worn by you says "you wear it" alone, never "owned" as well.
 * `placeAt`: the item's place chip (Raid / Dungeon Crawl loot) stands after the "$", "?" and "replaced by", before the notes.
 */
function tagsOf({ cand, owned }: PetSheetItem, { d, looted }: Pick<CardContext, 'd' | 'looted'>): { tags: CardTag[]; placeAt: number } {
  const tags: CardTag[] = []
  if (cand.onPet) tags.push({ label: 'on pet', color: 'success' })
  if (isLoreRow(cand.row)) tags.push({ label: 'Lore', color: 'warning' })
  if (owned && !cand.worn) tags.push(ownedTag(cand.note ?? null, cand.where))
  // the Gear sheet's "$" (tradeable, a mob drops it), "?" (nothing says where to get it) and "replaced by X" (held, a newer item replaced it)
  for (const t of [tradeTag(cand.row), unknownSourceTag(cand.row, looted), replacedTag(cand.row)]) if (t !== null) tags.push(t)
  const placeAt = tags.length
  for (const n of petNotes(cand, petUse(cand.row, d.setup.rule))) tags.push({ label: n.text, color: NOTE_COLOR[n.kind], title: n.tip })
  return { tags, placeAt }
}

/** What the pet wears there, in the hover. */
function WornLines({ worn, same, known }: { worn: PetSheetWorn | undefined; same: boolean; known: boolean }): JSX.Element {
  if (same) return <Typography variant="caption" sx={{ color: 'success.main' }}>Your pet already wears this.</Typography>
  if (!known) return <Typography variant="caption" sx={{ color: 'text.secondary' }}>What your pet wears is not read yet.</Typography>
  if (worn === undefined) return <Typography variant="caption" sx={{ color: 'text.secondary' }}>Your pet wears nothing here.</Typography>
  return (
    <>
      <CompareLine label="On pet:" name={worn.label} score={worn.item?.score} />
      {worn.item === undefined && <Typography variant="caption" sx={{ color: 'text.secondary' }}>Your pet gets nothing from it: its classes do not fit, or the item data does not know it.</Typography>}
    </>
  )
}

/** A next best's name on the hover: the item, or the pair it brings in a two-hander's place. */
function pairName({ cand, pair }: PetSheetItem): string {
  if (pair === undefined) return cand.row.name
  return pair.twin ? `${cand.row.name} ×2` : `${cand.row.name} + ${pair.off.cand.row.name}`
}

/** A pair in the hover: its off hand, what gave way for it, and what its score means. */
function PairLines({ item, at }: { item: PetSheetItem; at: CardContext }): JSX.Element | null {
  const { pair } = item
  if (pair === undefined) return null
  const { mode, setup } = at.d
  const offStats = petStats(pair.off.cand.row, 'SECONDARY', mode, setup.ctx).map((s) => `${s.label} ${petStatText(s)}`).join('  ·  ')
  const room = pair.displaces === undefined ? 'a free pet slot holds the second hand' : `${pair.displaces.row.name} leaves the set to free a pet slot for it`
  return (
    <>
      <Typography variant="caption" data-testid="pets-bis-pair">{`Secondary: ${pair.twin ? 'a second one' : pair.off.cand.row.name}${offStats === '' ? '' : ` (${offStats})`}.`}</Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>{`Scored as a pair in the two-hander's place, ${room}; the rest of the set is kept.`}</Typography>
      {pair.off.owned && <Typography variant="caption" sx={{ color: 'success.main' }}>{`You have the off hand: ${pair.off.cand.where}`}</Typography>}
    </>
  )
}

/** The hover: an item against what the pet wears there, both at the slider's tier, and where it drops. */
function PetCompare({ item, slot, worn, label, at }: { item: PetSheetItem; slot: EquipSlot; worn: PetSheetWorn | undefined; label: string; at: CardContext }): JSX.Element {
  const { mode, setup, gear } = at.d
  const same = item.cand.onPet || worn?.item?.cand.row.key === item.cand.row.key
  const stats = petStats(item.cand.row, slot, mode, setup.ctx)
  const pairs = petStatPairs(stats, worn?.item === undefined ? [] : petStats(worn.item.cand.row, slot, mode, setup.ctx))
  const haste = hasteWords(item, mode)
  return (
    <Stack spacing={0.5} sx={{ p: 0.5, minWidth: 260, maxWidth: 380 }} data-testid="bis-compare">
      <WornLines worn={worn} same={same} known={gear !== null} />
      <CompareLine label={`${label}:`} name={pairName(item)} score={item.score} />
      <PairLines item={item} at={at} />
      {slot === 'HANDS' && isHandsWeapon(item.cand.row) && <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="pets-bis-hands-weapon">{HANDS_WEAPON_WORDS}</Typography>}
      {!same && pairs.length > 0 && <CompareTable rows={pairs} head={item.pair === undefined ? label : 'Primary'} against="On pet" />}
      {haste !== undefined && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{haste}</Typography>}
      {item.owned && <Typography variant="caption" sx={{ color: 'success.main' }}>{`You have one: ${item.cand.where}`}</Typography>}
      <SourceLine text={sourceText(item.cand.row)} item={item.cand.row.name} mob={sourceMob(item.cand.row)} />
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>{`${plusHead(at.plus, at.amplified)}.`}</Typography>
    </Stack>
  )
}

/** A twin pair's mark after the name: two of the item, one in each hand. */
const TWIN: CardTag = { label: '×2', color: 'default', title: 'Two of it, one in each hand, in the two-hander’s place', testId: 'pets-bis-twin' }

/** The words under a next best's name: owned, and for a pair its off hand and what leaves the set for it. */
/** After a Next best name: "×2" for a twin pair, then the Gear sheet's "$" (tradeable) and "?" (nothing says where to get it). */
function badgesOf(n: PetSheetItem, looted: LootedItem): CardTag[] {
  return [n.pair?.twin === true ? TWIN : null, tradeTag(n.cand.row), unknownSourceTag(n.cand.row, looted)].filter((t): t is CardTag => t !== null)
}

function nextNotes(n: PetSheetItem): JSX.Element | null {
  const { pair } = n
  const words = [
    ...(pair !== undefined && !pair.twin ? [{ text: `+ ${pair.off.cand.row.name}`, color: 'text.secondary' }] : []),
    ...(pair?.displaces === undefined ? [] : [{ text: `for ${pair.displaces.row.name}`, color: 'text.secondary' }]),
    ...(n.owned ? [{ text: pair?.twin === true && !pair.off.owned ? '1 owned' : 'owned', color: 'success.main' }] : []),
    ...(n.cand.row.replacedBy === undefined ? [] : [{ text: replacedTag(n.cand.row)?.label ?? '', color: 'warning.main' }])
  ]
  if (words.length === 0) return null
  return (
    <>
      {words.map((w) => (
        <Typography key={w.text} variant="caption" sx={{ color: w.color }}>
          {w.text}
        </Typography>
      ))}
    </>
  )
}

/** The next five for the same wear slot; the one the pet wears is marked. On a two-hander's card a one-hander comes with its off hand. */
function PetNextBest({ card, slot, at, onInner }: { card: PetSheetCard; slot: EquipSlot; at: CardContext; onInner: (on: boolean) => void }): JSX.Element {
  const wornKey = card.worn?.item?.cand.row.key
  return (
    <NextBestList label={`Next best, ${slot}`} empty={card.next.length === 0} onInner={onInner}>
      {card.next.map((n) => (
        <NextBestRow
          key={n.cand.id}
          row={n.cand.row}
          mark={n.cand.row.key === wornKey ? 'on pet' : undefined}
          badges={badgesOf(n, at.looted)}
          score={n.score}
          doors={at.doors}
          compare={<PetCompare item={n} slot={slot} worn={card.worn} label="Next best" at={at} />}
          notes={nextNotes(n)}
        />
      ))}
    </NextBestList>
  )
}

const NOTHING_MORE: Readonly<Record<PetMode, string>> = { damage: 'Nothing more adds damage.', tank: 'Nothing more adds tank points.' }

function PetCardBody({ item, slot, at }: { item: PetSheetItem; slot: EquipSlot; at: CardContext }): JSX.Element {
  const { mode, setup } = at.d
  const haste = hasteWords(item, mode)
  return (
    <>
      <ItemLine row={item.cand.row} doors={at.doors} />
      <CardTags {...tagsOf(item, at)} item={item.cand.row} />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>{petStats(item.cand.row, slot, mode, setup.ctx).map((s) => `${s.label} ${petStatText(s)}`).join('  ·  ')}</Typography>
      {haste !== undefined && <Typography variant="caption" sx={{ color: 'text.disabled' }}>{haste}</Typography>}
    </>
  )
}

/** One pet slot: its item, or that nothing more helps. Amber when the pet's check is read and it does not wear the item. */
function PetCard({ card, at, open, onToggle }: { card: PetSheetCard; at: CardContext; open: boolean; onToggle: () => void }): JSX.Element {
  const { order, slot, pick, worn } = card
  if (slot === undefined || pick === undefined) {
    return (
      <Box data-testid="pets-bis-empty-slot" sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
        <Typography variant="overline" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>{`Pet slot ${String(order)}`}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{NOTHING_MORE[at.d.mode]}</Typography>
      </Box>
    )
  }
  return (
    <SheetCard
      cell={slot}
      label={`Pet slot ${String(order)} · ${slot}`}
      score={pick.score}
      differs={at.d.gear !== null && !pick.cand.onPet}
      worn={worn !== undefined}
      open={open}
      onToggle={onToggle}
      compare={<PetCompare item={pick} slot={slot} worn={worn} label="Best" at={at} />}
      next={(onInner) => <PetNextBest card={card} slot={slot} at={at} onInner={onInner} />}
    >
      <PetCardBody item={pick} slot={slot} at={at} />
    </SheetCard>
  )
}

/** The ways back to what the sheet leaves out (owner, 2026-12-15: nothing is hidden without one), each switch's count. */
interface SheetShows {
  /** the Era chip's Current era off: it lists what is not out yet */
  era: () => void
}

/**
 * What each rule alone keeps off the sheet; the Era menu's ticks have no single switch, so its count names the chip.
 * Replaced items are removed data with no count (owner, 2026-12-15: "we never want to see replaced items").
 */
function SheetHidden({ sheet, show }: { sheet: PetSheet; show: SheetShows }): JSX.Element | null {
  if (sheet.hiddenEra + sheet.hiddenReleases === 0) return null
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
      <HiddenByFiltersNote count={sheet.hiddenEra} reason="not out yet or undated" onShow={show.era} title="The Era chip's 'Also show what is not out yet' lists them." testId="pets-bis-not-out-hidden" />
      <HiddenByFiltersNote count={sheet.hiddenReleases} reason="left out by the Era chip" title="Tick their release on the Era chip to list them." testId="pets-bis-releases-hidden" />
    </Stack>
  )
}

/** The cards, worked out from the deferred data: the controls above answer at once and these follow. */
const Sheet = memo(function Sheet({ d, tier, era, show, excluded, wishes, onOpenLoot }: { d: PetsData; tier: ItemUpgradeState; era: boolean; show: SheetShows } & ItemDoors): JSX.Element {
  const { rows } = useGearIndex()
  const state = useDeferredValue(tier)
  const eraOnly = useDeferredValue(era)
  const keys = useDeferredValue(excluded.keys)
  const sheet = usePetSheet(d, rows, { state, eraOnly, excluded: keys })
  const looted = useLootedItem()
  const at: CardContext = { d, plus: state.full, amplified: isAmplified(state), doors: { wishes, excluded, onOpenLoot }, looted }
  const word = d.mode === 'tank' ? 'Tank' : 'Damage'
  const placeOf = useItemPlaceOf()
  // What each card draws on a line of its own, for the cards' least width (BisParts.tsx `useSheetCardMin`).
  const lines = useMemo(
    () =>
      sheet.cards.map((c) => {
        const wornKey = c.worn?.item?.cand.row.key
        const rows = c.next.map((n) => ({ name: n.cand.row.name, mark: n.cand.row.key === wornKey ? 'on pet' : undefined, badge: badgesOf(n, looted).map((t) => t.label).join(' ') || undefined, place: placeLabel(placeOf(n.cand.row)), score: n.score.toFixed(1) }))
        return { head: c.pick === undefined ? [] : [c.pick.cand.row.name], rows }
      }),
    [sheet.cards, placeOf, looted]
  )
  const min = useSheetCardMin(lines)
  return (
    <Stack spacing={1}>
      <Typography variant="body2" title={SCORE_TIP[d.mode]} data-testid="pets-bis-summary">
        <b>{`${word} ${String(Math.round(sheet.total))}`}</b>
        {` with this set${d.gear === null ? '' : `, ${String(Math.round(sheet.now))} with your pet's gear at the same tier`}`}
      </Typography>
      <SheetHidden sheet={sheet} show={show} />
      <SheetGrid min={min} cards={sheet.cards} keyOf={(c) => String(c.order)} card={(card, open, onToggle) => <PetCard key={card.order} card={card} at={at} open={open} onToggle={onToggle} />} />
      {sheet.leftOut.length > 0 && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="pets-bis-left-out">{`On your pet now, not in this set: ${sheet.leftOut.join(', ')}.`}</Typography>
      )}
    </Stack>
  )
})

/** Which pets the sheet is for, and its slot count; the picker is on the Gear section. */
function ForPets({ d, onOpenGear }: { d: PetsData; onOpenGear: () => void }): JSX.Element {
  return (
    <Typography variant="caption" color="text.secondary" component="div">
      {`For ${d.setup.pets.map((p) => p.family.name).join(', ') || 'any pet'}: the best ${String(petSlotCount(d.mine))} items in the game. `}
      <CellLink text="Pick pets" onOpen={onOpenGear} />
    </Typography>
  )
}

export function PetsBis({ d: live, on, onOpenGear }: { d: PetsData; on: boolean; onOpenGear: () => void }): JSX.Element {
  const d = useWhileShown(live, on)
  // Empty on the first draw, so the section shows at once and the search follows.
  const later = useDeferredValue<PetsData | null>(d, null)
  const index = useGearIndex()
  const upgrade = useUpgradeState()
  const [eraOnly, setEraOnly] = usePetEraSwitch()
  const show = useMemo<SheetShows>(() => ({ era: () => setEraOnly(false) }), [setEraOnly])
  const wishes = useBisWishes()
  const excluded = usePetExcludedItems()
  const onOpenLoot = useContext(PetsNavContext).openLoot
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-bis">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Best in slot</Typography>
        <ForPets d={d} onOpenGear={onOpenGear} />
      </Stack>
      <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap', my: 1 }} data-testid="pets-bis-controls">
        <PetModeToggle mode={d.mode} onMode={d.setMode} testId="pets-bis-mode" />
        <EraFilterChip tab="pets" later={!eraOnly} onLater={(later) => setEraOnly(!later)} />
        <ExcludedChip rows={index.rows} excluded={excluded} onOpenLoot={onOpenLoot} />
        {/* The Gear sheet's compact slider (owner's review, 2026-12-16: the +11 route wrapped to two lines at 1280 px): the
            route and the note behind its info icon, so the row stays one line. */}
        <UpgradeSlider state={upgrade.state} onChange={upgrade.set} testId="pets-bis" compact note={PETS_LIKE_FOR_LIKE} />
      </Stack>
      {d.gear === null && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="pets-bis-no-check">
          No pet gear read yet, so nothing is compared. Summon your pet, then type <PetCheck />.
        </Typography>
      )}
      {index.refused ? (
        <Typography color="text.secondary">The item data could not be read, so nothing can be ranked.</Typography>
      ) : later?.ready === true ? (
        <Sheet d={later} tier={upgrade.state} era={eraOnly} show={show} excluded={excluded} wishes={wishes} onOpenLoot={onOpenLoot} />
      ) : (
        <CircularProgress size={18} data-testid="pets-bis-loading" />
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
        Hover a card to compare it with what your pet wears and see where it drops. Click it for the next best for that slot; beside a two-hander, a one-hander is scored with its best off hand. Amber: your pet does not wear it. Haste does not stack.
      </Typography>
    </Paper>
  )
}
