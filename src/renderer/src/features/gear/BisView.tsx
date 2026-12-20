// gear/BisView.tsx — THE BEST IN SLOT TAB (Malkil and the owner, 2026-11-24; plans/2026-11-24-bis-sheet.md,
// mockup v2 at https://claude.ai/artifact/AbgMQrf34tMdfGBqHpAu9k is the reference).
//
// IT OWNS THE LAYOUT AND THE CHOICES. The scoring is shared/planner/tierWeights.ts, the defaults
// tierDefaults.ts, the sheet bisSheet.ts; what is worn is the Gear tab's own join (`useGearCompare`,
// scaled to the tab's upgrade slider like every candidate), the classes are the area's shared pick (`useGearClasses`, with the Gear tab's
// "detected" chip), and the board is stored at `eq.gear.tiers`, where the Gear tab's BEST column
// reads it too. Named boards are `eq.gear.tierLists`, picked in the Start from menu (BisStartFrom.tsx).

import { useDeferredValue, useMemo, type JSX, type ReactNode } from 'react'
import { Box, Button, Chip, FormControlLabel, Stack, Switch, Typography } from '@mui/material'
import { CLASS_ABBRS, type ClassAbbr } from '@shared/classCombo'
import { isAmplified } from '@shared/itemUpgrade'
import { bisAdmits, type BisSheet } from '@shared/planner/bisSheet'
import type { BisHidden } from '@shared/planner/bisHidden'
import { deityLabel } from '@shared/planner/deity'
import { FilterChip } from '../../components/FilterChip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { withSwap } from '@shared/planner/bisArrange'
import type { GearRow } from '@shared/planner/gear'
import { skillModWorth } from '@shared/planner/skillModWorth'
import { boardStat, laneOf, scoredChips, type BoardStat, type Tier, type TierChip, type TierSetup } from '@shared/planner/tierChips'
import { GUIDE_CREDIT } from '@shared/planner/tierDefaults'
import type { TierModel } from '@shared/planner/tierWeights'
import { classDisplayName } from '@shared/spellLevels'
import type { View } from '../../appViews'
import ChipMultiSelect from '../../components/ChipMultiSelect'
import DraftNumberField from '../../components/DraftNumberField'
import InfoTip from '../../lib/InfoTip'
import { kept, type Kept } from '../../lib/kept'
import OutputKindLine from '../../components/OutputKindLine'
import BisCells, { type SheetLocks } from './BisCells'
import { EraFilterChip } from '../../components/EraFilterChip'
import { useBisWishes } from './useBisWishes'
import { ExcludedChip } from './BisExcluded'
import { LockedChip } from './BisLocked'
import BisTargets from './BisTargets'
import { AimPresets, AimSummary, ModeToggle } from './BisAims'
import BisStartFrom from './BisStartFrom'
import { clampLevel, clampSpellHaste, typedLevel, typedNumber, withCleared, withPasted, withSplit, type BisPrefs } from './bisPrefs'
import { useExcludedItems, type ExcludedItems } from './excludedItems'
import { useLockedItems, type LockedItems } from './lockedItems'
import { type GearClasses } from './gearData'
import TierBoard from './TierBoard'
import UpgradeSlider from './UpgradeSlider'
import { useBisPrefs } from './useBisData'
import { useBisInputs, useBisSheet } from './useBisSheet'
import { levelCapNow } from '@shared/eraScope'
import { OBTAINABLE_MARGIN_MAX, clampObtainableMargin, reachText, type ObtainableReach } from '@shared/planner/bisObtainable'
import type { ProgressionSnap } from '@shared/types'
import { useModule } from '../../lib/useModule'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'

const OBTAINABLE_TITLE =
  "Only items with a source within reach: the Level box or your highest level so far, whichever is higher, plus the levels beside the box. A source is the dropping mob's level (low end of a range), else its zone's lowest, else the rewarding quest's minimum level, else the highest level of the items the quest asks for. Crafted items, items no source states a level for, and worn or owned items always count; at the level cap everything does."
const MARGIN_TITLE = `Levels above your reach a source may sit and still count (0 to ${String(OBTAINABLE_MARGIN_MAX)}).`
const LIKE_FOR_LIKE = 'Every item, worn ones too, is scored at this tier, so the comparison is like for like.'
const AMBI_TITLE = 'The Ambidexterity AA raises your dual wield chance by 32% (eqlwiki), so an off-hand weapon counts more.'
const AMBI_FROM_AAS = 'Your Alt. Advancement ranks show Ambidexterity, so it counts. ' + AMBI_TITLE

