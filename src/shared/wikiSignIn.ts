// shared/wikiSignIn.ts — the saved wiki sign-in's state in plain words (owner, 2026-12-07; requirements/
// drop-db-submit.md). One Bot password, saved by the Loot to the wiki card, serves Loot to the wiki and
// Publish to wiki; both places show its state with the same words and offer the same two actions:
// Sign out (the sessions end, the saved Bot password stays) and Delete stored credentials (the saved
// user name and encrypted password removed from disk, and signed out).

export type WikiSignInState = { kind: 'signed-in'; account: string } | { kind: 'saved' } | { kind: 'none' }

/** `saved`: a Bot user name and password are stored. `signedInAs`: the account a sign-in proved, or ''. */
export function wikiSignInState(saved: boolean, signedInAs: string): WikiSignInState {
  const account = signedInAs.trim()
  if (account !== '') return { kind: 'signed-in', account }
  return saved ? { kind: 'saved' } : { kind: 'none' }
}

/** The state line's words. */
export function wikiSignInWords(state: WikiSignInState): string {
  if (state.kind === 'signed-in') return `Signed in as ${state.account}`
  return state.kind === 'saved' ? 'Saved, not signed in' : 'Nothing saved'
}

/** Which actions the state offers: Sign out only with a session, Delete only with something to delete. */
export function wikiSignInActions(state: WikiSignInState, saved: boolean): { signOut: boolean; forget: boolean } {
  return { signOut: state.kind === 'signed-in', forget: saved || state.kind !== 'none' }
}

export const WIKI_FORGET_TITLE = 'Delete stored credentials?'

/** The confirm's words: what goes, and what it means for the two features. */
export const WIKI_FORGET_CONFIRM =
  'The saved Bot user name and its encrypted password are removed from this computer, and the app signs out of the wiki. Loot to the wiki stops sending, and Publish to wiki cannot sign in until you paste them again. Reports already sent stay sent.'
