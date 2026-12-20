// The voice runtime pack: the natural voice's engine as a download (2026-11-27).
//
// No Electron, no network, no onnxruntime, so this file never skips. It pins the chain from
// "this tree's node_modules" to "a packaged build loads its engine from userData":
//
//   1. THE PACK BUILDER (scripts/community/voicePackLib.mts) — a zip whose bytes depend only on
//      its inputs, readable by the app's own reader, and never Microsoft's VC++ runtime (owner,
//      2026-11-28: that is fetched from Microsoft, tests/speechVcRuntime.test.mts).
//   2. THE UNPACK (src/main/speech/runtimePack.ts) — atomic, marker last, entry names checked
//      before they touch a path, old pack versions removed.
//   3. PROVISIONING WITH A PACK — the pack rides the model download, is unpacked before 'done',
//      and a player who already has the model fetches the pack alone.
//   4. THE ENGINE'S ANSWER while only the pack is missing — 'engine-not-installed', and main is
//      asked to fetch it.
//   5. THE PINS — the pack and the model on the fork's releases, versions that match package.json,
//      and the voice tags kept out of every workflow's tag trigger (community-* only).
//
// Stand-ins are kilobytes throughout, for the reason the model download's `assets` seam exists:
// no test can produce bytes that hash to the real pinned digests.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSpeechEngine } from '../src/main/speech/engine'
import {
  KOKORO_ASSETS,
  KOKORO_RELEASE_TAG,
  VC_RUNTIME_FILES,
  VOICE_RUNTIME_ENTRIES,
  VOICE_RUNTIME_PACK,
  VOICE_RUNTIME_TAG,
  VOICE_RUNTIME_VERSIONS
} from '../src/main/speech/pinned'
import {
  assetPath,
  isKokoroInstalled,
  kokoroDir,
  kokoroInstallState,
  kokoroMissingBytes,
  listKokoroVoices,
  provisionKokoro
} from '../src/main/speech/provision'
import {
  VOICE_RUNTIME_MARKER,
  findModulesRoot,
  isSafeEntryName,
  isVoiceRuntimeInstalled,
  isVoiceRuntimeReady,
  unpackVoiceRuntime,
  voiceRuntimeBase,
  voiceRuntimeDir,
  voiceRuntimeRoot
} from '../src/main/speech/runtimePack'
import { readZipEntries, readZipEntryBytes } from '../src/main/speech/zipRead'
import { collectRuntimeFiles, packEntries, thirdPartyNotices, writeZip } from '../scripts/community/voicePackLib.mts'
import type { PinnedAsset } from '../src/main/speech/pinned'
import type { PackEntry } from '../scripts/community/voicePackLib.mts'
import type { SpeechInstallProgress } from '../src/shared/alertTypes'

const ROOT = join(import.meta.dirname, '..')

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'eqc-vrt-'))
}

const pin = (name: string, url: string, body: Buffer): PinnedAsset => ({
  name,
  url,
  sha256: createHash('sha256').update(body).digest('hex'),
  bytes: body.length
})

/** The three files the unpack insists a pack carries, plus one more. */
const PACK_FILES: PackEntry[] = [
  { name: `${VOICE_RUNTIME_ENTRIES.onnxruntime}/package.json`, data: Buffer.from('{"main":"dist/index.js"}') },
  { name: `${VOICE_RUNTIME_ENTRIES.onnxruntime}/dist/index.js`, data: Buffer.from('module.exports = 1\n'.repeat(40)) },
  { name: `${VOICE_RUNTIME_ENTRIES.bindingDir}/onnxruntime_binding.node`, data: Buffer.from('pretend native module') },
  { name: VOICE_RUNTIME_ENTRIES.phonemizer, data: Buffer.from('exports.phonemize = () => []\n') }
]

const PACK_BYTES = writeZip(PACK_FILES)
const FAKE_PACK = pin(
  'voice-runtime-ortX-phY-win-x64.zip',
  'https://github.com/kaltinril/everquest-companion/releases/download/voice-runtime-ortX-phY/voice-runtime-ortX-phY-win-x64.zip',
  PACK_BYTES
)

// ---------------------------------------------------------------- 1. the pack builder

