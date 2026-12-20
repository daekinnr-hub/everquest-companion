// loot/itemPage/ItemUses.tsx — WHAT IT IS FOR: the quests that take or give the item beside the recipes that use it,
// the first five of each (owner, 2026-12-16: "tradeskills or quests top 5 links"), then "Show all N"; a quest that is
// not in the game yet goes last and says when it comes. Under them: the zone key it is a piece of, the race, class or
// deity it unlocks, and how it is made. Draws the lookup's record, nothing of the log.

import { Fragment, type JSX, type ReactNode } from 'react'
import { Box, Link, Stack, Typography } from '@mui/material'
import type { ItemKnowledge, ItemQuestUse, ItemRecipeUse } from '@shared/types'
import { craftedByLabel, craftedByParts } from '@shared/itemKnowledge'
import { countOf, itemQuests } from '@shared/itemPage'
import { opensInQuestsTab } from '@shared/questCatalogUses'
import { tradeskillOf } from '@shared/tradeskills'
import { questWikiUrl } from '@shared/wiki'
import { keyPiecesOf } from '@shared/zoneKeys'
import { ShowAllButton } from '../../../components/ShowAllButton'
import { CellLink } from '../../../lib/CellLink'
import { questUseOutcomes } from '../../../lib/itemKnowledgeView'
import { KeyPieceLines } from '../../../lib/KeyPieceLine'
import { useQuestPageLink } from '../../../lib/questPageLink'
import { useTradeskillLink } from '../../../lib/tradeskillLink'
import UnlockChips from '../../unlocks/UnlockChips'
import { itemUnlockPaths } from '../../unlocks/unlockJoins'
import type { ItemView, SetItemView } from './itemView'
import { GiverNames, ItemLink, ItemPanel, LaterChip, Nothing, ROW_SX, SUB_SX, ZoneName, type ItemPageDoors } from './parts'

/** Quests and recipes shown before "Show all N" (the owner's five). */
const USES_SHOWN = 5

interface UsesProps {
  data: ItemKnowledge
  view: ItemView
  setView: SetItemView
  doors: ItemPageDoors
}

/** Opens a quest in the app: the Plane of Sky tab for a Sky quest, the Quests tab for a catalog one; undefined for neither. */
function useQuestDoor(use: ItemQuestUse, doors: ItemPageDoors): (() => void) | undefined {
  const openPage = useQuestPageLink()
  const { poskyKey } = use
  const { onOpenQuest } = doors
  if (poskyKey !== undefined && onOpenQuest !== undefined) return () => { onOpenQuest(poskyKey) }
  return opensInQuestsTab(use) && openPage !== null ? () => { openPage(use.page ?? use.quest) } : undefined
}

/** The quest's name, opening it in the app with a ↗ beside it for the wiki; its wiki page when the app has none. */
function QuestName({ use, doors }: { use: ItemQuestUse; doors: ItemPageDoors }): JSX.Element {
  const open = useQuestDoor(use, doors)
  const href = questWikiUrl(use)
  const wiki = (text: string, sx: object): JSX.Element | null =>
    href === undefined ? null : (
      <Link href={href} target="_blank" rel="noreferrer" title="Open on eqlwiki.com" aria-label={`${use.quest} on the wiki`} color="inherit" sx={sx}>
        {text}
      </Link>
    )
  if (open === undefined) return wiki(use.quest, { textDecoration: 'underline dotted', textUnderlineOffset: 2 }) ?? <>{use.quest}</>
  return (
    <>
      <CellLink text={use.quest} onOpen={open} />
      {wiki('↗', { textDecoration: 'none', color: 'text.secondary', px: 0.75 })}
    </>
  )
}

const ROLE_WORDS = { required: 'turn it in', reward: 'gives you this' } as const

