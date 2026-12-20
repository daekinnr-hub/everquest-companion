// wikiText/wikiTextTypes.ts — the view model of a wiki page's text, as wikiTextBlocks.ts reads it from
// wikitext and lib/WikiTextView.tsx draws it. Any tab that shows wiki text uses this one model, so every
// such text looks the same (owner, 2026-12-05: "reusable classes, methods, and modules so that we can have
// the same look and feel throughout our app").

/** A spot in the game's `/loc` order (north/south first), as the wiki writes it: "(1377, 1172)". */
export interface WikiLoc {
  ns: number
  ew: number
  z?: number
}

/** One stretch of inline text with its marks. `link` is a wiki link (`page` is its target title, never
 *  empty), `ext` an outside link (`url`), `br` a line break (`s` empty), `loc` a spot the hint pass
 *  found in the text (wikiTextHints.ts: `loc`, and `near`, the wiki link written just before it). */
export interface WikiRun {
  t: 'text' | 'link' | 'ext' | 'br' | 'loc'
  s: string
  page?: string
  url?: string
  loc?: WikiLoc
  /** a loc: the page of the link right before it ("[[Lord Grimrot]] (1377, 1172)") */
  near?: string
  /** a loc: every wiki link of its line, for the screen to find the zone it is in */
  around?: string[]
  /** bold words that warn ("MUST BE THE LIVING VERSION!"): the hint pass's mark, drawn in a warning tone */
  warn?: true
  /** bold */
  b?: true
  /** italic */
  i?: true
  /** struck through (the page's own <s>: often "no longer true") */
  x?: true
}

/** A list as the page nests it: `*` bullets, `#` numbers, `:` / `;` indents and terms. */
export interface WikiList {
  kind: 'ul' | 'ol' | 'dl'
  items: WikiItem[]
}

export interface WikiItem {
  runs: WikiRun[]
  /** a `;` line: a term, drawn bold */
  term?: true
  sub: WikiList[]
  /** what the line is, as the hint pass reads it (wikiTextHints.ts) */
  hint?: WikiLineHint
}

/** What a line is, read from its words (wikiTextHints.ts), for the screen to draw it in the app's own style:
 *  `say` an NPC's (or the player's) words, the speaker cut out of the runs into `speaker`; `quote` text the
 *  page sets off (an indented line that is not speech: the words an item prints when read); `game` a game
 *  message ("You gain experience!!", "You receive ..."). */
export type WikiLineHint = { kind: 'say'; speaker: WikiRun[]; verb: string } | { kind: 'quote' } | { kind: 'game' }

/** One "Your faction standing with X has been adjusted by N." line. `delta` is absent when the line
 *  gives no number ("got better"); `up` says which way. */
export interface WikiFaction {
  faction: string
  /** the wiki page the line links, when it links one */
  page?: string
  delta?: number
  up: boolean
}

export interface WikiCell {
  runs: WikiRun[]
  head?: true
}

export type WikiBlock =
  | { k: 'h'; level: number; runs: WikiRun[] }
  | { k: 'p'; runs: WikiRun[]; hint?: WikiLineHint; check?: true }
  | { k: 'list'; list: WikiList; check?: true }
  | { k: 'table'; rows: WikiCell[][]; caption?: WikiRun[] }
  | { k: 'hr' }
  | { k: 'factions'; rows: WikiFaction[] }

// `check` on a paragraph or a list: it sits inside the page's own checkbox list (`{{CheckboxList}}` ...
// `{{End}}`, wikiTextPrepass.ts CHECK_OPEN / CHECK_CLOSE), the wiki's mark of a list of steps to tick.

export interface WikiTextOptions {
  /** a table whose opening line (`{| class=...`) matches is left out: a page header the screen already
   *  shows in its own words (the Quests tab's `questTopTable`) */
  skipTable?: RegExp
}
