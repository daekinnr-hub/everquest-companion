// The Dungeon Crawler's Reincarnation Token zone list is the Kunark FAQ's eight (Kunark plan item 8), and
// the card's rules line with it. The classic eight went with the date flag (owner, 2026-12-08: "no more
// feature flag around today's date").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KUNARK_TOKEN_CRAWL_ZONES, tokenCrawlZones, tokenRulesText, tokenZoneOf, tokenZones, towardText } from '../src/shared/levelingGuideToken'

test('token: the zone list is the FAQ eight, and the fastest five are summed', () => {
  assert.equal(KUNARK_TOKEN_CRAWL_ZONES.length, 8)
  assert.equal(tokenCrawlZones(), KUNARK_TOKEN_CRAWL_ZONES)
  const dc = [
    ['Kedge Keep', 2, 20],
    ['Chardok', 1, 30],
    ["Karnor's Castle 4 (Refined)", 1, 40],
    ['Old Sebilis', 1, 25],
    ['Howling Stones - Group', 1, 50],
    ['Kaesora', 1, 35]
  ] as const
  const after = tokenZones(dc)
  assert.equal(after.zonesRun, 5) // Kedge Keep does not count
  assert.equal(after.zones.find((z) => z.zone === 'Kedge Keep'), undefined)
  assert.deepEqual(
    after.zones.filter((z) => z.pick).map((z) => z.zone),
    ['Old Sebilis', 'Chardok', 'Kaesora', "Karnor's Castle", 'Howling Stones']
  )
  assert.equal(after.hoursPerToken, (25 + 30 + 35 + 40 + 50) / 60)
  // a caller may pass its own list
  assert.equal(tokenZones(dc, () => false, KUNARK_TOKEN_CRAWL_ZONES).zonesRun, 5)
})

test('token: the rules line names the Kunark zones and the 5 different zones rule', () => {
  assert.match(tokenRulesText(), /^Since Rulers of Kunark \(Dec 8\).* these Kunark zones/)
  assert.doesNotMatch(tokenRulesText(), /New Sebilis/)
  assert.match(tokenRulesText(), /5 different zones/)
})

test('token: a crawl counts under the list name whatever article or alias the zone line uses', () => {
  // the owner's log, 2026-12-08: `You have entered The City of Mist.` (crawl done 14:21:45) and
  // `You have entered The Ruins of Sebilis.` (crawl done 17:49:54)
  assert.equal(tokenZoneOf('The City of Mist'), 'City of Mist')
  assert.equal(tokenZoneOf('The Ruins of Sebilis'), 'Old Sebilis')
  assert.equal(tokenZoneOf("Karnor's Castle 4 (Refined)"), "Karnor's Castle")
  assert.equal(tokenZoneOf('Howling Stones - Group'), 'Howling Stones')
  const z = tokenZones([
    ['The City of Mist', 1, 40],
    ['The Ruins of Sebilis', 1, 50]
  ])
  assert.equal(z.zonesRun, 2)
  assert.deepEqual(
    z.zones.filter((r) => r.fastest).map((r) => r.zone),
    ['City of Mist', 'Old Sebilis']
  )
})

test('token: the running task line says N of 5 and how many are left, or that a token is held', () => {
  assert.equal(towardText([], false), 'Toward your next token: 0 of 5 crawls counted, 5 to go.')
  assert.equal(towardText(['Chardok', 'Kaesora'], false), 'Toward your next token: 2 of 5 crawls counted (Chardok, Kaesora), 3 to go.')
  assert.match(towardText(['Chardok'], true), /hold a token/)
})
