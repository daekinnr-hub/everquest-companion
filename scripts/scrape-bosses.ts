/**
 * Curated EQ Legends raid-target roster → src/renderer/src/data/eqlegends/bosses.json.
 * Each target's image is pulled from its wiki page via the MediaWiki pageimages API
 * (hotlinked at runtime; the renderer CSP allows https images).
 *
 *   npm run scrape:bosses
 *
 * `match` holds the exact in-log "slain" names used to detect kills.
 *
 * Every request goes through sources/wikiApi.ts: a second apart across both wikis, maxlag=5,
 * retried on 429/5xx with Retry-After honoured.
 *
 * A PORTRAIT IS KEPT (owner, 2026-10-18: if an image exists, use it; some were picked by hand): a
 * target the committed bosses.json already has an image for keeps it, and only a target with none
 * is looked up. Pages are read through sources/renderCache.ts, by revision, like every other text.
 *
 *   npm run scrape:bosses -- --offline   from the render cache, zero requests
 *   npm run scrape:bosses -- --refresh   render every page again
 *
 * A PORTRAIT LOOKUP IS OPTIONAL (2026-12-15: the P99 wiki answered 403 to King Tranix's revision
 * check and the throw aborted the whole refresh, so a changed boss page never came in). A wiki that
 * refuses or fails is named in one warning line and not asked again this run; its cached renders
 * still serve, and the target keeps the portrait it has, or none (`untilRefused`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'
import type { BossData, RaidEra, RaidTarget, RaidVoidling } from '../src/shared/types'
import { renderedPages, type RenderOptions } from './sources/renderCache'
import type { ApiGet } from './sources/revCache'
import { isMain } from './sources/isMain'
import { wikiGet } from './sources/wikiApi'

const RENDER = { offline: process.argv.includes('--offline'), refresh: process.argv.includes('--refresh') }

const EQL = 'https://eqlwiki.com'
const P99 = 'https://wiki.project1999.com'
/** The identity this scraper has always sent both wikis; the P99 wiki is not ours to re-test. */
const UA = 'Mozilla/5.0 everquest-companion/0.2 (personal raid tracker)'

interface Curated {
  name: string
  category: string
  /** eqlwiki page title override */
  page?: string
  /** Project 1999 wiki page title override (better classic NPC portraits) */
  p99?: string
  /** manual image URL override (highest priority) */
  image?: string
  match: string[]
  zone?: string
  era?: RaidEra
  voidling?: RaidVoidling
  /** the level the owner's log cons it at, when the wiki's page states another fight's */
  level?: string
  /** only a kill in `zone` counts (RaidTarget.onlyInZone): another mob of its name lives elsewhere */
  onlyInZone?: boolean
  /** the game's raid list (achievements export) spells it otherwise than the log (RaidTarget.listName) */
  listName?: string
  /**
   * A raid MINI, not a raid boss (RaidTarget.mini; the board hides minis until "Show mini bosses" is on, owner
   * 2026-12-15). Set only where a source names it a mini: the zone page's raid section (Plane of Hate's "Mini Boss
   * NPCs", Nagafen's Lair's "Mini Boss Drops"), or the owner's word for the Kunark nameds (2026-12-14). Never on a
   * name the game's own raid list (`<Expansion>: Raids` in the achievements export) counts: that list is the
   * game's word on what a raid boss is (Plane of Fear's Dread, Terror, Fright and a dracoliche are on it, though
   * the wiki's zone page calls them minis). A zone's lone target is its boss (Master Yael, not on the list).
   */
  mini?: boolean
}

