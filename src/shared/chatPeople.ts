// shared/chatPeople.ts — people markers (owner, 2026-12-07, on the chat grouping mockup): the player gives another
// player's name a colour, an icon and a tag (Guildmate, Groupmate, Friend, Other), and the Chat tab shows it beside
// that name in the panel and the table. PURE, zero imports, so the node test runner loads it.
//
// KEYED BY SERVER AND NAME, lowercased. EverQuest Legends allows one character per server and a name is unique on its
// server, but the same name on another server is another person: a marker set while playing on one server belongs to
// that server. A marker set while no character is known (server '') shows on every server until one is set there.
//
// THE COLOUR IS A SLOT, not a hex: slot 2 is gold in the standard look and Okabe-Ito orange in the colorblind look
// (Preferences > Appearance), so turning that look on recolours every marker with no rewrite.

export type MarkerTag = 'guild' | 'group' | 'friend' | 'other'
export type MarkerIcon = 'star' | 'heart' | 'diamond' | 'shield' | 'flag' | 'bolt'

export const MARKER_TAGS: readonly { tag: MarkerTag; label: string }[] = [
  { tag: 'guild', label: 'Guildmate' },
  { tag: 'group', label: 'Groupmate' },
  { tag: 'friend', label: 'Friend' },
  { tag: 'other', label: 'Other' }
]

export const MARKER_ICONS: readonly MarkerIcon[] = ['star', 'heart', 'diamond', 'shield', 'flag', 'bolt']

/** The standard look's marker colours: each reads on the app's dark page. */
export const MARKER_COLORS: readonly string[] = ['#5ec8f2', '#7ed321', '#e0b44c', '#ff8a65', '#f06292', '#b39ddb']

/** The colorblind look's: the Okabe-Ito colours (shared/goodBad.ts's set), lifted to read on the dark page. */
export const MARKER_COLORS_COLORBLIND: readonly string[] = ['#56b4e9', '#2fc79a', '#e69f00', '#f0e442', '#cc79a7', '#ef7a3a']

export interface PersonMarker {
  /** the name as the player typed it or clicked it */
  name: string
  /** the server it was set on; '' when no character was known */
  server: string
  /** a slot of MARKER_COLORS */
  color: number
  icon: MarkerIcon
  tag: MarkerTag
}

/** Every marker, by `markerKey`. */
export type PeopleMarkers = Record<string, PersonMarker>

export function markerKey(server: string, name: string): string {
  return `${server.toLowerCase()}|${name.trim().toLowerCase()}`
}

/** A marker slot's colour in the current look. */
export function markerColor(slot: number, colorblind: boolean): string {
  const set = colorblind ? MARKER_COLORS_COLORBLIND : MARKER_COLORS
  return set[slot] ?? set[0]
}

export function markerTagLabel(tag: MarkerTag): string {
  return MARKER_TAGS.find((t) => t.tag === tag)?.label ?? 'Other'
}

const isTag = (v: unknown): v is MarkerTag => MARKER_TAGS.some((t) => t.tag === v)
const isIcon = (v: unknown): v is MarkerIcon => MARKER_ICONS.includes(v as MarkerIcon)

const readSlot = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < MARKER_COLORS.length ? v : 0)

function readMarker(raw: unknown): PersonMarker | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  if (typeof r.name !== 'string' || r.name.trim() === '' || r.name.trim().toLowerCase() === 'you') return null
  return {
    name: r.name.trim(),
    server: typeof r.server === 'string' ? r.server : '',
    color: readSlot(r.color),
    icon: isIcon(r.icon) ? r.icon : 'star',
    tag: isTag(r.tag) ? r.tag : 'other'
  }
}

/** The stored markers, each checked; a bad entry is dropped, never the lot. Keys are rebuilt from the entries. */
export function readPeopleMarkers(raw: unknown): PeopleMarkers {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const out: PeopleMarkers = {}
  for (const v of Object.values(raw as Record<string, unknown>)) {
    const m = readMarker(v)
    if (m !== null) out[markerKey(m.server, m.name)] = m
  }
  return out
}

/** The marker a name wears on this server: its own, else one set with no server. `You` never wears one. */
export function markerFor(markers: PeopleMarkers, server: string, name: string): PersonMarker | undefined {
  if (name === 'You') return undefined
  return markers[markerKey(server, name)] ?? (server === '' ? undefined : markers[markerKey('', name)])
}

/** The markers with `marker` set (replacing that name's on its server). */
export function withMarker(markers: PeopleMarkers, marker: PersonMarker): PeopleMarkers {
  const m = readMarker(marker)
  if (m === null) return markers
  return { ...markers, [markerKey(m.server, m.name)]: m }
}

/** The markers without `name`'s on this server (and without a server-less one it was wearing). */
export function withoutMarker(markers: PeopleMarkers, server: string, name: string): PeopleMarkers {
  const gone = new Set([markerKey(server, name), markerKey('', name)])
  return Object.fromEntries(Object.entries(markers).filter(([k]) => !gone.has(k)))
}

/** The markers that show on this server, by name. */
export function markersOn(markers: PeopleMarkers, server: string): PersonMarker[] {
  const byName = new Map<string, PersonMarker>()
  for (const m of Object.values(markers)) {
    const shown = markerFor(markers, server, m.name)
    if (shown !== undefined) byName.set(shown.name.toLowerCase(), shown)
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}
