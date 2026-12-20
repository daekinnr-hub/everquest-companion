// spells/SpellOfferWatcher.tsx - another player offers spell scrolls (main/spellOfferWatch.ts): one line in the Event log for
// the ones this player wants, and the 'spellOffer' alert, which ships off (owner, 2026-12-16: "by default alerts off and only
// event log"). It draws nothing. Nothing is read until an offer arrives: the spellbook and the held scrolls are asked for by
// `Judge`, which is mounted for that offer and goes when it has answered.

import { useCallback, useEffect, useMemo, useState, type JSX } from 'react'
import { scrollSpellName } from '@shared/scrollSpell'
import { spellOfferLogEntry } from '@shared/quests/questItemLog'
import { newSpellOfferMemory, spellKeysOf, SPELL_OFFER_ALERT_ID, spellOfferCaptures, spellOfferLine, tellOffer, wantedSpells, type SpellOffer } from '@shared/spellOffers'
import { useSpellbookDump } from '../../lib/useSpellbookDump'
import { currentDefs, fireAppSignal } from '../alerts/player'
import { useOwnedProgress } from '../posky/ownedProgress'
import { logCharacterNow, useLogCharacter } from '../quests/questItemLogCharacter'
import { writeQuestItemLine } from '../quests/questItemLogStore'
import { spellOfferPrefsNow } from './spellOfferPrefs'

const memory = newSpellOfferMemory()
let seq = 0

const listening = (): boolean => spellOfferPrefsNow().log || currentDefs().some((d) => d.enabled && d.trigger.type === 'app' && d.trigger.signal === 'spellOffer')

/** What to say about one offer, given every spell the player has scribed or holds a scroll of. */
function report(offer: SpellOffer, have: ReadonlySet<string>): void {
  const prefs = spellOfferPrefsNow()
  const wanted = wantedSpells(offer, prefs, have)
  const { news, alert } = tellOffer(memory, logCharacterNow(), offer, wanted)
  if (!news) return
  const captures = spellOfferCaptures(offer, wanted, prefs)
  const line = spellOfferLine(captures)
  if (prefs.log) writeQuestItemLine(spellOfferLogEntry(line, currentDefs().find((d) => d.id === SPELL_OFFER_ALERT_ID), offer.ts, seq++), logCharacterNow())
  if (alert) fireAppSignal('spellOffer', line, captures)
}

/** Waits for the book and the held counts, reports the offers, and is done. No export of either is "nothing known to be had". */
function Judge({ offers, onDone }: { offers: readonly SpellOffer[]; onDone: (n: number) => void }): null {
  const { book } = useSpellbookDump()
  const [progress] = useOwnedProgress()
  const have = useMemo(() => {
    if (book === undefined || progress === null) return null
    const scrolls = Object.entries(progress.inventory ?? {}).flatMap(([item, n]) => (n > 0 ? (scrollSpellName(item) ?? []) : []))
    return new Set([...(book?.names ?? []), ...scrolls].flatMap(spellKeysOf))
  }, [book, progress])
  useEffect(() => {
    if (have === null) return
    for (const o of offers) report(o, have)
    onDone(offers.length)
  }, [have, offers, onDone])
  return null
}

export default function SpellOfferWatcher(): JSX.Element | null {
  useLogCharacter()
  const [waiting, setWaiting] = useState<readonly SpellOffer[]>([])
  useEffect(
    () =>
      window.eq.onSpellOffer((o) => {
        if (listening()) setWaiting((w) => [...w, o])
      }),
    []
  )
  const done = useCallback((n: number) => {
    setWaiting((w) => w.slice(n))
  }, [])
  return waiting.length === 0 ? null : <Judge offers={waiting} onDone={done} />
}
