// The launcher clears the vite pre-bundle and the dev channel's Electron caches only when what they are built from
// changed since its last clear, or on -ClearCaches (scripts/community/devCaches.ps1, start_companion.ps1 step 6).
// Windows PowerShell on temporary folders; the launcher itself is never run here.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const MODULE = resolve('scripts/community/devCaches.ps1')

// Each step: an edit (PowerShell), then one call; the line is `<step>|<why it cleared, or empty>|<.vite still there>`.
const STEPS = `
$R = $args[0]; $D = $args[1]
. '${MODULE}'
function Fill { foreach ($d in "$R\\node_modules\\.vite", "$D\\Cache", "$D\\Code Cache") { New-Item -ItemType Directory -Force $d | Out-Null } }
function Step($name, [switch]$Force) { Fill; $res = Clear-DevCaches -Repo $R -DevData $D -Force:$Force; "$name|$res|$(Test-Path "$R\\node_modules\\.vite")|$(Test-Path "$D\\Code Cache")" }
New-Item -ItemType Directory -Force "$R\\node_modules\\electron" | Out-Null
Set-Content "$R\\package-lock.json" 'lock 1'
Set-Content "$R\\node_modules\\electron\\package.json" '{"version":"45.5.0"}'
Set-Content "$R\\electron.vite.config.ts" 'config 1'
Step first
Step same
Set-Content "$R\\package-lock.json" 'lock 2'; Step lock
Step same2
Set-Content "$R\\node_modules\\.package-lock.json" 'installed tree'; Step installed
Set-Content "$R\\node_modules\\electron\\package.json" '{"version":"45.6.0"}'; Step electron
Set-Content "$R\\electron.vite.config.ts" 'config 2'; Step config
Set-Content "$R\\vite.config.mts" 'a new config'; Step newconfig
Step forced -Force
Step same3
`

test('cleared on a first launch, a changed lock file, installed tree, Electron or vite config, and -ClearCaches; kept otherwise', { skip: process.platform !== 'win32' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'dev-caches-'))
  try {
    const repo = join(root, 'repo')
    const data = join(root, 'data')
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `& { ${STEPS} } '${repo}' '${data}'`], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const lines = r.stdout.split(/\r?\n/).filter((l) => l.includes('|'))
    const changed = 'the lock file, a vite config or Electron changed'
    assert.deepEqual(lines, [
      'first|no stamp|False|False',
      'same||True|True',
      `lock|${changed}|False|False`,
      'same2||True|True',
      `installed|${changed}|False|False`,
      `electron|${changed}|False|False`,
      `config|${changed}|False|False`,
      `newconfig|${changed}|False|False`,
      'forced|-ClearCaches|False|False',
      'same3||True|True'
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