// Classic first, then Rulers of Kunark (`era: 'kunark'`). Ordered as the EQL progression:
// Nagafen -> Vox -> Yael -> Plane of Fear -> Plane of Hate -> Plane of Sky.
const TARGETS: Curated[] = [
  // The pre-plane raids, ONE SECTION PER ZONE like every other (a tester, relayed by the owner 2026-12-12: "Lord
  // Nagafen, Lady Vox, Master Yael, and Phinigel Autropos should be listed in their respective zones instead of Open
  // World for the sake of consistency"). The section is the target's `zone`, a name zones.ts knows; the wiki's own
  // raid list (Category:Raid Encounters) groups them the same way. They were one "Open World" section until then.
  { name: 'Lord Nagafen', category: "Nagafen's Lair", match: ['Lord Nagafen'], zone: "Nagafen's Lair" },
  // Nagafen's Lair's minis (same ask: "Lord Nagafen is also missing minibosses"), sourced as the Plane of Hate minis
  // are: the zone page's raid section (eqlwiki `Nagafen's Lair`, rev 179111, "= Raid Instance =": Raid Boss NPCs
  // "King Tranix, Lord Nagafen, Magi Rokyl, Warlord Skarlon" and their "Mini Boss Drops"), in its raid map's order.
  // The row writes "Magi Rokyl"; the mob page (which lists Magi as another name), the raid map and the log say Magus.
  // Log names verified: the owner's log slays all three, by these names, in `Nagafen's Lair - Group` and every
  // `- Group N (Word)` tier, 2026-08-20 to 2026-10-06. No portrait: their mob pages name files the wiki lacks.
  { name: 'King Tranix', category: "Nagafen's Lair", match: ['King Tranix'], zone: "Nagafen's Lair", mini: true },
  { name: 'Warlord Skarlon', category: "Nagafen's Lair", match: ['Warlord Skarlon'], zone: "Nagafen's Lair", mini: true },
  { name: 'Magus Rokyl', category: "Nagafen's Lair", match: ['Magus Rokyl'], zone: "Nagafen's Lair", mini: true },
  { name: 'Lady Vox', category: 'Permafrost Keep', match: ['Lady Vox'], zone: 'Permafrost Keep' },
  { name: 'Master Yael', category: 'The Hole', match: ['Master Yael'], zone: 'The Hole' },
  // Kedge Keep's dragon-fish (level 53), reported missing from the roster by a 0.12.0 user
  // (JOS-101). Log-form name verified TWICE against sources already in the repo/on disk:
  // mobs.json carries `{ page: 'Phinigel Autropos', name: 'Phinigel Autropos', level: '53',
  // zones: ['Kedge Keep'] }` (scraped from eqlwiki), and the owner's own log prints
  // `Your faction standing with Phinigel Autropos has been adjusted by ...` 17 times — the
  // faction is named for him, so the spelling is the game's, not the wiki's.
  { name: 'Phinigel Autropos', category: 'Kedge Keep', match: ['Phinigel Autropos'], zone: 'Kedge Keep' },

  // Plane of Fear. All five are raid BOSSES here: the game's own raid list (achievements export, "Conqueror of The
  // Plane of Fear") counts every one, though the wiki's zone page (Raid Instance) calls the four golems/dracoliche minis.
  { name: 'Cazic Thule', category: 'Plane of Fear', p99: 'Cazic Thule (God)', match: ['Cazic Thule', 'Cazic-Thule'], zone: 'Plane of Fear' },
  { name: 'Dread', category: 'Plane of Fear', match: ['Dread'], zone: 'Plane of Fear' },
  { name: 'Terror', category: 'Plane of Fear', match: ['Terror'], zone: 'Plane of Fear' },
  { name: 'Fright', category: 'Plane of Fear', match: ['Fright'], zone: 'Plane of Fear' },
  { name: 'A dracoliche', category: 'Plane of Fear', page: 'A dracoliche', match: ['a dracoliche', 'A dracoliche'], zone: 'Plane of Fear' },

  // Plane of Hate: Innoruuk and Maestro of Rancor are the raid bosses (the zone page's "Raid Boss NPCs", and the game's
  // raid list); the other ten are its "Mini Boss NPCs" (eqlwiki `Plane of Hate`, Raid Instance), so `mini`.
  { name: 'Innoruuk', category: 'Plane of Hate', page: 'Innoruuk', match: ['Innoruuk, the Prince of Hate', 'Innoruuk'], zone: 'Plane of Hate' },
  { name: 'Maestro of Rancor', category: 'Plane of Hate', match: ['Maestro of Rancor'], zone: 'Plane of Hate' },
  { name: 'Lord of Loathing', category: 'Plane of Hate', match: ['Lord of Loathing'], zone: 'Plane of Hate', mini: true },
  { name: 'Lord of Ire', category: 'Plane of Hate', match: ['Lord of Ire'], zone: 'Plane of Hate', mini: true },
  { name: 'Master of Spite', category: 'Plane of Hate', match: ['Master of Spite'], zone: 'Plane of Hate', mini: true },
  { name: 'Mistress of Scorn', category: 'Plane of Hate', match: ['Mistress of Scorn'], zone: 'Plane of Hate', mini: true },
  { name: 'High Priest M`kari', category: 'Plane of Hate', match: ['High Priest M`kari'], zone: 'Plane of Hate', mini: true },
  // eqlwiki titles the page with a capital T (Magi P`Tasa) and a title is case-sensitive after its
  // first letter, so the lowercase name found no page, and no portrait, on either wiki.
  { name: 'Magi P`tasa', category: 'Plane of Hate', page: 'Magi P`Tasa', p99: 'Magi P`Tasa', match: ['Magi P`tasa'], zone: 'Plane of Hate', mini: true },
  { name: 'Coercer T`vala', category: 'Plane of Hate', match: ['Coercer T`vala'], zone: 'Plane of Hate', mini: true },
  { name: 'Grandmaster R`Tal', category: 'Plane of Hate', match: ['Grandmaster R`Tal'], zone: 'Plane of Hate', mini: true },
  { name: 'Ashenbone Broodmaster', category: 'Plane of Hate', match: ['Ashenbone Broodmaster'], zone: 'Plane of Hate', mini: true },
  { name: 'Avatar of Abhorrence', category: 'Plane of Hate', match: ['Avatar of Abhorrence'], zone: 'Plane of Hate', mini: true },

  // Plane of Sky (island bosses, in island order)
  { name: 'Thunder Spirit Princess', category: 'Plane of Sky', match: ['Thunder Spirit Princess'], zone: 'Plane of Sky — Island 1' },
  { name: 'Noble Dojorn', category: 'Plane of Sky', match: ['Noble Dojorn'], zone: 'Plane of Sky — Island 1.5' },
  { name: 'Protector of Sky', category: 'Plane of Sky', match: ['Protector of Sky'], zone: 'Plane of Sky — Island 2' },
  { name: 'Gorgalosk', category: 'Plane of Sky', match: ['Gorgalosk'], zone: 'Plane of Sky — Island 3' },
  { name: 'Keeper of Souls', category: 'Plane of Sky', match: ['Keeper of Souls'], zone: 'Plane of Sky — Island 4' },
  { name: 'The Spiroc Lord', category: 'Plane of Sky', page: 'Spiroc Lord', match: ['The Spiroc Lord'], zone: 'Plane of Sky — Island 5' },
  { name: 'Bazzt Zzzt', category: 'Plane of Sky', match: ['Bazzt Zzzt'], zone: 'Plane of Sky — Island 6' },
  { name: 'Sister of the Spire', category: 'Plane of Sky', match: ['Sister of the Spire'], zone: 'Plane of Sky — Island 7' },
  { name: 'Eye of Veeshan', category: 'Plane of Sky', match: ['Eye of Veeshan'], zone: 'Plane of Sky — Island 8' },

  // Plane of Sky — the Efreeti Cycle (a spawn chain that FOLLOWS Eye in the
  // wiki's boss listing). Noble Dojorn (Island 1.5, above) is the "first kill in
  // the Efreeti Cycle"; killing him spawns the Overseer of Air (the wiki's
  // "second boss in the Efreeti Cycle", up on Island 4), whose death spawns the
  // Hand of Veeshan back on Island 8 (the final Efreeti-Cycle kill, sharing the
  // island with the Eye). These were missing from the roster — the log shows
  // both killed ('Overseer of Air has been slain by …', 'The Hand of Veeshan has
  // been slain by …'). The Hand's log name carries a leading 'the'/'The'
  // (lowercase mid-sentence, capitalized on the slain-by line) — bossStatus's
  // matchKey strips a single leading article, so 'hand of veeshan' matches both.
  { name: 'Overseer of Air', category: 'Plane of Sky', match: ['Overseer of Air'], zone: 'Plane of Sky — Efreeti Cycle (Island 4)' },
  { name: 'The Hand of Veeshan', category: 'Plane of Sky', page: 'The Hand of Veeshan', match: ['The Hand of Veeshan', 'the Hand of Veeshan'], zone: 'Plane of Sky — Efreeti Cycle (Island 8)' },
  // RULERS OF KUNARK (2026-12-08). Only targets the owner's log proves a voidling opens: the voidling's con
  // line, the `/loc` beside it, then the instance and the kill (live log eqlog_Drywrought_oggok.txt). The wiki
  // cache has no EQL page naming a Kunark raid or its voidling yet. `/loc` order: y, x, z.
  // Lake of Ill Omen: voidling con 2026-12-10 23:20:54, kills 23:26:30 on.
  { name: 'Faydedar', category: 'Lake of Ill Omen', era: 'kunark', match: ['Faydedar'], zone: 'Lake of Ill Omen', voidling: { zone: 'Lake of Ill Omen', loc: [-380.6, -327.86, 39.7], source: 'owner log, voidling con + /loc 2026-12-10 23:20:52' } },
  // The Dreadlands voidling opens Karnor's Castle: task 'Fragment of the Void - Drusella Sathir - Weekly' 2026-12-09 19:04:03.
  { name: 'Drusella Sathir', category: "Karnor's Castle", era: 'kunark', match: ['Drusella Sathir'], zone: "Karnor's Castle", voidling: { zone: 'The Dreadlands', loc: [483.52, -1854.5, 26.51], source: 'owner log, voidling con + /loc 2026-12-09 18:55:30' } },
  // KUNARK RAID MINIS (a tester, relayed by the owner 2026-12-12: "Karnor's Castle, Old Sebilis, and Chardok are
  // missing minibosses"). SOURCE: THE OWNER'S WORD, "basically any named could be the minis" (2026-12-14), applied to
  // his log: every named mob slain inside the raid instance (`<zone> - Group`, `- Group N (Word)`) and nowhere else in
  // the instance's trash, read over the archives, the .bak and the live log. No wiki page names a raid mini here yet
  // (Nagafen's and Plane of Hate's come from their zone page's raid section). Spelled as the log prints them, in the
  // order the 2026-12-09 run met them; no voidling of their own: they share the boss's (raidEras.raidVoidlingFor).
  // Karnor's Castle: each in every tier, 2026-12-09, 12-11 and 12-13.
  { name: 'Watch Captain Troveg', category: "Karnor's Castle", era: 'kunark', match: ['Watch Captain Troveg'], zone: "Karnor's Castle", mini: true },
  { name: 'Enraged Pawbuster', category: "Karnor's Castle", era: 'kunark', match: ['Enraged Pawbuster'], zone: "Karnor's Castle", mini: true },
  { name: 'Plague Caller of Sathir', category: "Karnor's Castle", era: 'kunark', match: ['Plague Caller of Sathir'], zone: "Karnor's Castle", mini: true },
  { name: 'Atrox Protector', category: "Karnor's Castle", era: 'kunark', match: ['Atrox Protector'], zone: "Karnor's Castle", mini: true },
  { name: 'Praesidium Protector', category: "Karnor's Castle", era: 'kunark', match: ['Praesidium Protector'], zone: "Karnor's Castle", mini: true },
  { name: 'Mortiferous Protector', category: "Karnor's Castle", era: 'kunark', match: ['Mortiferous Protector'], zone: "Karnor's Castle", mini: true },
  // Not in every tier: two slain in the 2026-12-09 Group 2 (Adaptive) run (20:43:03 and 20:43:19, after Drusella), one
  // in open-world Karnor's Castle 2026-12-13. A proper name ("You bash Knight of Sathir"), so a named: added on the
  // owner's rule (coordinator, 2026-12-14). Its open-world kill counts as one (OW), like any target's.
  { name: 'Knight of Sathir', category: "Karnor's Castle", era: 'kunark', match: ['Knight of Sathir'], zone: "Karnor's Castle", mini: true },
  // Task 'Fragment of the Void - Guardians of the Peak - Weekly' 2026-12-09 20:51:55; all three slain in each tier.
  // Kunark portraits (2026-12-11): every Kunark mob page on eqlwiki names an `imagefilename`
  // (scripts/sources/cache/mobs), but only three files exist on eqlwiki (cache/files/files.json):
  // Npc_severilous.png, Npc_talendor.png, Npc_gorenaire.png, committed in bosses.json and kept by
  // keptImages. The other five (Npc_faydedar.jpg, Npc_drusella_sathir.png, Npc_trakanon.jpg,
  // Npc_queen_velazul_di`zok.png, Npc_overking_bathezid.png) are P99 file names; P99 answered 403
  // (Cloudflare challenge) to every check, so none was confirmed and they stay without a portrait.
  { name: 'Severilous', category: 'Guardians of the Peak', era: 'kunark', match: ['Severilous'], zone: 'The Skyfire Mountains', voidling: { zone: 'The Skyfire Mountains', loc: [2731.5, 2873.35, -75.41], source: 'owner log, voidling con + /loc 2026-12-09 20:50:45' } },
  { name: 'Talendor', category: 'Guardians of the Peak', era: 'kunark', match: ['Talendor'], zone: 'The Skyfire Mountains', voidling: { zone: 'The Skyfire Mountains', loc: [2731.5, 2873.35, -75.41], source: 'owner log, voidling con + /loc 2026-12-09 20:50:45' } },
  { name: 'Gorenaire', category: 'Guardians of the Peak', era: 'kunark', match: ['Gorenaire'], zone: 'The Skyfire Mountains', voidling: { zone: 'The Skyfire Mountains', loc: [2731.5, 2873.35, -75.41], source: 'owner log, voidling con + /loc 2026-12-09 20:50:45' } },
  // Task 'Fragment of the Void - Trakanon - Weekly' 2026-12-10 20:59:04.
  { name: 'Trakanon', category: 'Sebilis', era: 'kunark', match: ['Trakanon'], zone: 'The Ruins of Sebilis', voidling: { zone: 'The Ruins of Sebilis', loc: [-1327.0, 93.08, -176.12], source: 'owner log, voidling con + /loc 2026-12-10 20:58:32' } },
  // Sebilis's minis (the owner's word, as Karnor's above): each in every tier, 2026-12-10. The protector is a rare
  // ("Sebilite protector - a rare creature -" on its con); the log writes it lowercase mid-sentence, so the match is
  // the slain-by line's spelling and the board's key folds case.
  { name: 'Tolapumj', category: 'Sebilis', era: 'kunark', match: ['Tolapumj'], zone: 'The Ruins of Sebilis', mini: true },
  { name: 'Sebilite protector', category: 'Sebilis', era: 'kunark', match: ['Sebilite protector'], zone: 'The Ruins of Sebilis', mini: true },
  // Chardok (owner 2026-12-10): killed in 'Chardok - Group' 2026-12-10 00:08:37 (Queen) and 00:09:08 (Overking).
  // No voidling: the log shows the zone entered, no voidling con, so the card shows none.
  // The export writes the queen `Queen Velazu Di`Zok`; the log, `Velazul` (`listName`: the board reads the export too).
  { name: 'Queen Velazul Di`Zok', category: 'Chardok', era: 'kunark', match: ['Queen Velazul Di`Zok'], zone: 'Chardok', listName: 'Queen Velazu Di`Zok' },
  { name: 'Overking Bathezid', category: 'Chardok', era: 'kunark', match: ['Overking Bathezid'], zone: 'Chardok' },
  // The game's own list (the achievements export, 'Conqueror of Chardok') has the prince as the third. Killed
  // 2026-12-09 23:48:32 and 2026-12-11 22:20:29.
  { name: 'Prince Selrach Di`Zok', category: 'Chardok', era: 'kunark', match: ['Prince Selrach Di`Zok'], zone: 'Chardok' },
  // Chardok's minis (the owner's word, as Karnor's above), in each Chardok raid run: the night of 2026-12-09, 12-11,
  // and twice on 12-13 (Group 1, Group 2); Grand Advisor Zum`uul from the 12-11 run on.
  { name: 'Loremaster Piza`tak', category: 'Chardok', era: 'kunark', match: ['Loremaster Piza`tak'], zone: 'Chardok', mini: true },
  { name: 'Grand Lorekeeper Kino Shai`din', category: 'Chardok', era: 'kunark', match: ['Grand Lorekeeper Kino Shai`din'], zone: 'Chardok', mini: true },
  { name: 'Grand Advisor Zum`uul', category: 'Chardok', era: 'kunark', match: ['Grand Advisor Zum`uul'], zone: 'Chardok', mini: true },
  // VEESHAN'S PEAK (2026-12-12): the seven names of the game's own list (the achievements export, 'Conqueror of
  // Veeshan's Peak'), in the order the owner's two runs met them; not the classic wiki's dragons (Druushk, Silverwing,
  // Xygoz are in neither the list nor the log). Killed 2026-12-11 00:23 to 00:54 and 2026-12-12 00:20 to 00:46.
  // NO VOIDLING: the 12-11 visit hailed the Skyfire one but never said `danger`, and the 12-12 run met none; what came
  // before the first zone-in is `Defiled Key to the Peak has been added to your key ring.` (00:14:09).
  // Portraits: none yet. eqlwiki has three of the files their pages name (cache/files/files.json:
  // Npc_commander_grimsnarl.png, Npc_venril`s_left_hand.png, Npc_venril_sathir.png), but a portrait must ship in the
  // bundle (tests/bundledImages.test.mts) and fetching them is a network job for the release (`npm run fetch:images`).
  { name: 'Commander Grimsnarl', category: "Veeshan's Peak", era: 'kunark', match: ['Commander Grimsnarl'], zone: "Veeshan's Peak" },
  // The log spells him with a backtick, the export with an apostrophe.
  { name: 'Venril`s Left Hand', category: "Veeshan's Peak", era: 'kunark', match: ['Venril`s Left Hand'], zone: "Veeshan's Peak" },
  // He is never slain: he shouts `ENOUGH! ... it's time I take my leave.` and a chest is left, which the game's list
  // counts (engine `kills_leaving.rs` files it as the kill). The wiki's page is Karnor's Castle's level 55; its loot is
  // what his chest gave (Blood Ember Greaves, Ancient Shissar Gauntlet, Donal's Leggings), the log's con says 65.
  { name: 'Venril Sathir', category: "Veeshan's Peak", era: 'kunark', match: ['Venril Sathir'], zone: "Veeshan's Peak", level: '65', onlyInZone: true },
  { name: 'Nexona', category: "Veeshan's Peak", era: 'kunark', match: ['Nexona'], zone: "Veeshan's Peak" },
  { name: 'Hoshkar', category: "Veeshan's Peak", era: 'kunark', match: ['Hoshkar'], zone: "Veeshan's Peak" },
  { name: 'Phara Dar', category: "Veeshan's Peak", era: 'kunark', match: ['Phara Dar'], zone: "Veeshan's Peak" },
  // Only the game's list names them; the log names the five members (Drolvarg Mender, Brute, Tracker, Shocktrooper,
  // Scoundrel), killed together 2026-12-13 00:53:06 to 00:53:33 before the list completed. The engine files one
  // `Drolvarg Looters` kill when the last of the five falls in the zone (`kills_pack.rs`); three of the names also die
  // beside Commander Grimsnarl, so a member alone is not the pack. No wiki page yet, so no level, loot or portrait.
  { name: 'Drolvarg Looters', category: "Veeshan's Peak", era: 'kunark', match: ['Drolvarg Looters'], zone: "Veeshan's Peak", onlyInZone: true }
]

