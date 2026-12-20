// A row's work buttons: copy its page, search the wiki, create (or edit) its page, mark it done. The
// details pane shows them with their words; each row shows the same buttons as icons alone, so an item
// can be worked without opening its details (owner ask, 2026-10-19). One component per action serves
// both, so the two never disagree on a label, a link or a tooltip.
//
// A row click opens the details, so every compact button stops its click there.

import { type JSX, type MouseEvent, type ReactNode, memo, useRef, useState } from 'react'
import { Button, IconButton, Stack } from '@mui/material'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DoneIcon from '@mui/icons-material/Done'
import UndoIcon from '@mui/icons-material/Undo'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineOutlined'
import { removeCapturedItem } from './capturedItemsStore'
import { removeWindowUpdate } from './windowUpdatesStore'
import { WindowCompareButton } from './WindowCompare'
import NoteAddIcon from '@mui/icons-material/NoteAdd'
import SearchIcon from '@mui/icons-material/Search'
import AssignmentIcon from '@mui/icons-material/Assignment'
import { useQuestPageLink } from '../../lib/questPageLink'
import { QUEST_TITLES } from './useGapsData'
import PublishIcon from '@mui/icons-material/CloudUploadOutlined'
import { GAP_CAPTURE, mobPageOf, onMobPage, wikiCreateUrl, wikiEditUrl, wikiSearchUrl, zoneTitledPage, type GapRow } from '@shared/gaps'
import { forageButtons } from '@shared/gapForage'
import { iconButtons } from '@shared/gapIcons'
import { copyText } from '../../lib/clipboard'
import { Tooltip } from '../../lib/Tooltip'
import { existingEditor } from '@shared/gapExistingPage'
import { wikiPageUrl } from '@shared/gapUrls'
import { questPageTitle } from '@shared/gapQuests'
import { AA_PAGE } from '@shared/gapAas'
import { lookupOnCopy, noteGapVerdict, readGapVerdict } from '../../lib/gapVerdicts'
import { QuestCopyDialog, readQuestPage, type QuestRead } from './QuestCopyDialog'
import { MobCopyDialog, readMobPage, type MobRead } from './MobCopyDialog'
import { ForcedRowButtons } from './ForcedQuests'
import { EditRowButton } from './GapRowEdit'
import { applyEditText, shownRow } from '@shared/gapEdits'
import type { PublishMode } from '@shared/wikiPublish'
import { PublishDialog } from './PublishDialog'
import { GiftCopyDialog, readGiftPage, type GiftRead } from './GiftCopyDialog'
import { npcGiftOf } from '@shared/gapNpcGifts'
import { draftDropsLines } from '@shared/gapDropsFromMerge'
import type { PageEraPick } from '@shared/wikiPageEra'
import { GapEraPick } from './GapEraPick'

const stop = (e: MouseEvent): void => e.stopPropagation()

/** One action as a worded button (details pane) or an icon with its words in the tooltip (row). */
function ActionButton({
  compact,
  label,
  tip,
  icon,
  href,
  onClick,
  testId
}: {
  compact: boolean
  label: string
  tip: string
  icon: ReactNode
  href?: string
  onClick?: () => void
  testId: string
}): JSX.Element {
  const link = href === undefined ? {} : { href, target: '_blank', rel: 'noreferrer' }
  if (!compact) {
    return (
      <Tooltip title={tip}>
        <Button size="small" startIcon={icon} onClick={onClick} {...link} data-testid={testId}>
          {label}
        </Button>
      </Tooltip>
    )
  }
  return (
    <Tooltip title={`${label}: ${tip}`}>
      <IconButton
        size="small"
        aria-label={label}
        sx={{ p: 0.25 }}
        onClick={(e) => {
          stop(e)
          onClick?.()
        }}
        {...link}
        data-testid={`${testId}-icon`}
      >
        {icon}
      </IconButton>
    </Tooltip>
  )
}

/**
 * Whether the wiki already has the row's page, so its text is a draft to take fields from, never one to
 * paste over the page (pre-release review, 2026-10-23). A forage row (another branch) copies only the
 * lines to add, so it is no draft.
 */
function pageExists(row: GapRow): boolean {
  if ((row as { forageUpdate?: unknown }).forageUpdate !== undefined) return false
  // An icon row copies one line to set, as a forage row copies the lines to add.
  if (row.iconUpdate !== undefined) return false
  // A recipe row copies the one field to replace, and says where.
  if (row.recipeUpdate !== undefined) return false
  return existingEditor(row, readGapVerdict(row.domain, row.name)) !== undefined
}

