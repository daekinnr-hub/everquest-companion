// factions/RaceUnlocksPanel.tsx — RACE OPENING, as the server itself defines it: each
// `Race Unlock - <Race>` achievement's requirement rows read `Get maximum faction with <X>`, so
// a race unlock IS a faction checklist and it lives on the Factions tab (the achievements dump
// supplies the checklist, shared/outputs/achievements.ts raceUnlockClaims; the standings rows
// supply how far each faction has to go).
//
// THE HEADER CARD AT THE TOP (owner, 2026-12-07, the remake: "obviously there"): "Race unlocks: N open · M to earn".
// The races still to earn are cards, closest first (points left over their required factions, factionBestWays.ts
// `raceCards`), each faction a progress bar with its points to go; a click on a card shows each missing faction's
// best way (a click on its bars; the title row folds it: below) (the opened row's Best ways ranking) with a Plan link into the Faction Planner,
// and each faction line still to earn has a Plan icon at its right that opens the planner on that best way at once. The open races collapse
// into one compact checked row. A race the log completed after the dump is open (the dump's C OR the log's line:
// useFactionRows, shared/achievementLog.ts). Renders nothing without an achievements dump: the data line above
// names the command.
//
// EACH CARD FOLDS TO ITS TITLE ROW (owner, 2026-12-07: "make it so i can minimize each faction to just the title
// row"): the title row (race, points left, "needs N of M") toggles the fold, with a chevron button in it; the body
// (the bars) keeps the click that shows the best ways, so the two never fight. Folded cards keep their grid width,
// so a row of folded cards is just shorter. Which races are folded is remembered (`RACE_FOLDED_KEY`), and the header
// has Collapse all / Expand all beside the counts.
//
// AN OPEN RACE OPENS AGAIN ON A CLICK (owner, 2026-12-09: "click a done one to expand it back to a normal panel so i
// can see what the 3 factions are"): each ✓ name in the Open row is a button that adds that race's card to the grid,
// after the races to earn, the same card with "open" where the points left go. Several can be open at once; a click
// on the name again, or on the card's chevron, takes it back to the row. Kept for the session only (module state).

import { type JSX, useMemo, useState } from 'react'
import { Box, IconButton, LinearProgress, Link, Paper, Stack, Tooltip, Typography } from '@mui/material'
import { alpha, type Theme } from '@mui/material/styles'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import RouteIcon from '@mui/icons-material/Route'
import type { RaceUnlockClaim } from '@shared/outputs/achievements'
import type { PlannerTarget } from '@shared/factionPlanner'
import { lossWords, type FactionWay } from '@shared/factionWays'
import { useRawPref } from '../combat/useCombatPrefs'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { allFolded, bestWay, plannableWay, needsCaption, noWayWords, foldAllRaces, foldedRaces, raceCards, toggleFoldedRace, toggleOpenedRace, type RaceCard, type RaceNeed } from './factionBestWays'
import type { FactionRowVm } from './useFactionRows'
import { PROGRESS_TRACK_SX } from '../../components/progressTrack'

/** Where folding the cards away (the header's arrow) is remembered (a promise to every install: never rename). */
export const RACE_CARDS_KEY = 'eq.factions.raceCards'
/** Where the races folded to their title row are remembered, a JSON list of names (never rename). */
export const RACE_FOLDED_KEY = 'eq.factions.raceCardsFolded'

interface CardLinks {
  /** reveal a required faction's row in the table below */
  onFind?: (name: string) => void
  waysById: ReadonlyMap<number, readonly FactionWay[]>
  /** each row's ways before the filters (useFactionBestWays.ts `useWayTotals`): none known, or how many are hidden */
  waysTotal: ReadonlyMap<number, number>
  onPlan?: (t: PlannerTarget) => void
  /** the hidden-ways line's Show: every filter that sets a way aside, off */
  onShowWays?: () => void
}

