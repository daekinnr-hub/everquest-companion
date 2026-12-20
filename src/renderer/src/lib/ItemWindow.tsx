// ItemWindow.tsx — the EQ Legends ITEM DESCRIPTION WINDOW, in our dark theme.
//
// One renderer for both item surfaces: the posky hover tooltip (compact) and the loot
// detail dialog (full). It reproduces the game window's LAYOUT and COLOR SEMANTICS
// (green name, white flags, magenta effects, red damage ratio, right-aligned saves)
// rather than its chrome, tuned for WCAG AA on our dark background.
//
// Law 1 (never invent) drives every conditional here: a row exists only when the DATA
// exists. Unknown is not empty — an item whose exaltation sockets we've never read shows
// NO socket rows at all, and the tier meter appears only for a name that actually
// carries its item level (` +N`). Within-tier item exp is unobservable (no log line
// reports it), so the meter shows tier position, never a fabricated exp fill. The one
// exception is `upgrade`, a state the READER chose (the Loot drill-down's slider): every
// number is then the wiki calculator's (itemUpgrade.ts) and the meter says `simulated`, unless
// the state is only the name's own ` +N` drawn on the wiki's base block (`simulated={false}`).

import { type JSX, useMemo } from 'react'
import { Box, Chip, Stack, Typography } from '@mui/material'
import {
  EFFECT_LABEL,
  damageRatio,
  expToNextTier,
  itemTierFromName,
  nextTierNeedsRaidItem,
  parseStatsBlock,
  statLabel,
  tierBonusPct,
  unlockedExaltationSlots,
  RAID_ITEM_TIER_TEXT,
  type ItemStat,
  type ItemStatBlock
} from '@shared/itemStats'
import { itemMaxTierNow } from '@shared/eraScope'
import { isNotUpgradeable } from '@shared/itemNotUpgradeable'
import { amplificationText, amplifiedParts, scaleStatBlock, withPenaltyRule, type ItemUpgradeState } from '@shared/itemUpgrade'
import { itemDisplayName } from '@shared/itemDisplayName'
import { skillModsTitle, splitSkillModFlags } from '@shared/planner/skillMod'
import { combatRows } from './itemCombatRows'
import { tierReading } from './itemTierReading'
import { Tooltip } from './Tooltip'
import { itemIconUrl } from './itemIconBox'

/** Item-window palette. All foregrounds ≥ 7:1 on `bg` (AA at any size, AAA for body). */
export const EQ_ITEM_COLORS = {
  bg: '#0f1017',
  border: '#8a6f24',
  name: '#5fe08a', // item name — green, as in game
  text: '#e9eaf2', // flags + flavor — white
  label: '#a8b0c6', // stat labels — muted
  value: '#e9eaf2',
  effect: '#f08ae0', // effects + filled exaltations — magenta
  ratio: '#ff8079', // damage ratio — red
  meter: '#d9b25f',
  amplified: '#ffe066' // an attribute's amplified part — yellow, as in game
} as const

const MONO = '"Consolas","Courier New",monospace'

/** The icon URL: the app's permanent image cache (itemIconBox.ts says why it is the one entry point). */
export { itemIconUrl }

function Row({
  label,
  value,
  apart,
  calculated,
  color,
  compact
}: {
  label?: string
  value: string
  /** an amplified attribute's part, drawn after the value in yellow, as the game does (`16 +1`) */
  apart?: string
  /** the value is the app's, not the page's: drawn in italics, this its hover */
  calculated?: string
  color?: string
  compact?: boolean
}): JSX.Element {
  return (
    <Stack direction="row" spacing={1} title={calculated} data-testid={calculated === undefined ? undefined : 'item-calculated'} sx={{ justifyContent: 'space-between', lineHeight: 1.45 }}>
      {label && (
        <Typography component="span" sx={{ color: EQ_ITEM_COLORS.label, fontSize: compact ? 11 : 12, fontFamily: MONO }}>
          {label}
        </Typography>
      )}
      <Typography
        component="span"
        sx={{
          color: color ?? EQ_ITEM_COLORS.value,
          fontSize: compact ? 11 : 12,
          fontFamily: MONO,
          fontStyle: calculated === undefined ? 'normal' : 'italic',
          textAlign: 'right',
          whiteSpace: 'nowrap'
        }}
      >
        {value}
        {apart !== undefined && (
          <Box component="span" title={`${apart} from its Amplification Exaltation`} sx={{ color: EQ_ITEM_COLORS.amplified, ml: 0.5 }}>
            {apart}
          </Box>
        )}
      </Typography>
    </Stack>
  )
}

