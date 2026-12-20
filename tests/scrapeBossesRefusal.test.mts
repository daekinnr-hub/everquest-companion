// A refused portrait lookup does not abort the boss refresh (2026-12-15: the P99 wiki answered 403 to
// King Tranix's revision check, the throw ended scrape-bosses, and Drusella Sathir's changed page never
// came in). The refusing wiki is named in one warning line and not asked again this run; its cached
// pages still serve, and a page it has none of gives no portrait.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EQL_ICON, portraitOf, untilRefused } from '../scripts/scrape-bosses'
import { WikiError } from '../scripts/sources/wikiApi'

test('a P99 refusal warns once, stops asking, and falls back to the cache for the rest of the run', async () => {
  const asked: string[] = []
  const warnings: string[] = []
  const cache = new Map([['Lord Nagafen', '<img src="/images/Npc_nagafen.png">']])
  const lookup = untilRefused<string | undefined>(
    'P99 wiki',
    async (page) => {
      asked.push(page)
      if (page === 'King Tranix') throw new WikiError('HTTP 403 Forbidden for query revisions King Tranix', 403)
      return `<live ${page}>`
    },
    async (page) => cache.get(page),
    (line) => warnings.push(line)
  )
  assert.equal(await lookup('Lady Vox'), '<live Lady Vox>', 'an answering wiki is read live')
  assert.equal(await lookup('King Tranix'), undefined, 'the refused page: none in the cache, so no portrait, and no throw')
  assert.equal(await lookup('Lord Nagafen'), '<img src="/images/Npc_nagafen.png">', 'after a refusal the cached page still serves')
  assert.equal(await lookup('Magus Rokyl'), undefined)
  assert.deepEqual(asked, ['Lady Vox', 'King Tranix'], 'the refusing wiki is not asked again this run')
  assert.equal(warnings.length, 1, 'one warning line')
  assert.match(warnings[0], /P99 wiki refused the lookup for King Tranix \(HTTP 403/)
})

test('any error (an outage, not only a 403) is a refusal too', async () => {
  const warnings: string[] = []
  const lookup = untilRefused<string | undefined>(
    'P99 wiki',
    () => Promise.reject(new TypeError('fetch failed')),
    async () => '<cached>',
    (line) => warnings.push(line)
  )
  assert.equal(await lookup('Trakanon'), '<cached>')
  assert.equal(await lookup('Faydedar'), '<cached>')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /fetch failed/)
})

test("an eqlwiki page with no portrait gives none, not its 12px location marker (Faydedar's page, 2026-12-15)", () => {
  const faydedar = ['/images/thumb/2/25/Map_Icon.png/12px-Map_Icon.png', '/images/c/cf/Item_516.png', '/images/2/2d/Item_1152.png']
  assert.equal(portraitOf(faydedar, EQL_ICON), undefined)
  assert.equal(portraitOf(['/images/9/94/WarningIcon.png', '/images/b/b7/Sebilite_protector_2.png'], EQL_ICON), '/images/b/b7/Sebilite_protector_2.png', 'a portrait not named Npc_* still counts')
  assert.equal(portraitOf(['/images/x/Kedge_map.png', '/images/9/93/Npc_knight_of_sathir.png'], EQL_ICON), '/images/9/93/Npc_knight_of_sathir.png', 'an Npc_* file comes first')
})