/** The Faction Planner's target for a faction's way (the Plan icon and the Plan → link open the same one). */
function planTarget(faction: string, way: FactionWay): PlannerTarget {
  return { faction, kind: way.kind, name: way.name, page: way.page }
}

/** The Plan icon's outline, so it reads as a button (owner, 2026-12-07: "put a small border around the icon maybe,
 *  it's not obvious it's clickable"): a 1px gold border, small rounded corners, 2px padding, a faint gold fill on
 *  hover and a focus ring; 1 + 2 + 14 + 2 + 1 = 20px, the caption's line, so the faction line stays one row. */
const PLAN_ICON_SX = {
  p: 0.25,
  flexShrink: 0,
  border: 1,
  borderColor: 'primary.main',
  borderRadius: 0.5,
  '&:hover': { bgcolor: (t: Theme) => alpha(t.palette.primary.main, 0.16) },
  '&.Mui-focusVisible, &:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 }
} as const

/** A faction line's Plan icon: the Faction Planner on its best way (the shared ranking), at once. Nothing on a done
 *  line, for a faction missing from the export, or with no known way. */
function NeedPlanIcon({ need, links }: { need: RaceNeed; links: CardLinks }): JSX.Element | null {
  const { onPlan } = links
  const best = need.done || need.row === undefined || onPlan === undefined ? null : plannableWay(links.waysById.get(need.row.id) ?? [])
  if (best === null || onPlan === undefined) return null
  return (
    <Tooltip title={`Plan: ${best.way.name}`} describeChild>
      <IconButton
        size="small"
        color="primary"
        data-testid="factions-race-need-plan"
        aria-label={`Plan ${need.name}`}
        onClick={(e) => {
          e.stopPropagation()
          onPlan(planTarget(need.name, best.way))
        }}
        sx={PLAN_ICON_SX}
      >
        <RouteIcon sx={{ fontSize: 14 }} />
      </IconButton>
    </Tooltip>
  )
}

/** One required faction: its name (a click finds its row), the standing and points to go, the Plan icon (not on a
 *  done line; owner, 2026-12-07: "maybe an icon next to these for that PLAN option?"), and the bar. The line stays
 *  one row at the card's width: the "to go" text, then the name, shrink with an ellipsis (full text on hover). */