/** An item page row's Copy words: one field of a page that exists (forage, icon, recipe, dropsfrom); else undefined. */
function itemFieldCopyWords(row: GapRow): { label: string; tip: string } | undefined {
  if (row.forageUpdate !== undefined) return { label: 'Copy wiki page', tip: forageButtons(row.forageUpdate).copyTip }
  if (row.iconUpdate !== undefined) return { label: 'Copy icon line', tip: iconButtons(row.iconUpdate).copyTip }
  if (row.windowUpdate !== undefined) return { label: 'Copy wiki page', tip: `The item page built from your game window, to paste over ${row.windowUpdate.page}. <> Compare shows what changes.` }
  if (row.recipeUpdate !== undefined) return { label: 'Copy recipe', tip: `The recipe, ready to replace |playercrafted on ${row.recipeUpdate.page}.` }
  if (readsItemPage(row)) return { label: 'Copy dropsfrom', tip: `Reads ${row.dropsFromUpdate?.page ?? row.name} on the wiki and adds the NPC that gave it to you under dropsfrom: the whole page on your clipboard, the change shown first.` }
  if (row.dropsFromUpdate !== undefined) return { label: 'Copy dropsfrom', tip: `Where you looted it, as the dropsfrom field of ${row.dropsFromUpdate.page}.` }
  return undefined
}

/** A Drops row that adds the NPC that handed the item over (gapGiftUpdates.ts): its Copy reads the item page and shows the change (GiftCopyDialog.tsx). */
const readsItemPage = (row: GapRow): boolean => row.dropsFromUpdate !== undefined && npcGiftOf(row) !== undefined

/** The Copy button's words and tip for a row. */
function copyWords(row: GapRow): { label: string; tip: string } {
  const field = itemFieldCopyWords(row)
  if (field !== undefined) return field
  if (row.suggest !== undefined && (row.domain === 'item' || row.domain === 'spell' || row.domain === 'zone')) {
    return { label: 'Copy redirect', tip: `A redirect from the game's spelling to ${row.suggest.page}, so both spellings reach one page.` }
  }
  if (row.domain === 'aa') return { label: 'Copy table row', tip: "The AA's row in the AA page's table layout, to paste or replace." }
  if (row.domain === 'figure') return { label: 'Copy fixes', tip: "The page's link, the level, and each figure your game's spell file states otherwise, to work from in the page's editor." }
  if (row.domain === 'notice') return { label: 'Copy proof', tip: 'What your log proves (how often, when, where, the lines), for the talk page or the edit summary.' }
  // A quest reads its wiki page first and adds to it (owner, 2026-10-23: "implement the diff idea").
  if (row.domain === 'quest') return { label: 'Copy wiki page', tip: 'Reads the wiki page and adds what your log saw, removing nothing.' }
  const mob = mobCopyWords(row)
  if (mob !== undefined) return mob
  const tip = `Wiki markup from what your log saw. ${GAP_CAPTURE[row.domain]}`
  if (!pageExists(row)) return { label: 'Copy wiki page', tip }
  return { label: 'Copy draft (page exists)', tip: `The wiki already has this page: copy only the fields it lacks from this draft. Pasting all of it replaces what people wrote there. ${tip}` }
}

/**
 * A Mobs or Merchants row's Copy words: a page read first for a new page (owner, 2026-11-10); the whole
 * page for a redirected name, to create over the redirect when it is another mob (owner, 2026-11-11: a
 * giant fire beetle sent to A giant beetle, and the read filled the beetle's page). Undefined for other rows.
 */
function mobCopyWords(row: GapRow): { label: string; tip: string } | undefined {
  if (readsMobPage(row)) return { label: 'Copy wiki page', tip: 'Reads the wiki page first (a read is kept for half an hour): fills only its empty fields, or copies a whole new page.' }
  if ((row.domain === 'mob' || row.domain === 'merchant') && row.viaRedirect !== undefined) return { label: 'Copy wiki page', tip: `The wiki sends this name to ${row.viaRedirect}. If that is another mob, Edit page opens the redirect: replace it with this whole page.` }
  return undefined
}

/**
 * A Mobs or Merchants row whose Copy reads the live page first (MobCopyDialog.tsx); a redirected name (its
 * page is another mob's, reached through the redirect), a redirect suggestion or a quest-giver add text does not.
 */
const readsMobPage = (row: GapRow): boolean => (row.domain === 'mob' || row.domain === 'merchant') && row.suggest === undefined && row.viaRedirect === undefined && row.forageUpdate === undefined && row.questGaps === undefined

