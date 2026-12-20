// maps/MapZoneAdvice - "where should I level", for one level and one goal, as the wiki's own table.
//
// Owner asks (kaltinril 2026-09-11, -12): *"somewhere it shows recommendation for where to level,
// where to get motes"*, then three goals (experience, mote grade, wish list). Since 2026-12-09 the
// table is the wiki's "Recommended Levels and ZEM List" layout (owner, after a proof of concept:
// "get rid of the normal view and just make the detailed view it"): a dot per level step, the range,
// the ZEM, best first.
//
// EVERYTHING IS BAKED AT DEV TIME (shared/zoneLevelTable.ts, scripts/gen-zone-level-table.mts): this
// file picks the level, the goal and the expansions, joins the player's wish list (the one live input),
// and asks `rankLevelTable` for the order. The Era chip's choice and the era rules are zoneAdvice.ts's
// (`zoneHuntable`), the same refusals the old table made.

import { useMemo, useState, type JSX } from 'react'
import { Box, Button, Paper, Stack, Typography } from '@mui/material'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import MenuBookIcon from '@mui/icons-material/MenuBook'
import { zoneHuntable } from '@shared/zoneAdvice'
import { levelCapNow } from '@shared/eraScope'
import { metVersion } from '@shared/metInLog'
import { LEFT_OUT_WORDS, ZONE_LEVEL_TABLE, rankLevelTable, type LeftOutReason } from '@shared/zoneLevelTable'
import type { ProgressionSnap } from '@shared/types'
import { useModule } from '../../lib/useModule'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'
import { useWishlist } from '../wishlist/useWishlist'
import MapZoneAdviceBar, { DEFAULT_QUERY, type AdviceQuery } from './MapZoneAdviceBar'
import MapZoneLevelTable, { DOT_STYLE, Dot } from './MapZoneLevelTable'
import { useEraView } from '../../lib/useEraFilter'
import { wishedByZone } from './zoneBands'

/** What an empty table means depends on which goal it is. */
function emptyText(goal: AdviceQuery['goal'], level: number, haveWishes: boolean): string {
  if (!Number.isFinite(level) || level <= 0) return 'Type a level to see where to hunt.'
  if (goal === 'wish') {
    return haveWishes
      ? 'Nothing on your wish list drops in a zone you can hunt at this level.'
      : 'Your wish list is empty - add items on the Gear tab and this will rank the zones that drop them.'
  }
  return 'No zone fits this level with these expansions.'
}

