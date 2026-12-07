// chat/ChatNoiseDialog.tsx — the noise filter's settings (owner, 2026-12-06: "some sort of 'filter noise' they can
// edit settings for"). Each rule switches on and off; its words (or `/pattern/`) can be edited; the player adds
// rules of their own and deletes those. The app's own rules can be switched off, never deleted. A pattern that
// does not compile says so and hides nothing (shared/chatNoise.ts).

import { useState, type JSX } from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Switch, TextField, Typography } from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import { newRuleId, ruleWorks, withoutRule, type NoiseRule } from '@shared/chatNoise'
import { Tooltip } from '../../lib/Tooltip'

function RuleRow({ rule, onChange, onDelete }: { rule: NoiseRule; onChange: (r: NoiseRule) => void; onDelete: () => void }): JSX.Element {
  const works = ruleWorks(rule)
  return (
    <Stack direction="row" spacing={1} data-testid={`chat-noise-rule-${rule.id}`} sx={{ alignItems: 'center' }}>
      <Switch checked={rule.on} onChange={(e) => onChange({ ...rule, on: e.target.checked })} slotProps={{ input: { 'aria-label': rule.label } }} data-testid={`chat-noise-switch-${rule.id}`} />
      <Typography variant="body2" sx={{ width: 230, flexShrink: 0 }}>
        {rule.label}
      </Typography>
      {rule.kind === 'repeat' ? (
        <Typography variant="caption" sx={{ color: 'text.secondary', flexGrow: 1 }}>
          Same speaker, same words
        </Typography>
      ) : (
        <TextField
          size="small"
          value={rule.match}
          onChange={(e) => onChange({ ...rule, match: e.target.value })}
          error={!works}
          helperText={works ? undefined : rule.kind === 'regex' ? 'This pattern does not work, so it hides nothing' : 'Add a word'}
          placeholder={rule.kind === 'regex' ? '/pattern/i' : 'words, separated, by commas'}
          sx={{ flexGrow: 1 }}
          slotProps={{
            htmlInput: {
              'aria-label': `${rule.label}: words`,
              'data-testid': `chat-noise-match-${rule.id}`
            }
          }}
        />
      )}
      {rule.builtin === true ? (
        <span style={{ width: 34 }} />
      ) : (
        <Tooltip title="Delete this rule">
          <IconButton size="small" aria-label={`Delete ${rule.label}`} onClick={onDelete}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  )
}

export function ChatNoiseDialog({ open, rules, onRules, onClose }: { open: boolean; rules: readonly NoiseRule[]; onRules: (next: NoiseRule[]) => void; onClose: () => void }): JSX.Element {
  const [label, setLabel] = useState('')
  const [match, setMatch] = useState('')
  const set = (i: number, r: NoiseRule): void => onRules(rules.map((x, j) => (j === i ? r : x)))
  const add = (): void => {
    const words = match.trim()
    if (words === '') return
    const kind = /^\/.+\/[a-z]*$/.test(words) ? 'regex' : 'words'
    onRules([
      ...rules,
      {
        id: newRuleId(rules, Date.now()),
        label: label.trim() === '' ? words : label.trim(),
        kind,
        match: words,
        on: true
      }
    ])
    setLabel('')
    setMatch('')
  }
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth data-testid="chat-noise-dialog">
      <DialogTitle>Noise filter</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
          Hides public chat you don&apos;t care about. Tells, group, guild and raid are never hidden.
        </Typography>
        <Stack spacing={1}>
          {rules.map((r, i) => (
            <RuleRow key={r.id} rule={r} onChange={(next) => set(i, next)} onDelete={() => onRules(withoutRule(rules, r.id))} />
          ))}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 2, alignItems: 'flex-start' }}>
          <TextField
            size="small"
            label="New rule's name"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            sx={{ width: 230 }}
            slotProps={{ htmlInput: { 'data-testid': 'chat-noise-new-label' } }}
          />
          <TextField
            size="small"
            label="Words to hide (or /pattern/)"
            value={match}
            onChange={(e) => setMatch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add()
            }}
            sx={{ flexGrow: 1 }}
            slotProps={{ htmlInput: { 'data-testid': 'chat-noise-new-match' } }}
          />
          <Button variant="outlined" onClick={add} disabled={match.trim() === ''} data-testid="chat-noise-add">
            Add
          </Button>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="chat-noise-done">
          Done
        </Button>
      </DialogActions>
    </Dialog>
  )
}
