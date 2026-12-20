// A CLASS'S HP AND MANA AT A LEVEL from the client's Resources/basedata.txt (src/shared/classPools.ts), and Best in
// slot's HP and Mana a point that read it (tierWeights.conversionsFor).
//
// WHAT IS PINNED HERE:
//   1. The reader: ten caret numbers a row, the client's class number in spells_us.txt's class order, a line that is
//      not a row skipped.
//   2. The points: STA counts in the two largest class pools (by base HP), mana one pool per casting stat x the
//      classic 2.5 band; a class with no row (or none picked) leaves the classic formula in force.
//   3. Against the install's own file, when there is one (Daybreak's file is never committed: without it these skip):
//      the columns' meaning, and the owner's Perfect Self readings of 2026-12-12 against the file's level curve.
//
// Run: `node --import tsx --test tests/classPools.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { HP_POOLS_COUNTED, MANA_BAND_100_200, classPool, classPoolTable, parseBaseData, poolPoints, type ClassPoolRow } from '../src/shared/classPools.ts'
import { MANA_STAT, conversionsFor } from '../src/shared/planner/tierWeights.ts'
import type { ClassAbbr } from '../src/shared/classCombo.ts'

const manaStat = (c: ClassAbbr): 'INT' | 'WIS' | undefined => MANA_STAT[c]

// Made-up numbers in the file's shape (level ^ class ^ hp ^ mana ^ end ^ two unread ^ hp/STA ^ mana/point ^ end factor).
const SAMPLE = [
  '55^1^1750^0^1050^7^15^5.833^0^5.25^', // WAR
  '55^7^1488^0^1050^7^15^4.958^0^5.25^', // MNK
  '55^10^1488^1050^501^7^15^4.958^5.25^3.575^', // SHM
  '55^12^1400^1050^285^7^15^4.667^5.25^1.375^', // WIZ
  '55^13^1400^1050^285^7^15^4.667^5.0^1.375^', // MAG, a smaller made-up mana factor
  '#a comment',
  '55^17^1^1^1^1^1^1^1^1^', // no 17th class
  '55^2^oops^0^0^0^0^0^0^0^',
  ''
].join('\r\n')

test('a row is ten caret numbers, its class the client class number in spells_us.txt order', () => {
  const rows = parseBaseData(SAMPLE)
  assert.deepEqual(
    rows.map((r) => r.cls),
    ['WAR', 'MNK', 'SHM', 'WIZ', 'MAG']
  )
  const shm = rows[2]
  assert.deepEqual(shm, { level: 55, cls: 'SHM', hp: 1488, mana: 1050, end: 501, hpPerSta: 4.958, manaPerPoint: 5.25, endFactor: 3.575 } satisfies ClassPoolRow)
  assert.equal(classPool(classPoolTable(rows), 'WIZ', 55)?.hp, 1400)
  assert.equal(classPool(classPoolTable(rows), 'WIZ', 54), undefined)
})

test('STA counts in the two largest class pools; mana is one pool per casting stat at 2.5 a point', () => {
  const table = classPoolTable(parseBaseData(SAMPLE))
  assert.equal(HP_POOLS_COUNTED, 2)
  const trio = poolPoints(table, ['WAR', 'MNK', 'SHM'], 55, manaStat)
  assert.ok(trio !== undefined)
  // WAR 5.833 + one of the two 4.958 pools (MNK and SHM tie); never all three, never WAR alone.
  assert.equal(trio.hpPerSta.toFixed(3), (5.833 + 4.958).toFixed(3))
  assert.equal(trio.hpPools[0], 'WAR')
  assert.equal(trio.hpPools.length, 2)
  assert.equal(trio.manaPerWis, 5.25 * MANA_BAND_100_200)
  assert.equal(trio.manaPerInt, 0)
  // Two INT classes: the better one's factor, not their sum (no evidence for more than one mana pool).
  const casters = poolPoints(table, ['WIZ', 'MAG'], 55, manaStat)
  assert.equal(casters?.manaPerInt, 5.25 * 2.5)
  assert.equal(casters?.manaPerWis, 0)
  assert.equal(poolPoints(table, ['WAR'], 55, manaStat)?.hpPerSta, 5.833)
})

