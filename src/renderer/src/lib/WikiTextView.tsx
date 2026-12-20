// lib/WikiTextView.tsx — a wiki page's text drawn in the app's own type and colours, for any tab that shows
// wiki text (owner, 2026-12-05: "reusable classes, methods, and modules so that we can have the same look
// and feel throughout our app"). It draws the blocks shared/wikiText/wikiTextBlocks.ts reads and the hints
// shared/wikiText/wikiTextHints.ts reads from the page's words; it derives nothing. Pair it with WikiCredit
// (the attribution the wiki's licence asks for), always. Everything drawn is the page's plain text, set as
// React text (escaped); no HTML of the page's is ever drawn.
//
//   * Wiki links: a tab that already opens that kind of name in the app passes `renderLink` (the Quests tab:
//     a quest, an item, an NPC, a zone); what it draws wears the link colour, underlined on hover (owner,
//     2026-12-07: "links are not obvious"). A link it does not claim stays words with a dotted underline and
//     the wiki page's title on hover, so it reads as a wiki name, not as a link that does nothing.
//   * An outside link opens in the system browser, as every wiki link in the app does (`target=_blank`,
//     main's window-open handler), only when that handler would open it (wikiTextLinks.ts); any other
//     is its words with the site named after them.
//   * Hints (owner, 2026-12-07: "pull ... formatting HINTS from it and use our own formatting"): an NPC's words
//     as a quote card with the speaker named, a read text as a quiet card, game messages in the game's message
//     colour, faction lines as green / red chips, locs through `renderLoc` (the app's /waypoint copy), bold
//     warnings in the warning tone.
//   * Sections (`fold`): each top heading folds; `fold(title)` says which start open.
//   * Checklist marks (`itemMark`): a list line the tab tied to its own steps shows a check (done: greyed) in
//     place of its bullet, and a click on it does what the tab says (the Quests tab: show the step); a line it
//     could not tie shows a faint ring (`faint`), so every step of a checklist is a row alike.

