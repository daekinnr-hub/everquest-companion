// genStampTrace.mjs — loaded with `--import` into a generator that genStamp.ts runs (and, through NODE_OPTIONS,
// into every node it starts): records every path the process reads, lists, checks or writes, and whether it did
// anything a content stamp cannot vouch for (a network call, a program other than node, a worker). At exit it
// writes `<EQC_GEN_TRACE>/<pid>.json`. Plain JS so it loads before tsx. genStamp.ts says what the trace is for.
//
// Paths under node_modules and node's own temp files are left out: the lock file stands for the first, and the
// second are tsx's compile cache, which is not an input of any script.

import { createRequire, syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const fs = require('node:fs')
const out = process.env.EQC_GEN_TRACE

if (out) {
  const reads = new Set()
  const lists = new Set()
  const writes = new Set()
  const impure = new Set()
  // The trace's own writes go through the untouched functions (kept before any patch).
  const writeFileSync = fs.writeFileSync
  const tmp = resolve(tmpdir()).toLowerCase()
  const skip = (p) => {
    const l = p.toLowerCase()
    return l.includes(`${'\\'}node_modules${'\\'}`) || l.includes('/node_modules/') || l.startsWith(resolve(out).toLowerCase()) || (l.startsWith(tmp) && /[\\/]tsx-/.test(l.slice(tmp.length)))
  }
  const pathOf = (p) => {
    if (typeof p === 'string') return resolve(p)
    if (p instanceof URL) return p.protocol === 'file:' ? fileURLToPath(p) : null
    if (Buffer.isBuffer(p)) return resolve(p.toString())
    return null
  }
  const note = (set) => (p) => {
    const abs = pathOf(p)
    if (abs !== null && !skip(abs)) set.add(abs)
  }
  const read = note(reads)
  const list = note(lists)
  const write = note(writes)
  const openFlags = (flags) => (typeof flags === 'string' ? /[wa+]/.test(flags) : typeof flags === 'number' && (flags & 3) !== 0)
  const wrap = (obj, name, before) => {
    const f = obj[name]
    if (typeof f !== 'function') return
    obj[name] = function (...args) {
      before(...args)
      return f.apply(this, args)
    }
  }
  for (const target of [fs, fs.promises]) {
    for (const n of ['readFile', 'readFileSync', 'createReadStream']) wrap(target, n, read)
    for (const n of ['readdir', 'readdirSync', 'opendir', 'opendirSync']) wrap(target, n, list)
    for (const n of ['existsSync', 'stat', 'statSync', 'lstat', 'lstatSync', 'access', 'accessSync']) wrap(target, n, read)
    for (const n of ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createWriteStream', 'rm', 'rmSync', 'unlink', 'unlinkSync', 'mkdir', 'mkdirSync', 'truncate', 'truncateSync']) wrap(target, n, write)
    for (const n of ['rename', 'renameSync']) wrap(target, n, (a, b) => (write(a), write(b)))
    for (const n of ['copyFile', 'copyFileSync', 'cp', 'cpSync']) wrap(target, n, (a, b) => (read(a), write(b)))
    for (const n of ['open', 'openSync']) wrap(target, n, (p, flags) => (openFlags(flags) ? write(p) : read(p)))
    for (const n of ['glob', 'globSync', 'watch', 'watchFile']) wrap(target, n, () => impure.add(`fs.${n}`))
  }
  const cp = require('node:child_process')
  const node = (cmd) => typeof cmd === 'string' && resolve(cmd).toLowerCase() === resolve(process.execPath).toLowerCase()
  for (const n of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) wrap(cp, n, (cmd) => node(cmd) || impure.add(`${n} ${String(cmd)}`))
  for (const n of ['exec', 'execSync']) wrap(cp, n, (cmd) => impure.add(`${n} ${String(cmd)}`))
  // fork starts node with this process's NODE_OPTIONS: traced like any other node child
  // A local pipe is no network: tsx's own client talks to `<tmp>/tsx-<user>` that way.
  const pipe = (a) => (typeof a === 'string' && Number.isNaN(Number(a))) || (typeof a === 'object' && a !== null && typeof a.path === 'string')
  for (const m of ['node:http', 'node:https', 'node:net', 'node:tls', 'node:dgram']) {
    const mod = require(m)
    for (const n of ['request', 'get', 'connect', 'createConnection', 'createSocket']) wrap(mod, n, (a) => (m === 'node:net' && pipe(a)) || impure.add(`${m} ${n}`))
  }
  if (typeof globalThis.fetch === 'function') {
    const f = globalThis.fetch
    globalThis.fetch = (...a) => (impure.add('fetch'), f(...a))
  }
  const wt = require('node:worker_threads')
  const W = wt.Worker
  wt.Worker = class extends W {
    constructor(...a) {
      impure.add('worker_threads.Worker')
      super(...a)
    }
  }
  syncBuiltinESMExports()

  process.on('exit', () => {
    const entry = process.argv[1] ? resolve(process.argv[1]) : null
    const trace = { entry, reads: [...reads], lists: [...lists], writes: [...writes], impure: [...impure] }
    writeFileSync(join(out, `${String(process.pid)}.json`), JSON.stringify(trace))
  })
}