test('no row for a class, or no class picked: the classic formula stays in force', () => {
  const table = classPoolTable(parseBaseData(SAMPLE))
  assert.equal(poolPoints(table, ['WAR', 'CLR'], 55, manaStat), undefined)
  assert.equal(poolPoints(table, [], 55, manaStat), undefined)
  const classic = conversionsFor(['WAR', 'CLR'], 55)
  assert.deepEqual(conversionsFor(['WAR', 'CLR'], 55, table), classic)
  assert.equal(classic.hpPools, undefined)
  assert.equal(conversionsFor(['WAR', 'MNK', 'SHM'], 55, table).hpPools?.length, 2)
  assert.equal(conversionsFor(['WAR', 'MNK', 'SHM'], 50, table).hpPerSta, conversionsFor(['WAR', 'MNK', 'SHM'], 50).hpPerSta)
})

// ---- the install's own file ---------------------------------------------------------------------------------------

const BASEDATA = process.env.EQ_BASEDATA ?? 'C:/Users/Public/Daybreak Game Company/Installed Games/EverQuest Legends/Resources/basedata.txt'
const HAVE_CLIENT = existsSync(BASEDATA)
const NO_CLIENT = !HAVE_CLIENT && 'no client Resources/basedata.txt'
let installRows: ClassPoolRow[] | null = null
function install(): ClassPoolRow[] {
  installRows ??= parseBaseData(readFileSync(BASEDATA, 'latin1'))
  return installRows
}

test('the install: 16 classes x 130 levels; the pure melee have no mana; HP per STA is HP/300 and mana per point mana/200 to 80', { skip: NO_CLIENT }, () => {
  const rows = install()
  assert.equal(rows.length, 16 * 130)
  // (Past 85 the monk's row states a mana factor of 9 beside its 0 mana: live's own data, far above Legends' cap.)
  for (const r of rows.filter((x) => ['WAR', 'MNK', 'ROG', 'BER'].includes(x.cls) && x.level <= 80)) assert.equal(r.mana + r.manaPerPoint, 0, `${r.cls} ${String(r.level)}`)
  for (const r of rows.filter((x) => x.level <= 80)) {
    assert.ok(Math.abs(r.hpPerSta - r.hp / 300) < 0.0035, `${r.cls} ${String(r.level)} HP`)
    assert.ok(Math.abs(r.manaPerPoint - r.mana / 200) < 0.0035, `${r.cls} ${String(r.level)} mana`)
  }
  const war = classPool(classPoolTable(rows), 'WAR', 55)
  assert.deepEqual([war?.hp, war?.hpPerSta], [1750, 5.833])
})

// The owner's Perfect Self heals (50% of maximum health by the client's own text, dbstr_us.txt 74134) on 2026-12-12,
// WAR/MNK/WIZ while the wizard levelled (WAR and MNK at 55), each read after the ding it follows: displayed level,
// heal. MEASURED.md "Class pools" has the lines.
const SWEEP: readonly (readonly [number, number])[] = [
  [35, 2023],
  [36, 2075],
  [38, 2180],
  [40, 2285],
  [41, 2390],
  [42, 2495],
  [44, 2706]
]

test("the owner's maximum HP follows the file's level curve at the displayed level, to 2 HP", { skip: NO_CLIENT }, () => {
  const table = classPoolTable(install())
  // Every class's pool is its base x (1 + STA'/300) here, so the trio's HP is (the counted bases) x k + c for one k and c.
  const xs = SWEEP.map(([level]) => {
    const bases = (['WAR', 'MNK', 'WIZ'] as const).map((c) => classPool(table, c, level)?.hp ?? NaN).sort((a, b) => b - a)
    return bases[0] + bases[1]
  })
  const ys = SWEEP.map(([, heal]) => 2 * heal)
  const n = xs.length
  const mx = xs.reduce((s, v) => s + v, 0) / n
  const my = ys.reduce((s, v) => s + v, 0) / n
  const k = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0)
  const c = my - k * mx
  for (let i = 0; i < n; i++) assert.ok(Math.abs(k * xs[i] + c - ys[i]) <= 2, `level ${String(SWEEP[i][0])}: ${String(k * xs[i] + c)} for ${String(ys[i])}`)
  // k = 1 + STA'/300 (Natural Durability aside): the two largest pools need STA' about 382; all three would need
  // about 176 and WAR alone about 961, where his own 119 STA and 202 on his gear already make 321 before buffs.
  const staTwo = (k - 1) * 300
  assert.ok(staTwo > 321 && staTwo < 450, `STA' ${String(staTwo)}`)
})
