// pets/PetSocketNote.tsx: "Set what's in it" on one socket of a pet item (owner, 2026-12-05: "Let
// the app note them"). Pick an exaltation from our item data or type a name; saved per character,
// marked "noted by you", replaced by a later bag readout. The record: shared/pets/petSockets.ts.

import { useMemo, useState, type JSX } from 'react'
import { Autocomplete, Box, Button, IconButton, Popover, Stack, TextField, Typography } from '@mui/material'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import { exaltNamesFor, type NotedSocket, type SocketRef } from '@shared/pets/petSockets'
import { Tooltip } from '../../lib/Tooltip'
import { useGearIndex } from '../gear/gearData'
import { stamp } from './petsBits'
import type { PetSocketsApi } from './usePetSockets'

interface NoteProps {
  at: SocketRef
  noted: NotedSocket | undefined
  api: PetSocketsApi
}

function NoteBox({ anchor, at, noted, api, onClose }: NoteProps & { anchor: HTMLElement; onClose: () => void }): JSX.Element {
  const index = useGearIndex()
  const names = useMemo(() => exaltNamesFor(index.rows, at.kind), [index.rows, at.kind])
  const [text, setText] = useState(noted?.exaltation ?? '')
  const done = (exaltation: string | null): void => {
    api.note(at, exaltation)
    onClose()
  }
  return (
    <Popover open anchorEl={anchor} onClose={onClose} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
      <Stack spacing={1} sx={{ p: 1.5, width: 320 }} data-testid="pets-socket-note-box">
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{`${at.kind} socket of ${at.item}`}</Typography>
        <Autocomplete
          freeSolo
          size="small"
          options={names}
          inputValue={text}
          onInputChange={(_e, v) => setText(v)}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              label="Exaltation"
              placeholder="Pick or type its name"
              onKeyDown={(e) => e.key === 'Enter' && text.trim() !== '' && done(text)}
              slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, 'data-testid': 'pets-socket-note-input' } }}
            />
          )}
        />
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
          <Button size="small" variant="contained" disabled={text.trim() === ''} onClick={() => done(text)} data-testid="pets-socket-note-save">Save</Button>
          <Button size="small" onClick={() => done(null)} data-testid="pets-socket-note-empty">It is empty</Button>
          {noted && (
            <Button size="small" onClick={() => { api.forget(at); onClose() }} data-testid="pets-socket-note-forget">Forget</Button>
          )}
        </Stack>
      </Stack>
    </Popover>
  )
}

/** The small edit button beside a pet item's socket, and its box. */
export function PetSocketNote(props: NoteProps): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Tooltip title="Set what's in it">
        <IconButton size="small" aria-label={`Set what's in the ${props.at.kind} socket`} data-testid={`pets-socket-note-${props.at.kind}`} onClick={(e) => setAnchor(e.currentTarget)} sx={{ p: 0.25, ml: 0.5, verticalAlign: 'baseline' }}>
          <EditOutlinedIcon sx={{ fontSize: 14 }} />
        </IconButton>
      </Tooltip>
      {anchor && <NoteBox {...props} anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  )
}

/** Where a recorded socket came from: "noted by you", or the readout's time. */
export function NotedFrom({ noted }: { noted: NotedSocket }): JSX.Element {
  return (
    <Box component="span" data-testid="pets-socket-from" sx={{ fontSize: 11, color: 'text.secondary', display: 'block' }}>
      {noted.by === 'you' ? 'noted by you' : `sockets read ${stamp(noted.at)}`}
    </Box>
  )
}