function Line({ children, color, compact }: { children: React.ReactNode; color?: string; compact?: boolean }): JSX.Element {
  return (
    <Typography
      component="div"
      sx={{ color: color ?? EQ_ITEM_COLORS.text, fontSize: compact ? 11 : 12, fontFamily: MONO, lineHeight: 1.45 }}
    >
      {children}
    </Typography>
  )
}

/** One small line under the tier meter (the exp to the next tier, the raid item, what an amplified +11 adds). */
function TierNote({ children, compact, testId, color }: { children: React.ReactNode; compact?: boolean; testId?: string; color?: string }): JSX.Element {
  return (
    <Typography sx={{ color: color ?? EQ_ITEM_COLORS.label, fontSize: compact ? 10 : 11, fontFamily: MONO, mt: 0.3 }} data-testid={testId}>
      {children}
    </Typography>
  )
}

/**
 * The tier meter. Rendered ONLY when the item level is KNOWN — either the displayed name
 * carries it (` +N`) or we watched this character merge the item (`observed`). The fill is
 * tier position out of the max tier — the game's own "x / y" within-tier exp is not
 * observable anywhere in the log, so it is never drawn.
 *
 * `note` says WHOSE tier this is when it is not the name's: `yours` — the name in front of
 * you didn't state a level, so the number comes from your own merge history — or
 * `simulated`, the slider's state (state, not process — a chip-style tag, no methodology
 * caption). `bonus` overrides the whole-tier headline when the state is finer than a tier
 * (`+27.5% stats` at tier 2 + 3/4).
 */
