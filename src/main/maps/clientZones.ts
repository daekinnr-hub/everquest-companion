// The file-system half of "which map stems are zones this client has" (shared/clientZones.ts).
import { readdirSync } from 'node:fs'
import { clientZoneStems } from '../../shared/clientZones'

/**
 * The stems among `stems` that have a zone file in the install root, or `null` when the root is
 * unknown, cannot be read, or holds no zone file at all (then the picker shows everything).
 */
export function clientZonesIn(eqRoot: string | null | undefined, stems: readonly string[]): string[] | null {
  if (!eqRoot) return null
  try {
    const found = clientZoneStems(stems, readdirSync(eqRoot))
    return found.length > 0 ? found : null
  } catch {
    return null
  }
}
