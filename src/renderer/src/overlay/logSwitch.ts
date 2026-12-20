// overlay/logSwitch.ts — has the world an overlay holds rows from been swapped for ANOTHER log? The rule
// useOverlayModule.ts keeps inline (fork #9; session.ts: an overlay "must empty with everything else"), as a
// leaf the hand-rolled hooks share: BuffsOverlay's useWholeSnapshot and EventLogOverlay's useEventFeed kept the
// previous character's rows until the new world answered, and forever when the log folder went away
// (2026-12-13 app review).
//
// A REBUILD OF THE SAME LOG is not a switch: its rows are still this character's and stay while asked again.
// A window never told which log was active (no character frame, no report yet) cannot know, so the first
// frame is never a switch.

/** The log a character frame names, as the log-read report states it (file name only). */
export const logBaseName = (path: string): string => path.split(/[\\/]/).pop() ?? path

export interface LogSwitch {
  /** The report's active log, when no character frame has said one yet. */
  seed: (logFile: string | null) => void
  /** A character frame (null: no log at all): true when it names another log than the one held. */
  switched: (c: { logPath: string } | null) => boolean
}

export function logSwitch(): LogSwitch {
  let held: string | null | undefined
  return {
    seed: (logFile) => {
      if (held === undefined) held = logFile
    },
    switched: (c) => {
      const log = c === null ? null : logBaseName(c.logPath)
      const was = held
      held = log
      return was !== undefined && was !== log
    }
  }
}
