// quests/QuestPage.tsx — one quest: header (favorite star, name, chips, plan button, wiki link), the out-of-era
// note, Start here and Factions, Related zones and NPCs, What to do (QuestStepsSection, the step
// graph's seat), and the quiet foot: where the steps came from, the "AI enhanced" tag (plan D23), the
// attribution and "View on wiki". The wiki's own checklist lines are not shown (plan D24; owner,
// 2026-12-02: "i'm thining just a single link saysing View on Wiki for this section"): every quest
// with a checklist also has steps, which the graph and list already show.

import { questGoneMark } from '@shared/quests/questBrowse'
import type { JSX, ReactNode } from 'react'
import { Box, Button, Chip, Stack, Typography } from '@mui/material'
import type { QuestEntry } from '@shared/types'
import type { QuestDetail, QuestEvidence, QuestProgressState } from '@shared/quests/types'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { isEpicQuest, questClassesLabel, questLockLabel } from '@shared/quests/questBrowse'
import { CABILIS_TRIAL_LABEL, isCabilisTrial } from '@shared/quests/questTrials'
import { questStepsProvenance } from '@shared/quests/questPageView'
import { questSayLinesHeard } from '@shared/quests/questTalk'
import { questOutOfEra } from '@shared/questEra'
import { eraNow } from '@shared/eraScope'
import { useMetVersion } from '../../lib/useMetInLog'
import type { QuestTabData } from './questData'
import type { QuestLinks } from './questPlaces'
import { QuestFactionsCard, QuestNpcsCard, QuestZonesCard } from './QuestFactCards'
import { QuestFavoriteStar } from './QuestFavoriteStar'
import { QuestStartCard } from './QuestStartCard'
import { QuestStartOver } from './QuestStartOver'
import { QuestStepsSection } from './QuestStepsSection'
import { QuestViewOnWiki, QuestWikiDoors } from './questUi'

export interface QuestPageActions {
  loading: boolean
  addToPlan: (page: string) => void
  removeFromPlan: (page: string) => void
  startOver: (page: string) => void
  /** favorite the quest, or take it off favorites (the stored pin, shared/quests/questFavorites.ts) */
  togglePin: (page: string) => void
}

export interface QuestPageProps {
  quest: QuestEntry
  data: QuestTabData
  progress: QuestProgressState
  evidence: QuestEvidence
  links: QuestLinks
  /** plan and Start over doors; `loading` until main answers (the controls wait) */
  actions: QuestPageActions
  /** this page's own state, restored by Back / Forward (the graph's open nodes, view mode, group by zone) */
  pageState: Readonly<Record<string, unknown>>
  onPageState: (patch: Record<string, unknown>) => void
  /** the quest's graph, built in QuestsView (the node panel reads the same one) */
  graph?: QuestGraph
  onOpenNode: (key: string) => void
  setTick: (keys: readonly string[], value: boolean | null) => void
}

const GRID = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1fr) minmax(0,1fr)' }, alignItems: 'start', gap: 1.5, my: 1.5 }

function HeaderChips({ quest, epic, detail }: { quest: QuestEntry; epic: boolean; detail: QuestDetail | undefined }): JSX.Element {
  const classes = questClassesLabel(quest.classes)
  const gone = questGoneMark(detail)
  const chip = (label: string, gold = false): JSX.Element => (
    <Chip key={label} label={label} size="small" variant="outlined" color={gold ? 'primary' : 'default'} />
  )
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1 }}>
      {quest.eraTag !== undefined && chip(`${quest.eraTag} era`)}
      {chip(`Level ${quest.minLevel === undefined ? '?' : String(quest.minLevel)}`)}
      {chip(classes === '' ? 'Classes ?' : classes)}
      {quest.expReward === true && chip('Exp')}
      {quest.repeatable === true && chip('Repeatable')}
      {quest.coin !== undefined && chip(`Coin: ${quest.coin}`)}
      {epic && chip('Epic', true)}
      {isCabilisTrial(quest) && chip(CABILIS_TRIAL_LABEL, true)}
      {gone !== undefined && <Chip label={gone.label} size="small" variant="outlined" color="warning" title={gone.hover} data-testid="quests-not-in-game" />}
    </Stack>
  )
}

function Header({ quest, epic, inPlan, favorite, actions, detail, onOpenGuide }: { quest: QuestEntry; epic: boolean; inPlan: boolean; favorite: boolean; actions: QuestPageActions; detail: QuestDetail | undefined; onOpenGuide?: (() => void) | undefined }): JSX.Element {
  const onPlan = (): void => (inPlan ? actions.removeFromPlan(quest.page) : actions.addToPlan(quest.page))
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', mb: 1.25 }}>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <QuestFavoriteStar name={quest.name} on={favorite} busy={actions.loading} onToggle={() => actions.togglePin(quest.page)} testId="quests-favorite" size="header" />
          <Typography variant="h5" component="h1" data-testid="quests-title" sx={{ fontWeight: 700, minWidth: 0 }}>
            {quest.name}
          </Typography>
        </Stack>
        <HeaderChips quest={quest} epic={epic} detail={detail} />
      </Box>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <QuestStartOver name={quest.name} disabled={actions.loading} onConfirm={() => actions.startOver(quest.page)} />
        <Button variant="outlined" color={inPlan ? 'success' : 'inherit'} disabled={actions.loading} onClick={onPlan} data-testid="quests-plan-toggle">
          {actions.loading ? 'Loading your progress…' : inPlan ? '✓ In plan' : '＋ Add to plan'}
        </Button>
        <Typography variant="body2" component="span">
          <QuestWikiDoors onOpenGuide={onOpenGuide} wikiPage={quest.page} testId="quests" />
        </Typography>
      </Stack>
    </Stack>
  )
}

