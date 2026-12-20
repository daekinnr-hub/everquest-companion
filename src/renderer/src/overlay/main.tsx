import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { isHealOverlayKind, type OverlayKind } from '@shared/types'
import { isTimerOverlayKind } from '@shared/buffTimers'
import { installOverlayPointerExit } from './pointerExit'
import { MELEE_ACCURACY_WINDOW_TITLE } from '@shared/overlayLabels'
import { installOverlayFont } from './fontPick'
import { installGoodBadColors } from './goodBadColors'
import { useExpansionPrefsFeed } from '../lib/useMetInLog'

// The overlay renders in its OWN transparent BrowserWindow (Task #52). It is a
// standalone React root — deliberately NOT wrapped in the app's MUI ThemeProvider
// or ErrorBoundary. Every surface here is a tiny, dependency-light component (plain
// divs + inline styles) so it stays cheap to paint on top of the game and has no
// reason to pull the whole MUI/theme surface into a second window bundle.
//
// ONE bundle serves every overlay KIND; which component mounts is decided by the
// `?kind=` query the window was opened with (read + validated by the preload):
//   'events'                          → the event log (alerts / notable loot / quests)
//   'heal-fight' | 'heal-overall'     → the healing meter (Task #59)
//   'toast'                           → the celebration strip (usually renders nothing)
//   'buffs' | 'debuffs'               → the timer bars (JOS-89, split in two by JOS-119): ONE
//                                       component with a `kind` prop, never two copies — the
//                                       buffs window keeps the beneficial rows, the debuffs
//                                       window keeps the debuff + crowd-control rows, and both
//                                       read the same two modules
//   'xp'                              → the progress read (JOS-195): xp/hr, next level (or the AA
//                                       pace at the cap) and motes per hour, over the app-wide
//                                       slice vocabulary with `session` as its own default
//   'alertBanner'                     → the alert banner (JOS-378): one large line per firing of an
//                                       alert marked "Show on screen", where the eyes are. Shares
//                                       the toast's queue (./cardQueue.ts), not its window
//   'conCard'                         → the mob card (JOS-383): one tooltip-shaped card per `/con`
//                                       — level, zone, five resist chips, top drops, respawn.
//                                       Shares the same queue at a cap of one, so the next con
//                                       replaces it
//   'respawn'                         → the respawn clocks (JOS-194): one countdown per watched
//                                       mob that has died, started by the death message and
//                                       numbered from your own kills
//   'gaps'                            → the Wiki Gaps list (owner, 2026-10-20): the first ten rows
//                                       of the Gaps tab's list, written by the main window to the
//                                       storage both windows share (shared/gapsOverlay.ts)
//   'statLine'                        → the one-line stat overlay (owner, 2026-11-27): the stats the
//                                       player picks, on one line (StatLineOverlay.tsx).
//   'zoneLoot'                        → the Zone & loot overlay (owner, 2026-11-28): the zone's mobs
//                                       in sections and their drops (ZoneLootOverlay.tsx).
//   'spellSet'                        → the Spell set overlay (owner, 2026-11-29, beta): the Spells >
//                                       Lines suggested set, written by the main window to the
//                                       storage both windows share (shared/spellSetOverlay.ts)
//   'quests'                          → the quest overlay (owner, 2026-12-02, plan D30): the Quests
//                                       tab plan's open steps, written by the main window to the
//                                       storage both windows share (shared/quests/questOverlay.ts)
//   'crawl'                           → the Dungeon Crawl kill tracker (owner, 2026-12-04): kills
//                                       out of the count the crawl needs (CrawlOverlay.tsx)
//   'motes'                           → the mote calculator (Malkil, 2026-12-16): the next upgrade
//                                       step, one calculator with the Loot tab's Motes section
//   'swing'                           → the swing timer (owner, 2026-10-29): your observed weapon
//                                       swing cadence and a bar to the next swing
//   everything else                   → the damage meter (fight / zone selection lives inside)
//
// ONE BUNDLE, BUT EACH WINDOW LOADS ONLY ITS OWN KIND (performance review 2026-10-20, finding 10).
// Every surface is a `React.lazy` chunk, so a window parses the shared entry (React, the bridge
// glue) plus the one surface it draws, not all twelve. A `lazy` import starts on its first render,
// which is the root's first render, so only this window's kind is ever fetched. The Suspense
// fallback is nothing: a transparent window for the one local chunk read, as before React drew.
const kind = window.eqOverlay?.kind ?? 'fight'
if (kind === 'meleeAccuracy') document.title = MELEE_ACCURACY_WINDOW_TITLE

