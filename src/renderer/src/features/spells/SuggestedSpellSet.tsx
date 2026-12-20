// spells/SuggestedSpellSet.tsx - A SUGGESTED SET TO MEMORIZE BY HAND (fork #13, P1).
//
// The owner (2026-11-29): "he wants to be able to say 'givve me the best Reincarnate buff set' or
// something and it give me the best for his level", "and also he wants it to recommend so he can
// manually pick it". On the Suggested pane, for its classes and level: pick Buffs, Heals or Combat and
// the best spells for the gems a set holds are listed, best first, with a Copy as text. Above the
// list (SuggestedSave.tsx, owner 2026-12-01: "Saved to" a set, "include the DIFF from option C"):
// Save as new set, Overwrite, and the closest saved set against the suggestion (what would go, what
// would come in, older rungs), which replaced the side by side "Compare a saved set" of 2026-11-30.
// A save is staged with the Saved Set Workbench's edits; nothing reaches the game without Send.
//
// Owner, 2026-11-30: the newest rung always takes the gem, and a gem whose older rung the log saw
// at a rank that beats it says so ("Older Frost Shock at rank IV hits harder: upgrade Ice Shock"),
// here and in the compare. "Show ranks" (one setting with the overlay's footer toggle,
// useSpellSetShowRanks.ts) puts "(rank IV)" after a name in Copy as text. The Undead box lets
// undead-only nukes compete for damage gems; it is shared with the overlay (spellLinesPicks.ts).
//
// THE LOADOUT TAB FOLDED IN (owner, 2026-11-30: "loadout and spell set should be combined into 1").
// The chips are Buffs / Heals / Combat / Pet (Pet when the classes have a pet buff); a cast gem shows
// its figures (dmg · dps · mana, or heal · hps · mana); Buffs and Pet carry the totals panel, the
// stacking line, the group's share and the left-out list; Buffs has the group strip; every kind has
// Simulate upgrade (figures and totals only). Those pieces are in SuggestedBuffSide.tsx.
//
// MOTE UP HIGHER SPELLS (owner, 2026-12-08: "it needs to look at spells that we could potentially mote
// up to upgrade (with a checkbox for 'include higher level spells moted down' said in a shorter more
// friendly way)"). The box, off by default and remembered with the kind, lets a spell above the level
// that an upgrade makes usable now take a gem as if upgraded (spellMoteDown.ts); its row says the rank
// and the motes it takes. Off, or before Rulers of Kunark, the set is today's.
//
// ITS INPUTS ARE FILL'S AND THE OVERLAY'S (useSpellSetSuggestInputs.ts), so the three suggest the same set.
//
// NOTHING HERE RANKS OR FILTERS (ruling 4): `suggestSpellSet` in src/shared/spellSetSuggest.ts,
// node-tested in tests/spellSetSuggest.test.mts; the save and compare rules in SuggestedSave.tsx.

import { type JSX, useMemo } from 'react'
import { Alert, Box, Button, Chip, FormControlLabel, Stack, Switch, Typography } from '@mui/material'
import type { ClassAbbr } from '@shared/classCombo'
import {
  gemFiguresText,
  isBuffKind,
  moteDownText,
  suggestSpellSet,
  suggestPaneKinds,
  suggestedSetText,
  upgradeHintText,
  type SuggestPaneKind,
  type SuggestedGem,
  type SuggestedSet
} from '@shared/spellSetSuggest'
import { FilterChip } from '../../components/FilterChip'
import { ViewToggle } from '../../components/ViewToggle'
import { SpellTooltip } from '../../lib/SpellCard'
import { GainLevelText } from '../../lib/SpellLevelText'
import { TINY_CHIP } from './LoadoutRows'
import SpellIcon from './SpellIcon'
import { setLinesUndead } from './spellLinesPicks'
import { setSpellSetsView, useSpellSetsView } from './spellSetsViewPicks'
import { useSpellSetShowRanks } from './useSpellSetShowRanks'
import { hasPermanentBuffs, hasPetBuffs } from '@shared/spellSetBuffSide'
import { BuffSideDetails, SetControls, WithTotals } from './SuggestedBuffSide'
import { useLoadoutGroup } from './useLoadoutGroup'
import { casterChipSx, paintOf } from './partyPaint'
import SuggestedSave, { SuggestedSaveBar } from './SuggestedSave'
import { useSpellSetSuggestInputs } from './useSpellSetSuggestInputs'
import { PetsLink } from '../../lib/petsLink'

