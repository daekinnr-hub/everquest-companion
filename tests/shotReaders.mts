// shotReaders: the readers the screenshot tests read a window with (tests/shotScreenshots.test.mts, the
// text; tests/shotIcons.test.mts, the icon). Split out of shotScreenshots on 2026-12-14 so its three
// groups run as three processes side by side; the readers are the ones that file built. The icon
// checks need the game's icon sheets, which are never committed: they run where an EverQuest install
// is found (EQ_ROOT, else the default install path) and skip elsewhere.

import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeTga } from '../src/main/shot/gameTextures.ts'
import { buildIconIndex, iconSheets, readIconIndex, sheetsFingerprint, SheetCells, writeIconIndex, type IconIndex } from '../src/main/shot/iconIndex.ts'
import { readItemShot, type ItemShot, type ShotReaders } from '../src/main/shot/readItemShot.ts'
import { arialAtlas } from '../src/main/shot/fontAtlas.ts'
import { readFont } from '../src/main/shot/fontReader.ts'
import { catalogTexts, wordCounts } from '../src/main/shot/fontWords.ts'
import { readPng } from './shotPng.mts'

export const SHOTS = join(import.meta.dirname, 'fixtures', 'shots')
const EQ_ROOT = process.env.EQ_ROOT ?? 'C:/Users/Public/Daybreak Game Company/Installed Games/EverQuest Legends'
const UI = join(EQ_ROOT, 'uifiles')
const HAS_INSTALL = iconSheets(join(UI, 'default')).length > 0
export const NO_INSTALL = HAS_INSTALL ? false : 'no EverQuest install with icon sheets here (set EQ_ROOT)'

let index: Promise<IconIndex | null> | null = null
function installIndex(): Promise<IconIndex | null> {
  index ??= (async () => {
    const sheets = iconSheets(join(UI, 'default'))
    if (sheets.length === 0) return null
    const fp = sheetsFingerprint(sheets)
    const cache = join(tmpdir(), 'eq-companion-test-icon-index.bin')
    const cached = readIconIndex(cache, fp)
    if (cached !== null) return cached
    const built = await buildIconIndex(sheets)
    writeIconIndex(cache, fp, built)
    return built
  })()
  return index
}

const cells = new SheetCells(join(UI, 'default'))
const textures = ['default/wnd_bg_dark_rock.tga', 'default/wnd_bg_mid_rock.tga', 'default/wnd_bg_light_rock.tga'].flatMap((f) => {
  const p = join(UI, f)
  const t = existsSync(p) ? decodeTga(readFileSync(p)) : null
  return t === null ? [] : [t]
})
export const readers: ShotReaders = { index: installIndex, cell: (id) => cells.cell(id), textures: () => textures }
/** Text only: no icon index, so the text tests run anywhere. */
export const textOnly: ShotReaders = { index: () => Promise.resolve(null), cell: () => null, textures: () => [] }
/**
 * With the game's own font merged into OCR's lines, as the app reads (shotIpc.ts READERS): the icon is
 * placed from the merged lines. Windows only (GDI Arial); without it these reads are OCR's alone.
 */
const atlas = arialAtlas()
export const NO_GDI = atlas === null ? 'no GDI Arial here (the font reader is Windows only)' : false
const items = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'main', 'data', 'items.json'), 'utf8')) as { items: Record<string, object> }
const counts = wordCounts(catalogTexts(Object.values(items.items)))
export const font: Pick<ShotReaders, 'font' | 'words'> = { font: (img) => Promise.resolve(atlas === null ? null : readFont(img, atlas)), words: () => counts }

export const read = (file: string, r: ShotReaders, mode?: 'icon'): Promise<ItemShot> => readItemShot(readPng(join(SHOTS, file)), r, mode)
export const lines = (s: ItemShot): string[] => s.read.statsblock.split('\n').filter(Boolean)
