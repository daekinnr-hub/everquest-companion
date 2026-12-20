// shared/dropObs.ts — what the Settings card "Send loot to the wiki's drop database" is told
// (main/dropObs/service.ts answers; docs/community/requirements/drop-db-submit.md).

/** How loot goes to the wiki: never, by itself as the player plays, or only when they press Send. */
export type DropObsMode = 'off' | 'background' | 'manual'

export const DROP_OBS_MODES: readonly DropObsMode[] = ['off', 'background', 'manual']

export interface DropObsStatus {
  /** The player's choice. Nothing is sent while it is off. */
  mode: DropObsMode
  /** A Send press is still working through what was waiting (manual mode only). */
  sendingNow: boolean
  /** The Bot password's user name (`Name@Label`), '' when none is saved. */
  username: string
  hasPassword: boolean
  /** False when this machine cannot encrypt a saved password; saving is refused then. */
  encryptionAvailable: boolean
  /** Reports (loot and kills) the wiki has not been sent yet; null when the log cannot be read right now. */
  ready: number | null
  /** How many of `ready` are kills (the rest is loot); null with `ready`. */
  readyKills: number | null
  /** Events in the batch waiting for a definite answer. */
  inFlight: number
  delivered: number
  /** How many of `delivered` are kills. */
  deliveredKills: number
  /** Events the wiki refused or found in conflict, kept here for review. */
  kept: number
  lastError: string | null
  /** Why sending is stopped until the player fixes it; null when it is not. */
  stopped: string | null
  /** Epoch ms of the next try after a failure; 0 when none is waiting. */
  nextAttemptAt: number
  lastSuccessAt: number
  /** How long what is left takes at the drain's pace, in ms from now: a wait for a retry, then a
   *  batch every 30 s (wider when the wiki announces fewer than 120 an hour), within the wiki's
   *  hourly allowance (main/dropObs/drain.ts `sendMsLeft`). 0 when nothing is left; null with `ready`. */
  msLeft: number | null
  /** The wiki account the saved sign-in last worked for; '' until one has. */
  signedInAs: string
  /** The newest reports the wiki did not take (at most KEPT_SHOWN), newest first, with its code. */
  keptItems: DropObsKeptItem[]
  /** The player's consent to send their character's name with each report (`characterName`); off
   *  by default (owner, 2026-12-17). */
  creditName: boolean
  /** The name that switch sends: the attached log's character; '' while no log is attached. */
  creditAs: string
}

export interface DropObsKeptItem {
  /** '' for a kill. */
  item: string
  npc: string
  /** A kill report; absent for loot. */
  kill?: true
  /** UTC ISO time the loot was taken or the kill made. */
  observedAt: string
  /** `conflict`, or the wiki's rejection code. */
  code: string
}

/** How many refused reports the card lists. */
export const KEPT_SHOWN = 50

export interface DropObsReply {
  ok: boolean
  message: string
  status: DropObsStatus
}

/** One line of the card's "What can be sent" list: the words, and the payload fields they cover. */
export interface DropObsSentLine {
  words: string
  /** Keys of the event and batch main sends (main/dropObs/events.ts), or of the sign-in request. */
  fields: readonly string[]
}

/**
 * EVERYTHING THE SWITCH CAN SEND, in the player's words (owner, 2026-12-05: "indicate what we send to
 * the wiki when they turn it on in the preferences so they know all the data that CAN get sent").
 * Every key of `LootObsEvent`, `KillObsEvent` and `ObservationBatch` and of the sign-in is on exactly
 * one line: tests/dropObsSent.test.mts fails when events.ts gains a field this list does not name.
 */
export const DROP_OBS_SENT: readonly DropObsSentLine[] = [
  { words: 'The zone, the mob, and the item with its tier (+1 to +10)', fields: ['zone', 'npc', 'item', 'tier'] },
  { words: 'How many, and when (UTC time)', fields: ['quantity', 'observedAt'] },
  { words: 'Loot or kill, and a normal or raid instance', fields: ['kind', 'sourceKind', 'instance'] },
  { words: 'Your game server', fields: ['server'] },
  { words: "The wiki's page names for that zone, mob and item, when the app knows them", fields: ['zoneTitle', 'npcTitle', 'itemTitle'] },
  { words: "The app's version, its wiki data version and the report format", fields: ['clientVersion', 'catalogVersion', 'schemaVersion'] },
  { words: 'Report and batch IDs: codes made from the report, so a resend is not counted twice', fields: ['id', 'batchId'] },
  { words: 'Your wiki account name, from the sign-in (the Bot password goes only to the wiki sign-in)', fields: ['lgname', 'lgpassword'] },
  { words: 'Your character name, if you turn this on', fields: ['characterName'] }
]

/** The credit switch's one sentence (owner, 2026-12-17: "sure" to an opt-in switch). */
export const CREDIT_NAME_SAID = "Send your character's name with your reports so the wiki can credit you"

/** What is never sent, said under the list. */
export const DROP_OBS_NEVER_SENT =
  'Never sent: chat, other log lines, file paths or your location (coordinates). Corpses and kills of your own characters and your group are left out.'

export const BOT_PASSWORDS_URL = 'https://eqlwiki.com/Special:BotPasswords'
export const DROP_DATABASE_URL = 'https://eqlwiki.com/Special:DropDatabase'
