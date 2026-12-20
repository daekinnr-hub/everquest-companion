// Every step's own note and danger in the shipped pack is said on some node of the quest's graph (2026-12-15: 86 notes
// and 7 dangers on 39 quests were on no node, so neither view of the Quests tab said them: a needs-only "Obtain X" line,
// a travel line folded into the next step, an advice line, a faction gate's step). The rules: questProse.ts
// (`foldProse`, `questLendMarks`) and questStepRole.ts (`foldAdvice`). Nodes past the fan-out are counted: the graph
// draws them on expand.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questFoldSwap } from '../src/shared/quests/questSwap'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const RCAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const EVIDENCE = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })

const key = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?…:;,\s]+$/u, '').trim()
/** A note's sentences of three words or more (a shorter one is its whole note). */
const sentences = (note: string): string[] => {
  const all = note.split(/(?<=[.!?…])\s+/u).map(key).filter((x) => x !== '')
  const long = all.filter((x) => x.split(' ').length >= 3)
  return long.length > 0 ? long : [key(note)]
}

test("every step's own note and danger in the shipped pack is said on a node (the ones that are not are printed)", () => {
  const lost: string[] = []
  let all = 0
  for (const q of REAL.quests) {
    const steps = FULL.details[q.page]?.steps ?? []
    if (!steps.some((s) => (s.note ?? '') !== '' || (s.warn ?? '') !== '')) continue
    // the two combines of a swap are its note, not steps (questSwap.ts): that note says what theirs did
    const kept = new Set((questFoldSwap(steps)?.steps ?? steps).map((s) => s.id))
    const swapped = new Set(steps.map((s) => s.id).filter((id) => !kept.has(id)))
    const g = buildQuestGraph({ quests: [q as QuestEntry], catalog: (p) => RCAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, progress: { ticks: {}, plan: [], pins: [] }, evidence: EVIDENCE, options: { countKey: questCountKey, fanOut: 1000, depthLimit: 1000, everyWay: true } })
    const said = g.nodes.map((n) => key(`${n.note ?? ''} ${n.warn ?? ''}`)).join(' | ')
    const marks = steps.filter((s) => !swapped.has(s.id)).flatMap((s) => [s.note, s.warn].flatMap((w) => (w === undefined || w === '' ? [] : [{ s, w }])))
    for (const { s, w } of marks) {
      all++
      const missing = sentences(w).filter((x) => !said.includes(x))
      if (missing.length > 0) lost.push(`${q.page} [${s.kind}] ${s.text.slice(0, 60)}: ${missing.join(' / ')}`)
    }
  }
  if (lost.length > 0) console.log(`step notes on no node (${String(lost.length)} of ${String(all)}):\n  ${lost.join('\n  ')}`)
  assert.ok(all > 500, `the pack's step notes and dangers: ${String(all)}`)
  assert.deepEqual(lost, [])
})
