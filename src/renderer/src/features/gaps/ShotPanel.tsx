// ShotPanel — a screenshot box in a gap row's details (owner ask, 2026-10-21: "a (click here to add
// screenshot) in the DETAILS section ... as easy as possible"). Snip with Win+Shift+S, then click the
// box (it reads the clipboard), press Ctrl+V while the row is open, or drop a file on it.
//
// Items: main reads the window on this machine (src/main/ipc/shotIpc.ts) into the page's statsblock,
// icon id and Value; the player checks and edits, and Copy wiki page uses what is kept
// (itemShotsStore.ts). What a paste keeps follows shared/itemShotKeep.ts (owner, after testing): a
// nonsense image keeps nothing, another item's window waits for "Use it anyway", each part (the
// window, the Lore tab) shows whether it is filled and clears on its own. Mobs and Images: the
// picture is saved under the wiki's file name, with the wiki's upload form one click away.

import { type JSX, type ReactNode, useCallback, useEffect, useState } from 'react'
import { Box, Button, ButtonBase, Chip, Stack, TextField, Typography } from '@mui/material'
import { formatCoin, type GapRow } from '@shared/gaps'
import type { ItemShotReply } from '@shared/itemWindow'
import { cleared, droppedTier, hasWindowPart, isItemShotRow, keptAfter, otherItemNote, PART_WORDS, shotKind, shotProblem, unplaced, type ShotKind } from '@shared/itemShotKeep'
import { NO_VALUE, type ItemPageShot } from '@shared/wikiPage'
import { partPicture } from '@shared/mobPicture'
import { itemRowNamesNow, itemShotNow, keepPartPicture, setCapturedRead, setItemShot, useCapturedRead, useItemShots, type StoredShot } from './itemShotsStore'
import { KeptPicture, Line, PasteZone, WrongItem } from './PasteZone'
import ShotNotes from './ShotNotes'
import { useKeptPictureRead } from './keptPictureRead'
import SpellShot from './SpellShot'
import MobPicture from './MobPicture'
import QuestShot from './QuestShot'
import { misfitNow, MisfitNote, type HeldMisfit } from './Misfit'

/** One icon choice, drawn from the install's own sheets. */
function IconChoice({ id, picked, onPick }: { id: number; picked: boolean; onPick: () => void }): JSX.Element {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void window.eq.shotIcon(id).then((u) => live && setSrc(u))
    return () => {
      live = false
    }
  }, [id])
  return (
    <ButtonBase onClick={onPick} sx={{ flexDirection: 'column', p: 0.5, borderRadius: 1, border: '2px solid', borderColor: picked ? 'success.main' : 'transparent' }} data-testid="gaps-shot-icon">
      {src === null ? <Box sx={{ width: 40, height: 40 }} /> : <img src={src} width={40} height={40} alt={`icon ${String(id)}`} />}
      <Typography variant="caption">{id}</Typography>
    </ButtonBase>
  )
}

/** Keep (or forget) an item's reading. */
const keep = (name: string, shot: ItemPageShot | null): void => setItemShot(name, shot)

/**
 * Which parts are filled, beside the paste box so they are always in view (owner, 2026-10-21): the
 * item window and its Lore tab, each with its own clear while it has something to clear.
 */
/** The windows kept for the item, one chip per tier, each removable (their +0 stats are worked together: itemTiers.ts). */
function TierChips({ name, kept }: { name: string; kept: StoredShot }): JSX.Element | null {
  if (!(kept.tiers ?? []).some((w) => w.tier > 0)) return null
  return (
    <>
      {(kept.tiers ?? []).map((w) => (
        <Chip key={w.tier} size="small" variant="outlined" color="success" label={`+${String(w.tier)} ✓`} onDelete={() => keep(name, droppedTier(kept, w.tier))} title={`Remove the +${String(w.tier)} window`} data-testid={`gaps-shot-tier-chip-${String(w.tier)}`} />
      ))}
    </>
  )
}

function Parts({ name, kept }: { name: string; kept: StoredShot | undefined }): JSX.Element {
  const windowIn = hasWindowPart(kept)
  const loreIn = kept?.lore !== undefined
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-testid="gaps-shot-parts">
      {windowIn && kept !== undefined ? (
        <Chip size="small" color="success" label="Item window ✓" onDelete={() => keep(name, cleared(kept, 'window'))} title="Clear image data" data-testid="gaps-shot-clear-window" />
      ) : (
        <Chip size="small" variant="outlined" label="Item window: not pasted" />
      )}
      {windowIn && kept !== undefined && <TierChips name={name} kept={kept} />}
      {loreIn && kept !== undefined ? (
        <Chip size="small" color="success" label="Lore ✓" onDelete={() => keep(name, cleared(kept, 'lore'))} title="Clear lore data" data-testid="gaps-shot-clear-lore" />
      ) : (
        // The window shows a Lore tab only when the item has lore; the page says {{Item Lore Missing}} until it is pasted.
        <Chip size="small" variant="outlined" color={kept?.loreTab === true ? 'warning' : 'default'} label={kept?.loreTab === true ? 'Lore tab: not pasted (this item has one)' : 'Lore tab: not pasted'} />
      )}
    </Stack>
  )
}

