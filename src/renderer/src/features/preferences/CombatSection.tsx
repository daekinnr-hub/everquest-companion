// THE COMBAT SECTION of Preferences — the meters' two shaping choices, and the section descriptor
// that names them.
//
// Its DESCRIPTOR lives here rather than in PreferencesView.tsx for the reason PerfSetting's and
// GraphicsSetting's do: that file sits at the 400-code-line factoring ceiling and `buildSections`
// at the 100-line one, and the honest home for a section's label, icon and search keywords is
// beside the cards it names. JOS-115 gave the section a second card and that was the line.
//
// THE TWO METER CARDS are RENDERER-LOCAL preferences (localStorage,
// features/combat/useCombatPrefs.ts) — no store migration, and they apply LIVE across windows:
// same-window readers are notified directly, and the floating overlays are same-origin, so the
// DOM's own 'storage' event carries the change to them with no IPC channel involved.
//
// THE THIRD CARD is not one of those, and the difference is worth a line: what teaches the resist
// numbers (JOS-385) is a MAIN-side store value, because the thing that reads it is the estimator in
// main, and because it is the kind of preference that has to survive a reinstall of the renderer's
// localStorage. It joins the section on subject rather than on mechanism — all three cards answer
// "what does this app count".

import { type JSX } from 'react'
import { FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import BarChartIcon from '@mui/icons-material/BarChart'
import { useDpsMode, usePetLayout, usePetPack, usePetsTogether } from '../combat/useCombatPrefs'
import { DPS_MODES, DPS_MODE_HINT, DPS_MODE_LABEL, type DpsMode } from '@shared/meterDpsMode'
import { PET_LAYOUTS, type PetLayout } from '../combat/combatPrefs'
import { useModule } from '../../lib/useModule'
import { petsLabel } from '@shared/combatPetPacks'
import type { CharacterSnap } from '@shared/types'
import { useSelfMeterNameToggle, useShowSelfName } from '../combat/useSelfMeterName'
import { PetLayoutPreview } from './PetLayoutPreview'
import { MeterScopeSetting } from './MeterScopeSetting'
import { ResistEvidenceSetting } from './ResistEvidenceSetting'
import type { PrefSection } from './PreferencesView'

/**
 * Pet nesting (owner direction, 2026-08-03). ON by default: the game is mostly played solo, so
 * "you and your pet" is the shape of nearly every fight, and a two-row source meter is a lid on
 * the only list worth reading. Combined, the pet is ONE line item inside your breakdown —
 * labelled with its real name, drillable into its own skills, and never summed into a skill row
 * of yours (features/combat/petRows.ts). Off, it is a separate source row, as it always was.
 *
 * IT IS THE PET'S LAYOUT, NOT A ZOOM (owner ruling, 2026-08-05 — JOS-35). Every meter opens on
 * level 1 whatever this says; what it decides is WHERE the pet's damage lives. On ⇒ inside your
 * level-1 bar, and once more as a drillable line item in your breakdown — never a source row of
 * its own, so a fight's damage is never listed twice. Off ⇒ the pet keeps its own bar and
 * nothing is nested.
 *
 * ONE SWITCH, EVERY DAMAGE METER (owner ruling, 2026-08-04 — the floating overlay used to render
 * the engine's own pet fold instead, and showed a different breakdown for the same fight). The
 * Combat tab, the Overview card and the floating overlay meters all read THIS value and build
 * their rows with `petRows.meterPanel`.
 *
 * A THIRD CHOICE, opt-in (Malkil, owner, 2026-10-21): "With its owner" puts each pet whose master
 * is known on the line under that master, over one shared bar (petRows.groupedPanel), for your pet
 * and for a group-mate's once its owner has typed /pet who leader.
 */
const LAYOUT_LABEL: Record<PetLayout, string> = {
  nested: 'Inside its owner’s bar',
  separate: 'Its own bar',
  grouped: 'With its owner'
}
const LAYOUT_HINT: Record<PetLayout, string> = {
  nested:
    'Each pet’s damage rides inside its owner’s bar, one line per player: yours, and a group-mate’s once the app knows the pet is theirs. Opened, a player’s bar lists each pet as one row - click it for the pet’s own skills. Per-skill numbers stay the player’s own; a pet’s damage is never folded into them. The meters’ Split pets button gives each pet its own line again.',
  separate:
    'Your pet gets its own bar beside yours, and each bar drills into its own skills. The DPS chart’s gold line is you alone; your pet and your group get lines of their own.',
  grouped:
    'Click a total to show or hide the player and pets. Pet spells and summon timing can identify owners without /pet who leader. In Everyone, right-click an unknown or inferred pet to assign its owner for this zone visit. Turn off combined pet bars to edit individual pets.'
}

/**
 * ONE PLAYER'S PETS IN ONE BAR (owner, 2026-12-02: "add a toggle to group a player's pets together
 * in a single bar on the meter as "<player's name>'s Pets""). Off by default. It rides on all three
 * layouts (petRows.meterPanel says how), so it is a switch under them, not a fourth button.
 */
const TOGETHER_HINT: Record<PetLayout, string> = {
  nested:
    'Each player’s pets are inside that player’s bar already: opened, the bar lists them as one row, and that row opens to each pet. Pets whose owner has no bar share one.',
  separate: 'One bar for each player’s pets instead of one bar per pet; click it for each pet.',
  grouped: 'The line under each player is all their pets in one; click it for each pet.'
}

function PetsTogetherSetting({ layout, label }: { layout: PetLayout; label: string }): JSX.Element {
  const [on, setOn] = usePetsTogether()
  return (
    <Stack spacing={0.25}>
      <FormControlLabel
        control={
          <Switch size="small" checked={on} data-testid="pref-pets-together" onChange={(e) => setOn(e.target.checked)} />
        }
        label={<Typography variant="body2">Group a player’s pets in one bar</Typography>}
      />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {on
          ? `${TOGETHER_HINT[layout]} Your pets’ row reads “${label}”. A player with only one pet keeps the pet’s own row.`
          : 'Each pet has its own row, as the layout above draws it.'}
      </Typography>
    </Stack>
  )
}

function PetLayoutSetting(): JSX.Element {
  const [layout, setLayout] = usePetLayout()
  const selfName = useModule<CharacterSnap>('character')?.character?.name ?? null
  const pack = usePetPack(selfName)
  const showName = useShowSelfName()
  return (
    <Stack spacing={1}>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={layout}
        data-testid="pref-pet-layout"
        // `exclusive` hands back null when the chosen button is pressed again; there is no fourth
        // state, so that is a no-op.
        onChange={(_e, v: PetLayout | null) => {
          if (v !== null) setLayout(v)
        }}
        sx={{ alignSelf: 'flex-start' }}
      >
        {PET_LAYOUTS.map((l) => (
          <ToggleButton key={l} value={l} data-testid={`pref-pet-layout-${l}`} sx={{ px: 1.5, py: 0.25 }}>
            {LAYOUT_LABEL[l]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {LAYOUT_HINT[layout]}
      </Typography>
      <PetsTogetherSetting layout={layout} label={petsLabel(showName ? selfName : null)} />
      <PetLayoutPreview layout={layout} pack={pack} />
    </Stack>
  )
}

/**
 * WHAT A METER ROW'S DPS DIVIDES BY (owner, 2026-12-13; shared/meterDpsMode.ts). Fight by default,
 * after tester feedback; Active is the owner's own-clock view; Both shows the two side by side.
 * The same key the damage overlay's and the Combat tab's Fight | Active | Both buttons write, so a
 * click in any of them moves this one too.
 */
function DpsModeSetting(): JSX.Element {
  const [mode, setMode] = useDpsMode()
  return (
    <Stack spacing={1}>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={mode}
        data-testid="pref-dps-mode"
        // `exclusive` hands back null when the chosen button is pressed again: a no-op.
        onChange={(_e, v: DpsMode | null) => {
          if (v !== null) setMode(v)
        }}
        sx={{ alignSelf: 'flex-start' }}
      >
        {DPS_MODES.map((m) => (
          <ToggleButton key={m} value={m} data-testid={`pref-dps-mode-${m}`} sx={{ px: 1.5, py: 0.25 }}>
            {DPS_MODE_LABEL[m]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {DPS_MODE_HINT[mode]}
      </Typography>
    </Stack>
  )
}

/**
 * Show YOUR name instead of "You" on the damage meters (owner ask). OFF by default: the engine
 * folds every self reference to "You" and that is what the meters have always shown; this only
 * swaps the DISPLAY of the self row — `Primitive (You)` — on the Combat tab, the Overview Damage
 * card and the floating overlay meter, and "Copy this view" matches that. The " (You)" tag stays
 * because a group-mate could share the name. Everything else (timeline, heals, alerts) is unchanged.
 */
function SelfNameSetting(): JSX.Element {
  const [on, setOn] = useSelfMeterNameToggle()
  return (
    <Stack spacing={1}>
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={on}
            data-testid="pref-self-meter-name"
            onChange={(e) => setOn(e.target.checked)}
          />
        }
        label={<Typography variant="body2">Show my character name instead of “You”</Typography>}
      />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {on
          ? 'Your row on the damage meters reads “your character’s name (You)”. Timeline, healing and alerts still say “You”.'
          : 'Your row on the damage meters reads “You”.'}
      </Typography>
    </Stack>
  )
}

/** Scope first, then layout: whose damage the meters show, and where the pet's sits inside it. */
export function combatSection(): PrefSection {
  return {
    id: 'combat',
    label: 'Combat',
    icon: <BarChartIcon fontSize="small" />,
    items: [
      {
        id: 'meter-scope',
        label: 'Whose damage the meters show',
        keywords:
          'scope whose damage you group everyone party raid roster member members source cohort filter meter meters overlay combat dps show hide',
        content: <MeterScopeSetting />
      },
      {
        id: 'dps-mode',
        label: 'How DPS is timed',
        keywords:
          'dps mode fight active both clock time timer divide divisor rate meter meters overlay combat own attacking eqlogparser sdps whole fight pet died decay column',
        content: <DpsModeSetting />
      },
      {
        id: 'combine-pet',
        label: 'Where pets’ damage shows',
        keywords:
          'pet pets combine merge split roll up damage breakdown solo meter drill charm nest source zoom default level owner master group grouped stacked together party leader chart graph line multiple several two kunark bifurcation summoner arte one bar',
        content: <PetLayoutSetting />
      },
      {
        id: 'resist-evidence',
        label: 'What teaches the resist numbers',
        // Written for the person who saw a mob's resist number move and came looking for why, so
        // the words they would use about the FEATURE (resists, mob page, con card) are here beside
        // the words for the thing the switch is about (pets, charm, NPC casters).
        keywords:
          'resist resists resistance evidence npc mob creature pet pets charm charmed caster casters learn mine mined data mob page con card magic fire cold poison disease sample samples',
        content: <ResistEvidenceSetting />
      },
      {
        id: 'self-meter-name',
        label: 'Show my character name instead of “You”',
        keywords:
          'self you your name character meter meters overlay combat dps row label who am i my name identity personal',
        content: <SelfNameSetting />
      }
    ]
  }
}