function TierBlock({
  tier,
  compact,
  note,
  bonus,
  amplified
}: {
  tier: number
  compact?: boolean
  note?: string
  bonus?: string
  /** the drawn state is an amplified +11: what the exaltation adds, in words (`amplificationText`) */
  amplified?: string
}): JSX.Element {
  const next = expToNextTier(tier)
  const maxTier = itemMaxTierNow()
  const raid = nextTierNeedsRaidItem(tier, maxTier)
  const sockets = unlockedExaltationSlots(tier)
  return (
    <Box sx={{ my: 0.75 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Typography sx={{ color: EQ_ITEM_COLORS.text, fontSize: compact ? 11 : 12, fontFamily: MONO }}>
          Tier {tier}
          <Typography component="span" sx={{ color: EQ_ITEM_COLORS.label, fontSize: 'inherit', fontFamily: MONO }}>
            {' '}
            / {maxTier}
            {note ? ` · ${note}` : ''}
          </Typography>
        </Typography>
        <Typography sx={{ color: EQ_ITEM_COLORS.label, fontSize: compact ? 10 : 11, fontFamily: MONO }}>
          {bonus ?? `+${tierBonusPct(tier)}% stats`}
        </Typography>
      </Stack>
      <Box sx={{ height: 5, bgcolor: 'rgba(255,255,255,0.10)', borderRadius: 1, mt: 0.4 }}>
        <Box
          sx={{
            height: 5,
            width: `${(Math.min(tier, maxTier) / maxTier) * 100}%`,
            bgcolor: EQ_ITEM_COLORS.meter,
            borderRadius: 1
          }}
        />
      </Box>
      {next !== null && <TierNote compact={compact}>{next} item exp merged reaches Tier {tier + 1}</TierNote>}
      {raid && <TierNote compact={compact} testId="item-tier-raid">Tier {tier + 1} {RAID_ITEM_TIER_TEXT}</TierNote>}
      {amplified !== undefined && <TierNote compact={compact} testId="item-tier-amplified" color={EQ_ITEM_COLORS.amplified}>{amplified}</TierNote>}
      {!compact && (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap', mt: 0.6 }}>
          {sockets.map((s) => (
            <Tooltip key={s.type} title={`${s.what} - unlocks at +${s.unlocksAt}`} placement="top">
              <Chip
                size="small"
                variant="outlined"
                label={s.type}
                sx={{
                  height: 18,
                  fontSize: 10,
                  fontFamily: MONO,
                  color: EQ_ITEM_COLORS.label,
                  borderColor: 'rgba(255,255,255,0.18)'
                }}
              />
            </Tooltip>
          ))}
        </Stack>
      )}
    </Box>
  )
}

/** Stat keys that describe an effect's timing rather than the item's own numbers. */
const TIMING_KEYS = new Set(['CAST TIME', 'COOLDOWN', 'RECAST', 'CHARGES'])

export interface ItemWindowProps {
  /** display name exactly as observed (keeps its ` +N` item level) */
  name: string
  /** structured stat block; when absent, `rawStats` is parsed on the spot */
  stats?: ItemStatBlock
  /** raw stat-block text (the posky scrape's per-item string) */
  rawStats?: string
  /** wiki icon id, when a lookup supplied one */
  iconId?: number
  /** flavor / lore footer (white, as the game prints it under the stats) */
  flavor?: string
  /** hover-surface density: smaller type, no socket chips, no borders */
  compact?: boolean
  /**
   * The item level THIS character was observed to merge this item to (itemTiers module,
   * Task #60). Used only when `name` itself carries no ` +N` — i.e. when we're looking at
   * the base item and the meter would otherwise be blank. Undefined = never observed, which
   * stays blank: unknown is not tier 0 (law 1).
   */
  observedTier?: number
  /**
   * Draw the item AT this plus-state (the Loot drill-down's simulate-upgrade slider, the Gear
   * toolbar's own control). Every stat goes through `scaleStatBlock` — nothing here re-derives
   * a number — and the meter reads this state as `simulated`, over whatever the name or the
   * merge history said: the reader chose it. Absent, the window reads as it always has.
   */
  upgrade?: ItemUpgradeState
  /** False when `upgrade` is only the name's own ` +N`: the stats scale, the meter reads the name. */
  simulated?: boolean
  /**
   * `ItemKnowledge.penaltiesGrow`: with `upgrade`, the item's penalties grow with the tier (new since the Kunark
   * launch) where an older item's shrink (itemUpgrade.ts PENALTIES).
   */
  penaltiesGrow?: boolean
  /** the player's level, for the damage bonus a weapon's page does not state (`windowDamageBonus`); absent, none is drawn */
  level?: number | null
}

/** The window shell: the game's frame, or nothing at all on a compact hover surface. */
function shellSx(compact?: boolean): Record<string, unknown> {
  return {
    fontFamily: MONO,
    bgcolor: compact ? 'transparent' : EQ_ITEM_COLORS.bg,
    border: compact ? 'none' : `1px solid ${EQ_ITEM_COLORS.border}`,
    borderRadius: 1,
    p: compact ? 0.25 : 1.25,
    minWidth: compact ? 190 : 260
  }
}

/** Name (green) + icon. A dead icon URL hides itself; it never leaves a broken-image box.
 *  The name is drawn through `itemDisplayName` (a wind rune reads "Geza Wind Rune"). */
function ItemHeader({
  name,
  iconId,
  compact
}: {
  name: string
  iconId?: number
  compact?: boolean
}): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
      {iconId !== undefined && (
        <Box
          component="img"
          src={itemIconUrl(iconId)}
          alt=""
          onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
            e.currentTarget.style.display = 'none'
          }}
          sx={{ width: compact ? 22 : 32, height: compact ? 22 : 32, imageRendering: 'pixelated', flexShrink: 0 }}
        />
      )}
      <Typography
        component="div"
        sx={{
          color: EQ_ITEM_COLORS.name,
          fontWeight: 700,
          fontSize: compact ? 12.5 : 14,
          fontFamily: MONO,
          lineHeight: 1.25
        }}
      >
        {itemDisplayName(name)}
      </Typography>
    </Stack>
  )
}

/** Flags (white), then class / race / slot — each line exists only when the data does. */
function IdentityLines({
  block,
  compact
}: {
  block?: ItemStatBlock
  compact?: boolean
}): JSX.Element | null {
  if (!block) return null
  // A skill mod is drawn on its own line under the saves (`SkillModLines`), as the game does.
  const { flags } = splitSkillModFlags(block.flags)
  return (
    <>
      {flags.length > 0 && <Line compact={compact}>{flags.join(', ')}</Line>}
      {block.classes && <Line compact={compact}>Class: {block.classes.join(' ')}</Line>}
      {block.races && <Line compact={compact}>Race: {block.races.join(' ')}</Line>}
      {block.slot && <Line compact={compact}>{titleSlot(block.slot)}</Line>}
    </>
  )
}

