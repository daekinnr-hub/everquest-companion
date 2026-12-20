// WHAT THE MAIN WINDOW LOADS BEFORE IT DRAWS. Every file main.tsx reaches by plain (static) imports is
// in the file the app reads at startup. The mob data (mobs.json, about 3.5 MB) is asked for after the
// first screen (App.tsx `loadMobCatalog`), and one careless import puts it back: the Exports menu's and
// the celebrations' hooks each did (2026-12-12). When this fails, move the hook the startup code needs
// into a file of its own, as pets/keptPetGear.ts and gear/useGearOwnership.ts are.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')
const ENTRY = join(SRC, 'renderer/src/main.tsx')

const resolved = (base: string): string | undefined =>
  ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile())

/** Does this import or export survive the build? A type-only one is erased. */
function keepsCode(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(node)) return !node.isTypeOnly
  const clause = node.importClause
  if (clause === undefined) return true
  if (clause.isTypeOnly) return false
  const names = clause.namedBindings
  return clause.name !== undefined || names === undefined || ts.isNamespaceImport(names) || names.elements.length === 0 || names.elements.some((e) => !e.isTypeOnly)
}

/** The files `file` pulls in statically (the app's own; packages are left out). */
function staticImports(file: string): string[] {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: string[] = []
  for (const node of src.statements) {
    if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) || node.moduleSpecifier === undefined || !ts.isStringLiteral(node.moduleSpecifier)) continue
    if (!keepsCode(node)) continue
    const s = node.moduleSpecifier.text
    const to = s.startsWith('@shared/') ? resolved(join(SRC, 'shared', s.slice(8))) : s.startsWith('.') ? resolved(resolve(dirname(file), s)) : undefined
    if (to !== undefined) out.push(to)
  }
  return out
}

/** Every file the entry reaches, with the file that first imported it. */
function reached(): Map<string, string | null> {
  const from = new Map<string, string | null>([[ENTRY, null]])
  for (const file of from.keys()) {
    if (!/\.tsx?$/.test(file)) continue
    for (const to of staticImports(file)) if (!from.has(to)) from.set(to, file)
  }
  return from
}

const short = (p: string): string => p.slice(SRC.length + 1).replace(/\\/g, '/')

test('the main window starts without the mob data', () => {
  const from = reached()
  assert.ok(from.size > 100, `the walk found the app (${String(from.size)} files)`)
  const mobs = [...from.keys()].find((f) => /[\\/]eqlegends[\\/]mobs\.json$/.test(f))
  const path: string[] = []
  for (let f: string | null | undefined = mobs; f != null; f = from.get(f)) path.push(short(f))
  assert.deepEqual(path, [], 'mobs.json is in the startup file again, by this chain of imports')
})
