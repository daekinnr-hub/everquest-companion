import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { questPackPlugin } from './scripts/vite/questPackPlugin'
import { questGuidePlugin } from './scripts/vite/questGuidePlugin'

export default defineConfig({
  main: {
    // electron-vite 5's `build.externalizeDeps` is ON BY DEFAULT: every environment below
    // externalizes `dependencies` whether or not it says so.
    //
    // Inlined data JSONs (spells/mobs/items/classes) emit as JSON.parse("...") instead of
    // pretty-printed object literals — measured 4.66 MB smaller main bundle and a faster
    // startup parse the day items.json (6.8 MB raw) landed. Vite 8 lets the default
    // `namedExports: true` win over `stringify`, so it is turned off; nothing imports a JSON by name.
    json: { stringify: true, namedExports: false },
    build: {
      // ---- SOURCEMAPS (JOS-100) --------------------------------------------------------
      // ON FOR ALL THREE BUNDLES, so an error's `out/…:line:col` stack frames can be turned
      // back into source terms by `scripts/symbolicate.mts`. Without them a frame names a
      // minified file and a column, which is a fingerprint and not a diagnosis.
      //
      // THE MAPS DO NOT SHIP, AND THAT IS ENFORCED BY THE PACKAGER RATHER THAN BY THIS FLAG:
      // `files:` in electron-builder.yml already excludes `**/*.map`, so they are emitted into
      // `out/` and left behind. No workflow keeps them (the original's build.yml uploaded them as a
      // private artifact; removed from the fork 2026-12-15): for a release's maps, build its tagged
      // commit. They are never a release asset — a public `.map` is the
      // whole source tree, which for this repo is not a leak but is also not a download anyone
      // asked for, and for a future closed dependency it would be.
      sourcemap: true,
      externalizeDeps: {
        // ESM-only since electron-store 9 and chokidar 5. This bundle is CommonJS, and a bare
        // `require()` of an ES module hands back its namespace, not the class; bundled, the
        // import is converted at build time instead.
        exclude: ['electron-store', 'chokidar']
      },
      rolldownOptions: {
        // Main-process bundles. `index` is the app; the others are worker_threads,
        // and each is a separate entry for the same reason: `new Worker(path)` loads a FILE, so
        // rolling one into index.js would give the worker no file to load, and bundling it as a
        // data-url string would put a native `require` inside an eval. Each is emitted beside
        // index.js, which is what `join(__dirname, '<name>.js')` resolves in dev AND inside the
        // packaged asar.
        //
        //   * speechWorker — Kokoro synthesis (docs/plans/voice-alerts.md D2: inference must
        //     never run on the thread that tails the log).
        //   * presenceWorker — the game-presence poll (JOS-182). Same rule, different number:
        //     its 5 s process scan is a measured 8.4 ms of `EnumProcesses`, which main cannot
        //     spend. It replaced a `powershell.exe` child, and this entry is what lets that
        //     child's job move in-process without moving onto main's thread.
        //   * resistTableWorker — the client's spells_us.txt (JOS-382). 38 MB and 73,963 rows,
        //     parsed once per game patch. Same rule as speechWorker's: the thread that tails the
        //     log cannot spend a few hundred milliseconds of uninterruptible splitting, and
        //     JOS-371 says so in general terms.
        //   * fontReaderWorker — the screenshot reader's exact font match (shot/fontReader.ts):
        //     0.05-2.5 s of pure CPU a window, which main cannot spend. Same rule as the others.
        //   * jsonChunkWorker — a big JSON file (the resist cache, the resist ledger) read and
        //     parsed off main and handed back in slices (jsonChunks.ts), so no single turn of
        //     the main thread parses more than ~512 KB of it.
        //   * gameRunningWorker — the Macros tab's one-shot "is the game running" scan before a
        //     write to a game file (macros/gameRunning.ts). It loads koffi, which main never does.
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          speechWorker: resolve(__dirname, 'src/main/speech/worker.ts'),
          presenceWorker: resolve(__dirname, 'src/main/presenceWorker.ts'),
          resistTableWorker: resolve(__dirname, 'src/main/resistTableWorker.ts'),
          fontReaderWorker: resolve(__dirname, 'src/main/fontReaderWorker.ts'),
          jsonChunkWorker: resolve(__dirname, 'src/main/jsonChunkWorker.ts'),
          gameRunningWorker: resolve(__dirname, 'src/main/macros/gameRunningWorker.ts')
        },
        // ---- ASCII OUTPUT (efficiency review 2026-12-03) ---------------------------------
        // One character above U+00FF anywhere in a script (an em dash in a comment or a string)
        // makes V8 hold that WHOLE script's source at 2 bytes a character, for as long as the
        // script lives. `charset: 'ascii'` writes every such character as a `\uXXXX` escape,
        // which is the same string at run time. Measured: two-byte scripts 9 -> 0, and index.js
        // 5.3 -> 4.1 MB (its source held by V8 ~10.2 -> ~4.0 MB).
        //
        // An escape cannot be written inside a comment, so the comments go too. This bundle is
        // not minified (errors.log stacks read its lines), and unminified Vite keeps JSDoc
        // blocks, which are full of em dashes. They are dropped, and so are `/*#__PURE__*/`
        // marks: nothing minifies this output later, so the marks have no reader. Licence
        // comments stay.
        output: {
          charset: 'ascii',
          comments: { legal: true, annotation: false, jsdoc: false }
        }
      }
    }
  },
  preload: {
    // No `externalizeDeps` line: electron-vite 5 defaults it to true, which is exactly what
    // the old bare `externalizeDepsPlugin()` did here.
    build: {
      // Sourcemaps, for the reason spelled out on the main bundle above.
      sourcemap: true,
      rolldownOptions: {
        // Four preloads: the full app bridge (index), a minimal overlay bridge (overlay)
        // that exposes only the combat snapshot + overlay window controls (Task #52),
        // the receive-only cursor-ring bridge (cursor) — three methods, none of which can
        // change anything — and the tray popover's send-only bridge (tray, JOS-139): three
        // verbs and no reads at all. electron-vite emits
        // out/preload/{index,overlay,cursor,tray}.js.
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          overlay: resolve(__dirname, 'src/preload/overlay.ts'),
          cursor: resolve(__dirname, 'src/preload/cursor.ts'),
          tray: resolve(__dirname, 'src/preload/tray.ts')
        },
        // ASCII output and the same comment trim, for the reasons on the main bundle above
        // (unminified too, and every window and overlay loads one of these). The trim is not
        // optional here: an escape cannot be written inside a comment, so a JSDoc block with an
        // em dash kept these scripts two-byte under `charset: 'ascii'` alone.
        output: {
          charset: 'ascii',
          comments: { legal: true, annotation: false, jsdoc: false }
        }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    // Large JSONs as JSON.parse("..."), as on Vite 7: see `json` on the main bundle.
    json: { namedExports: false },
    // ---- THE DEV-TOOLS STRIP -------------------------------------------------------------
    // `__EQ_DEV_TOOLS__` is a COMPILE-TIME constant, not a runtime flag. A dev-only surface is
    // reached only through a branch on it, so substituting `false` here turns that branch into
    // dead code and rollup tree-shakes the surface — its components, its strings and its
    // imports — out of the bundle entirely. A runtime check would leave all of it shipped and
    // merely hidden.
    //
    // TRUE ONLY UNDER `electron-vite dev`. That command sets NODE_ENV_ELECTRON_VITE=development
    // before it loads this file; `electron-vite build` sets 'production'. Anything else — a
    // bare `vite build`, a future command, an unset environment — reads as false, because the
    // default for "should this build carry the operator's backlog viewer" is NO.
    //
    // Proof, not intent: `electron-vite build` then grepping out/renderer for a marker string
    // from the tab must find nothing. `npm run test:e2e` builds the same way, which is why the
    // e2e suite can assert the nav row is ABSENT in a production-shaped build.
    define: {
      __EQ_DEV_TOOLS__: JSON.stringify(process.env.NODE_ENV_ELECTRON_VITE === 'development')
    },
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@shared': resolve(__dirname, 'src/shared')
      }
    },
    // The Quests tab's three data files ship PACKED (name tables and tuples), not as the readable
    // JSON the repo holds: scripts/vite/questPackPlugin.ts swaps the text as the file is imported.
    // Its "Wiki guide" text is built from the committed quest cache into lazily loaded chunks
    // (scripts/vite/questGuidePlugin.ts, `virtual:eq-quest-guides`): nothing of it loads at startup.
    plugins: [questPackPlugin(), questGuidePlugin(__dirname), react()],
    build: {
      // Sourcemaps, as above — and the renderer's are the ones that matter most, because its is
      // the bundle a minifier renames and re-lines most aggressively.
      sourcemap: true,
      // ---- MINIFIED (efficiency review 2026-12-03 #10) -------------------------------------
      // electron-vite 6 sets `minify: false` for every environment (259e0bfec, 10-29); Vite 7's
      // default had minified this bundle until then. Measured: the main window's JS 11.3 -> 6.8 MB
      // and the react-dom chunk every overlay loads 552 -> 217 KB. Nothing here reads a function's
      // or a class's `.name` (an Error's `name` is a property, untouched by renaming); the maps
      // above turn a renamed frame back into source terms.
      minify: true,
      rolldownOptions: {
        // Four HTML entries: the main app (index), the floating overlay meters (overlay,
        // Task #52), the cursor ring (cursor) — one <div> and no framework — and the tray
        // popover (tray, JOS-139), one static card with no MUI.
        // electron-vite emits out/renderer/{index,overlay,cursor,tray}.html.
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          overlay: resolve(__dirname, 'src/renderer/overlay.html'),
          cursor: resolve(__dirname, 'src/renderer/cursor.html'),
          tray: resolve(__dirname, 'src/renderer/tray.html')
        },
        // ASCII output, for the reason on the main bundle above: two-byte chunks 90 -> 0, the
        // 3.5 MB mob catalog among them, which held five. No `comments` line: with
        // `minify: true` Vite already drops every comment from this bundle.
        output: { charset: 'ascii' }
      }
    }
  }
})
