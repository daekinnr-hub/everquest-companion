// progressionDelta.ts — the empty `progression` snapshot every reader starts from before the
// module hydrates.
//
// It used to hold the renderer half of the module's delta contract too (`applyProgressionDelta`).
// The engine serves whole snapshots now and nothing applied a delta, so the reducer is gone; the
// contract it followed is still described on `ProgressionDelta` in src/shared/progressionTypes.ts.

import type { ProgressionSnap } from '@shared/types'

export const EMPTY_PROGRESSION: ProgressionSnap = {
  expTs: [], expPct: [], expFlag: [],
  killTs: [], killZone: [], killCredit: [],
  witnessTs: [],
  recentKills: [],
  lootTs: [],
  zoneStart: [], zoneEnd: [], zoneName: [],
  offlineStart: [], offlineEnd: [], offlineCamped: [],
  levelTs: [], levelValue: [], aaGainTs: [], aaGainAmount: [],
  lastTs: 0, windowStart: 0, dropped: 0
}