/** One wiki's API, as the render cache's revision check asks it. */
const apiOf = (apiBase: string): ApiGet => ((params: Record<string, string>) => wikiGet(params, `${apiBase}/api.php`, UA))

/** A page's parsed HTML, or null on any failure (the next image source is tried instead). */
async function renderPage(apiBase: string, page: string): Promise<string | null> {
  try {
    const params = { action: 'parse', page, prop: 'text', redirects: '1' }
    const json = await wikiGet<{ parse?: { text?: string | { '*'?: string } } }>(params, `${apiBase}/api.php`, UA)
    const t = json.parse?.text
    return (typeof t === 'string' ? t : t?.['*']) ?? null
  } catch {
    return null
  }
}

/** A page's parsed HTML through the render cache (`cache/rendered/<site>`), or undefined. Throws when the wiki refuses. */
async function pageHtmlLive(apiBase: string, page: string, offline = RENDER.offline): Promise<string | undefined> {
  const site = apiBase === P99 ? 'p99' : 'eqlwiki'
  const opts: RenderOptions = { ...RENDER, offline, dir: `scripts/sources/cache/rendered/${site}` }
  return (await renderedPages([page], (t) => renderPage(apiBase, t), apiOf(apiBase), opts)).get(page)
}

/**
 * `ask`, until it first throws (a 403, an outage): then one warning line, and from then on `cached`
 * only, so a refusing wiki is not asked again this run and never aborts it. A portrait is optional.
 */
