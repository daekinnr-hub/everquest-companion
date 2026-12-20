// components/ExportsMenu.tsx — the title bar's Exports button: every `/outputfile` command the app reads, each with a
// copy button and how old its file is, then the commands whose answer the app reads from the log (/alt list, /pet
// inventory check, /who, /friends, /pet who leader), each with a copy button and when the app last saw its answer, and a
// dot when the inventory export is stale. The menu's switch turns the dot off
// for this character (owner, 2026-12-06: "with an ignore option somehow like that one guy that doesn't like the
// exclamation mark", the Alt. Adv. "Warn at 45+" switch's pattern).
//
// Owner, 2026-12-06: "Not on EVERY tab, but i mean, maybe a button to some sort of 'extraction commands' up top?" It
// sits beside the Overlay button and is styled like it. The inventory row also says what arrived since the export (the
// log counts it until the next one: "it should attempt to track from inventory export to next one, what if someone
// forgets to run it") and which storages a field export left out ("if someone does outputfile inventory without their
// bank open, we should not penalize them"). The words are shared/outputs/exportsSummary.ts; the in-page notices stay.
//
// Owner, 2026-12-07: "what about /alt list and /pet inventory check and any others we use?" Those write no file, so main's
// list does not know them: the second group is assembled here from the renderer modules that keep each answer's time
// (shared/outputs/logCommands.ts says which, and the words). No dot for them.
//
// Owner, 2026-12-07: "it would be nice to have 2 macro's the users can add in ... Then they can just click those buttons
// and it will do the 4-5 commands each". Under the rows, "Add as in-game buttons" opens the Macros tab with the two
// built-in macros (shared/macros/builtIns.ts) offered for this character's buttons; that tab's Review and send writes them.

import { type JSX, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Box, Button, FormControlLabel, Menu, Switch, Tooltip, Typography } from '@mui/material'
import TerminalIcon from '@mui/icons-material/Terminal'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import type { LevelingSnap, LootSnap, ProgressionSnap } from '@shared/types'
import type { OutputFileStatus } from '@shared/outputs/kinds'
import type { CharacterSnap } from '@shared/characterTypes'
import { acquiredFromCrafting, INVENTORY_EXPORT_WINDOWS, lootedSinceExport } from '@shared/outputs/heldExport'
import { exportsDotKey, exportsDotShown, exportsSummary, readExportKinds } from '@shared/outputs/exportsSummary'
import { friendsListingAt, LOG_COMMANDS, logCommandAge, newestSelfWhoAt, type LogCommandId, type LogSeen } from '@shared/outputs/logCommands'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import { BUILT_IN_MACROS } from '@shared/macros/builtIns'
import { useModule } from '../lib/useModule'
import { formatAge } from '../lib/formatDate'
import { CopyButton } from '../features/combat/CopyButton'
import { useHeldProgress } from '../features/posky/progressStore'
import { rebaselineInstant } from '../features/inventory/countSource'
import { isQuestItem } from '../features/loot/lootItemData'
import { useBoolPref } from '../features/combat/useCombatPrefs'
import { useKeptPetGear } from '../features/pets/keptPetGear'
import { useWhoLast } from '../features/overview/FriendsOnline'
import { useComboIntervals } from '../features/profiles/ClassComboData'
import { parkBuiltInsAsk } from '../features/macros/builtInsAsk'
import { primaryName } from '@shared/characterAliases'
import { useAliasAware } from '../lib/activeAliases'

const NO_LOOT: LootSnap = []

/** Every kind's registry status, re-read whenever a dump is picked up live (OutputKindLine's `useOutputStatus`, all kinds). */
function useOutputStatuses(): readonly OutputFileStatus[] {
  const [all, setAll] = useState<readonly OutputFileStatus[]>([])
  useEffect(() => {
    let alive = true
    const read = (): void => {
      void window.eq
        .outputsStatus()
        .then((s) => {
          if (alive) setAll(s)
        })
        .catch(() => undefined)
    }
    read()
    const offInv = window.eq.onInventoryReload(read)
    const offProgress = window.eq.onProgress(read)
    return () => {
      alive = false
      offInv()
      offProgress()
    }
  }, [])
  return all
}