/** "turn it in: Kargek Redblade · East Freeport", the parts nobody stated left out. */
function QuestWhere({ use, doors }: { use: ItemQuestUse; doors: ItemPageDoors }): JSX.Element | null {
  const where: ReactNode[] = []
  if (use.giver) where.push(<GiverNames key="giver" givers={use.giver} doors={doors} />)
  if (use.zone) where.push(<ZoneName key="zone" zone={use.zone} doors={doors} />)
  const role = use.role === undefined ? '' : ROLE_WORDS[use.role]
  if (role === '' && where.length === 0) return null
  return (
    <Typography variant="caption" sx={SUB_SX}>
      {role}
      {role !== '' && where.length > 0 && ': '}
      {where.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          {part}
        </Fragment>
      ))}
    </Typography>
  )
}

function QuestRow({ use, later, doors }: { use: ItemQuestUse; later?: string | undefined; doors: ItemPageDoors }): JSX.Element {
  const outcomes = questUseOutcomes(use)
  return (
    <Box sx={ROW_SX} data-testid="loot-quest-use">
      <Typography variant="body2" component="div">
        <QuestName use={use} doors={doors} />
        <LaterChip later={later} title={use.eraTag === undefined ? undefined : `Not in the game yet: its wiki page is marked ${use.eraTag}.`} />
      </Typography>
      <QuestWhere use={use} doors={doors} />
      {outcomes.length > 0 && (
        <Typography variant="caption" component="div" sx={SUB_SX} data-testid="loot-quest-reward">
          {'→ '}
          {outcomes.map((name, i) => (
            <Fragment key={name}>
              {i > 0 && ', '}
              <ItemLink name={name} doors={doors} />
            </Fragment>
          ))}
        </Typography>
      )}
    </Box>
  )
}

/** One recipe that uses the item: what it makes opens that item, its tradeskill opens the workbench on the recipe. */
function RecipeRow({ use, doors }: { use: ItemRecipeUse; doors: ItemPageDoors }): JSX.Element {
  const open = useTradeskillLink()
  const tradeskill = tradeskillOf(use.tradeskill)
  const linked = open !== null && tradeskill !== undefined
  const how = [use.tradeskill, use.trivial].filter((s) => s !== undefined).join(' ')
  return (
    <Stack direction="row" spacing={1.25} sx={{ ...ROW_SX, justifyContent: 'space-between', alignItems: 'baseline' }} data-testid="loot-recipe-use">
      <Typography variant="body2" component="div" sx={{ minWidth: 0 }}>
        <ItemLink name={use.recipe} doors={doors} />
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }} title={linked ? `Open this recipe in ${tradeskill}` : undefined}>
        {linked ? <CellLink text={how} onOpen={() => { open({ tradeskill, item: use.recipe }) }} /> : how}
      </Typography>
    </Stack>
  )
}

const HEAD_SX = { color: 'text.secondary', fontWeight: 600, display: 'block' } as const

function Quests({ data, view, setView, doors }: UsesProps): JSX.Element | null {
  const quests = itemQuests(data.questUses)
  if (quests.length === 0) return null
  return (
    <Box sx={{ minWidth: 0 }} data-testid="item-quests">
      <Typography variant="caption" sx={HEAD_SX}>{countOf(quests.length, 'quest')}</Typography>
      {(view.quests ? quests : quests.slice(0, USES_SHOWN)).map(({ use, later }) => (
        <QuestRow key={`${use.source}:${use.page ?? ''}:${use.quest}:${use.role ?? ''}`} use={use} later={later} doors={doors} />
      ))}
      <ShowAllButton all={view.quests} total={quests.length} cap={USES_SHOWN} noun="quests" less="Show fewer" testId="item-quests-all" onToggle={() => { setView({ quests: !view.quests }) }} />
    </Box>
  )
}

function Recipes({ data, view, setView, doors }: UsesProps): JSX.Element | null {
  const recipes = data.recipes ?? []
  if (recipes.length === 0) return null
  return (
    <Box sx={{ minWidth: 0 }} data-testid="item-recipes">
      <Typography variant="caption" sx={HEAD_SX}>{countOf(recipes.length, 'recipe')}</Typography>
      {(view.recipes ? recipes : recipes.slice(0, USES_SHOWN)).map((use) => (
        <RecipeRow key={`${use.tradeskill ?? ''}:${use.recipe}`} use={use} doors={doors} />
      ))}
      <ShowAllButton all={view.recipes} total={recipes.length} cap={USES_SHOWN} noun="recipes" less="Show fewer" testId="item-recipes-all" onToggle={() => { setView({ recipes: !view.recipes }) }} />
    </Box>
  )
}

