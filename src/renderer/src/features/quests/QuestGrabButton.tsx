// quests/QuestGrabButton.tsx - "Grab from bank (N)" on a quest page's and the plan's steps bar, and the list it opens
// (owner 2026-12-16: "i think we need a Grab from bank button to see all the items i need to go snag from bank or dragon
// horde or whatever"). What is on it and where each item is: shared/quests/questGrab.ts. A row is ticked off as fetched;
// the Quest overlay shows the same list with the same ticks (overlay/questOverlayGrab.tsx).

import { Fragment, type JSX, useState } from 'react'
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { QUEST_GRAB_NOTE, questGrabFor, questGrabLeft, questGrabMixed, questGrabReady, questGrabText, questGrabTicked, type QuestGrab, type QuestGrabPlace, type QuestGrabRow, type QuestGrabTicks } from '@shared/quests/questGrabList'
import OutputKindLine from '../../components/OutputKindLine'
import { CopyButton } from '../combat/CopyButton'
import { useOwnedProgress } from '../posky/ownedProgress'
import type { QuestTabData } from './questData'
import { questAwayTime } from './QuestAwayTag'
import { setQuestGrabTick, useQuestGrabTicks } from './questGrabTicks'
import { useQuestStepView } from './questStepContext'
import { QuestItemButton } from './questUi'

export interface QuestGrabView {
  list: QuestGrab
  /** what the list is for: the quest's name, "your plan" */
  title: string
  onOpenItem: (name: string) => void
}

const dim = { color: 'text.secondary', fontSize: 12 } as const
const CHOICE_SX = { py: 0.25, px: 1.25, fontSize: 13, textTransform: 'none', lineHeight: 1.5 } as const

const refresh = (): void => {
  void window.eq.reloadInventory().catch(() => undefined)
}

interface RowsProps {
  view: QuestGrabView
  data: QuestTabData
  ticks: QuestGrabTicks
  /** an item's link was pressed: its panel opens beside the steps */
  onItem: (name: string) => void
}

