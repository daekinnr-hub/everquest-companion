// spells/SpellOfferMessage.tsx - the offer as chat lines to copy: where it goes, words or the app's numbers, and one Copy
// per line, since the game takes 255 characters (owner, 2026-12-16: "they should have a choise of the channel, say, guild,
// reply, text only"; "a choice of words or numbers always"). Both choices are remembered.

import { Fragment, useState, type JSX } from 'react'
import { Alert, Button, Stack, Typography } from '@mui/material'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { LINE_MAX } from '@shared/macros/limits'
import type { SpellCopytextRow } from '@shared/spellCopytext'
import { OFFER_CHANNEL_LABEL, OFFER_CHANNELS, offerMessages, unnumberedSpells, type OfferForm } from '@shared/spellOffers'
import { ViewToggle } from '../../components/ViewToggle'
import { copyText } from '../../lib/clipboard'

const FORMS: readonly OfferForm[] = ['words', 'codes']
const FORM_LABEL: Record<OfferForm, string> = { words: 'Words', codes: 'Numbers' }
const FORM_HINT: Record<OfferForm, string> = {
  words: 'Anyone can read it.',
  codes: "The game's spell numbers: shorter, and only players with this app can read them."
}

/** A choice from a closed list, kept across restarts. */
function useChoice<T extends string>(key: string, options: readonly T[], first: T): [T, (next: T) => void] {
  const [value, set] = useState<T>(() => options.find((o) => o === localStorage.getItem(key)) ?? first)
  return [
    value,
    (next) => {
      set(next)
      localStorage.setItem(key, next)
    }
  ]
}

function Choice<T extends string>(p: { label: string; options: readonly T[]; names: Record<T, string>; value: T; onPick: (v: T) => void; testId: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <Typography variant="body2" color="text.secondary">
        {p.label}
      </Typography>
      <ViewToggle label={p.label} value={p.value} options={p.options.map((o) => ({ value: o, label: p.names[o], testId: `${p.testId}-${o}` }))} onChange={p.onPick} />
    </Stack>
  )
}

function Line({ text, at, of }: { text: string; at: number; of: number }): JSX.Element {
  const [done, setDone] = useState<{ text: string; ok: boolean } | null>(null)
  const said = done?.text === text ? done : null
  return (
    <Stack spacing={0.5}>
      <Typography variant="body2" data-testid="spell-offer-line" sx={{ fontFamily: 'monospace', bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
        {/* the numbers have no spaces: a line may break after a comma, never inside one */}
        {text.split(',').map((part, i) => (
          <Fragment key={`${String(i)}:${part}`}>
            {i > 0 && (
              <>
                ,<wbr />
              </>
            )}
            {part}
          </Fragment>
        ))}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Button
          size="small"
          variant="contained"
          startIcon={<ContentCopyIcon />}
          data-testid="spell-offer-copy"
          onClick={() => {
            void copyText(text).then((ok) => {
              setDone({ text, ok })
            })
          }}
        >
          {of > 1 ? `Copy ${String(at)} of ${String(of)}` : 'Copy'}
        </Button>
        <Typography variant="caption" color={said?.ok === false ? 'error' : 'text.secondary'} role="status">
          {said === null ? `${String(text.length)} of ${String(LINE_MAX)} characters` : said.ok ? 'Copied. Paste it in the game.' : 'Could not copy. Try again.'}
        </Typography>
      </Stack>
    </Stack>
  )
}

export function SpellOfferMessage({ spells }: { spells: readonly SpellCopytextRow[] }): JSX.Element {
  const [channel, setChannel] = useChoice('eq.spellOffers.channel', OFFER_CHANNELS, 'guild')
  const [form, setForm] = useChoice('eq.spellOffers.form', FORMS, 'words')
  const lines = offerMessages(spells, channel, form)
  const unnumbered = form === 'codes' ? unnumberedSpells(spells) : []
  return (
    <Stack spacing={1} data-testid="spell-offer-message">
      <Typography variant="subtitle2">Your message</Typography>
      <Choice label="Send to" options={OFFER_CHANNELS} names={OFFER_CHANNEL_LABEL} value={channel} onPick={setChannel} testId="spell-offer-channel" />
      <Choice label="Write spells as" options={FORMS} names={FORM_LABEL} value={form} onPick={setForm} testId="spell-offer-form" />
      <Typography variant="caption" color="text.secondary">
        {FORM_HINT[form]}
      </Typography>
      {lines.length === 0 && (
        <Typography variant="body2" color="text.secondary" data-testid="spell-offer-none">
          Tick a scroll to make the message.
        </Typography>
      )}
      {lines.map((text, i) => (
        <Line key={`${String(i)}:${channel}:${form}`} text={text} at={i + 1} of={lines.length} />
      ))}
      {unnumbered.length > 0 && <Alert severity="warning">No number known, so left out: {unnumbered.join(', ')}.</Alert>}
    </Stack>
  )
}
