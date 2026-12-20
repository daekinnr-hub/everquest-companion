// ============================================================================
// enginePackaging.test.mts — the shipped engine's ADDRESS and its SIGNATURE (JOS-473, phase 3).
// ============================================================================
//
// Two facts live in two files that cannot see each other, and both fail SILENTLY when they drift:
//
//   1. WHERE THE BINARY LANDS. `electron-builder.yml` decides; `engineBinaryCandidates`
//      (src/main/dataServer/engineProtocol.ts) probes. A `to:` renamed on one side produces a
//      packaged app that logs "engine binary not found" and runs on without it — which is the
//      ORDINARY, expected state for every build before this one, so nobody would read it as a
//      regression. This suite composes the config's destination and requires it to BE the
//      resolver's first packaged candidate, rather than restating a string a reader would have to
//      diff by eye.
//
//   2. WHETHER IT IS SIGNED. Ruling 16 (docs/plans/data-server.md): a shipped Rust engine is
//      acceptable and "joins the code-signing set like any shipped executable". Nothing in this
//      repo signs it explicitly — app-builder-lib does, but only under conditions our config has
//      to keep holding. Measured in app-builder-lib 26:
//
//        * `fileMatcher.copyFiles` hands the sign transformer to the DIRECTORY branch only. A
//          matcher whose `from` is a single FILE is copied by `copyOrLinkFile`, which has never
//          heard of signing. That one-word difference between two configs that both "work" is the
//          entire reason this suite exists.
//        * `WinPackager.createTransformerForExtraFiles` returns null wholesale when
//          `signAndEditExecutable` or `signExecutable` is false, and otherwise signs a copied file
//          when `shouldSignFile` says so — `.exe` by default; `signExts` ADDS suffixes to that, and
//          only a `!` entry can take one away (26.18 reads the positives first, then the negatives,
//          then falls back to `.exe`), which could drop the engine while the installer still signs.
//        * `windowsSignToolManager.signFile` invokes the custom `sign` hook when one is
//          configured, cert or no cert, which is what makes `scripts/azure-sign.cjs` the single
//          door every signed file in this product goes through.
//
//      So the test asserts the PRECONDITIONS, in the config, with the code path that reads each
//      one named beside it. It cannot prove a signature exists (that needs the AZURE_* secrets and
//      therefore CI), and it does not pretend to: what it prevents is the config quietly ceasing
//      to ask.
//
//      SIGNING IS SWITCHED BY THE SECRETS, NOT THE CONFIG (since 2026-12-05). The config asks for
//      every signature, the app exe, the engine, elevate.exe and the DLLs included, and the hook
//      signs only when the AZURE_* values are set: the release workflow once the owner adds the
//      secrets, never a local build. From 2026-11-27 to 2026-12-05 this half pinned the opposite,
//      signing turned off in the config. What stays pinned: no publisher name (phase 1, so no
//      update is refused over a signature), nothing in the config keeps the engine out of the set,
//      the hook does nothing without the values, and the release workflow checks what it signed.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ENGINE_BIN_NAME,
  engineBinaryCandidates
} from '../src/main/dataServer/engineProtocol'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Read a config as LF-normalized text. A line ending is not a configuration change — JOS-458's
 *  fixup learned that the hard way when a CRLF checkout reddened a byte-counting gate — and every
 *  pattern below is about structure, so the separator must not be part of the question. */
function config(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const builderYml = config('electron-builder.yml')
const packageJson = config('package.json')
/** The fork's one packaging workflow: the job that builds and publishes every installer. */
const releaseWorkflow = config('.github', 'workflows', 'community-release.yml')

/** The `- name:` steps of the release workflow, each step's text after its `- name: `. */
function releaseSteps(): string[] {
  return releaseWorkflow.split(/^ {6}- name: /m).slice(1)
}

/** The version `release/<version>/` is named after. Read rather than hardcoded: CI stamps it from
 *  the tag, so a literal here would only ever be right on a dev machine. */
function version(): string {
  return (JSON.parse(packageJson) as { version: string }).version
}

/**
 * The `- …` entries of one top-level list in electron-builder.yml, comments and blank lines
 * dropped. A block ends at the first line that starts in column 0, which is what keeps `files:`
 * from reading the annotation of whatever follows it as its own.
 */
function listEntries(key: string): string[] {
  const lines = builderYml.split('\n')
  const start = lines.indexOf(`${key}:`)
  assert.notEqual(start, -1, `electron-builder.yml has no top-level ${key}`)
  const out: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break
    const entry = /^\s+- (.*)$/.exec(line)
    if (entry) out.push(entry[1])
  }
  return out
}

