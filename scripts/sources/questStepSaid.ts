/**
 * The words a talk line says, and an NPC's nickname, which is none. PURE. Cut out of questStepLine.ts at the file
 * ceiling.
 *
 * Monk Shackle Quests (2026-12-17, owner yes): `Talk to [[an Iksar master]] "Rinmark" to receive [[Tattered Sack from
 * Rinmark]]` named who is spoken to (the page's mob is "an Iksar master"; Rinmark is what the quest calls him), and the
 * step read `/say Rinmark`. The only shape of it in the quest cache on 2026-12-18 (two talk lines, two hand-ins).
 */
import { display } from './questLine'
import { M, re } from './questStepShared'
import type { Line } from './questStepShared'

/** A verb that says words: `Say "..."`, `Tell [[X]] '...'`, `talk to [[X]] and ask "..."`. */
const SAY_WORD_RE = /\b(?:say|says|said|tell|ask|whisper)\b/i
/** A quoted name right after a link: `[[an Iksar master]] "Rinmark"`, one to three capitalised words. */
const NICKNAME_RE = re(String.raw`(${M})\s*(?:"([A-Z][\w\x60'-]*(?:\s+[A-Z][\w\x60'-]*){0,2})"|'([A-Z][\w\x60-]*(?:\s+[A-Z][\w\x60-]*){0,2})'(?=$|[\s),.]))`, '')

/**
 * The talk's text without the NPC's nickname: `Talk to [[an Iksar master]] "Rinmark" to receive ...` names who is spoken
 * to, it says no words (Monk Shackle Quests). Only when nothing before the quote is a verb of saying.
 */
function withoutNickname(line: Line, word: string, rest: string): string {
  if (SAY_WORD_RE.test(word)) return rest
  const m = NICKNAME_RE.exec(rest)
  if (!m || SAY_WORD_RE.test(rest.slice(0, m.index))) return rest
  const link = line.tok.links[Number(m[2])]
  if (line.ctx.names.isItem(link.target)) return rest
  return rest.slice(0, m.index + m[1].length) + rest.slice(m.index + m[0].length)
}

const QUOTE_RES = [/"([^"]{2,90})"/, /(?:^|[\s(,])'([^']{2,90})'(?=$|[\s),.])/]

function saidIn(text: string): string | undefined {
  for (const pattern of QUOTE_RES) {
    const m = pattern.exec(text)
    if (m) return m[1].replace(/[,.]+$/, '').trim() || undefined
  }
  return undefined
}

/** The words a talk line says, quoted, an NPC's nickname left out. */
export function talkWords(line: Line, word: string, rest: string): string | undefined {
  return saidIn(display(withoutNickname(line, word, rest), line.tok.links))
}
