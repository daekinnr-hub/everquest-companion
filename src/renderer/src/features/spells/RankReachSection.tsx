// spells/RankReachSection.tsx — REACH HIGHER SPELLS SOONER, on the Spell upgrades tab (Rulers of Kunark).
//
// The owner, 2026-12-07: "We can recommend they upgrade a higher spell potentially too." From launch a
// spell's upgrades lower the level it needs (1 per 2 ranks), so a spell up to 5 levels above yours can be
// cast now at +2 per level above: a level 52 spell at +8 for a level 48 character. `shared/spellRankReach.ts`
// lists them (the rule, the cap, the mote curve, the per-class level); this only draws the list, in the
// tab's own look (the dead-end rows' overline, body text and caption), with levels the game's way
// (`SpellLevelText`). Before launch the list is empty and the section draws nothing.

import { type JSX, useMemo } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import type { CharacterSnap } from '@shared/characterTypes'
import type { ClassAbbr } from '@shared/classCombo'
import type { LevelUnlockData } from '@shared/levelUnlocks'
import type { ObservedSpellRanksSnap } from '@shared/spellRanks'
import { rankReach, type RankReach } from '@shared/spellRankReach'
import { useMetVersion } from '../../lib/useMetInLog'
import { useModule } from '../../lib/useModule'
import { SpellTooltip } from '../../lib/SpellCard'
import { SpellLevelText } from '../../lib/SpellLevelText'
import { Tooltip } from '../../lib/Tooltip'
import { whole } from './spellbookFormat'

/** How many rows are drawn; the rest are counted. */
const SHOWN = 15

/** The row's name: the spell's hover card for a spell, the plain name for a discipline. */
function ReachName({ r }: { r: RankReach }): JSX.Element {
  const name = (
    <Typography component="span" variant="body2" sx={{ fontWeight: 500 }}>
      {r.name}
    </Typography>
  )
  if (r.kind === 'spell') return <SpellTooltip name={r.name} placement="right">{name}</SpellTooltip>
  return r.dispute === undefined ? name : <Tooltip title={r.dispute}>{name}</Tooltip>
}

/** What the row knows of the player's own copy: the rank the log saw, or that the spell is needed. */
function ownWords(r: RankReach): string {
  if (!r.seen) return 'needs the spell'
  return r.rank > 0 ? `yours at +${String(r.rank)}` : 'yours at base'
}

/** One spell: `Ice Spear (L52): +8 casts it now (you're 48)`, then the motes and the earlier steps. */
function ReachRow({ r, charLevel }: { r: RankReach; charLevel: number }): JSX.Element {
  const earlier = r.steps.slice(0, -1)
  return (
    <Box data-testid="rank-reach-row" data-spell={r.name} data-rank={r.castNowRank} sx={{ py: 0.25 }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }} useFlexGap>
        <ReachName r={r} />
        <Typography component="span" variant="body2" sx={{ color: 'text.secondary' }}>
          ({r.kind === 'disc' ? 'discipline, ' : ''}
          {r.cls} L
          <SpellLevelText level={r.neededLevel} {...(r.neededLevel === r.statedLevel ? {} : { baseLevel: r.statedLevel })} />)
        </Typography>
        <Typography component="span" variant="body2" data-testid="rank-reach-now">
          +{String(r.castNowRank)} casts it now (you&apos;re {String(charLevel)})
        </Typography>
      </Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="rank-reach-detail">
        {whole(r.castNowMotes)} mote points · {ownWords(r)}
        {earlier.map((s) => ` · +${String(s.rank)} at ${String(s.level)}`).join('')}
      </Typography>
    </Box>
  )
}

/**
 * The section, for the loadout's `classes`: the spells and disciplines above the log's level that an
 * upgrade makes usable now. Nothing at all when there are none (before launch, no level, no class).
 */
export function RankReachSection({
  data,
  ranks,
  classes
}: {
  data: LevelUnlockData
  ranks: ObservedSpellRanksSnap | null
  classes: readonly ClassAbbr[]
}): JSX.Element | null {
  const charLevel = useModule<CharacterSnap>('character')?.level?.level ?? null
  // The Kunark date passing moves `met` (a release date), so the list appears at the launch instant.
  const met = useMetVersion()
  const rows = useMemo(() => {
    void met
    return rankReach({ data, ranks, classes, charLevel })
  }, [data, ranks, classes, charLevel, met])
  if (rows.length === 0 || charLevel === null) return null
  return (
    <Box data-testid="rank-reach">
      <Typography variant="overline" sx={{ color: 'text.secondary' }}>
        Reach higher spells sooner
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 0.5 }}>
        Since Rulers of Kunark every 2 upgrades lower the level a spell or discipline needs by 1. These are
        above your level, and upgrading them makes them usable now.
      </Typography>
      <Stack>
        {rows.slice(0, SHOWN).map((r) => (
          <ReachRow key={`${r.kind}-${r.name}`} r={r} charLevel={charLevel} />
        ))}
      </Stack>
      {rows.length > SHOWN && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="rank-reach-capped">
          showing the cheapest {String(SHOWN)} of {String(rows.length)}
        </Typography>
      )}
    </Box>
  )
}