import { type JSX, type ReactNode, memo, useState } from 'react'
import { Box, Divider, Link, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import type { WikiBlock, WikiFaction, WikiItem, WikiLineHint, WikiList, WikiRun } from '@shared/wikiText/wikiTextTypes'
import { wikiTextSections } from '@shared/wikiText/wikiTextHints'
import { wikiTextLinkSite, wikiTextOpenUrl } from '@shared/wikiText/wikiTextLinks'

/** A list line tied to a step of the tab's own: its done state, its hover, what a click does. */
export interface WikiItemMark {
  done: boolean
  /** a line the tab could not tie to a step: a faint ring that never ticks */
  faint?: true
  title: string
  onClick?: () => void
}

export interface WikiTextViewProps {
  blocks: readonly WikiBlock[]
  /** a wiki link drawn as the tab's own in-app link, or undefined to leave it as words */
  renderLink?: (run: WikiRun) => ReactNode
  /** a `loc` run drawn as the app's own spot (CopyLoc), or undefined to leave it as words */
  renderLoc?: (run: WikiRun) => ReactNode
  /** a faction chip's name (a link to the Factions tab) and what follows it (the player's standing) */
  renderFaction?: (row: WikiFaction) => { name?: ReactNode; aside?: ReactNode }
  /** a list line's tie to the tab's own steps, or undefined for a plain bullet */
  itemMark?: (it: WikiItem) => WikiItemMark | undefined
  /** fold the page at its top headings; true for a section that starts open */
  fold?: (title: string) => boolean
  testId?: string
}

interface Ctx {
  renderLink: WikiTextViewProps['renderLink']
  renderLoc: WikiTextViewProps['renderLoc']
  renderFaction: WikiTextViewProps['renderFaction']
  itemMark: WikiTextViewProps['itemMark']
}

/** The link colour (the app's outside links' too), underlined on hover. Overrides the dotted underline the
 *  tab's own link pieces wear elsewhere, so a link in running text is plain to see. */
const OWN_LINK_SX = {
  color: 'secondary.main',
  '& [role=button], & [data-testid]': { color: 'inherit', textDecoration: 'none' },
  '&:hover, &:hover [role=button], &:hover [data-testid]': { textDecoration: 'underline' }
} as const

/** A wiki name the app has no page for: words, a faint dotted underline, the wiki title on hover. */
const WIKI_NAME_SX = { textDecoration: 'underline dotted', textDecorationColor: 'rgba(255,255,255,0.3)', textUnderlineOffset: '3px' } as const

/** The game's own message colour (experience, a reward given): the chat window's yellow. */
const GAME_COLOR = '#e3cf7f'

const markSx = (r: WikiRun): Record<string, string> => ({
  ...(r.b === true ? { fontWeight: '600' } : {}),
  ...(r.i === true ? { fontStyle: 'italic' } : {}),
  ...(r.x === true ? { textDecoration: 'line-through' } : {}),
  ...(r.warn === true ? { color: 'warning.main' } : {})
})

const marked = (r: WikiRun): boolean => r.b === true || r.i === true || r.x === true || r.warn === true

function Words({ r, children }: { r: WikiRun; children: ReactNode }): JSX.Element {
  return marked(r) ? (
    <Box component="span" sx={markSx(r)} {...(r.warn === true ? { 'data-testid': 'wiki-text-warn' } : {})}>
      {children}
    </Box>
  ) : (
    <>{children}</>
  )
}

function OutsideLink({ r }: { r: WikiRun }): JSX.Element {
  const href = wikiTextOpenUrl(r.url)
  if (href !== undefined) {
    return (
      <Link href={href} target="_blank" rel="noreferrer" color="secondary" data-testid="wiki-text-ext">
        {r.s}
      </Link>
    )
  }
  const site = wikiTextLinkSite(r.url)
  return (
    <span title={r.url}>
      {r.s}
      {site !== '' && r.s !== r.url && (
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {` (${site})`}
        </Box>
      )}
    </span>
  )
}

function WikiLinkRun({ r, c }: { r: WikiRun; c: Ctx }): JSX.Element {
  const own = c.renderLink?.(r)
  if (own !== undefined && own !== null) {
    return (
      <Box component="span" sx={OWN_LINK_SX} data-testid="wiki-text-own-link">
        {own}
      </Box>
    )
  }
  return (
    <Box component="span" title={`Wiki page: ${r.page ?? r.s}`} sx={WIKI_NAME_SX} data-testid="wiki-text-wiki-name">
      {r.s}
    </Box>
  )
}

function Run({ r, c }: { r: WikiRun; c: Ctx }): JSX.Element {
  if (r.t === 'br') return <br />
  if (r.t === 'ext') return <Words r={r}><OutsideLink r={r} /></Words>
  if (r.t === 'link') return <Words r={r}><WikiLinkRun r={r} c={c} /></Words>
  if (r.t === 'loc') return <Words r={r}>{c.renderLoc?.(r) ?? r.s}</Words>
  return <Words r={r}>{r.s}</Words>
}

const NO_CTX: Ctx = { renderLink: undefined, renderLoc: undefined, renderFaction: undefined, itemMark: undefined }

/** A run list as inline content (the runs never change order: keyed by place). */
export function WikiRuns({ runs, renderLink, c }: { runs: readonly WikiRun[]; renderLink?: WikiTextViewProps['renderLink']; c?: Ctx }): JSX.Element {
  const ctx = c ?? { ...NO_CTX, renderLink }
  return (
    <>
      {runs.map((r, n) => (
        <Run key={n} r={r} c={ctx} />
      ))}
    </>
  )
}

// ---- hinted lines --------------------------------------------------------------------------------

const CARD = { bgcolor: 'rgba(255,255,255,0.04)', borderLeft: 3, borderRadius: 1, px: 1.25, py: 0.75, my: 1 } as const

/** A line drawn by its hint: speech as a quote card naming its speaker, a read text as a quiet card, a game
 *  message in the game's colour; no hint, `plain`. */
function HintedLine({ hint, runs, c, plain }: { hint: WikiLineHint | undefined; runs: readonly WikiRun[]; c: Ctx; plain: (body: ReactNode) => JSX.Element }): JSX.Element {
  const body = <WikiRuns runs={runs} c={c} />
  if (hint === undefined) return plain(body)
  if (hint.kind === 'say') {
    return (
      <Box data-testid="wiki-text-say" sx={{ ...CARD, borderColor: 'rgba(217,178,95,0.55)' }}>
        <Box component="span" data-testid="wiki-text-speaker" sx={{ color: 'primary.main', fontWeight: 600 }}>
          <WikiRuns runs={hint.speaker} c={c} />
        </Box>
        <Box component="span" sx={{ color: 'text.secondary' }}>{` ${hint.verb}, `}</Box>
        {body}
      </Box>
    )
  }
  if (hint.kind === 'quote') {
    return (
      <Box data-testid="wiki-text-quote" sx={{ ...CARD, borderColor: 'divider', fontStyle: 'italic', color: 'text.secondary' }}>
        {body}
      </Box>
    )
  }
  return (
    <Box data-testid="wiki-text-game" sx={{ color: GAME_COLOR, my: 0.75, pl: 1.25, borderLeft: 2, borderColor: 'rgba(227,207,127,0.35)', '& *': { fontStyle: 'normal' } }}>
      {body}
    </Box>
  )
}

// ---- faction lines -------------------------------------------------------------------------------

function FactionChip({ row, c }: { row: WikiFaction; c: Ctx }): JSX.Element {
  const own = c.renderFaction?.(row)
  const amount = row.delta === undefined ? (row.up ? 'up' : 'down') : row.delta > 0 ? `+${String(row.delta)}` : String(row.delta).replace('-', '−')
  const tone = row.up ? 'success.main' : 'error.main'
  return (
    <Box
      component="span"
      data-testid="wiki-text-faction"
      data-up={String(row.up)}
      title={`Your faction standing with ${row.faction} ${row.delta === undefined ? (row.up ? 'got better' : 'got worse') : `has been adjusted by ${String(row.delta)}`}.`}
      sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.75, border: 1, borderColor: tone, borderRadius: 4, px: 1, py: 0.125, fontSize: 12.5, lineHeight: 1.5 }}
    >
      <span>{own?.name ?? row.faction}</span>
      <Box component="span" sx={{ color: tone, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
        {amount}
      </Box>
      {own?.aside}
    </Box>
  )
}

function FactionsView({ rows, c }: { rows: readonly WikiFaction[]; c: Ctx }): JSX.Element {
  return (
    <Box data-testid="wiki-text-factions" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, my: 1 }}>
      {rows.map((r, n) => (
        <FactionChip key={`${r.faction}:${String(n)}`} row={r} c={c} />
      ))}
    </Box>
  )
}

