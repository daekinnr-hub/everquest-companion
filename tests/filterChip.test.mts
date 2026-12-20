// The app's one filter chip (components/FilterChip.tsx, owner 2026-12-16: "we need to conform, some pages have buttons
// for filters, some have toggles"): pressed and filled when on, its count after the label, a reason when it cannot be used;
// and no filter switch comes back outside the settings screens.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { withReactGlobal } from './reactGlobal.mts'
import { FilterChip, type FilterChipProps } from '../src/renderer/src/components/FilterChip'

const draw = (p: Partial<FilterChipProps>): string => renderToStaticMarkup(createElement(FilterChip, { label: 'Show done', on: false, onChange: () => undefined, testId: 'c', ...p }))

test('on is pressed and filled, off is neither', (t) => {
  withReactGlobal(t)
  assert.match(draw({ on: true }), /aria-pressed="true"/)
  assert.match(draw({ on: true }), /MuiChip-filled/)
  assert.match(draw({}), /aria-pressed="false"/)
  assert.match(draw({}), /MuiChip-outlined/)
})

test('the count follows the label, and a chip that cannot be used says why around it', (t) => {
  withReactGlobal(t)
  assert.match(draw({ count: 1234 }), /Show done \(1,234\)/)
  assert.match(draw({ count: null }), /Show done \(…\)/)
  assert.match(draw({ disabled: true, title: 'No zone yet' }), /<span[^>]* title="No zone yet"/)
})

// A Switch is for a setting (AGENTS.md "UI conventions", WHICH CONTROL). Each file here draws one; a new one is either a
// setting, and joins the list with its reason, or a filter, and is a FilterChip.
const ALLOWED = new Map([
  ['components/ExportsMenu.tsx', 'the export reminder on or off'],
  ['features/aa/AaUnspentLine.tsx', 'the cap warning on or off'],
  ['features/alerts/AlertList.tsx', 'an alert on or off'],
  ['features/alerts/AlertsToolbar.tsx', 'mute, always play all'],
  ['features/alerts/BannerBlock.tsx', 'an alert\'s banner'],
  ['features/alerts/SpeechBlock.tsx', 'an alert\'s speech'],
  ['features/bazaar/BazaarWatchPanel.tsx', 'a watch on or off'],
  ['features/buffs/BuffOverlayOptions.tsx', 'saved timer-window settings, not filters on this page'],
  ['features/buffs/BuffsView.tsx', 'what the timer windows track'],
  ['features/buffs/UnknownSourceSwitch.tsx', 'what the engine tracks'],
  ['features/chat/ChatNoiseDialog.tsx', 'a noise rule on or off'],
  ['features/chat/ChatView.tsx', 'the profanity mask'],
  ['features/gear/BisView.tsx', 'what the sheet is worked out from: my buffs, Ambidexterity'],
  ['features/overview/BazaarSearchForm.tsx', 'a widget\'s saved settings'],
  ['features/pets/PetsPlan.tsx', 'how off-hand swings are counted'],
  ['features/quests/QuestEpicKeepFold.tsx', 'the epic keep warnings'],
  ['features/quests/QuestNodePanel.tsx', 'a step done by hand'],
  ['features/spells/SpellOfferWants.tsx', 'which offers are told, in the Event log or as an alert'],
  ['features/spells/SuggestedSpellSet.tsx', 'ranks in the copied text and on the overlay']
])

// A chip whose fill follows a state is a pressed filter (FilterChip) or a pressed view (ViewToggle), unless it is here.
const OWN_DRAWN = new Map([
  ['components/EraFilterChip.tsx', 'opens the era menu'],
  ['components/FilterChip.tsx', 'the filter chip itself'],
  ['features/alerts/AlertGroupsPanel.tsx', 'what was done'],
  ['features/alerts/SuggestSections.tsx', 'what was made'],
  ['features/character/SlotGrid.tsx', 'a socket, filled or empty'],
  ['features/gaps/SpellVendorUpdates.tsx', 'what was done'],
  ['features/gear/GearPickers.tsx', 'opens the Columns and Filters menus'],
  ['features/inventory/InventoryView.tsx', "a row's Keep and Junk marks"],
  ['features/leveling/BestSpellsSearch.tsx', 'a class of yours'],
  ['features/leveling/NewAtLevelPanel.tsx', 'a class of yours'],
  ['features/leveling/UnlockList.tsx', 'a class of yours'],
  ['features/macros/ButtonSelection.tsx', 'fills the tag box'],
  ['features/macros/MacroEditor.tsx', "the macro's own tags"],
  ['features/chat/ChatTellsPanel.tsx', 'the channels, as on the Chat tab'],
  ['features/chat/ChatView.tsx', 'the channels: a left-out one is struck through'],
  ['features/maps/MapToolbar.tsx', 'says the map is pinned'],
  ['features/maps/MapTravelCard.tsx', 'a port you can use'],
  ['features/overview/FriendsOnline.tsx', 'seen online'],
  ['features/planner/EffectRows.tsx', 'a class that can use it'],
  ['features/planner/PlannerChips.tsx', 'how far along it is'],
  ['features/posky/ClassUnlockList.tsx', 'unlocked'],
  ['features/posky/QuestAccordion.tsx', 'a favorite'],
  ['features/profiles/ClassPicker.tsx', 'the classes of a profile'],
  ['features/spells/LoadoutParty.tsx', 'opens the Add row'],
  ['features/spells/SpellPage.tsx', 'a class of yours'],
  // not looked at yet (2026-12-16)
  ['features/aa/AaCards.tsx', 'follow-up'],
  ['features/aa/AaSpecial.tsx', 'follow-up'],
  ['features/buffs/BuffsView.tsx', 'follow-up']
])

function filesWith(text: string, dir = 'src/renderer/src', at = ''): string[] {
  return readdirSync(join(dir, at)).flatMap((f) => {
    const rel = at === '' ? f : `${at}/${f}`
    if (statSync(join(dir, rel)).isDirectory()) return rel === 'features/preferences' ? [] : filesWith(text, dir, rel)
    return f.endsWith('.tsx') && readFileSync(join(dir, rel), 'utf8').includes(text) ? [rel] : []
  })
}

test('no list filter is a switch', () => {
  assert.deepEqual(filesWith('<Switch').sort(), [...ALLOWED.keys()].sort())
})

test('no feature draws its own filter chip', () => {
  assert.deepEqual(filesWith("? 'filled' : 'outlined'").sort(), [...OWN_DRAWN.keys()].sort())
})
