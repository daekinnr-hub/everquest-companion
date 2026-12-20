// macros/ReferenceSection.tsx — the Macros tab's Reference (fork #12): the rules a macro follows,
// the commands players put in macros, and every activated AA with its Activation ID. Click a row to
// copy it. The same lists sit under each macro's command lines (Finders.tsx) to put straight in.

import { type JSX, useMemo, useState } from 'react'
import { Box, List, ListItem, Paper, Stack, Tab, Typography } from '@mui/material'
import { FilterChip } from '../../components/FilterChip'
import { SectionTabs } from '../../components/SectionTabs'
import { type AaActivation, activationWho, aaActivations, findActivations } from '@shared/macros/aaActivations'
import { type CommandGroup, MACRO_COMMANDS, MACRO_RULES, type MacroCommand, SOURCE_TEXT, findCommands } from '@shared/macros/commands'
import { SearchField } from '../../lib/SearchField'
import { MONO_SX, Quiet } from './macroParts'
import { useMacroUi } from './macroUi'
import { AaRows, CommandRows, GroupChips } from './referenceParts'

type Part = 'commands' | 'aas' | 'rules'

const COPY_TITLE = 'Copy it'

function Rules(): JSX.Element {
  return (
    <List dense disablePadding data-testid="macro-rules">
      {MACRO_RULES.map((r) => (
        <ListItem key={r.text} disableGutters sx={{ display: 'block', py: 0.5 }} data-testid="macro-rule">
          <Typography variant="body2">{r.text}</Typography>
          {r.example !== undefined && (
            <Typography variant="body2" sx={{ ...MONO_SX, color: 'text.secondary' }}>
              {r.example}
            </Typography>
          )}
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {SOURCE_TEXT[r.source]}
          </Typography>
        </ListItem>
      ))}
    </List>
  )
}

function Commands(): JSX.Element {
  const ui = useMacroUi()
  const [text, setText] = useState('')
  const [group, setGroup] = useState<CommandGroup | null>(null)
  const rows = findCommands(MACRO_COMMANDS, text, group)
  const copy = (c: MacroCommand): void => {
    ui.copy(c.example ?? c.insert.trim())
  }
  return (
    <Stack spacing={1}>
      <SearchField
        query={text}
        onChange={setText}
        placeholder="Search commands by name or what they do"
        testid="macro-ref-command-search"
        clearTestid="macro-ref-command-search-clear"
        ariaLabel="Search commands"
        clearLabel="Clear the command search"
        sx={{ width: '100%' }}
      />
      <GroupChips group={group} onGroup={setGroup} />
      <Quiet>
        {`<name>`} must be filled in, {`[x]`} may be left out, a|b is one or the other. A &quot;guide&quot; mark means the form is from guides
        for the older EverQuest and was not checked in EQL. In game, /help normal lists every command.
      </Quiet>
      {rows.length === 0 && <Quiet testid="macro-ref-command-none">No command matches.</Quiet>}
      <CommandRows rows={rows} onPick={copy} pickTitle={COPY_TITLE} />
    </Stack>
  )
}

/** "Everyone", "Archetype", then each class: the chips over the AA list. */
function whoChoices(all: readonly AaActivation[]): string[] {
  return [...new Set(all.map(activationWho))]
}

function Aas(): JSX.Element {
  const ui = useMacroUi()
  const all = useMemo(() => aaActivations(), [])
  const choices = useMemo(() => whoChoices(all), [all])
  const [text, setText] = useState('')
  const [who, setWho] = useState<string | null>(null)
  const rows = findActivations(all, text, who)
  return (
    <Stack spacing={1}>
      <SearchField
        query={text}
        onChange={setText}
        placeholder="Search AAs by name, class or id"
        testid="macro-ref-aa-search"
        clearTestid="macro-ref-aa-search-clear"
        ariaLabel="Search activated AAs"
        clearLabel="Clear the AA search"
        sx={{ width: '100%' }}
      />
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }} data-testid="macro-ref-aa-who">
        {choices.map((c) => {
          return (
            <FilterChip
              key={c}
              label={c}
              on={c === who}
              onChange={(on) => {
                setWho(on ? c : null)
              }}
            />
          )
        })}
      </Stack>
      <Quiet>
        A macro line /alt act followed by the id uses the AA. The game also takes the AA&apos;s name in place of the id. Ids are from the wiki&apos;s
        AA page; the game&apos;s AA window does not show them. AAs that share a reuse timer number share one cooldown.
      </Quiet>
      {rows.length === 0 && <Quiet testid="macro-ref-aa-none">No activated AA matches.</Quiet>}
      <AaRows
        rows={rows}
        full
        pickTitle={COPY_TITLE}
        onPick={(a) => {
          ui.copy(`/alt act ${String(a.id)}`)
        }}
      />
    </Stack>
  )
}

export function ReferenceSection(): JSX.Element {
  const [part, setPart] = useState<Part>('commands')
  return (
    <Box sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }} data-testid="macro-reference">
      <Paper variant="outlined" sx={{ p: 1.5, maxWidth: 900 }}>
        <SectionTabs
          value={part}
          onChange={(_e, next: Part) => {
            setPart(next)
          }}
          sx={{ mb: 1 }}
        >
          <Tab value="commands" label="Commands" data-testid="macro-ref-tab-commands" />
          <Tab value="aas" label="AA activation IDs" data-testid="macro-ref-tab-aas" />
          <Tab value="rules" label="Macro rules" data-testid="macro-ref-tab-rules" />
        </SectionTabs>
        {part === 'commands' && <Commands />}
        {part === 'aas' && <Aas />}
        {part === 'rules' && <Rules />}
      </Paper>
    </Box>
  )
}