// ---- lists ---------------------------------------------------------------------------------------

/** The check in place of a tied line's bullet: done or still to do; a click shows the step. */
function MarkIcon({ mark }: { mark: WikiItemMark }): JSX.Element {
  const Icon = mark.done ? CheckCircleIcon : RadioButtonUncheckedIcon
  return (
    <Box
      component="span"
      {...(mark.onClick === undefined ? {} : { role: 'button', tabIndex: 0 })}
      title={mark.title}
      data-testid="wiki-text-check"
      data-done={String(mark.done)}
      onClick={(e: React.MouseEvent) => {
        e.stopPropagation()
        mark.onClick?.()
      }}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        mark.onClick?.()
      }}
      sx={{ position: 'absolute', left: -20, top: 3, display: 'inline-flex', cursor: mark.onClick === undefined ? 'default' : 'pointer', color: mark.done ? 'success.main' : mark.faint === true ? 'text.disabled' : 'text.secondary', '&:focus-visible': { outline: '1px solid', outlineColor: 'primary.main', borderRadius: '50%' } }}
    >
      <Icon sx={{ fontSize: 15 }} />
    </Box>
  )
}

function Item({ it, kind, c }: { it: WikiItem; kind: WikiList['kind']; c: Ctx }): JSX.Element {
  const sub = it.sub.map((l, n) => <ListView key={n} list={l} c={c} nested />)
  if (kind !== 'dl') {
    const mark = c.itemMark?.(it)
    if (mark === undefined) {
      return (
        <Box component="li" sx={it.runs.length === 0 ? { listStyle: 'none' } : {}}>
          <HintedLine hint={it.hint} runs={it.runs} c={c} plain={(body) => <>{body}</>} />
          {sub}
        </Box>
      )
    }
    return (
      <Box component="li" data-testid="wiki-text-checked" data-done={String(mark.done)} sx={{ listStyle: 'none', position: 'relative' }}>
        <MarkIcon mark={mark} />
        <Box component="span" sx={mark.done ? { color: 'text.disabled' } : {}}>
          <WikiRuns runs={it.runs} c={c} />
        </Box>
        {sub}
      </Box>
    )
  }
  // `;` a term (bold); `:` an indented line: speech, a read text, a game message, or a plain indent
  if (it.term === true) {
    return (
      <Box sx={{ fontWeight: 600, mt: 0.75 }}>
        <WikiRuns runs={it.runs} c={c} />
        {sub}
      </Box>
    )
  }
  return (
    <>
      {it.runs.length > 0 && (
        <HintedLine
          hint={it.hint}
          runs={it.runs}
          c={c}
          plain={(body) => <Box sx={{ pl: 1.25, borderLeft: 2, borderColor: 'divider', my: 0.25 }}>{body}</Box>}
        />
      )}
      {sub.length > 0 && <Box sx={{ pl: 1.25 }}>{sub}</Box>}
    </>
  )
}

