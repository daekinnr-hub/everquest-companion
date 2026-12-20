// The release gate's carry (owner, 2026-12-15: start the gate before the version bump, "as long as
// it doesn't miss something"; audit 2026-12-14-test-efficiency row 13). A green gate on tree A stays
// good for tree B when everything that changed between them is one of:
//
//   - the version: package.json's top-level "version", package-lock.json's top-level "version" and
//     its packages[""].version, and nothing else in either file. Proved twice over: every changed
//     line is a `"version": "..."` line, AND the two files parse to the same JSON once those fields
//     are blanked (so a dependency's own "version" line, deeper in the lock, is not one of them).
//     The new version is a plain MAJOR.MINOR.PATCH of the SAME LENGTH as the old: the version line
//     sits in the nav on every screen, so 0.1.99 -> 0.1.100 changes a width and runs the full gate.
//   - the What's new notes, src/shared/communityReleaseNotes.ts (generated from the notes commit);
//   - docs: anything under docs/, and any *.md outside tests/ (no app code, build or e2e spec reads
//     one; RULES.md rule 11).
//
// Anything else (a renamed file is its two paths) and the carry is refused: the gate runs as before.
// What a carry still runs: typecheck, lint, the whole unit suite (it reads the notes and the
// version), and every e2e spec that reaches a version or notes surface (versionSpecs, below).
// The gate's own wiring is scripts/community/release-gate.sh; the CLI is release-carry.mts.

export const NOTES_FILE = 'src/shared/communityReleaseNotes.ts'

export type ChangeKind = 'docs' | 'notes' | 'version' | 'other'

export interface Change {
  readonly path: string
  /** The file's text on the green tree, or null when it did not exist there. */
  readonly before: string | null
  /** The file's text on the tree being gated, or null when it was deleted. */
  readonly after: string | null
}

export interface Classified {
  readonly path: string
  readonly kind: ChangeKind
  /** Why a file is 'other', in words; empty for the carried kinds. */
  readonly why: string
  /** For 'version': the old and new version of this file. */
  readonly from?: string
  readonly to?: string
}

const VERSION_RE = /^\d+\.\d+\.\d+$/
const VERSION_LINE = /^\s*"version":\s*"[^"]*",?\s*$/

export function isDocsPath(path: string): boolean {
  if (path.startsWith('docs/')) return true
  return path.endsWith('.md') && !path.startsWith('tests/')
}

const lines = (text: string): string[] => text.replace(/\r\n/g, '\n').split('\n')

/** The top-level fields that hold the app's version in each file, as paths into the JSON. */
const VERSION_FIELDS: Record<string, readonly (readonly string[])[]> = {
  'package.json': [['version']],
  'package-lock.json': [['version'], ['packages', '', 'version']]
}

function blank(json: unknown, fields: readonly (readonly string[])[]): { json: unknown; versions: unknown[] } {
  const copy = JSON.parse(JSON.stringify(json)) as Record<string, unknown>
  const versions: unknown[] = []
  for (const path of fields) {
    let node: unknown = copy
    for (const key of path.slice(0, -1)) node = node !== null && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined
    const last = path[path.length - 1]
    if (node !== null && typeof node === 'object' && last in node) {
      versions.push((node as Record<string, unknown>)[last])
      ;(node as Record<string, unknown>)[last] = '<version>'
    } else {
      versions.push(undefined)
    }
  }
  return { json: copy, versions }
}

/** Every changed line is a `"version": "..."` line, and no line was added or removed; else why not. */
function onlyVersionLines(before: string, after: string): string | null {
  const a = lines(before)
  const b = lines(after)
  if (a.length !== b.length) return 'lines were added or removed'
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && !(VERSION_LINE.test(a[i]) && VERSION_LINE.test(b[i]))) {
      return `line ${String(i + 1)} is not a "version" line: ${b[i].trim()}`
    }
  }
  return null
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** The new versions are plain MAJOR.MINOR.PATCH, each the same length as the one it replaced; else why not. */
function versionsFit(was: readonly unknown[], now: readonly unknown[]): string | null {
  for (let i = 0; i < now.length; i++) {
    const v = now[i]
    if (typeof v !== 'string' || !VERSION_RE.test(v)) return `the new version ${String(v)} is not a plain MAJOR.MINOR.PATCH`
    const old = was[i]
    if (typeof old === 'string' && old.length !== v.length) {
      return `the version changed length (${old} -> ${v}): the version line is on every screen, so the full gate runs`
    }
  }
  return null
}