const BUFFS_TITLE =
  "The buffs Spells > Spell sets suggests for these classes at the Level box's level (Buffs and Permanent), at the ranks your log has seen, fill your stat caps before gear does. Only the ones you can cast now count: in your spellbook (/outputfile spellbook, or seen in your log) and usable at your level at the rank you hold; hover the Race, AAs, buffs column for the ones left out and why. Gear past a cap counts a fifth after a reincarnation, nothing before one. Your race, classes and Innate Eminence always count."

/** "My buffs" (owner, 2026-12-12, "Count my buffs" until 2026-12-13's shorter top): on by default. A switch, like
 *  Ambidexterity: both say what the sheet is worked out from and leave no item out. */
function BuffsBox({ prefs, setPrefs }: { prefs: BisPrefs; setPrefs: (p: BisPrefs) => void }): JSX.Element {
  return (
    <FormControlLabel
      control={<Switch checked={prefs.countBuffs} onChange={(e) => setPrefs({ ...prefs, countBuffs: e.target.checked })} data-testid="bis-count-buffs" />}
      label="My buffs"
      title={BUFFS_TITLE}
      sx={{ mr: 0 }}
    />
  )
}

/** "Ambidexterity" ("I have Ambidexterity" until 2026-12-13): checked and fixed when the AA ranks show it, else the player's own box. */
function AmbidexterityBox({ prefs, setPrefs, ambi }: { prefs: BisPrefs; setPrefs: (p: BisPrefs) => void; ambi: { on: boolean; fromAas: boolean } }): JSX.Element {
  return (
    <FormControlLabel
      control={<Switch checked={ambi.on} disabled={ambi.fromAas} onChange={(e) => setPrefs({ ...prefs, ambidexterity: e.target.checked })} data-testid="bis-ambidexterity" />}
      label="Ambidexterity"
      title={ambi.fromAas ? AMBI_FROM_AAS : AMBI_TITLE}
      sx={{ mr: 0 }}
    />
  )
}

/**
 * THE SHEET'S ONE HIDE WITH A WAY BACK (owner, 2026-12-15: "we need to make sure nothing is ever hidden if we don't have a filter
 * to bring it back"): the Deity chip while the log states a deity, on by default. Replaced items have no switch: they
 * are removed data (owner, 2026-12-15: "we don't need a filter and we never want to see replaced items").
 */
function DeityChip({ prefs, setPrefs, deity }: { prefs: BisPrefs; setPrefs: (p: BisPrefs) => void; deity: string | null }): JSX.Element | null {
  if (deity === null) return null
  return (
    <FilterChip label={`Deity: ${deityLabel(deity)}`} on={prefs.deityOn} onChange={(deityOn) => setPrefs({ ...prefs, deityOn })} title="Leave out items for other deities." testId="bis-deity" />
  )
}

/** "N hidden: not for your deity (X) · Show": the count with the switch's way back. */
function HiddenNotes({ hidden, deity, prefs, setPrefs }: { hidden: BisHidden; deity: string | null; prefs: BisPrefs; setPrefs: (p: BisPrefs) => void }): JSX.Element | null {
  if (deity === null) return null
  return <HiddenByFiltersNote count={hidden.deity} reason={`not for your deity (${deityLabel(deity)})`} onShow={() => setPrefs({ ...prefs, deityOn: false })} testId="bis-deity-hidden" />
}

/** The "·" between a count line's pieces, in px: each piece's own left pad. */
const DOT_PX = 14

/**
 * A LINE OF "·"-SEPARATED PIECES THAT WRAP WHOLE (2026-12-16 review: at 1280 px the deity note wrapped onto a line of its
 * own led by a stray "·"). Each piece draws its dot in its own left pad; the row stands one pad left of a clipping box, so
 * the dot of a piece that starts a line, the first or a wrapped one, falls outside it and is never seen.
 */
function DotLine({ children }: { children: ReactNode }): JSX.Element {
  const dot = { content: '"·"', position: 'absolute', left: 0, width: DOT_PX, textAlign: 'center', color: 'text.secondary', typography: 'caption' } as const
  return (
    <Box sx={{ overflow: 'hidden', minWidth: 0 }} data-testid="bis-count-line">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', ml: `-${String(DOT_PX)}px`, '& > *': { position: 'relative', pl: `${String(DOT_PX)}px` }, '& > *::before': dot }}>
        {children}
      </Box>
    </Box>
  )
}