export function untilRefused<T>(
  wiki: string,
  ask: (page: string) => Promise<T>,
  cached: (page: string) => Promise<T>,
  warn: (line: string) => void = (l) => console.warn(l)
): (page: string) => Promise<T> {
  let refused = false
  return async (page) => {
    if (!refused) {
      try {
        return await ask(page)
      } catch (err) {
        refused = true
        warn(`  ! ${wiki} refused the lookup for ${page} (${err instanceof Error ? err.message : String(err)}); not asked again this run: its cached pages only, a portrait already held is kept`)
      }
    }
    return cached(page)
  }
}

const siteHtml = (apiBase: string, wiki: string): ((page: string) => Promise<string | undefined>) =>
  untilRefused(wiki, (p) => pageHtmlLive(apiBase, p), (p) => pageHtmlLive(apiBase, p, true))
const p99Html = siteHtml(P99, 'P99 wiki')
const eqlHtml = siteHtml(EQL, 'eqlwiki')

/** A page's parsed HTML, live or (after the wiki refused once this run) from the cache only, or undefined. */
const pageHtml = (apiBase: string, page: string): Promise<string | undefined> => (apiBase === P99 ? p99Html : eqlHtml)(page)

function imgSrcs(html: string): string[] {
  return [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]).filter((s) => s.includes('/images/'))
}

