# The natural voice's downloads: the voice runtime pack and the Kokoro mirror

Since 2026-11-27 the installer carries no speech engine. onnxruntime-node (with onnxruntime-common)
and phonemizer are devDependencies; a packaged build downloads them as the VOICE RUNTIME PACK,
together with the Kokoro model, when a player turns the natural voice on. Dev, e2e and the unit
tests load them from node_modules. Code: `src/main/speech/pinned.ts` (the pins),
`runtimePack.ts` (unpack, where the engine loads from), `provision.ts` (the download),
`worker.ts` (absolute-path loads), `ipc/speech.ts` (packaged or not, the automatic fetch),
`vcRuntime.ts` (the Visual C++ runtime from Microsoft, beside the unpacked binding).

## What is published, and where

| Tag (fork releases) | Assets | Pinned in |
| --- | --- | --- |
| `voice-model-v1.0` | `kokoro-v1.0.int8.onnx`, `voices-v1.0.bin`: byte-identical mirror of thewh1teagle/kokoro-onnx `model-files-v1.0`, same sha256 | `KOKORO_MODEL`, `KOKORO_VOICES_PACK` |
| `voice-runtime-ort<ort>-ph<phonemizer>` (now `voice-runtime-ort1.31.1-ph1.2.1`) | `<tag>-win-x64.zip` | `VOICE_RUNTIME_PACK` |