function NeedBar({ need, links }: { need: RaceNeed; links: CardLinks }): JSX.Element {
  const right = need.done ? 'done' : need.row === undefined ? 'not in your faction export' : `${String(need.row.standing)} · ${need.row.toMax.toLocaleString('en-US')} to go`
  const fit = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
  return (
    <Box sx={{ mb: 0.75 }} data-testid="factions-race-need">
      <Stack direction="row" spacing={0.75} sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Link
          component="button"
          variant="caption"
          underline="hover"
          color={need.done ? 'success.main' : 'inherit'}
          title={need.name}
          onClick={(e) => {
            e.stopPropagation()
            links.onFind?.(need.name)
          }}
          sx={{ ...fit, textAlign: 'left', flexShrink: 1 }}
        >
          {need.done ? '✓ ' : ''}
          {need.name}
        </Link>
        <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center', minWidth: 0, flexShrink: 3 }}>
          <Typography
            variant="caption"
            title={right}
            sx={{ ...fit, color: need.done ? 'success.main' : 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
          >
            {right}
          </Typography>
          <NeedPlanIcon need={need} links={links} />
        </Stack>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={need.done ? 100 : (need.row?.pct ?? 0)}
        color={need.done ? 'success' : 'primary'}
        sx={{ ...PROGRESS_TRACK_SX, height: 5, borderRadius: 1, mt: 0.25 }}
      />
    </Box>
  )
}

/** A missing faction with no way listed: not in the export, every way set aside by the filters (how many, and Show),
 *  or none known at all. */
function NoWay({ listed, hidden, onShow }: { listed: boolean; hidden: number; onShow: (() => void) | undefined }): JSX.Element {
  if (!listed) return <>not in your faction export</>
  if (hidden <= 0) return <span title="No wiki quest or mob page raises this faction, and no kill in your log has raised it.">{noWayWords(hidden)}</span>
  return (
    // the Show link switches filters, not the card: its click stays off the card's own
    <span onClick={(e) => e.stopPropagation()}>
      {noWayWords(hidden)}{' '}
      <HiddenByFiltersNote count={hidden} one="way" many="ways" dot {...(onShow === undefined ? {} : { onShow })} testId="factions-race-best-hidden" />
    </span>
  )
}

/** The marks after a race card's best way: seen only in your log, the wiki's pick, buyable, the run's loss. */
function BestWayMarks({ way }: { way: FactionWay }): JSX.Element {
  return (
    <>
      {way.logOnly === true && (
        <Box component="span" sx={{ color: 'warning.main' }} title="No wiki page lists this kill for the faction: your log saw it raise it">
          {' '}
          · seen in your log
        </Box>
      )}
      {way.wikiPick !== undefined && (
        <Box component="span" sx={{ color: 'info.main' }} title={`The wiki: "${way.wikiPick}"`}>
          {' '}
          · wiki pick
        </Box>
      )}
      {way.buy !== undefined && (
        <Box component="span" sx={{ color: 'success.main' }} title={way.buy.at === undefined ? undefined : `buy at ${way.buy.at}`}>
          {' '}
          · buyable
        </Box>
      )}
      {way.loss !== undefined && (
        <Box component="span" sx={{ color: 'error.main' }}>
          {' '}
          · {lossWords(way.loss)}
        </Box>
      )}
    </>
  )
}

/** The opened card's lines: each missing faction's best way and its Plan link. */
function BestLines({ card, links }: { card: RaceCard; links: CardLinks }): JSX.Element {
  return (
    <Box sx={{ borderTop: 1, borderColor: 'divider', mt: 0.5, pt: 0.75 }} data-testid="factions-race-best">
      {card.needs
        .filter((n) => !n.done)
        .map((n) => {
          const ways = n.row === undefined ? [] : (links.waysById.get(n.row.id) ?? [])
          const best = bestWay(ways)
          const plan = plannableWay(ways)
          const hidden = n.row === undefined ? 0 : (links.waysTotal.get(n.row.id) ?? 0) - ways.length
          return (
            <Stack key={n.name} direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline', py: 0.25 }}>
              <Typography variant="caption" sx={{ minWidth: 0 }}>
                <b>{n.name}:</b>{' '}
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {best === null ? <NoWay listed={n.row !== undefined} hidden={hidden} onShow={links.onShowWays} /> : `${best.way.name}, ${best.cost}`}
                </Box>
                {best !== null && <BestWayMarks way={best.way} />}
              </Typography>
              {plan !== null && links.onPlan !== undefined && (
                <Link
                  component="button"
                  variant="caption"
                  underline="hover"
                  data-testid="factions-race-plan"
                  onClick={(e) => {
                    e.stopPropagation()
                    links.onPlan?.(planTarget(n.name, plan.way))
                  }}
                  sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}
                >
                  Plan →
                </Link>
              )}
            </Stack>
          )
        })}
    </Box>
  )
}

/** A card's title words: a race to earn (points left, "needs N of M") or an open race shown again ("open"). */
function cardWords(card: RaceCard, folded: boolean, isOpen: boolean, first: boolean): { right: string; rightColor: string; caption: string; foldLabel: string; foldTitle: string } {
  if (isOpen) {
    return {
      right: '✓ open',
      rightColor: 'success.main',
      caption: `opened with ${String(card.needs.length)} factions at max`,
      foldLabel: `Close ${card.race}`,
      foldTitle: 'Back to the Open row'
    }
  }
  return {
    right: card.unknown ? 'points left unknown' : `${card.pointsLeft.toLocaleString('en-US')} pts left`,
    rightColor: 'warning.main',
    caption: `${needsCaption(card.missing, card.needs.length)}${first ? ' · closest' : ''}`,
    foldLabel: `${folded ? 'Expand' : 'Collapse'} ${card.race}`,
    foldTitle: folded ? 'Show the factions' : 'Fold to the title row'
  }
}

/** One race to earn: a title row (its name and points left, how many factions it still needs) that folds the card,
 *  and, unfolded, a bar per faction; a click on the bars shows the best ways. */
function RaceCardBox({
  card,
  first,
  folded,
  onFold,
  links,
  isOpen = false
}: {
  card: RaceCard
  first: boolean
  folded: boolean
  onFold: () => void
  links: CardLinks
  /** an open race shown again from the Open row: "open" for the points, and the chevron sends it back */
  isOpen?: boolean
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const toggle = (): void => setOpen((v) => !v)
  const best = open && !folded
  const words = cardWords(card, folded, isOpen, first)
  return (
    <Paper
      variant="outlined"
      data-testid="factions-race-card"
      data-race={card.race}
      data-folded={folded ? 'true' : 'false'}
      sx={{ p: 1.25, borderColor: best ? 'primary.main' : 'divider', '&:hover': { borderColor: 'primary.main' } }}
    >
      <Box data-testid="factions-race-title" onClick={onFold} sx={{ cursor: 'pointer', userSelect: 'none' }}>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <IconButton
            size="small"
            data-testid="factions-race-fold"
            aria-expanded={!folded}
            aria-label={words.foldLabel}
            title={words.foldTitle}
            onClick={(e) => {
              e.stopPropagation()
              onFold()
            }}
            sx={{ p: 0, ml: -0.25 }}
          >
            {folded ? <ChevronRightIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
          </IconButton>
          <Typography variant="subtitle2" sx={{ flexGrow: 1, minWidth: 0 }} noWrap>
            {card.race}
          </Typography>
          <Typography variant="caption" sx={{ color: words.rightColor, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {words.right}
          </Typography>
        </Stack>
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mb: folded ? 0 : 0.75 }}>
          {words.caption}
        </Typography>
      </Box>
      {!folded && (
        <Box
          role="button"
          tabIndex={0}
          aria-expanded={open}
          aria-label={`Best ways for ${card.race}`}
          data-testid="factions-race-body"
          onClick={toggle}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              toggle()
            }
          }}
          sx={{ cursor: 'pointer' }}
        >
          {card.needs.map((n) => (
            <NeedBar key={n.name} need={n} links={links} />
          ))}
          {open && <BestLines card={card} links={links} />}
        </Box>
      )}
    </Paper>
  )
}