export interface BisViewProps {
  onOpenLoot?: (item: string) => void
}

/** The chips some item the player could wear states (the sheet's own row gate, `bisAdmits`): the rest are drawn faded. */
function useStated(rows: readonly GearRow[], model: TierModel, classes: readonly ClassAbbr[], gate: { admit: (r: GearRow) => boolean; listed: ((r: GearRow) => boolean) | undefined; held: ReadonlyMap<string, number>; deity: string | null; excluded: ReadonlySet<string> }): Set<TierChip> {
  // Kept across remounts like the sheet (useBisSheet.ts): a walk over every row, for a tab re-opened with nothing moved.
  return kept(STATED, [rows, model, classes.join(' '), gate.deity, gate.admit, gate.listed, gate.held, gate.excluded], () => {
    const out = new Set<TierChip>()
    for (const row of rows) {
      if (!bisAdmits(row, { classes, deity: gate.deity, admit: gate.admit, listed: gate.listed, held: gate.held, excluded: gate.excluded })) continue
      for (const [chip, v] of Object.entries(model.valuesOf(row))) if (v !== 0) out.add(chip as TierChip)
      if (row.skillMods?.some((m) => skillModWorth(m) !== undefined) === true) out.add('SKILL_MOD')
    }
    return out
  })
}

const STATED: Kept<Set<TierChip>> = { last: null }

/** The Level box: what is typed shows as typed; each number typed is stored (clamped); an emptied box keeps the stored level and shows it again on leaving. */
function LevelInput({ level, onSet }: { level: number; onSet: (level: number) => void }): JSX.Element {
  return (
    <DraftNumberField
      size="small"
      label="Level"
      value={level}
      parse={typedLevel}
      onCommit={onSet}
      sx={{ width: 90 }}
      slotProps={{ htmlInput: { min: 1, max: levelCapNow(), 'data-testid': 'bis-level' } }}
    />
  )
}

/**
 * ONE GROUP OF THE TOOLBAR (owner, 2026-12-13: "clean up the top part so it uses less words"): related controls stay
 * together, and the toolbar wraps between groups before it wraps inside one; a group wider than the page still wraps
 * at its own gaps, so nothing scrolls sideways.
 */
function Group({ children, testId }: { children: ReactNode; testId?: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }} data-testid={testId}>
      {children}
    </Stack>
  )
}

/** "Starting tiers for your classes are our reading of Almar's ...": the preset's credit, behind an info icon. */
function GuideCredit(): JSX.Element {
  return <InfoTip title={GUIDE_CREDIT} label={GUIDE_CREDIT} testId="bis-credit" />
}

/**
 * Obtainable, beside the Level box (owner, 2026-11-29: *"someone who's never been higher than level 10,
 * doesn't care about best in slot level 50 items"*), its margin box and the reach in use (*"Once
 * they've hit 50 the first time, it should always include gear up to that level"*), and "Use my level"
 * when the log has stated one that differs from the box: a click, never a silent overwrite.
 */
function ObtainableControls({ prefs, setPrefs, reach }: { prefs: BisPrefs; setPrefs: (p: BisPrefs) => void; reach: ObtainableReach }): JSX.Element {
  const prog = useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION
  const stated = useStatedLevel(prog)
  const mine = stated.level === null ? undefined : clampLevel(stated.level)
  return (
    <Group testId="bis-level-group">
      <LevelInput level={prefs.level} onSet={(level) => setPrefs({ ...prefs, level })} />
      {mine !== undefined && mine !== prefs.level && (
        <Chip size="small" variant="outlined" label={`Use my level (${String(mine)})`} title={stated.title || 'The level your log last stated'} data-testid="bis-use-my-level" onClick={() => setPrefs({ ...prefs, level: mine })} />
      )}
      {reach.fromPeak && reach.level !== mine && (
        <Chip
          size="small"
          color="warning"
          variant="outlined"
          label={`Use my highest (${String(reach.level)})`}
          title={`The board is worked out at level ${String(prefs.level)}: the HP a point of STA gives, the haste cap, the damage bonus and the buffs you can cast. Your log shows you have been level ${String(reach.level)}.`}
          data-testid="bis-use-my-highest"
          onClick={() => setPrefs({ ...prefs, level: reach.level })}
        />
      )}
      <FilterChip label="Obtainable" on={prefs.obtainable} onChange={(obtainable) => setPrefs({ ...prefs, obtainable })} title={OBTAINABLE_TITLE} testId="bis-obtainable" />
      {/* The reach in use rides on the box's hover ("Reach: every level (55, the level cap, the Level box)"). */}
      {prefs.obtainable && (
        <DraftNumberField
          size="small"
          label="+ levels"
          title={`${reachText(reach, prefs.obtainableMargin)}. ${MARGIN_TITLE}`}
          value={prefs.obtainableMargin}
          parse={(text) => typedNumber(text, clampObtainableMargin)}
          onCommit={(obtainableMargin) => setPrefs({ ...prefs, obtainableMargin })}
          sx={{ width: 80 }}
          slotProps={{ htmlInput: { min: 0, max: OBTAINABLE_MARGIN_MAX, 'data-testid': 'bis-obtainable-margin' } }}
        />
      )}
    </Group>
  )
}

