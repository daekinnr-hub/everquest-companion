// WikiSignInLine.tsx — the saved wiki sign-in's state and its two actions, one look wherever it is
// shown (owner, 2026-12-07: "sure signout and a separate delete stored credentials"; shared/wikiSignIn.ts
// holds the words). Used by Preferences, Loot to the wiki (DropObsSetting.tsx) and the Publish to wiki
// dialog (PublishDialog.tsx). Sign out ends the wiki sessions and keeps the saved Bot password; Delete
// stored credentials asks first, then removes the saved user name and password from disk and signs out.

import { type JSX, type ReactNode, useState } from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography } from '@mui/material'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import { WIKI_FORGET_CONFIRM, WIKI_FORGET_TITLE, wikiSignInActions, wikiSignInState, wikiSignInWords } from '@shared/wikiSignIn'

export function WikiSignInLine(props: {
  /** A Bot user name and password are stored. */
  saved: boolean
  /** The account a sign-in proved, or ''. */
  signedInAs: string
  /** Shown after the words in grey, e.g. the Bot user name. */
  detail?: string
  /** Buttons that go before Sign out (Preferences' Change). */
  extra?: ReactNode
  busy?: boolean
  onSignOut: () => void
  onForget: () => void
}): JSX.Element {
  const { saved, signedInAs, detail, extra, busy = false, onSignOut, onForget } = props
  const [asking, setAsking] = useState(false)
  const state = wikiSignInState(saved, signedInAs)
  const can = wikiSignInActions(state, saved)
  const words = wikiSignInWords(state)
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }} data-testid="wiki-signin-state" data-state={state.kind}>
      {state.kind === 'signed-in' && <CheckCircleIcon fontSize="small" color="success" />}
      <Typography variant="body2" sx={{ color: state.kind === 'signed-in' ? 'text.primary' : 'text.secondary' }}>
        {state.kind === 'signed-in' ? (
          <>
            Signed in as <b>{state.account}</b>
          </>
        ) : (
          words
        )}
      </Typography>
      {detail !== undefined && detail !== '' && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          ({detail})
        </Typography>
      )}
      {extra}
      {can.signOut && (
        <Button size="small" disabled={busy} onClick={onSignOut} data-testid="wiki-signout">
          Sign out
        </Button>
      )}
      {can.forget && (
        <Button size="small" color="inherit" disabled={busy} onClick={() => setAsking(true)} data-testid="wiki-forget">
          Delete stored credentials
        </Button>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} data-testid="wiki-forget-dialog" onClick={(e) => e.stopPropagation()}>
        <DialogTitle>{WIKI_FORGET_TITLE}</DialogTitle>
        <DialogContent>
          <DialogContentText>{WIKI_FORGET_CONFIRM}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            data-testid="wiki-forget-confirm"
            onClick={() => {
              setAsking(false)
              onForget()
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}
