// spellOfferWatch.ts - spell scrolls other players offer in chat, told to the main window (owner, 2026-12-16, on PR #35:
// "other people using the app ... would read it and automatically process any alerts for them"; "any channel can be read").
// An app-owned raw alert asks the engine for the live lines that open with one of the offer's two markers or name a
// `Spell:` or `Song:` item (dataServer/ownFires.ts: never listed, never sounded), so no other chat is looked at. Ids are
// named from the player's own spells_us.txt and names are kept only when the app's spell list or that file has them: nothing
// a player typed goes any further. A line in the player's own words goes back to the engine, whose trade reader says what it offers
// (`knowledge.trade`). Which of them matter is the window's call (features/spells/SpellOfferWatcher.tsx).

import { IPC } from '../shared/ipc'
import type { AlertDef } from '../shared/types'
import type { FireMessage } from '../shared/dataServer/protocol.generated'
import { spellClassesOf } from '../shared/spellLevels'
import { foldName } from '../shared/spellKey'
import { chatLineOf, parseSpellOffer, SPELL_OFFER_LINE_REGEX, type OfferedSpell, type RawSpellOffer, type SpellOffer } from '../shared/spellOffers'
import { spellsByAnyName } from '../shared/spellRenames'
import { appSpellDb } from './appSpellDb'
import { DEFAULT_ALERT_PACK_ID, DEFAULT_ALERT_SOUNDS } from './data/defaultPacks'
import { engineRequest } from './dataServer/engineClientHost'
import { setOwnFires } from './dataServer/ownFires'
import { logError } from './errorLog'
import { clientScrollsIn, clientSpellsNamed, spellsByIds } from './spellIds'
import { getMainWindow } from './windows'

const OFFER_DEF: AlertDef = {
  id: 'eqc-spell-offer-lines',
  name: 'EQ Companion spell offers',
  enabled: true,
  trigger: { type: 'raw', regex: SPELL_OFFER_LINE_REGEX },
  // Required by the def's shape; a taken fire plays nothing.
  sound: { packId: DEFAULT_ALERT_PACK_ID, soundId: DEFAULT_ALERT_SOUNDS.buffWearsOff },
  cooldownMs: 0
}

type Named = Omit<OfferedSpell, 'classes'>

/**
 * The offered spells as the app spells them, once each, with their classes: the wiki's list first, then the player's own
 * spell file for one the wiki has no page or no class for (Wind of Tashanian, 2026-12-16). In neither: left out.
 */
async function knownSpells(named: readonly Named[]): Promise<OfferedSpell[]> {
  const wiki = spellsByAnyName(appSpellDb().spells)
  const client = new Map((await clientSpellsNamed(named.map((n) => n.name))).map((s) => [foldName(s.name), s]))
  const found = new Map<string, OfferedSpell>()
  for (const n of named) {
    const fold = foldName(n.name)
    const name = wiki.get(fold)?.name ?? client.get(fold)?.name
    if (name !== undefined && !found.has(name)) found.set(name, { ...n, name, classes: spellClassesOf(wiki.get(fold)?.classes, client.get(fold)?.classes) })
  }
  return [...found.values()]
}

function tell(offer: SpellOffer): void {
  const w = getMainWindow()
  if (offer.spells.length > 0 && w && !w.isDestroyed()) w.webContents.send(IPC.onSpellOffer, offer)
}

/** A message this app wrote, on another player's PC. */
async function tellMarked(raw: RawSpellOffer, ts: number): Promise<void> {
  const names = raw.ids.length > 0 ? (await spellsByIds(raw.ids)).map((r) => r.name) : raw.names
  tell({ who: raw.who, channel: raw.channel, ts, spells: await knownSpells(names.map((name) => ({ name }))) })
}

/** A line in the player's own words. */
async function tellSpoken(line: string, ts: number): Promise<void> {
  const said = chatLineOf(line)
  if (said === null) return
  const { scrolls } = await engineRequest('knowledge.trade', { message: said.text, spells: await clientScrollsIn(said.text) })
  const spells = await knownSpells(scrolls.map(({ spell, ...deal }) => ({ name: spell, ...deal })))
  tell({ who: said.who, channel: said.channel, ts, spells, chat: true })
}

function takeOfferFire(fire: FireMessage): boolean {
  if (fire.rule !== OFFER_DEF.name) return false
  const raw = parseSpellOffer(fire.message)
  // An engine that went away mid-question loses this one offer; the next line is asked afresh.
  const told = raw === null ? tellSpoken(fire.message, fire.at) : tellMarked(raw, fire.at)
  told.catch((e: unknown) => { logError('main:spellOffers', e) })
  return true
}

export function registerSpellOfferWatch(): void {
  setOwnFires('spellOffers', [OFFER_DEF], takeOfferFire)
}