/** Left column = the physical description. */
function physicalRows(block?: ItemStatBlock): [string, string][] {
  const left: [string, string][] = []
  if (block?.size) left.push(['Size', block.size])
  if (block?.weight) left.push(['Weight', block.weight])
  if (block?.skill) left.push(['Skill', block.skill])
  if (block?.range) left.push(['Range', block.range])
  return left
}

/** The ratio as the game window prints it (2026-12-08 windows): up to three decimals, no trailing zeros (32/28 `1.143`, 17/20 `0.85`, 22/20 `1.1`). */
const ratioText = (ratio: number): string => String(Number(ratio.toFixed(3)))

/** Stat grid: physical | combat, with the damage ratio (red) closing the combat column. */
function StatGrid({ block, level, compact }: { block?: ItemStatBlock; level?: number | null; compact?: boolean }): JSX.Element | null {
  const left = physicalRows(block)
  const right = combatRows(block, level)
  const ratio = damageRatio(block?.dmg, block?.atkDelay)
  if (left.length === 0 && right.length === 0) return null
  return (
    <Box
      sx={{
        mt: 0.75,
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        columnGap: 2,
        alignItems: 'start'
      }}
    >
      <Box>
        {left.map(([l, v]) => (
          <Row key={l} label={l} value={v} compact={compact} />
        ))}
      </Box>
      <Box>
        {right.map(([l, v, calculated]) => (
          <Row key={l} label={l} value={v} calculated={calculated} compact={compact} />
        ))}
        {ratio !== undefined && (
          <Row label="Ratio" value={ratioText(ratio)} color={EQ_ITEM_COLORS.ratio} compact={compact} />
        )}
      </Box>
    </Box>
  )
}

/** A two-column key/value grid — used for attributes and, again, for saves. */
function StatPairs({
  rows,
  compact
}: {
  rows: ItemStat[]
  compact?: boolean
}): JSX.Element | null {
  if (rows.length === 0) return null
  return (
    <Box sx={{ mt: 0.5, display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 2 }}>
      {rows.map((s, i) => (
        <Row key={`${s.key}${i}`} label={statLabel(s.key)} {...amplifiedParts(s)} compact={compact} />
      ))}
    </Box>
  )
}

/** Effects (magenta), with any cast/cooldown timing attached underneath. */
function EffectsBlock({
  block,
  timing,
  compact
}: {
  block?: ItemStatBlock
  timing: { key: string; value: string }[]
  compact?: boolean
}): JSX.Element | null {
  if (!block || (block.effects.length === 0 && timing.length === 0)) return null
  return (
    <Box sx={{ mt: 0.6 }}>
      {block.effects.map((e, i) => (
        <Line key={`${e.kind}${i}`} color={EQ_ITEM_COLORS.effect} compact={compact}>
          {EFFECT_LABEL[e.kind]}: {e.name}
          {e.reqLevel !== undefined ? ` (Req Level ${e.reqLevel})` : e.detail ? ` (${e.detail})` : ''}
        </Line>
      ))}
      {timing.length > 0 && (
        <Line color={EQ_ITEM_COLORS.label} compact={compact}>
          {timing.map((t) => `${statLabel(t.key)}: ${t.value}`).join('   ')}
        </Line>
      )}
    </Box>
  )
}

/** Exaltation sockets — ONLY those the source actually described. */
function ExaltationBlock({
  block,
  compact
}: {
  block?: ItemStatBlock
  compact?: boolean
}): JSX.Element | null {
  if (!block || block.exaltationSlots.length === 0) return null
  return (
    <Box sx={{ mt: 0.6 }}>
      {block.exaltationSlots.map((s, i) => (
        <Line
          key={`${s.type}${i}`}
          color={s.content ? EQ_ITEM_COLORS.effect : EQ_ITEM_COLORS.label}
          compact={compact}
        >
          {s.content ? '☑' : '☐'} {s.type} Exaltation: {s.content ?? 'empty'}
        </Line>
      ))}
    </Box>
  )
}

