// chat/ChatPeople.tsx — people markers on the Chat tab (owner, 2026-12-07, on the chat grouping mockup): a player's
// name wears the colour, icon and tag the player gave it, in the panel and the table alike; a small popover sets or
// removes one. The rules (keyed per server, a colour slot that follows the colorblind look) are shared/chatPeople.ts;
// the store is chatPrefs.ts `people`.
//
// In the panel a name is the marker's button. In the table a name stays the "Who" filter it always was; its marker
// icon (or a faint one on the row's hover, for a name with none) and a right-click on the name open the popover.

import { createContext, useCallback, useContext, useMemo, useState, type JSX, type MouseEvent } from 'react'
import { Box, Button, IconButton, Link, Popover, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import FavoriteIcon from '@mui/icons-material/Favorite'
import DiamondIcon from '@mui/icons-material/Diamond'
import ShieldIcon from '@mui/icons-material/Shield'
import FlagIcon from '@mui/icons-material/Flag'
import BoltIcon from '@mui/icons-material/Bolt'
import {
  MARKER_COLORS,
  MARKER_ICONS,
  MARKER_TAGS,
  markerColor,
  markerFor,
  markerTagLabel,
  markersOn,
  withMarker,
  withoutMarker,
  type MarkerIcon,
  type MarkerTag,
  type PeopleMarkers,
  type PersonMarker
} from '@shared/chatPeople'
import { Tooltip } from '../../lib/Tooltip'
import { useColorblind } from '../../lib/useColorblind'
import type { CharacterRef } from '@shared/types'
import { useChatPeopleMarkers } from './chatPrefs'

const ICONS: Record<MarkerIcon, typeof StarIcon> = {
  star: StarIcon,
  heart: FavoriteIcon,
  diamond: DiamondIcon,
  shield: ShieldIcon,
  flag: FlagIcon,
  bolt: BoltIcon
}

const ICON_WORDS: Record<MarkerIcon, string> = { star: 'Star', heart: 'Heart', diamond: 'Diamond', shield: 'Shield', flag: 'Flag', bolt: 'Bolt' }

export interface ChatPeople {
  /** the marker a name wears on this character's server */
  markerOf: (name: string) => PersonMarker | undefined
  /** a marker's colour in the current look */
  colorOf: (m: PersonMarker) => string
  /** open the popover for a name ('' for the list and a blank form), under `anchor` */
  edit: (name: string, anchor: HTMLElement) => void
}

/** The Chat tab's markers, provided once by ChatView; absent, names draw plain. */
export const ChatPeopleContext = createContext<ChatPeople | null>(null)

/** A marker's icon, in its colour. */
export function MarkerGlyph({ icon, color, size = 14 }: { icon: MarkerIcon; color: string; size?: number }): JSX.Element {
  const Icon = ICONS[icon]
  return <Icon sx={{ fontSize: size, color, verticalAlign: '-2px', mr: 0.375 }} />
}

const NAME_SX = { fontWeight: 600, color: 'text.primary', verticalAlign: 'baseline' } as const

/** A player's name in the panel: its marker's icon and colour, and a click opens the popover. */
export function ChatName({ name }: { name: string }): JSX.Element {
  const people = useContext(ChatPeopleContext)
  const m = people?.markerOf(name)
  const color = m === undefined || people === null ? undefined : people.colorOf(m)
  if (people === null) return <Box component="span" sx={NAME_SX}>{name}</Box>
  return (
    <Tooltip title={m === undefined ? 'Click to give this name a marker' : `${markerTagLabel(m.tag)} · click to change the marker`}>
      <Link
        component="button"
        underline="hover"
        onClick={(e: MouseEvent<HTMLElement>) => people.edit(name, e.currentTarget)}
        data-testid="chat-name"
        data-marked={m === undefined ? undefined : m.tag}
        sx={{ ...NAME_SX, ...(color === undefined ? {} : { color }) }}
      >
        {m !== undefined && color !== undefined && <MarkerGlyph icon={m.icon} color={color} />}
        {name}
      </Link>
    </Tooltip>
  )
}

/** A name's marker in the table, before the name: its icon (a click opens the popover), or for a name with none a
 *  faint star shown on the row's hover. */
export function TableMarker({ name }: { name: string }): JSX.Element | null {
  const people = useContext(ChatPeopleContext)
  if (people === null || name === 'You') return null
  const m = people.markerOf(name)
  const open = (e: MouseEvent<HTMLElement>): void => {
    e.stopPropagation()
    people.edit(name, e.currentTarget)
  }
  return (
    <Tooltip title={m === undefined ? `Give ${name} a marker` : `${markerTagLabel(m.tag)} · click to change the marker`}>
      <Box
        component="span"
        role="button"
        aria-label={m === undefined ? `Give ${name} a marker` : `${name}'s marker`}
        onClick={open}
        data-testid="chat-marker"
        data-marked={m === undefined ? undefined : m.tag}
        sx={{ cursor: 'pointer', ...(m === undefined ? { opacity: 0, '.MuiTableRow-root:hover &': { opacity: 0.5 } } : {}) }}
      >
        {m === undefined ? <StarBorderIcon sx={{ fontSize: 14, verticalAlign: '-2px', mr: 0.375, color: 'text.secondary' }} /> : <MarkerGlyph icon={m.icon} color={people.colorOf(m)} />}
      </Box>
    </Tooltip>
  )
}

interface Draft {
  name: string
  color: number
  icon: MarkerIcon
  tag: MarkerTag
}

const BLANK: Omit<Draft, 'name'> = { color: 0, icon: 'star', tag: 'guild' }

function draftFor(markers: PeopleMarkers, server: string, name: string): Draft {
  const m = name === '' ? undefined : markerFor(markers, server, name)
  return m === undefined ? { name, ...BLANK } : { name: m.name, color: m.color, icon: m.icon, tag: m.tag }
}

/** The markers on this server, each one's name a click into the form and an X to remove it. */
function MarkerList({ list, onPick, onRemove }: { list: readonly PersonMarker[]; onPick: (name: string) => void; onRemove: (name: string) => void }): JSX.Element {
  const colorblind = useColorblind()
  if (list.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
        No markers yet.
      </Typography>
    )
  }
  return (
    <Box sx={{ mb: 1, maxHeight: 180, overflow: 'auto' }} data-testid="chat-people-list">
      {list.map((m) => (
        <Stack key={m.name} direction="row" sx={{ alignItems: 'center', py: 0.25, borderBottom: 1, borderColor: 'divider' }}>
          <Link component="button" underline="hover" onClick={() => onPick(m.name)} sx={{ fontWeight: 600, color: markerColor(m.color, colorblind), flexGrow: 1, textAlign: 'left' }}>
            <MarkerGlyph icon={m.icon} color={markerColor(m.color, colorblind)} />
            {m.name}
          </Link>
          <Typography variant="caption" sx={{ color: 'text.secondary', mr: 0.5 }}>
            {markerTagLabel(m.tag)}
          </Typography>
          <Tooltip title={`Remove ${m.name}'s marker`}>
            <IconButton size="small" aria-label={`Remove ${m.name}'s marker`} onClick={() => onRemove(m.name)} data-testid="chat-people-remove">
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        </Stack>
      ))}
    </Box>
  )
}

