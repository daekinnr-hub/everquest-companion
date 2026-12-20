/**
 * PURE: what a mob page says about HOW it spawns, beyond its `|location` points (owner, 2026-12-08,
 * about Brother Balatin: "why doesn't our info say there is a Placeholder?"). Read by `parseMobPage`
 * (mobPage.ts), so the delta and a full scrape keep it, and by `scripts/gen-mob-spawn.mts`, which
 * re-applies it to the committed catalog from the mob cache with zero requests.
 *
 * THREE FACTS, each only where the page states it:
 *   - `placeholders`: the `|placeholder` field's links (1 page in the cache, 2026-12-08), else the
 *     [[linked]] mob names a description sentence gives AS THIS MOB'S placeholder. A name the page
 *     does not link is never taken ("PH is a magician" stays unread): the parser does not guess.
 *   - `respawn`: the `|respawn_time` field, first line, verbatim (the same read scrape-respawns makes).
 *   - `despawn`: a sentence about THIS mob that states a despawn timer in minutes or hours.
 *
 * The phrasings, surveyed over the 8,184 cached mob pages (451 name a placeholder in some way):
 * "Placeholder is [[X]]", "Its/His/Her placeholder is [[X]]", "PH is [[X]] or [[Y]]", "Placeholders
 * are/include [[X]], [[Y]] and [[Z]]", "Placeholders: [[X]]", "Placeholder can/may be [[X]]", "with
 * his PH being [[X]]", "(Can randomly) spawn(s) in place of [[X]]". NOT taken, because they point
 * the other way or at another mob: "a placeholder for [[X]]" (this mob IS X's placeholder),
 * "Additional/other placeholders include" (more of X's), "Unconfirmed placeholders", "Rharzar's PH
 * is [[a drake]]" on another mob's page, and any link not reached through a short run of list words
 * ("PH is to simply Allure the [[gyrating goo]]").
 */
import { templateField } from '../../src/main/itemLookupParse'
import type { MobEntry, MobLoc } from '../../src/shared/types'

/**
 * The field, verbatim, off one page's wikitext: `|respawn_time` or `| Respawn Time`, read by the
 * same template reader `mobLookupParse.ts` uses (so a `[[variance|+/-1]]` link stays whole), first
 * line only. `scripts/scrape-respawns.ts` re-exports it.
 */
export function respawnField(wikitext: string): string {
  // `respawn_time` first: a page stating both spellings keeps the reading it always had.
  const firstLine = (field: string): string => (templateField(wikitext, field) ?? '').split('\n')[0].trim()
  return firstLine('respawn_time') || firstLine('respawn time')
}

