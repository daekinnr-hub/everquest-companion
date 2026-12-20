// tradeskills/MaterialWhere.tsx — what the player's log and the recipe guide add to a material's
// line on the picked recipe: where it was last bought and for how much (the log's purchase lines),
// the merchant, zone and loc the guide gives for it, and the count held when the log's depot line
// is newer than the inventory dump.
//
// Guide text is another player's: it is drawn as plain text. A merchant or a zone becomes a link
// only when the app's own tables hold that name (tradeskillLinks.tsx). The loc is a click that
// copies its /waypoint (components/CopyLoc.tsx; owner, 2026-12-03); a
// merchant the Maps tab pins gets "Show on map" after its line (`MerchantMapLink`), which opens
// the map on the mob's own pin, never on the guide's numbers. The leveling guide's "Where to obtain
// mats:" notes for the material follow as guide tips (`GuideTipLines`, owner 2026-11-28): beside
// the wiki's drops and forage, never in their place; the chip's title names the guide.
//
// Where to BUY it is its own column since 2026-12-07 (MaterialBuy.tsx; owner: "can we split this out
// a bit, it's overwhelming", picking "Separate Buy column"): the log's last purchase and the guide's
// merchant are drawn there, in its hover, with the wiki's merchants. A guide line that names no
// merchant ("Farmed", a zone and loc) is a source note and stays in the Where cell (`guideSells`).

import { Fragment, type JSX } from 'react'
import { Box, Chip, Typography } from '@mui/material'
import { dumpHeld, type BookIngredient } from '@shared/tradeskillBook'
import { GUIDE_TIP, guideTipTitle, locatedSource, tipsFor, type GuideMaterialLine, type GuideSource } from '@shared/tradeskillGuide'
import { depotTip, haveNow } from '@shared/tradeskillHistory'
import { lastPaid, ppText } from '@shared/tradeskillMoney'
import { needQty } from '@shared/tradeskillPicked'
import { CopyLoc } from '../../components/CopyLoc'
import { locFromText } from '../../components/locFromText'
import { formatDate, formatDateTime } from '../../lib/formatDate'
import { Tooltip } from '../../lib/Tooltip'
import { useFacts } from './benchFacts'
import { MerchantLink, MerchantMapLink, ZoneLink } from './tradeskillLinks'
import { WhereTip } from '../inventory/WhereTip'

const CHIP_SX = { height: 16, fontSize: 10, mr: 0.5 } as const

/** The height of a material line's first line on the picked recipe: the item icon and one line of text. */
export const MATERIAL_LINE = 24

const LOG_TIP = 'From your own log.'
const WIKI_TIP = "From the item's own wiki page (its Sold by list)."

/** Which source a line came from: the player's log, the item's wiki page, or a community guide. A span, since it sits inside a line's Typography (a p or span), where a div is invalid HTML. */
export function SourceChip({ kind }: { kind: 'log' | 'wiki' | 'guide' }): JSX.Element {
  if (kind === 'log') {
    return (
      <Tooltip title={LOG_TIP}>
        <Chip component="span" size="small" variant="outlined" color="success" label="your log" sx={CHIP_SX} data-testid="tradeskill-source-log" />
      </Tooltip>
    )
  }
  if (kind === 'wiki') {
    return (
      <Tooltip title={WIKI_TIP}>
        <Chip component="span" size="small" variant="outlined" label="wiki" sx={CHIP_SX} data-testid="tradeskill-source-wiki" />
      </Tooltip>
    )
  }
  return (
    <Tooltip title={GUIDE_TIP}>
      <Chip component="span" size="small" variant="outlined" label="guide" sx={CHIP_SX} data-testid="tradeskill-source-guide" />
    </Tooltip>
  )
}

/** The chip that marks a line as a player's tip from the leveling guide; its title names the guide. A span: it sits inside a Typography. */
export function GuideTipChip(): JSX.Element {
  return (
    <Tooltip title={guideTipTitle()}>
      <Chip component="span" size="small" variant="outlined" color="info" label="guide tip" sx={CHIP_SX} data-testid="tradeskill-guide-tip-chip" />
    </Tooltip>
  )
}

/** The leveling guide's tips for a material, by its item key, each where the guide says to go. Nothing when it names the material in no tip. */
export function GuideTipLines({ itemKey }: { itemKey: string }): JSX.Element | null {
  const tips = tipsFor(useFacts().guides, itemKey)
  if (tips.length === 0) return null
  return (
    <>
      {tips.map((tip, i) => (
        <Typography key={`${String(i)}:${tip.text}`} variant="caption" sx={{ color: 'text.secondary', display: 'block' }} data-testid="tradeskill-material-tip">
          <GuideTipChip />
          {tip.where}
        </Typography>
      ))}
    </>
  )
}

