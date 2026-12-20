// localDay.ts - the LOCAL calendar day of a stored ISO instant, for display.
//
// The wiki data's `scrapedAt` and a guide's `pulledAt` are UTC instants (`2026-12-13T02:10:00.000Z`).
// `iso.slice(0, 10)` is the UTC day, a day ahead of the player's own calendar every evening west of
// Greenwich (2026-12-12: "wiki data from 2026-12-13" on Gear, Wiki Gaps and Tradeskills on the 12th).
// The renderer's `localDayKey` (lib/formatDate.ts) is the same rule for epoch millis.

const pad = (n: number): string => String(n).padStart(2, '0')

/**
 * `YYYY-MM-DD` in the local zone for an ISO instant; a bare `YYYY-MM-DD` (a day, not an instant) comes back as it is,
 * because `new Date('2026-12-12')` is UTC midnight and would read as the 11th in the Americas. Anything that does not
 * start with a date is ''.
 */
export function localDayOfIso(iso: string | null | undefined): string {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * The text with every `YYYY-MM-DD` drawn as one unbreakable word: its hyphens become U+2011 (non-breaking hyphen),
 * so a narrow line never leaves `2026-` at its end and `11-28` on the next (2026-12-12, the Tradeskills sources line).
 * For drawn text only; a value that is parsed or copied keeps its ASCII hyphens.
 */
export function unbrokenDays(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$1\u2011$2\u2011$3')
}
