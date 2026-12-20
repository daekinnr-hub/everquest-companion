// scripts/vite/questGuidePlugin.ts — the Quests tab's "Wiki guide" text, built from the committed quest cache
// as the renderer bundle is made (src/shared/quests/questGuide.ts says what it is and why).
//
//   * `virtual:eq-quest-guides` is a list of QUEST_GUIDE_BUCKETS loaders, one dynamic import each, so the
//     bundler splits the text into that many chunks and the app loads one only when a guide is opened.
//     Startup reads none of it.
//   * `virtual:eq-quest-guides/questGuide<n>` is one chunk: `export default JSON.parse("...")` of its pages
//     (the bundler names the chunk after it: `questGuide3-<hash>.js`).
//   * ZERO wiki requests: it reads `scripts/sources/cache/quests/` (the pages the quest pack is built from),
//     `quest-pages.json` (title to page id), `index.json` (the revision cached), the catalog
//     (`quests.json`: only its quests ship) and the quest pack's `questDetails.json` (an owner override's
//     `guideCuts`, the passages the guide leaves out). Nothing is written to disk and nothing new is committed.
//   * No compression of our own: the installer compresses.
//
// The e2e bundle is built with this same config. Trap (as for questPackPlugin.ts): the e2e bundle is fresh
// by `src/` and `electron.vite.config.ts` mtimes only, so after editing THIS file delete `out-e2e`.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { QUEST_GUIDE_BUCKETS, questGuideBuckets, questGuideCut, type QuestGuideBucket, type QuestGuideInput } from '../../src/shared/quests/questGuide'
import type { QuestDetail } from '../../src/shared/quests/types'

export const QUEST_GUIDE_MODULE = 'virtual:eq-quest-guides'
const RESOLVED = `\0${QUEST_GUIDE_MODULE}`
const CACHE = 'scripts/sources/cache/quests'

const readJson = (root: string, file: string): unknown => JSON.parse(readFileSync(join(root, file), 'utf8'))

type GuideCutDetail = Pick<QuestDetail, 'reviewRev' | 'guideCuts'>

/** Every catalog quest whose page the cache holds, as the build reads it; the passages an owner override leaves out
 *  (`QuestDetail.guideCuts`, in the committed quest pack) are cut when the override was read at the cached revision. */
export function questGuideInputs(root: string): QuestGuideInput[] {
  const quests = (readJson(root, 'src/renderer/src/data/eqlegends/quests.json') as { quests: { page: string }[] }).quests
  const members = readJson(root, `${CACHE}/quest-pages.json`) as { pageid: number; title: string }[]
  const revs = (readJson(root, `${CACHE}/index.json`) as { revs: Record<string, number> }).revs
  const details = readJson(root, 'src/renderer/src/data/eqlegends/questDetails.json') as Record<string, GuideCutDetail | undefined>
  const idOf = new Map(members.map((m) => [m.title, m.pageid]))
  const out: QuestGuideInput[] = []
  for (const page of new Set(quests.map((q) => q.page))) {
    const pageId = idOf.get(page)
    const file = join(root, CACHE, `page-${String(pageId)}.wikitext`)
    if (pageId === undefined || !existsSync(file)) continue
    const rev = revs[String(pageId)] ?? 0
    const d = details[page]
    const raw = readFileSync(file, 'utf8')
    out.push({ title: page, pageId, rev, wikitext: d?.guideCuts?.length && d.reviewRev === rev ? questGuideCut(raw, d.guideCuts) : raw })
  }
  return out
}

/** One chunk's module id. */
export const questGuideChunkId = (n: number): string => `${QUEST_GUIDE_MODULE}/questGuide${String(n)}`

/** The index module: one loader per chunk. */
export function questGuideIndexCode(): string {
  const loaders = Array.from({ length: QUEST_GUIDE_BUCKETS }, (_, n) => `  () => import(${JSON.stringify(questGuideChunkId(n))})`)
  return `export default [\n${loaders.join(',\n')}\n]\n`
}

/** One chunk's module. */
export function questGuideBucketCode(bucket: QuestGuideBucket): string {
  return `export default JSON.parse(${JSON.stringify(JSON.stringify(bucket))})\n`
}

/** `root`: the checkout (electron.vite.config.ts passes its own `__dirname`). */
export function questGuidePlugin(root: string): Plugin {
  let buckets: QuestGuideBucket[] | null = null
  const built = (): QuestGuideBucket[] => (buckets ??= questGuideBuckets(questGuideInputs(root)))
  return {
    name: 'eq-quest-guides',
    resolveId(id) {
      return id === QUEST_GUIDE_MODULE || id.startsWith(`${QUEST_GUIDE_MODULE}/`) ? `\0${id}` : null
    },
    load(id) {
      if (id === RESOLVED) return questGuideIndexCode()
      const n = id.startsWith(`${RESOLVED}/questGuide`) ? Number(id.slice(`${RESOLVED}/questGuide`.length)) : Number.NaN
      return Number.isInteger(n) ? questGuideBucketCode(built()[n] ?? {}) : null
    }
  }
}
