// ============================================================================
// ipc/ — the main process's IPC surface, one module per domain.
// ============================================================================
//
// `registerIpc()` is called ONCE from the composition root, inside `app.whenReady()` and
// BEFORE the first window is created, so no renderer can ever invoke a channel that has not
// been registered yet.
//
// The domains are independent: `ipcMain.handle`/`.on` key off the channel name, so the order
// of the calls below carries no semantics (unlike module registration order, which is bus
// delivery order — see pipeline.ts). It is kept in the order the handlers were originally
// written purely so the surface reads the same way it always did.
//
// Every channel name lives in `src/shared/ipc.ts`; nothing here invents one.

import { registerAchievementsIpc } from './achievements'
import { registerAlertsIpc } from './alerts'
import { registerBuffAllowIpc } from './buffAllow'
import { registerBuffTrustIpc } from './buffTrust'
import { registerBuffConflictsSeenIpc } from './buffConflictsSeen'
import { registerBazaarWatchIpc } from './bazaarWatch'
import { registerResistIpc } from './resist'
import { registerExpansionsIpc } from './expansions'
import { registerLogArchiveIpc } from './logArchive'
import { registerDropObsIpc } from './dropObs'
import { registerWikiPublishIpc } from './wikiPublish'
import { registerWikiDropsIpc } from './wikiDrops'
import { registerRespawnIpc } from './respawn'
import { registerCharacterIpc } from './character'
import { registerCharacterSheetIpc } from './characterSheet'
import { registerClipboardIpc } from './clipboard'
import { registerComboIpc } from './combo'
import { registerDevIpc } from './dev'
import { registerFactionsIpc } from './factions'
import { registerGraphicsIpc } from './graphics'
import { registerKnowledgeIpc } from './knowledge'
import { registerMapsIpc } from './maps'
import { registerZoneLootIpc } from './zoneLoot'
import { registerQuestProgressIpc } from './questProgress'
import { registerOutputsIpc } from './outputs'
import { registerPerfIpc } from './perf'
import { registerPlannerIpc } from './planner'
import { registerCollectionsIpc } from './collections'
import { registerClassPoolsIpc } from './classPools'
// After planner.ts on purpose: it reads the item index and the era memo that module already loads.
import { registerTradeskillsIpc } from './tradeskills'
import { registerMacrosIpc } from './macros'
import { registerSpellSetFilesIpc } from './spellSetFiles'
import { registerLootFiltersIpc } from './lootFilters'
import { registerPresenceIpc } from './presence'
import { registerReleaseNotesIpc } from './releaseNotes'
import { registerRosterIpc } from './roster'
import { registerSettingsRecoveryIpc } from './settingsRecovery'
import { registerShareIpc } from './share'
import { registerSoundsIpc } from './sounds'
import { registerSpeechIpc } from './speech'
import { registerUiScaleIpc } from './uiScale'
import { registerOverviewLayoutIpc } from './overviewLayout'
import { registerRaidNotesIpc } from './raidNotes'
import { registerCrawlMarksIpc } from './crawlMarks'
import { registerLoadoutGearIpc } from './loadoutGear'
import { registerGapVerdictsIpc } from './gapVerdicts'
import { registerGapsCharactersIpc } from '../gapsCharacters'
import { registerShotIpc } from './shotIpc'
import { registerMoteScreenIpc } from './moteScreen'
import { registerShotCaptureIpc } from './shotCapture'
import { registerOverlayRecoverIpc } from '../overlayRecover'
import { registerHotkeysIpc } from '../hotkeys'
import { registerInstalledFontsIpc } from '../installedFonts'
import { registerWhoWatchIpc } from '../whoWatch'
import { registerQuestLootWatchIpc } from '../questLootWatch'
import { registerSpellOfferWatch } from '../spellOfferWatch'
import { registerGapQuestLiveIpc } from '../gapQuestLive'
import { registerGapCopyLookupIpc } from '../gapCopyLookup'
// The celebration toast's producer channel. It lives beside the window it feeds (src/main/toast.ts)
// rather than in this folder, because everything it does is window fan-out + item resolution.
import { registerToastIpc } from '../toast'
import { registerAlertBannerIpc } from '../alertBanner'
// The con card's close channel and its trigger seam (JOS-383). Beside the window it feeds
// (src/main/conCard.ts), like the two producer registrations above it.
import { registerConCardIpc } from '../conCard'
// The tray popover's three sends (JOS-139). Beside the window they come from (src/main/tray.ts),
// like the toast's producer channel above, rather than in a fourth file in this folder.
import { registerTrayIpc } from '../tray'
import { registerWindowIpc } from './windowControls'
import { registerWorldIpc } from './world'
// The data server's renderer brokerage (JOS-484). It lives beside the supervisor that owns the
// launch it hands out (src/main/dataServer/), like the toast and con-card producer channels above,
// rather than in a file here — everything it does is socket + port lifecycle.
import { registerRendererBrokerIpc } from '../dataServer/rendererBroker'
// …and what the shell may ASK about that engine's launch (JOS-503): the fold's progress while one
// is running, the reason it will not start when it will not, and the retry button. A leaf here
// rather than beside the broker because the retry reaches the composition root — see its header.
import { registerEngineLaunchIpc } from './engine'
// WHO DRAWS THE CON CARD (JOS-496, boundary verdict 2). Under serve the engine resolves the card
// and `dataServer/conCardServe.ts` opens the window, so the TypeScript hook — which today calls
// synchronously into Electron from inside the fold — stands down. Composed HERE and passed as a
// predicate, for two reasons written out at `registerConCardIpc`: `conCard.ts` sits downstream of
// the serve receiver so an import would close a module cycle, and the question can only be answered
// honestly per `/con` rather than once at registration.
//
// THE COMPOUND GATE LOST ITS WEAKER HALF (JOS-499 item 9) AND KEPT THE ONE THAT MATTERED.
// `shimServing()` was two default-on env flags and answered `true` on every checkout with no
// engine binary at all — the misreading that shipped a silent card once (conCard.ts has the long
// version). `engineServeReadiness().ok` is a MEASUREMENT: a client exists, its connection is
// ready, both worlds are on the same log, and the fold has gone live. That is the question, and
// deleting the flag beside it leaves the gate strictly more honest rather than weaker.

