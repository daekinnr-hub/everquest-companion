// GapRowEdit — a Gaps row corrected by hand (owner, 2026-10-23: "Perhaps we should be able to EDIT
// values in the gaps tab?"): the Edit button beside the row's work buttons, its form, and the
// "edited" chip. What an edit does to the row and to Copy is shared/gapEdits.ts.

import { type JSX, type ReactNode, useState } from 'react'
import { Autocomplete, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, Stack, TextField, Typography } from '@mui/material'
import { TagChip } from '../../lib/TagChip'
import EditIcon from '@mui/icons-material/Edit'
import { editFieldGroups, editable, handEdited, handFields, resetEdit, specialWords, withTypedSpecial, type EditField, type GapEdit } from '@shared/gapEdits'
import type { GapRow } from '@shared/gaps'
import { Tooltip } from '../../lib/Tooltip'
import { saveGapEdit } from './gapEditsStore'
import { pickOptions } from './npcPickLists'

interface ActionProps {
  compact: boolean
  label: string
  tip: string
  icon: ReactNode
  onClick?: () => void
  testId: string
}

/** One page field: free text, or a list of the wiki's spellings to pick from (anything typed still counts). */
function EditFieldInput({ field, value, onChange }: { field: EditField; value: string; onChange: (v: string) => void }): JSX.Element {
  const testId = `gaps-edit-field-${field.key}`
  const helperText = field.hint
  // the Special box's typed text: kept on leaving the box (Save, Tab), not only on Enter, split on its commas
  const [typed, setTyped] = useState('')
  if (field.pick === 'special') {
    return (
      <Autocomplete
        multiple
        freeSolo
        size="small"
        options={pickOptions(field.pick)}
        value={specialWords(value)}
        onChange={(_e, next) => onChange(next.join(', '))}
        inputValue={typed}
        onInputChange={(_e, v) => setTyped(v)}
        onBlur={() => {
          if (specialWords(typed).length === 0) return
          onChange(withTypedSpecial(value, typed))
          setTyped('')
        }}
        renderInput={(p) => <TextField {...p} label={field.label} helperText={helperText} slotProps={{ ...p.slotProps, htmlInput: { ...p.slotProps.htmlInput, 'data-testid': testId } }} />}
      />
    )
  }
  if (field.pick !== undefined) {
    return (
      <Autocomplete
        freeSolo
        size="small"
        options={pickOptions(field.pick)}
        inputValue={value}
        onInputChange={(_e, v) => onChange(v)}
        renderInput={(p) => <TextField {...p} label={field.label} helperText={helperText} slotProps={{ ...p.slotProps, htmlInput: { ...p.slotProps.htmlInput, 'data-testid': testId } }} />}
      />
    )
  }
  return (
    <TextField
      size="small"
      label={field.label}
      helperText={helperText}
      placeholder={field.fromLog === true ? 'as the log has it' : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{ htmlInput: { 'data-testid': testId } }}
    />
  )
}

function EditForm({ row, onClose }: { row: GapRow; onClose: () => void }): JSX.Element {
  const [draft, setDraft] = useState<GapEdit>(row.edit ?? {})
  const { own, fromLog } = editFieldGroups(row.domain)
  const setField = (key: string, value: string): void => setDraft((d) => ({ ...d, fields: { ...d.fields, [key]: value } }))
  const save = (edit: GapEdit | null): void => {
    saveGapEdit(row, edit)
    onClose()
  }
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth data-testid="gaps-edit-dialog" onClick={(e) => e.stopPropagation()}>
      <DialogTitle>Edit {row.name}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          <TextField size="small" label="Name" placeholder={row.name} value={draft.name ?? ''} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} data-testid="gaps-edit-name" />
          {own.map((f) => (
            <EditFieldInput key={f.key} field={f} value={draft.fields?.[f.key] ?? ''} onChange={(v) => setField(f.key, v)} />
          ))}
          {fromLog.length > 0 && (
            <>
              <Divider />
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                The log fills these; type only to correct it.
              </Typography>
            </>
          )}
          {fromLog.map((f) => (
            <EditFieldInput key={f.key} field={f} value={draft.fields?.[f.key] ?? ''} onChange={(v) => setField(f.key, v)} />
          ))}
          {(row.domain === 'mob' || row.domain === 'merchant') && (
            <FormControlLabel
              control={<Checkbox size="small" checked={draft.kind === 'mob'} onChange={(e) => setDraft((d) => ({ ...d, ...(e.target.checked ? { kind: 'mob' as const } : { kind: undefined }) }))} />}
              label="This is an NPC, not a player"
            />
          )}
          {(row.suggest !== undefined || draft.distinct === true) && (
            <FormControlLabel
              control={<Checkbox size="small" checked={draft.distinct === true} onChange={(e) => setDraft((d) => ({ ...d, distinct: e.target.checked ? true : undefined }))} data-testid="gaps-edit-distinct" />}
              label={`Not ${row.suggest?.name ?? 'the near name'}: a different ${row.domain}`}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        {handEdited(row.edit) && (
          <Button color="warning" onClick={() => save(resetEdit(row.edit))} data-testid="gaps-edit-reset">
            Reset
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => save(draft)} data-testid="gaps-edit-save">
          Save
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/** The row's Edit button and its form; nothing on a domain that takes no edits. */
export function EditRowButton({ row, compact, Action }: { row: GapRow; compact: boolean; Action: (p: ActionProps) => JSX.Element }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  if (!editable(row)) return null
  return (
    <>
      <Action compact={compact} label="Edit" tip="Correct this row's name or page values by hand." icon={<EditIcon fontSize="small" />} onClick={() => setOpen(true)} testId="gaps-edit" />
      {open && <EditForm row={row} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Beside a row's name: it carries the player's own corrections. */
export function EditedChip({ row }: { row: GapRow }): JSX.Element | null {
  if (!handEdited(row.edit)) return null
  return (
    <Tooltip title={`You edited this row; the log has it as ${row.name}.`}>
      <TagChip size="clickable" label="edited" variant="outlined" color="info" sx={{ ml: 1, height: 20 }} data-testid="gaps-edited" />
    </Tooltip>
  )
}

/** In the details pane: the page values the player typed in the Edit form, so they read as theirs, not the log's. */
export function HandFieldsLine({ row }: { row: GapRow }): JSX.Element | null {
  const fields = handFields(row)
  if (fields.length === 0) return null
  return (
    <Typography variant="caption" sx={{ color: 'info.main' }} component="div" data-testid="gaps-hand-fields">
      Entered by you: {fields.map((f) => `${f.label} ${f.value}`).join(' · ')}.
    </Typography>
  )
}