function Note({ children, tone = 'note' }: { children: ReactNode; tone?: 'note' | 'warn' }): JSX.Element {
  return (
    <Box sx={{ bgcolor: tone === 'warn' ? '#3a2a17' : 'background.paper', border: 1, borderColor: tone === 'warn' ? '#6b4a1f' : 'divider', borderLeft: 3, borderLeftColor: tone === 'warn' ? 'warning.main' : 'primary.main', borderRadius: 1.5, px: 1.5, py: 1, my: 1, fontSize: 13 }}>
      {children}
    </Box>
  )
}

/** The quiet foot (plan D23): where the steps came from, the "AI enhanced" tag with the page revision in
 *  its hover, the attribution and the wiki link. */
function PageFoot({ detail, page }: { detail: QuestDetail | undefined; page: string }): JSX.Element {
  const prov = questStepsProvenance(detail)
  return (
    <Typography variant="caption" component="div" data-testid="quests-foot" sx={{ color: 'text.secondary', mt: 2.5, pt: 1.25, borderTop: 1, borderColor: 'divider' }}>
      {prov.tag !== undefined && (
        <Box component="span" tabIndex={0} title={prov.tag.hover} aria-label={`${prov.tag.label}: ${prov.tag.hover}`} data-testid="quests-source-tag" sx={{ display: 'inline-block', border: 1, borderColor: 'divider', borderRadius: 2, px: 0.75, mr: 1, lineHeight: '16px', cursor: 'help' }}>
          {prov.tag.label}
        </Box>
      )}
      {prov.foot !== '' && <span data-testid="quests-source-foot">{prov.foot} </span>}
      Quest text from eqlwiki, CC BY-SA 4.0
      <QuestViewOnWiki page={page} lead testId="quests-view-wiki" />
      . Zone levels are the typical band of the zone&apos;s mobs.
    </Typography>
  )
}

/** Why a quest out of era is still shown, in a few words. */
function eraNoteText(quest: QuestEntry): string {
  const lock = questLockLabel(quest.eraTag, eraNow())
  return lock === 'Out of era' ? 'Out of era on this server, per your Expansions settings.' : `Out of era: opens with its expansion on ${lock}.`
}

export function QuestPage(props: QuestPageProps): JSX.Element {
  const { quest, data, progress, evidence, links, actions } = props
  useMetVersion()
  const detail = data.details[quest.page]
  const epic = isEpicQuest(quest, detail)
  return (
    <Box data-testid="quests-page" data-page={quest.page}>
      <Header quest={quest} epic={epic} inPlan={progress.plan.includes(quest.page)} favorite={progress.pins.includes(quest.page)} actions={actions} detail={detail} onOpenGuide={links.onOpenGuide === undefined ? undefined : () => links.onOpenGuide?.(quest.page)} />
      {questOutOfEra(quest) && <Note>{eraNoteText(quest)}</Note>}
      {detail?.unsolved === true && <Note tone="warn">The wiki marks this quest unsolved: steps may be missing.</Note>}
      {/* Start here on the left; the three folding panels stacked on the right, so folded they sit as
          three short headers beside it rather than leaving a gap (one column on a narrow window). */}
      <Box sx={GRID}>
        <QuestStartCard quest={quest} detail={detail} data={data} links={links} heard={questSayLinesHeard(detail?.sayLines, evidence.talks, progress.since?.[quest.page] ?? 0, evidence.hails)} />
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, minWidth: 0 }}>
          <QuestFactionsCard quests={[quest]} details={data.details} {...(props.graph === undefined ? {} : { graph: props.graph })} onOpenQuest={links.onOpenQuest} />
          <QuestZonesCard quest={quest} detail={detail} links={links} />
          <QuestNpcsCard quest={quest} detail={detail} data={data} links={links} />
        </Box>
      </Box>
      <QuestStepsSection
        quest={quest}
        detail={detail}
        data={data}
        progress={progress}
        evidence={evidence}
        onOpenItem={links.onOpenItem}
        onOpenNpc={links.onOpenNpc}
        onOpenZone={links.onOpenZone}
        onOpenQuest={links.onOpenQuest}
        pageState={props.pageState}
        onPageState={props.onPageState}
        onOpenNode={props.onOpenNode}
        setTick={props.setTick}
        {...(props.graph === undefined ? {} : { graph: props.graph })}
      />
      <PageFoot detail={detail} page={quest.page} />
    </Box>
  )
}