/** The one `extraResources` matcher, as the three fields that decide everything below. */
function engineMatcher(): { from: string; to: string; filter: string } {
  const block = /extraResources:\n\s*- from: (\S+)\n\s*to: (\S+)\n\s*filter:\n\s*- (\S+)\n/.exec(builderYml)
  assert.ok(block, 'electron-builder.yml must ship the engine via an extraResources matcher')
  return { from: block[1], to: block[2], filter: block[3] }
}

// =========================================================================================
// 1. the address
// =========================================================================================

test('THE SHIPPED PATH IS THE PROBED PATH — composed, not restated', () => {
  const { to, filter } = engineMatcher()
  // `to` is relative to the packaged `resources/` directory (extraResources' base), so the file's
  // packaged address is exactly this. `resourcesPath` is a stand-in: what is being compared is the
  // SHAPE below the resources root, which is the half the two files have to agree on.
  const shipped = `RES/${to}/${filter}`
  const [firstPackagedCandidate] = engineBinaryCandidates({
    appPath: '',
    resourcesPath: 'RES'
  })
  assert.equal(
    shipped,
    firstPackagedCandidate,
    'electron-builder must put the engine where engineBinaryCandidates looks FIRST among the ' +
      'packaged candidates — a mismatch here is a packaged app that silently runs with no engine'
  )
  // …and the name is the resolver's own constant rather than a second spelling of it.
  assert.equal(filter, ENGINE_BIN_NAME)
})

test('the binary comes out of cargo`s RELEASE directory, and only the binary does', () => {
  const { from, filter } = engineMatcher()
  assert.equal(from, 'engine/target/release')
  // The filter is load-bearing for SIZE, not just tidiness: `engine/target/release` also holds
  // deps/, build/, incremental/ and a 1.6 MB .pdb. `createFilter` prunes a non-matching directory
  // before walking into it, so the copy visits one file.
  assert.equal(filter, 'engined.exe')
})

test('the engine is NOT in `files`, and therefore needs no asarUnpack entry', () => {
  // extraResources land beside the asar, never inside it — which is the only arrangement a native
  // executable can be launched from. The `files` allowlist names `resources/wiki-images/**` and
  // nothing else under resources/, so there is nothing to unpack and no second address to keep.
  // ENTRIES ONLY, never the comments around them: this file's comments are essays that mention
  // engines, DLLs and asars constantly (an antivirus engine, `speech:say`'s
  // 'engine-not-installed'), so a substring search over the whole block answers about prose.
  const files = listEntries('files')
  assert.ok(files.length > 0, 'electron-builder.yml must keep its files allowlist')
  assert.equal(
    files.some((entry) => entry.includes('engine')),
    false,
    'the engine must not enter the asar'
  )
  assert.equal(
    listEntries('asarUnpack').some((entry) => entry.includes('engine')),
    false
  )
})

// =========================================================================================
// 2. the signature — the preconditions, each beside the code path that reads it
// =========================================================================================

test('THE MATCHER IS A DIRECTORY — a file `from` would ship an UNSIGNED engine and say nothing', () => {
  const { from } = engineMatcher()
  // `fileMatcher.copyFiles`: `fromStat.isFile()` → `copyOrLinkFile`, transformer never consulted.
  // Only the directory branch reaches `copyDir(..., { transformer })`. Both configs produce a
  // working app; exactly one produces a signed one.
  assert.equal(
    from.endsWith(ENGINE_BIN_NAME),
    false,
    'extraResources `from` must be a DIRECTORY (with a filter) or the sign transformer is skipped'
  )
})

/** Whether the Windows build signs the executables it copies. `createTransformerForExtraFiles`
 *  returns null (copy unsigned) when either flag is false, and the exe is signed or not with it. */
function signingOff(): boolean {
  return /^\s+signAndEditExecutable: false$/m.test(builderYml) || /^\s+signExecutable: false$/m.test(builderYml)
}

