// ZoneLootOverlay — the current zone's mobs and what they drop, over the game (owner, 2026-11-28:
// "and then, build it", the mockup's revision 7; docs/community/requirements/zone-loot-overlay.md).
//
// Sections Raid, Rare / Named, Placeholders and Trash, each foldable, then Hidden at the bottom
// (folded, counted), each in the player's sort (Name, Level, Interaction); with Categories off one
// flat list in that sort, each row tagged with its kind, Hidden still apart. Current era only until
// the Out of era chip. A /con lights its mob's row in its con colour, a kill tags its row and
// lights it briefly; neither scrolls, opens or moves anything (owner, 2026-11-28). A mob hidden by
// a filter or the Hidden list shows for 10 s with a countdown, in its own section. Watch is the Timers tab's own watch list, so the clock runs in the Respawn
// overlay, the Timers tab and the Overview widget: no timer here. The heart is the Gear area's Wish
// list. Pinned it is click-through; the interact hotkey hands it the mouse (useZoneInteract.ts).
//
// The pack is main's (main/zoneLootPack.ts); what is shown of it is shared/zoneLootView.ts; the
// rows are zoneLootRows.tsx. MUI-free, like every file in this bundle.

import { type JSX, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { resolvedClasses, type ComboSnap } from '@shared/classCombo'
import type { KillsSnap } from '@shared/kills'
import { EMPTY_RESPAWN_SNAP, canonRespawnKey, type RespawnSnap } from '@shared/respawn'
import type { CraftingSnap } from '@shared/crafting'
import type { CharacterSnap, ConsiderSnap, LootSnap, TurnInSnap } from '@shared/types'
import type { GapsSnap } from '@shared/gaps'
import { HAILS_MODULE, type HailsSnap } from '@shared/hails'
import { zoneShortName } from '@shared/zones'
import { normalizeZoneLootConfig, toggleHidden, toggleKey, type ZoneLootConfig, type ZoneLootFold, type ZoneLootMob, type ZoneLootPack } from '@shared/zoneLoot'
import { lootCounts } from '@shared/zoneLootStats'
import { ringRareCons, withRareSpawns } from '@shared/zoneLootRare'
import { filterHitsDrop, flatTag, interactionMap, killCount, levelConColor, metaLine, revealLeft, shortRespawn, zoneLootView, type ZoneLootView } from '@shared/zoneLootView'
import { OVERLAY_FONT } from '../../../shared/overlayFont'
import { coordText, resolveWaypoint, zNote } from '../features/maps/waypoint'
import { mapFromLoc } from '../features/maps/mapGeometry'
import { useSecondsClock } from '../lib/useSecondsClock'
import { BgFooter } from './BgFooter'
import { CopyNote } from './CopyNote'
import { OverlayHeader } from './OverlayHeader'
import { OverlayContent } from './overlayScale'
import { type OverlayChrome, useOverlayChrome } from './useOverlayChrome'
import { useOverlayModule } from './useOverlayModule'
import { useTierLens, useWishKeys, useZonePack } from './useZoneLootData'
import { useZoneLootEvents } from './useZoneLootEvents'
import { useZoneLootList, type ZoneLootList } from './useZoneLootList'
import { useZoneInteract } from './useZoneInteract'
import { MobRow, SectionHeader, type MobRowState, type RowCtx, type RowTag } from './zoneLootRows'
import { ZoneLootTools } from './ZoneLootTools'

const ACCENT = '#ef9f76'
const ACCENT_BG = 'rgba(239,159,118,0.2)'
const INTERACT = '#6fd6d0'
const NO_CHARACTER: CharacterSnap = { character: null }
const NO_KILLS: KillsSnap = { v: 0, mobs: {} }
const NO_CONS: ConsiderSnap = []
const NO_LOOT: LootSnap = []
const NO_COMBO: ComboSnap = { intervals: [], current: null, ready: false }
const NO_TRADES: TurnInSnap = []
const NO_CRAFTING: Partial<CraftingSnap> = {}
const NO_HAILS: HailsSnap = []

const readMobLocs = async (): Promise<GapsSnap['mobLocs']> => (await window.eqOverlay.getModuleSnapshot<GapsSnap>('gaps'))?.state.mobLocs

/**
 * The one short tag a title row carries: a reveal's countdown, a kill, PH, then the respawn. In the
 * flat list PH is the row's kind tag instead. A kill with a respawn counts down on the tag's own
 * clock (zoneLootRows.tsx `SlainCountdown`), so this window's clock runs only for a reveal or a
 * kill's brief light.
 */
function rowTag(m: ZoneLootMob, list: ZoneLootList, now: number, { revealed, flat }: { revealed: boolean; flat: boolean }): RowTag {
  if (revealed) return { text: `${String(revealLeft(list.reveal, now))}s`, tone: 'reveal' }
  const killed = list.killedAt[m.key]
  if (killed !== undefined) return m.respawnSec === undefined ? { text: 'slain', tone: 'slain' } : { killedAt: killed }
  if (m.section === 'ph' && !flat) return { text: 'PH', tone: 'ph' }
  if (m.respawnSec !== undefined) return { text: shortRespawn(m.respawnSec), tone: 'plain' }
  if (m.section === 'rare' && m.loc?.pct !== undefined && m.loc.pct < 100) return { text: `${String(m.loc.pct)}%`, tone: 'plain' }
  return null
}

/** The mob's spot in the Maps tab's own form, "?" for an unknown height. */
function spotFor(m: ZoneLootMob): { x: number; y: number; z?: number } | null {
  if (!m.loc) return null
  const p = mapFromLoc({ ns: m.loc.ns, ew: m.loc.ew, z: 0 })
  return { x: p.x, y: p.y, ...(m.loc.z === undefined ? {} : { z: m.loc.z }) }
}
const spotOf = (m: ZoneLootMob): string | null => {
  const p = spotFor(m)
  return p ? coordText(p) : null
}

function EventStrip({ line }: { line: ZoneLootList['line'] }): JSX.Element {
  return (
    <div data-testid="zone-loot-event" style={{ flexShrink: 0, display: 'flex', gap: 6, alignItems: 'baseline', padding: '4px 8px', fontSize: 10, color: 'rgba(255,255,255,0.55)', borderBottom: '1px solid rgba(255,255,255,0.06)', minHeight: 15 }}>
      {line === null ? (
        <span>Waiting for a /con or a kill</span>
      ) : (
        <>
          <span style={{ color: '#f2f2f2', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{line.what}</span>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{line.note}</span>
        </>
      )}
    </div>
  )
}

function emptyText(zone: string, pack: ZoneLootPack, cfg: ZoneLootConfig, filter: string): string {
  if (zone === '') return 'Waiting for a zone line in your log.'
  if (pack.zone !== zone) return `Reading ${zone}…`
  if (pack.mobs.length === 0) return `The mob data lists no one in ${zone}.`
  return filter.trim() === '' ? 'Every mob here is hidden or out of era.' : `Nothing in ${zone} matches "${filter}".`
}

/** The modules this window reads, and what it makes of them. */
function useLive(cfg: ZoneLootConfig): {
  kills: KillsSnap
  /** null until the module's first snapshot lands: the events' baseline waits for it. */
  killMap: KillsSnap['mobs'] | null
  consider: ConsiderSnap | null
  counts: ReadonlyMap<string, number>
  watched: ReadonlySet<string>
  classes: ReturnType<typeof resolvedClasses>
  /** Each mob key's newest con, hail, kill or trade, for the Interaction sort (empty under the others). */
  seen: ReadonlyMap<string, number>
} {
  const kills = useOverlayModule<KillsSnap>('kills', NO_KILLS)
  const consider = useOverlayModule<ConsiderSnap>('consider', NO_CONS)
  const loot = useOverlayModule<LootSnap>('loot', NO_LOOT)
  const respawn = useOverlayModule<RespawnSnap>('respawn', EMPTY_RESPAWN_SNAP)
  const combo = useOverlayModule<ComboSnap>('combo', NO_COMBO, cfg.stats)
  // Hails, trades and merchant lines are read only while the Interaction sort needs them.
  const byInteraction = cfg.sort === 'interaction'
  const hails = useOverlayModule<HailsSnap>(HAILS_MODULE, NO_HAILS, byInteraction)
  const trades = useOverlayModule<TurnInSnap>('turnins', NO_TRADES, byInteraction)
  const crafting = useOverlayModule<Partial<CraftingSnap>>('crafting', NO_CRAFTING, byInteraction)
  const seen = useMemo(
    () =>
      byInteraction
        ? interactionMap({ kills: kills.mobs, cons: consider, hails, trades, bought: crafting.bought, sold: crafting.sold, merchants: crafting.merchants })
        : new Map<string, number>(),
    [byInteraction, kills.mobs, consider, hails, trades, crafting]
  )
  // Kept across renders that did not move their module: the ledger's counts take ms at 12k rows.
  const counts = useMemo(() => lootCounts(loot), [loot])
  const watches = respawn.prefs.watches
  const watched = useMemo(() => new Set(watches.map((w) => w.key)), [watches])
  const current = combo.current
  const classes = useMemo(() => (current ? resolvedClasses(current) : []), [current])
  return {
    kills,
    killMap: kills === NO_KILLS ? null : kills.mobs,
    consider: consider === NO_CONS ? null : consider,
    counts,
    watched,
    classes,
    seen
  }
}

/** The level the log last stated, or null. */
const levelOf = (who: CharacterSnap): number | null => who.level?.level ?? null

/** What every row's state is built from. */
interface RowEnv {
  cfg: ZoneLootConfig
  write: (p: Partial<ZoneLootConfig>) => void
  list: ZoneLootList
  filter: string
  now: number
  zone: string
  myLevel: number | null
  live: ReturnType<typeof useLive>
}

function copyWaypoint(m: ZoneLootMob, env: RowEnv): void {
  const p = spotFor(m)
  if (!p) return
  void resolveWaypoint({ ...p, mob: m.name }, zoneShortName(env.zone), readMobLocs).then(({ line, pick }) =>
    window.eqOverlay.writeClipboard(line).then((ok) => {
      env.list.setNote(ok ? [`Copied ${line}`, zNote(pick.from)].filter((w) => w !== null).join('. ') : `The clipboard refused: ${line}`)
    })
  )
}

function watchToggle(m: ZoneLootMob, env: RowEnv, key: string, watched: boolean): void {
  void (watched ? window.eqOverlay.unwatchRespawn(key) : window.eqOverlay.watchRespawn(key, m.name))
  env.list.setNote(watched ? `Unwatched ${m.name}.` : `Watching ${m.name}: its clock runs in the Respawn overlay and the Timers tab.`)
}

/** One mob row's state and handlers. */
function rowState(m: ZoneLootMob, inHidden: boolean, env: RowEnv): MobRowState {
  const { cfg, list, live, now } = env
  const revealed = list.reveal?.key === m.key && !cfg.pins.includes(m.key)
  const watchKey = canonRespawnKey(m.name)
  const watched = live.watched.has(watchKey)
  return {
    open: list.open.has(m.key) || filterHitsDrop(m, env.filter),
    hit: list.hit?.key === m.key ? (list.hit.color ?? 'white') : null,
    inHidden,
    pinned: cfg.pins.includes(m.key),
    watched,
    tag: rowTag(m, list, now, { revealed, flat: !cfg.categories }),
    kind: cfg.categories ? null : flatTag(m),
    levelColor: levelConColor(env.myLevel, m.hi),
    // The spot is drawn apart, as a click that copies (zoneLootRows.tsx `Spot`), before the rest.
    meta: metaLine(m, killCount(live.kills.mobs, m), null),
    spot: spotOf(m),
    onCopy: m.loc ? () => copyWaypoint(m, env) : null,
    onToggle: () => list.toggleOpen(m.key),
    onHide: () => {
      list.dropReveal(m.key)
      env.write(toggleHidden(cfg, m.key))
    },
    onPin: () => {
      list.dropReveal(m.key)
      env.write({ pins: toggleKey(cfg.pins, m.key) })
    },
    onWatch: () => watchToggle(m, env, watchKey, watched),
    ...(revealed && list.reveal ? { fade: revealLeft(list.reveal, now) / 10 } : {})
  }
}

/** The sections, the Hidden list and the empty line. */
function ListBody({ view, env, ctx, pack }: { view: ZoneLootView; env: RowEnv; ctx: RowCtx; pack: ZoneLootPack }): JSX.Element {
  const { cfg } = env
  const fold = (id: ZoneLootFold): void => env.write({ closed: toggleKey(cfg.closed, id) as ZoneLootFold[] })
  const hiddenClosed = cfg.closed.includes('hidden')
  return (
    <div style={{ fontSize: 11, margin: '-4px -6px' }}>
      {view.sections.map((s) => (
        <div key={s.id}>
          <SectionHeader id={s.id} count={s.rows.length} closed={cfg.closed.includes(s.id)} onToggle={() => fold(s.id)} />
          {!cfg.closed.includes(s.id) && s.rows.map((m) => <MobRow key={m.key} m={m} s={rowState(m, false, env)} ctx={ctx} />)}
        </div>
      ))}
      {view.hidden.length > 0 && (
        <div>
          <SectionHeader id="hidden" count={view.hidden.length} closed={hiddenClosed} onToggle={() => fold('hidden')} />
          {!hiddenClosed && view.hidden.map((m) => <MobRow key={m.key} m={m} s={rowState(m, true, env)} ctx={ctx} />)}
        </div>
      )}
      {view.shown === 0 && (
        <div data-testid="zone-loot-empty" style={{ padding: '10px 8px', fontSize: 10.5, color: 'rgba(255,255,255,0.55)' }}>
          {emptyText(env.zone, pack, cfg, env.filter)}
        </div>
      )}
    </div>
  )
}

function rootStyle(bgAlpha: number, locked: boolean, interact: boolean): React.CSSProperties {
  const border = interact ? `2px solid ${INTERACT}` : locked ? '1px solid rgba(255,255,255,0.04)' : `1px solid ${ACCENT}66`
  return {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: OVERLAY_FONT,
    color: '#f2f2f2',
    background: `rgba(14,17,21,${String(bgAlpha)})`,
    border,
    boxShadow: interact ? `0 0 0 3px ${INTERACT}40, 0 0 18px ${INTERACT}59` : undefined,
    borderRadius: 8,
    boxSizing: 'border-box',
    overflow: 'hidden',
    userSelect: 'none'
  }
}

function InteractBanner(): JSX.Element {
  return (
    <div data-testid="zone-loot-interact" style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 9.5, padding: '3px 8px', background: `${INTERACT}38`, color: INTERACT }}>
      <span>INTERACT · clicks reach the overlay</span>
      <span>the hotkey again pins it</span>
    </div>
  )
}

/** The row context: the list's state and handlers every row reads. */
function rowCtx({
  filter,
  cfg,
  lens,
  live,
  wish,
  list
}: {
  filter: string
  cfg: ZoneLootConfig
  lens: RowCtx['lens']
  live: ReturnType<typeof useLive>
  wish: ReturnType<typeof useWishKeys>
  list: ZoneLootList
}): RowCtx {
  return {
    q: filter,
    showDrops: cfg.showDrops,
    lens,
    tierMax: cfg.tierMax,
    counts: live.counts,
    wished: wish.keys,
    openGroups: list.openGroups,
    onToggleGroup: list.toggleGroup,
    onWish: (d) => wish.toggle(d.name)
  }
}

function Header({ zone, shown, chrome }: { zone: string; shown: number; chrome: OverlayChrome }): JSX.Element {
  const { locked, hovering, dragRegion, noDrag, toggleLock, capture } = chrome
  return (
    <OverlayHeader
      tag="ZONE"
      title={zone === '' ? 'Zone & loot' : zone}
      titleColor={ACCENT}
      tail={shown > 0 ? String(shown) : undefined}
      iconAccentBg={ACCENT_BG}
      chrome={{ locked, hovering, dragRegion, noDrag, toggleLock, capture }}
    />
  )
}

export default function ZoneLootOverlay(): JSX.Element {
  const chrome = useOverlayChrome()
  const { locked, bgAlpha, textScale, patch, capture, noDrag } = chrome
  const rawCfg = chrome.config?.zoneLoot
  const cfg = useMemo(() => normalizeZoneLootConfig(rawCfg), [rawCfg])
  const write = (p: Partial<ZoneLootConfig>): void => patch({ zoneLoot: { ...cfg, ...p } })
  const [filter, setFilter] = useState('')
  // The box echoes `filter` at once; the zone view and its rows read the DEFERRED text (AGENTS.md's search rule),
  // so a keystroke never waits on a re-filter of every mob and drop while live updates also land.
  const asked = useDeferredValue(filter)
  const who = useOverlayModule<CharacterSnap>('character', NO_CHARACTER)
  const zone = who.zone ?? ''
  const live = useLive(cfg)
  // Main marks the saved cons' rare spawns; this session's own "rare creature" cons join from the consider list.
  const served = useZonePack(zone)
  const pack = useMemo(() => withRareSpawns(served, ringRareCons(live.consider)), [served, live.consider])
  const wish = useWishKeys()
  const lens = useTierLens(live.classes, cfg.stats)
  const interact = useZoneInteract(chrome)
  const list = useZoneLootList(zone, cfg, asked)
  useZoneLootEvents(pack, live.consider, live.killMap, list.onEvent)
  const now = useSecondsClock(list.reveal !== null || list.hit?.until !== undefined)
  useEffect(() => list.tick(now), [now]) // eslint-disable-line react-hooks/exhaustive-deps -- the tick reads this render's list

  const view = useMemo(() => zoneLootView(pack, cfg, asked, { reveal: list.reveal, seen: live.seen }), [pack, cfg, asked, list.reveal, live.seen])
  const env: RowEnv = { cfg, write, list, filter: asked, now, zone, myLevel: levelOf(who), live }
  const ctx = rowCtx({ filter: asked, cfg, lens, live, wish, list })

  return (
    <div data-testid="zone-loot-overlay" data-interact={interact.interact ? 'on' : undefined} onMouseEnter={interact.onEnter} style={rootStyle(bgAlpha, locked, interact.interact)}>
      <Header zone={zone} shown={view.shown} chrome={chrome} />
      {interact.interact && <InteractBanner />}
      <EventStrip line={list.line} />
      {(!locked || interact.interact) && <ZoneLootTools cfg={cfg} write={write} filter={filter} onFilter={setFilter} outOfEra={view.outOfEra} noDrag={noDrag} />}
      <OverlayContent textScale={textScale} testId="zone-loot-list" locked={locked && !interact.interact} capture={capture}>
        <ListBody view={view} env={env} ctx={ctx} pack={pack} />
      </OverlayContent>
      {list.note !== null && <CopyNote text={list.note} testId="zone-loot-note" />}
      {!locked && <BgFooter accent={ACCENT} bgAlpha={bgAlpha} textScale={textScale} patch={patch} noDrag={noDrag} />}
    </div>
  )
}
