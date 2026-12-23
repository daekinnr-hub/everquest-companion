import type { SourceView } from './combat'

/** Corrections are local to this character and this zone visit. Never change a leader's claim. */
export interface PetAssignment {
  visit: string
  pet: string
  owner: string
}

export function readAssignments(raw: string | null): PetAssignment[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(data)) return []
    return (data as unknown[])
      .filter((item): item is PetAssignment => {
        if (!item || typeof item !== 'object') return false
        const a = item as Partial<PetAssignment>
        return (
          typeof a.visit === 'string' &&
          typeof a.pet === 'string' &&
          /^[a-z]+$/i.test(a.pet) &&
          typeof a.owner === 'string' &&
          /^(?:[a-z]+|-)$/i.test(a.owner)
        )
      })
      .slice(-200)
  } catch {
    return []
  }
}

export function saveAssignment(saved: PetAssignment[], change: PetAssignment): string {
  const next = saved.filter((a) => a.visit !== change.visit || a.pet.toLowerCase() !== change.pet.toLowerCase())
  if (change.owner) next.push(change)
  return JSON.stringify(next.slice(-200))
}

export function editablePet(row: SourceView): string | null {
  if (row.kind !== 'allyPet' && row.kind !== 'other' && row.kind !== 'pet') return null
  return /^Pet \(([a-z]+)\) - (?:owner unknown|.+ \((?:guessed|pet spell|manual)\))$/i.exec(row.name)?.[1] ?? null
}

export function ownerChoices(rows: SourceView[]): string[] {
  return rows
    .filter((r) => (r.kind === 'member' || r.kind === 'other') && /^[a-z]+$/i.test(r.name))
    .map((r) => r.name)
    .sort()
}

/** Keep the original skills and clocks. The scoped lists and both kinds of grouping read the
 * owner from the source id. Keep the original id as a suffix so two rows can never collide. */
export function assignPets(rows: SourceView[], saved: PetAssignment[], visit: string): SourceView[] {
  const corrections = new Map(saved.filter((a) => a.visit === visit).map((a) => [a.pet.toLowerCase(), a.owner]))
  if (!corrections.size) return rows
  return rows.map((row): SourceView => {
    const pet = editablePet(row)
    const owner = pet && corrections.get(pet.toLowerCase())
    if (!owner) return row
    const suffix = 'manual:' + row.id
    if (owner === '-')
      return {
        ...row,
        kind: 'other',
        id: 'member:' + suffix,
        name: 'Pet (' + pet + ') - owner unknown'
      }
    const own = owner === 'You'
    const id = own ? 'pet:' + suffix : 'allypet:' + owner.toLowerCase() + ':' + suffix
    return {
      ...row,
      id,
      kind: own ? 'pet' : 'allyPet',
      name: 'Pet (' + pet + ') - ' + owner + ' (manual)'
    }
  })
}
