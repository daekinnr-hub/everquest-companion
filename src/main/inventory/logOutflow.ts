// inventory/logOutflow.ts — the probably-moved rule's inputs (AO1, owner 2026-12-07: "do what you think"; see
// shared/outputs/storageSnapshots.ts): which copies the live log shows LEAVING between two inventory exports, and which
// items the rule may keep (quest items).
//
// Leaving, per line kind (the game's own words; MEASURED.md "Currency in the log" and the turn-in notes):
//   `You successfully destroyed 1 Minotaur Horn +4.`                        a destroy, N copies
//   `You offered 2 Wind Rune Ozah to Holwin.`                              a hand-in or trade offer, N copies (an
//                                                                          offer that bounced still counts: reads low
//                                                                          for that one item, never invents a copy)
//   `You receive 13 platinum 6 gold from Klok Esrek for the Opal(s).`      a sale to a merchant, at least 1 copy
// Only the live log's tail is read (at most TAIL_BYTES). When the window starts before the oldest line read, the rule is
// not applied at all: without the whole window, a drop cannot be judged unexplained.

import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { parseEqTimestamp } from '../../shared/spellKey'
import type { MovedRule } from '../../shared/outputs/storageSnapshots'
import { itemDb } from '../itemLookup'
import { itemKey } from '../itemsDb'

const TAIL_BYTES = 32 * 1024 * 1024

const DESTROY = /^You successfully destroyed (\d+) (.+)\.$/
const OFFER = /^You offered (\d+) (.+) to .+\.$/
const LINE_BREAK = /\r?\n/
const SALE = /^You receive .+ from .+ for the (.+?)\(s\)\.$/

/** The tail of a file (at most `bytes`) as text, and whether it is the whole file. Also read for an export's `/who` (main/loadoutGear.ts). */
export function readTail(path: string, bytes: number = TAIL_BYTES): { text: string; whole: boolean } | null {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const size = fstatSync(fd).size
    const len = Math.min(size, bytes)
    const buf = Buffer.alloc(len)
    readSync(fd, buf, 0, len, size - len)
    return { text: buf.toString('utf8'), whole: len === size }
  } catch {
    return null
  } finally {
    if (fd !== null) closeSync(fd)
  }
}

/** One line's leaving copies: [item, n], or null. */
function leaving(line: string): [string, number] | null {
  const d = DESTROY.exec(line) ?? OFFER.exec(line)
  if (d) return [d[2], Number(d[1])]
  const s = SALE.exec(line)
  return s ? [s[1], 1] : null
}

/** Copies leaving per held-count key (raw lowercased name) in [from, to], or null when the log does not cover it. Pure. */
export function outflowFromText(text: string, whole: boolean, from: number, to: number): Map<string, number> | null {
  const out = new Map<string, number>()
  let first: number | null = null
  for (const raw of text.split(LINE_BREAK)) {
    if (raw.length < 28 || !raw.startsWith('[')) continue
    const ts = parseEqTimestamp(raw.slice(1, 25))
    if (ts === 0) continue
    first ??= ts
    if (ts < from || ts > to) continue
    const hit = leaving(raw.slice(27).trimEnd())
    if (hit === null) continue
    const k = hit[0].trim().toLowerCase()
    out.set(k, (out.get(k) ?? 0) + hit[1])
  }
  if (!whole && (first === null || first > from)) return null
  return out
}

/** The rule for a window of the given live log, or undefined when the log cannot judge it (AO1). */
export function movedRuleFor(logPath: string | undefined, from: number, to: number): MovedRule | undefined {
  if (logPath === undefined || !(from > 0) || !(to >= from)) return undefined
  const tail = readTail(logPath)
  if (tail === null) return undefined
  const left = outflowFromText(tail.text, tail.whole, from, to)
  if (left === null) return undefined
  const db = itemDb()
  return {
    outflow: (k) => left.get(k) ?? 0,
    eligible: (k) => {
      const e = db.get(itemKey(k))
      return e !== undefined && (e.quest === true || (e.questUses?.length ?? 0) > 0)
    }
  }
}
