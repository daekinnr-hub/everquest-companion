// shared/gapEdits.ts — a Gaps row corrected by hand (owner, 2026-10-23: "Perhaps we should be able to
// EDIT values in the gaps tab?"). An edit rides on the row, keyed as the Done marks are (`doneKey`),
// so the log's own name still finds it: the row shows the edited name, and Copy writes the edited
// values into the page text, the draft and the live merge alike. Reset drops it; the log is untouched.

import { editKey, type GapDomain, type GapRow } from './gaps'
import { npcImageName } from './mobPageTitle'
import { withEditedFields } from './gapMerchantDescription'
import { readRecipe, type GapRecipe } from './gapRecipe'
import { withEraBanner, type PageEra } from './wikiPageEra'

export interface GapEdit {
  /** The name the page should carry (a template's `name` / `itemname`, a quest's title). */
  name?: string
  /** Page field → value, as typed (`level`, `zone`, a quest's `Starts In`). */
  fields?: Record<string, string>
  /** `mob`: the player says the name is an NPC, not a player (clears "may be a player"). */
  kind?: 'mob'
  /** The player says the name is its own, not a misspelling of the near name (owner, 2026-10-24: Pyrosilk Lined Shoes is not Cryosilk Lined Shoes): no "Probably", no redirect. */
  distinct?: true
  /** A crafted item's recipe, as the player stated it (shared/gapRecipe.ts). */
  recipe?: GapRecipe
  /** The player left the giver the log suggests out of the page (shared/gapNpcGifts.ts). */
  noGiver?: true
  /** The era banner the player picked for the page (owner, 2026-12-10; shared/wikiPageEra.ts): Copy and Publish write it. */
  era?: PageEra
}

/** The row's values were corrected by hand; a recipe, a left-out giver or a picked era alone is no correction of what the log says. */
export const handEdited = (e: GapEdit | undefined): boolean => e !== undefined && (e.name !== undefined || e.fields !== undefined || e.kind !== undefined || e.distinct !== undefined)

/** What Reset keeps: the recipe, a left-out giver and a picked era, which have their own controls; null when none. */
export function resetEdit(e: GapEdit | undefined): GapEdit | null {
  const kept: GapEdit = { ...(e?.recipe === undefined ? {} : { recipe: e.recipe }), ...(e?.noGiver === true ? { noGiver: true as const } : {}), ...(e?.era === undefined ? {} : { era: e.era }) }
  return Object.keys(kept).length === 0 ? null : kept
}

/** Every edit of one character, by `doneKey`. */
export type GapEditMap = Readonly<Record<string, GapEdit>>

export interface EditField {
  key: string
  label: string
  /** A list to pick from (typing anything else still works): the wiki's own spellings. */
  pick?: 'race' | 'class' | 'special'
  /** A hint under the field: what the wiki writes there. */
  hint?: string
  /** The log fills this field (con, /loc, kills): asked only after the fields the log cannot give. */
  fromLog?: true
}

/**
 * The NPC page fields a player can state by hand (owner, 2026-12-06: "let me add things like class and race etc that we
 * can't get from con/tag/loc/kill"): every `{{Namedmobpage}}` field the log never shows, in the template's order, then the
 * three the log fills (level, zone, location) for a correction. HP, damage per hit and attacks per round stay the fights'
 * estimates (gapFight.ts), the drops and factions the kills' (wikiPage.ts), the description a block field of its own.
 */
const NPC_FIELDS: EditField[] = [
  { key: 'race', label: 'Race', pick: 'race' },
  { key: 'class', label: 'Class', pick: 'class' },
  { key: 'agro_radius', label: 'Aggro radius', hint: 'e.g. 55, 70' },
  { key: 'run_speed', label: 'Run speed', hint: 'e.g. 1.25, 1.6' },
  { key: 'AC', label: 'AC' },
  { key: 'HP_regen', label: 'HP regen' },
  { key: 'mana_regen', label: 'Mana regen' },
  { key: 'attack_speed', label: 'Attack speed', hint: 'e.g. 100%' },
  { key: 'special', label: 'Special', pick: 'special', hint: 'comma separated, e.g. See Invis, Summon' },
  { key: 'level', label: 'Level', fromLog: true },
  { key: 'zone', label: 'Zone', fromLog: true },
  { key: 'location', label: 'Location', fromLog: true }
]

/** The classes and NPC roles as the wiki's `|class` writes them (`[[Warrior]]` 3,593 pages, `[[Merchant]]` 1,333, `GM [[Cleric]]`). */
export const NPC_CLASSES: readonly string[] = [
  'Warrior',
  'Cleric',
  'Paladin',
  'Ranger',
  'Shadow Knight',
  'Druid',
  'Monk',
  'Bard',
  'Rogue',
  'Shaman',
  'Necromancer',
  'Wizard',
  'Magician',
  'Enchanter',
  'Beastlord',
  'Berserker',
  'Merchant',
  'Banker',
  'Guard',
  'Quest NPC'
]

