// THE BEST IN SLOT SHEET IS KEPT ACROSS REMOUNTS (owner, 2026-12-15: "best in slot page loads REALLY slow"). The sheet,
// its options and the tier model sit in module-level slots (renderer/src/lib/kept.ts) so a re-opened tab with nothing
// moved reads the last answer. A slot answers whatever its key says is the same, so an input the answer reads but the key
// leaves out would show a stale sheet: these source checks hold every option the search reads to a place in its key.
// (The hooks import `@shared` paths the node runner cannot load, so the files are read as text, like bisView.test.mts.)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src', rel), 'utf8')

/** The identifiers an expression reads (`prefs.owned ? owned : undefined` gives `prefs.owned`, `owned`), literals left out. */
function readsOf(expr: string): string[] {
  return (expr.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g) ?? []).filter((w) => !['undefined', 'null', 'true', 'false'].includes(w))
}

/** `name: expr` and shorthand `name` fields of a flat object literal's body. */
function fieldsOf(body: string): { name: string; expr: string }[] {
  return body.split(',').map((part) => {
    const at = part.indexOf(':')
    return at < 0 ? { name: part.trim(), expr: part.trim() } : { name: part.slice(0, at).trim(), expr: part.slice(at + 1).trim() }
  })
}

test('every option the sheet is searched with is in the kept slot\'s key', () => {
  const src = read('features/gear/useBisSheet.ts')
  const m = /kept\(\s*BASE,\s*\[([^\]]*)\],\s*\(\): BisOptions => \(\{([^}]*)\}\)/.exec(src)
  assert.ok(m !== null, 'the options are built in kept(BASE, [key], (): BisOptions => ({ ... }))')
  const [, key, body] = m
  for (const { name, expr } of fieldsOf(body)) {
    for (const ident of readsOf(expr)) assert.ok(key.includes(ident), `option ${name} reads ${ident}, which the key does not name`)
  }
  assert.match(src, /kept\(PLAN, \[base, aims === null \? null : JSON\.stringify\(aims\)\]/, 'the plan is keyed on the options and the targets')
  assert.match(src, /kept\(BUILT, \[plan\]/)
  assert.match(src, /kept\(SCALED, \[rows, state\.full, state\.fraction, state\.amplified\]/, 'the scaled rows on every field of the upgrade state')
})

test('the tier model\'s kept key names everything buildTierModel is called with', () => {
  const src = read('features/gear/useBisData.ts')
  const m = /kept\(TIER_MODEL, \[([^\]]*)\], \(\) =>\s*buildTierModel\(([\s\S]*?)\)\s*\)\r?\n/.exec(src)
  assert.ok(m !== null, 'the model is built in kept(TIER_MODEL, [key], () => buildTierModel(...))')
  const [, key, call] = m
  const skip = new Set(['key.split', 'ClassAbbr', 'admit', 'r', 'GearRow', 'as'])
  for (const ident of readsOf(call)) if (!skip.has(ident)) assert.ok(key.includes(ident.split('.')[0]), `buildTierModel reads ${ident}, which the key does not name`)
})

// THE SHEET IS WARMED AT IDLE (owner, 2026-12-15; audits/2026-12-15-bis-speed.md): a hidden copy of the tab's hooks fills
// the kept slots, so the tab's first open reads them. It must ask exactly what the tab asks, or it warms a sheet nobody
// opens: the same stored prefs, the same inputs hook, the same excluded and locked items, the same options.
test('the idle warm-up asks the sheet what the tab asks, and never runs beside the tab', () => {
  const warm = read('features/gear/BisWarmSheet.tsx')
  const view = read('features/gear/BisView.tsx')
  assert.match(warm, /const \[prefs\] = useBisPrefs\(\)/)
  assert.match(warm, /useBisInputs\(prefs\)/)
  assert.match(view, /useBisInputs\(prefs\)/)
  const opts = (src: string): string[] => {
    const m = /useBisSheet\(rows|useBisSheet\(inputs\.rows/.exec(src)
    assert.ok(m !== null)
    const call = src.slice(m.index, src.indexOf('})', m.index))
    return [...call.matchAll(/(classes|deity|model|state|statCaps|outside|excluded|locked)\b/g)].map((x) => x[1]).filter((v, i, a) => a.indexOf(v) === i).sort()
  }
  assert.deepEqual(opts(warm), opts(view), 'the same option names')
  // Change-driven, never on a clock (owner's resource diet, audits/2026-12-05-resource-diet.md): no interval, no re-warm
  // timer; the watch works the sheet out when a watched input moved and the tab is not open.
  assert.match(warm, /const open = view === 'bis'/)
  assert.match(warm, /return warm && !open \? <BisWarmSheet \/> : null/)
  for (const src of [warm, read('features/gear/bisWarm.tsx')]) assert.doesNotMatch(src, /setInterval|REWARM/)
  assert.match(read('App.tsx'), /<BisWarm view=\{view\} \/>/)
})
