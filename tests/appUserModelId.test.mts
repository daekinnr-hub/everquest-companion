// The taskbar identity the running app claims (src/main/appUserModelId.ts): the installed app takes the
// id the installer stamps on its shortcuts, so a pinned shortcut and the window it opens are one app.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INSTALLER_APP_ID, appUserModelIdFor } from '../src/main/appUserModelId.ts'

const builderAppId = readFileSync('electron-builder.yml', 'utf8')
  .split(/\r?\n/)
  .find((line) => line.startsWith('appId: '))
  ?.slice('appId: '.length)

test('the installed app claims the appId the installer stamps on its shortcuts', () => {
  assert.equal(INSTALLER_APP_ID, builderAppId)
  assert.equal(appUserModelIdFor('prod', 'C:/x/EQ Legends Companion TEST.exe'), builderAppId)
})

test('dev and e2e claim their own exe path, never the installed app id', () => {
  const exe = 'C:/git/everquest-companion/node_modules/electron/dist/electron.exe'
  assert.equal(appUserModelIdFor('dev', exe), exe)
  assert.equal(appUserModelIdFor('e2e', exe), exe)
  assert.notEqual(appUserModelIdFor('dev', exe), INSTALLER_APP_ID)
})

test('index.ts claims it before the app does anything else visible', () => {
  const index = readFileSync('src/main/index.ts', 'utf8')
  const claim = index.indexOf('app.setAppUserModelId(appUserModelIdFor(CHANNEL, process.execPath))')
  assert.ok(claim > 0, 'index.ts sets the AppUserModelID')
  assert.ok(claim < index.indexOf('app.whenReady'), 'before whenReady: no window, tray or notification yet')
})