/** A page's portrait among its images: an `Npc_*` file first, else the first that `icon` does not match. */
export function portraitOf(srcs: readonly string[], icon: RegExp): string | undefined {
  return srcs.find((s) => /Npc_/i.test(s)) ?? srcs.find((s) => !icon.test(s))
}

/** eqlwiki's images that are no portrait: loot icons, the location marker, a warning, vector art. */
export const EQL_ICON = /Item_\d+|Map_Icon|WarningIcon|\.svg/i

/** Project 1999 wiki: prefer the "Npc_*" portrait convention. */
async function p99Image(page: string): Promise<string | undefined> {
  const html = await pageHtml(P99, page)
  if (!html) return undefined
  const pick = portraitOf(imgSrcs(html), /Item_|WarningIcon|\.svg/i)
  if (!pick) return undefined
  return pick.startsWith('http') ? pick : P99 + pick
}

/** EQ Legends wiki fallback: the "Npc_*" portrait when the page has one, as on P99 (Phinigel
 *  Autropos's page shows a Kedge Keep map first), else the first image that is no icon: not loot, not the
 *  12px location marker (Faydedar's page, 2026-12-15, has `Map_Icon.png` and no portrait), not a warning. */
async function eqlImage(page: string): Promise<string | undefined> {
  const html = await pageHtml(EQL, page)
  if (!html) return undefined
  const pick = portraitOf(imgSrcs(html), EQL_ICON)
  if (!pick) return undefined
  return pick.startsWith('http') ? pick : EQL + pick
}

