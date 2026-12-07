import type { SourceKind, SourceView } from './combat'

const roles: Record<SourceKind, string> = {
  you: 'Player',
  member: 'Group member',
  pet: 'Your pet',
  allyPet: 'Ally pet',
  other: 'Other combatant',
  enemy: 'Enemy'
}

const defenses = [
  ['dodge', 'dodged'], ['parry', 'parried'], ['riposte', 'riposted'],
  ['block', 'blocked'], ['absorb', 'absorbed'], ['invulnerable', 'invulnerable']
] as const

type SwingSource = Pick<SourceView, 'id' | 'name' | 'kind' | 'meleeSwings' | 'categories' | 'missBreakdown' | 'ambiguousHits'>

export interface SwingRow {
  id: string
  name: string
  role: string
  swings: number
  hits: number
  misses: number
  defended: number
  hitRate: string
  detail: string
  legacy: boolean
}

function legacySwings(source: SwingSource): NonNullable<SourceView['meleeSwings']> {
  const physical = source.categories.filter((c) => c.category === 'melee' || c.category === 'slay')
  const hits = physical.reduce((sum, c) => sum + c.hits, 0)
  return { ...source.missBreakdown, hits, invulnerable: source.missBreakdown.invulnerable ?? 0 }
}

/** One row per engine source, before any pet packing or damage-meter drill. */
export function swingRow(source: SwingSource): SwingRow {
  const outcomes = source.meleeSwings ?? legacySwings(source)
  const hits = outcomes.hits
  const defended = defenses.reduce((sum, [key]) => sum + outcomes[key], 0)
  const misses = outcomes.miss
  const swings = hits + misses + defended
  const detail = defenses
    .filter(([key]) => outcomes[key] > 0)
    .map(([key, label]) => `${outcomes[key]} ${label}`)
  if (source.ambiguousHits > 0) detail.push('Pet name has ambiguous matches')
  return {
    id: source.id,
    name: source.name,
    role: roles[source.kind],
    hits, misses, defended, swings,
    hitRate: swings ? `${((100 * hits) / swings).toFixed(1)}%` : '—',
    detail: detail.join(' · '),
    legacy: source.meleeSwings === undefined
  }
}

export const SWING_COLUMNS = ['Actor', 'Swings', 'Hits', 'Misses', 'Defended', 'Hit %']
export const LEGACY_SWING_NOTE = 'Legacy estimates can include ranged attacks and omit invulnerable targets.'

export function formatSwingText(name: string, sources: SwingSource[]): string {
  const rows = sources.map(swingRow)
  const lines = rows.map((r) => {
    const actor = `${r.name} (${r.role})`
    const detail = [r.legacy ? 'Legacy estimate' : '', r.detail].filter(Boolean).join(' · ')
    return [actor, r.swings, r.hits, r.misses, r.defended, r.hitRate, detail].join('\t').trimEnd()
  })
  if (rows.some((r) => r.legacy)) lines.push(LEGACY_SWING_NOTE)
  return [`${name} — logged melee attacks`, [...SWING_COLUMNS, 'Details'].join('\t'), ...lines].join('\n')
}