/** The `- …` entries of a list nested under `win`, e.g. `signExts`, or [] when the key is absent. */
function nestedList(key: string): string[] {
  const block = new RegExp(`^\\s+${key}:\\n((?:\\s+- .*\\n)+)`, 'm').exec(builderYml)
  return block ? block[1].split('\n').map((line) => line.trim().replace(/^- /, '')).filter(Boolean) : []
}

test('THE CONFIG ASKS FOR EVERY SIGNATURE, once each, with no publisher name to reject an update', () => {
  // `signAndEditExecutable: false` (or `signExecutable: false`) leaves the app exe, the engine and
  // elevate.exe out, and a release signed that way still meets Smart App Control.
  assert.equal(signingOff(), false, 'win.signAndEditExecutable / signExecutable false would ship the app exe and engine unsigned')
  // The hook is the only signer: `windowsSignToolManager.signFile` calls it for every file, cert or
  // no cert, and it is a file in the repo (a dangling path would fail the first signed build).
  const hook = /^\s+sign: (\S+)$/m.exec(builderYml)
  assert.ok(hook, 'win.signtoolOptions.sign must name the hook')
  assert.equal(hook[1], 'scripts/azure-sign.cjs')
  assert.ok(existsSync(join(ROOT, hook[1])), `the sign hook ${hook[1]} must exist`)
  assert.equal(/^\s+azureSignOptions:/m.test(builderYml), false, 'azureSignOptions would replace the hook')
  // The default [sha1, sha256] calls the hook twice per file and spends two signatures on one.
  assert.deepEqual(nestedList('signingHashAlgorithms'), ['sha256'])
  // Phase 1 (docs/community/plans/2026-12-05-code-signing.md): with a `publisherName` the installed
  // app refuses any update not signed by that name, so an unsigned release, or the end of signing,
  // would strand every install without a word. tests/communityIdentity.test.mts refuses it in the
  // built app-update.yml; this is the source.
  assert.equal(/^\s*publisherName:/m.test(builderYml), false, 'phase 1 names no publisher')
})

test('the signed set covers every shipped executable, the engine and the DLLs included', () => {
  // `signExts` ADDS to the `.exe` default; only a `!` entry takes something away.
  const exts = nestedList('signExts')
  assert.deepEqual(exts.filter((ext) => ext.startsWith('!')), [], 'a negative signExts entry could drop an exe')
  // Smart App Control checks every DLL a program loads: Electron's DLLs and koffi's binding.
  for (const ext of ['.dll', '.node']) assert.ok(exts.includes(ext), `signExts must include ${ext}`)
  // …and the engine has to be the extension `shouldSignFile` recognises, shipped as an extra
  // resource (the directory shape is pinned above), which is what reaches the sign transformer.
  assert.match(engineMatcher().filter, /\.exe$/)
})

test('THE HOOK DOES NOTHING without the AZURE_* values, so a local build stays unsigned', async () => {
  // With the values it would spawn pwsh on this path and throw (no such file, no module); without
  // them it must return before that. GitHub passes '' for a secret that does not exist.
  const require = createRequire(import.meta.url)
  const hook = require('../scripts/azure-sign.cjs') as { default: (c: { path: string }) => Promise<void> }
  const saved = process.env.AZURE_SIGNING_ENDPOINT
  try {
    for (const value of [undefined, '']) {
      if (value === undefined) delete process.env.AZURE_SIGNING_ENDPOINT
      else process.env.AZURE_SIGNING_ENDPOINT = value
      assert.equal(await hook.default({ path: join(ROOT, 'no-such-dir', 'unsigned.exe') }), undefined)
    }
  } finally {
    if (saved === undefined) delete process.env.AZURE_SIGNING_ENDPOINT
    else process.env.AZURE_SIGNING_ENDPOINT = saved
  }
})

