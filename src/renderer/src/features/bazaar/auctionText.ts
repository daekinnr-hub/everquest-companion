// auctionText — how the Auction House tab writes a moment: the log's own date and time of day (strings, so a
// line never shifts with a time zone) through the app's formatters.

import { formatDate, formatShortStamp } from '../../lib/formatDate'

/** `Dec 12, 16:04`. */
export const whenText = (day: string, at: string): string => formatShortStamp(Date.parse(`${day}T${at}`))

/** `Dec 12`. */
export const dayText = (day: string): string => formatDate(Date.parse(`${day}T00:00:00`), { month: 'short', day: 'numeric' })
