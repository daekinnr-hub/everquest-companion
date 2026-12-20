// gen-stamped.mts — run an offline generator, or skip it when nothing it reads or writes has changed since its
// last run (scripts/sources/genStamp.ts says how that is proved). Used by scripts/community/wiki-delta.sh.
//
//   npx tsx scripts/gen-stamped.mts [--force] [--node=<flag>]... <script> [args...]
//
// `--node=--expose-gc` passes a node flag to the script. Exit code: the script's (0 when skipped).
// EQC_GEN_STAMPS=off runs every script whatever its stamp says.

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runStamped } from './sources/genStamp'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const node: string[] = []
let force = false
while (argv.length > 0 && argv[0].startsWith('--')) {
  const a = argv.shift() ?? ''
  if (a === '--force') force = true
  else if (a.startsWith('--node=')) node.push(a.slice('--node='.length))
  else throw new Error(`unknown flag ${a}`)
}
const script = argv.shift()
if (script === undefined) throw new Error('usage: gen-stamped.mts [--force] [--node=<flag>]... <script> [args...]')
process.exitCode = runStamped(ROOT, { script, args: argv, node, force }).status