function ListView({ list, c, nested = false }: { list: WikiList; c: Ctx; nested?: boolean }): JSX.Element {
  const items = list.items.map((it, n) => <Item key={n} it={it} kind={list.kind} c={c} />)
  if (list.kind === 'dl') return <Box sx={{ my: 0.5 }}>{items}</Box>
  // a list inside a line hangs from a thin rule, so its depth reads at a glance
  const rule = nested ? { borderLeft: 1, borderColor: 'divider', ml: 0.25 } : {}
  return (
    <Box component={list.kind} sx={{ pl: 2.75, my: 0.5, ...rule, '& > li': { my: 0.375 } }}>
      {items}
    </Box>
  )
}

const CELL = { border: 1, borderColor: 'divider', px: 0.75, py: 0.25, verticalAlign: 'top', textAlign: 'left' } as const

function TableView({ block, c }: { block: Extract<WikiBlock, { k: 'table' }>; c: Ctx }): JSX.Element {
  return (
    <Box sx={{ overflowX: 'auto', my: 1 }}>
      <Box component="table" sx={{ borderCollapse: 'collapse', fontSize: 12 }}>
        {block.caption !== undefined && (
          <Box component="caption" sx={{ textAlign: 'left', color: 'text.secondary', pb: 0.5 }}>
            <WikiRuns runs={block.caption} c={c} />
          </Box>
        )}
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, n) => (
                <Box key={n} component={cell.head === true ? 'th' : 'td'} sx={cell.head === true ? { ...CELL, fontWeight: 600, bgcolor: 'action.hover' } : CELL}>
                  <WikiRuns runs={cell.runs} c={c} />
                </Box>
              ))}
            </tr>
          ))}
        </tbody>
      </Box>
    </Box>
  )
}

const HEADING: Readonly<Record<number, { variant: 'subtitle1' | 'subtitle2' | 'body2'; component: 'h3' | 'h4' | 'h5' }>> = {
  1: { variant: 'subtitle1', component: 'h3' },
  2: { variant: 'subtitle1', component: 'h3' },
  3: { variant: 'subtitle2', component: 'h4' }
}

function HeadingView({ b, c }: { b: Extract<WikiBlock, { k: 'h' }>; c: Ctx }): JSX.Element {
  const h = HEADING[b.level] ?? { variant: 'body2', component: 'h5' }
  return (
    <Typography variant={h.variant} component={h.component} sx={{ fontWeight: 600, mt: 2, mb: 0.5, color: b.level >= 3 ? 'primary.light' : 'text.primary' }}>
      <WikiRuns runs={b.runs} c={c} />
    </Typography>
  )
}

