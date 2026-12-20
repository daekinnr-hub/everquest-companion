// shared/spellOffers.ts - SPELL SCROLLS OFFERED IN CHAT: the message the Spells to share tab writes, and the same message
// read back out of any channel (owner, 2026-12-16, on PR #35: "the app can automatically read the log and map it against
// spells you have potentially, and then you can enable a warning/alert for specific classes or spells"). Pure.
//
// TWO FORMS, the sender's choice (owner, same day: "maybe they are sending it to someone who doesn't use the app and so #12
// means nothing to a normal player"):
//   Spells available: Torpor, Malo            words, for anyone
//   EQLCE:SpellsAvail - #1576,#1578           the game's own spell ids (spells_us.txt), several times as many to a line
//
// And ORDINARY CHAT that offers a scroll by its item name, `WTS Spell: Torpor 10k`, `FREE Spell: Malo` (owner, same day: "we
// need to see FREE or WTS or selling or something similar to the old bazaar logic"). Whether it offers is the engine's
// answer, through the Bazaar's own parser (bazaar_offers.rs, the `knowledge.trade` op): nothing here reads trade words.
//
// WHAT ANOTHER PLAYER TYPED IS NEVER SHOWN. Only spells the app's list or the player's own spell file names come out of a line, with the app's own
// words for the deal and a parsed price: the Event log line and the alert are built from those, so a message cannot put
// words of its own in either.

import { formatPlatExact } from './bazaar'
import type { ClassAbbr } from './classCombo'
import { isClassAbbr } from './classCombo'
import { LINE_MAX } from './macros/limits'
import { spellUpgrade } from './spellKey'
import type { SpellClassLevel } from './spellLevels'
import { spellNameVariants } from './spellRenames'

const WORDS_MARK = 'Spells available: '
const CODES_MARK = 'EQLCE:SpellsAvail - '

/**
 * The engine's pattern for a line worth reading (an app-owned raw alert, main/spellOfferWatch.ts: live lines only). A scroll
 * is written `Spell: X` by the game's own item link; a bare spell name is a linked spell, a potion or talk, never read. The
 * pattern opens with the quote every chat line has, so a line that is not chat is passed over on that alone.
 */
export const SPELL_OFFER_LINE_REGEX = `, '(?:${CODES_MARK}|${WORDS_MARK}|.*(?:Spell|Song): )`

/** Spells read from one message at most: a 255 character line of ids holds about 45. */
const MAX_OFFERED = 60

// ---- writing --------------------------------------------------------------------------------

export const OFFER_CHANNELS = ['say', 'guild', 'reply', 'text'] as const
export type OfferChannel = (typeof OFFER_CHANNELS)[number]
export const OFFER_CHANNEL_LABEL: Record<OfferChannel, string> = { say: 'Say', guild: 'Guild', reply: 'Reply', text: 'Text only' }
const COMMAND: Record<OfferChannel, string> = { say: '/say ', guild: '/guild ', reply: '/reply ', text: '' }

export type OfferForm = 'words' | 'codes'

/** The offer as lines the game takes: none longer than its 255 characters, each opening with the command and the marker. */
export function offerMessages(spells: readonly { name: string; id?: number }[], channel: OfferChannel, form: OfferForm): string[] {
  const open = COMMAND[channel] + (form === 'words' ? WORDS_MARK : CODES_MARK)
  const parts = form === 'words' ? spells.map((s) => s.name) : spells.flatMap((s) => (s.id === undefined ? [] : [`#${String(s.id)}`]))
  const join = form === 'words' ? ', ' : ','
  const out: string[] = []
  for (const part of parts) {
    const last = out.at(-1)
    if (last !== undefined && last.length + join.length + part.length <= LINE_MAX) out[out.length - 1] = last + join + part
    else out.push(open + part)
  }
  return out
}

/** The scrolls still ticked. */
export const tickedSpells = <T extends { name: string }>(rows: readonly T[], off: ReadonlySet<string>): T[] => rows.filter((r) => !off.has(r.name))

/** The spells a message in numbers has to leave out: the install's spell file names no id for them. */
export const unnumberedSpells = (spells: readonly { name: string; id?: number }[]): string[] => spells.flatMap((s) => (s.id === undefined ? [s.name] : []))

// ---- reading --------------------------------------------------------------------------------

/** What one line offers, before its ids and names are looked up. */
export interface RawSpellOffer {
  who: string
  /** `guild`, `group`, `General` */
  channel: string
  ids: number[]
  names: string[]
}

const CLAUSES: readonly [RegExp, string][] = [
  [/^tells you$/, 'tell'],
  [/^tells the (?:group|party)$/, 'group'],
  [/^tells the guild$/, 'guild'],
  [/^tells the raid$/, 'raid'],
  [/^says out of character$/, 'ooc'],
  [/^says$/, 'say'],
  [/^shouts$/, 'shout'],
  [/^auctions$/, 'auction']
]