/**
 * The icon choices, best first: five, and five more a click on "Show more" (owner, 2026-10-21); then
 * `search`, the box that matches a cropped icon alone (owner, 2026-12-10).
 */
function IconPicker({ name, kept, matches, search }: { name: string; kept: StoredShot; matches: readonly number[]; search: ReactNode }): JSX.Element {
  const [shown, setShown] = useState(5)
  const ids = matches.length > 0 ? matches : (kept.iconChoices ?? (kept.iconId === undefined ? [] : [kept.iconId]))
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <Line>{ids.length === 0 ? 'Icon (lucy_img_ID):' : 'Icon (lucy_img_ID), best match first; click to choose:'}</Line>
      {ids.slice(0, shown).map((id) => (
        <IconChoice key={id} id={id} picked={kept.iconId === id} onPick={() => keep(name, { ...kept, iconId: id })} />
      ))}
      {shown < ids.length && (
        <Button size="small" onClick={() => setShown((n) => n + 5)} data-testid="gaps-shot-more-icons">
          Show more
        </Button>
      )}
      {search}
    </Stack>
  )
}

/** The kept Value, focus effect and lore, one line each. */
function KeptFacts({ kept }: { kept: StoredShot }): JSX.Element {
  return (
    <>
      {kept.valueCopper !== undefined && <Line>Value (merchant_value): {kept.valueCopper > 0 ? formatCoin(kept.valueCopper) : NO_VALUE}</Line>}
      {kept.focusEffect !== undefined && <Line>Focus effect: {kept.focusEffect}</Line>}
      {kept.lore !== undefined && <Line>Lore: {kept.lore}</Line>}
    </>
  )
}

/** The kept reading: icon, Value, focus, lore, the editable statsblock (a +N window's line and buttons are ShotNotes.tsx). */
function KeptShot({ name, kept, reply, search }: { name: string; kept: StoredShot; reply: ItemShotReply | null; search: ReactNode }): JSX.Element {
  const unread = reply === null ? [] : unplaced(reply)
  return (
    <>
      <IconPicker key={reply?.ms ?? 0} name={name} kept={kept} matches={reply?.icons.map((h) => h.id) ?? []} search={search} />
      <KeptFacts kept={kept} />
      {kept.statsblock !== undefined && (
        <TextField
          label="statsblock (check it against the window; Copy wiki page uses this)"
          multiline
          minRows={4}
          size="small"
          value={kept.statsblock}
          onChange={(e) => keep(name, { ...kept, statsblock: e.target.value })}
          slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 }, 'data-testid': 'gaps-shot-statsblock' } }}
        />
      )}
      {unread.length > 0 && <Line>Not placed: {unread.join(' · ')}</Line>}
      {reply !== null && <Line>Read in {(reply.ms / 1000).toFixed(1)} s, on this PC.</Line>}
    </>
  )
}

/**
 * The live reading's checks, else the kept window's: they stay until a new window replaces them (owner,
 * 2026-10-24). An icon alone is no new window, so the kept window's stay beside its note.
 */
function checksOf(shown: ItemShotReply | null, kept: ItemPageShot | undefined): readonly string[] {
  if (shown === null) return kept?.checks ?? []
  const note = shown.iconNote === undefined ? [] : [shown.iconNote]
  // No text read: the icon alone (a small paste, or "Search by icon image").
  return shown.lines.length === 0 ? [...(kept?.checks ?? []), ...note] : [...(shown.read.checks ?? []), ...note]
}

interface Pending {
  reply: ItemShotReply
  kind: ShotKind
  /** Why it waits: another item's part, or no name read. */
  note: string
  /** The picture it was read from, kept under the item folder once it is used. */
  png?: Uint8Array
}

/**
 * A capture from the game on this row: its question when it is a near match, else its reading. A newer
 * capture clears what a paste showed (`clear`).
 */
function useCaptured(name: string, clear: () => void): { ask: Pending | null; reply: ItemShotReply | null } {
  const c = useCapturedRead(name)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `clear` only sets state; a new capture is the trigger
  useEffect(clear, [c])
  if (c === undefined) return { ask: null, reply: null }
  return c.note === undefined ? { ask: null, reply: c.reply } : { ask: { reply: c.reply, kind: c.kind, note: c.note, ...(c.png === undefined ? {} : { png: c.png }) }, reply: null }
}