/**
 * THE TOOLBAR (owner, 2026-12-15: "move these filters after or something, too much going on here, and I want the Start
 * from to be close to the front left"): the mode, the board's start (Start from, Save as…, Reset board), the classes,
 * the level and Obtainable, then the character's own numbers and the upgrade slider. The item filters are a row of their
 * own beside the summary line and its hidden counts (`Filters`).
 */
function Controls({ prefs, setPrefs, classes, setup, reach, ambi, upgrade }: { prefs: BisPrefs; setPrefs: (p: BisPrefs) => void; classes: GearClasses; setup: TierSetup; reach: ObtainableReach; ambi: { on: boolean; fromAas: boolean }; upgrade: ReactNode }): JSX.Element {
  return (
    <Stack direction="row" useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 1 }} data-testid="bis-controls">
      <Group testId="bis-start-group">
        <ModeToggle prefs={prefs} setPrefs={setPrefs} />
        <BisStartFrom prefs={prefs} setPrefs={setPrefs} setup={setup} />
        {prefs.preset === 'classes' && prefs.list === null && <GuideCredit />}
        {/* an action is a button, like Save as… beside it; an on/off filter is a chip (AGENTS.md, WHICH CONTROL) */}
        <Button size="small" variant="outlined" title="Back to the preset's starting tiers" data-testid="bis-reset" onClick={() => setPrefs({ ...prefs, board: null, caps: {}, list: null })}>
          Reset board
        </Button>
      </Group>
      <Group>
        <ChipMultiSelect options={CLASS_ABBRS} value={classes.classes} onChange={classes.set} label="Classes" placeholder="every class" optionLabel={classDisplayName} minWidth={190} testId="bis-classes" />
        {classes.offer !== null && (
          <Chip
            size="small"
            color="warning"
            variant="outlined"
            label={`detected: ${classes.offer.map(classDisplayName).join(', ')}`}
            data-testid="bis-class-offer"
            title="What the app currently infers you are running. Click to rank for it."
            onClick={classes.adopt}
          />
        )}
      </Group>
      <ObtainableControls prefs={prefs} setPrefs={setPrefs} reach={reach} />
      <Group>
        <DraftNumberField
          size="small"
          label="Spell haste %"
          title="Haste your spells or buffs reliably give; item haste counts up to the cap."
          value={prefs.spellHaste}
          parse={(text) => typedNumber(text, clampSpellHaste)}
          onCommit={(spellHaste) => setPrefs({ ...prefs, spellHaste })}
          sx={{ width: 110 }}
          slotProps={{ htmlInput: { min: 0, max: 100, 'data-testid': 'bis-spell-haste' } }}
        />
        <AmbidexterityBox prefs={prefs} setPrefs={setPrefs} ambi={ambi} />
        <BuffsBox prefs={prefs} setPrefs={setPrefs} />
      </Group>
      {upgrade}
    </Stack>
  )
}

/**
 * THE ITEM FILTERS, A ROW OF THEIR OWN above the summary line and its "N hidden" counts (owner, 2026-12-15: "move these
 * filters after or something"): Era, Owned only, the Deity chip, and the Excluded and Locked chips (`children`). Each
 * stays on screen with its value, so nothing is hidden without a way back (AGENTS.md).
 */
function Filters({ prefs, setPrefs, deity, children }: { prefs: BisPrefs; setPrefs: (p: BisPrefs) => void; deity: string | null; children?: ReactNode }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }} data-testid="bis-filters">
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>Filters</Typography>
      <EraFilterChip tab="bis" later={!prefs.era} onLater={(later) => setPrefs({ ...prefs, era: !later })} />
      <FilterChip label="Owned only" on={prefs.owned} onChange={(owned) => setPrefs({ ...prefs, owned })} testId="bis-owned" />
      <DeityChip prefs={prefs} setPrefs={setPrefs} deity={deity} />
      {children}
    </Stack>
  )
}

