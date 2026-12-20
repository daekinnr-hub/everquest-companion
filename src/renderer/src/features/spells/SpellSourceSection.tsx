// spells/SpellSourceSection.tsx — WHERE TO GET THIS SPELL, on its page (owner, 2026-12-08, Kunark launch: which
// spells are sold and where, which only drop; "well based on what's at the vendors you can help me do updates").
//
// Every seller: the wiki's spell page rows and the merchants the player's own log saw quote or sell the scroll
// (`spellVendors`), the log's marked "seen by you" with the player's price. A merchant the log saw that the
// page does not list is the wiki help: the editor link ABOVE the rows to paste, in the page's own
// `where_to_obtain` layout (WIKI.md), and a copy button. Nothing is posted. A merchant also sells back what
// players sold it: a log seller with no evidence of standing stock (shared/spellVendorStock.ts) is marked "seen
// once: may be a player resell" and left out of the paste text (owner, 2026-12-08); the rows still say "from your
// log, check before saving".

import { type JSX, useMemo } from 'react'
import { Box, Link, Stack, Typography } from '@mui/material'
import { wikiEditUrl } from '@shared/gapUrls'
import { zoneBaseName } from '@shared/gapWikiZone'
import { findUnlockSpell, spellNameKey, spellSellerFromText, spellSourceOfSpell, spellSourceText, spellWhereAddText, type SpellSeller } from '@shared/spellSource'
import { judgedVendorRowsBySpell } from '@shared/spellVendorStock'
import { copperText, SPELL_VENDORS_MODULE, type SpellVendorsSnap } from '@shared/spellVendors'
import { useModule } from '../../lib/useModule'
import { useLevelUnlocks } from '../leveling/useLevelUnlocks'
import { GOOD_BAD_STANDARD, goodBadVar } from '@shared/goodBad'
import { lowestStatedLevel } from '@shared/spellVendorUpdates'
import { useUsableAtRank } from '../../lib/useUsableAtRank'
import { CopyButton } from '../combat/CopyButton'

function SellerLine({ s }: { s: SpellSeller }): JSX.Element {
  const where = s.zone !== undefined ? ` (${s.zone})` : ''
  const price = s.copper !== undefined ? `, ${copperText(s.copper)}` : ''
  return (
    <Typography variant="body2" data-testid="spell-source-seller" data-seen={s.seen ? 'yes' : 'no'} data-standing={s.standing ? 'yes' : 'no'}>
      {s.merchant}
      {where}
      {price}{' '}
      <Typography component="span" variant="caption" sx={{ color: s.standing ? 'text.secondary' : 'warning.main' }}>
        {spellSellerFromText(s)}
      </Typography>
    </Typography>
  )
}

export default function SpellSourceSection({ name }: { name: string }): JSX.Element | null {
  const data = useLevelUnlocks()
  const snap = useModule<SpellVendorsSnap>(SPELL_VENDORS_MODULE)
  // a spell the game took out of play is found too, so its card says "No longer obtainable"
  const spell = useMemo(() => findUnlockSpell(data, name), [data, name])
  const src = useMemo(() => {
    const seen = judgedVendorRowsBySpell(snap, data.spells).get(spellNameKey(name))
    return spellSourceOfSpell(spell, seen)
  }, [snap, data.spells, spell, name])
  // A scroll above your level that ranks make usable: "usable at 55 at +10" (owner, Q49: "on our tool sure, on
  // the wiki? no"), from its stated level; drawn only beside sellers, and never in the rows to paste.
  const stated = lowestStatedLevel(spell)
  const usable = useUsableAtRank(stated)
  if (name === '') return null
  const add = spellWhereAddText(src, (spell?.obtain?.vendors?.length ?? 0) > 0, zoneBaseName)
  return (
    <Box data-testid="spell-source-section" data-kind={src.kind}>
      <Typography variant="overline" sx={{ color: 'text.secondary' }}>
        Where to get it
      </Typography>
      {src.sellers.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {spellSourceText(src)}
        </Typography>
      ) : (
        <Stack spacing={0.25}>
          {src.sellers.map((s) => (
            <SellerLine key={`${s.merchant}-${s.zone ?? ''}`} s={s} />
          ))}
        </Stack>
      )}
      {usable !== null && src.sellers.length > 0 && (
        <Typography variant="caption" component="div" sx={{ color: goodBadVar('good', GOOD_BAD_STANDARD.good) }} data-testid="spell-source-usable-at">
          Level {String(stated)} scroll: {usable}
        </Typography>
      )}
      {add !== '' && (
        <Stack spacing={0.5} sx={{ mt: 1 }} data-testid="spell-source-wiki-add">
          <Typography variant="caption" sx={{ color: 'warning.main' }}>
            The wiki page does not list a vendor your log saw. From your log, check before saving: add to its where_to_obtain.
          </Typography>
          <Link href={wikiEditUrl(name)} target="_blank" rel="noreferrer" variant="body2">
            Edit {name} on the wiki
          </Link>
          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'flex-start' }}>
            <Box component="pre" sx={{ m: 0, p: 1, flexGrow: 1, fontSize: 12, whiteSpace: 'pre-wrap', bgcolor: 'background.default', borderRadius: 1 }}>
              {add}
            </Box>
            <CopyButton getText={() => add} title="Copy the rows to add" />
          </Stack>
        </Stack>
      )}
    </Box>
  )
}
