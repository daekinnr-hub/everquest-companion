// DropObsSetting — Preferences → Game → "Send my loot to the wiki"
// (docs/community/requirements/drop-db-submit.md; main/dropObs/service.ts; words in dropObsView.ts).
//
// OFF FOR EVERY PLAYER. While it is Off nothing goes to the wiki; the card still shows how much loot
// is ready, so the player knows what choosing a way to send would send, and above the ways to send
// it lists every field that can go and what never does (DropObsSentList.tsx, 2026-12-05).
//
// THE FLOW: until a sign-in has worked, the card is two numbered steps (make a Bot password on the
// wiki; paste its user name and password, one button saves and signs in). After that the steps fold
// into one "Signed in as …" line with Change and Remove. Then the player picks how loot is sent
// (owner, 2026-11-24): Off, Send in the background (a trickle as they play), or Only when I press
// Send (a Send now button that sends what is waiting and stops). Background and Send now sign in
// first when the saved sign-in has not worked yet. The status is asked again every few seconds while
// the card is open, so the count runs down as batches go: a bar of what went against the whole, the
// count at its end and the time left beside it (2026-11-28), and the same status can put a small
// copy in the title bar if the player turns that on (dropObsLive.ts, components/LootSendChip.tsx).
//
// THE CREDIT SWITCH (owner, 2026-12-17, "sure"): under What can be sent, off by default; on, each
// report carries the attached character's name (`characterName`), the one shown under the switch.
//
// The password is encrypted on this computer and never shown again. Links open the system browser
// (main's window-open handler), like every other wiki link in the app.

import { type JSX, type ReactNode, useCallback, useEffect, useState } from 'react'
import { Alert, Box, Button, Collapse, FormControlLabel, LinearProgress, Link, Radio, RadioGroup, Stack, Switch, TextField, Typography } from '@mui/material'
import { WikiSignInLine } from '../../components/WikiSignInLine'
import { BOT_PASSWORDS_URL, CREDIT_NAME_SAID, DROP_DATABASE_URL, type DropObsMode, type DropObsReply, type DropObsStatus } from '@shared/dropObs'
import { fmtCount, keptLabel, keptReason, progressView, sendBar, setupStage, type ProgressTone } from './dropObsView'
import { publishDropObsStatus, useDropObsInTitleBar } from './dropObsLive'
import { DropObsSentList } from './DropObsSentList'

const POLL_MS = 5000
const GRANT = 'Submit attributed gameplay observations'

type Run = (p: Promise<DropObsReply>) => Promise<DropObsReply>

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

function Step(props: { n: number; title: string; children: ReactNode }): JSX.Element {
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
      <Box
        sx={{
          flex: '0 0 auto',
          width: 22,
          height: 22,
          borderRadius: '50%',
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
          fontSize: 13,
          fontWeight: 600,
          display: 'grid',
          placeItems: 'center',
          mt: '1px'
        }}
      >
        {props.n}
      </Box>
      <Stack spacing={0.75} sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {props.title}
        </Typography>
        {props.children}
      </Stack>
    </Stack>
  )
}

/** Step 1: what to do on the wiki, in the order its pages ask. */
function MakeBotPassword(): JSX.Element {
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }} component="div">
      Sign in to the wiki, open{' '}
      <Link href={BOT_PASSWORDS_URL} {...ext}>
        Special:BotPasswords
      </Link>
      , type a name such as <b>Companion</b> and press Create. Tick only <b>{GRANT}</b>, then Create again. The wiki
      shows a user name like <b>YourName@Companion</b> and a password: you need both. Never use your main wiki
      password here.
    </Typography>
  )
}

/** Whether the one button can go, and what it says: Sign in when the saved pair is kept as it is. */
function signInButton(st: DropObsStatus, user: string, pass: string, busy: boolean): { canSubmit: boolean; label: string } {
  const name = user.trim()
  const keepSaved = st.hasPassword && pass === '' && name === st.username
  const canSubmit = !busy && st.encryptionAvailable && name !== '' && (pass !== '' || st.hasPassword)
  return { canSubmit, label: busy ? 'Signing in…' : keepSaved ? 'Sign in' : 'Save and sign in' }
}

