// SpellVendorUpdates — "Spell vendors missing from the wiki", on the Gaps tab's Spells view (owner, 2026-12-08:
// "based on what's at the vendors you can help me do updates"). Every spell scroll the player's log saw a
// merchant quote or sell that the spell's wiki page does not list, grouped by merchant then spell, Kunark 51+
// first (shared/spellVendorUpdates.ts). Each entry: the editor link ABOVE the `{{SpellWhereRow` text to paste
// into the page's `where_to_obtain` (WIKI.md), a copy button and a Done mark that persists
// (spellVendorDoneStore.ts). Nothing is posted. A merchant also sells back what players sold it, so a pair with
// no evidence of standing stock (shared/spellVendorStock.ts) is left out until "Show seen-once" is on, and then
// marked (owner, 2026-12-08: "sometimes i click on an item and don't realize it's a player sold item into the
// vendor, so we have to be careful"); the list still says "from your log, check before saving".

import { type JSX, useMemo, useState } from 'react'
import { Box, Button, Chip, Link, Stack, Typography } from '@mui/material'
import { wikiEditUrl } from '@shared/gapUrls'
import { spellVendorUpdates, type SpellVendorGroup, type SpellVendorUpdate } from '@shared/spellVendorUpdates'
import { judgedVendorRowsBySpell } from '@shared/spellVendorStock'
import { copperText, SPELL_VENDORS_MODULE, type SpellVendorsSnap } from '@shared/spellVendors'
import { useModule } from '../../lib/useModule'
import { useUsableAtRank } from '../../lib/useUsableAtRank'
import { useLevelUnlocks } from '../leveling/useLevelUnlocks'
import { CopyButton } from '../combat/CopyButton'
import { PAGE_EXTRAS } from './useGapsData'
import { toggleSpellVendorDone, useSpellVendorDone } from './spellVendorDoneStore'
import { FilterChip } from '../../components/FilterChip'

const SEEN_ONCE_TITLE =
  "Your log saw this merchant offer it on one visit only, and it is no known spell vendor of the spell's classes: it may be a scroll a player sold to it. Check in game before adding."

const PRE = { m: 0, p: 1, flexGrow: 1, fontSize: 12, whiteSpace: 'pre-wrap', bgcolor: 'background.default', borderRadius: 1 } as const

function Entry({ u, done }: { u: SpellVendorUpdate; done: boolean }): JSX.Element {
  // "usable at 55 at +10": the app's mark only, never in the row to paste (owner, Q49: "on the wiki? no").
  const usable = useUsableAtRank(u.level)
  const facts = [u.level !== undefined ? `level ${String(u.level)}` : '', usable ?? '', u.copper !== undefined ? copperText(u.copper) : ''].filter(Boolean).join(', ')
  return (
    <Box sx={{ pl: 1, py: 0.5, opacity: done ? 0.5 : 1 }} data-testid="spell-vendor-update" data-key={u.key} data-done={done ? 'yes' : 'no'}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {u.spell}
        </Typography>
        {u.kunark && <Chip size="small" label="51+" variant="outlined" sx={{ height: 18, fontSize: 10 }} />}
        {u.seenOnce && (
          <Chip
            size="small"
            label="seen once"
            color="warning"
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
            title={SEEN_ONCE_TITLE}
            data-testid="spell-vendor-seen-once"
          />
        )}
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {facts}
        </Typography>
        <Chip
          size="small"
          label="Done"
          color={done ? 'primary' : 'default'}
          variant={done ? 'filled' : 'outlined'}
          onClick={() => toggleSpellVendorDone(u.key)}
          title="Mark it added on the wiki; it stays marked. The next data refresh drops it once the page lists the vendor."
          data-testid="spell-vendor-done"
        />
      </Stack>
      <Link href={wikiEditUrl(u.spell)} target="_blank" rel="noreferrer" variant="caption">
        Edit {u.spell} on the wiki
      </Link>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'flex-start' }}>
        <Box component="pre" sx={PRE}>
          {u.text}
        </Box>
        <CopyButton getText={() => u.text} title="Copy the row to add" />
      </Stack>
    </Box>
  )
}

function Group({ g, open, onToggle, done }: { g: SpellVendorGroup; open: boolean; onToggle: () => void; done: ReadonlySet<string> }): JSX.Element {
  const where = g.zone !== undefined ? ` (${g.zone})` : ''
  const kunark = g.kunark > 0 ? `, ${String(g.kunark)} Kunark 51+` : ''
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 0.5, mb: 0.5 }} data-testid="spell-vendor-group" data-merchant={g.merchant}>
      <Button size="small" onClick={onToggle} sx={{ textTransform: 'none', justifyContent: 'flex-start' }}>
        {open ? '▾' : '▸'} {g.merchant}
        {where}: {g.updates.length} {g.updates.length === 1 ? 'spell' : 'spells'}
        {kunark}
      </Button>
      {open && g.updates.map((u) => <Entry key={u.key} u={u} done={done.has(u.key)} />)}
    </Box>
  )
}

export default function SpellVendorUpdates(): JSX.Element | null {
  const data = useLevelUnlocks()
  const snap = useModule<SpellVendorsSnap>(SPELL_VENDORS_MODULE)
  const done = useSpellVendorDone()
  const [showDone, setShowDone] = useState(false)
  const [showSeenOnce, setShowSeenOnce] = useState(false)
  const [shown, setShown] = useState(false)
  // The open merchant: the first until one is picked; '' when the picked one was closed.
  const [openMerchant, setOpenMerchant] = useState<string | undefined>(undefined)
  const list = useMemo(
    () => spellVendorUpdates(data.spells, judgedVendorRowsBySpell(snap, data.spells), { done, showDone, showSeenOnce, wikiZone: PAGE_EXTRAS.zoneName }),
    [data.spells, snap, done, showDone, showSeenOnce]
  )
  const { groups, total, kunark, seenOnce, done: doneCount } = list
  if (total === 0 && seenOnce === 0 && done.size === 0) return null
  return (
    <Box sx={{ mb: 1.5 }} data-testid="spell-vendor-updates">
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Button size="small" onClick={() => setShown(!shown)} sx={{ textTransform: 'none' }} data-testid="spell-vendor-updates-toggle">
          {shown ? '▾' : '▸'} Spell vendors missing from the wiki: {total} ({kunark} Kunark 51+)
        </Button>
        {shown && (
          <FilterChip label="Show done" count={doneCount} on={showDone} onChange={setShowDone} title="Entries you marked Done: hidden unless this is on." testId="spell-vendor-show-done" />
        )}
        {shown && seenOnce > 0 && (
          <FilterChip
            label="Show seen-once"
            count={seenOnce}
            on={showSeenOnce}
            onChange={setShowSeenOnce}
            title="Pairs your log saw on one visit only at a merchant that is no known spell vendor of the spell's classes: maybe a scroll a player sold to it."
            testId="spell-vendor-show-seen-once"
          />
        )}
      </Stack>
      {shown && (
        <>
          <Typography variant="caption" component="div" sx={{ color: 'warning.main', mb: 0.5 }}>
            From your log, check before saving: a merchant also sells back what players sold it.
          </Typography>
          {groups.map((g, i) => (
            <Group
              key={g.merchant}
              g={g}
              open={openMerchant === undefined ? i === 0 : openMerchant === g.merchant}
              onToggle={() => setOpenMerchant((openMerchant === undefined ? i === 0 : openMerchant === g.merchant) ? '' : g.merchant)}
              done={done}
            />
          ))}
        </>
      )}
    </Box>
  )
}