test('the writer makes a zip the app reader takes back byte-exact, sorted by name', () => {
  const files: PackEntry[] = [
    { name: 'b/deflates.txt', data: Buffer.from('x'.repeat(5000)) },
    { name: 'a/stored.bin', data: Buffer.from([1, 2, 3]) }
  ]
  const zip = writeZip(files)
  const entries = readZipEntries(zip)
  assert.ok(entries)
  assert.deepEqual(entries.map((e) => e.name), ['a/stored.bin', 'b/deflates.txt'])
  // Three bytes do not deflate smaller, so they are stored; 5000 x's do.
  assert.deepEqual(entries.map((e) => e.method), [0, 8])
  assert.deepEqual(readZipEntryBytes(zip, entries[0]), Buffer.from([1, 2, 3]))
  assert.deepEqual(readZipEntryBytes(zip, entries[1]), Buffer.from('x'.repeat(5000)))
})

test('the writer is reproducible: same files in any order give the same bytes', () => {
  // The pack's sha256 is pinned in the app; a rebuild from the same node_modules must match it.
  const a = writeZip(PACK_FILES)
  const b = writeZip([...PACK_FILES].reverse())
  assert.deepEqual(a, b)
  assert.throws(() => writeZip([PACK_FILES[0], PACK_FILES[0]]), /duplicate/)
})

test('the pack never carries the Visual C++ runtime: those DLLs come from Microsoft', () => {
  // Owner, 2026-11-28: redistributing them is reserved to licensed Visual Studio users, so the
  // fork's releases never host them; vcRuntime.ts fetches them from Microsoft on the PC that needs
  // them. Read from this tree's real node_modules, exactly what `npm run voice:pack` packs.
  const nodeModules = join(ROOT, 'node_modules')
  const names = packEntries(collectRuntimeFiles(nodeModules), thirdPartyNotices(nodeModules)).map((e) => e.name)
  assert.ok(names.includes(`${VOICE_RUNTIME_ENTRIES.bindingDir}/onnxruntime_binding.node`))
  assert.ok(names.includes(VOICE_RUNTIME_ENTRIES.phonemizer))
  const vcNames = new Set(VC_RUNTIME_FILES.map((f) => f.name.toLowerCase()))
  const hosted = names.filter((n) => vcNames.has(n.split('/').at(-1)?.toLowerCase() ?? '') || /vcruntime|msvcp/i.test(n))
  assert.deepEqual(hosted, [])
  assert.ok(!names.some((n) => n.endsWith('dxcompiler.dll')), 'the WebGPU shader compiler stays out too')
})

// ---------------------------------------------------------------- 2. the unpack

test('entry names are plain relative paths or they are refused', () => {
  assert.ok(isSafeEntryName('node_modules/onnxruntime-node/package.json'))
  assert.ok(isSafeEntryName('THIRD_PARTY_NOTICES.txt'))
  for (const bad of ['../evil.dll', 'a/../../evil.dll', '/abs/path', 'C:/windows/x.dll', 'a\\b.dll', 'a//b', './a', 'a/./b', '']) {
    assert.ok(!isSafeEntryName(bad), bad)
  }
})

test('a verified pack unpacks atomically into its own folder, marker last', async () => {
  const root = tempRoot()
  const zip = join(root, FAKE_PACK.name)
  writeFileSync(zip, PACK_BYTES)
  assert.ok(!isVoiceRuntimeInstalled(root, FAKE_PACK))
  assert.equal(await unpackVoiceRuntime(zip, root, FAKE_PACK), null)
  const dir = voiceRuntimeDir(root, FAKE_PACK)
  assert.equal(dir, join(voiceRuntimeBase(root), 'voice-runtime-ortX-phY-win-x64'))
  assert.ok(isVoiceRuntimeInstalled(root, FAKE_PACK))
  assert.deepEqual(readFileSync(join(dir, ...VOICE_RUNTIME_ENTRIES.phonemizer.split('/'))), PACK_FILES[3].data)
  const marker = JSON.parse(readFileSync(join(dir, VOICE_RUNTIME_MARKER), 'utf8')) as { sha256: string }
  assert.equal(marker.sha256, FAKE_PACK.sha256)
  // Nothing but the one folder: the temp folder was renamed, not copied.
  assert.deepEqual(readdirSync(voiceRuntimeBase(root)), ['voice-runtime-ortX-phY-win-x64'])
})

