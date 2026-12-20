// The mote calculator's one call, on both bridges under one name (the Motes section and its overlay).

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { MoteScreenReply } from '../shared/moteScreen'

export const moteScreenBridge = {
  /** Read the EverQuest window now: its item windows, and an open Currencies window into the Currencies counts. */
  moteReadScreen: (): Promise<MoteScreenReply> => ipcRenderer.invoke(IPC.moteReadScreen)
}
