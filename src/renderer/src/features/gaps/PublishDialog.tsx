// PublishDialog — Publish to wiki from a Gaps row (owner, 2026-11-29: "8 with the review";
// plans/2026-11-29-gaps-publish.md). Sign in with the saved Bot password, then a review of exactly
// what would change (the page read fresh: account, page, diff), one "I reviewed these changes" tick,
// then Publish. Nothing is written to the wiki before that click; a changed text needs a new review.

import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, Stack, Typography } from '@mui/material'
import { alpha, type Theme } from '@mui/material/styles'
import { wikiPageUrl } from '@shared/gapUrls'
import { goodBadTint } from '@shared/goodBad'
import { BOT_PASSWORDS_URL, foldDiff, GRANT_CREATE, GRANT_EDIT, lineDiff, type ShownLine, type PublishMode, type WikiPublishReply, type WikiReviewReply } from '@shared/wikiPublish'
import type { DropObsReply } from '@shared/dropObs'
import { WikiSignInLine } from '../../components/WikiSignInLine'

type Step =
  | { at: 'loading' }
  | { at: 'signin'; hasSavedPassword: boolean; message?: string; note?: string }
  | { at: 'reviewing' }
  | { at: 'reviewed'; review: Extract<WikiReviewReply, { ok: true }>; draft: string; message?: string }
  | { at: 'publishing' }
  | { at: 'done'; reply: WikiPublishReply }
  | { at: 'failed'; message: string }

// The diff's added / removed lines are good / bad colours, so Colorblind-friendly colours tints them blue / orange.
const LINE_SX = { add: { bgcolor: goodBadTint('good', 'rgb(76, 175, 80)', 18) }, del: { bgcolor: (t: Theme) => alpha(t.palette.error.main, 0.18), textDecoration: 'line-through' }, same: {}, fold: { color: 'text.secondary', fontStyle: 'italic' } } as const
const MARK = { add: '+ ', del: '- ', same: '  ', fold: '' } as const