/**
 * THE LOCKS AND THE EXCLUDED ITEMS UNDO EACH OTHER, the newer word winning (owner, 2026-12-14; `planner/bisLocks.ts`):
 * locking an excluded item puts it back, excluding a locked item unlocks it. `excluded` is the Exclude buttons' door with
 * that in it; the Excluded chip's Put back needs none (an excluded item is never locked).
 */
function useLocks(rows: readonly GearRow[], excluded: ExcludedItems): { locks: SheetLocks; excluded: ExcludedItems; locked: LockedItems } {
  const locked = useLockedItems()
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows])
  return useMemo(() => {
    const rowOf = (key: string): GearRow | undefined => byKey.get(key)
    const locks: SheetLocks = {
      locks: locked.locks,
      blocked: locked.blocked,
      nameOf: (key) => rowOf(key)?.name ?? key,
      onUnlock: locked.unlock,
      onToggle: (cell, row) => {
        if (locked.locks[cell] === row.key) {
          locked.unlock(cell)
          return
        }
        if (excluded.keys.has(row.key)) excluded.toggle(row.key)
        locked.lock(cell, row, rowOf)
      }
    }
    const toggle = (key: string): void => {
      if (!excluded.keys.has(key)) locked.unlockItem(key)
      excluded.toggle(key)
    }
    return { locks, excluded: { ...excluded, toggle }, locked }
  }, [locked, excluded, byKey])
}

/** The summary line: slots filled and the total, which says what the player's arrangement changed in it, if anything. */
function summaryText(sheet: BisSheet, setup: TierSetup): string {
  const delta = sheet.arranged?.delta ?? 0
  const moved = delta === 0 ? '' : ` (your arrangement ${delta > 0 ? '+' : ''}${delta.toFixed(1)}: a weapon's ratio counts in the hands and Range, never in an Any slot)`
  const stats = scoredChips(setup).filter((c) => laneOf(setup.board, c) !== 'Off').length
  return `${String(sheet.filled)}/${String(sheet.cells.length)} slots filled · ${sheet.aim === undefined ? 'board total' : 'towards your targets'} ${sheet.total.toFixed(1)}${moved} · ${String(stats)} stats count`
}