/** What the inventory row and the button's dot say: arrivals since the export, old age, storages a field export left out. */
function useInventorySummary(): ReturnType<typeof exportsSummary> {
  const [progress] = useHeldProgress()
  const loot = useModule<LootSnap>('loot') ?? NO_LOOT
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  const progression = useModule<ProgressionSnap>('progression')
  const at = rebaselineInstant(progress?.inventorySource) ?? undefined
  const acquired = useMemo(() => acquiredFromCrafting(crafting, progression), [crafting, progression])
  // the items quests use, as the Plane of Sky notice names them: every loot would make the dot always on
  const since = useMemo(() => lootedSinceExport(loot, at, isQuestItem, acquired), [loot, at, acquired])
  const storages = progress?.inventoryStorages
  return useMemo(() => exportsSummary({ at, since, storages, now: Date.now(), age: (ms) => formatAge(ms) }), [at, since, storages])
}

const DOT_TIP =
  'On: a dot on the Exports button when a quest item arrived after your inventory export, or the export is over 12 hours old. Off: no dot for this character until you switch it back on; this menu still says what arrived since.'
const NO_CHARACTER_TIP = 'Waits for your log to name the character.'

/** The player's per-character switch for the button's dot (shared/outputs/exportsSummary.ts `exportsDotKey`). */
function useExportsDot(): { on: boolean; setOn: (on: boolean) => void; canSet: boolean } {
  // Kept under the alias group's primary: the alias and the original name share one switch.
  const who = useAliasAware(useModule<CharacterSnap>('character')?.character ?? null)
  const character = who === null ? null : primaryName(who)
  const [stored, store] = useBoolPref(exportsDotKey(character ?? ''), true)
  const setOn = useCallback(
    (v: boolean) => {
      if (character !== null) store(v)
    },
    [character, store]
  )
  return { on: character === null || stored, setOn, canSet: character !== null }
}

function DotSwitch({ on, setOn, canSet }: { on: boolean; setOn: (on: boolean) => void; canSet: boolean }): JSX.Element {
  return (
    <Tooltip title={canSet ? DOT_TIP : NO_CHARACTER_TIP}>
      <FormControlLabel
        control={<Switch size="small" checked={on} disabled={!canSet} onChange={(_e, v) => setOn(v)} slotProps={{ input: { 'aria-label': 'Exports dot' } }} data-testid="exports-dot-switch" />}
        label="Dot when the inventory export is out of date"
        slotProps={{ typography: { variant: 'body2' } }}
        sx={{ mx: 0, px: 2, pt: 0.5, whiteSpace: 'nowrap' }}
      />
    </Tooltip>
  )
}

/** When the app last saw each log command's answer for this character (shared/outputs/logCommands.ts, THE TIMES). */
function useLogSeen(): Record<LogCommandId, LogSeen> {
  const who = useModule<CharacterSnap>('character')
  const leveling = useModule<LevelingSnap>('leveling')
  const gear = useKeptPetGear(who)
  const intervals = useComboIntervals()
  const last = useWhoLast()
  const known = who?.character != null
  const aa = leveling?.aaList
  return {
    altList: aa === undefined ? undefined : (aa?.ts ?? null),
    petCheck: known ? (gear?.ts ?? null) : undefined,
    who: newestSelfWhoAt(who?.level, intervals),
    friends: friendsListingAt(last),
    petLeader: undefined
  }
}

const [EXPORT_MACRO, LOG_MACRO] = BUILT_IN_MACROS
const BUTTONS_TIP = `Opens the Macros tab on this character's newest loadout with two macros to put on its buttons: ${EXPORT_MACRO.name} types the four exports above (open ${INVENTORY_EXPORT_WINDOWS} first), ${LOG_MACRO.name} the five log commands, a second apart. Review and send there writes them to the game file, keeping a copy of it first. The game must be closed to send; log in after and they are on your buttons.`

/**
 * "Add as in-game buttons" (owner, 2026-12-07: "it would be nice to have 2 macro's the users can add in ... Then they can
 * just click those buttons and it will do the 4-5 commands each"): parks the ask for the Macros tab (its builtInsAsk.ts)
 * and opens it there. The tab's own placing and Review and send do the rest; nothing is written from here.
 */
