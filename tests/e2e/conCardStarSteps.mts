/**
 * conCardStarSteps.mts — A CON NEVER DRAWS NOTHING (owner, 2026-12-17).
 *
 * Next door for the reason the chip and link steps are: con-card.e2e.mts sits at the factoring
 * ceiling, and the rule is SPLIT, never ratchet. Read that spec's header first.
 *
 * THE TWO CLAIMS, and why each needs the real app:
 *
 *   A STARRED, LOOT-LOCKED MOB GETS ITS PAGE'S CARD. The owner's `/con` of `*Xenevorash` in Lake of
 *   Ill Omen drew nothing ("i can't CON this mob? is it the *"): the line ends `(loot locked)`, which
 *   the parser did not read, and the star is the game's named-mob mark, which no catalog title
 *   carries. The whole chain (the parser's con line, the engine's card, main's catalog join, the
 *   overlay) is only read together by a launched app.
 *
 *   A NAME THE CATALOG LACKS STILL GETS A CARD ("we should show the con card with just 'unknown mob'
 *   or something so the user knows"): the line's own facts, and one quiet line saying the app has no
 *   page for it. A player stays refused (con-card.e2e.mts `stepPlayerGetsNothing`).
 */
import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'

const FACTS = '[data-testid="con-card-facts"]'
const CON = '[data-testid="con-card-con"]'
const UNKNOWN = '[data-testid="con-card-unknown"]'

/** The owner's line, verbatim (eqlog_Drywrought_oggok.txt, 2026-12-17). */
const STAR = '*Xenevorash'
const STAR_CON = `${STAR} scowls at you, ready to attack -- what would you like your tombstone to say? (Lvl: 65) (loot locked)`
/** No catalog page has this name, and it is not player-shaped (an article and two words). */
const UNKNOWN_MOB = 'a glimmering zzyzx'
const UNKNOWN_CON = `${UNKNOWN_MOB} regards you indifferently -- looks like quite a gamble. (Lvl: 42)`

function textOf(page: Page, sel: string): Promise<string> {
  return page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? '', sel)
}

type ConAndWait = (line: string, expect: string) => Promise<string>

/** `*Xenevorash ... (Lvl: 65) (loot locked)` draws the known mob's card, star and tail shown. */
export async function stepStarredMobGetsItsCard(card: Page, conAndWait: ConAndWait, shoot: (file: string) => Promise<void>): Promise<void> {
  const name = await conAndWait(STAR_CON, STAR).catch(() => '')
  if (!check('a starred, loot-locked `/con` draws a card naming the mob as the line did', name === STAR, name)) return
  const facts = await textOf(card, FACTS)
  check('…with the level the line stated', facts.includes('Level 65'), facts)
  check('…and the loot-locked tail', facts.includes('loot locked'), facts)
  const con = await textOf(card, CON)
  check('…and the con words', con !== '', con)
  const unknown = await textOf(card, UNKNOWN)
  check('…and it is the catalog’s mob: no unknown line', unknown === '', unknown)
  await shoot('con-card-star-known.png')
}

/** A name with no catalog page draws the line's facts and one quiet "unknown" line. */
export async function stepUnknownMobGetsACard(card: Page, conAndWait: ConAndWait, shoot: (file: string) => Promise<void>): Promise<void> {
  const name = await conAndWait(UNKNOWN_CON, UNKNOWN_MOB).catch(() => '')
  if (!check('a `/con` of a mob the app has no page for still draws a card', name === UNKNOWN_MOB, name)) return
  const facts = await textOf(card, FACTS)
  check('…with the level the line stated', facts.includes('Level 42'), facts)
  const con = await textOf(card, CON)
  check('…and the con words', con !== '', con)
  const unknown = await settle(() => textOf(card, UNKNOWN), (t) => t !== '', { timeoutMs: 10_000 }).catch(() => '')
  check('…and one quiet line saying the app has no page for it', unknown.startsWith('Unknown mob'), unknown)
  await shoot('con-card-unknown.png')
}
