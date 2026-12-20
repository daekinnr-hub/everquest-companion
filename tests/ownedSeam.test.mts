// NO SCREEN READS THE INVENTORY EXPORT AROUND THE OWNED SEAM (plans/2026-12-08-collections-owned-items.md, S5;
// owner, 2026-12-08: "Make sure no screen is missed now or later").
//
// A piece in the collection book is owned, but the inventory export never names it. The one place that adds
// it is the seam: `useCollectedItems` -> `withCollection` (shared/owned.ts) inside `useGearOwnership`, and
// `collectionCarryRows` for Pets. A screen that reads the export some other way says "you don't own it" about
// a piece the player can take out of the collection window at will. This file reads the source tree:
//
//   1. `loadInventoryDump(` (main/outputs/index.ts) is called only by the files in DUMP_LOADERS;
//   2. the export's raw readers (`heldCountsFromDump`, `walkEntries`, `parseInventoryDump`, `ownershipIndex`,
//      `ownershipPayload`) are imported only by the files in RAW_READERS;
//   3. the renderer asks main for the export (`window.eq.gearOwnership()`, `characterSheet()`,
//      `plannerInventory()`) only from the files in EXPORT_ASKERS;
//   4. the renderer reads the stored progress RAW (`useHeldProgress()`, held counts without the book) only from the
//      files in RAW_PROGRESS; a reader of held counts takes `useOwnedProgress()` (posky/ownedProgress.ts, path B).
//
// Each entry says why in one line. A new screen that turns this red reads through the seam (`useGearOwnership`,
// or `collectionCarryRows` for carry rows) or adds a row here with its reason, which a reviewer sees. Every entry
// must exist on disk, and each list is capped at its size the day it landed: the caps only go down.
// Run: `node --import tsx --test tests/ownedSeam.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')

/** Who may call `loadInventoryDump(`. */
const DUMP_LOADERS: Readonly<Record<string, string>> = {
  'main/ipc/planner.ts': "gearOwnership: the payload the seam wraps (useGearOwnership); plannerInventory: worn only",
  'main/planner/wornFocusCurrent.ts': 'worn focus only: a piece in the book is not worn',
  'main/ipc/characterSheet.ts': 'carry rows; Pets adds the book as a lane in the renderer (collectionCarryRows)',
  'main/inventory/parseInventory.ts': 'held counts per storage (path B): plan S3, not through the seam yet',
  'main/owned/ownedFor.ts': "the main-side seam: other characters' exports with their collection book (Gaps, All characters)"
}
const DUMP_LOADERS_CAP = 5

const RAW = new Set(['heldCountsFromDump', 'walkEntries', 'parseInventoryDump', 'ownershipIndex', 'ownershipPayload'])

/** Who may import the export's raw readers. */
const RAW_READERS: Readonly<Record<string, string>> = {
  'main/outputs/inventoryParse.ts': 'the parser',
  'main/outputs/kinds.ts': 'the parser registry',
  'shared/outputs/storageSnapshots.ts': 'held counts per storage (path B)',
  'shared/planner/ownership.ts': 'the ownership index the seam wraps',
  'shared/carryAll.ts': 'carry rows (display; Pets adds the book itself)',
  'shared/characterSheet.ts': 'the Character sheet: worn and carried, display only',
  'shared/planner/inventorySlots.ts': 'worn cells only',
  'main/ipc/planner.ts': 'serves the payload the seam wraps',
  'main/owned/ownedFor.ts': 'the main-side seam'
}
const RAW_READERS_CAP = 9

const ASKS = new Set(['gearOwnership', 'characterSheet', 'plannerInventory'])

/** Who in the renderer may ask main for the export. */
const EXPORT_ASKERS: Readonly<Record<string, string>> = {
  'renderer/src/features/gear/useGearOwnership.ts': 'useGearOwnership: THE seam',
  'renderer/src/features/character/useCharacterSheet.ts': 'the Character sheet hook (Pets adds the book itself)',
  'renderer/src/features/planner/plannerInventory.ts': 'worn cells only'
}
const EXPORT_ASKERS_CAP = 3

/** Who in the renderer may read the stored progress without the collection book (`useHeldProgress()`). */
const RAW_PROGRESS: Readonly<Record<string, string>> = {
  'renderer/src/features/posky/ownedProgress.ts': 'THE seam for held counts: adds the book to it',
  'renderer/src/features/collections/useCollected.ts': "the seam's input: the +N history (a merged copy would feed the book back into itself)",
  'renderer/src/features/posky/useProgress.ts': 'useQuestTurnInWatch: writes turn-ins, reads no held count',
  'renderer/src/components/ExportsMenu.tsx': 'export freshness and storages carried over: about the export itself',
  'renderer/src/features/quests/QuestPlanParts.tsx': "the export's read time only",
  'renderer/src/features/character/useDeity.ts': 'deity: no held count',
  'renderer/src/features/loot/useTokenStatus.ts': 'currency tokens: never a collection piece'
}
const RAW_PROGRESS_CAP = 7

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(p)
  }
  return out
}