/** A folded line diff, added lines marked `+` (also GiftCopyDialog.tsx). */
export function DiffBox({ lines, testId = 'publish-diff' }: { lines: ShownLine[]; testId?: string }): JSX.Element {
  return (
    <Box component="pre" data-testid={testId} sx={{ m: 0, p: 1, maxHeight: '40vh', overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap', bgcolor: 'background.default', borderRadius: 1 }}>
      {lines.map((l, i) => (
        <Box key={i} component="span" sx={{ display: 'block', ...LINE_SX[l.op] }}>
          {MARK[l.op]}
          {l.text}
        </Box>
      ))}
    </Box>
  )
}

/** Sign out and Delete stored credentials (owner, 2026-12-07): the saved sign-in's, shared with
 *  Preferences, Loot to the wiki; both end this session and the loot sender's (ipc/dropObs.ts). */
interface SignInActs {
  signOut: () => void
  forget: () => void
}

function SignIn({ step, onSignIn, acts }: { step: Extract<Step, { at: 'signin' }>; onSignIn: () => void; acts: SignInActs }): JSX.Element {
  return (
    <Stack spacing={1}>
      <WikiSignInLine saved={step.hasSavedPassword} signedInAs="" onSignOut={acts.signOut} onForget={acts.forget} />
      {step.note !== undefined && <Alert severity="success">{step.note}</Alert>}
      <Typography variant="body2">
        Publishing signs in with the Bot password saved under Preferences, Loot to the wiki. It needs the grants &quot;{GRANT_EDIT}&quot; and &quot;{GRANT_CREATE}&quot; on{' '}
        <Link href={BOT_PASSWORDS_URL} target="_blank" rel="noreferrer">
          Special:BotPasswords
        </Link>
        . Never your main wiki password.
      </Typography>
      {!step.hasSavedPassword && <Alert severity="info">No Bot password is saved yet. Save one under Preferences, Loot to the wiki, then come back.</Alert>}
      {step.message !== undefined && <Alert severity="warning">{step.message}</Alert>}
      {step.hasSavedPassword && (
        <Button variant="contained" sx={{ alignSelf: 'flex-start' }} onClick={onSignIn} data-testid="publish-signin">
          Sign in
        </Button>
      )}
    </Stack>
  )
}

function Review({ step, checked, onCheck, acts }: { step: Extract<Step, { at: 'reviewed' }>; checked: boolean; onCheck: (v: boolean) => void; acts: SignInActs }): JSX.Element {
  const { plan, account } = step.review
  const lines = plan.kind === 'update' ? foldDiff(lineDiff(plan.oldText, plan.text)) : plan.kind === 'create' ? plan.text.split('\n').map((text) => ({ op: 'add' as const, text })) : []
  return (
    <Stack spacing={1}>
      <WikiSignInLine saved signedInAs={account} onSignOut={acts.signOut} onForget={acts.forget} />
      <Typography variant="body2">
        Page:{' '}
        <Link href={wikiPageUrl(plan.title)} target="_blank" rel="noreferrer">
          {plan.title}
        </Link>
        {plan.kind === 'create' && ' (new page)'}
        {plan.kind === 'update' && ` (fills empty fields: ${plan.filled.join(', ')}; the rest of the page stays as it is)`}
      </Typography>
      {plan.kind === 'refuse' && <Alert severity="info">{plan.reason}</Alert>}
      {plan.kind !== 'refuse' && (
        <>
          <Typography variant="body2">
            Summary: <em>{plan.summary}</em>
          </Typography>
          <DiffBox lines={lines} />
          {step.message !== undefined && <Alert severity="warning">{step.message}</Alert>}
          <FormControlLabel control={<Checkbox checked={checked} onChange={(e) => onCheck(e.target.checked)} data-testid="publish-reviewed" />} label="I reviewed these changes" />
        </>
      )}
    </Stack>
  )
}

function Result({ reply }: { reply: WikiPublishReply }): JSX.Element {
  if (!reply.ok) return <Alert severity="error">{reply.message}</Alert>
  return (
    <Alert severity="success" data-testid="publish-done">
      {reply.message}{' '}
      <Link href={wikiPageUrl(reply.title)} target="_blank" rel="noreferrer">
        Open the page
      </Link>
      {!reply.nochange && reply.revid > 0 && (
        <>
          {' · '}
          <Link href={`https://eqlwiki.com/index.php?oldid=${String(reply.revid)}&diff=prev`} target="_blank" rel="noreferrer">
            See the change
          </Link>
        </>
      )}
    </Alert>
  )
}

function Body({ step, checked, setChecked, signIn, acts }: { step: Step; checked: boolean; setChecked: (v: boolean) => void; signIn: () => void; acts: SignInActs }): JSX.Element {
  if (step.at === 'signin') return <SignIn step={step} onSignIn={signIn} acts={acts} />
  if (step.at === 'reviewed') return <Review step={step} checked={checked} onCheck={setChecked} acts={acts} />
  if (step.at === 'done') return <Result reply={step.reply} />
  if (step.at === 'failed') return <Alert severity="error">{step.message}</Alert>
  const words = { loading: 'Checking the wiki sign-in…', reviewing: 'Reading the page from the wiki…', publishing: 'Publishing…' }[step.at]
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <CircularProgress size={16} />
      <Typography variant="body2">{words}</Typography>
    </Stack>
  )
}

export function PublishDialog({ title, mode, draft, onPublished, onClose }: { title: string; mode: PublishMode; draft: () => string; onPublished: () => void; onClose: () => void }): JSX.Element {
  const [step, setStep] = useState<Step>({ at: 'loading' })
  const [checked, setChecked] = useState(false)
  const draftRef = useRef(draft)
  useEffect(() => {
    draftRef.current = draft
  })
  // An answer that lands after Close is dropped. Setup sets it back to true: StrictMode (the dev
  // app) runs setup, cleanup, setup on the same ref, and a cleanup-only effect left it false.
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])
  const go = useCallback((s: Step) => {
    if (open.current) setStep(s)
  }, [])

  const review = useCallback(() => {
    setChecked(false)
    go({ at: 'reviewing' })
    const text = draftRef.current()
    window.eq
      .wikiPublishReview(title, text, mode)
      .then((r) => go(r.ok ? { at: 'reviewed', review: r, draft: text } : r.needsSignIn === true ? { at: 'signin', hasSavedPassword: true, message: r.message } : { at: 'failed', message: r.message }))
      .catch(() => go({ at: 'failed', message: 'Could not read the page from the wiki.' }))
  }, [go, mode, title])

  const signIn = useCallback(() => {
    go({ at: 'loading' })
    window.eq
      .wikiPublishSignIn()
      .then((r) => (r.ok ? review() : go({ at: 'signin', hasSavedPassword: true, message: r.message })))
      .catch(() => go({ at: 'signin', hasSavedPassword: true, message: 'Sign-in failed.' }))
  }, [go, review])

  // Sign out or Delete stored credentials: back to the sign-in step, with what the app now holds.
  const after = useCallback(
    (p: Promise<DropObsReply>, failed: string) => {
      setChecked(false)
      go({ at: 'loading' })
      p.then((r) => {
        const hasSavedPassword = r.status.hasPassword && r.status.username !== ''
        go(r.ok ? { at: 'signin', hasSavedPassword, note: r.message } : { at: 'signin', hasSavedPassword, message: r.message })
      }).catch(() => go({ at: 'failed', message: failed }))
    },
    [go]
  )
  const acts: SignInActs = {
    signOut: () => after(window.eq.dropObsSignOut(), 'Could not sign out.'),
    forget: () => after(window.eq.dropObsForget(), 'Could not delete the stored credentials.')
  }

  // Opening the dialog is the player's click: signed in already, it goes straight to the review read.
  useEffect(() => {
    window.eq
      .wikiPublishStatus()
      .then((s) => (s.signedInAs !== '' ? review() : go({ at: 'signin', hasSavedPassword: s.hasSavedPassword })))
      .catch(() => go({ at: 'failed', message: 'Could not check the wiki sign-in.' }))
  }, [go, review])

  const publish = (): void => {
    if (step.at !== 'reviewed' || step.review.plan.kind === 'refuse') return
    // The log moved on since the review: the text to send is not the one reviewed.
    if (draftRef.current() !== step.draft) {
      setChecked(false)
      setStep({ ...step, message: 'The page text changed since your review. Review again.' })
      return
    }
    const { ticket, plan } = step.review
    go({ at: 'publishing' })
    window.eq
      .wikiPublishSend(ticket, plan.text)
      .then((reply) => {
        if (reply.ok) onPublished()
        go({ at: 'done', reply })
      })
      .catch(() => go({ at: 'failed', message: 'The app lost the answer. Open the page to see whether your change is there before you try again.' }))
  }

  const canPublish = step.at === 'reviewed' && step.review.plan.kind !== 'refuse' && checked && step.message === undefined
  const canReview = step.at === 'reviewed' || step.at === 'failed' || (step.at === 'done' && !step.reply.ok && step.reply.reviewAgain)
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth data-testid="publish-dialog" onClick={(e) => e.stopPropagation()}>
      <DialogTitle>Publish to wiki: {title}</DialogTitle>
      <DialogContent>
        <Body step={step} checked={checked} setChecked={setChecked} signIn={signIn} acts={acts} />
      </DialogContent>
      <DialogActions>
        {canReview && <Button onClick={review}>Review again</Button>}
        {step.at === 'reviewed' && step.review.plan.kind !== 'refuse' && (
          <Button variant="contained" disabled={!canPublish} onClick={publish} data-testid="publish-send">
            Publish
          </Button>
        )}
        <Button onClick={onClose}>{step.at === 'done' ? 'Close' : 'Cancel'}</Button>
      </DialogActions>
    </Dialog>
  )
}
