// shared/collections/catalogue.ts — THE GAME'S COLLECTIONS BOOK, read from the client's own files,
// and the one display-case layout every page is drawn with (plans/2026-12-02-collections.md).
//
// THE SOURCE. The Rulers of Kunark patch of 2026-11-30 wrote five caret-separated tables into the
// install's `Resources` folder (`CollectionBooks/Chapters/Pages/ItemPages/Items.txt`, header row
// starting `#`). Measured that day: 2 books, 5 chapters, 64 pages, 341 item slots, every slot with
// the game's item id (the same id `/outputfile inventory` prints), its name and an EQ slot mask.
// Chapters carry an achievement id (`Resources/Achievements/AchievementsClient.txt`, 20001001 ..);
// pages carry none. No file names a reward.
//
// SLOTS COME FROM THE DATA, NEVER FROM A LIST OF EVERY EQ SLOT (owner, 2026-12-02: "make sure it
// validates that those slots actually contain items for the collections"). `collectionLayout`
// places every page and keeps only the positions some item filled, so a slot no collection item
// can go in (Charm and Ammo, measured: none of the 341) is never drawn. `layoutProblems` states
// both directions of that promise and the unit test pins them.

/** One caret table: rows of cells, blank lines and `#` header lines dropped. */
export function parseCaretTable(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '' && !l.startsWith('#'))
    .map((l) => l.split('^'))
}

export interface CollectionBook {
  id: number
  title: string
}

export interface CollectionChapter {
  id: number
  bookId: number
  title: string
  /** the achievement completing the chapter grants; null when the file names none */
  achievementId: number | null
  /** that achievement's name in `Achievements/AchievementsClient.txt`; absent when the file or row is not there */
  achievementName?: string
}

export interface CollectionPage {
  id: number
  chapterId: number
  title: string
  /** the page's own achievement (`CollectionPages.txt` ACHIEVEMENT_ID, Rulers of Kunark client); null when none */
  achievementId: number | null
  /** its name, `Collections: <title>` for most pages but `Collections: <class> Epic` for an epic page */
  achievementName?: string
}

export interface CollectionItem {
  /** the game's slot id in `CollectionItems.txt` */
  slotId: number
  /** the game's item id, as `/outputfile inventory` prints it */
  itemId: number
  name: string
  /** the EQ equipment slot mask (see `SLOT_BITS`) */
  slotMask: number
  pageId: number
  /** the page's own order (`LAYOUT_INDEX`) */
  layout: number
}

export interface CollectionCatalogue {
  books: readonly CollectionBook[]
  chapters: readonly CollectionChapter[]
  pages: readonly CollectionPage[]
  /** page by page, each page in its layout order */
  items: readonly CollectionItem[]
}

/** The five files' text, by their role. */
export interface CollectionFiles {
  books: string
  chapters: string
  pages: string
  itemPages: string
  items: string
  /** `Achievements/AchievementsClient.txt`, optional: it names the chapters' and pages' achievements */
  achievements?: string
}

/** The optional achievements table under `<install>/Resources`: not one of the five, never "missing". */
export const COLLECTION_ACHIEVEMENTS_FILE = 'Achievements/AchievementsClient.txt'

/** The file names under `<install>/Resources`, by role. */
export const COLLECTION_FILE_NAMES: Readonly<Record<Exclude<keyof CollectionFiles, 'achievements'>, string>> = {
  books: 'CollectionBooks.txt',
  chapters: 'CollectionChapters.txt',
  pages: 'CollectionPages.txt',
  itemPages: 'CollectionItemPages.txt',
  items: 'CollectionItems.txt'
}

const num = (s: string | undefined): number => {
  const n = Number.parseInt((s ?? '').trim(), 10)
  return Number.isFinite(n) ? n : 0
}

export const EMPTY_CATALOGUE: CollectionCatalogue = { books: [], chapters: [], pages: [], items: [] }

/** What main answers: the catalogue, where it was read, and which files were not there. */
export interface CollectionsPayload {
  catalogue: CollectionCatalogue
  /** the `Resources` folder read; null when no file could be read */
  dir: string | null
  /** the newest of the five files' mtimes (ISO), when the game wrote them */
  writtenAt: string | null
  /** file names that were not found or not readable */
  missing: readonly string[]
}