/** Step 2 (and Change): the user name and password, one button that saves and signs in. */
function SignInFields(props: { st: DropObsStatus; run: Run; onDone?: () => void }): JSX.Element {
  const { st, run, onDone } = props
  const [user, setUser] = useState(st.username)
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const { canSubmit, label } = signInButton(st, user, pass, busy)
  const submit = (): void => {
    if (!canSubmit) return
    setBusy(true)
    void run(window.eq.dropObsSaveAccount(user, pass)).then(async (r) => {
      if (r.ok) {
        setPass('')
        const t = await run(window.eq.dropObsTest())
        if (t.ok) onDone?.()
      }
      setBusy(false)
    })
  }
  const noAt = user.trim() !== '' && !user.includes('@')
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <TextField
          size="small"
          label="Bot user name"
          placeholder="YourName@Companion"
          value={user}
          error={noAt}
          helperText={noAt ? 'It has an @ in it, like YourName@Companion' : undefined}
          onChange={(e) => setUser(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{ htmlInput: { 'data-testid': 'drop-obs-user', spellCheck: false } }}
        />
        <TextField
          size="small"
          type="password"
          label="Bot password"
          placeholder={st.hasPassword ? 'saved (leave empty to keep)' : ''}
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{ htmlInput: { 'data-testid': 'drop-obs-pass', autoComplete: 'off' } }}
        />
      </Stack>
      <Stack direction="row" spacing={1}>
        <Button size="small" variant="contained" data-testid="drop-obs-save" disabled={!canSubmit} onClick={submit}>
          {label}
        </Button>
        {onDone !== undefined && st.signedInAs !== '' && (
          <Button size="small" onClick={onDone}>
            Cancel
          </Button>
        )}
      </Stack>
      {!st.encryptionAvailable && (
        <Typography variant="caption" sx={{ color: 'warning.main' }}>
          This computer cannot encrypt a saved password, so the sign-in cannot be saved.
        </Typography>
      )}
    </Stack>
  )
}

/** The saved sign-in's state with Sign out and Delete stored credentials (components/WikiSignInLine.tsx).
 *  Both end the Publish to wiki session too (ipc/dropObs.ts). */
function SignInLine(props: { st: DropObsStatus; run: Run; extra?: ReactNode }): JSX.Element {
  const { st, run, extra } = props
  const saved = st.hasPassword && st.username !== ''
  return (
    <WikiSignInLine
      saved={saved}
      signedInAs={st.signedInAs}
      detail={saved ? st.username : undefined}
      extra={extra}
      onSignOut={() => void run(window.eq.dropObsSignOut())}
      onForget={() => void run(window.eq.dropObsForget())}
    />
  )
}

const TONE_FG: Record<ProgressTone, string> = { info: 'text.primary', busy: 'text.primary', done: 'success.main', warn: 'warning.main' }
const BAR_COLOR: Record<ProgressTone, 'primary' | 'success' | 'warning' | 'inherit'> = { info: 'inherit', busy: 'primary', done: 'success', warn: 'warning' }

/** Sent against sent plus left, the count at the end, and the time left under it while sending. */
function SendProgress(props: { st: DropObsStatus }): JSX.Element | null {
  const bar = sendBar(props.st)
  if (bar === null) return null
  return (
    <Box sx={{ mt: 0.75 }} data-testid="drop-obs-bar" data-state={bar.state}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <LinearProgress
          variant="determinate"
          value={bar.fraction * 100}
          color={BAR_COLOR[bar.tone]}
          aria-label={`${bar.count} sent`}
          sx={{ flex: 1, height: 8, borderRadius: 1, ...(bar.tone === 'info' && { color: 'text.disabled' }) }}
        />
        <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }} data-testid="drop-obs-bar-count">
          {bar.count} ({bar.percent})
        </Typography>
      </Stack>
      {bar.timeLeft !== null && (
        <Typography variant="caption" sx={{ display: 'block', fontWeight: 600 }} data-testid="drop-obs-bar-time">
          {bar.timeLeft.charAt(0).toUpperCase()}
          {bar.timeLeft.slice(1)} left{bar.state === 'paused' ? ' once the wiki takes them again' : ''}
        </Typography>
      )}
    </Box>
  )
}

