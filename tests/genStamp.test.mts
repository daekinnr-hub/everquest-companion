// A generator is skipped only while every file it read and wrote, and its own source, hold the bytes its last run
// left; anything it did that a content stamp cannot vouch for (the network) keeps it running every time
// (scripts/sources/genStamp.ts). Temporary folders only.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runStamped, stampPath, stateOf } from '../scripts/sources/genStamp'

const GEN = `import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { upper } from './lib.mjs'
const names = readdirSync('parts').sort().join(',')
const child = spawnSync(process.execPath, ['child.mjs'], { encoding: 'utf8' }).stdout.trim()
writeFileSync('out.txt', upper(readFileSync('in.txt', 'utf8')) + '|' + names + '|' + child)
`

function tree(): string {
  const root = mkdtempSync(join(tmpdir(), 'gen-stamp-'))
  mkdirSync(join(root, 'parts'))
  writeFileSync(join(root, 'parts', 'a'), '')
  writeFileSync(join(root, 'gen.mjs'), GEN)
  writeFileSync(join(root, 'lib.mjs'), 'export const upper = (s) => s.toUpperCase()\n')
  writeFileSync(join(root, 'child.mjs'), "import { readFileSync } from 'node:fs'\nprocess.stdout.write(readFileSync('in2.txt', 'utf8'))\n")
  writeFileSync(join(root, 'in.txt'), 'abc')
  writeFileSync(join(root, 'in2.txt'), 'x')
  return root
}

function withStamps<T>(f: (root: string, run: () => ReturnType<typeof runStamped>) => T): T {
  const root = tree()
  const before = process.env.EQC_GEN_STAMP_DIR
  process.env.EQC_GEN_STAMP_DIR = join(root, '.stamps')
  try {
    return f(root, () => runStamped(root, { script: 'gen.mjs' }, () => undefined))
  } finally {
    if (before === undefined) delete process.env.EQC_GEN_STAMP_DIR
    else process.env.EQC_GEN_STAMP_DIR = before
    rmSync(root, { recursive: true, force: true })
  }
}

const out = (root: string): string => readFileSync(join(root, 'out.txt'), 'utf8')

test('skipped while nothing changed; run again for a changed input, output, folder, imported module or child input', () => {
  withStamps((root, run) => {
    assert.deepEqual([run().skipped, out(root)], [false, 'ABC|a|x'])
    assert.equal(run().skipped, true)
    const edits: [string, () => void, string][] = [
      ['an input', () => writeFileSync(join(root, 'in.txt'), 'abd'), 'ABD|a|x'],
      ['its output, by hand', () => writeFileSync(join(root, 'out.txt'), 'edited'), 'ABD|a|x'],
      ['a listed folder', () => writeFileSync(join(root, 'parts', 'b'), ''), 'ABD|a,b|x'],
      ['a module it imports', () => writeFileSync(join(root, 'lib.mjs'), 'export const upper = (s) => s.toLowerCase()\n'), 'abd|a,b|x'],
      ["a node child's input", () => writeFileSync(join(root, 'in2.txt'), 'y'), 'abd|a,b|y']
    ]
    for (const [what, edit, want] of edits) {
      edit()
      const r = run()
      assert.deepEqual([r.skipped, out(root)], [false, want], what)
      assert.equal(run().skipped, true, `${what}: stamped again`)
    }
  })
})

test('a run that touched the network, or failed, is never stamped', () => {
  withStamps((root, run) => {
    writeFileSync(join(root, 'gen.mjs'), `${GEN}\nimport { request } from 'node:http'\nrequest({ host: '127.0.0.1', port: 9 }).on('error', () => {}).destroy()\n`)
    assert.match(run().why, /not stamped: node:http request/)
    assert.equal(run().skipped, false)
    writeFileSync(join(root, 'gen.mjs'), `${GEN}\nprocess.exit(3)\n`)
    assert.deepEqual([run().status, run().skipped], [3, false])
  })
})

test('states and paths: absent, a file by its bytes, a folder by its names; paths kept relative to the root', () => {
  const root = tree()
  try {
    assert.equal(stateOf(join(root, 'nope'), false), '-')
    assert.equal(stateOf(join(root, 'parts'), false), 'd')
    const listed = stateOf(join(root, 'parts'), true)
    writeFileSync(join(root, 'parts', 'b'), '')
    assert.notEqual(stateOf(join(root, 'parts'), true), listed)
    assert.match(stateOf(join(root, 'in.txt'), false), /^f:[0-9a-f]{64}$/)
    assert.equal(stampPath(root, join(root, 'parts', 'a')), 'parts/a')
    assert.equal(stampPath(root, root), '.')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