test('an entry that would escape the folder writes nothing at all', async () => {
  const root = tempRoot()
  const evil = writeZip([...PACK_FILES, { name: '../escaped.dll', data: Buffer.from('x') }])
  const evilPack = pin('voice-runtime-evil-win-x64.zip', 'https://example.invalid/x.zip', evil)
  const zip = join(root, evilPack.name)
  writeFileSync(zip, evil)
  const error = await unpackVoiceRuntime(zip, root, evilPack)
  assert.ok(error?.includes('outside its folder'), String(error))
  assert.ok(!isVoiceRuntimeInstalled(root, evilPack))
  assert.ok(!existsSync(join(voiceRuntimeBase(root), '..', 'escaped.dll')))
  assert.ok(!existsSync(voiceRuntimeBase(root)), 'not even the runtime folder was created')
})

test('a pack without what the worker requires is refused before anything lands', async () => {
  const root = tempRoot()
  const thin = writeZip(PACK_FILES.filter((f) => f.name !== VOICE_RUNTIME_ENTRIES.phonemizer))
  const thinPack = pin('voice-runtime-thin-win-x64.zip', 'https://example.invalid/x.zip', thin)
  writeFileSync(join(root, thinPack.name), thin)
  const error = await unpackVoiceRuntime(join(root, thinPack.name), root, thinPack)
  assert.ok(error?.includes('phonemizer'), String(error))
  assert.ok(!isVoiceRuntimeInstalled(root, thinPack))
})

test('a new pack version removes the old ones and any half-unpacked leftovers', async () => {
  const root = tempRoot()
  mkdirSync(join(voiceRuntimeBase(root), 'voice-runtime-ort1.0-ph1.0-win-x64'), { recursive: true })
  writeFileSync(join(voiceRuntimeBase(root), 'voice-runtime-ort1.0-ph1.0-win-x64', VOICE_RUNTIME_MARKER), '{}')
  mkdirSync(join(voiceRuntimeBase(root), 'voice-runtime-ortX-phY-win-x64.tmp-1-abc'), { recursive: true })
  writeFileSync(join(root, FAKE_PACK.name), PACK_BYTES)
  assert.equal(await unpackVoiceRuntime(join(root, FAKE_PACK.name), root, FAKE_PACK), null)
  assert.deepEqual(readdirSync(voiceRuntimeBase(root)), ['voice-runtime-ortX-phY-win-x64'])
})

test('a checkout loads from node_modules and needs no pack; a packaged build needs its pack', () => {
  const root = tempRoot()
  const modules = { kind: 'modules', root: 'C:/checkout' } as const
  const packed = { kind: 'pack', pack: FAKE_PACK } as const
  assert.ok(isVoiceRuntimeReady(root, modules))
  assert.equal(voiceRuntimeRoot(root, modules), 'C:/checkout')
  assert.ok(!isVoiceRuntimeReady(root, packed))
  assert.equal(voiceRuntimeRoot(root, packed), voiceRuntimeDir(root, FAKE_PACK))
})

test('the checkout root is the first candidate that really holds onnxruntime-node', () => {
  const has = new Set([join('C:/b', 'node_modules/onnxruntime-node', 'package.json')])
  assert.equal(findModulesRoot(['C:/a', 'C:/b'], (p) => has.has(p)), 'C:/b')
  assert.equal(findModulesRoot(['C:/a'], (p) => has.has(p)), null)
  // This checkout is one.
  assert.equal(findModulesRoot([ROOT]), ROOT)
})

// ---------------------------------------------------------------- 3. provisioning with a pack

const BODY_A = Buffer.from('model bytes '.repeat(300))
const BODY_B = Buffer.from('voice bytes '.repeat(200))
const FAKE_MODELS = [
  pin('model.onnx', 'https://github.com/x/y/releases/download/voice-model-v1.0/model.onnx', BODY_A),
  pin('voices.bin', 'https://github.com/x/y/releases/download/voice-model-v1.0/voices.bin', BODY_B)
]