/** The Key: the wiki's four marks, and the derived dot. */
function Key(): JSX.Element {
  return (
    <Stack direction="row" spacing={1.5} useFlexGap data-testid="zone-advice-key" sx={{ flexWrap: 'wrap', alignItems: 'center', mb: 0.75 }}>
      {(Object.keys(DOT_STYLE) as (keyof typeof DOT_STYLE)[]).map((f) => (
        <Typography key={f} variant="caption" sx={{ color: 'text.secondary', display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          <Dot fit={f} derived={false} />
          {DOT_STYLE[f].words}
        </Typography>
      ))}
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
        <Dot fit="efficient" derived />
        smaller, dotted: derived from mob levels (no wiki mark)
      </Typography>
    </Stack>
  )
}

/** A collapsed disclosure in the app's caption type. */
function Fold({ summary, children, testId }: { summary: string; children: JSX.Element; testId: string }): JSX.Element {
  return (
    <Box component="details" data-testid={testId} sx={{ mt: 0.5, '& summary': { cursor: 'pointer', color: 'text.secondary', fontSize: 12 } }}>
      <summary>{summary}</summary>
      <Box sx={{ pl: 2, pt: 0.5, color: 'text.secondary', fontSize: 12 }}>{children}</Box>
    </Box>
  )
}

const HOW: readonly string[] = [
  "Range: the wiki's recommended range (Recommended Levels and ZEM List); where the wiki has no row, the zone's own mob levels (merchants, guildmasters and other townsfolk out, raid bosses out, odd high and low levels out).",
  "Dots: the wiki's own marks where its row has them; elsewhere derived from the mob levels when the app is built.",
  'Order: how well the zone fits your level (the dot, the range and how the mobs con to you, solo) times the ZEM for Experience; harder zones lead for Mote grade; the wished-item count leads for Wish list.',
  "Never listed: cities; for Experience, zones the wiki marks only for specific reasons; for Experience and Mote grade, zones it marks not recommended; zones with too few mobs known and no wiki range.",
  'Ranges and dots are computed when the app is built, from the wiki data of that release.'
]

/** The way to the other set of recommendations, big on purpose (owner, 2026-12-12: "we need a big ovbious 'see guide for other recommendations' ... with a link to the guide page"). */
function GuideButton({ onOpen }: { onOpen: () => void }): JSX.Element {
  return (
    <Button fullWidth variant="contained" size="large" startIcon={<MenuBookIcon />} endIcon={<ArrowForwardIcon />} onClick={onOpen} data-testid="zone-advice-guide" title="Opens Leveling > Guide" sx={{ mb: 1, flexShrink: 0, textTransform: 'none', fontSize: 16, fontWeight: 700 }}>
      See the Leveling Guide for other recommendations
    </Button>
  )
}

export default function MapZoneAdvice({ onPick, onOpenGuide }: { onPick?: (zone: string) => void; onOpenGuide: () => void }): JSX.Element {
  const [stored, setQueryState] = useState<AdviceQuery>(DEFAULT_QUERY)
  const era = useEraView('advice', false)
  // The level starts as yours (owner, 2026-09-14) and becomes the typed one once a number is typed.
  const [typed, setTyped] = useState(false)
  const stated = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  const query: AdviceQuery = typed || stated === null ? stored : { ...stored, level: String(stated) }
  const setQuery = (next: AdviceQuery): void => {
    if (next.level !== query.level) setTyped(true)
    setQueryState(next)
  }
  // The picker stops at today's cap (owner, 2026-12-09: "max is level 55").
  const typedLevel = Number.parseInt(query.level, 10)
  const level = Number.isFinite(typedLevel) ? Math.min(levelCapNow(), typedLevel) : typedLevel

  const wishlist = useWishlist().list
  const met = metVersion()
  const wished = useMemo(
    () => wishedByZone(new Set(wishlist.entries.map((e) => e.itemKey)), era, undefined, true),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys the era verdicts the walk reads
    [wishlist.entries, era, met]
  )
  const result = useMemo(() => {
    if (!Number.isFinite(level) || level <= 0) return { rows: [], leftOut: new Map<LeftOutReason, string[]>() }
    return rankLevelTable(ZONE_LEVEL_TABLE, level, query.goal, { huntable: (z) => zoneHuntable(z, level, era), wished, search: query.search })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys the era rules zoneHuntable reads
  }, [level, query.goal, query.search, era, wished, met])

  const leftOut = [...result.leftOut].filter(([why]) => !(query.goal === 'wish' && why === 'noWish'))
  const leftN = leftOut.reduce((a, [, z]) => a + z.length, 0)
  return (
    <Paper variant="outlined" data-testid="zone-advice" sx={{ p: 1, display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
      <GuideButton onOpen={onOpenGuide} />
      <MapZoneAdviceBar query={query} onChange={setQuery} count={result.rows.length} levelCap={levelCapNow()} />
      <Key />
      {result.rows.length === 0 ? (
        <Typography variant="body2" data-testid="zone-advice-empty" sx={{ color: 'text.disabled', p: 2 }}>
          {emptyText(query.goal, level, wishlist.entries.length > 0)}
        </Typography>
      ) : (
        <MapZoneLevelTable rows={result.rows} steps={ZONE_LEVEL_TABLE.steps} level={level} goal={query.goal} onPick={onPick} />
      )}
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.75 }}>
        Recommended ranges assume a fresh character leveling for the first time; gear, AAs and reincarnation let you go earlier (e.g. Kedge Keep at 26).
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
        {`ZEM: proven and measured come from players' logs and replace the wiki's number (scaled to the wiki's ${ZONE_LEVEL_TABLE.zemAnchor.zone}, itself unmeasured); wiki is not yet confirmed by logs; est. is the average of the wiki's ${String(ZONE_LEVEL_TABLE.zemCount)} ZEMs, for a zone with none. Hover a zone for its details.`}
      </Typography>
      <Fold summary="How this is ranked" testId="zone-advice-how">
        <Box component="ul" sx={{ m: 0, pl: 2 }}>
          {HOW.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </Box>
      </Fold>
      {leftN > 0 && (
        <Fold summary={`Why aren't other zones listed? (${String(leftN)})`} testId="zone-advice-why-not">
          <Box component="ul" sx={{ m: 0, pl: 2 }}>
            {leftOut.map(([why, zones]) => (
              <li key={why}>{`${LEFT_OUT_WORDS[why]}: ${zones.join(', ')}`}</li>
            ))}
          </Box>
        </Fold>
      )}
    </Paper>
  )
}