/** The five tables joined. A slot no page lists, or a page row naming no slot, is left out. */
export function parseCollectionCatalogue(files: CollectionFiles): CollectionCatalogue {
  const achievementNames = new Map<number, string>()
  for (const r of parseCaretTable(files.achievements ?? '')) {
    const name = (r[1] ?? '').trim()
    if (name.startsWith('Collections: ')) achievementNames.set(num(r[0]), name)
  }
  const named = <T extends { achievementId: number | null }>(row: T): T => {
    const name = row.achievementId === null ? undefined : achievementNames.get(row.achievementId)
    return name === undefined ? row : { ...row, achievementName: name }
  }
  const books = parseCaretTable(files.books).map((r) => ({ id: num(r[0]), title: (r[1] ?? '').trim() }))
  const chapters = parseCaretTable(files.chapters).map((r) => {
    const ach = num(r[4])
    return named({ id: num(r[0]), bookId: num(r[1]), title: (r[2] ?? '').trim(), achievementId: ach > 0 ? ach : null })
  })
  const pages = parseCaretTable(files.pages).map((r) => {
    const ach = num(r[4])
    return named({ id: num(r[0]), chapterId: num(r[1]), title: (r[2] ?? '').trim(), achievementId: ach > 0 ? ach : null })
  })
  const slots = new Map(
    parseCaretTable(files.items).map((r) => [num(r[0]), { itemId: num(r[1]), name: (r[3] ?? '').trim(), slotMask: num(r[4]) }])
  )
  const pageOrder = new Map(pages.map((p, i) => [p.id, i]))
  const items: CollectionItem[] = []
  for (const r of parseCaretTable(files.itemPages)) {
    const slotId = num(r[1])
    const pageId = num(r[2])
    const slot = slots.get(slotId)
    if (!slot || !pageOrder.has(pageId) || slot.name === '') continue
    items.push({ slotId, pageId, layout: num(r[3]), ...slot })
  }
  items.sort((a, b) => (pageOrder.get(a.pageId) ?? 0) - (pageOrder.get(b.pageId) ?? 0) || a.layout - b.layout)
  return { books, chapters, pages, items }
}

// ---- slots ----------------------------------------------------------------------------------

/** The EQ equipment slot mask, bit by bit (bit 0 first). Checked on the 2026-11-30 files: 4 is a
 *  crown, 131072 a robe, 128 sleeves, 512 a bracer, 4096 gloves. */
export const SLOT_BITS = [
  'Charm', 'Ear', 'Head', 'Face', 'Ear', 'Neck', 'Shoulders', 'Arms', 'Back', 'Wrist', 'Wrist', 'Range',
  'Hands', 'Primary', 'Secondary', 'Finger', 'Finger', 'Chest', 'Legs', 'Feet', 'Waist', 'Power Source', 'Ammo'
] as const

export type CollectionSlot = (typeof SLOT_BITS)[number]

/** Every slot a mask allows, once each, in bit order. */
export function slotsOfMask(mask: number): CollectionSlot[] {
  const out: CollectionSlot[] = []
  SLOT_BITS.forEach((s, i) => {
    if (mask & (1 << i) && !out.includes(s)) out.push(s)
  })
  return out
}

/** The slot an item is drawn in: the first its mask allows (`Primary, Secondary` hangs as Primary). */
export function drawnSlot(mask: number): CollectionSlot | null {
  return slotsOfMask(mask)[0] ?? null
}

// ---- the display case -----------------------------------------------------------------------

/** A spot on the mannequin: a slot (and, for the paired slots, which one) at a fixed grid cell. */
export interface BodySpot {
  /** `Ear`, `Ear2`, ... unique per spot */
  key: string
  slot: CollectionSlot
  row: number
  col: number
}

/** The one body layout (owner, 2026-12-02): 5 columns by 7 rows, top to bottom as worn. */
export const BODY_SPOTS: readonly BodySpot[] = [
  { key: 'Ear', slot: 'Ear', row: 1, col: 1 },
  { key: 'Face', slot: 'Face', row: 1, col: 2 },
  { key: 'Head', slot: 'Head', row: 1, col: 3 },
  { key: 'Ear2', slot: 'Ear', row: 1, col: 5 },
  { key: 'Shoulders', slot: 'Shoulders', row: 2, col: 2 },
  { key: 'Neck', slot: 'Neck', row: 2, col: 3 },
  { key: 'Back', slot: 'Back', row: 2, col: 4 },
  { key: 'Arms', slot: 'Arms', row: 3, col: 1 },
  { key: 'Chest', slot: 'Chest', row: 3, col: 3 },
  { key: 'Wrist', slot: 'Wrist', row: 4, col: 1 },
  { key: 'Waist', slot: 'Waist', row: 4, col: 3 },
  { key: 'Wrist2', slot: 'Wrist', row: 4, col: 5 },
  { key: 'Hands', slot: 'Hands', row: 5, col: 1 },
  { key: 'Legs', slot: 'Legs', row: 5, col: 3 },
  { key: 'Finger', slot: 'Finger', row: 6, col: 1 },
  { key: 'Finger2', slot: 'Finger', row: 6, col: 5 },
  { key: 'Feet', slot: 'Feet', row: 7, col: 3 }
]