interface Uses {
  loads: boolean
  raw: boolean
  asks: boolean
  rawProgress: boolean
}

/** A value import of one of the raw readers (a type-only import reads nothing). */
function isRawImport(node: ts.Node): boolean {
  if (!ts.isImportSpecifier(node) || node.isTypeOnly || !RAW.has((node.propertyName ?? node.name).text)) return false
  const decl = node.parent.parent.parent
  return !(ts.isImportDeclaration(decl) && decl.importClause?.isTypeOnly === true)
}

/** A `loadInventoryDump(` call, or a `window.eq.<ask>(` call. */
function noteCall(node: ts.CallExpression, src: ts.SourceFile, uses: Uses): void {
  const callee = node.expression
  if (ts.isIdentifier(callee) && callee.text === 'loadInventoryDump') uses.loads = true
  if (ts.isIdentifier(callee) && callee.text === 'useHeldProgress') uses.rawProgress = true
  if (ts.isPropertyAccessExpression(callee) && ASKS.has(callee.name.text) && /\beq\b/.test(callee.expression.getText(src))) uses.asks = true
}

/** What one file does, read from its syntax tree (comments and strings never count). */
function usesOf(file: string): Uses {
  const text = readFileSync(file, 'utf8')
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const uses: Uses = { loads: false, raw: false, asks: false, rawProgress: false }
  const visit = (node: ts.Node): void => {
    if (isRawImport(node)) uses.raw = true
    if (ts.isCallExpression(node)) noteCall(node, src, uses)
    ts.forEachChild(node, visit)
  }
  visit(src)
  return uses
}

const FILES = walk(SRC).map((f) => ({ rel: relative(SRC, f).replace(/\\/g, '/'), uses: usesOf(f) }))

function check(kind: keyof Uses, allowed: Readonly<Record<string, string>>, cap: number, what: string): void {
  const found = FILES.filter((f) => f.uses[kind]).map((f) => f.rel)
  const stray = found.filter((f) => !(f in allowed))
  assert.deepEqual(stray, [], `${what} outside the owned seam: read through useGearOwnership / collectionCarryRows (shared/owned.ts), or add the file to the list in tests/ownedSeam.test.mts with its reason`)
  for (const f of Object.keys(allowed)) assert.ok(existsSync(join(SRC, f)), `stale allow-list entry: ${f}`)
  const unused = Object.keys(allowed).filter((f) => !found.includes(f))
  assert.deepEqual(unused, [], `allow-list entries that no longer do it: drop them and lower the cap`)
  assert.ok(Object.keys(allowed).length <= cap, `the ${what} list only shrinks (cap ${String(cap)})`)
}

test('loadInventoryDump( is called only by the named files', () => {
  check('loads', DUMP_LOADERS, DUMP_LOADERS_CAP, 'a loadInventoryDump( call')
})

test("the export's raw readers are imported only by the named files", () => {
  check('raw', RAW_READERS, RAW_READERS_CAP, 'an import of a raw export reader')
})

test('the renderer asks main for the export only from the named hooks', () => {
  check('asks', EXPORT_ASKERS, EXPORT_ASKERS_CAP, 'a window.eq export ask')
})

test('the renderer reads held counts through useOwnedProgress, raw progress only from the named files', () => {
  check('rawProgress', RAW_PROGRESS, RAW_PROGRESS_CAP, 'a useHeldProgress() call')
})

test('the guard sees what it guards: the seam itself is on the lists and found by the scan', () => {
  const by = new Map(FILES.map((f) => [f.rel, f.uses]))
  assert.equal(by.get('renderer/src/features/gear/useGearOwnership.ts')?.asks, true)
  assert.equal(by.get('main/ipc/planner.ts')?.loads, true)
  assert.match(readFileSync(join(SRC, 'renderer/src/features/gear/useGearOwnership.ts'), 'utf8'), /withCollection\(/, 'useGearOwnership applies the seam')
  assert.match(readFileSync(join(SRC, 'renderer/src/features/pets/usePets.ts'), 'utf8'), /collectionCarryRows\(/, 'Pets reads the book through the seam')
  assert.match(readFileSync(join(SRC, 'renderer/src/features/posky/ownedProgress.ts'), 'utf8'), /withCollectionHeld\(/, 'held counts take the book')
})
