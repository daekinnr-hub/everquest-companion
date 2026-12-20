// parityFormula.mts — the digest of the engine sources a `parity` binary was built from that decide one reading of
// a log (a module and the parser that feeds it), for scripts that keep folds between runs (dev-route.mts,
// voidling-seed.mts). Cargo's dep-info for the binary (`parity.d`) names every input; those the caller's FORMULA
// matches, plus the pins, are hashed by relative path, so the same sources give the same digest in any checkout.
// Not the wiki data the binary embeds (it changes with every delta): each caller re-folds one kept piece on every
// run (its probe) and starts over when that differs.

import { readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { depInfoInputs, inputDigest, relativeInputs } from '../engineStamp.mjs'

/** The lock file and the toolchain: a new compiler or crate is a new formula. */
export const PINS = ['engine/Cargo.lock', 'engine/rust-toolchain.toml']

/** A path ending in `/` or a stem covers every input under or starting with it; a RegExp tests the whole path. */
export type FormulaPattern = string | RegExp

const matches = (f: string, p: FormulaPattern): boolean => (typeof p === 'string' ? f.startsWith(p) : p.test(f))

/** The digest; throws when the binary is older than one of the files (rebuild it first). */
export function engineFormula(parity: string, formula: readonly FormulaPattern[], pins: readonly string[] = PINS): string {
  const bin = resolve(parity)
  const root = resolve(dirname(bin), '..', '..', '..')
  const dep = join(dirname(bin), `${basename(bin, '.exe')}.d`)
  const listed = relativeInputs(root, depInfoInputs(readFileSync(dep, 'utf8')))
  const files = [...listed.filter((f) => formula.some((p) => matches(f, p))), ...pins]
  const built = statSync(bin).mtimeMs
  const newer = files.filter((f) => statSync(join(root, f), { throwIfNoEntry: false }) !== undefined && statSync(join(root, f)).mtimeMs > built)
  if (newer.length > 0) throw new Error(`${parity} is older than ${newer[0] ?? ''}: cargo build --release -p parity first`)
  return inputDigest(root, files, (p) => {
    try {
      return readFileSync(p)
    } catch {
      return null
    }
  })
}