/** Multi-source image resolution: manual override → P99 portrait → eqlwiki. */
async function fetchImage(t: Curated): Promise<string | undefined> {
  if (t.image) return t.image
  const p99 = await p99Image(t.p99 ?? t.name)
  if (p99) return p99
  return eqlImage(t.page ?? t.name)
}

/** The images the committed bosses.json already has, by target name. */
function keptImages(path: string): Map<string, string> {
  if (!existsSync(path)) return new Map()
  const data = JSON.parse(readFileSync(path, 'utf8')) as BossData
  return new Map(data.targets.flatMap((t) => (t.image ? [[t.name, t.image] as const] : [])))
}

async function main(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url))
  const outPath = resolve(here, '../src/renderer/src/data/eqlegends/bosses.json')
  const kept = keptImages(outPath)
  const targets: RaidTarget[] = []
  let withImg = 0
  for (const t of TARGETS) {
    const image = t.image ?? kept.get(t.name) ?? (await fetchImage(t))
    if (image) withImg++
    targets.push({ name: t.name, category: t.category, match: t.match, zone: t.zone, image, ...(t.era ? { era: t.era } : {}), ...(t.mini ? { mini: true } : {}), ...(t.level ? { level: t.level } : {}), ...(t.onlyInZone ? { onlyInZone: true } : {}), ...(t.listName ? { listName: t.listName } : {}), ...(t.voidling ? { voidling: t.voidling } : {}) })
    console.log(`  ${image ? '🖼 ' : '·  '}${t.name}`)
  }
  const data: BossData = { scrapedAt: new Date().toISOString(), targets }
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, JSON.stringify(data, null, 2))
  console.log(`\nWrote ${targets.length} targets (${withImg} with images) → ${outPath}`)
}

if (isMain(import.meta.url)) void main()