function GrabRow({ r, view, data, ticks, onItem }: RowsProps & { r: QuestGrabRow }): JSX.Element {
  const done = questGrabTicked(ticks, view.list, r)
  const cell = { px: 1, py: 0.25, verticalAlign: 'middle' } as const
  const steps = `${r.for.join('\n')}${r.quests.length === 0 ? '' : `\n${r.quests.length === 1 ? 'Quest' : 'Quests'}: ${r.quests.join(', ')}`}`
  return (
    <Box component="tr" data-testid="quest-grab-row" data-key={r.key} data-done={done} sx={{ opacity: done ? 0.5 : 1, '& td': { ...cell, borderBottom: 1, borderColor: 'divider' } }}>
      <Box component="td" sx={{ width: 34 }}>
        <Checkbox size="small" checked={done} onChange={(e) => setQuestGrabTick(view.list, r, e.target.checked)} slotProps={{ input: { 'aria-label': `${r.name}: fetched` } }} sx={{ p: 0.25 }} />
      </Box>
      <Box component="td" sx={{ textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {r.take} ×
      </Box>
      <Box component="td" sx={{ textDecoration: done ? 'line-through' : 'none' }}>
        <QuestItemButton name={r.item} info={data.items[r.item]} tags={false} onOpen={onItem} />
      </Box>
      <Box component="td" data-testid="quest-grab-slot" sx={{ whiteSpace: 'nowrap' }}>
        {r.slots.map((s) => (
          <div key={s}>{s}</div>
        ))}
      </Box>
      <Box component="td" title={steps} sx={{ color: 'text.secondary' }}>
        {questGrabFor(r)}
      </Box>
      <Box component="td" sx={{ whiteSpace: 'nowrap', color: 'success.main', fontSize: 12 }}>
        {r.ready && (
          <span data-testid="quest-grab-ready" title="Everything else this step takes is on you, or on this list">
            Ready after this
          </span>
        )}
      </Box>
    </Box>
  )
}

/** A place's name, and the export it is from when the newest one does not have it. */
function PlaceHead({ p }: { p: QuestGrabPlace }): JSX.Element {
  return (
    <tr data-testid="quest-grab-place" data-place={p.place}>
      <Box component="td" colSpan={6} sx={{ pt: 1.5, pb: 0.5, px: 1, fontWeight: 600 }}>
        {p.label}
        {p.from !== undefined && (
          <Box component="span" sx={{ ...dim, fontWeight: 400 }}>
            {' '}
            from your {questAwayTime(p.from)} export
          </Box>
        )}
      </Box>
    </tr>
  )
}

/** [All | Ready now], only where it would leave something out and something in. */
function ReadyChoice({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }): JSX.Element {
  return (
    <ToggleButtonGroup exclusive size="small" value={on ? 'ready' : 'all'} onChange={(_e, v: 'ready' | 'all' | null) => v !== null && onChange(v === 'ready')} aria-label="Which items" data-testid="quest-grab-choice">
      <ToggleButton value="all" sx={CHOICE_SX}>All</ToggleButton>
      <ToggleButton value="ready" title="Only what makes a step ready once you have it" data-testid="quest-grab-ready-now" sx={CHOICE_SX}>Ready now</ToggleButton>
    </ToggleButtonGroup>
  )
}

function GrabDialog({ view, data, ticks, onClose }: Omit<RowsProps, 'onItem'> & { onClose: () => void }): JSX.Element {
  const [readyOnly, setReadyOnly] = useState(false)
  const [progress] = useOwnedProgress()
  const choice = questGrabMixed(view.list)
  const shown = choice && readyOnly ? questGrabReady(view.list) : view.list
  const onItem = (name: string): void => {
    onClose()
    view.onOpenItem(name)
  }
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth data-testid="quest-grab-dialog">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
        <Box component="span" sx={{ flexGrow: 1 }}>
          Grab from bank
          <Typography component="span" sx={{ ...dim, ml: 1 }}>
            for {view.title}
          </Typography>
        </Box>
        {choice && <ReadyChoice on={readyOnly} onChange={setReadyOnly} />}
        <CopyButton getText={() => questGrabText(shown, ticks, view.title)} title="Copy what is left as text" />
      </DialogTitle>
      <DialogContent>
        <OutputKindLine kind="inventory" why="This list is your last export." loadedAt={progress?.inventorySource?.readAt ?? null} onRefresh={refresh} testId="quest-grab-export" />
        <Typography component="div" data-testid="quest-grab-note" sx={dim}>
          {QUEST_GRAB_NOTE}
        </Typography>
        <Box component="table" sx={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
          <tbody>
            {shown.places.map((p) => (
              <Fragment key={p.place}>
                <PlaceHead p={p} />
                {p.rows.map((r) => (
                  <GrabRow key={r.key} r={r} view={view} data={data} ticks={ticks} onItem={onItem} />
                ))}
              </Fragment>
            ))}
          </tbody>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="quest-grab-close">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/** The button: how many different items are still to fetch. Nothing while there is no list, or the log's ticks are still
 *  coming (a step not ticked yet would ask for what it has had). */
export function QuestGrabButton({ view, data }: { view: QuestGrabView; data: QuestTabData }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const ticks = useQuestGrabTicks()
  const pending = useQuestStepView().logPending === true
  if (view.list.places.length === 0 || pending) return null
  const left = questGrabLeft(view.list, ticks)
  return (
    <>
      <Button size="small" variant="outlined" color="inherit" onClick={() => setOpen(true)} title="What these steps need that you own but do not have on you, and where it is" data-testid="quest-grab" data-left={left} sx={{ ...CHOICE_SX, borderColor: 'divider' }}>
        {`Grab from bank (${String(left)})`}
      </Button>
      {open && <GrabDialog view={view} data={data} ticks={ticks} onClose={() => setOpen(false)} />}
    </>
  )
}