/**
 * How the item is made: each way that names a tradeskill opens its workbench with this item's recipe picked, then "Plan
 * this item" opens Make an item on it (owner, 2026-11-20: "item page should link back to how to plan page").
 */
function Crafted({ data }: { data: ItemKnowledge }): JSX.Element | null {
  const open = useTradeskillLink()
  const crafted = craftedByLabel(data)
  if (!crafted) return null
  const parts = open === null ? [] : craftedByParts(data)
  const planOn = parts.find((part) => part.tradeskill !== undefined)?.tradeskill
  return (
    <Typography variant="body2" data-testid="loot-crafted">
      <Box component="span" sx={{ color: 'text.secondary' }}>{'Crafted: '}</Box>
      {parts.length === 0 && crafted}
      {parts.map(({ label, tradeskill }, i) => (
        <Fragment key={`${String(i)}:${label}`}>
          {i > 0 && ' · '}
          {open === null || tradeskill === undefined ? label : <CellLink text={label} onOpen={() => { open({ tradeskill, item: data.name }) }} />}
        </Fragment>
      ))}
      {open !== null && planOn !== undefined && (
        <span data-testid="loot-crafted-plan">
          {' · '}
          <CellLink text="Plan this item" onOpen={() => { open({ tradeskill: planOn, item: data.name, plan: true }) }} />
        </span>
      )}
    </Typography>
  )
}

/** Why both lists are empty, in the words that are true of this item. */
function noUse(data: ItemKnowledge): string {
  if (data.quest) return 'The wiki marks it as a quest item and names no quest for it.'
  return data.page === undefined ? 'Not known: the wiki has no page for this item.' : 'No quest or recipe the wiki knows of.'
}

/** The quests beside the recipes; one of the two alone takes the width. */
function Lists(props: UsesProps): JSX.Element | null {
  const quests = props.data.questUses.length > 0
  const recipes = (props.data.recipes ?? []).length > 0
  if (!quests && !recipes) return null
  const sideBySide = quests && recipes ? { '@container item (min-width: 560px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } } : {}
  return (
    <Box sx={{ display: 'grid', columnGap: 3, rowGap: 1, gridTemplateColumns: 'minmax(0, 1fr)', ...sideBySide }}>
      <Quests {...props} />
      <Recipes {...props} />
    </Box>
  )
}

export function ItemUses(props: UsesProps): JSX.Element {
  const { data, doors } = props
  const used = data.questUses.length + (data.recipes ?? []).length > 0
  const unlocks = itemUnlockPaths(data.name, data.questUses)
  // Words where the page's recipe list is no list; with a list they say nothing more.
  const note = (data.recipes ?? []).length > 0 ? '' : (data.recipesNote ?? '')
  const keyed = keyPiecesOf(data.name).length > 0
  return (
    <ItemPanel title="What it is for" testId="item-uses">
      <Stack spacing={1}>
        {keyed && <KeyPieceLines item={data.name} fontSize={14} keyName={(k) => <ItemLink name={k} doors={doors} />} />}
        <Lists {...props} />
        {!used && !keyed && note === '' && unlocks.length === 0 && <Nothing>{noUse(data)}</Nothing>}
        {note !== '' && <Typography variant="body2">Used in: {note}</Typography>}
        {unlocks.length > 0 && (
          <Box data-testid="loot-unlocks">
            <UnlockChips paths={unlocks} />
          </Box>
        )}
        <Crafted data={data} />
        {data.offline && <Nothing>The wiki could not be reached: this is what the app already knew.</Nothing>}
      </Stack>
    </ItemPanel>
  )
}
