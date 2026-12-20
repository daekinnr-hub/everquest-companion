// classPools.ts — the slice of the main app's bridge that reads a class's HP and mana at a level from the
// install's `Resources/basedata.txt` (shared/classPools.ts), for Best in slot's HP and Mana chips.
//
// A separate file for FILE MASS, not for scope: the achievements.ts / spellTableReport.ts pattern. This
// object is spread into the bridge, so the method is an ordinary member of the one `window.eq` surface.
// IT TAKES NO ARGUMENT: which folder and which file are main's answer, never a path the renderer supplies.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { ClassPoolsPayload } from '../shared/classPools'

export const classPoolsApi = {
  /** The table's rows, or none (`file: null`) when the install has no basedata.txt. Never rejects. */
  classPools: (): Promise<ClassPoolsPayload> => ipcRenderer.invoke(IPC.classPools)
}