function BlockView({ b, c }: { b: WikiBlock; c: Ctx }): JSX.Element {
  if (b.k === 'hr') return <Divider sx={{ my: 1.5 }} />
  if (b.k === 'list') return <ListView list={b.list} c={c} />
  if (b.k === 'table') return <TableView block={b} c={c} />
  if (b.k === 'factions') return <FactionsView rows={b.rows} c={c} />
  if (b.k === 'h') return <HeadingView b={b} c={c} />
  return (
    <HintedLine
      hint={b.hint}
      runs={b.runs}
      c={c}
      plain={(body) => (
        <Typography variant="body2" component="p" sx={{ my: 1, lineHeight: 'inherit' }}>
          {body}
        </Typography>
      )}
    />
  )
}

function Blocks({ blocks, c }: { blocks: readonly WikiBlock[]; c: Ctx }): JSX.Element {
  return (
    <>
      {blocks.map((b, n) => (
        <BlockView key={n} b={b} c={c} />
      ))}
    </>
  )
}

/** One top section: its heading as a fold button, its blocks below while open. */
function Section({ title, head, blocks, c, startOpen }: { title: string; head: Extract<WikiBlock, { k: 'h' }>; blocks: readonly WikiBlock[]; c: Ctx; startOpen: boolean }): JSX.Element {
  const [open, setOpen] = useState(startOpen)
  return (
    <Box component="section" data-testid="wiki-text-section" data-title={title} data-open={String(open)} sx={{ borderBottom: 1, borderColor: 'divider', pb: open ? 1 : 0 }}>
      <Box
        component="button"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="wiki-text-section-head"
        sx={{ display: 'flex', alignItems: 'center', gap: 0.5, width: '100%', bgcolor: 'transparent', border: 0, color: 'text.primary', font: 'inherit', textAlign: 'left', cursor: 'pointer', px: 0, py: 0.75, '&:hover': { color: 'primary.main' }, '&:focus-visible': { outline: '1px solid', outlineColor: 'primary.main' } }}
      >
        <ExpandMoreIcon fontSize="small" sx={{ color: 'text.secondary', transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform 120ms' }} />
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600, fontSize: 15 }}>
          <WikiRuns runs={head.runs} c={NO_CTX} />
        </Typography>
      </Box>
      {open && (
        <Box sx={{ pl: 0.5, '& > :first-of-type': { mt: 0 } }}>
          <Blocks blocks={blocks} c={c} />
        </Box>
      )}
    </Box>
  )
}

function Folded({ blocks, c, fold }: { blocks: readonly WikiBlock[]; c: Ctx; fold: (title: string) => boolean }): JSX.Element {
  const sections = wikiTextSections(blocks)
  return (
    <>
      {sections.map((s, n) =>
        s.head === undefined ? <Blocks key={`top:${String(n)}`} blocks={s.blocks} c={c} /> : <Section key={`${s.title}:${String(n)}`} title={s.title} head={s.head} blocks={s.blocks} c={c} startOpen={fold(s.title)} />
      )}
    </>
  )
}

/** The blocks, top to bottom, in body2 type (the app's reading size), at a comfortable line length. */
export const WikiTextView = memo(function WikiTextView({ blocks, renderLink, renderLoc, renderFaction, itemMark, fold, testId = 'wiki-text' }: WikiTextViewProps): JSX.Element {
  const c: Ctx = { renderLink, renderLoc, renderFaction, itemMark }
  return (
    <Box data-testid={testId} sx={{ typography: 'body2', lineHeight: 1.6, maxWidth: '78ch', overflowWrap: 'anywhere', '& > :first-of-type': { mt: 0 } }}>
      {fold === undefined ? <Blocks blocks={blocks} c={c} /> : <Folded blocks={blocks} c={c} fold={fold} />}
    </Box>
  )
})