/** The switch that puts a small copy of the bar in the title bar. Off by default. */
function TitleBarSwitch(): JSX.Element {
  const [on, setOn] = useDropObsInTitleBar()
  return (
    <Stack spacing={0.25}>
      <FormControlLabel
        control={<Switch size="small" checked={on} onChange={(e) => setOn(e.target.checked)} slotProps={{ input: { 'data-testid': 'drop-obs-title-bar' } as object }} />}
        label={<Typography variant="body2">Show the sending progress in the title bar</Typography>}
      />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {on
          ? 'While reports are being sent, the title bar shows how far along it is and the time left. Click it to come back here.'
          : 'Off. Nothing is added to the title bar.'}
      </Typography>
    </Stack>
  )
}

/** The credit switch: the character's name with each report, off by default (owner, 2026-12-17). */
function CreditNameSwitch(props: { st: DropObsStatus; run: Run }): JSX.Element {
  const { st, run } = props
  return (
    <Stack spacing={0.25} data-testid="drop-obs-credit">
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={st.creditName}
            onChange={(e) => void run(window.eq.dropObsSetCreditName(e.target.checked))}
            slotProps={{ input: { 'data-testid': 'drop-obs-credit-name' } as object }}
          />
        }
        label={<Typography variant="body2">{CREDIT_NAME_SAID}</Typography>}
      />
      <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="drop-obs-credit-as">
        {!st.creditName ? 'Off. Your reports go without a name.' : st.creditAs !== '' ? `Sent as ${st.creditAs}.` : 'Sent as the character whose log is attached.'}
      </Typography>
    </Stack>
  )
}

/** The live status, the Sign in again button after a stop, and the reports the wiki did not take. */
function StatusBox(props: { st: DropObsStatus; run: Run }): JSX.Element {
  const { st, run } = props
  const [showKept, setShowKept] = useState(false)
  const view = progressView(st, Date.now())
  return (
    <Box sx={{ p: 1.25, borderRadius: 1, bgcolor: 'action.hover' }} data-testid="drop-obs-status">
      <Typography variant="body2" sx={{ color: TONE_FG[view.tone] }}>
        {view.headline}
      </Typography>
      <SendProgress st={st} />
      {view.detail !== null && (
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
          {view.detail}
        </Typography>
      )}
      {st.stopped !== null && (
        <Button size="small" variant="outlined" sx={{ mt: 1 }} data-testid="drop-obs-retry" onClick={() => void run(window.eq.dropObsTest())}>
          Sign in again
        </Button>
      )}
      {st.kept > 0 && (
        <Box sx={{ mt: 0.75 }}>
          <Link component="button" type="button" variant="caption" onClick={() => setShowKept((v) => !v)} data-testid="drop-obs-kept-toggle">
            {showKept ? 'Hide' : 'Show'} {fmtCount(st.kept)} the wiki did not take
          </Link>
          <Collapse in={showKept} unmountOnExit>
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5, maxHeight: 180, overflowY: 'auto' }}>
              {st.keptItems.map((k, i) => (
                <Typography component="li" variant="caption" sx={{ color: 'text.secondary' }} key={`${k.observedAt}-${String(i)}`}>
                  {keptLabel(k)}, {new Date(k.observedAt).toLocaleString()}: {keptReason(k.code)}
                </Typography>
              ))}
            </Box>
            {st.kept > st.keptItems.length && (
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Showing the newest {fmtCount(st.keptItems.length)}.
              </Typography>
            )}
          </Collapse>
        </Box>
      )}
    </Box>
  )
}

const MODES: { mode: DropObsMode; label: string; hint: string }[] = [
  { mode: 'off', label: 'Off', hint: 'Nothing is sent.' },
  { mode: 'background', label: 'Send in the background', hint: 'Your loot and kills go up a little at a time as you play.' },
  { mode: 'manual', label: 'Only when I press Send', hint: 'Nothing goes until you press Send now; then what is waiting is sent and it stops.' }
]

