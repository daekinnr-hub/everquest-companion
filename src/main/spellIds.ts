// spellIds.ts — the macro editor's spell lookup: the game's real spell ids by name and name by id,
// from the player's own spells_us.txt (or another language's table, resist/spellFiles.ts), read when first asked and kept until the file changes. The
// 38 MB read is off-thread and the scan yields, so the thread tailing the log is not held up.

import { readFile, stat } from 'node:fs/promises'
import { type IndexedSpell, type SpellIdReply, type SpellIdRow, idsForNames, readSpellIdAsk, readSpellRows, scrollsIn, searchSpells, spellsNamed } from '../shared/macros/spellIds'
import { spellTablePath } from './resist/spellTable'

const LINES_A_TURN = 2000

interface Held {
  stamp: string
  rows: IndexedSpell[]
  names: Map<number, string>
}

let held: Held | null = null
let loading: { stamp: string; done: Promise<Held> } | null = null

async function parse(path: string, stamp: string): Promise<Held> {
  const text = await readFile(path, 'latin1')
  const rows: IndexedSpell[] = []
  let at: number | null = 0
  while (at !== null) {
    const run = readSpellRows(text, at, LINES_A_TURN)
    rows.push(...run.rows)
    at = run.next
    await new Promise((resolve) => setImmediate(resolve))
  }
  return { stamp, rows, names: new Map(rows.map((r) => [r.id, r.name])) }
}

/** The index for the file as it is now; one load at a time. */
async function index(): Promise<Held> {
  const path = spellTablePath()
  const info = await stat(path)
  const stamp = `${path}|${String(info.size)}|${String(info.mtimeMs)}`
  if (held?.stamp === stamp) return held
  if (loading?.stamp !== stamp) {
    const done: Promise<Held> = parse(path, stamp).finally(() => {
      if (loading?.done === done) loading = null
    })
    loading = { stamp, done }
  }
  held = await loading.done
  return held
}

/** The spells of these ids, in order, an unknown one left out; none when the game's spell file cannot be read. Uncapped: for main's own use. */
export async function spellsByIds(ids: readonly number[]): Promise<Pick<SpellIdRow, 'id' | 'name'>[]> {
  try {
    const { names } = await index()
    return ids.flatMap((id) => {
      const name = names.get(id)
      return name === undefined ? [] : [{ id, name }]
    })
  } catch {
    return []
  }
}

/** Exact names to ids; an unknown name left out, and none when the file cannot be read. */
export async function idsBySpellName(names: readonly string[]): Promise<Record<string, number>> {
  try {
    return idsForNames((await index()).rows, names)
  } catch {
    return {}
  }
}

/** The player's own file's rows for these names, for a spell the wiki's list lacks; none when the file cannot be read. */
export async function clientSpellsNamed(names: readonly string[]): Promise<Pick<SpellIdRow, 'name' | 'classes'>[]> {
  try {
    return spellsNamed((await index()).rows, names)
  } catch {
    return []
  }
}

/** The spells a chat message may name as scrolls, by the player's own file; none when it cannot be read. */
export async function clientScrollsIn(text: string): Promise<string[]> {
  try {
    return scrollsIn((await index()).rows, text)
  } catch {
    return []
  }
}

/** Never rejects: an install with no spell file answers `available: false`. */
export async function spellIdLookup(raw: unknown): Promise<SpellIdReply> {
  const ask = readSpellIdAsk(raw)
  try {
    const { rows, names } = await index()
    const found: Record<string, string> = {}
    for (const id of ask.ids) {
      const name = names.get(id)
      if (name !== undefined) found[String(id)] = name
    }
    const reply: SpellIdReply = { available: true, rows: searchSpells(rows, ask.text, undefined, ask.classes), names: found }
    if (ask.exact !== undefined) reply.idsByName = idsForNames(rows, ask.exact, ask.classes)
    return reply
  } catch {
    return { available: false, rows: [], names: {} }
  }
}
