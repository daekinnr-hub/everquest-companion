// maps/world/bindDay.ts — the day of your last bind, as the side panel and the map's B both print it.

import { formatDate } from '../../../lib/formatDate'

export const bindDay = (ts: number): string => formatDate(ts, { month: 'short', day: 'numeric' })