- The pack: `node_modules/onnxruntime-node` (package.json, dist/*.js, bin/napi-v6/win32/x64 minus
  `dxcompiler.dll`), `node_modules/onnxruntime-common` (dist/cjs), `node_modules/phonemizer`
  (dist/phonemizer.cjs, LICENSE), `THIRD_PARTY_NOTICES.txt`. 37 files, 49.6 MB unpacked, 21.0 MB
  zipped (1.31.1 / 1.2.1).
- NEVER Microsoft's Visual C++ runtime DLLs (owner, 2026-11-28): redistributing them is reserved
  to licensed Visual Studio users, so the fork's releases do not host them.
  `tests/speechRuntimePack.test.mts` fails if a pack would carry one.
- On a player's PC: `<userData>/speech/runtime/<pack name without .zip>/`, complete when
  `voice-runtime.json` is there (written last, then the folder is renamed into place). Other
  folders under `speech/runtime/` are deleted on the next install.
- `DirectML.dll` stays in the pack: measured required in a packed app on 1.20.1; not re-measured on
  1.31 (see the note in `scripts/community/voicePackLib.mts`).

## NEVER "LATEST"

The updater reads `https://github.com/kaltinril/everquest-companion/releases/latest/download/`
(electron-builder.yml `publish`). A voice release marked latest would make every install look for
`test.yml` in it and stop updating. So every voice release is created with BOTH `--prerelease` and
`--latest=false`, and is never promoted. Checked: `publish-release.sh` finds the previous release
with `gh release view` (GitHub's latest), which never returns a pre-release; the community-release
skill and workflow only touch `community-*` tags, and `tests/speechRuntimePack.test.mts` fails if
any workflow gains another tag trigger. The original's `build.yml` (removed 2026-12-15) ran its
publish job on `v*` tags, which `voice-*` matches; from f2dc011d0 on its trigger excluded
`!voice-*`. A tag starts the workflows of the commit it points at, so create a voice tag only on a
`main_community` commit from 2026-12-15 on (no `build.yml`), or at least f2dc011d0.

## Rebuild and publish (when onnxruntime-node or phonemizer changes)

1. Bump the exact version in package.json (devDependencies), `npm ci`, and set
   `VOICE_RUNTIME_VERSIONS` in pinned.ts to match (the script refuses a mismatch).
2. `npm run voice:pack`. It writes `.voice-pack/out/<name>` (gitignored), prints the file list,
   size and sha256, and says whether that matches `VOICE_RUNTIME_PACK`. The zip is reproducible (sorted entries, fixed
   timestamp): the same node_modules give the same sha256. On a new version, paste the printed
   sha256 and bytes into `VOICE_RUNTIME_PACK`.
3. Prove it before publishing: serve the pack and the model locally, run `provisionKokoro` with the
   URLs pointed there, and synthesize through the BUILT worker copied to a folder with no
   node_modules above it, under Electron's node (`ELECTRON_RUN_AS_NODE=1`). Run the VC++ step too
   (`provisionVcRuntime` with the payload URL pointed at a local copy of the pinned vsix and
   `systemDir` at an empty folder, so the PC counts as lacking the runtime). The 2026-11-28 run
   placed the five DLLs beside the unpacked binding and mapped `onnxruntime_binding.node`,
   `onnxruntime.dll` and all five DLLs from that folder (`process.report` sharedObjects), and wrote
   a 1.57 s wav. A re-check needs a packaged build
   too: `npm run dist` in the main clone (RULES.md 16), then the natural voice from a clean
   userData.
4. Merge the pin change first, then the owner publishes (never an agent), from the main clone:

```sh
gh release create voice-runtime-ort1.31.1-ph1.2.1 --repo kaltinril/everquest-companion --target main_community \
  --prerelease --latest=false \
  --title "Voice runtime pack (onnxruntime-node 1.31.1, phonemizer 1.2.1)" \
  --notes "Downloaded by the app when a player turns on the natural voice. Not an app release. sha256 9eb31312f95a213c3fa78c3dbe6f2a3a57cd6516e02aa755d3b3e2d3ddc5f000" \
  .voice-pack/out/voice-runtime-ort1.31.1-ph1.2.1-win-x64.zip
```

   The script prints this command with the current names and sha256. Old pack releases stay
   published: installs of older app versions still download them.

## The Kokoro mirror (once; again only if the model is re-pinned)

`npm run voice:pack -- --model` downloads both files from upstream into `.voice-pack/model/`,
checks them against the pins, and prints:

```sh
gh release create voice-model-v1.0 --repo kaltinril/everquest-companion --target main_community \
  --prerelease --latest=false \
  --title "Voice model (Kokoro-82M v1.0 int8, mirror)" \
  --notes "Byte-identical mirror of thewh1teagle/kokoro-onnx model-files-v1.0 (Apache-2.0 model, MIT kokoro-onnx). Downloaded by the app when a player turns on the natural voice. Not an app release." \
  .voice-pack/model/kokoro-v1.0.int8.onnx \
  .voice-pack/model/voices-v1.0.bin
```

Both releases must exist before a build with these pins reaches players: until then the natural
voice download fails with "HTTP 404" in the Voice panel (the Windows voice keeps speaking).

## How the app behaves

- Fresh player: one Download button, size = model + voices + pack (`kokoroMissingBytes`); the pack
  downloads last and is unpacked, then the Visual C++ step runs (vcRuntime.ts, JOS-274, unchanged
  rules: only when the PC cannot resolve the five DLLs; from the userData cache when it has them,
  else from Microsoft's pinned vsix; placed beside the pack's binding; a placement unlatches an
  `engine-unloadable` fault), then the run reports done. A new pack version gets the DLLs again
  from the cache, without a request; the engine also re-places them from the cache when it starts.
- Player who downloaded before 2026-11-27 (model, no pack): the Voice list is empty, so the panel
  says "not installed"; as soon as the Kokoro tier asks for voices or speaks, main starts the
  install once per session without a click (`autoFetchRuntime`, never in e2e) and only the pack is
  fetched. Meanwhile `speech:say` answers `engine-not-installed` and a Windows voice speaks; a
  failure shows in the panel and its button (sized to the pack alone) retries.
- Unpackaged runs never need a pack (`kind: 'modules'`).
- VC++ licence: Microsoft's DLLs stay off the fork's releases (JOS-274; owner, 2026-11-28 again for
  the pack). The app fetches them from Microsoft's content-addressed URL, as before the pack.

## Status / what's left (2026-11-28)

Merged to main_community (2026-11-28).

- Done: the owner's ruling A (no Microsoft DLLs in the pack) is built. The pack was rebuilt
  without them and is reproducible: `VOICE_RUNTIME_PACK` sha256
  `9eb31312f95a213c3fa78c3dbe6f2a3a57cd6516e02aa755d3b3e2d3ddc5f000`, 22,060,962 bytes. That pin
  is FINAL for the current node_modules (onnxruntime-node 1.31.1, phonemizer 1.2.1); re-run
  `npm run voice:pack` after any `npm ci` that changes them. vcRuntime.ts and
  tests/speechVcRuntime.test.mts are back, placing beside the pack's binding. Ruling B (the
  automatic pack fetch for model-only players) is unchanged.
- Checked on the reworked branch: typecheck, eslint on the changed files, the scoped unit tests
  (speech*, kokoroPlayFailure, voiceAlerts, packInstall*, enginePackaging, security,
  noChildProcess, childProcessGone, symbolicate, copyNoEmDash, communityIdentity: 214 pass, 1
  skipped), and the local-server e2e above (fresh userData, VC++ fetched from a local copy of the
  pinned vsix, five DLLs placed, everything mapped from the pack's binding folder, 1.57 s wav).
- `npm run test:e2e -- voice-alerts` passed on the reworked branch (2026-11-28). After the rebase
  onto 0.1.58 the same day: the scoped unit tests again (214 pass, 1 skipped), typecheck, eslint,
  and the local-server run in step 3 again (pack MATCHES the pin, Kokoro files verified against
  the pins, five DLLs from the pinned vsix, everything mapped from the pack's binding folder,
  1.57 s wav). Copy `out/main/chunks` beside the built worker for that run: the worker requires a
  shared chunk.
- After merge, owner's acts: `npm run dist` in the main clone and a natural-voice check from a
  clean userData and from one that has only the model; then publish the two voice releases (the
  commands above). `publish-release.sh` refuses an app release until those URLs answer.
