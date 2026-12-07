// A step of tests/e2e/quests.e2e.mts (owner, 2026-12-05: "why does my kill not register in the quest for
// lord?"; then "it should show i looted stuff from the corpse.. only way i can do that is if i was in the
// group that killed the guy"). WIRING ONLY: the real engine's loot row and credited kill reach a quest's
// kill step. The owner's own lines (tests/fixtures/quest-kill-credit.log, scrubbed): loot from Lord
// Grimrot's corpse, and a bound pet's killing blow on Inte Akera once the progression read comes round
// (useQuestEvidence.ts, at most 15 s). Both kills are for an item (owner, 2026-12-06: "you can't use an
// item you auto sold or auto destroyed"). Grimrot's soul, looted after the export, counts from the log until the next
// export (owner, 2026-12-06: "it should attempt to track from inventory export to next one"), so its step is done; Inte
// Akera's pet kill gave no soul, so that step stays to do and its From your log line says the kill. The rules are tests/questsKillEvidence.test.mts; the engine rows
// engine/crates/fold/tests/quest_kill_credit.rs.

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import type { FixtureLog } from './logFixture.mjs'
import { NODE, nodeSel, openQuest, shoot } from './questsSteps.mjs'

const TORRID = 'The Torrid Corruptor'
const CORPSE_LOOT = ["--You have looted a Burning Soul of the Pestilent from Lord Grimrot's corpse.--", "--You have looted a Pestilence Scythe +1 from Lord Grimrot's corpse.--"]
/** Inte Akera's kill step, keyed by the soul it yields. */
const INTE_KEY = 'i:burning soul of the virtuous'
const PET_KILL = ["Garer told you, 'Attacking Inte Akera Master.'", 'Inte Akera has been slain by Garer!']

const stateOf = (page: Page, key: string): Promise<string | null> => page.evaluate((s) => document.querySelector(s)?.getAttribute('data-state') ?? null, nodeSel(key))

/** The key of the kill node naming this NPC, or null. */
const killKey = (page: Page, npc: string): Promise<string | null> =>
  page.evaluate(
    ([sel, name]) => [...document.querySelectorAll(`${sel}[data-kind="kill"]`)].find((e) => (e.textContent ?? '').includes(name))?.getAttribute('data-key') ?? null,
    [NODE, npc] as const
  )

/** Open the node's panel and read its "From your log" line once it says `want` (any line when absent). */
async function logLine(page: Page, key: string, want = '', timeoutMs = 10_000): Promise<string> {
  await page.click(nodeSel(key))
  await page.waitForSelector('[data-testid="quest-node-panel"]', { timeout: 10_000 })
  const text = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-log"]')?.textContent ?? ''), (t) => t !== '' && t.includes(want), { timeoutMs })
  await page.keyboard.press('Escape')
  return text
}

export async function stepKillEvidence(page: Page, log: FixtureLog): Promise<void> {
  if (!check('The Torrid Corruptor opens for the kill steps', await openQuest(page, TORRID))) return
  const grimrot = await settle(() => killKey(page, 'Lord Grimrot'), (k) => k !== null, { timeoutMs: 15_000 })
  if (!check('the quest draws its Kill Lord Grimrot step', grimrot !== null)) return
  log.append(...CORPSE_LOOT)
  const said = await logLine(page, grimrot, 'Lord Grimrot', 30_000)
  // the drops were looted after the export: one quiet line under the items names them (owner, 2026-12-06: "maybe we
  // don't be so annoying about this message?")
  const since = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-held-export"]')?.textContent ?? ''), (t) => t.includes('Pestilence Scythe'), { timeoutMs: 15_000 })
  check('the quiet line under the quest items says the drops looted since the export are counted from the log', since.includes('counted from your log since your export') && since.includes('/outputfile inventory'), since)
  await page.mouse.move(0, 0)
  await shoot(page, 'held-export-looted-since', '[data-testid="quest-held-export"]')
  check("loot from Lord Grimrot's corpse reaches the kill step's From your log", said.includes('Lord Grimrot'), said)
  const grimrotState = await settle(() => stateOf(page, grimrot), (s) => s === 'done', { timeoutMs: 30_000 })
  check('…and the drops looted after the export count until the next export: the step is done', grimrotState === 'done', String(grimrotState))
  log.append(...PET_KILL)
  const pet = await logLine(page, INTE_KEY, 'Killed by your pet', 45_000)
  check("a bound pet's killing blow reaches Inte Akera's kill step", pet.includes('Killed by your pet'), pet)
  check('…which, its soul not in the export, stays to do and says so', (await stateOf(page, INTE_KEY)) !== 'done' && pet.includes('Burning Soul of the Virtuous is not in your inventory export'), pet)
}
