// BossDetailPanel — everything the app knows about one raid boss, in a column on the right of the roster in
// both layouts (owner-approved mockup, 2026-12-11; hover in List too since 2026-12-12). It shows the boss the
// pointer last rested on (sticky, so the pointer can travel into it), or the one pinned with its header's
// pin; with nothing shown yet, or after its close / Escape, the board's summary (targets per difficulty).
//
// What it shows: the portrait and the page's identity (level, class, era, zone, other names); your kills
// in the mode's reading (highest tier ever, or locked this week) with first and last kill, the count and
// the lockout's reset; the week's five rungs with the d0 hand mark; the Kunark voidling where the board
// knows it; the quests that need the boss; the loot table; the faction hits; Open mob page and Hide.

import { type JSX, memo } from 'react'
import { Box, Button, IconButton, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import PushPinIcon from '@mui/icons-material/PushPin'
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import type { ZoneShort } from '@shared/maps'
import { useSyncExternalStore } from 'react'
import type { TargetStatus } from './bossStatus'
import { chipFacts, killCountText, LIST_KILL_NOTE, mobTargetForStatus, summaryPicks, summaryRows, tierWord } from './bossCard'
import { BossPortrait } from './BossPortrait'
import { useDetail } from './BossInfo'
import { shownBoss } from './detailStore'
import { BossLoot } from './BossLoot'
import { NoteEditor } from './BossIcons'
import { VoidlingGlyph } from '../../lib/VoidlingGlyph'
import { TierPill } from './BossListRow'
import DifficultyLadder from './DifficultyLadder'
import { resetSentence, tierLadder, type TierLock } from './lockout'
import { ERA_LABEL, targetEra, voidlingLine } from './raidEras'
import { levelClassText, type BossIntel } from './raidIntel'
import { readingOf, type BossReading, type BossVoidling } from './bossReadings'
import { useBoardReadings } from './useBossFacts'
import { useLockoutWeek } from './useLockoutWeek'
import { copyText } from '../../lib/clipboard'
import { formatDateTime } from '../../lib/formatDate'
import type { MobTarget } from '../mobs/mobTarget'

/** What the panel needs from the board: the statuses, the mode's readers, and the two actions. */
export interface PanelProps {
  statuses: readonly TargetStatus[]
  /** the visible roster, for the summary's counts (no minis while "Show mini bosses" is off) */
  roster: readonly TargetStatus[]
  /** the same roster before the minis cut, for the summary's need lists: a need is never hidden */
  needs: readonly TargetStatus[]
  /** "Show mini bosses": off, a mini in a need list is marked "(mini boss)" */
  showMinis: boolean
  /** present = THIS WEEK */
  lockOf?: (s: TargetStatus) => TierLock[]
  manualClear?: { baseTs: (s: TargetStatus) => number | undefined; canMarkBase: (s: TargetStatus) => boolean; onToggleBase: (s: TargetStatus) => void }
  hiddenOf: (name: string) => boolean
  onToggleHidden: (name: string) => void
  onOpenMob: (t: MobTarget) => void
  /** the Maps tab at a zone (the voidling's "Show on map"); absent = no such door here */
  onOpenMapZone?: (zone: ZoneShort) => void
}

const H4 = { fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.disabled', fontWeight: 700, mt: 1.5, mb: 0.6 } as const

function Heading({ children, note }: { children: string; note?: string }): JSX.Element {
  return (
    <Typography sx={H4}>
      {children}
      {note && (
        <Box component="span" sx={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400, fontSize: 10, ml: 0.75 }}>
          {note}
        </Box>
      )}
    </Typography>
  )
}

/** The header's pin: keeps this boss in the panel while others are hovered; again to let hover move it. */
function PinToggle({ name, pinned }: { name: string; pinned: boolean }): JSX.Element {
  const { store } = useDetail()
  return (
    <IconButton
      size="small"
      data-testid="boss-detail-pin"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${name}` : `Pin ${name} here`}
      title={pinned ? 'Pinned: stays here while you hover other bosses (click to unpin)' : 'Pin: keep this boss here while you hover others'}
      onClick={() => store.togglePin(name)}
      sx={{ p: 0.25, color: pinned ? 'secondary.main' : 'text.disabled', '&:hover': { color: 'secondary.main' } }}
    >
      {pinned ? <PushPinIcon fontSize="small" /> : <PushPinOutlinedIcon fontSize="small" />}
    </IconButton>
  )
}

/** Portrait, name, the page's identity line, other names, the pin and the close. */
function PanelHeader({ s, intel, pinned, borderColor }: { s: TargetStatus; intel: BossIntel | undefined; pinned: boolean; borderColor: string | undefined }): JSX.Element {
  const { store } = useDetail()
  const line = [intel ? levelClassText(intel) : '', ERA_LABEL[targetEra(s.target)], s.target.zone ?? ''].filter(Boolean).join(' · ')
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
      <Box sx={{ border: 2, borderColor: borderColor ?? 'divider', borderRadius: 1.5, overflow: 'hidden', flexShrink: 0 }}>
        <BossPortrait target={s.target} width={72} height={72} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.25 }}>{s.target.name}</Typography>
        <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{line}</Typography>
        {intel && intel.otherNames.length > 0 && <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>aka {intel.otherNames.join(', ')}</Typography>}
      </Box>
      <PinToggle name={s.target.name} pinned={pinned} />
      <IconButton size="small" aria-label="Close the details" title="Back to the summary (Escape)" data-testid="boss-detail-close" onClick={() => store.close()} sx={{ p: 0.25 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Stack>
  )
}

/** Your kills, in the mode's reading, and the lockout's reset. */
function KillFacts({ s, lock }: { s: TargetStatus; lock: TierLock[] | undefined }): JSX.Element {
  const chip = chipFacts(s, lock)
  // the reset's countdown keeps its own minute: nothing else redraws a panel left open
  const { week } = useLockoutWeek(true)
  const rows: [string, JSX.Element | string][] = [
    [
      lock ? 'This week' : 'Highest',
      chip.on ? (
        <>
          <TierPill chip={chip} />{' '}
          <Box component="span" sx={{ color: 'text.secondary' }}>
            {tierWord(chip.style)}
          </Box>
        </>
      ) : (
        <Box component="span" sx={{ color: 'text.disabled' }}>
          {chip.label}
        </Box>
      )
    ]
  ]
  // A kill only the achievements export states has no dates or count to give: its source instead.
  if (!lock && s.fromList) rows.push(['Source', LIST_KILL_NOTE])
  else if (s.killed) rows.push(['First kill', formatDateTime(s.firstTs)], ['Last kill', formatDateTime(s.lastTs)], ['Kills', killCountText(s.count)])
  rows.push(['Loot', resetSentence(week)])
  return (
    <Box data-testid="boss-detail-kills" sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.25, rowGap: 0.4, fontSize: 12 }}>
      {rows.map(([k, v]) => (
        <Box key={k} sx={{ display: 'contents' }}>
          <Box sx={{ color: 'text.secondary' }}>{k}</Box>
          <Box>{v}</Box>
        </Box>
      ))}
    </Box>
  )
}

/** The voidling where the board knows it (raidEras.raidVoidlingFor), with the loc's copy and the map. */
function VoidlingBox({ voidling, onOpenMapZone }: { voidling: BossVoidling; onOpenMapZone?: (zone: ZoneShort) => void }): JSX.Element | null {
  const { v, short } = voidling
  if (v === undefined) return null
  const loc = v.loc === undefined ? undefined : `${String(Math.round(v.loc[0]))}, ${String(Math.round(v.loc[1]))}`
  return (
    <>
      <Heading>Voidling</Heading>
      <Box data-testid="boss-detail-voidling" sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', bgcolor: 'rgba(110,18,34,0.5)', border: '1px solid rgba(224,90,107,0.45)', borderRadius: 1.5, px: 1, py: 0.75 }}>
        <VoidlingGlyph size={30} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{voidlingLine(v)}</Typography>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 0.25 }}>
            {loc !== undefined && (
              <Button size="small" color="inherit" startIcon={<ContentCopyIcon sx={{ fontSize: 12 }} />} onClick={() => void copyText(loc)} sx={{ fontSize: 11, color: '#ffd6db', p: 0, minWidth: 0 }} title="Copy the loc">
                {loc}
              </Button>
            )}
            {short !== undefined && onOpenMapZone && (
              <Button size="small" color="inherit" onClick={() => onOpenMapZone(short)} sx={{ fontSize: 11, color: '#e05a6b', p: 0, minWidth: 0 }}>
                Show on map
              </Button>
            )}
          </Box>
          <Typography sx={{ fontSize: 10, color: 'text.disabled' }}>{v.source}</Typography>
        </Box>
      </Box>
    </>
  )
}

/** A key quest opens content (blue); one offered to your class is gold. */
const isKeyQuest = (q: string): boolean => /\bKeys?\b/.test(q)

function QuestChips({ quests, mine }: { quests: readonly string[]; mine: readonly string[] }): JSX.Element {
  if (quests.length === 0) {
    return (
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        No quest names this boss.
      </Typography>
    )
  }
  return (
    <Box data-testid="boss-detail-quests" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {[...mine, ...quests.filter((q) => !mine.includes(q))].map((q) => {
        const yours = mine.includes(q)
        const key = !yours && isKeyQuest(q)
        return (
          <Box
            key={q}
            component="span"
            data-mine={yours ? 'true' : undefined}
            title={yours ? `${q} - offered to one of your classes` : q}
            sx={{
              fontSize: 11,
              lineHeight: '18px',
              borderRadius: 2.5,
              px: 0.9,
              fontWeight: yours || key ? 600 : 400,
              bgcolor: yours ? 'rgba(217,178,95,0.18)' : key ? 'rgba(111,179,210,0.16)' : 'rgba(255,255,255,0.06)',
              color: yours ? 'primary.main' : key ? 'secondary.main' : 'text.secondary'
            }}
          >
            {q}
          </Box>
        )
      })}
    </Box>
  )
}

function Factions({ intel }: { intel: BossIntel }): JSX.Element | null {
  if (intel.factions.length === 0) return null
  return (
    <>
      <Heading>Faction on kill</Heading>
      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
        {intel.factions.map((f, i) => (
          <Box key={f.name} component="span">
            {i > 0 && ' · '}
            {f.amount && (
              <Box component="span" sx={{ color: f.amount.startsWith('-') ? 'error.light' : 'success.main' }}>
                {f.amount}{' '}
              </Box>
            )}
            {f.name}
          </Box>
        ))}
      </Typography>
    </>
  )
}

/** One boss, in full. */
function BossDetail({ s, reading, pinned, props }: { s: TargetStatus; reading: BossReading; pinned: boolean; props: PanelProps }): JSX.Element {
  const { lockOf, manualClear } = props
  const lock = lockOf?.(s)
  const chip = chipFacts(s, lock)
  const { view } = reading
  const intel = view?.intel
  const hidden = props.hiddenOf(s.target.name)
  return (
    <Box data-testid="boss-detail" data-boss={s.target.name}>
      <PanelHeader s={s} intel={intel} pinned={pinned} borderColor={chip.on ? chip.style.bg : undefined} />
      <Heading>Your kills</Heading>
      <KillFacts s={s} lock={lock} />
      {lockOf && (
        <>
          <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.75, mb: 0.4 }}>Difficulty ladder this week (green = cleared)</Typography>
          <DifficultyLadder
            rungs={tierLadder(lockOf(s), manualClear?.baseTs(s))}
            compact={false}
            rungSize={18}
            cornerPad={false}
            baseMark={manualClear && { canMark: manualClear.canMarkBase(s), onToggle: () => manualClear.onToggleBase(s) }}
          />
        </>
      )}
      <Heading note="shared by all your characters">Your notes</Heading>
      <NoteEditor name={s.target.name} />
      <VoidlingBox voidling={reading} onOpenMapZone={props.onOpenMapZone} />
      <Heading note="the wiki: the mob page's related quests, and quests that need one of its drops; gold = your class">Needed for</Heading>
      {view ? <QuestChips quests={view.facts.quests} mine={view.facts.classQuests} /> : <Typography variant="caption">Reading the quest data…</Typography>}
      <Heading note="the wiki page's loot; blue = one of your classes can use it">Loot table</Heading>
      {view ? <BossLoot drops={view.drops} byItem={view.raid.byItem} /> : <Typography variant="caption">Reading the mob data…</Typography>}
      {intel && <Factions intel={intel} />}
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Button size="small" variant="outlined" sx={{ flex: 1 }} onClick={() => props.onOpenMob(mobTargetForStatus(s))}>
          Open mob page
        </Button>
        <Button size="small" variant="outlined" color="inherit" sx={{ flex: 1, color: 'text.secondary' }} onClick={() => props.onToggleHidden(s.target.name)}>
          {hidden ? 'Unhide' : 'Hide'}
        </Button>
      </Stack>
    </Box>
  )
}

/** One boss in a summary list, with why it qualifies: the class quests that need it, or its wished drops. A click pins it, so a mini the board leaves out still opens in full here. */
function SummaryPick({ s, why, label, pick }: { s: TargetStatus; why: readonly string[]; label: string; pick: 'class' | 'wish' }): JSX.Element {
  const { store } = useDetail()
  return (
    <Box
      component="span"
      role="button"
      tabIndex={0}
      title={why.join(', ')}
      onClick={() => store.pin(s.target.name)}
      sx={{
        fontSize: 11,
        lineHeight: '18px',
        borderRadius: 2.5,
        px: 0.9,
        cursor: 'pointer',
        bgcolor: pick === 'class' ? 'rgba(217,178,95,0.18)' : 'rgba(255,255,255,0.06)',
        color: pick === 'class' ? 'primary.main' : 'text.secondary'
      }}
    >
      {label}
    </Box>
  )
}

/** The bosses that qualify, as chips; an empty list says "none" (the `:empty` rule, so nothing counts first). Minis too, switch or not. */
function SummaryList({ needs, showMinis, pick }: { needs: readonly TargetStatus[]; showMinis: boolean; pick: 'class' | 'wish' }): JSX.Element {
  const readings = useBoardReadings()
  const picks = summaryPicks(
    needs,
    (s) => {
      const facts = readingOf(readings, s.target.name).view?.facts
      return (pick === 'class' ? facts?.classQuests : facts?.wished) ?? []
    },
    showMinis
  )
  return (
    <Box
      data-testid={`boss-summary-${pick}`}
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, '&:empty::after': { content: '"none of these bosses"', fontSize: 12, color: 'text.disabled' } }}
    >
      {picks.map(({ s, why, label }) => (
        <SummaryPick key={s.target.name} s={s} why={why} label={label} pick={pick} />
      ))}
    </Box>
  )
}

/** The panel with no boss shown: targets per difficulty, in the mode's reading. */
function Summary({ roster, needs, showMinis, lockOf }: { roster: readonly TargetStatus[]; needs: readonly TargetStatus[]; showMinis: boolean; lockOf?: (s: TargetStatus) => TierLock[] }): JSX.Element {
  // Overall: each defeated target once, under its card's chip (D? and OW too), so the rows add up to the tally.
  const counts = summaryRows(roster, lockOf)
  const max = Math.max(1, ...counts.map((c) => c.n))
  return (
    <Box data-testid="boss-detail-summary">
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Hover a boss for everything the app knows about it; its pin keeps it here while you hover others.</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', columnGap: 1, rowGap: 0.6, alignItems: 'center', mt: 1.25, fontSize: 12 }}>
        {counts.map(({ style, n }) => (
          <Box key={style.label} data-testid={`boss-summary-row-${style.label}`} sx={{ display: 'contents' }}>
            <TierPill chip={{ on: true, label: style.label, style }} />
            <Box sx={{ height: 8, borderRadius: 1, bgcolor: 'action.hover', overflow: 'hidden' }}>
              <Box sx={{ height: '100%', width: `${String((100 * n) / max)}%`, bgcolor: style.bg }} />
            </Box>
            <Box>{n}</Box>
          </Box>
        ))}
      </Box>
      <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.75 }}>
        {lockOf
          ? 'Targets with each difficulty cleared this week: run again, they give less loot until the weekly reset.'
          : 'Targets by highest difficulty ever killed. D?: the difficulty is not known (no zone line, or only your achievements export says it died).'}
      </Typography>
      <Heading>Bosses your class quests need</Heading>
      <SummaryList needs={needs} showMinis={showMinis} pick="class" />
      <Heading>Wish-list items drop from</Heading>
      <SummaryList needs={needs} showMinis={showMinis} pick="wish" />
    </Box>
  )
}

/** The panel's content: the shown boss, else the summary. Memoized on the board's `props` (BossView keeps them one object). */
export const BossDetailContent = memo(function BossDetailContent({ props }: { props: PanelProps }): JSX.Element {
  const { store } = useDetail()
  const state = useSyncExternalStore(store.subscribe, store.get)
  const readings = useBoardReadings()
  const name = shownBoss(state)
  const s = name === null ? undefined : props.statuses.find((x) => x.target.name === name)
  if (s) return <BossDetail key={s.target.name} s={s} reading={readingOf(readings, s.target.name)} pinned={state.pinned === name} props={props} />
  return <Summary roster={props.roster} needs={props.needs} showMinis={props.showMinis} lockOf={props.lockOf} />
})