/** The open races as one compact checked row; each name opens (or closes) its card. */
function OpenRow({ open, opened, onToggle }: { open: readonly string[]; opened: ReadonlySet<string>; onToggle: (race: string) => void }): JSX.Element | null {
  if (open.length === 0) return null
  return (
    <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 1 }} data-testid="factions-races-open">
      <Box component="b" sx={{ color: 'text.primary', mr: 1 }}>
        Open ({open.length})
      </Box>
      {open.map((r) => (
        <Link
          key={r}
          component="button"
          variant="caption"
          underline="hover"
          aria-pressed={opened.has(r)}
          title={opened.has(r) ? `Back to the row: ${r}` : `Show ${r}'s factions`}
          data-testid="factions-race-open-name"
          data-race={r}
          onClick={() => onToggle(r)}
          sx={{ color: 'success.main', mr: 1.25, whiteSpace: 'nowrap', fontWeight: opened.has(r) ? 700 : 400, verticalAlign: 'baseline' }}
        >
          ✓ {r}
        </Link>
      ))}
    </Typography>
  )
}

/** The header's Collapse all / Expand all over the cards on screen. */
function FoldAllLink({ races, raw, set }: { races: readonly string[]; raw: string | null; set: (v: string | null) => void }): JSX.Element {
  const all = allFolded(raw, races)
  return (
    <Link
      component="button"
      variant="caption"
      underline="hover"
      data-testid="factions-races-fold-all"
      onClick={() => set(foldAllRaces(raw, races, !all))}
      sx={{ color: 'text.secondary' }}
    >
      {all ? 'Expand all' : 'Collapse all'}
    </Link>
  )
}

