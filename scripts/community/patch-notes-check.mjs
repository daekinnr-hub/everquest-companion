#!/usr/bin/env node
// patch-notes-check.mjs: the official EverQuest Legends patch notes newer than the last ones checked.
//
// The owner's standing process (2026-12-15): "You should read the patch notes from the eql website probably from
// time to time, maybe during our first interaction for the day in a new chat session type of thing". The page is
// the official site's (https://www.everquestlegends.com/patch-notes), not the wiki. It lists its entries as JSON
// in the HTML (`window.EQL.News.articles`: title, pageName, start_date_epoch); each entry's text is at
// /patch-notes/<pageName>, inside `<section class="news-article-body">`.
//
// The last entry checked is recorded in docs/community/agent/patch-notes-checked.json (`pageName`, `postedAt`).
//
//   node scripts/community/patch-notes-check.mjs            entries newer than the record (title, date, link)
//   node scripts/community/patch-notes-check.mjs --text     the same, with each entry's text
//   node scripts/community/patch-notes-check.mjs --all 5    the newest 5 entries, whatever the record says
//   node scripts/community/patch-notes-check.mjs --record   move the record to the newest entry (after its check)
//
// Reads text/html pages only (anything else is refused), one request for the list and one per entry with --text.
// Exit 0 when nothing is newer, 2 when something is (so a session can tell at a glance), 1 on an error.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'https://www.everquestlegends.com'
const LIST = `${SITE}/patch-notes`
const RECORD = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'community', 'agent', 'patch-notes-checked.json')
const UA = 'Mozilla/5.0 (patch-notes check)'

const args = process.argv.slice(2)
const withText = args.includes('--text')
const record = args.includes('--record')
const allAt = args.indexOf('--all')
const allN = allAt >= 0 ? Number(args[allAt + 1] ?? 5) : 0

async function page(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const type = res.headers.get('content-type') ?? ''
  if (!type.startsWith('text/html')) throw new Error(`${url}: not a page (${type})`)
  return res.text()
}

/** The listing's entries, newest first: `{ pageName, title, at }` (at: epoch ms). */
function entriesOf(html) {
  const line = html.split(/\r?\n/).find((l) => /window\.EQL\.News\.articles\s*=/.test(l))
  if (line === undefined) throw new Error('the page has no window.EQL.News.articles (the site changed: read it by hand)')
  const json = line.slice(line.indexOf('=') + 1).trim().replace(/;\s*$/, '')
  return JSON.parse(json)
    .map((a) => ({ pageName: String(a.pageName), title: String(a.title).trim(), at: Number(a.start_date_epoch) * 1000 }))
    .sort((a, b) => b.at - a.at)
}

const ENTITIES = { '&amp;': '&', '&apos;': "'", '&#39;': "'", '&quot;': '"', '&nbsp;': ' ', '&lt;': '<', '&gt;': '>' }

/** An entry page's notes as plain text: headings and list items one a line. */
function notesText(html) {
  const start = html.indexOf('<section class="news-article-body">')
  if (start < 0) return '(no news-article-body on the page: read it by hand)'
  const body = html.slice(start, html.indexOf('</section>', start))
  return body
    .replace(/<li[^>]*>/g, '- ')
    .replace(/<\/(p|li|h[1-6]|ul|div)>|<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z#0-9]+;/g, (e) => ENTITIES[e] ?? e)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .join('\n')
}

/** `2026-12-14` in the PC's own zone. */
function localDay(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function readRecord() {
  try {
    return JSON.parse(readFileSync(RECORD, 'utf8'))
  } catch {
    return null
  }
}

async function main() {
  const entries = entriesOf(await page(LIST))
  if (entries.length === 0) throw new Error('the listing is empty')
  const rec = readRecord()
  const since = rec === null ? -Infinity : Date.parse(rec.postedAt)
  const shown = allN > 0 ? entries.slice(0, allN) : entries.filter((e) => e.at > since)
  console.log(rec === null ? 'No record yet: every entry is newer.' : `Last checked: ${rec.title} (${rec.postedAt}), recorded ${rec.checkedOn}.`)
  if (shown.length === 0) console.log('Nothing newer on the official patch notes.')
  for (const e of shown) {
    console.log(`\n${new Date(e.at).toISOString()}  ${e.title}\n  ${LIST}/${e.pageName}`)
    if (withText) console.log(`\n${notesText(await page(`${LIST}/${e.pageName}`))}`)
  }
  if (record) {
    const newest = entries[0]
    const out = { pageName: newest.pageName, title: newest.title, postedAt: new Date(newest.at).toISOString(), checkedOn: localDay(new Date()) }
    writeFileSync(RECORD, `${JSON.stringify(out, null, 2)}\n`)
    console.log(`\nRecorded ${newest.title} in ${RECORD}`)
  }
  return allN === 0 && shown.length > 0 ? 2 : 0
}

// exitCode, not process.exit(): exiting while fetch's sockets close trips a libuv assertion on Windows.
main().then(
  (code) => {
    process.exitCode = code
  },
  (err) => {
    console.error(`patch-notes-check: ${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 1
  }
)