function fakeFetch(log: string[]): typeof fetch {
  const bodies = new Map([
    [FAKE_MODELS[0].url, BODY_A],
    [FAKE_MODELS[1].url, BODY_B],
    [FAKE_PACK.url, PACK_BYTES]
  ])
  return ((url: string): Promise<Response> => {
    log.push(url)
    const body = bodies.get(url)
    if (!body) return Promise.resolve(new Response(null, { status: 404 }))
    return Promise.resolve(new Response(new Uint8Array(body), { status: 200 }))
  }) as unknown as typeof fetch
}

test('the pack rides the model download, is unpacked before done, and its zip is deleted', async () => {
  const root = tempRoot()
  const log: string[] = []
  const phases: SpeechInstallProgress[] = []
  let unpackedAt = -1
  const result = await provisionKokoro({
    userData: root,
    assets: FAKE_MODELS,
    runtimePack: FAKE_PACK,
    fetchImpl: fakeFetch(log),
    sleep: () => Promise.resolve(),
    onProgress: (p) => phases.push(p),
    onRuntimeInstalled: () => {
      unpackedAt = phases.length
    }
  })
  assert.deepEqual(result, { ok: true })
  assert.deepEqual(log, [FAKE_MODELS[0].url, FAKE_MODELS[1].url, FAKE_PACK.url], 'one request each, in order')
  assert.ok(isVoiceRuntimeInstalled(root, FAKE_PACK))
  assert.ok(!existsSync(join(kokoroDir(root), FAKE_PACK.name)), 'the zip is gone once unpacked')
  // 'done' comes AFTER the unpack: the panel re-reads the voice list on 'done'.
  assert.ok(unpackedAt >= 0)
  assert.equal(phases.at(-1)?.phase, 'done')
  assert.equal(phases.findIndex((p) => p.phase === 'done'), phases.length - 1)
  assert.ok(unpackedAt < phases.length)
  assert.ok(phases.every((p) => p.total === BODY_A.length + BODY_B.length + PACK_BYTES.length))
})

test('a player who already has the model fetches the pack alone, and the size says so', async () => {
  const root = tempRoot()
  const location = { kind: 'pack', pack: FAKE_PACK } as const
  // The model, as a player who downloaded before 2026-11-27 has it (the REAL pinned names/lengths,
  // because `kokoroInstallState` reads the real pins).
  mkdirSync(kokoroDir(root), { recursive: true })
  for (const a of KOKORO_ASSETS) writeFileSync(assetPath(root, a), Buffer.alloc(a.bytes))
  assert.equal(kokoroInstallState(root, location), 'no-runtime')
  assert.equal(kokoroMissingBytes(root, location), FAKE_PACK.bytes)
  assert.deepEqual(await listKokoroVoices(root, location), [], 'no voice is offered that cannot play')

  const log: string[] = []
  // `assets: []` stands in for "every model file already verified" (the real ones would be hashed).
  const result = await provisionKokoro({
    userData: root,
    assets: [],
    runtimePack: FAKE_PACK,
    fetchImpl: fakeFetch(log),
    sleep: () => Promise.resolve()
  })
  assert.deepEqual(result, { ok: true })
  assert.deepEqual(log, [FAKE_PACK.url])
  assert.equal(kokoroInstallState(root, location), 'ready')
  assert.ok(isKokoroInstalled(root, location))
  assert.equal(kokoroMissingBytes(root, location), 0)

  // Installed: a second run asks nothing of the network for the pack.
  const again: string[] = []
  await provisionKokoro({ userData: root, assets: [], runtimePack: FAKE_PACK, fetchImpl: fakeFetch(again), sleep: () => Promise.resolve() })
  assert.deepEqual(again, [])
})