export default function BisView({ onOpenLoot }: BisViewProps = {}): JSX.Element {
  const [prefs, setPrefs] = useBisPrefs()
  // The item rows, classes, slider, model, caps, outside stats and deity: one read, shared with the Zone page (useBisSheet.ts).
  const { rows, ready, refused, classes, upgrade, plus, ambi, model: anySide, statCap, statCaps, outside, deity, knownDeity } = useBisInputs(prefs)
  const wishes = useBisWishes()
  const excludedItems = useExcludedItems()
  // A lock and an exclusion undo each other (`useLocks`): the cards' buttons go through it.
  const { locks, excluded, locked } = useLocks(rows, excludedItems)
  // The sheet follows a click on Exclude or a lock (it is searched again whole); the buttons and the Excluded chip answer at once.
  const excludedKeys = useDeferredValue(excluded.keys)
  const lockedKeys = useDeferredValue(locks.locks)
  // `model` is the sheet's own: for classes that cast from both INT and WIS, on the side of the one that gives its mana.
  const { model, mana, setup, ranked, aims, summary, owned, collected, admit, listed, worn, sheet, chosen, applied, totals, hasteRoom, obtainNote, reach, hidden } = useBisSheet(rows, prefs, { classes: classes.classes, deity, model: anySide, state: plus, statCaps, outside, excluded: excludedKeys, locked: lockedKeys })
  const stated = useStated(rows, model, classes.classes, { admit, listed, held: owned, deity, excluded: excludedKeys })
  const lane = (chip: TierChip, tier: Tier): void => setPrefs({ ...prefs, board: { ...setup.board, [chip]: tier } })
  const cap = (chip: TierChip, value: number | undefined): void => {
    const stat = boardStat(chip)
    const caps: Partial<Record<BoardStat, number>> = Object.fromEntries(Object.entries(prefs.caps).filter(([k]) => k !== stat))
    if (value !== undefined) caps[stat] = value
    setPrefs({ ...prefs, caps, board: setup.board })
  }

  if (!ready || refused) {
    return <Typography sx={{ color: 'text.secondary', p: 2 }} data-testid="bis-empty">{refused ? 'The item data could not be read, so nothing can be ranked.' : 'Reading the item database…'}</Typography>
  }
  return (
    <Box data-testid="bis-view" sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%', minHeight: 0, overflow: 'auto', pr: 0.5 }}>
      <OutputKindLine kind="inventory" quiet testId="bis-dump-line" />
      <Controls
        prefs={prefs}
        setPrefs={setPrefs}
        classes={classes}
        setup={setup}
        reach={reach}
        ambi={ambi}
        upgrade={<UpgradeSlider state={upgrade.state} onChange={upgrade.set} testId="bis" compact note={LIKE_FOR_LIKE} />}
      />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 440px) minmax(0, 1fr)' }, alignItems: 'start' }}>
        <TierBoard
          setup={setup}
          model={model}
          level={prefs.level}
          mana={mana}
          stated={stated}
          onLane={lane}
          onCap={cap}
          onStep={(step) => setPrefs({ ...prefs, step })}
          onSplit={() => setPrefs(withSplit(prefs))}
          onClear={() => setPrefs(withCleared(prefs))}
          onLoad={(text) => {
            const next = withPasted(prefs, classes.classes, text)
            if (next !== undefined) setPrefs(next)
            return next !== undefined
          }}
        />
        <Stack spacing={1} sx={{ minWidth: 0 }}>
          {summary !== null && (
            <AimSummary text={summary} empty={Object.keys(aims?.targets ?? {}).length === 0}>
              <AimPresets prefs={prefs} setPrefs={setPrefs} statCap={statCap.value} />
            </AimSummary>
          )}
          <Filters prefs={prefs} setPrefs={setPrefs} deity={knownDeity}>
            <ExcludedChip rows={rows} excluded={excludedItems} onOpenLoot={onOpenLoot} />
            <LockedChip rows={rows} locked={locked} onOpenLoot={onOpenLoot} />
          </Filters>
          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <DotLine>
              <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="bis-summary">
                {summaryText(sheet, setup)}
              </Typography>
              <HiddenNotes hidden={hidden} deity={knownDeity} prefs={prefs} setPrefs={setPrefs} />
            </DotLine>
            {applied !== null && (
              <Button size="small" variant="outlined" title="Put every item back in the slot the sheet chose for it" data-testid="bis-arrange-reset" onClick={() => setPrefs({ ...prefs, arrangement: null })}>
                Reset arrangement
              </Button>
            )}
          </Stack>
          <BisCells
            onSwap={(a, b) => setPrefs({ ...prefs, arrangement: withSwap(applied, chosen, sheet, [a, b]) })}
            sheet={sheet} worn={worn.cells} model={model} setup={ranked} classes={classes.classes} owned={owned} collected={collected} wishes={wishes} excluded={excluded} locks={locks} plus={plus.full} amplified={isAmplified(plus)} hasteRoom={hasteRoom} level={prefs.level} obtainNote={obtainNote} onOpenLoot={onOpenLoot} />
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {sheet.aim !== undefined && "A card's score is what its item adds towards your targets on top of the other slots: 100 is one stat of your top tier from nothing to its target. "}
            Hover a slot to compare its best item with what you wear and see where it drops; click it for the next five. Drag a card onto another, or use its swap button, to trade the two items between slots both fit (an Any slot takes anything). The lock keeps an item in its slot and the sheet fills the rest around it; a locked card does not swap. An amber card means the best item is not what you wear. A stat past your cap counts less, so a card's score is what the item adds to this loadout. Haste does not stack: a slot is credited only for haste above what your other slots give. Weapon ratios count only in Primary, Secondary and Range, never in an Any slot; Primary and a two-hander add the damage bonus, Secondary counts by your dual wield chance (eqlwiki's Dual Wield model). An item is placed once unless you hold more copies (a Lore item always once); the second ring, ear or wrist gets the next best.
          </Typography>
        </Stack>
      </Box>
      <BisTargets rows={totals} plus={plus.full} prefs={prefs} setPrefs={setPrefs} setup={setup} statCap={statCap} aiming={aims !== null} />
    </Box>
  )
}

/** The view check lives here, as the Skills tab's does, so App.tsx pays one line for it. */
export function BisTab({ view, viewKey, onOpenLoot }: { view: View; viewKey: string; onOpenLoot?: (item: string) => void }): JSX.Element | null {
  return view === 'bis' ? <BisView key={viewKey} onOpenLoot={onOpenLoot} /> : null
}