test('THE RELEASE WORKFLOW hands the secrets to the build alone, then checks what it signed', () => {
  const steps = releaseSteps()
  const stepNamed = (prefix: string): string => {
    const found = steps.filter((step) => step.startsWith(prefix))
    assert.equal(found.length, 1, `community-release.yml needs exactly one step named "${prefix}…"`)
    return found[0]
  }
  const build = stepNamed('Build the installer')
  const names = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_SIGNING_ENDPOINT', 'AZURE_SIGNING_ACCOUNT', 'AZURE_SIGNING_PROFILE']
  for (const name of names) {
    assert.ok(build.includes(`${name}: \${{ secrets.${name} }}`), `the build step must receive ${name}`)
    for (const step of steps.filter((s) => s !== build)) {
      assert.equal(step.includes(`secrets.${name} }}`), false, `only the build step may hold ${name}`)
    }
  }
  const check = stepNamed('Check the signatures')
  assert.match(check, /scripts\/community\/verify-signatures\.ps1/)
  assert.ok(existsSync(join(ROOT, 'scripts', 'community', 'verify-signatures.ps1')))
  // In this order: build, check, publish. A check after the publish would check a public release.
  const order = ['Build the installer', 'Check the signatures', 'Publish the release'].map((prefix) =>
    steps.findIndex((step) => step.startsWith(prefix))
  )
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'build, then check, then publish')
})

// =========================================================================================
// 3. the binary exists by the time electron-builder looks for it
// =========================================================================================

test('BOTH dist scripts build the engine BEFORE packaging', () => {
  // A missing extraResources source is a WARNING in electron-builder ("file source doesn't exist")
  // and the installer is produced anyway — so ORDER is the whole guarantee. `npm run build:engine`
  // additionally asserts cargo actually left a binary behind (scripts/build-engine.mts).
  const scripts = JSON.parse(packageJson) as { scripts: Record<string, string> }
  assert.match(scripts.scripts['build:engine'], /build-engine\.mts/)
  for (const name of ['dist', 'dist:dir']) {
    const script = scripts.scripts[name]
    assert.ok(script.includes('build:engine'), `${name} must build the engine`)
    assert.ok(
      script.indexOf('build:engine') < script.indexOf('electron-builder'),
      `${name} must build the engine BEFORE electron-builder copies it`
    )
  }
})

test('ROUND TRIP: the resolver finds the engine in a real dist:dir output', (t) => {
  // SKIPS WITHOUT A BUILD, `symbolicate.test.mts`'s pattern and its reason: `release/` is
  // gitignored and CI runs this suite before it packages, so a test that demanded the artifact
  // would be one nobody could keep green. When the artifact IS there, this is the only assertion
  // in the file that checks a real packaged tree rather than a config — the two halves of the
  // question ("does the config say the right path" and "is a binary actually at it") answered by
  // the code that will ask it at runtime.
  const unpacked = join(ROOT, 'release', version(), 'win-unpacked')
  if (!existsSync(join(unpacked, 'resources', 'engine', ENGINE_BIN_NAME))) {
    t.skip('no dist:dir output — run `npm run dist:dir`')
    return
  }
  // What Electron hands `resolveEngineBinary` in a packaged app: the asar as appPath, the
  // resources directory as resourcesPath.
  const candidates = engineBinaryCandidates({
    appPath: join(unpacked, 'resources', 'app.asar'),
    resourcesPath: join(unpacked, 'resources'),
    cwd: unpacked
  })
  const found = candidates.find((path) => existsSync(path))
  // The resolver joins with `/` and leaves the caller's separators alone, so this is the exact
  // string it produces — spelled the same way here rather than normalized, because normalizing
  // would hide a resolver that had started rewriting paths.
  assert.equal(
    found,
    `${join(unpacked, 'resources')}/engine/${ENGINE_BIN_NAME}`,
    `the first candidate that exists must be the shipped engine; looked in ${candidates.join(', ')}`
  )
})

test('the release workflow builds the engine BEFORE it packages the installer', () => {
  // community-release.yml packages with `npx electron-builder` directly, not through `dist`, so
  // the test above does not cover it: its own step must build the release engine first, or the
  // installer ships without engined.exe and electron-builder only warns.
  const steps = releaseSteps()
  const engine = steps.findIndex((step) => step.startsWith('Build the engine (release)\n'))
  const installer = steps.findIndex((step) => step.startsWith('Build the installer'))
  assert.equal(
    steps.filter((step) => step.startsWith('Build the engine (release)\n')).length,
    1,
    'the release job needs exactly one release engine build'
  )
  assert.match(steps[engine], /npm run build:engine/)
  assert.ok(installer >= 0, 'community-release.yml needs its "Build the installer" step')
  assert.match(steps[installer], /electron-builder/)
  assert.ok(engine < installer, 'the engine is built BEFORE electron-builder copies it')
})