function AddButtons({ onOpenMacros, onDone }: { onOpenMacros: () => void; onDone: () => void }): JSX.Element {
  // The buttons go into the character file, which the game keeps under the ORIGINAL name: the primary's.
  const who = useAliasAware(useModule<CharacterSnap>('character')?.character ?? null)
  return (
    <Box sx={{ px: 2, pt: 1 }}>
      <Tooltip title={BUTTONS_TIP}>
        <Button
          size="small"
          variant="outlined"
          data-testid="exports-add-buttons"
          onClick={() => {
            parkBuiltInsAsk({ character: who === null ? null : primaryName(who), server: who?.server ?? null })
            onDone()
            onOpenMacros()
          }}
        >
          Add as in-game buttons
        </Button>
      </Tooltip>
    </Box>
  )
}

function ExportRow({ id, command, why, age, extra }: { id: string; command: string; why: string; age: string; extra?: readonly string[] }): JSX.Element {
  return (
    <Box data-testid={`exports-row-${id}`} sx={{ px: 2, py: 0.75, minWidth: 340, maxWidth: 460 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 600, flexGrow: 1 }}>
          {command}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
          {age}
        </Typography>
        <CopyButton getText={() => command} title={`Copy ${command}`} />
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {why}
      </Typography>
      {extra?.map((line) => (
        <Typography key={line} variant="caption" sx={{ display: 'block', color: 'warning.main' }}>
          {line}
        </Typography>
      ))}
    </Box>
  )
}

export default function ExportsMenu({ onOpenMacros }: { onOpenMacros?: () => void }): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const statuses = useOutputStatuses()
  const inv = useInventorySummary()
  const dot = useExportsDot()
  const shown = exportsDotShown(inv.stale, dot.on)
  const rows = readExportKinds(statuses)
  const seen = useLogSeen()
  const invExtra = [`Open ${INVENTORY_EXPORT_WINDOWS} first.`, ...(inv.hover === '' ? [] : [inv.hover]), ...inv.storages]
  return (
    <Box data-no-drag sx={{ WebkitAppRegion: 'no-drag', display: 'flex', alignItems: 'center' }}>
      {/* a native `title`, not a tooltip, for the Overlay button's reason (JOS-143): a tooltip would lie over the menu */}
      <Box
        component="button"
        type="button"
        ref={btnRef}
        data-testid="exports-button"
        aria-label="Export commands"
        title={shown ? inv.hover : 'Export commands: the commands this app reads, as files and from your log'}
        aria-haspopup="true"
        aria-expanded={anchor != null}
        onClick={() => setAnchor(btnRef.current)}
        sx={{
          WebkitAppRegion: 'no-drag',
          display: 'flex',
          alignItems: 'center',
          gap: 0.25,
          height: 26,
          px: 1,
          borderRadius: 1,
          border: '1px solid',
          borderColor: shown ? 'warning.main' : 'divider',
          bgcolor: 'transparent',
          color: shown ? 'warning.main' : 'text.secondary',
          cursor: 'pointer',
          outline: 'none',
          transition: 'background-color 120ms, color 120ms, border-color 120ms',
          '& svg': { fontSize: 16 },
          '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', color: 'text.primary' }
        }}
      >
        <Badge variant="dot" color="warning" invisible={!shown} data-testid="exports-dot">
          <TerminalIcon />
        </Badge>
        <Typography variant="caption" sx={{ fontWeight: 600, ml: 0.5 }}>
          Exports
        </Typography>
        <ArrowDropDownIcon />
      </Box>
      <Menu
        anchorEl={anchor}
        open={anchor != null}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Typography variant="overline" color="text.secondary" sx={{ px: 2, display: 'block' }}>
          Type these in game
        </Typography>
        {rows.map((s) => (
          <ExportRow
            key={s.kind}
            id={s.kind}
            command={s.command}
            why={s.why}
            age={s.updatedAt === null ? 'not yet run' : formatAge(Date.parse(s.updatedAt))}
            {...(s.kind === 'inventory' ? { extra: invExtra } : {})}
          />
        ))}
        <Typography variant="overline" color="text.secondary" sx={{ px: 2, pt: 1, display: 'block' }}>
          And these (read from your log)
        </Typography>
        {LOG_COMMANDS.map((c) => (
          <ExportRow key={c.id} id={c.id} command={c.command} why={c.why} age={logCommandAge(seen[c.id], (ms) => formatAge(ms))} />
        ))}
        {onOpenMacros !== undefined && <AddButtons onOpenMacros={onOpenMacros} onDone={() => setAnchor(null)} />}
        <DotSwitch {...dot} />
      </Menu>
    </Box>
  )
}