/** A new wiki page for the row, built from what the log saw (shared/wikiPage.ts), onto the clipboard. */
function CopyPageButton({ text, row, compact }: { text: () => string; row: GapRow; compact: boolean }): JSX.Element {
  const [copied, setCopied] = useState(false)
  // A quest's Copy opens the comparison with its live page; the read starts on this click, once.
  const [read, setRead] = useState<QuestRead | null>(null)
  // A mob's Copy reads its page fresh and fills only what is empty (owner, 2026-11-10).
  const [mobRead, setMobRead] = useState<MobRead | null>(null)
  // A giver's Copy reads the item page and shows the lines added (owner, 2026-12-05).
  const [giftRead, setGiftRead] = useState<GiftRead | null>(null)
  const words = copyWords(row)
  const icon = copied && compact ? <DoneIcon fontSize="small" color="success" /> : <ContentCopyIcon fontSize="small" />
  // A read that answers after Close is dropped: the ticket moved on, so the dialog stays shut.
  const ticket = useRef(0)
  const openRead = (): void => {
    const mine = ++ticket.current
    readQuestPage(row, (r) => {
      if (ticket.current === mine) setRead(r)
    })
  }
  const close = (): void => {
    ticket.current++
    setRead(null)
    setMobRead(null)
    setGiftRead(null)
  }
  const openMobRead = (): void => {
    const mine = ++ticket.current
    readMobPage(row, editorOf(row).target, (r) => {
      if (ticket.current === mine) setMobRead(r)
    })
  }
  // An item or mob page: the copy at once, and the wiki lookup on the same click, so the row learns
  // whether the page already exists before one is made (owner, 2026-10-26: "user clicks COPY on an
  // item and it does the lookup"). A redirect (either kind: the page is known) or forage row copies only.
  const copy = (): void => {
    void copyText(text()).then(setCopied)
    if (row.suggest === undefined && row.viaRedirect === undefined && row.forageUpdate === undefined && row.iconUpdate === undefined && row.recipeUpdate === undefined && row.dropsFromUpdate === undefined) void lookupOnCopy(row.domain, row.name)
  }
  const openGiftRead = (): void => {
    const mine = ++ticket.current
    // Nothing to add (the giver left out): the dialog says so, and the wiki is not asked.
    if (draftDropsLines(text()).length === 0) {
      setGiftRead({ state: 'reading' })
      return
    }
    readGiftPage(row, editorOf(row).target, (r) => {
      if (ticket.current === mine) setGiftRead(r)
    })
  }
  const onClick = row.domain === 'quest' ? openRead : readsMobPage(row) ? openMobRead : readsItemPage(row) ? openGiftRead : copy
  return (
    <>
      <ActionButton compact={compact} label={copied ? 'Copied' : words.label} tip={words.tip} icon={icon} onClick={onClick} testId="gaps-copy-page" />
      {read !== null && <QuestCopyDialog row={row} read={read} offline={text} onClose={close} />}
      {mobRead !== null && <MobCopyDialog row={row} read={mobRead} title={editorOf(row).target} draft={text} onClose={close} />}
      {giftRead !== null && <GiftCopyDialog row={row} read={giftRead} title={editorOf(row).target} draft={text} onClose={close} />}
    </>
  )
}

/**
 * A row with a page title of its own: a quest, under the catalog's page when the wiki has one, else
 * the wiki's spelling; a mob whose plain name is another zone's page, under a title with this zone
 * (owner, 2026-11-10: `A kobold (Rathe Mountains)`); an AA, the Alternate Advancement page. Undefined for every other row.
 */
function ownPageEditor(row: GapRow): { target: string; create: string; existing: boolean } | undefined {
  if (row.domain === 'quest') return row.page === undefined ? { target: questPageTitle(row.name), create: 'Create page', existing: false } : { target: row.page, create: 'Edit page', existing: true }
  if (row.domain === 'mob' && row.zoneTitled === true) return { target: zoneTitledPage(row), create: 'Create page', existing: false }
  // An AA's row: the AA page, which exists (gapAas.ts).
  if (row.domain === 'aa') return { target: AA_PAGE, create: 'Edit AA page', existing: true }
  // A spell page whose figures the game's file states otherwise: the page, which exists (gapSpellFigures.ts).
  if (row.domain === 'figure') return { target: row.page ?? row.name, create: 'Edit spell page', existing: true }
  return undefined
}