/** The comma list a Special value is, as its words. */
export function specialWords(v: string): string[] {
  return v
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

/** A Special value with the words still typed in its box (not committed with Enter) added, any already there left
 *  once: leaving the box keeps what was typed (review of 0.1.66: Save dropped it). */
export function withTypedSpecial(value: string, typed: string): string {
  const words = specialWords(value)
  const have = new Set(words.map((w) => w.toLowerCase()))
  for (const w of specialWords(typed)) {
    if (have.has(w.toLowerCase())) continue
    have.add(w.toLowerCase())
    words.push(w)
  }
  return words.join(', ')
}

/** The `|special` words the wiki's NPC pages use most (measured on the page cache 2026-12-06), first spelling kept. */
export const NPC_SPECIALS: readonly string[] = [
  'None',
  'See Invis',
  'See Hide',
  'Immune to Flee',
  'Immune to Magic',
  'Unstunable',
  'Unfearable',
  'Uncharmable',
  'Unmezzable',
  'Unsnareable',
  'Unslowable',
  'Unrootable',
  'Summon',
  'Enrage',
  'Rampage',
  'Flurry',
  'Gate',
  'Harm Touch',
  'High MR',
  'High Regen',
  'Requires Magic Weapons',
  'Belly Caster'
]

/** The races the wiki links (`[[Human]]` 486 pages, `[[Dark Elf]]` 248): the playable ones; any other race is plain text. */
const LINKED_RACES = new Set(['human', 'barbarian', 'erudite', 'wood elf', 'high elf', 'dark elf', 'half-elf', 'dwarf', 'troll', 'ogre', 'halfling', 'gnome', 'iksar', 'vah shir'])

const linked = (v: string): boolean => v.includes('[[')

/** A hand value as the page writes it: a class linked (`GM [[Cleric]]` for a guildmaster), a playable race linked, the rest as typed. */
export function fieldText(key: string, value: string): string {
  const v = value.trim()
  if (v === '' || linked(v)) return v
  if (key === 'class') {
    const gm = /^GM\s+(.+)$/i.exec(v) ?? /^(.+)\s+GM$/i.exec(v)
    return gm === null ? `[[${v}]]` : `GM [[${gm[1].trim()}]]`
  }
  if (key === 'race' && LINKED_RACES.has(v.toLowerCase())) return `[[${v}]]`
  return v
}


/** The fields an edit can set, per domain: what Copy writes for that page kind. */
export const EDIT_FIELDS: Readonly<Partial<Record<GapDomain, readonly EditField[]>>> = {
  mob: NPC_FIELDS,
  merchant: NPC_FIELDS,
  item: [],
  // A spell: its name only, so a misread window can be put right (owner, 2026-10-24: "why can't i edit it?").
  spell: [],
  quest: [
    { key: 'Starts In', label: 'Starts In' },
    { key: 'Quest Giver', label: 'Quest Giver' },
    { key: 'Minimum Level', label: 'Minimum Level' }
  ]
}

/** Whether a row's domain takes edits at all (a name is always editable there). */
export const editable = (row: GapRow): boolean => EDIT_FIELDS[row.domain] !== undefined

/** The Edit form's two groups: the fields only the player can give, then the ones the log fills (a correction). */
export function editFieldGroups(domain: GapDomain): { own: EditField[]; fromLog: EditField[] } {
  const all = EDIT_FIELDS[domain] ?? []
  return { own: all.filter((f) => f.fromLog !== true), fromLog: all.filter((f) => f.fromLog === true) }
}

/** "Still needed" without what the player stated by hand: a level, a location or a zone typed in the Edit form is on the page. */
export function withoutHandStated(row: GapRow, needs: readonly string[]): string[] {
  const fields = row.edit?.fields
  if (fields === undefined) return [...needs]
  return needs.filter((n) => !Object.keys(fields).some((k) => n.toLowerCase().startsWith(k.toLowerCase())))
}

/** The hand-stated NPC values the details pane lists, in the form's order: label and value, blanks left out. */
export function handFields(row: GapRow): { key: string; label: string; value: string }[] {
  const fields = row.edit?.fields
  if (fields === undefined) return []
  return (EDIT_FIELDS[row.domain] ?? []).flatMap((f) => (fields[f.key] === undefined ? [] : [{ key: f.key, label: f.label, value: fields[f.key] }]))
}

const clean = (v: string | undefined): string => (v ?? '').trim()

/** A picked era as stored: one of the two a page carries. */
const isPageEra = (v: unknown): v is PageEra => v === 'classic' || v === 'kunark'

/** An edit with its blank values dropped; null when nothing is left. */
export function tidyEdit(e: GapEdit): GapEdit | null {
  const fields: Record<string, string> = Object.fromEntries(
    Object.entries(e.fields ?? {})
      .map(([k, v]): [string, string] => [k, clean(v)])
      .filter(([, v]) => v !== '')
  )
  const recipe = readRecipe(e.recipe)
  const out: GapEdit = {
    ...(clean(e.name) === '' ? {} : { name: clean(e.name) }),
    ...(Object.keys(fields).length === 0 ? {} : { fields }),
    ...(e.kind === undefined ? {} : { kind: e.kind }),
    ...(e.distinct === true ? { distinct: true as const } : {}),
    ...(recipe === undefined ? {} : { recipe }),
    ...(e.noGiver === true ? { noGiver: true as const } : {}),
    ...(isPageEra(e.era) ? { era: e.era } : {})
  }
  return Object.keys(out).length === 0 ? null : out
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A stored edit as the rows may read it: a name and field values only when they are text, the two
 * marks only in their one shape; undefined when nothing usable is left. The store itself is never
 * rewritten (localStorage can hold anything a hand or an older build put there), so Copy, the held
 * lookup and the map links never meet a value that is no string (owner, 2026-10-25: "make sure that if
 * a user changes the values it doesn't break anything").
 */
export function readEdit(raw: unknown): GapEdit | undefined {
  if (!isRecord(raw)) return undefined
  const fields = isRecord(raw.fields) ? Object.entries(raw.fields).filter((e): e is [string, string] => typeof e[1] === 'string') : []
  const recipe = readRecipe(raw.recipe)
  const out: GapEdit = {
    ...(typeof raw.name === 'string' && raw.name.trim() !== '' ? { name: raw.name } : {}),
    ...(fields.length === 0 ? {} : { fields: Object.fromEntries(fields) }),
    ...(raw.kind === 'mob' ? { kind: 'mob' as const } : {}),
    ...(raw.distinct === true ? { distinct: true as const } : {}),
    ...(recipe === undefined ? {} : { recipe }),
    ...(raw.noGiver === true ? { noGiver: true as const } : {}),
    ...(isPageEra(raw.era) ? { era: raw.era } : {})
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** The edits by `doneKey`: a key stored before keys were lower-cased is read lower-cased; the later of two wins. */
export const foldedEdits = (edits: GapEditMap): Map<string, unknown> => new Map(Object.entries(edits).map(([k, v]) => [k.toLowerCase(), v as unknown]))

/** The rows with their edits riding on them; "This is a mob" clears "may be a player". */
export function withGapEdits(rows: readonly GapRow[], edits: GapEditMap): GapRow[] {
  if (Object.keys(edits).length === 0) return rows as GapRow[]
  const byKey = foldedEdits(edits)
  return rows.map((row) => {
    const edit = readEdit(byKey.get(editKey(row)))
    if (edit === undefined) return row
    const out: GapRow = { ...row, edit, ...(edit.kind === 'mob' ? { maybePlayer: false } : {}) }
    if (edit.distinct === true) delete out.suggest
    return out
  })
}

/** The name a row shows and its links use: the edited one, else the log's. */
export const shownName = (row: GapRow): string => row.edit?.name ?? row.name

/** The row as its links and its quest read see it: under its edited name. */
export const shownRow = (row: GapRow): GapRow => (row.edit?.name === undefined ? row : { ...row, name: row.edit.name })

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** `| key   = value` lines of a template page, the padding kept. */
function setTemplateField(text: string, key: string, value: string): string {
  return text.replace(new RegExp(`^(\\|\\s*${escape(key)}\\s*=[ \\t]*).*$`, 'm'), (_m, head: string) => `${head}${value}`)
}

/** A quest's top-table row: the value line under `! ''' Label: '''` (`Starts In` is `Start Zone` too). */
function setTopRow(text: string, label: string, value: string): string {
  const labels = label === 'Starts In' ? 'Starts In|Start Zone' : escape(label)
  return text.replace(new RegExp(`(!\\s*'''\\s*(?:${labels}):\\s*'''\\s*\\n\\|)[^\\n]*`), (_m, head: string) => `${head} ${value}`)
}

/** The edited name into a template page: `name` (and an image named after the old name) or `itemname`. */
function setName(text: string, row: GapRow, name: string): string {
  if (row.domain === 'item') return setTemplateField(text, 'itemname', name)
  if (row.domain === 'spell') return setTemplateField(text, 'spellname', name)
  if (row.domain !== 'mob' && row.domain !== 'merchant') return text
  const renamed = setTemplateField(text, 'name', name)
  return renamed.replace(new RegExp(`^(\\|\\s*imagefilename\\s*=[ \\t]*)${escape(npcImageName(row.name))}$`, 'm'), (_m, head: string) => `${head}${npcImageName(name)}`)
}

/**
 * Copy's page text with the row's edits written in; unchanged for a row without one. `live`: the text is
 * a page the wiki has, merged (a quest's), so its own era banner stays; the picked era is for the
 * app's own page.
 */
export function applyEditText(text: string, row: GapRow, live = false): string {
  const edit = row.edit
  if (edit === undefined) return text
  const dated = edit.era === undefined || live ? text : withEraBanner(text, edit.era)
  let out = edit.name === undefined ? dated : setName(dated, row, edit.name)
  for (const [key, value] of Object.entries(edit.fields ?? {})) {
    out = row.domain === 'quest' ? setTopRow(out, key, value) : setTemplateField(out, key, fieldText(key, value))
  }
  // A merchant page that exists gets only lines to add: an edited field it had no line for is added.
  const written = Object.fromEntries(Object.entries(edit.fields ?? {}).map(([k, v]) => [k, fieldText(k, v)]))
  return row.domain === 'quest' ? out : withEditedFields(out, written)
}
