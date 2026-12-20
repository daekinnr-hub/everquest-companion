// outputs/ownership.ts - is a found /outputfile dump this character's own, across its alias group.
//
// Rulers of Kunark aliases (shared/characterAliases.ts): one character per server, several names, and
// each name writes its own exports (`<Alias>_<server>-Inventory.txt`). So a dump under ANY name of the
// character's group is its own. The rule per name stays shared/outputs/kinds.ts's; this file only asks
// it once per name. Kept apart from kinds.ts so that file stays free of the settings store.

import {
  isOwnOutputFile as isOwnOneName,
  ownsOutputFile as ownsOneName,
  type OutputKindDef,
  type OutputKindId
} from '../../shared/outputs/kinds'
import { aliasNamesOf } from '../log/config'

/** Every name the character answers to on `server`: its alias group, or the name alone. */
function namesOf(characterName: string, server?: string): readonly string[] {
  return server ? aliasNamesOf({ name: characterName, server }) : [characterName]
}

/** shared `ownsOutputFile`, for any name of the character's alias group. */
export function ownsOutputFile(def: OutputKindDef, path: string, characterName?: string, server?: string): boolean {
  if (!characterName) return ownsOneName(def, path, characterName, server)
  return namesOf(characterName, server).some((name) => ownsOneName(def, path, name, server))
}

/** shared `isOwnOutputFile`, on `ownsOutputFile`'s terms: any name of the character's alias group. */
export function isOwnOutputFile(path: string, kind: OutputKindId, characterName?: string, server?: string): boolean {
  if (!characterName) return isOwnOneName(path, kind, characterName, server)
  return namesOf(characterName, server).some((name) => isOwnOneName(path, kind, name, server))
}