/** The ✓ races opened again this session: survives a tab switch, not a restart (no stored pref). */
let sessionOpened: ReadonlySet<string> = new Set()

/** The panel. `races` undefined ⇒ no achievements dump on record ⇒ nothing at all. */
export default function RaceUnlocksPanel({
  races,
  rows,
  ...links
}: {
  races?: RaceUnlockClaim[]
  rows: readonly FactionRowVm[]
} & CardLinks): JSX.Element | null {
  const cards = useMemo(() => (races === undefined ? null : raceCards(races, rows)), [races, rows])
  const [rawHide, setRawHide] = useRawPref(RACE_CARDS_KEY)
  const shown = rawHide !== 'off'
  const toggleShown = (): void => setRawHide(shown ? 'off' : null)
  const [rawFolded, setRawFolded] = useRawPref(RACE_FOLDED_KEY)
  const folded = useMemo(() => foldedRaces(rawFolded), [rawFolded])
  const [opened, setOpened] = useState<ReadonlySet<string>>(sessionOpened)
  const toggleOpened = (race: string): void => {
    sessionOpened = toggleOpenedRace(opened, race)
    setOpened(sessionOpened)
  }
  if (cards === null || (cards.open.length === 0 && cards.toEarn.length === 0)) return null
  return (
    <Paper variant="outlined" sx={{ px: 1.5, py: 1, mb: 1 }} data-testid="factions-races">
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', mb: shown ? 1 : 0 }}>
        {/* the fold at the LEFT, an arrow, and the title folds too (owner, 2026-12-07: "move the HIDE over to the
            LEFT somewhere maybe a simple arrow toggle?") */}
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', cursor: 'pointer', userSelect: 'none' }} onClick={toggleShown} data-testid="factions-races-title">
          <IconButton
            size="small"
            data-testid="factions-races-toggle"
            aria-expanded={shown}
            aria-label={shown ? 'Collapse race unlocks' : 'Expand race unlocks'}
            onClick={(e) => {
              e.stopPropagation()
              toggleShown()
            }}
            sx={{ p: 0, ml: -0.5 }}
          >
            {shown ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
          <Typography variant="h6" component="h2" sx={{ fontSize: 17, fontWeight: 700 }}>
            Race unlocks
          </Typography>
        </Stack>
        <Typography variant="body2" data-testid="factions-races-summary">
          <Box component="span" sx={{ color: 'success.main' }}>{cards.open.length} open</Box>
          <Box component="span" sx={{ color: 'text.secondary' }}> · </Box>
          <Box component="span" sx={{ color: 'warning.main' }}>{cards.toEarn.length} to earn</Box>
        </Typography>
        {shown && cards.toEarn.length > 0 && (
          <FoldAllLink races={cards.toEarn.map((c) => c.race)} raw={rawFolded} set={setRawFolded} />
        )}
        <Box sx={{ flexGrow: 1 }} />
        {shown && cards.toEarn.length > 0 && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Each race needs every listed faction at max. Closest first; click a card for the best ways, its title to fold it.
          </Typography>
        )}
      </Stack>
      {shown && (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 1.25, alignItems: 'start' }}>
            {cards.toEarn.map((c, i) => (
              <RaceCardBox
                key={c.race}
                card={c}
                first={i === 0 && !c.unknown}
                folded={folded.has(c.race)}
                onFold={() => setRawFolded(toggleFoldedRace(rawFolded, c.race))}
                links={links}
              />
            ))}
            {cards.openCards
              .filter((c) => opened.has(c.race))
              .map((c) => (
                <RaceCardBox key={c.race} card={c} first={false} folded={false} onFold={() => toggleOpened(c.race)} links={links} isOpen />
              ))}
          </Box>
          <OpenRow open={cards.open} opened={opened} onToggle={toggleOpened} />
        </>
      )}
    </Paper>
  )
}
