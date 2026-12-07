// components/ExportsMenu.tsx — the title bar's Exports button: every `/outputfile` command the app reads, each with a
// copy button and how old its file is, and a dot when the inventory export is stale.
//
// Owner, 2026-12-06: "Not on EVERY tab, but i mean, maybe a button to some sort of 'extraction commands' up top?" It
// sits beside the Overlay button and is styled like it. The inventory row also says what arrived since the export (the
// log counts it until the next one: "it should attempt to track from inventory export to next one, what if someone
// forgets to run it") and which storages a field export left out ("if someone does outputfile inventory without their
// bank open, we should not penalize them"). The words are shared/outputs/exportsSummary.ts; the in-page notices stay.

import { type JSX, useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Box, Menu, Typography } from '@mui/material'
import TerminalIcon from '@mui/icons-material/Terminal'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import type { LootSnap, ProgressionSnap } from '@shared/types'
import type { OutputFileStatus } from '@shared/outputs/kinds'
import { acquiredFromCrafting, INVENTORY_EXPORT_WINDOWS, lootedSinceExport } from '@shared/outputs/heldExport'
import { exportsSummary, readExportKinds } from '@shared/outputs/exportsSummary'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import { useModule } from '../lib/useModule'
import { formatAge } from '../lib/formatDate'
import { CopyButton } from '../features/combat/CopyButton'
import { useHeldProgress } from '../features/posky/progressStore'
import { rebaselineInstant } from '../features/inventory/countSource'
import { isQuestItem } from '../features/loot/lootItemData'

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

function ExportRow({ s, extra }: { s: OutputFileStatus; extra?: readonly string[] }): JSX.Element {
  const age = s.updatedAt === null ? 'not yet run' : formatAge(Date.parse(s.updatedAt))
  return (
    <Box data-testid={`exports-row-${s.kind}`} sx={{ px: 2, py: 0.75, minWidth: 340, maxWidth: 460 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 600, flexGrow: 1 }}>
          {s.command}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
          {age}
        </Typography>
        <CopyButton getText={() => s.command} title={`Copy ${s.command}`} />
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {s.why}
      </Typography>
      {extra?.map((line) => (
        <Typography key={line} variant="caption" sx={{ display: 'block', color: 'warning.main' }}>
          {line}
        </Typography>
      ))}
    </Box>
  )
}

export default function ExportsMenu(): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const statuses = useOutputStatuses()
  const inv = useInventorySummary()
  const rows = readExportKinds(statuses)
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
        title={inv.stale ? inv.hover : 'Export commands: the /outputfile commands this app reads'}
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
          borderColor: inv.stale ? 'warning.main' : 'divider',
          bgcolor: 'transparent',
          color: inv.stale ? 'warning.main' : 'text.secondary',
          cursor: 'pointer',
          outline: 'none',
          transition: 'background-color 120ms, color 120ms, border-color 120ms',
          '& svg': { fontSize: 16 },
          '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', color: 'text.primary' }
        }}
      >
        <Badge variant="dot" color="warning" invisible={!inv.stale} data-testid="exports-dot">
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
          <ExportRow key={s.kind} s={s} {...(s.kind === 'inventory' ? { extra: invExtra } : {})} />
        ))}
      </Menu>
    </Box>
  )
}