/** Slots that hang on the rack under the mannequin, in rack order. */
export const RACK_ORDER: readonly CollectionSlot[] = ['Primary', 'Secondary', 'Range', 'Charm', 'Ammo', 'Power Source']

/** Where one page's items go. */
export interface PagePlacement {
  body: { item: CollectionItem; spot: BodySpot }[]
  /** weapons and held items, plus a body item whose spot (and its pair) the page already filled */
  rack: { item: CollectionItem; slot: CollectionSlot | null }[]
}

/** One page on the one layout: each body item takes its slot's first free spot, else the rack. */
export function placePage(items: readonly CollectionItem[]): PagePlacement {
  const used = new Set<string>()
  const body: PagePlacement['body'] = []
  const rack: PagePlacement['rack'] = []
  for (const item of items) {
    const slot = drawnSlot(item.slotMask)
    const spot = slot ? BODY_SPOTS.find((s) => s.slot === slot && !used.has(s.key)) : undefined
    if (spot) {
      used.add(spot.key)
      body.push({ item, spot })
    } else {
      rack.push({ item, slot })
    }
  }
  rack.sort((a, b) => rackRank(a.slot) - rackRank(b.slot))
  return { body, rack }
}

function rackRank(slot: CollectionSlot | null): number {
  const i = slot ? RACK_ORDER.indexOf(slot) : -1
  return i < 0 ? RACK_ORDER.length : i
}

/** The spots and rack slots the whole catalogue uses, for the layout check (layoutProblems). The
 *  tab's own Layout preview cases were taken out (owner, relayed 2026-12-03: a demo left in). */
export interface CollectionLayout {
  body: readonly BodySpot[]
  rack: readonly CollectionSlot[]
}

export function collectionLayout(catalogue: CollectionCatalogue): CollectionLayout {
  const spots = new Set<string>()
  const rack = new Set<CollectionSlot>()
  for (const page of catalogue.pages) {
    const placed = placePage(itemsOfPage(catalogue, page.id))
    for (const b of placed.body) spots.add(b.spot.key)
    for (const r of placed.rack) if (r.slot) rack.add(r.slot)
  }
  return {
    body: BODY_SPOTS.filter((s) => spots.has(s.key)),
    // the weapon slots in rack order, then any body slot a page overflowed onto the rack
    rack: [...RACK_ORDER.filter((s) => rack.has(s)), ...[...rack].filter((s) => !RACK_ORDER.includes(s))]
  }
}

/** Both directions of the owner's check: a drawn slot with no item, an item with no drawn slot. */
export function layoutProblems(catalogue: CollectionCatalogue, layout: CollectionLayout): string[] {
  const problems: string[] = []
  const filledSpots = new Set<string>()
  const filledRack = new Set<CollectionSlot>()
  for (const page of catalogue.pages) {
    const placed = placePage(itemsOfPage(catalogue, page.id))
    for (const b of placed.body) {
      if (!layout.body.some((s) => s.key === b.spot.key)) problems.push(`${b.item.name}: spot ${b.spot.key} is not drawn`)
      filledSpots.add(b.spot.key)
    }
    for (const r of placed.rack) {
      if (!r.slot || !layout.rack.includes(r.slot)) problems.push(`${r.item.name}: rack slot ${r.slot ?? 'none'} is not drawn`)
      else filledRack.add(r.slot)
    }
  }
  for (const s of layout.body) if (!filledSpots.has(s.key)) problems.push(`spot ${s.key} is drawn but no item uses it`)
  for (const s of layout.rack) if (!filledRack.has(s)) problems.push(`rack slot ${s} is drawn but no item uses it`)
  return problems
}

export function itemsOfPage(catalogue: CollectionCatalogue, pageId: number): CollectionItem[] {
  return catalogue.items.filter((i) => i.pageId === pageId)
}

/** A door's words for a slot (`Main hand`, `Ring`); the slot's own name otherwise. */
export function slotLabel(slot: CollectionSlot | null): string {
  if (!slot) return '?'
  return SLOT_LABELS[slot] ?? slot
}

const SLOT_LABELS: Partial<Record<CollectionSlot, string>> = {
  Shoulders: 'Shoulder',
  Primary: 'Main hand',
  Secondary: 'Off hand',
  Finger: 'Ring',
  'Power Source': 'Power'
}