/** Anything the parser didn't model, verbatim — never dropped. */
function ExtrasBlock({
  block,
  compact
}: {
  block?: ItemStatBlock
  compact?: boolean
}): JSX.Element | null {
  if (!block || block.extras.length === 0) return null
  return (
    <Box sx={{ mt: 0.6 }}>
      {block.extras.map((x, i) => (
        <Line key={i} compact={compact}>
          {x}
        </Line>
      ))}
    </Box>
  )
}

/** `Skill Mod: Offense +5%`, one line per mod, under the saves where the game window prints it (Pawbusting Gloves, 2026-12-09). */
function SkillModLines({ block, compact }: { block?: ItemStatBlock; compact?: boolean }): JSX.Element | null {
  const mods = block ? splitSkillModFlags(block.flags).mods : []
  if (mods.length === 0) return null
  return (
    <Box sx={{ mt: 0.6 }}>
      {mods.map((m, i) => (
        <Line key={i} compact={compact}>
          Skill Mod: {skillModsTitle([m])}
        </Line>
      ))}
    </Box>
  )
}

/**
 * Draw an item the way the game's item description window does. Renders nothing but the
 * name when there's no stat data at all (an honest "we only know the name").
 */
export function ItemWindow({
  name,
  stats,
  rawStats,
  iconId,
  flavor,
  compact,
  observedTier,
  upgrade: upgradeProp,
  simulated = true,
  penaltiesGrow = false,
  level
}: ItemWindowProps): JSX.Element {
  // An item that cannot be leveled up (shared/itemNotUpgradeable.ts) is drawn at base, never tagged as a simulation.
  const upgrade = isNotUpgradeable(name) ? undefined : upgradeProp
  const { block, amplified } = useMemo(() => {
    const base = stats ?? (rawStats ? parseStatsBlock(rawStats) : undefined)
    // The item's penalty rule (itemUpgrade.ts PENALTIES), whichever road the block took.
    if (!base || !upgrade) return { block: base, amplified: undefined }
    // An amplified +11 says what its Amplification Exaltation adds, off the base block (itemUpgrade.ts "+11").
    const ruled = withPenaltyRule(base, penaltiesGrow)
    return { block: scaleStatBlock(ruled, upgrade), amplified: amplificationText(ruled, upgrade) }
  }, [stats, rawStats, upgrade, penaltiesGrow])
  const meter = tierReading(simulated ? upgrade : undefined, itemTierFromName(name), observedTier)

  // Cast/cooldown belong to the click effect, not the attribute grid (Boots of the Long
  // Road prints them right under its `Click Effect:` line).
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 8: ItemStat comes from a corpus still bundled in the renderer (mobs/posky/bosses JSON). Moves behind knowledge queries when that surface cuts over.
  const attrs = (block?.stats ?? []).filter((s) => !TIMING_KEYS.has(s.key))
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 8: ItemStat comes from a corpus still bundled in the renderer (mobs/posky/bosses JSON). Moves behind knowledge queries when that surface cuts over.
  const timing = (block?.stats ?? []).filter((s) => TIMING_KEYS.has(s.key))

  return (
    <Box sx={shellSx(compact)}>
      <ItemHeader name={name} iconId={iconId} compact={compact} />

      <IdentityLines block={block} compact={compact} />

      {/* Item level — only when the name carries it, or we watched this character merge it */}
      {meter.tier !== undefined && <TierBlock tier={meter.tier} compact={compact} note={meter.note} bonus={meter.bonus} amplified={amplified} />}

      <StatGrid block={block} level={level} compact={compact} />
      <StatPairs rows={attrs} compact={compact} />
      <StatPairs rows={block?.saves ?? []} compact={compact} />
      <SkillModLines block={block} compact={compact} />

      <EffectsBlock block={block} timing={timing} compact={compact} />
      <ExaltationBlock block={block} compact={compact} />
      <ExtrasBlock block={block} compact={compact} />

      {flavor && (
        <Line compact={compact}>
          <Box component="span" sx={{ display: 'block', mt: 0.6 }}>
            {flavor}
          </Box>
        </Line>
      )}
    </Box>
  )
}

/** "CHEST" → "Chest", "PRIMARY SECONDARY" → "Primary / Secondary" (the game's slot line). */
function titleSlot(slot: string): string {
  return slot
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' / ')
}