test('a pack that does not unpack fails the run with its reason, and never reports done', async () => {
  const root = tempRoot()
  const broken = Buffer.from('this is not a zip, but its digest is pinned')
  const brokenPack = pin(FAKE_PACK.name, FAKE_PACK.url, broken)
  const phases: SpeechInstallProgress[] = []
  const fetchBroken = ((url: string): Promise<Response> =>
    Promise.resolve(
      url === brokenPack.url ? new Response(new Uint8Array(broken), { status: 200 }) : new Response(null, { status: 404 })
    )) as unknown as typeof fetch
  const result = await provisionKokoro({
    userData: root,
    assets: [],
    runtimePack: brokenPack,
    fetchImpl: fetchBroken,
    sleep: () => Promise.resolve(),
    onProgress: (p) => phases.push(p)
  })
  assert.equal(result.ok, false)
  assert.ok(result.message?.includes('not a readable archive'), String(result.message))
  assert.ok(!phases.some((p) => p.phase === 'done'))
  assert.equal(phases.at(-1)?.phase, 'failed')
  assert.ok(!isVoiceRuntimeInstalled(root, brokenPack))
})

test('a checkout fetches no pack: the size is the model alone', () => {
  const root = tempRoot()
  const modules = { kind: 'modules', root: ROOT } as const
  assert.equal(kokoroMissingBytes(root, modules), KOKORO_ASSETS[0].bytes + KOKORO_ASSETS[1].bytes)
  assert.equal(
    kokoroMissingBytes(root, { kind: 'pack', pack: VOICE_RUNTIME_PACK }),
    KOKORO_ASSETS[0].bytes + KOKORO_ASSETS[1].bytes + VOICE_RUNTIME_PACK.bytes
  )
})

// ---------------------------------------------------------------- 4. the engine's answer

test('model here, pack missing: engine-not-installed at once, and main is asked for the pack', async () => {
  const root = tempRoot()
  let asks = 0
  const engine = createSpeechEngine({
    userData: root,
    workerPath: join(root, 'never-read.cjs'),
    isInstalled: () => 'no-runtime',
    onRuntimeMissing: () => asks++
  })
  assert.deepEqual(await engine.say('charm break', 'af_heart'), { ok: false, reason: 'engine-not-installed' })
  assert.deepEqual(await engine.say('root broke', 'af_heart'), { ok: false, reason: 'engine-not-installed' })
  // Asked every time; main decides it is once per session (ipc/speech.ts autoFetchRuntime).
  assert.equal(asks, 2)
  engine.dispose()
})

test('the worker is handed the runtime root the location names', async () => {
  // A worker that reports its workerData and exits: proves which folder the real worker would load
  // onnxruntime-node and phonemizer from, without loading either.
  const root = tempRoot()
  const workerPath = join(root, 'echo.cjs')
  writeFileSync(
    workerPath,
    "const { parentPort, workerData } = require('node:worker_threads')\n" +
      "const fs = require('node:fs'); const path = require('node:path')\n" +
      "parentPort.on('message', (job) => {\n" +
      "  fs.writeFileSync(path.join(workerData.cacheDir, job.hash + '.wav'), workerData.runtimeRoot)\n" +
      '  parentPort.postMessage({ id: job.id, ok: true })\n' +
      '})\n'
  )
  const engine = createSpeechEngine({
    userData: root,
    workerPath,
    runtime: { kind: 'pack', pack: FAKE_PACK },
    isInstalled: () => 'ready'
  })
  const said = await engine.say('charm break', 'af_heart')
  assert.ok(said.ok)
  const hash = said.url.replace('eqspeech://', '')
  assert.equal(readFileSync(join(root, 'speech-cache', `${hash}.wav`), 'utf8'), voiceRuntimeDir(root, FAKE_PACK))
  engine.dispose()
})

// ---------------------------------------------------------------- 5. the pins