const ROW_LABEL_SX = { color: 'text.secondary', width: 44, flexShrink: 0 } as const

/** The form: a name, a colour, an icon and a tag; Save sets the marker, Remove drops the name's. */
function MarkerForm({ draft, onDraft, has, onSave, onRemove }: { draft: Draft; onDraft: (next: Draft) => void; has: boolean; onSave: () => void; onRemove: () => void }): JSX.Element {
  const colorblind = useColorblind()
  const name = draft.name.trim()
  const ok = name !== '' && name.toLowerCase() !== 'you'
  return (
    <Stack spacing={1}>
      <TextField
        size="small"
        label="Name"
        value={draft.name}
        onChange={(e) => onDraft({ ...draft, name: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && ok) onSave()
        }}
        slotProps={{ htmlInput: { 'data-testid': 'chat-people-name' } }}
      />
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }} role="group" aria-label="Colour">
        <Typography variant="caption" sx={ROW_LABEL_SX}>
          Colour
        </Typography>
        {MARKER_COLORS.map((_c, slot) => (
          <Box
            key={slot}
            component="button"
            type="button"
            aria-label={`Colour ${String(slot + 1)}`}
            aria-pressed={draft.color === slot}
            onClick={() => onDraft({ ...draft, color: slot })}
            data-testid={`chat-people-color-${String(slot)}`}
            sx={{ width: 20, height: 20, p: 0, borderRadius: '50%', cursor: 'pointer', bgcolor: markerColor(slot, colorblind), border: 2, borderColor: draft.color === slot ? 'text.primary' : 'transparent' }}
          />
        ))}
      </Stack>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <Typography variant="caption" sx={ROW_LABEL_SX}>
          Icon
        </Typography>
        <ToggleButtonGroup size="small" exclusive value={draft.icon} onChange={(_e, v: MarkerIcon | null) => v !== null && onDraft({ ...draft, icon: v })} aria-label="Icon">
          {MARKER_ICONS.map((icon) => {
            const Icon = ICONS[icon]
            return (
              <ToggleButton key={icon} value={icon} aria-label={ICON_WORDS[icon]} sx={{ p: 0.5 }} data-testid={`chat-people-icon-${icon}`}>
                <Icon sx={{ fontSize: 16, color: draft.icon === icon ? markerColor(draft.color, colorblind) : undefined }} />
              </ToggleButton>
            )
          })}
        </ToggleButtonGroup>
      </Stack>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <Typography variant="caption" sx={ROW_LABEL_SX}>
          Tag
        </Typography>
        <ToggleButtonGroup size="small" exclusive value={draft.tag} onChange={(_e, v: MarkerTag | null) => v !== null && onDraft({ ...draft, tag: v })} aria-label="Tag">
          {MARKER_TAGS.map((t) => (
            <ToggleButton key={t.tag} value={t.tag} sx={{ py: 0.25, px: 0.75 }} data-testid={`chat-people-tag-${t.tag}`}>
              {t.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Button size="small" variant="contained" disabled={!ok} onClick={onSave} data-testid="chat-people-save">
          Save marker
        </Button>
        {has && (
          <Button size="small" onClick={onRemove} data-testid="chat-people-unset">
            Remove
          </Button>
        )}
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Shown on the name in the panel and the table.
        </Typography>
      </Stack>
    </Stack>
  )
}

/** The popover: the markers on this server (each removable), and a form to set one. */
function PeoplePopover({
  anchor,
  start,
  markers,
  server,
  onMarkers,
  onClose
}: {
  anchor: HTMLElement
  start: string
  markers: PeopleMarkers
  server: string
  onMarkers: (next: PeopleMarkers) => void
  onClose: () => void
}): JSX.Element {
  const [draft, setDraft] = useState<Draft>(() => draftFor(markers, server, start))
  const name = draft.name.trim()
  return (
    <Popover
      open
      anchorEl={anchor}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      slotProps={{ paper: { sx: { p: 1.75, width: 380 }, 'data-testid': 'chat-people' } as object }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
          People markers
        </Typography>
        <IconButton size="small" aria-label="Close" onClick={onClose} data-testid="chat-people-close">
          <CloseIcon fontSize="small" />
        </IconButton>
      </Stack>
      <MarkerList list={markersOn(markers, server)} onPick={(n) => setDraft(draftFor(markers, server, n))} onRemove={(n) => onMarkers(withoutMarker(markers, server, n))} />
      <MarkerForm
        draft={draft}
        onDraft={setDraft}
        has={name !== '' && markerFor(markers, server, name) !== undefined}
        onSave={() => onMarkers(withMarker(markers, { name, server, color: draft.color, icon: draft.icon, tag: draft.tag }))}
        onRemove={() => onMarkers(withoutMarker(markers, server, name))}
      />
    </Popover>
  )
}

/** The Chat tab's markers: the context value, and the popover to draw while one is being edited. */
export function useChatPeople(character: CharacterRef | null | undefined): { people: ChatPeople; popover: JSX.Element | null } {
  const [markers, onMarkers] = useChatPeopleMarkers()
  // markers belong to the server they were set on (shared/chatPeople.ts)
  const server = character?.server ?? ''
  const colorblind = useColorblind()
  const [editing, setEditing] = useState<{ name: string; anchor: HTMLElement } | null>(null)
  const edit = useCallback((name: string, anchor: HTMLElement) => setEditing({ name, anchor }), [])
  const people = useMemo<ChatPeople>(
    () => ({
      markerOf: (name) => markerFor(markers, server, name),
      colorOf: (m) => markerColor(m.color, colorblind),
      edit
    }),
    [markers, server, colorblind, edit]
  )
  const popover =
    editing === null ? null : (
      <PeoplePopover key={editing.name} anchor={editing.anchor} start={editing.name} markers={markers} server={server} onMarkers={onMarkers} onClose={() => setEditing(null)} />
    )
  return { people, popover }
}
