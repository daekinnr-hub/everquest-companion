// questOverlayGrab - the Quest overlay's Grab from bank list (owner 2026-12-16; shared/quests/questGrab.ts): the plan's,
// read off the payload the main window writes, for the player standing at the bank. The same rows and the same ticks as
// the tab's list (features/quests/QuestGrabButton.tsx).
//
// MUI-FREE, plain divs and inline styles, like every file in this bundle.

import type { JSX } from 'react'
import { QUEST_GRAB_NOTE, questGrabFor, questGrabTicked, type QuestGrab, type QuestGrabRow, type QuestGrabTicks } from '@shared/quests/questGrabList'
import { GOOD_BAD_STANDARD, goodBadVar } from '@shared/goodBad'
import { formatDateTime } from '../lib/formatDate'
import { setQuestGrabTick } from '../features/quests/questGrabTicks'

const DIM = 'rgba(255,255,255,0.5)'
const ACCENT = '#e2c96b'
const GOOD = goodBadVar('good', GOOD_BAD_STANDARD.good)

const time = (ms: number): string => formatDateTime(ms, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function Row({ r, grab, ticks, interactive }: { r: QuestGrabRow; grab: QuestGrab; ticks: QuestGrabTicks; interactive: boolean }): JSX.Element {
  const done = questGrabTicked(ticks, grab, r)
  return (
    <div data-testid="quest-overlay-grab-row" data-key={r.key} data-done={done ? 'true' : 'false'} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, padding: '2px 4px', fontSize: 11, lineHeight: 1.3, opacity: done ? 0.5 : 1 }}>
      <input type="checkbox" aria-label={`${r.name}: fetched`} checked={done} disabled={!interactive} onChange={(e) => setQuestGrabTick(grab, r, e.target.checked)} style={{ width: 13, height: 13, margin: '1px 0 0', flexShrink: 0, accentColor: '#5fbf72' }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ textDecoration: done ? 'line-through' : 'none' }}>
          <b>{r.take} ×</b> {r.name}
          {r.slots.length > 0 && <span style={{ color: ACCENT }}>{` · ${r.slots.join('; ')}`}</span>}
        </div>
        <div style={{ color: DIM, fontSize: 9.5 }}>
          {questGrabFor(r)}
          {r.ready && <span style={{ color: GOOD }}> · Ready after this</span>}
        </div>
      </div>
    </div>
  )
}

export function QuestOverlayGrab({ grab, ticks, interactive }: { grab: QuestGrab; ticks: QuestGrabTicks; interactive: boolean }): JSX.Element {
  return (
    <div data-testid="quest-overlay-grab-list">
      {grab.places.map((p) => (
        <div key={p.place}>
          <div data-testid="quest-overlay-grab-place" style={{ fontSize: 9.5, fontWeight: 700, color: ACCENT, padding: '4px 4px 1px' }}>
            {p.label}
            {p.from !== undefined && <span style={{ color: DIM, fontWeight: 400 }}>{` from your ${time(p.from)} export`}</span>}
          </div>
          {p.rows.map((r) => (
            <Row key={r.key} r={r} grab={grab} ticks={ticks} interactive={interactive} />
          ))}
        </div>
      ))}
      <div style={{ fontSize: 9.5, color: DIM, padding: '6px 4px 2px' }}>
        {grab.at !== undefined && `From your ${time(grab.at)} export. `}
        {QUEST_GRAB_NOTE}
      </div>
    </div>
  )
}
