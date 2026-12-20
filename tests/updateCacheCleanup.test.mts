// The updater's second installer copy (`pending\<installer>`) is deleted only after a SUCCESSFUL
// update (owner, 2026-11-29: "only if the install was successful"): when the staged build is the
// version now running, or older. A failed or interrupted install leaves the old version running and
// the staged build newer, so it is kept for the next quit. `installer.exe` (the base the next
// differential download reuses) is never touched.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  clearInstalledPendingUpdate,
  updaterCacheDir,
  versionFromInstallerName
} from '../src/main/updateCacheCleanup'

/** A cache folder laid out as on the owner's PC after the 0.1.58 update. */
function cache(staged: string | null, infoText?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'eqc-updcache-'))
  writeFileSync(join(dir, 'installer.exe'), 'base for the next differential download')
  writeFileSync(join(dir, 'current.blockmap'), 'blockmap')
  if (staged !== null || infoText !== undefined) {
    const pending = join(dir, 'pending')
    mkdirSync(pending)
    const fileName = `everquest-companion-ce-Setup-${staged}.exe`
    if (staged !== null) writeFileSync(join(pending, fileName), 'staged installer')
    writeFileSync(join(pending, 'current.blockmap'), 'blockmap')
    writeFileSync(join(pending, 'update-info.json'), infoText ?? JSON.stringify({ fileName, sha512: 'x', isAdminRightsRequired: false }))
  }
  return dir
}

const untouchedBase = (dir: string): void => {
  assert.equal(readFileSync(join(dir, 'installer.exe'), 'utf8'), 'base for the next differential download')
  assert.ok(existsSync(join(dir, 'current.blockmap')))
}

test('the staged build is the version now running: the install succeeded, pending is removed', () => {
  const dir = cache('0.1.58')
  assert.deepEqual(clearInstalledPendingUpdate(dir, '0.1.58'), { action: 'cleared', version: '0.1.58' })
  assert.equal(existsSync(join(dir, 'pending')), false)
  untouchedBase(dir)
  rmSync(dir, { recursive: true })
})

test('the staged build is older than the running one: dead weight, removed', () => {
  const dir = cache('0.1.57')
  assert.equal(clearInstalledPendingUpdate(dir, '0.1.58').action, 'cleared')
  assert.equal(existsSync(join(dir, 'pending')), false)
  untouchedBase(dir)
  rmSync(dir, { recursive: true })
})

test('the staged build is newer (not installed yet, or the install failed): kept for the next quit', () => {
  const dir = cache('0.1.59')
  const result = clearInstalledPendingUpdate(dir, '0.1.58')
  assert.equal(result.action, 'kept')
  assert.ok(existsSync(join(dir, 'pending', 'everquest-companion-ce-Setup-0.1.59.exe')))
  untouchedBase(dir)
  rmSync(dir, { recursive: true })
})

test('nothing staged: nothing to do', () => {
  const dir = cache(null)
  assert.deepEqual(clearInstalledPendingUpdate(dir, '0.1.58'), { action: 'none' })
  untouchedBase(dir)
  rmSync(dir, { recursive: true })
})

test('an unreadable update-info.json or a name without a version: kept, never guessed', () => {
  for (const info of ['{not json', JSON.stringify({ fileName: 'setup.exe' }), JSON.stringify({})]) {
    const dir = cache(null, info)
    assert.equal(clearInstalledPendingUpdate(dir, '0.1.58').action, 'kept', info)
    assert.ok(existsSync(join(dir, 'pending', 'update-info.json')))
    rmSync(dir, { recursive: true })
  }
})

test('an unparseable running version keeps pending', () => {
  const dir = cache('0.1.58')
  assert.equal(clearInstalledPendingUpdate(dir, 'dev').action, 'kept')
  rmSync(dir, { recursive: true })
})

test('versions read from installer names, old test builds included', () => {
  assert.equal(versionFromInstallerName('everquest-companion-ce-Setup-0.1.58.exe'), '0.1.58')
  assert.equal(versionFromInstallerName('everquest-companion-test-Setup-0.1.0-test.54.exe'), '0.1.0-test.54')
  assert.equal(versionFromInstallerName('installer.exe'), undefined)
})

test('the cache folder comes from app-update.yml under LOCALAPPDATA, and a hostile name is refused', () => {
  const res = mkdtempSync(join(tmpdir(), 'eqc-res-'))
  const saved = process.env.LOCALAPPDATA
  process.env.LOCALAPPDATA = 'C:\\Users\\p\\AppData\\Local'
  try {
    writeFileSync(join(res, 'app-update.yml'), 'owner: kaltinril\nrepo: everquest-companion\nprovider: github\nupdaterCacheDirName: everquest-companion-test-updater\n')
    assert.equal(updaterCacheDir(res), join('C:\\Users\\p\\AppData\\Local', 'everquest-companion-test-updater'))
    writeFileSync(join(res, 'app-update.yml'), 'updaterCacheDirName: ../Programs\n')
    assert.equal(updaterCacheDir(res), undefined)
    rmSync(join(res, 'app-update.yml'))
    assert.equal(updaterCacheDir(res), undefined)
  } finally {
    if (saved === undefined) delete process.env.LOCALAPPDATA
    else process.env.LOCALAPPDATA = saved
    rmSync(res, { recursive: true })
  }
})

test('initUpdater clears pending only in a packaged community build, before any check is scheduled', () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'main', 'updater.ts'), 'utf8')
  const packagedGuard = src.indexOf('if (!app.isPackaged || PERSONAL_BUILD) {')
  const call = src.indexOf('clearInstalledPending(currentVersion)')
  assert.ok(packagedGuard > 0 && call > packagedGuard, 'the cleanup runs after the dev and Krieg guard')
  const configured = src.indexOf('autoUpdater.autoDownload = false')
  assert.ok(configured > 0 && call < configured, 'the cleanup runs before electron-updater is configured or checks')
})
