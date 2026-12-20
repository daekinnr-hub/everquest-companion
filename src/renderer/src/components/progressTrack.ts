// components/progressTrack.ts — the one look for a determinate progress bar's empty part: neutral grey, not the
// bar colour dimmed. MUI's default track is the bar's own colour at low opacity, so on the dark theme a
// "0 of 5" bar read as a nearly full gold bar (UI review, 2026-12-11).

/** Spread into a LinearProgress `sx` (with its height and radius). */
export const PROGRESS_TRACK_SX = { backgroundColor: 'action.disabledBackground' } as const