/** A row that is one field of a page that exists, named on the row: that page and its button's words; else undefined. */
function fieldPageEditor(row: GapRow): { target: string; create: string; existing: boolean } | undefined {
  if (row.forageUpdate !== undefined) {
    const f = forageButtons(row.forageUpdate)
    return { target: f.page, create: f.edit, existing: true }
  }
  if (row.iconUpdate !== undefined) {
    const i = iconButtons(row.iconUpdate)
    return { target: i.page, create: i.edit, existing: true }
  }
  if (row.recipeUpdate !== undefined) return { target: row.recipeUpdate.page, create: 'Edit item page', existing: true }
  if (row.windowUpdate !== undefined) return { target: row.windowUpdate.page, create: 'Edit item page', existing: true }
  // An NPC page with no spawn point (gapLocUpdates.ts): its page, which Copy reads and fills.
  if (row.locUpdate !== undefined) return { target: row.locUpdate.page, create: 'Edit page', existing: true }
  // An NPC page with no level, or one the player should look at again (gapLevelUpdates.ts).
  if (row.levelUpdate !== undefined) return { target: row.levelUpdate.page, create: 'Edit page', existing: true }
  if (row.lookHint !== undefined) return { target: row.lookHint.page, create: 'Edit page', existing: true }
  // An item page that names no mob under dropsfrom (gapDropsFromUpdates.ts).
  if (row.dropsFromUpdate !== undefined) return { target: row.dropsFromUpdate.page, create: 'Edit item page', existing: true }
  return undefined
}

/** The page the editor opens and its button's words: a page that exists, or a new one. */
function editorOf(row: GapRow): { target: string; create: string; existing: boolean; view?: boolean } {
  const field = fieldPageEditor(row)
  if (field !== undefined) return field
  // A notice row's page exists: it is edited, the notice off (owner, 2026-10-22).
  if (row.domain === 'notice') return { target: row.page ?? row.name, create: 'Edit page', existing: true }
  // A known NPC's page exists: its related_quests gain the quests it gives (gapQuestGivers.ts).
  if (row.questGaps !== undefined) return { target: row.questGaps.page, create: 'Edit mob page', existing: true }
  // A respawn row's page exists: its respawn_time is set (gapRespawns.ts).
  if (row.domain === 'respawn') return { target: row.page ?? row.name, create: 'Edit mob page', existing: true }
  if (onMobPage(row)) return { target: mobPageOf(row), create: 'Edit mob page', existing: true }
  const own = ownPageEditor(row)
  if (own !== undefined) return own
  // A page the lookup found under other capitals or as free text is edited, never made twice
  // (owner, 2026-10-22: Drake lava powder; gapExistingPage.ts).
  const found = existingEditor(row, readGapVerdict(row.domain, row.name))
  if (found !== undefined) return found
  return { target: row.name, create: row.suggest !== undefined ? 'Create redirect' : 'Create page', existing: false }
}

/**
 * Into the wiki in one click: its search, and its editor on a new page of this name; for a faction
 * row, the editor on the mob page the faction belongs on; for a forage update, the item's own page.
 */
let catalogTitles: ReadonlySet<string> | null = null

/** A quest row whose page the quest catalog holds: the Quests tab on it (audit 2026-12-03, B9). */
function QuestsDoor({ row, compact }: { row: GapRow; compact: boolean }): JSX.Element | null {
  const openPage = useQuestPageLink()
  catalogTitles ??= new Set(QUEST_TITLES)
  const page = row.page
  if (row.domain !== 'quest' || page === undefined || openPage === null || !catalogTitles.has(page)) return null
  return <ActionButton compact={compact} label="Open in Quests" tip={`The Quests tab on ${page}.`} icon={<AssignmentIcon fontSize="small" />} onClick={() => openPage(page)} testId="gaps-open-quest" />
}

function WikiLinks({ row, compact }: { row: GapRow; compact: boolean }): JSX.Element {
  const { target, create, existing, view = false } = editorOf(row)
  return (
    <>
      <QuestsDoor row={row} compact={compact} />
      <ActionButton compact={compact} label="Search wiki" tip={`The wiki's search for ${target}.`} icon={<SearchIcon fontSize="small" />} href={wikiSearchUrl(target)} testId="gaps-wiki-search" />
      <ActionButton
        compact={compact}
        label={create}
        tip={view ? `The wiki's page ${target}: it exists, so add to it from its Edit tab.` : existing ? `The wiki's editor on ${target}.` : `The wiki's editor on a new page named ${target}.`}
        icon={<NoteAddIcon fontSize="small" />}
        href={view ? wikiPageUrl(target) : existing ? wikiEditUrl(target) : wikiCreateUrl(target)}
        testId="gaps-wiki-create"
      />
    </>
  )
}

/**
 * How a row may publish (plans/2026-11-29-gaps-publish.md): a Mobs or Merchants row whose Copy reads its
 * page (a new page, or only its empty fields filled), or a new item, spell or redirect page. Undefined
 * for the rest, which stay Copy only. The review reads the page fresh and decides again.
 */
