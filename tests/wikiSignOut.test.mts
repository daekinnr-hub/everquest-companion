// Sign out and Delete stored credentials for the saved wiki sign-in (owner, 2026-12-07: "sure signout
// and a separate delete stored credentials"; requirements/drop-db-submit.md). The state words both
// places show (src/shared/wikiSignIn.ts), and main's clearing (src/main/dropObs/state.ts
// `signOutFields`, `forgetSignInFields`, `saveSignInErased`): THE LAW is that after Delete no file the
// app writes for the wiki holds the Bot user name, the encrypted password or the account name, and
// what the wiki already took stays booked.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { wikiSignInActions, wikiSignInState, wikiSignInWords } from '../src/shared/wikiSignIn'
import { defaultState, forgetSignInFields, loadState, saveSignInErased, saveState, saveStep, signOutFields, type ObsState } from '../src/main/dropObs/state'

const USER = 'Tester@Companion'
const ENC = 'c2VjcmV0LWNpcGhlcnRleHQtYmFzZTY0'

function withDir(run: (file: string, dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'eqc-wiki-signout-'))
  try {
    run(join(dir, 'wiki-observations.json'), dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const signedIn = (): ObsState => ({ ...defaultState(), enabled: true, manual: false, username: USER, passwordEnc: ENC, signedInAs: 'Tester', delivered: ['eqc-1', 'eqc-2'], lastSubmitAt: 5 })

/** Every file in the folder, read as text. */
const allText = (dir: string): string => readdirSync(dir).map((n) => readFileSync(join(dir, n), 'utf8')).join('\n')

test('the state in plain words: Signed in as <bot>, Saved, not signed in, Nothing saved', () => {
  assert.equal(wikiSignInWords(wikiSignInState(true, 'Tester')), 'Signed in as Tester')
  assert.equal(wikiSignInWords(wikiSignInState(true, '')), 'Saved, not signed in')
  assert.equal(wikiSignInWords(wikiSignInState(false, '')), 'Nothing saved')
  assert.deepEqual(wikiSignInState(true, '  '), { kind: 'saved' }, 'a blank account is no sign-in')
})

test('Sign out is offered only with a session, Delete only with something to delete', () => {
  assert.deepEqual(wikiSignInActions(wikiSignInState(true, 'Tester'), true), { signOut: true, forget: true })
  assert.deepEqual(wikiSignInActions(wikiSignInState(true, ''), true), { signOut: false, forget: true })
  assert.deepEqual(wikiSignInActions(wikiSignInState(false, ''), false), { signOut: false, forget: false })
})

test('SIGN OUT keeps the saved user name and password, drops the account and turns sending off', () => {
  const s = signedIn()
  signOutFields(s)
  assert.equal(s.username, USER)
  assert.equal(s.passwordEnc, ENC)
  assert.equal(s.signedInAs, '')
  assert.equal(s.enabled, false, 'the drain would otherwise sign straight back in')
  assert.equal(s.manual, false)
  assert.deepEqual(s.delivered, ['eqc-1', 'eqc-2'])
})

test('DELETE clears the user name, the password and the account, and keeps what the wiki took', () => {
  const s = signedIn()
  s.stopped = { code: 'eoz-blocked', message: 'x' }
  forgetSignInFields(s)
  assert.equal(s.username, '')
  assert.equal(s.passwordEnc, '')
  assert.equal(s.signedInAs, '')
  assert.equal(s.enabled, false)
  assert.equal(s.stopped, null)
  assert.deepEqual(s.delivered, ['eqc-1', 'eqc-2'], 'delivered stays booked: no resend after a new sign-in')
  assert.equal(s.lastSubmitAt, 5, 'the spacing from the last submit is kept')
})

test('DELETE ON DISK: the whole file, the step file and a crashed write\'s temp file no longer hold the sign-in', () => {
  withDir((file, dir) => {
    const s = signedIn()
    const mark = saveState(file, s)
    s.delivered.push('eqc-3')
    saveStep(file, s, mark)
    // A write that crashed between its temp file and the rename, holding the sign-in.
    writeFileSync(join(dir, 'wiki-observations.json.4242.tmp'), JSON.stringify(s), 'utf8')
    writeFileSync(join(dir, 'wiki-observations.step.json.4242.tmp'), JSON.stringify(s), 'utf8')
    assert.ok(allText(dir).includes(ENC) && readdirSync(dir).includes('wiki-observations.step.json'))
    forgetSignInFields(s)
    saveSignInErased(file, s)
    const text = allText(dir)
    assert.ok(!text.includes(ENC), 'no encrypted password left in any file')
    assert.ok(!text.includes(USER), 'no Bot user name left')
    assert.ok(!text.includes('"signedInAs":"Tester"'), 'no account name left')
    assert.deepEqual(readdirSync(dir), ['wiki-observations.json'], 'step, append and temp files gone')
    const back = loadState(file)
    assert.equal(back.username, '')
    assert.equal(back.passwordEnc, '')
    assert.deepEqual(back.delivered, ['eqc-1', 'eqc-2', 'eqc-3'], 'every delivered ID still booked')
  })
})

test('DELETE ON DISK leaves another file in the folder alone', () => {
  withDir((file, dir) => {
    writeFileSync(join(dir, 'settings.json.77.tmp'), '{}', 'utf8')
    const s = signedIn()
    saveState(file, s)
    forgetSignInFields(s)
    saveSignInErased(file, s)
    assert.deepEqual(readdirSync(dir).sort(), ['settings.json.77.tmp', 'wiki-observations.json'])
  })
})

test('DELETE ON DISK refuses a state whose sign-in was not cleared, writing nothing', () => {
  withDir((file, dir) => {
    assert.throws(() => saveSignInErased(file, signedIn()), /not cleared/)
    assert.deepEqual(readdirSync(dir), [])
  })
})

test('DELETE ON DISK throws, naming the file and never a value, when the file cannot be rewritten', () => {
  withDir((file, dir) => {
    const s = signedIn()
    saveState(file, s)
    forgetSignInFields(s)
    // The folder is gone: the write fails, and the error must not carry the password.
    rmSync(dir, { recursive: true, force: true })
    let message = ''
    try {
      saveSignInErased(file, s)
    } catch (e) {
      message = e instanceof Error ? e.message : String(e)
    }
    assert.ok(message !== '', 'it throws')
    assert.ok(!message.includes(ENC) && !message.includes(USER))
  })
})