/** Where the player last bought the material, and what one cost there. Nothing when the log shows no purchase. */
export function PaidLine({ ingredient }: { ingredient: BookIngredient }): JSX.Element | null {
  const paid = lastPaid(useFacts().craft, ingredient.key)
  if (paid === null) return null
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }} data-testid="tradeskill-material-paid">
      <SourceChip kind="log" />
      Last bought for {ppText(paid.unit)} each from <MerchantLink name={paid.merchant} zone={paid.zone} />
      {paid.zone !== undefined && (
        <>
          {' in '}
          <ZoneLink zone={paid.zone} />
        </>
      )}
      {` on ${formatDate(paid.ts)}`}
      <MerchantMapLink name={paid.merchant} zone={paid.zone} />
    </Typography>
  )
}

/** The guide's loc: a click copies its /waypoint when it reads as one (owner, 2026-12-03), else the guide's words. */
function GuideLoc({ text, who, zone }: { text: string; who?: string | undefined; zone?: string | undefined }): JSX.Element {
  const loc = locFromText(text)
  return loc === null ? <>loc {text}</> : <>loc <CopyLoc loc={loc} mob={who} zone={zone} /></>
}

/** A guide's source for a material as words: merchant, what the guide wrote, zone, loc, remarks. */
function SourceWords({ source }: { source: GuideSource }): JSX.Element {
  const parts: { id: string; node: JSX.Element }[] = []
  if (source.merchant !== undefined) parts.push({ id: 'merchant', node: <MerchantLink name={source.merchant} zone={source.zone} /> })
  if (source.sourceText !== undefined) parts.push({ id: 'text', node: <>{source.sourceText}</> })
  if (source.zone !== undefined) parts.push({ id: 'zone', node: <ZoneLink zone={source.zone} /> })
  if (source.loc !== undefined) parts.push({ id: 'loc', node: <GuideLoc text={source.loc} who={source.merchant} zone={source.zone} /> })
  for (const [i, note] of source.notes.entries()) parts.push({ id: `note${String(i)}`, node: <>{note}</> })
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={part.id}>
          {i > 0 && ', '}
          {part.node}
        </Fragment>
      ))}
    </>
  )
}

/** The guide's line for a material: `own`, the guide's line for this very recipe, else the guide's merchant for the item; null when it has neither. */
export function useGuideSource(key: string, own?: GuideMaterialLine): GuideSource | null {
  const { guides } = useFacts()
  return own?.source ?? locatedSource(guides, key)
}

/** A guide line that names a merchant: drawn under Buy at. One that names none ("Farmed", a zone and loc) is a source note, under Where. */
export function guideSells(source: GuideSource | null): source is GuideSource {
  return source?.merchant !== undefined
}

/** The recipe guide's merchant, zone and loc for a material. */
export function GuideSourceLine({ source }: { source: GuideSource }): JSX.Element {
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }} data-testid="tradeskill-material-guide">
      <SourceChip kind="guide" />
      <SourceWords source={source} />
      {source.merchant !== undefined && <MerchantMapLink name={source.merchant} zone={source.zone} />}
    </Typography>
  )
}

/**
 * The Have cell: the inventory dump's count, or the log's depot count when that line is newer
 * than the dump, marked and dated. Blank when neither has said what is held. `line` is the
 * height of the row's first line, where the row sets one (the picked recipe's grid).
 */
export function Have({ ingredient, line }: { ingredient: BookIngredient; line?: number }): JSX.Element {
  const { held, craft } = useFacts()
  const dump = dumpHeld(held.index, ingredient.name, held.dumpedAt)
  const have = haveNow(dump, craft.depot.get(ingredient.key))
  if (have === null) return <span />
  const enough = have.count >= needQty(ingredient)
  return (
    <Box sx={{ textAlign: 'right' }}>
      {/* where the copies are (owner, 2026-12-07: "can we say on hover where they are please?") */}
      <WhereTip name={ingredient.name}>
        <Typography
          variant="body2"
          align="right"
          sx={{ color: enough ? 'success.main' : 'text.secondary', lineHeight: line === undefined ? undefined : `${String(line)}px` }}
          data-testid="tradeskill-material-have"
        >
          {have.count}
        </Typography>
      </WhereTip>
      {have.source === 'depot' && have.ts !== null && (
        <Tooltip title={depotTip(formatDateTime(have.ts), held.dumpedAt === null ? '' : formatDate(held.dumpedAt))}>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.1 }} data-testid="tradeskill-material-have-log">
            log
          </Typography>
        </Tooltip>
      )}
    </Box>
  )
}