export function registerIpc(): void {
  registerCharacterIpc()
  registerCharacterSheetIpc()
  registerOutputsIpc()
  registerFactionsIpc()
  registerWorldIpc()
  registerComboIpc()
  registerRosterIpc()
  registerAlertsIpc()
  registerShareIpc()
  registerSoundsIpc()
  registerSpeechIpc()
  registerKnowledgeIpc()
  registerPlannerIpc()
  registerCollectionsIpc()
  registerClassPoolsIpc()
  registerTradeskillsIpc()
  registerMacrosIpc()
  registerSpellSetFilesIpc()
  registerLootFiltersIpc()
  // Gated on the review-gate door inside the register (ipc/achievements.ts).
  registerAchievementsIpc()
  registerMapsIpc()
  registerZoneLootIpc()
  registerQuestProgressIpc()
  registerPresenceIpc()
  registerWindowIpc()
  registerToastIpc()
  registerAlertBannerIpc()
  registerConCardIpc()
  registerTrayIpc()
  registerClipboardIpc()
  registerPerfIpc()
  registerGraphicsIpc()
  registerBuffTrustIpc()
  registerBuffConflictsSeenIpc()
  registerBuffAllowIpc()
  registerRespawnIpc()
  registerBazaarWatchIpc()
  registerResistIpc()
  registerExpansionsIpc()
  registerLogArchiveIpc()
  registerDropObsIpc()
  registerWikiPublishIpc()
  registerWikiDropsIpc()
  registerUiScaleIpc()
  registerOverviewLayoutIpc()
  registerRaidNotesIpc()
  registerCrawlMarksIpc()
  registerLoadoutGearIpc()
  registerGapVerdictsIpc()
  registerGapsCharactersIpc()
  registerShotIpc()
  registerShotCaptureIpc()
  registerMoteScreenIpc()
  registerOverlayRecoverIpc()
  registerHotkeysIpc()
  registerInstalledFontsIpc()
  registerWhoWatchIpc()
  registerQuestLootWatchIpc()
  registerSpellOfferWatch()
  registerGapQuestLiveIpc()
  registerGapCopyLookupIpc()
  registerReleaseNotesIpc()
  registerSettingsRecoveryIpc()
  // Registered in EVERY build, and a no-op in a packaged one — the refusal lives inside the
  // handler rather than around this call, so it is a decision a test can watch being made.
  // See ./dev.ts.
  registerDevIpc()
  // Registered in EVERY build too, and for the same reason: the handler refuses when there is no
  // engine on this launch — since JOS-495 that means `EQC_ENGINE=0` or a checkout with no binary,
  // rather than the default it used to be. One gate, in engineHost.ts — a second `if` around this
  // call would be a second place to forget.
  registerRendererBrokerIpc()
  // Registered in every build for the third time and the same reason (JOS-503): the state these
  // answer with is most interesting precisely on the launches where there is no engine at all.
  registerEngineLaunchIpc()
}