test('the pack is pinned on the fork, named after its versions, and those match package.json', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>
    devDependencies: Record<string, string>
  }
  assert.equal(VOICE_RUNTIME_TAG, `voice-runtime-ort${VOICE_RUNTIME_VERSIONS.onnxruntime}-ph${VOICE_RUNTIME_VERSIONS.phonemizer}`)
  assert.equal(VOICE_RUNTIME_PACK.name, `${VOICE_RUNTIME_TAG}-win-x64.zip`)
  assert.equal(
    VOICE_RUNTIME_PACK.url,
    `https://github.com/kaltinril/everquest-companion/releases/download/${VOICE_RUNTIME_TAG}/${VOICE_RUNTIME_PACK.name}`
  )
  assert.match(VOICE_RUNTIME_PACK.sha256, /^[0-9a-f]{64}$/)
  assert.ok(VOICE_RUNTIME_PACK.bytes > 1_000_000)
  // Exact pins, and NOT shipped dependencies: the installer leaves devDependencies out.
  assert.equal(pkg.devDependencies['onnxruntime-node'], VOICE_RUNTIME_VERSIONS.onnxruntime)
  assert.equal(pkg.devDependencies.phonemizer, VOICE_RUNTIME_VERSIONS.phonemizer)
  assert.equal(pkg.dependencies['onnxruntime-node'], undefined)
  assert.equal(pkg.dependencies.phonemizer, undefined)
})

test('the installer leaves the engine out, and nothing unpacks it from the asar', () => {
  const yml = readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8')
  for (const name of ['onnxruntime-node', 'onnxruntime-common', 'phonemizer']) {
    assert.ok(yml.includes(`- '!node_modules/${name}/**'`), name)
  }
  assert.ok(!/^\s*- node_modules\/onnxruntime-node/m.test(yml), 'no asarUnpack line for onnxruntime-node')
})

test('the voice tags never start a release workflow (tag triggers are community-* only)', () => {
  // The voice packs live on the fork's `voice-*` releases (VOICE_PACK.md). A workflow that ran on
  // their tags would build and publish an app release under a voice tag. community-release.yml
  // starts only on `community-*` tags, and no workflow in the folder may trigger on any other tag.
  const dir = join(ROOT, '.github', 'workflows')
  const files = readdirSync(dir).filter((name) => /\.ya?ml$/.test(name))
  assert.ok(files.includes('community-release.yml'))
  for (const name of files) {
    const yml = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n')
    for (const line of yml.split('\n').filter((l) => /^\s*tags(-ignore)?:/.test(l))) {
      assert.equal(line.trim(), "tags: ['community-*']", `${name}: a tag trigger other than community-*: ${line.trim()}`)
    }
  }
  const release = readFileSync(join(dir, 'community-release.yml'), 'utf8').replace(/\r\n/g, '\n')
  assert.match(release, /^on:\n {2}push:\n {4}tags: \['community-\*'\]\n\n/m, 'community-release runs on community-* tag pushes alone')
  for (const tag of [KOKORO_RELEASE_TAG, VOICE_RUNTIME_TAG]) {
    assert.ok(tag.startsWith('voice-'), tag)
    assert.ok(!tag.startsWith('community-'), tag)
  }
})

test('the VC++ step runs after the unpack and before done, and cannot fail the install', async () => {
  // ipc/speech.ts hands vcRuntime.ts's provisioning in as `beforeDone`: the DLLs go beside the
  // binding, which exists only once the pack is unpacked, and 'done' (which re-reads the voice
  // list) must find a loadable engine.
  const root = tempRoot()
  const order: string[] = []
  const result = await provisionKokoro({
    userData: root,
    assets: [],
    runtimePack: FAKE_PACK,
    fetchImpl: fakeFetch([]),
    sleep: () => Promise.resolve(),
    onRuntimeInstalled: () => order.push('unpacked'),
    beforeDone: () => {
      order.push(isVoiceRuntimeInstalled(root, FAKE_PACK) ? 'vc-after-unpack' : 'vc-too-early')
      return Promise.reject(new Error('Microsoft unreachable'))
    },
    onProgress: (p) => {
      if (p.phase === 'done' || p.phase === 'failed') order.push(p.phase)
    }
  })
  assert.deepEqual(result, { ok: true })
  assert.deepEqual(order, ['unpacked', 'vc-after-unpack', 'done'])

  // And on a later install with the pack already unpacked, it still runs (nothing to download).
  const again: string[] = []
  await provisionKokoro({
    userData: root,
    assets: [],
    runtimePack: FAKE_PACK,
    fetchImpl: fakeFetch(again),
    sleep: () => Promise.resolve(),
    beforeDone: () => {
      again.push('vc')
      return Promise.resolve()
    }
  })
  assert.deepEqual(again, ['vc'])
})
