// NOTHING IS HIDDEN WITHOUT A WAY BACK, on the Exaltations list (owner, 2026-12-15, AGENTS.md "UI conventions").
//
// `donorHidden` counts what each switchable rule ALONE keeps off the donor list (not out yet, releases unticked on
// the Era chip, no equipment slot, Usable by me, Helps these classes), for the "N hidden: <reason> · Show" lines the
// browser draws always, not only when the list is empty. Each case checks the count and that switching the rule
// off brings exactly those rows back. A fixture, like plannerFilter.test.mts: the rows state each case by hand.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { withReactGlobal } from './reactGlobal.mts'
import { eraView } from '../src/shared/eraView'
import { DEFAULT_FILTERS, type DonorRow, type DonorView } from '../src/renderer/src/features/planner/plannerData'
import { DonorHiddenNotes } from '../src/renderer/src/features/planner/DonorHiddenNotes'
import { donorHidden, donorShown, NOTHING_HIDDEN_BY_RULE, type DonorAsk } from '../src/renderer/src/features/planner/donorHidden'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { EquipSlot } from '../src/shared/planner/types'

function row(name: string, extra: Partial<DonorRow> = {}): DonorRow {
  return {
    key: name.toLowerCase(),
    name,
    slots: ['PRIMARY'] as EquipSlot[],
    classes: [],
    effect: `${name} Effect`,
    socket: 'click',
    tierRequired: 2,
    hasteLocked: false,
    quest: false,
    playerCrafted: false,
    eraTag: 'Classic',
    searchKey: name.toLowerCase(),
    ...extra
  }
}

const PLAIN = row('Plain Wand')
const SLOTLESS = row('Slotless Potion', { slots: [] })
const LATER = row('Later Wand', { eraTag: 'Velious' })
const BOTH = row('Later Potion', { slots: [], eraTag: 'Velious' })
const KUNARK = row('Kunark Wand', { eraTag: 'Kunark' })
const GODLY = row('Godly Wand', { deities: ['INNORUUK'] })
const WARRIOR = row('Warrior Wand', { classes: ['WAR'] })
const PROC = row('Proc Sword', { socket: 'proc', slots: [] })
const ROWS = [PLAIN, SLOTLESS, LATER, BOTH, KUNARK, GODLY, WARRIOR, PROC]
const TRIO: ClassAbbr[] = ['PAL', 'ENC', 'MNK']

const FILTERS = { ...DEFAULT_FILTERS, socket: 'click' as const, trioOnly: false }
const VIEW: DonorView = { eraOnly: true, nonEquip: false, wearer: { deity: 'KARANA', level: 30 } }
const ask = (over: Partial<DonorAsk> = {}): DonorAsk => ({ filters: FILTERS, planClasses: TRIO, view: VIEW, focus: null, ...over })
const shown = (a: DonorAsk): string[] => ROWS.filter(donorShown(a)).map((d) => d.name)

test('not out yet and no slot each count what they alone hide; a row both hide is counted under neither', () => {
  const a = ask()
  assert.deepEqual(donorHidden(ROWS, a), { ...NOTHING_HIDDEN_BY_RULE, notOut: 1, nonEquip: 1 })
  // Current era off brings back the one out-of-era wand; Non-equippable on brings back the one slotless potion.
  const eraOff = ask({ view: { ...VIEW, eraOnly: false } })
  assert.deepEqual(
    shown(eraOff).filter((n) => !shown(a).includes(n)),
    ['Later Wand']
  )
  assert.equal(donorHidden(ROWS, eraOff).notOut, 0)
  const slotsOn = ask({ view: { ...VIEW, nonEquip: true } })
  assert.deepEqual(
    shown(slotsOn).filter((n) => !shown(a).includes(n)),
    ['Slotless Potion']
  )
  assert.equal(donorHidden(ROWS, slotsOn).nonEquip, 0)
  // Another socket tab's slotless row is never counted on this one.
  assert.ok(!shown(slotsOn).includes('Proc Sword'))
})

test('a release unticked on the Era chip is its own count, apart from what is not out yet', () => {
  const view: DonorView = { ...VIEW, eraOnly: eraView(false, ['kunark']) }
  const a = ask({ view })
  assert.ok(!shown(a).includes('Kunark Wand'))
  assert.equal(donorHidden(ROWS, a).releases, 1)
  // Ticking Kunark again lists it.
  assert.ok(shown(ask({ view: { ...VIEW, eraOnly: eraView(false) } })).includes('Kunark Wand'))
})

test('Usable by me counts what you cannot use, and off it lists them again', () => {
  const a = ask({ view: { ...VIEW, hideUnusable: true } })
  // Godly (deity) and Warrior (class) are refused; Warrior is the class half of the same mark.
  assert.equal(donorHidden(ROWS, a).unusable, 2)
  const off = ask({ view: { ...VIEW, hideUnusable: false } })
  assert.ok(shown(off).includes('Godly Wand') && shown(off).includes('Warrior Wand'))
  assert.equal(donorHidden(ROWS, off).unusable, 0)
})

test('Helps these classes counts the donors none of the classes can wear', () => {
  const a = ask({ filters: { ...FILTERS, trioOnly: true } })
  assert.equal(donorHidden(ROWS, a).classes, 1)
  assert.ok(!shown(a).includes('Warrior Wand'))
  assert.ok(shown(ask()).includes('Warrior Wand'))
})

test('the search text is no rule: a row it refuses is counted nowhere', () => {
  const a = ask({ filters: { ...FILTERS, text: 'plain' } })
  assert.deepEqual(donorHidden(ROWS, a), NOTHING_HIDDEN_BY_RULE)
})

test('every rule off counts nothing', () => {
  const view: DonorView = { eraOnly: false, nonEquip: true, hideUnusable: false }
  assert.deepEqual(donorHidden(ROWS, ask({ view })), NOTHING_HIDDEN_BY_RULE)
})

test('the notes draw one "N hidden: <reason> · Show" line per rule, and nothing at all at zero', (t) => {
  withReactGlobal(t)
  const sw: [boolean, (v: boolean) => void] = [true, () => undefined]
  const props = { era: sw, nonEquip: sw, usable: sw, onShowClasses: () => undefined, focused: false }
  const html = renderToStaticMarkup(createElement(DonorHiddenNotes, { ...props, hidden: { ...NOTHING_HIDDEN_BY_RULE, notOut: 3, releases: 2, unusable: 1 } }))
  assert.match(html, /3 hidden: not out yet/)
  assert.match(html, /data-testid="planner-era-not-out-hidden-show"/)
  assert.match(html, /2 hidden: releases unticked on the Era chip/)
  assert.match(html, /data-testid="planner-era-releases-hidden-show"/, 'Show ticks every release (review 2026-12-16)')
  assert.match(html, /1 hidden: not usable by you/)
  assert.doesNotMatch(html, /planner-nonequip-hidden/)
  assert.equal(renderToStaticMarkup(createElement(DonorHiddenNotes, { ...props, hidden: NOTHING_HIDDEN_BY_RULE })), '')
})