function channelOf(clause: string): string | undefined {
  const numbered = /^tells ([A-Za-z0-9]+):\d+$/.exec(clause)
  return numbered ? numbered[1] : CLAUSES.find(([re]) => re.test(clause))?.[1]
}

/** What another player said on a channel; null for every other line, your own included. */
export function chatLineOf(line: string): { who: string; channel: string; text: string } | null {
  // a fire carries the line as the log has it, timestamp first
  const said = /^([A-Za-z`]+) (.+?), '(.*)$/.exec(line.replace(/^\[[^\]]+\]\s+/, '').trim())
  if (said === null || said[1] === 'You') return null
  const channel = channelOf(said[2])
  return channel === undefined ? null : { who: said[1], channel, text: said[3].replace(/'$/, '') }
}

/** A live chat line that opens with one of the app's two markers; null for every other line. */
export function parseSpellOffer(line: string): RawSpellOffer | null {
  const said = chatLineOf(line)
  if (said === null) return null
  const { who, channel, text } = said
  if (text.startsWith(CODES_MARK)) {
    const ids = [...text.slice(CODES_MARK.length).matchAll(/#(\d{1,6})/g)].map((m) => Number(m[1]))
    return ids.length === 0 ? null : { who, channel, ids: [...new Set(ids)].slice(0, MAX_OFFERED), names: [] }
  }
  if (!text.startsWith(WORDS_MARK)) return null
  const names = text.slice(WORDS_MARK.length).split(',').map((n) => n.trim()).filter((n) => n !== '')
  return names.length === 0 ? null : { who, channel, ids: [], names: [...new Set(names)].slice(0, MAX_OFFERED) }
}

/** An offer with its spells known: what main tells the main window. */
export interface SpellOffer {
  who: string
  channel: string
  ts: number
  spells: OfferedSpell[]
  /** said in ordinary chat, not with a message this app wrote */
  chat?: boolean
}

export interface OfferedSpell {
  name: string
  classes: SpellClassLevel[]
  /** absent when the message offers it without saying for what */
  deal?: 'sale' | 'free'
  /** platinum, when one price was plainly stated */
  price?: number
}

// ---- which ones matter ------------------------------------------------------------------------

/** The player's choice of offers worth knowing about. The alert has its own switch, the Alerts tab's. */
export interface SpellOfferPrefs {
  /** none = every class */
  classes: ClassAbbr[]
  minLevel?: number
  maxLevel?: number
  /** leave out a spell that is scribed or whose scroll is held */
  missingOnly: boolean
  /** write each one in the Event log */
  log: boolean
  /** offers in ordinary chat too: a scroll for sale, free, or "anyone need" */
  chat: boolean
}

/**
 * Owner, 2026-12-16: "The user can OPT OUT of these and by default alerts off and only event log". Ordinary chat is on: on
 * 293,037 lines of real chat every line it read as an offer was one (MEASURED.md, "Spells offered in ordinary chat").
 */
export const DEFAULT_SPELL_OFFER_PREFS: SpellOfferPrefs = { classes: [], missingOnly: true, log: true, chat: true }
export const SPELL_OFFER_PREFS_KEY = 'eq.spellOffers'

const levelOf = (v: unknown): number | undefined => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 ? v : undefined)

export function readSpellOfferPrefs(raw: string | null): SpellOfferPrefs {
  try {
    const o = JSON.parse(raw ?? '{}') as Record<string, unknown> | null
    const minLevel = levelOf(o?.minLevel)
    const maxLevel = levelOf(o?.maxLevel)
    return {
      classes: Array.isArray(o?.classes) ? (o.classes as unknown[]).filter(isClassAbbr) : [],
      ...(minLevel === undefined ? {} : { minLevel }),
      ...(maxLevel === undefined ? {} : { maxLevel }),
      missingOnly: o?.missingOnly !== false,
      log: o?.log !== false,
      chat: o?.chat !== false
    }
  } catch {
    return DEFAULT_SPELL_OFFER_PREFS
  }
}

/** Classes and a level range, both met by ONE class of the spell: `MAG, ENC` from 50 takes ENC 59 and not ENC 12. No choice takes everything. */
export function classLevelMatches(classes: readonly SpellClassLevel[], want: { classes?: readonly ClassAbbr[]; minLevel?: number; maxLevel?: number }): boolean {
  const any = (want.classes?.length ?? 0) === 0
  if (any && want.minLevel === undefined && want.maxLevel === undefined) return true
  return classes.some(({ cls, level }) => (any || want.classes?.includes(cls) === true) && level >= (want.minLevel ?? 1) && level <= (want.maxLevel ?? Infinity))
}

/** A spell's keys for "do I have it": a spell the game renamed is had under either name (shared/spellRenames.ts). */
export const spellKeysOf = (name: string): string[] => spellNameVariants(name).map((v) => spellUpgrade(v).key)

/** The offered spells the player wants. `have`: the scribed and held ones' keys. */
export function wantedSpells(offer: SpellOffer, prefs: SpellOfferPrefs, have: ReadonlySet<string>): OfferedSpell[] {
  if (offer.chat === true && !prefs.chat) return []
  return offer.spells.filter((s) => classLevelMatches(s.classes, prefs) && !(prefs.missingOnly && spellKeysOf(s.name).some((k) => have.has(k))))
}

// ---- the words --------------------------------------------------------------------------------

/** Spells a line names before "and N more". */
const NAMED = 5

/** The seeded alert (main/alertSpellOfferSeed.ts): its id, which the tab's own switch turns on and off. */
export const SPELL_OFFER_ALERT_ID = 'spell-offer'

/** The alert's message as seeded; its tokens are `spellOfferCaptures`' keys. */
export const SPELL_OFFER_BANNER = '{who} has {spells} that you want'

/** `Spell: Avatar`, and `Song: ` for a bard's, as the game names the scroll. */
const scrollName = (s: OfferedSpell): string => `${s.classes.length > 0 && s.classes.every((c) => c.cls === 'BRD') ? 'Song' : 'Spell'}: ${s.name}`

function dealWords(s: OfferedSpell): string {
  if (s.deal === undefined) return ''
  if (s.deal === 'free') return ' for free'
  return s.price === undefined ? ' for sale' : ` for sale at ${formatPlatExact(s.price)}`
}

export function spellOfferCaptures(offer: SpellOffer, wanted: readonly OfferedSpell[], prefs: Pick<SpellOfferPrefs, 'classes'>): { who: string; spells: string; channel: string } {
  const one = (s: OfferedSpell): string => {
    const at = s.classes.filter((c) => prefs.classes.length === 0 || prefs.classes.includes(c.cls)).map((c) => `${c.cls} ${String(c.level)}`)
    return `${scrollName(s)}${at.length === 0 ? '' : ` (${at.join(', ')})`}${dealWords(s)}`
  }
  const rest = wanted.length - NAMED
  return { who: offer.who, spells: wanted.slice(0, NAMED).map(one).join(', ') + (rest > 0 ? ` and ${String(rest)} more` : ''), channel: offer.channel }
}

/** The Event log's line: the alert's words, and where it was said. */
export const spellOfferLine = (c: { who: string; spells: string; channel: string }): string => `${c.who} has ${c.spells} that you want (${c.channel})`

/** The same player offering the same spell again inside this is the same news (a guild line repeated in General). */
export const SPELL_OFFER_REPEAT_MS = 10 * 60_000

/**
 * Is there anything new in this offer? One spell this player has not offered in the last ten minutes is, and so is one now
 * free that was not. EVERY SAYING STARTS THE TEN MINUTES AGAIN, so an ad repeated each minute is one line however long it
 * runs, and dropping a sold spell from it, or its price, is not news.
 */
export function isNewOffer(seen: Map<string, number>, offer: SpellOffer, wanted: readonly OfferedSpell[]): boolean {
  for (const [k, ts] of seen) if (offer.ts - ts > SPELL_OFFER_REPEAT_MS) seen.delete(k)
  const keys = wanted.map((s) => `${offer.who.toLowerCase()}|${s.name.toLowerCase()}|${s.deal === 'free' ? 'free' : ''}`)
  const fresh = keys.some((k) => !seen.has(k))
  for (const k of keys) seen.set(k, offer.ts)
  return fresh
}

/**
 * Alerts one player can set off inside SPELL_OFFER_REPEAT_MS. The alert has no cooldown of its own (two players may offer in
 * the same second), so without this a player naming one spell after another could sound it without end (review of PR #35).
 * Past it their offers are still in the Event log.
 */
export const SPELL_OFFER_ALERTS_A_PLAYER = 5

/** What has been told, and to which of the player's characters. */
export interface SpellOfferMemory {
  character?: string
  seen: Map<string, number>
  /** by offering player: when their last alerts sounded */
  alerted: Map<string, number[]>
}

export const newSpellOfferMemory = (): SpellOfferMemory => ({ seen: new Map(), alerted: new Map() })

/**
 * Is this offer told at all, and does it alert? Another character starts afresh: what the last one was told of is news to
 * them (review of PR #35).
 */
export function tellOffer(m: SpellOfferMemory, character: string | undefined, offer: SpellOffer, wanted: readonly OfferedSpell[]): { news: boolean; alert: boolean } {
  if (m.character !== character) {
    m.character = character
    m.seen.clear()
    m.alerted.clear()
  }
  if (wanted.length === 0 || !isNewOffer(m.seen, offer, wanted)) return { news: false, alert: false }
  for (const [who, times] of m.alerted) {
    const recent = times.filter((ts) => offer.ts - ts <= SPELL_OFFER_REPEAT_MS)
    if (recent.length === 0) m.alerted.delete(who)
    else m.alerted.set(who, recent)
  }
  const who = offer.who.toLowerCase()
  const times = m.alerted.get(who) ?? []
  if (times.length >= SPELL_OFFER_ALERTS_A_PLAYER) return { news: true, alert: false }
  m.alerted.set(who, [...times, offer.ts])
  return { news: true, alert: true }
}