const EventLogOverlay = lazy(() => import('./EventLogOverlay'))
const ToastOverlay = lazy(() => import('./ToastOverlay'))
const AlertBannerOverlay = lazy(() => import('./AlertBannerOverlay'))
const ConCardOverlay = lazy(() => import('./ConCardOverlay'))
const XpOverlay = lazy(() => import('./XpOverlay'))
const RespawnOverlay = lazy(() => import('./RespawnOverlay'))
const MapPinsOverlay = lazy(() => import('./MapPinsOverlay'))
const SkyQuestsOverlay = lazy(() => import('./SkyQuestsOverlay'))
const GapsOverlay = lazy(() => import('./GapsOverlay'))
const SwingOverlay = lazy(() => import('./SwingOverlay'))
const MeleeAccuracyOverlay = lazy(() => import('./MeleeAccuracyOverlay'))
const StatLineOverlay = lazy(() => import('./StatLineOverlay'))
const ZoneLootOverlay = lazy(() => import('./ZoneLootOverlay'))
const SpellSetOverlay = lazy(() => import('./SpellSetOverlay'))
const QuestOverlay = lazy(() => import('./QuestOverlay'))
const CrawlOverlay = lazy(() => import('./CrawlOverlay'))
const MoteOverlay = lazy(() => import('./MoteOverlay'))
const BuffsOverlay = lazy(() => import('./BuffsOverlay'))
const HealMeter = lazy(() => import('./HealMeter'))
const OverlayMeter = lazy(() => import('./OverlayMeter'))

// The kinds whose window is one surface with no props, looked up rather than chained: the chain of
// ifs passed the complexity ceiling with the stat line (2026-11-28).
const SURFACES: Partial<Record<OverlayKind, React.ComponentType>> = {
  events: EventLogOverlay,
  toast: ToastOverlay,
  alertBanner: AlertBannerOverlay,
  conCard: ConCardOverlay,
  xp: XpOverlay,
  respawn: RespawnOverlay,
  mapPins: MapPinsOverlay,
  skyQuests: SkyQuestsOverlay,
  gaps: GapsOverlay,
  swing: SwingOverlay,
  meleeAccuracy: MeleeAccuracyOverlay,
  statLine: StatLineOverlay,
  zoneLoot: ZoneLootOverlay,
  spellSet: SpellSetOverlay,
  quests: QuestOverlay,
  crawl: CrawlOverlay,
  motes: MoteOverlay
}

function Surface(): React.JSX.Element {
  // Preferences > Expansions reaches this overlay's era verdicts too, not only the date.
  useExpansionPrefsFeed(window.eqOverlay)
  const Own = SURFACES[kind]
  if (Own) return <Own />
  if (isTimerOverlayKind(kind)) return <BuffsOverlay kind={kind} />
  if (isHealOverlayKind(kind)) return <HealMeter />
  return <OverlayMeter />
}

// EVERY KIND GETS THE ORPHAN GUARD (JOS-358). A native tooltip that outlives the pointer sits on
// top of the GAME, and a click-through window has nothing left to un-hover it — so the dismissal
// is installed here, once, for whichever surface mounts below. See overlay/pointerExit.ts for
// which three things count as "the pointer left" on an always-on-top window.
installOverlayPointerExit()
// The player's overlay font (Preferences > Overlays), for every kind alike.
installOverlayFont()
// Colorblind-friendly colours (Preferences > Appearance), for every kind alike.
installGoodBadColors()

// overlay.html always carries #overlay-root; fail loudly rather than letting
// createRoot throw a container error nobody can trace back.
const container = document.getElementById('overlay-root')
if (!container) throw new Error('overlay: #overlay-root container missing from overlay.html')

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      <Surface />
    </Suspense>
  </React.StrictMode>
)
