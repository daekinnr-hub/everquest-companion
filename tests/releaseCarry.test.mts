// scripts/community/releaseCarryLib.mts: when a green release gate carries across a change (the
// version, the What's new notes, docs) and when it does not. The owner's condition for starting the
// gate before the bump (2026-12-15): "as long as it doesn't miss something".

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { carryPlan, classifyChange, NOTES_FILE, versionSpecs } from '../scripts/community/releaseCarryLib.mjs'

const pkg = (version: string, extra = ''): string =>
  `{\n  "name": "everquest-companion-test",\n  "version": "${version}",\n  "main": "./out/main/index.js",\n  "dependencies": {\n    "conf": "^10.2.0"${extra}\n  }\n}\n`

const lock = (top: string, root: string, dep = '10.2.0'): string =>
  `{\n  "name": "everquest-companion-test",\n  "version": "${top}",\n  "lockfileVersion": 3,\n  "packages": {\n    "": {\n      "name": "everquest-companion-test",\n      "version": "${root}"\n    },\n    "node_modules/conf": {\n      "version": "${dep}"\n    }\n  }\n}\n`

const kindOf = (path: string, before: string | null, after: string | null): string => classifyChange({ path, before, after }).kind

test('a version bump in package.json carries, and says from what to what', () => {
  const c = classifyChange({ path: 'package.json', before: pkg('0.1.75'), after: pkg('0.1.76') })
  assert.equal(c.kind, 'version')
  assert.equal(c.from, '0.1.75')
  assert.equal(c.to, '0.1.76')
})

test('package-lock.json: the top version and packages[""].version carry; a dependency version does not', () => {
  assert.equal(kindOf('package-lock.json', lock('0.1.75', '0.1.75'), lock('0.1.76', '0.1.76')), 'version')
  // A dependency's own "version" line is a version line too: the JSON check is what refuses it.
  const dep = classifyChange({ path: 'package-lock.json', before: lock('0.1.75', '0.1.75'), after: lock('0.1.76', '0.1.76', '10.3.0') })
  assert.equal(dep.kind, 'other')
  assert.match(dep.why, /dependency/)
})

test('any other line in package.json refuses the carry, with or without the bump', () => {
  assert.equal(kindOf('package.json', pkg('0.1.75'), pkg('0.1.75', ',\n    "x": "1"')), 'other')
  const both = classifyChange({ path: 'package.json', before: pkg('0.1.75'), after: pkg('0.1.76').replace('^10.2.0', '^10.3.0') })
  assert.equal(both.kind, 'other')
  assert.match(both.why, /not a "version" line/)
  // Whitespace counts as a change: the check reads lines, not only the parsed JSON.
  assert.equal(kindOf('package.json', pkg('0.1.75'), pkg('0.1.76').replace('"main": ', '"main":  ')), 'other')
})

test('the version must stay a plain MAJOR.MINOR.PATCH of the same length', () => {
  assert.equal(kindOf('package.json', pkg('0.1.75'), pkg('0.1.76-beta')), 'other')
  const longer = classifyChange({ path: 'package.json', before: pkg('0.1.99'), after: pkg('0.1.100') })
  assert.equal(longer.kind, 'other')
  assert.match(longer.why, /length/)
})

test('a package file that is new or deleted refuses the carry', () => {
  assert.equal(kindOf('package.json', null, pkg('0.1.76')), 'other')
  assert.equal(kindOf('package-lock.json', lock('0.1.75', '0.1.75'), null), 'other')
})

test('the notes file and docs carry; code, tests, data, scripts and a markdown file under tests/ do not', () => {
  assert.equal(kindOf(NOTES_FILE, 'a', 'b'), 'notes')
  assert.equal(kindOf(NOTES_FILE, 'a', null), 'other')
  assert.equal(kindOf('docs/community/RELEASING.md', '', ''), 'docs')
  assert.equal(kindOf('docs/community/fork-workflow.svg', '', ''), 'docs')
  assert.equal(kindOf('README.md', '', ''), 'docs')
  assert.equal(kindOf('.claude/skills/community-release/SKILL.md', '', ''), 'docs')
  for (const p of [
    'src/shared/releaseNotes.ts',
    'src/main/updater.ts',
    'tests/e2e/whats-new.e2e.mts',
    'tests/fixtures/notes.md',
    'scripts/community/release-gate.sh',
    'electron-builder.yml',
    'src/main/data/items.json'
  ]) {
    assert.equal(kindOf(p, '', ''), 'other', p)
  }
})

test('the plan: carries only when every file carries; release_changed when the version or notes moved', () => {
  const bump = { path: 'package.json', before: pkg('0.1.75'), after: pkg('0.1.76') }
  const notes = { path: NOTES_FILE, before: 'a', after: 'b' }
  const doc = { path: 'docs/x.md', before: '', after: '' }
  const ok = carryPlan([bump, notes, doc])
  assert.equal(ok.carry, true)
  assert.equal(ok.releaseChanged, true)
  assert.equal(carryPlan([doc]).releaseChanged, false)
  const no = carryPlan([bump, notes, { path: 'src/main/index.ts', before: '', after: '' }])
  assert.equal(no.carry, false)
  assert.deepEqual(no.blocking.map((b) => b.path), ['src/main/index.ts'])
  assert.equal(carryPlan([]).carry, true)
})

test('versionSpecs follows helper imports and adds the named specs', () => {
  const files = new Map([
    ['chip.mts', "export const CHIP = '[data-testid=\"update-chip-quiet\"]'"],
    ['uses-chip.e2e.mts', "import { CHIP } from './chip.mjs'"],
    ['plain.e2e.mts', "import { x } from './other.mjs'"],
    ['other.mts', 'export const x = 1'],
    ['drawer.e2e.mts', "document.querySelector('.MuiDrawer-paper')"],
    ['whats-new.e2e.mts', '']
  ])
  assert.deepEqual(versionSpecs(files), ['drawer.e2e.mts', 'uses-chip.e2e.mts', 'whats-new.e2e.mts'])
})

test('on the real e2e folder: the version and notes specs are found, and they stay a small share', () => {
  const dir = join(import.meta.dirname, 'e2e')
  const files = new Map(readdirSync(dir).filter((f) => f.endsWith('.mts')).map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const))
  const specs = versionSpecs(files)
  for (const s of ['whats-new.e2e.mts', 'overview.e2e.mts', 'nav-rail.e2e.mts', 'auto-update-switch.e2e.mts', 'text-size.e2e.mts']) {
    assert.ok(specs.includes(s), `${s} shows the version or the notes`)
  }
  const all = [...files.keys()].filter((f) => f.endsWith('.e2e.mts')).length
  // A helper every spec imports that started to match would make every carry a full run.
  assert.ok(specs.length * 4 < all, `${String(specs.length)} of ${String(all)} specs`)
})
