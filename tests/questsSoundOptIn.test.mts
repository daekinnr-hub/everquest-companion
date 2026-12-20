// Sound in the Quests area is opt-in (owner, relayed 2026-12-02: "noises? we play audible alerts???
// this better be opt in"): the three quest item alerts are seeded at volume 0, the first build's
// sounding ones are silenced once unless the player chose a volume of their own, a zero-gain alert
// plays nothing and takes no coalescing window, and the banner (which covers the game) starts off for
// the loot note and the loss (the Event log line says them).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QUEST_ITEM_ALERT_IDS, recolorQuestItemAlertsOnce, recoloredQuestItemAlert, silencedQuestItemAlert, silenceQuestItemAlertsOnce, withQuestItemAlerts } from '../src/main/alertQuestItemSeed'
import { alertGain } from '../src/renderer/src/features/alerts/audioThrottle'
import { alertShowsOnScreen } from '../src/shared/alertBanner'
import type { CachedStore } from '../src/main/storeCache'
import type { StoreShape } from '../src/main/storeShape'
import type { AlertDef } from '../src/shared/types'

const copySeed = (seeds: readonly AlertDef[]): AlertDef[] => seeds.map((a) => ({ ...a }))

function stubStore(data: Record<string, unknown> = {}): Pick<CachedStore<StoreShape>, 'get' | 'set'> {
  return {
    get: (k: string): unknown => data[k],
    set: (k: string, v: unknown): void => {
      data[k] = v
    }
  } as unknown as Pick<CachedStore<StoreShape>, 'get' | 'set'>
}

/** The three alerts as the first build seeded them: the loot note at 0.35, the offer always playing. */
function firstBuild(): AlertDef[] {
  return withQuestItemAlerts([], undefined, copySeed).map((d) => {
    const old: AlertDef = { ...d }
    delete old.volume
    if (d.id === 'quest-item-keep') old.volume = 0.35
    if (d.id === 'quest-item-offer') old.alwaysPlay = true
    return old
  })
}

const other: AlertDef = { id: 'mine', name: 'Mine', enabled: true, trigger: { type: 'app', signal: 'bossDefeat' }, sound: { packId: 'p', soundId: 's' } }

test('a fresh seed: every quest item alert is silent, and keeps its message', () => {
  for (const d of withQuestItemAlerts([], undefined, copySeed)) {
    assert.equal(d.volume, 0, d.id)
    assert.ok((d.bannerText ?? '') !== '', `${d.id} still has its words`)
    assert.equal(d.enabled, true)
  }
})

test('the first build\'s alerts come out silent; a volume the player chose stands', () => {
  const data: Record<string, unknown> = {}
  const list = [other, ...firstBuild()]
  const next = silenceQuestItemAlertsOnce(list, stubStore(data))
  assert.equal(data.alertQuestItemQuiet, true)
  assert.deepEqual(next.filter((d) => QUEST_ITEM_ALERT_IDS.includes(d.id as never)).map((d) => d.volume), [0, 0, 0])
  assert.equal(next.find((d) => d.id === 'quest-item-offer')?.alwaysPlay, undefined, 'the first build\'s always-play goes with the sound')
  assert.equal(next[0], other, 'other alerts untouched')
  assert.deepEqual(data.alerts, next, 'written back')
  // once only: a sound the player turns on afterwards stays on
  const loud = next.map((d) => (d.id === 'quest-item-keep' ? { ...d, volume: 0.35 } : d))
  assert.equal(silenceQuestItemAlertsOnce(loud, stubStore(data)), loud)
})

test('what counts as the player\'s own choice', () => {
  const [keep, offer] = firstBuild()
  assert.ok(keep && offer)
  assert.equal(silencedQuestItemAlert({ ...keep, volume: 0.6 }).volume, 0.6, 'a moved slider')
  assert.equal(silencedQuestItemAlert({ ...keep, volume: 1 }).volume, 1, 'the loot note raised to full')
  assert.equal(silencedQuestItemAlert({ ...offer, volume: 1 }).volume, 0, 'a full offer saved through the dialog cannot be told from the seed: silenced')
  assert.equal(silencedQuestItemAlert({ ...offer, volume: 0.8 }).volume, 0.8)
  assert.equal(silencedQuestItemAlert({ ...offer, audio: 'speech' }).volume, undefined, 'a spoken alert was chosen')
  assert.equal(silencedQuestItemAlert(other), other)
})

