// SpellLevelText — a spell's level as the game prints it once an upgrade lowered it: `55 (50)`, the
// stated level first and the level the player needs in the theme's good colour (Rulers of Kunark,
// `shared/spellRankLevel.ts`; the class line reads "SHD(55) (50)" with the second number green).
// An unlowered level is the plain number, so every surface reads as before until a rank lowers one.
// The one look for it: the Leveling, Best spells, Spellbook, Spell sets, spell page and hover card all
// draw it here. MUI-free (the hover card is), so the colour is the good token as a CSS value
// (`shared/goodBad.ts goodBadVar`: theme.ts `success.main`, and the colorblind look's good while on).

import type { JSX } from 'react'
import { GOOD_BAD_STANDARD, goodBadVar } from '@shared/goodBad'
import { gainPair, ownRankOf, rankLoweredPairs, type GainLevels } from '@shared/spellRankLevel'
import { useObservedSpellRanks } from './useObservedSpellRanks'

const LOWERED_STYLE = { color: goodBadVar('good', GOOD_BAD_STANDARD.good) }

/** `level` is the level needed; `baseLevel` the stated level, present only when a rank lowered it. */
export function SpellLevelText({ level, baseLevel }: { level: number; baseLevel?: number }): JSX.Element {
  if (baseLevel === undefined || baseLevel === level) return <>{String(level)}</>
  return (
    <>
      {`${String(baseLevel)} `}
      <span data-testid="spell-level-lowered" style={LOWERED_STYLE}>
        {`(${String(level)})`}
      </span>
    </>
  )
}

/** A row's `gainedAt` / `loweredAt` drawn the same way. */
export function GainLevelText({ gain }: { gain: GainLevels }): JSX.Element {
  return <SpellLevelText {...gainPair(gain)} />
}

/**
 * One spell's (class, level) pairs as main stated them, lowered by the player's own observed rank of
 * that spell from Rulers of Kunark (`spellRankLevel.ts`). Main-window surfaces only (`useModule`).
 */
export function useOwnSpellLevels<P extends { level: number; baseLevel?: number }>(name: string, pairs: readonly P[]): readonly (P & { baseLevel?: number })[] {
  const ranks = useObservedSpellRanks()
  return rankLoweredPairs(pairs, ownRankOf(ranks, name))
}

/** A whole class line, `CLR 24 · PAL 30`, each lowered level drawn the game's way. */
export function ClassLevelsLine({ name, pairs }: { name: string; pairs: readonly { cls: string; level: number }[] }): JSX.Element {
  const own = useOwnSpellLevels(name, pairs)
  return (
    <>
      {own.map((p, i) => (
        <span key={p.cls}>
          {i > 0 ? ' · ' : ''}
          <ClassLevelText pair={p} />
        </span>
      ))}
    </>
  )
}

/** One level main stated for a spell (a ladder rung's), lowered by the player's own rank of it. */
export function OwnSpellLevelText({ name, level }: { name: string; level: number }): JSX.Element {
  const [own] = useOwnSpellLevels(name, [{ cls: '', level }])
  return <SpellLevelText level={own.level} {...(own.baseLevel === undefined ? {} : { baseLevel: own.baseLevel })} />
}

/** A class chip's label, `CLR 24` or `CLR 24 (22)`. */
export function ClassLevelText({ pair }: { pair: { cls: string; level: number; baseLevel?: number } }): JSX.Element {
  return (
    <>
      {`${pair.cls} `}
      <SpellLevelText level={pair.level} {...(pair.baseLevel === undefined ? {} : { baseLevel: pair.baseLevel })} />
    </>
  )
}