function publishMode(row: GapRow): PublishMode | undefined {
  if (row.lookHint !== undefined) return undefined
  if (readsMobPage(row)) return 'mob'
  if (itemFieldCopyWords(row) !== undefined) return undefined
  const newPage = row.domain === 'item' || row.domain === 'spell' || (row.domain === 'zone' && row.suggest !== undefined)
  return newPage && !editorOf(row).existing ? 'create' : undefined
}

/** Publish to wiki, in the details pane only: a review of the change, then the player's Publish click. */
function PublishButton({ row, text }: { row: GapRow; text: () => string }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const mode = publishMode(row)
  if (mode === undefined) return null
  return (
    <>
      <ActionButton compact={false} label="Publish to wiki" tip="Review the change, then send it to the wiki as your account." icon={<PublishIcon fontSize="small" />} onClick={() => setOpen(true)} testId="gaps-publish" />
      {/* A published page exists: the row learns it as a Copy lookup would tell it. */}
      {open && <PublishDialog title={editorOf(row).target} mode={mode} draft={text} onPublished={() => noteGapVerdict(row.domain, row.name, 'hasPage')} onClose={() => setOpen(false)} />}
    </>
  )
}

function DoneButton({ isDone, onDone, compact }: { isDone: boolean; onDone: () => void; compact: boolean }): JSX.Element {
  return (
    <ActionButton
      compact={compact}
      label={isDone ? 'Not done' : 'Done'}
      tip={isDone ? 'Show it with the open rows again.' : 'Hide it until the wiki data catches up; "Show done" brings it back.'}
      icon={isDone ? <UndoIcon fontSize="small" /> : <DoneIcon fontSize="small" />}
      onClick={onDone}
      testId="gaps-done"
    />
  )
}

/**
 * A captured item's Remove, in the details pane only (owner, 2026-10-23): a capture that misread the
 * name made a row of its own. The log's and the export's rows for the item stay.
 */
function RemoveCaptureButton({ row }: { row: GapRow }): JSX.Element | null {
  if (!row.kinds.includes('captured')) return null
  return (
    <ActionButton
      compact={false}
      label="Remove capture"
      tip="Forget this capture (a misread name, say). The item's log and inventory rows stay."
      icon={<DeleteOutlineIcon fontSize="small" />}
      onClick={() => {
        removeCapturedItem(row.name)
        removeWindowUpdate(row.name)
      }}
      testId="gaps-remove-capture"
    />
  )
}

/** The four work buttons, worded in the details pane, icons on a row. Memoized: the strip is
 *  four icon buttons with tooltips per row, and its props are the row and three stable callbacks
 *  (GapsTable holds `pageText` behind a ref), so a push redraws only the rows it changed. */
export default memo(function GapRowButtons({
  row,
  pageText,
  pageEra,
  isDone,
  onDone,
  compact = false
}: {
  row: GapRow
  pageText: (row: GapRow) => string
  /** the details pane only: the era Copy writes, shown beside it with a Classic / Kunark choice (GapEraPick) */
  pageEra?: (row: GapRow) => PageEraPick | undefined
  isDone: boolean
  onDone: (row: GapRow) => void
  compact?: boolean
}): JSX.Element {
  const buttons = (
    <>
      {/* A look row has nothing to paste yet (gapLevelUpdates.ts). */}
      {row.lookHint === undefined && <CopyPageButton key={row.name} text={() => applyEditText(pageText(row), row)} row={shownRow(row)} compact={compact} />}
      {!compact && row.lookHint === undefined && pageEra !== undefined && <GapEraPick row={row} pageEra={pageEra} />}
      <WindowCompareButton row={row} compact={compact} Action={ActionButton} text={() => applyEditText(pageText(row), row)} />
      <WikiLinks row={shownRow(row)} compact={compact} />
      <ForcedRowButtons row={row} compact={compact} Action={ActionButton} />
      <EditRowButton row={row} compact={compact} Action={ActionButton} />
      <DoneButton isDone={isDone} onDone={() => onDone(row)} compact={compact} />
      {!compact && row.lookHint === undefined && <PublishButton key={`publish-${row.name}`} row={shownRow(row)} text={() => applyEditText(pageText(row), row)} />}
      {!compact && <RemoveCaptureButton row={row} />}
    </>
  )
  if (!compact) return buttons
  return (
    <Stack direction="row" sx={{ flexWrap: 'nowrap' }} data-testid="gaps-row-buttons">
      {buttons}
    </Stack>
  )
})
