// lootFilters.ts - the active character's saved /advl loot filters, read for the Quests Plan
// (shared/lootFilters.ts holds the format). Read only: nothing here writes to the game folder.
//
// CHEAP BY DESIGN (owner, 2026-12-04: "I don't want no flickering or wasted CPU cycles, we also
// don't need to be checking it constantly"): the Plan page asks once each time it is shown. Each
// ask is one stat; the file is read and parsed only when its mtime or size changed since the last
// read (the memo below), so an unchanged file answers with the very same result. Chosen over an
// fs.watch: a watch holds a handle on the userdata folder for the whole session, wakes on every
// other file the game writes there, and works while the Plan page is not even open; loot settings
// change rarely and only matter when the page is looked at.

import { primaryName } from '../shared/characterAliases'
import { characterFileName } from '../shared/characterFileName'
import { parseLootFilters, sellNames, type LootFilterResult } from '../shared/lootFilters'
import type { CharacterRef } from '../shared/types'
import { findGameFile, readGameText, sameStamp, type GameFileProblem, type GameFileStamp } from './gameTextFile'

/** The last read: the file it came from, that file's stamp, and the answer it gave. */
export interface LootFilterMemo {
  current: { path: string; stamp: GameFileStamp; result: LootFilterResult } | null
}

function unavailableFor(problem: GameFileProblem): 'missing' | 'unreadable' | 'invalid' {
  if (problem === 'missing') return 'missing'
  return problem === 'too-large' ? 'invalid' : 'unreadable'
}

/**
 * The character's filters. Paths come only from the host's install and the active session, never
 * from the renderer. An unchanged file returns the memo's result object itself.
 */
export async function readLootFilters(root: string, active: CharacterRef | null, memo: LootFilterMemo): Promise<LootFilterResult> {
  if (!active) return { status: 'unavailable', reason: 'no-character' }
  const character = `${active.name}@${active.server}`
  // The game keeps an alias's loot filters under the ORIGINAL name (Rulers of Kunark): the primary's.
  const wanted = characterFileName({ name: primaryName(active), server: active.server }, 'LF_', '.ini')
  if (wanted === null) return { status: 'unavailable', reason: 'invalid', character }
  const found = await findGameFile(root, 'userdata', wanted)
  if (!found.ok) return { status: 'unavailable', reason: unavailableFor(found.problem), character, file: wanted }
  const last = memo.current
  if (last !== null && last.path === found.path && sameStamp(last.stamp, found.stamp)) return last.result
  const read = await readGameText(found.path)
  if (!read.ok) return { status: 'unavailable', reason: unavailableFor(read.problem), character, file: found.name }
  const parsed = parseLootFilters(read.text)
  const result: LootFilterResult =
    parsed === null
      ? { status: 'unavailable', reason: 'invalid', character, file: found.name }
      : {
          status: 'ready',
          character,
          file: found.name,
          stamp: `${String(read.stamp.mtimeMs)}:${String(read.stamp.size)}`,
          sell: sellNames(parsed.entries),
          skippedRows: parsed.skippedRows
        }
  memo.current = { path: found.path, stamp: read.stamp, result }
  return result
}

/** Discard an in-flight reply if a different session now owns the app. */
export async function readActiveLootFilters(
  root: string,
  getActive: () => CharacterRef | null,
  memo: LootFilterMemo
): Promise<LootFilterResult> {
  const active = getActive()
  const result = await readLootFilters(root, active, memo)
  return getActive() === active ? result : { status: 'unavailable', reason: 'no-character' }
}