/** One gem: its number, icon, name, level, why it is here, its line, and a cast gem's figures. */
function GemRow({ g, n, level, paint }: { g: SuggestedGem; n: number; level: number; paint?: (caster: string) => string }): JSX.Element {
  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      data-testid="spell-suggest-gem"
      data-spell={g.name}
      sx={{ alignItems: 'center', flexWrap: 'wrap', py: 0.25 }}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary', width: 22, textAlign: 'right' }}>
        {`${String(n)}.`}
      </Typography>
      <SpellIcon iconId={g.iconId} />
      <SpellTooltip name={g.name} placement="right">
        <Typography variant="body1" sx={{ fontWeight: 600, minWidth: 190 }}>
          {g.name}
        </Typography>
      </SpellTooltip>
      <Chip size="small" variant="outlined" label={<>L<GainLevelText gain={{ gainedAt: g.level, ...(g.loweredAt === undefined ? {} : { loweredAt: g.loweredAt }) }} /></>} sx={TINY_CHIP} />
      {g.seen === false && (
        <Chip
          size="small"
          color="warning"
          variant="outlined"
          label="not seen in your spellbook"
          data-testid="spell-suggest-unseen"
          title="The app reads no spellbook. It has not seen this spell memorized, cast or in one of your saved sets, so check your book before you plan on it."
          sx={TINY_CHIP}
        />
      )}
      {g.needs !== undefined && (
        <Chip
          size="small"
          color="info"
          variant="outlined"
          label={moteDownText(g.needs, level)}
          data-testid="spell-suggest-needs"
          title="Above your level: every 2 upgrades lower the level a spell needs by 1 (Rulers of Kunark). The motes count from the rank the log saw; the Spell upgrades tab lists these under Reach higher spells sooner."
          sx={TINY_CHIP}
        />
      )}
      {g.enemy === true && (
        <Chip size="small" variant="outlined" label="cast on enemy" title="You cast it on an enemy; this is what it gives you." sx={TINY_CHIP} />
      )}
      {(g.alsoBy ?? []).map((name) => (
        <Chip
          key={name}
          size="small"
          variant="outlined"
          data-testid="spell-suggest-also-by"
          label={`or ${name}`}
          title="They can cast it too."
          sx={{ ...TINY_CHIP, ...(paint === undefined ? {} : casterChipSx(paint(name))) }}
        />
      ))}
      <Typography variant="caption" sx={{ color: 'info.main' }}>
        {g.why}
      </Typography>
      {g.figures !== undefined && (
        <Typography variant="caption" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }} data-testid="spell-suggest-figures">
          {gemFiguresText(g.figures)}
        </Typography>
      )}
      {g.line !== undefined && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {g.line}
        </Typography>
      )}
      {g.upgrade !== undefined && (
        <Typography variant="caption" sx={{ color: 'warning.main' }} data-testid="spell-suggest-upgrade">
          {upgradeHintText(g.name, g.upgrade)}
        </Typography>
      )}
    </Stack>
  )
}

/** The suggested list for one kind, with its Copy as text; on Buffs and Pet, what stands around it. */
function SuggestedList({
  set,
  classes,
  level,
  paint
}: {
  set: SuggestedSet
  classes: readonly ClassAbbr[]
  level: number
  paint: (caster: string) => string
}): JSX.Element {
  const [showRanks, setShowRanks] = useSpellSetShowRanks()
  const details =
    set.buffs === undefined ? null : (
      <BuffSideDetails side={set.buffs} paint={paint} gem={(g, n, caster) => <GemRow key={`${caster}|${g.name}`} g={g} n={n} level={level} paint={paint} />} />
    )
  if (set.gems.length === 0) {
    // With a group, what they keep up on you still shows when you cast nothing yourself.
    return (
      <Box>
        <Alert severity="info" data-testid="spell-suggest-empty">
          No {set.label.toLowerCase()} spell for these classes at this level that the app can rank.
        </Alert>
        {(set.buffs?.group.length ?? 0) > 0 && details}
      </Box>
    )
  }
  return (
    <Box data-testid="spell-suggest-list" data-kind={set.kind}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {`${String(set.gems.length)} of ${String(set.gemCount)} gems, best first${set.more > 0 ? `; ${String(set.more)} more did not fit` : ''}${(set.unseen ?? 0) > 0 ? `; ${String(set.unseen)} not seen in your spellbook` : ''}.`}
        </Typography>
        <Button
          size="small"
          data-testid="spell-suggest-copy"
          onClick={() => void navigator.clipboard.writeText(suggestedSetText(set, classes, level, showRanks))}
        >
          Copy as text
        </Button>
        <FormControlLabel
          data-testid="spell-suggest-show-ranks"
          title="Put the rank the log saw after a spell's name, as in Frost Shock (rank IV), in Copy as text and on the Spell set overlay. The overlay's Rank button is the same setting."
          control={<Switch checked={showRanks} onChange={(e) => setShowRanks(e.target.checked)} />}
          label={<Typography variant="body2">Show ranks</Typography>}
        />
      </Stack>
      {set.gems.map((g, i) => (
        <GemRow key={g.name} g={g} n={i + 1} level={level} paint={paint} />
      ))}
      {details}
    </Box>
  )
}