/** How loot is sent, and in manual mode the Send now button with what it would send. */
function ModeChoice(props: { st: DropObsStatus; run: Run; locked: boolean }): JSX.Element {
  const { st, run, locked } = props
  const left = st.ready === null ? 0 : st.ready + st.inFlight
  return (
    <Stack spacing={0.5}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        How to send
      </Typography>
      <RadioGroup value={st.mode} onChange={(e) => void run(window.eq.setDropObsMode(e.target.value as DropObsMode))} data-testid="drop-obs-mode">
        {MODES.map((m) => (
          <FormControlLabel
            key={m.mode}
            value={m.mode}
            disabled={locked && m.mode !== 'off'}
            control={<Radio size="small" slotProps={{ input: { 'data-testid': `drop-obs-mode-${m.mode}` } as object }} />}
            sx={{ alignItems: 'flex-start', '& .MuiRadio-root': { pt: 0.25 } }}
            label={
              <Box>
                <Typography variant="body2">{m.label}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {m.hint}
                </Typography>
              </Box>
            }
          />
        ))}
      </RadioGroup>
      {locked && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Sign in above first.
        </Typography>
      )}
      {st.mode === 'manual' && (
        <Box>
          <Button
            size="small"
            variant="contained"
            data-testid="drop-obs-send-now"
            disabled={st.sendingNow || left === 0 || st.ready === null}
            onClick={() => void run(window.eq.dropObsSendNow())}
          >
            {st.sendingNow ? 'Sending…' : left === 0 ? 'Nothing to send' : `Send ${fmtCount(left)} now`}
          </Button>
        </Box>
      )}
    </Stack>
  )
}

export function DropObsSetting(): JSX.Element {
  const [st, setSt] = useState<DropObsStatus | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    let live = true
    const read = (): void =>
      void window.eq.dropObsStatus().then((s) => {
        if (!live) return
        setSt(s)
        publishDropObsStatus(s)
      })
    read()
    const t = setInterval(read, POLL_MS)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [])

  const run = useCallback<Run>(async (p) => {
    setMsg(null)
    const r = await p
    setSt(r.status)
    publishDropObsStatus(r.status)
    setMsg({ ok: r.ok, text: r.message })
    return r
  }, [])

  // A success note says its piece and goes; a failure stays until the next action.
  useEffect(() => {
    if (msg?.ok !== true) return
    const t = setTimeout(() => setMsg(null), 6000)
    return () => clearTimeout(t)
  }, [msg])

  if (st === null) return <Typography variant="body2">Loading…</Typography>
  const stage = setupStage(st)
  const signedIn = stage === 'signed-in'
  return (
    <Stack spacing={1.5} data-testid="pref-drop-obs">
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Sends the loot you take off corpses and the kills the log credits to you to the wiki, so its loot lists show real
        drop rates. What is already in your log is sent too, newest first. Every field that can be sent is listed below,
        above How to send. See the results on the wiki&apos;s{' '}
        <Link href={DROP_DATABASE_URL} {...ext}>
          drop list
        </Link>
        .
      </Typography>

      {!signedIn || editing ? (
        <Stack spacing={1.5}>
          {!editing && <SignInLine st={st} run={run} />}
          {!editing && (
            <Step n={1} title="Make a Bot password on the wiki">
              <MakeBotPassword />
            </Step>
          )}
          <Step n={editing ? 1 : 2} title={editing ? 'Change the sign-in' : 'Paste it here'}>
            <SignInFields st={st} run={run} onDone={editing ? () => setEditing(false) : undefined} />
          </Step>
        </Stack>
      ) : (
        <Box data-testid="drop-obs-signed-in">
          <SignInLine
            st={st}
            run={run}
            extra={
              <Button size="small" onClick={() => setEditing(true)}>
                Change
              </Button>
            }
          />
        </Box>
      )}

      <DropObsSentList />
      <CreditNameSwitch st={st} run={run} />
      <ModeChoice st={st} run={run} locked={stage === 'no-sign-in'} />

      <StatusBox st={st} run={run} />
      <TitleBarSwitch />
      {msg !== null && (
        <Alert severity={msg.ok ? 'success' : 'warning'} onClose={() => setMsg(null)}>
          {msg.text}
        </Alert>
      )}
    </Stack>
  )
}