/** A package.json or package-lock.json change: is it the version and nothing else? */
function versionOnly(path: string, before: string, after: string): Classified {
  const other = (why: string): Classified => ({ path, kind: 'other', why })
  const byLine = onlyVersionLines(before, after)
  if (byLine !== null) return other(byLine)
  const ja = parse(before)
  const jb = parse(after)
  if (ja === undefined || jb === undefined) return other('it does not parse as JSON')
  const ba = blank(ja, VERSION_FIELDS[path])
  const bb = blank(jb, VERSION_FIELDS[path])
  if (JSON.stringify(ba.json) !== JSON.stringify(bb.json)) return other('a "version" other than the app\'s own changed (a dependency\'s)')
  const from = ba.versions[0]
  const to = bb.versions[0]
  if (typeof from !== 'string' || typeof to !== 'string') return other('it has no top-level version')
  const fit = versionsFit(ba.versions, bb.versions)
  if (fit !== null) return other(fit)
  return { path, kind: 'version', why: '', from, to }
}

export function classifyChange(c: Change): Classified {
  const { path, before, after } = c
  if (isDocsPath(path)) return { path, kind: 'docs', why: '' }
  if (path === NOTES_FILE) {
    if (after === null) return { path, kind: 'other', why: 'the notes file was deleted' }
    return { path, kind: 'notes', why: '' }
  }
  if (path in VERSION_FIELDS) {
    if (before === null || after === null) return { path, kind: 'other', why: before === null ? 'the file is new' : 'the file was deleted' }
    return versionOnly(path, before, after)
  }
  return { path, kind: 'other', why: 'not the version, the notes or docs' }
}

export interface CarryPlan {
  /** True when every change is docs, the notes or the version: the green tree's result carries. */
  readonly carry: boolean
  readonly files: readonly Classified[]
  /** The files that refuse the carry, each with its reason. */
  readonly blocking: readonly Classified[]
  /** True when the version or the notes changed: the version and notes specs must run. */
  readonly releaseChanged: boolean
}

export function carryPlan(changes: readonly Change[]): CarryPlan {
  const files = changes.map(classifyChange)
  const blocking = files.filter((f) => f.kind === 'other')
  return {
    carry: blocking.length === 0,
    files,
    blocking,
    releaseChanged: files.some((f) => f.kind === 'version' || f.kind === 'notes')
  }
}

/**
 * What in an e2e file names a surface that shows the version or the notes: the nav's version chip
 * and its notes door, the What's new panel (the original's notes and the community ones), the
 * Preferences > Updates section, the bridge call that reads the version, and the nav drawer the
 * version line sits in (a geometry check over the drawer sees the line). Matched anywhere in the
 * file, comments included: a spec picked by a comment costs seconds, a spec missed costs the carry.
 */
export const VERSION_SURFACE =
  /update-chip|whats-?new|pref-version|pref-auto-update|community-release|community-bullet|community-known-issues|releaseNotes|getAppVersion|getVersion\(|appVersion|lastSeenNotes|openSection\([^)]*['"]updates['"]|MuiDrawer-paper/i

/** Specs that show the version or the notes, named here as well as found by the pattern. */
export const ALWAYS_VERSION_SPECS: readonly string[] = ['whats-new.e2e.mts', 'overview.e2e.mts', 'nav-rail.e2e.mts', 'auto-update-switch.e2e.mts']

const stem = (f: string): string => f.replace(/^.*[\\/]/, '').replace(/\.(m?[jt]s)$/, '')

/**
 * The e2e specs a version or notes change can reach: every spec whose own file, or any e2e file it
 * imports (followed through relative imports), matches VERSION_SURFACE; plus ALWAYS_VERSION_SPECS.
 * `files` maps an e2e file name (`x.e2e.mts`, `helper.mts`) to its source.
 */
export function versionSpecs(files: ReadonlyMap<string, string>): string[] {
  const imports = new Map<string, string[]>()
  const hit = new Set<string>()
  for (const [name, src] of files) {
    const s = stem(name)
    imports.set(s, [...src.matchAll(/from\s+["']\.\/([^"']+)["']/g)].map((m) => stem(m[1])))
    if (VERSION_SURFACE.test(src)) hit.add(s)
  }
  for (let grew = true; grew; ) {
    grew = false
    for (const [f, deps] of imports) {
      if (!hit.has(f) && deps.some((d) => hit.has(d))) {
        hit.add(f)
        grew = true
      }
    }
  }
  const specs = new Set<string>()
  for (const s of hit) if (s.endsWith('.e2e')) specs.add(`${s}.mts`)
  for (const s of ALWAYS_VERSION_SPECS) if (files.has(s)) specs.add(s)
  return [...specs].sort()
}