const BLURB: Record<SuggestPaneKind, string> = {
  buff: 'The best timed buffs that stack together, with their totals. Buffs that last until you die or zone are under Permanent; pet buffs under Pet.',
  permanent: 'Your buffs that last until you die or zone: cast once after a death. They stack with the Buffs set; the totals are these alone.',
  pet: 'Buffs for your pet, solved apart from yours and not in your totals.',
  heal: 'The best direct heal and heal over time first, then the next best.',
  damage: 'Everything a fight needs (no set switch in combat): damage first, then slow, malo, cripple, dispel, cure, haste, regen, heal, pet.'
}

const KIND_TITLE: Partial<Record<SuggestPaneKind, string>> = {
  pet: 'The buffs that land on your pet, solved apart from yours.',
  permanent: 'The buffs that last until you die or zone (Yaulp, Shielding, the coats ...), kept out of Buffs so its gems go to timed buffs.'
}

/** The sets to pick from and, once one is picked, its list and the compare. */
export default function SuggestedSpellSet({ classes }: { classes: readonly ClassAbbr[] }): JSX.Element {
  // The kind and Simulate upgrade (figures and totals only) outlive the pane and the tab
  // (owner, 2026-12-01: "when i swtch tabs i'm losing my selections"; spellSetsViewPicks.ts).
  const { kind: picked, tier, moteDown } = useSpellSetsView()
  const setKind = (next: SuggestPaneKind | null): void => setSpellSetsView({ kind: next })
  const setTier = (next: number): void => setSpellSetsView({ tier: next })
  const group = useLoadoutGroup()
  const paint = (caster: string): string => paintOf(group.colorOf(caster))
  // The same inputs Fill and the overlay's feed use (useSpellSetSuggestInputs.ts): level, cap, the
  // known spells, the stacking rows, the seen pairs, the Undead box and the group.
  const { data, level, cap, query } = useSpellSetSuggestInputs(classes, isBuffKind(picked), moteDown)
  const hasPet = useMemo(() => hasPetBuffs(data.spells, classes, level), [data.spells, classes, level])
  const hasPermanent = useMemo(() => hasPermanentBuffs(data.spells, classes, level, query.views), [data.spells, classes, level, query.views])
  const kind = (picked === 'pet' && !hasPet) || (picked === 'permanent' && !hasPermanent) ? null : picked
  const set = useMemo(
    () => (kind === null ? null : suggestSpellSet(data, classes, level, { ...query, kind, simulate: tier, moteDown })),
    [data, classes, level, kind, query, tier, moteDown]
  )
  return (
    <Box sx={{ mb: 1.5 }} data-testid="spell-suggest">
      <SuggestedSaveBar />
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="overline" sx={{ color: 'text.secondary' }}>
          Suggested set
        </Typography>
        <ViewToggle
          label="Suggested set"
          value={kind}
          options={suggestPaneKinds(hasPet, hasPermanent).map((k) => ({ value: k.kind, label: k.label, title: KIND_TITLE[k.kind], testId: `spell-suggest-${k.kind}` }))}
          onChange={setKind}
          onNone={() => setKind(null)}
        />
        {hasPet && <PetsLink text="Pet Den" testid="spell-suggest-pets-link" />}
        <FilterChip
          label="Undead"
          on={query.undead === true}
          onChange={setLinesUndead}
          title="For a trip to an undead zone: let undead-only spells (Banish Undead and the like) compete for damage gems. Off, they are left out. The Spell set overlay follows this filter."
          testId="spell-suggest-undead"
        />
        <FilterChip
          label="Mote up higher spells"
          on={moteDown}
          onChange={(on) => setSpellSetsView({ moteDown: on })}
          title="Since Rulers of Kunark every 2 upgrades lower the level a spell needs by 1, so a spell up to 5 levels above yours can be used once upgraded. On, those compete for gems as if upgraded, and each says the rank and the motes it takes."
          testId="spell-suggest-mote-down"
        />
      </Stack>
      {set !== null && (
        <>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 0.5 }}>
            {`${BLURB[set.kind]} Newest spells only; memorize them in game by hand.`}
          </Typography>
          <SetControls kind={set.kind} tier={tier} onTier={setTier} group={group} />
          {set.gems.length > 0 && <SuggestedSave set={set} data={data} classes={classes} level={level} cap={cap} />}
          <WithTotals set={set} tier={tier} grouped={(set.buffs?.group.length ?? 0) > 0}>
            <SuggestedList set={set} classes={classes} level={level} paint={paint} />
          </WithTotals>
        </>
      )}
    </Box>
  )
}