function ItemShot({ row }: { row: GapRow }): JSX.Element {
  const kept = useItemShots()[row.name]
  // A kept picture with no reading (another install's paste) is read here, as a paste would be.
  useKeptPictureRead(row.name)
  const [busy, setBusy] = useState(false)
  const [reply, setReply] = useState<ItemShotReply | null>(null)
  /** Why the last paste kept nothing, in words; null when it kept something. */
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  /** Another kind of window pasted here (a spell window, a popup, a mob's picture): told and offered its row. */
  const [misfit, setMisfit] = useState<HeldMisfit | null>(null)
  /** Where this row's last kept picture was saved (owner, 2026-10-22: item pictures under the item folder). */
  const [picture, setPicture] = useState<string | null>(null)
  // Merged against what is stored NOW, not this render's copy (review, 2026-10-21: a Lore paste that
  // landed right after a window paste merged against the older reading and dropped one of them).
  // The picture is written after, and never holds up the reading.
  const apply = useCallback(
    (p: Pending) => {
      keep(row.name, keptAfter(itemShotNow(row.name), p.reply, p.kind))
      void keepPartPicture(partPicture(p.kind), row.name, p.png, p.reply.read.tier).then((path) => path !== null && setPicture(path))
    },
    [row.name]
  )
  const read = useCallback(
    (png: Uint8Array) => {
      setBusy(true)
      setPending(null)
      setMisfit(null)
      window.eq
        .shotReadItem(png)
        .then(async (r) => {
          const kind = shotKind(r)
          // Not an item window: what it is instead, from the same lines (shared/rowPaste.ts).
          const other = kind === null ? await misfitNow(r.lines, { box: 'item', row: row.name }) : undefined
          setMisfit(other === undefined ? null : { misfit: other, png })
          setFailed(kind === null && other === undefined ? shotProblem(r) : null)
          setReply(kind === null ? null : r)
          if (kind === null) return
          // Another item's window or Lore tab, or one with no name read, waits for the player; so does a
          // slip when a known item or another row is as near (`sameItem`).
          const note = kind === 'icon' ? undefined : otherItemNote(r.read.name, row.name, PART_WORDS[kind], [...(r.known ?? []), ...itemRowNamesNow()])
          if (note !== undefined) setPending({ reply: r, kind, note, png })
          else apply({ reply: r, kind, note: '', png })
        })
        .catch((e: unknown) => setFailed(`The reader did not answer (${e instanceof Error ? e.message : String(e)}). Try the paste again.`))
        .finally(() => setBusy(false))
    },
    [row.name, apply]
  )
  const [iconBusy, setIconBusy] = useState(false)
  // A cropped icon matched alone (owner, 2026-12-10: "search by the image alone to override the
  // suggestions"): its matches replace the icon choices; the statsblock and every other field stay.
  const readIcon = useCallback(
    (png: Uint8Array) => {
      setIconBusy(true)
      window.eq
        .shotReadItem(png, 'icon')
        .then((r) => {
          if (r.error !== undefined || r.icons.length === 0) {
            setFailed(r.error ?? r.iconNote ?? 'No game icon was found in this picture.')
            return
          }
          setFailed(null)
          setPending(null)
          setReply(r)
          keep(row.name, keptAfter(itemShotNow(row.name), r, 'icon'))
        })
        .catch((e: unknown) => setFailed(`The reader did not answer (${e instanceof Error ? e.message : String(e)}). Try the paste again.`))
        .finally(() => setIconBusy(false))
    },
    [row.name]
  )
  const iconSearch = <PasteZone label="Search by icon image" busy={iconBusy} onPicture={readIcon} own compact testId="gaps-shot-icon-zone" />
  // A capture from the game lands here, not on the capture bar: its checks, or its question when it
  // is a near match. A newer capture replaces what a paste showed.
  const captured = useCaptured(row.name, () => {
    setReply(null)
    setPending(null)
  })
  const ask = pending ?? captured.ask
  const shown = reply ?? captured.reply
  const checks = checksOf(shown, kept)
  return (
    <Stack spacing={0.75} data-testid="gaps-shot">
      <PasteZone label="Click here and paste an image to read it" busy={busy} onPicture={read} />
      {failed !== null && (
        <Typography variant="body2" sx={{ color: 'error.main' }} data-testid="gaps-shot-error">
          ERROR: unable to read image. {failed}
        </Typography>
      )}
      {misfit !== null && <MisfitNote held={misfit} />}
      {ask !== null && (
        <WrongItem
          note={ask.note}
          png={ask.png}
          onUse={() => {
            apply(ask)
            if (pending === null) setCapturedRead(row.name, { reply: ask.reply, kind: ask.kind, ...(ask.png === undefined ? {} : { png: ask.png }) })
            setPending(null)
          }}
          onDiscard={() => {
            if (pending === null) setCapturedRead(row.name, null)
            setPending(null)
            setReply(null)
          }}
        />
      )}
      {kept !== undefined && <Parts name={row.name} kept={kept} />}
      <KeptPicture path={picture} />
      <ShotNotes name={row.name} kept={kept} checks={checks} />
      {kept !== undefined && <KeptShot name={row.name} kept={kept} reply={ask === null ? shown : null} search={iconSearch} />}
    </Stack>
  )
}

export default function ShotPanel({ row }: { row: GapRow }): JSX.Element | null {
  if (isItemShotRow(row)) return <ItemShot key={row.name} row={row} />
  if (row.domain === 'spell' && row.suggest === undefined) return <SpellShot key={row.name} row={row} />
  if (row.domain === 'image' || row.domain === 'mob' || row.domain === 'merchant') return <MobPicture key={row.name} row={row} />
  if (row.domain === 'quest') return <QuestShot key={row.name} row={row} />
  return null
}