const VERB = String.raw`(?:is|are|includes?|being|(?:can|could|may|might|will)(?:\s+also)?\s+be)`
/** "Placeholder is", "PH are", "placeholders include", "placeholders:", "spawns at night (in place of". */
const TRIGGER = new RegExp(
  String.raw`\b(?:(?:[Pp]laceholders?|PH(?:'?s)?)\s*(?:'{2,})?\s*(?:${VERB}\b\s*:?|:)|[Ss]pawns?\b[^.\n[\]]{0,24}?\bin place of\b)`,
  'g'
)
/** The words a list of names may carry between its trigger, its links and each other. */
const FILLER = /^(?:\s+|[(),:*"'’]|\b(?:a|an|the|any|of|one|two|three|four|five|either|sometimes|probably|possibly|usually|always|likely|also|roaming|middle|other|very|small|fish|rarely|or|and|maybe)\b)*/i
/** One `[[Target]]` or `[[Target|shown]]`, with the plural `s` a page glues after it (`[[a revenant]]s`). */
const LINK = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\](?:s\b)?/
/** The word before a trigger that turns it around: more of another mob's placeholders, or unsure ones. */
const NOT_OURS = /^(?:unconfirmed|additional|other)$/i
/** Possessives that name this mob. */
const OUR_PRONOUNS = new Set(['its', "it's", 'his', 'her', 'their'])
const NAMESPACE = /^(?:category|file|image|template|special|user)\s*:/i

/** A link target as a mob name: anchors and underscores off, spaces folded. */
function linkTarget(raw: string): string {
  return raw.replace(/#.*$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
}

/** The text of the sentence `at` sits in, up to `at`. */
function sentenceBefore(text: string, at: number): string {
  const head = text.slice(0, at)
  const cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('\n'), head.lastIndexOf('='))
  return head.slice(cut + 1)
}

/** The last word before `at` in its sentence, quotes and bold off; '' at the sentence's start. */
function wordBefore(text: string, at: number): string {
  const words = sentenceBefore(text, at).replace(/'{2,}/g, ' ').trim().split(/\s+/)
  return (words[words.length - 1] ?? '').replace(/^[^\w']+|[^\w']+$/g, '')
}

/** Whether `word` names this mob: a word of its page title or in-game name. */
function namesUs(word: string, names: readonly string[]): boolean {
  const w = word.toLowerCase()
  return w.length > 0 && names.some((n) => n.toLowerCase().split(/[\s()`']+/).includes(w))
}

/** A trigger at `at` is about this mob's own placeholder (see the module comment for what is not). */
function triggerIsOurs(text: string, at: number, names: readonly string[]): boolean {
  const before = wordBefore(text, at)
  if (NOT_OURS.test(before)) return false
  const owner = /^(.+)(?:'s|')$/i.exec(before)
  if (owner === null) return true
  return OUR_PRONOUNS.has(before.toLowerCase()) || namesUs(owner[1], names)
}

/** The run of [[links]] a trigger introduces, read until the first word that is not a list word. */
function listAfter(rest: string): string[] {
  const out: string[] = []
  let s = rest
  for (;;) {
    s = s.slice(FILLER.exec(s)?.[0].length ?? 0)
    const link = LINK.exec(s)
    if (link === null) return out
    out.push(linkTarget(link[1]))
    s = s.slice(link[0].length)
  }
}

/** Every mob the page names as this mob's placeholder, in page order, deduped; never the mob itself. */
export function placeholdersOf(title: string, name: string, wikitext: string): string[] {
  const names = [title, name]
  const found: string[] = []
  const field = templateField(wikitext, 'placeholder') ?? ''
  for (const m of field.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) found.push(linkTarget(m[1]))
  for (const m of wikitext.matchAll(TRIGGER)) {
    if (!triggerIsOurs(wikitext, m.index, names)) continue
    found.push(...listAfter(wikitext.slice(m.index + m[0].length)))
  }
  const self = new Set(names.map((n) => n.toLowerCase()))
  const seen = new Set<string>()
  return found.filter((t) => {
    const key = t.toLowerCase()
    if (t === '' || NAMESPACE.test(t) || self.has(key) || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const DESPAWN = /\b(will\s+)?(despawns?)\s+(?:naturally\s+)?(?:after|in|within)\s+(?:exactly\s+|about\s+|around\s+|approximately\s+|~\s*)?(\d+)\s*(minutes?|mins?|hours?|hrs?)\b/gi
const DESPAWN_IDLE = /\b(will\s+)?(despawn)\s+if\s+not\s+(?:engaged|aggroed|attacked)\s+within\s+(\d+)\s*(minutes?|mins?|hours?|hrs?)\b/gi
/** The sentence says the timer runs only while nobody has it. */
const IDLE = /not\s+(?:aggroed|aggro'd|engaged|attacked)|no\s+aggro|unaggroed|out\s+of\s+combat/i
/** The sentence is about a triggered or event copy, not the camped spawn. */
const OTHER_COPY = /triggered|spawned version/i

/** The despawn timer the page states for this mob, in minutes; absent when it states none it can be held to. */
export function despawnOf(title: string, name: string, wikitext: string): MobEntry['despawn'] {
  const names = [title, name]
  for (const re of [DESPAWN_IDLE, DESPAWN]) {
    for (const m of wikitext.matchAll(re)) {
      const verb = m[1] ?? m[2]
      const start = sentenceBefore(wikitext, m.index)
      const end = wikitext.slice(m.index).search(/\.\s|\n|$/)
      const sentence = start + wikitext.slice(m.index, m.index + end)
      if (OTHER_COPY.test(sentence) && !/triggered/i.test(title)) continue
      const before = wordBefore(wikitext, m.index)
      const subject = before === '' || /^[A-Z]/.test(verb) || /^(?:he|she|it)$/i.test(before) || namesUs(before, names)
      if (!subject) continue
      const minutes = Number(m[3]) * (/^h/i.test(m[4]) ? 60 : 1)
      return { minutes, ...(re === DESPAWN_IDLE || IDLE.test(sentence) ? { unaggroed: true as const } : {}) }
    }
  }
  return undefined
}

/** Whether a spawn-point share below 100% is stated (`10% @ (973, 9055)`). */
function rareShare(loc: readonly MobLoc[] | undefined): boolean {
  const shares = (loc ?? []).flatMap((l) => (l.pct === undefined ? [] : [l.pct]))
  return shares.length > 0 && Math.max(...shares) < 100
}

/**
 * The spawn facts a catalog record carries. `respawn` rides only on a record the app draws a spawn
 * line for (a share below 100%, a placeholder or a despawn timer), so the bundled catalog does not
 * grow by every page's respawn: the full list is `src/main/data/respawns.json`.
 */
export function spawnFacts(title: string, name: string, wikitext: string, loc: readonly MobLoc[] | undefined): Pick<MobEntry, 'placeholders' | 'respawn' | 'despawn'> {
  const placeholders = placeholdersOf(title, name, wikitext)
  const despawn = despawnOf(title, name, wikitext)
  const respawn = respawnField(wikitext)
  const drawn = placeholders.length > 0 || despawn !== undefined || rareShare(loc)
  return {
    ...(placeholders.length > 0 ? { placeholders } : {}),
    ...(drawn && respawn !== '' ? { respawn } : {}),
    ...(despawn === undefined ? {} : { despawn })
  }
}

/** The record keys `spawnFacts` owns, in the order a record carries them. */
export const SPAWN_KEYS = ['placeholders', 'respawn', 'despawn'] as const
