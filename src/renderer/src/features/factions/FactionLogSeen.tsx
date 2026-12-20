// factions/FactionLogSeen.tsx — how a way from the player's OWN log is labelled (owner, 2026-12-17: a kill whose faction
// line raised a faction is a way to raise it, "if missing from the wiki, the wiki gaps would already have this data").
// A mob no wiki page lists for the faction wears "seen in your log" beside the kind; every mob way the log saw, the
// wiki's too, says how often, where and when after its zone. The data: shared/factionLogWays.ts.

import type { JSX } from 'react'
import { Typography } from '@mui/material'
import type { WaySeen } from '@shared/factionWays'
import { TagChip } from '../../lib/TagChip'

/** "Dec 3" (this year) or "Dec 3, 2025". */
function dayWords(ts: number): string {
  const d = new Date(ts)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
}

/** What the log's faction lines said: the amount, or the at-max line. */
function saidWords(seen: WaySeen, faction: string): string {
  if (seen.amount !== undefined) return `"Your faction standing with ${faction} has been adjusted by ${String(seen.amount)}."`
  return `"Your faction standing with ${faction} could not possibly get any better." (you were at max, so no amount)`
}

/** "your log: 12 kills, last Dec 3". */
export function seenWords(seen: WaySeen): string {
  const kills = `${seen.kills.toLocaleString('en-US')} kill${seen.kills === 1 ? '' : 's'}`
  return `your log: ${kills}${seen.lastTs === undefined ? '' : `, last ${dayWords(seen.lastTs)}`}`
}

/** The mark on a way only the player's log knows. */
export function LogSeenChip({ seen, faction = 'this faction' }: { seen: WaySeen; faction?: string }): JSX.Element {
  const where = seen.zone === '' ? '' : ` in ${seen.zone}`
  const title = `No wiki page lists this kill for ${faction}. Your log saw it raise ${faction}${where}: ${saidWords(seen, faction)}`
  return <TagChip label="seen in your log" color="warning" variant="outlined" data-testid="factions-way-log" title={title} sx={{ mr: 0.75 }} />
}

/** The caption after a mob way's zone: how often the player's log saw the kill raise the faction, and when last. */
export function LogSeenNote({ seen }: { seen: WaySeen }): JSX.Element {
  return (
    <Typography component="span" variant="caption" data-testid="factions-way-seen" sx={{ color: 'text.secondary', ml: 0.75 }}>
      · {seenWords(seen)}
    </Typography>
  )
}