test('a fresh install: the silencing pass changes nothing', () => {
  const data: Record<string, unknown> = {}
  const fresh = withQuestItemAlerts([], undefined, copySeed)
  assert.equal(silenceQuestItemAlertsOnce(fresh, stubStore(data)), fresh)
  assert.equal(data.alerts, undefined, 'nothing written')
})

test('zero gain plays nothing; the gain is the global volume times the alert\'s', () => {
  assert.equal(alertGain(0, 0.7), 0)
  assert.equal(alertGain(undefined, 0.5), 0.5)
  assert.equal(alertGain(0.5, 0.5), 0.25)
  assert.equal(alertGain(3, 1), 1)
  assert.equal(alertGain(Number.NaN, 1), 0)
})

test('the banner: the loot note and the loss start off screen (the Event log says them), the offer on', () => {
  const [keep, offer, lost] = withQuestItemAlerts([], undefined, copySeed)
  assert.ok(keep && offer && lost)
  assert.equal(alertShowsOnScreen(keep), false)
  assert.equal(alertShowsOnScreen(lost), false)
  assert.equal(alertShowsOnScreen(offer), true)
  assert.equal(alertShowsOnScreen({ ...keep, showOnScreen: true }), true, 'the row toggle still wins')
})

test('the new default colours: the loot note orange, the loss red, the offer red (owner 2026-12-06)', () => {
  const seeded = Object.fromEntries(withQuestItemAlerts([], undefined, copySeed).map((d) => [d.id, d.bannerColor]))
  assert.deepEqual(seeded, { 'quest-item-keep': 'orange', 'quest-item-offer': 'red', 'quest-item-lost': 'red' })
})

test('an install on the old default colours moves once; a colour the player picked stands', () => {
  const oldKeep: AlertDef = { ...firstBuild()[0], bannerColor: 'green' }
  const oldLost: AlertDef = { ...firstBuild()[2], bannerColor: 'orange' }
  const offer = firstBuild()[1]
  assert.equal(oldKeep.id, 'quest-item-keep')
  assert.equal(oldLost.id, 'quest-item-lost')
  const data: Record<string, unknown> = {}
  const next = recolorQuestItemAlertsOnce([other, oldKeep, offer, oldLost], stubStore(data))
  assert.deepEqual(next.map((d) => d.bannerColor), [undefined, 'orange', 'red', 'red'])
  assert.equal(data.alertQuestItemRecolor, true)
  assert.deepEqual(data.alerts, next, 'the moved list is stored')
  assert.equal(next[2], offer, 'the offer was already red: the same def')
  // the player's own colours
  assert.equal(recoloredQuestItemAlert({ ...oldKeep, bannerColor: 'blue' }).bannerColor, 'blue')
  assert.equal(recoloredQuestItemAlert({ ...oldLost, bannerColor: 'yellow' }).bannerColor, 'yellow')
  assert.equal(recoloredQuestItemAlert({ ...oldKeep, bannerColor: 'default' }).bannerColor, 'default')
  // once: a player who sets the loot note back to green after the move keeps it
  const again = [other, { ...oldKeep, bannerColor: 'green' as const }]
  assert.equal(recolorQuestItemAlertsOnce(again, stubStore(data)), again)
})

test('an install with nothing to move still records that the move ran', () => {
  const data: Record<string, unknown> = {}
  const fresh = withQuestItemAlerts([], undefined, copySeed)
  assert.equal(recolorQuestItemAlertsOnce(fresh, stubStore(data)), fresh)
  assert.equal(data.alertQuestItemRecolor, true)
  assert.equal(data.alerts, undefined, 'nothing written')
})
