// quests/QuestStartCard.tsx — "Start here": the zone (level band, Map link), the giver (level, loc
// in /loc order), what to say (click copies `/say ...`; a ✓ once the NPC's answer is in your log,
// quests/questTalk.ts, owner 2026-12-06), the words the NPC reacts to, the rewards.

import { type JSX, type ReactNode, useState } from 'react'
import { Box, Typography } from '@mui/material'
import type { QuestEntry } from '@shared/types'
import type { QuestDetail, QuestSayLine } from '@shared/quests/types'
import type { NpcTalkRow } from '@shared/npcTalk'
import { capList, questStart } from '@shared/quests/questPageView'
import { questSayCommand, questSayTip } from '@shared/quests/questSay'
import { copyText } from '../../lib/clipboard'
import { CopyLoc } from '../../components/CopyLoc'
import { questLocNumbers } from '@shared/quests/questPageView'
import type { QuestTabData } from './questData'
import { zoneBandFor, zoneShortFor, type QuestLinks } from './questPlaces'
import { bandText, NameLink, QuestCard, QuestItemButton, ZoneNameLink } from './questUi'

const dim = { color: 'text.secondary', fontSize: 12 }

/** Say lines and keywords shown before "+N more"; rewards likewise. */
const START_CAP = 6
const REWARD_CAP = 8

function Term({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <>
      <Typography component="dt" variant="body2" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0 }}>
        {children}
      </Typography>
    </>
  )
}

/** One say line as a monospace chip; a click copies the game command. `heard`: the NPC's answer the log shows (a ✓). */
export function SayChip({ line, heard }: { line: QuestSayLine; heard?: Pick<NpcTalkRow, 'npc' | 'ts'> & Partial<Pick<NpcTalkRow, 'text'>> | undefined }): JSX.Element {
  const [copied, setCopied] = useState(false)
  const copy = (): void => {
    void copyText(questSayCommand(line.say)).then((ok) => {
      if (!ok) return
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  // a hail the NPC answered in an emote is only the player's hail (questTalk.ts, owner 2026-12-08): its text is ''
  const did = heard?.text === '' ? `you hailed ${heard.npc}` : `${heard?.npc ?? ''} answered you`
  const said = heard === undefined ? '' : `Done: ${did} on ${new Date(heard.ts).toLocaleString()} (seen in your log). `
  return (
    <Box
      component="button"
      type="button"
      onClick={copy}
      data-testid="quests-say"
      data-heard={heard === undefined ? undefined : 'true'}
      title={`${said}Click to copy ${questSayCommand(line.say)}. ${questSayTip(line.npc)}.${line.reply ? ` · Reply: ${line.reply}` : ''}`}
      sx={{ display: 'inline-block', bgcolor: 'background.default', color: 'text.primary', border: 1, borderColor: copied || heard !== undefined ? 'success.main' : 'divider', borderRadius: 1.5, px: 1, py: 0.25, mr: 0.5, my: 0.25, fontSize: 13, fontFamily: 'Consolas, "Cascadia Mono", monospace', cursor: 'pointer' }}
    >
      {copied ? '✓ copied' : (
        <>
          {heard !== undefined && (
            <Box component="span" sx={{ color: 'success.main', mr: 0.5 }}>
              ✓
            </Box>
          )}
          {line.say}
        </>
      )}
    </Box>
  )
}

/** "+N more" that expands a capped list in place. */
function MoreButton({ more, onClick }: { more: number; onClick: () => void }): JSX.Element | null {
  if (more === 0) return null
  return (
    <Box component="button" type="button" onClick={onClick} data-testid="quests-more" sx={{ bgcolor: 'transparent', border: 0, p: 0, ml: 0.5, cursor: 'pointer', color: 'secondary.main', font: 'inherit', fontSize: 12, '&:hover': { textDecoration: 'underline' } }}>
      +{more} more
    </Box>
  )
}

function SayLines({ detail, heard }: { detail: QuestDetail | undefined; heard: readonly (NpcTalkRow | undefined)[] }): JSX.Element {
  const [allSay, setAllSay] = useState(false)
  const [allKeys, setAllKeys] = useState(false)
  const lines = capList(detail?.sayLines ?? [], START_CAP, allSay)
  const keywords = capList(detail?.keywords ?? [], START_CAP, allKeys)
  if (lines.shown.length === 0 && keywords.shown.length === 0) return <Box component="span" sx={dim}>The page lists no say lines.</Box>
  return (
    <>
      {lines.shown.map((l, i) => (
        <SayChip key={`${l.say}:${String(i)}`} line={l} heard={heard[i]} />
      ))}
      <MoreButton more={lines.more} onClick={() => setAllSay(true)} />
      {keywords.shown.length > 0 && (
        <Box sx={dim} data-testid="quests-keywords">
          The NPC reacts to: {keywords.shown.map((k) => `[${k}]`).join(' ')}
          <MoreButton more={keywords.more} onClick={() => setAllKeys(true)} />
        </Box>
      )}
    </>
  )
}

function Rewards({ quest, data, links }: { quest: QuestEntry; data: QuestTabData; links: QuestLinks }): JSX.Element {
  const [all, setAll] = useState(false)
  const rewards = capList(quest.rewards ?? [], REWARD_CAP, all)
  if (rewards.shown.length === 0) return <Box component="span" sx={dim}>The page lists no reward item.</Box>
  return (
    <>
      {rewards.shown.map((r) => (
        <Box key={r.name}>
          <QuestItemButton name={r.name} info={data.items[r.name]} onOpen={links.onOpenItem} />
        </Box>
      ))}
      <MoreButton more={rewards.more} onClick={() => setAll(true)} />
    </>
  )
}

/** `heard`: each say line's newest answer from its NPC in the log since the quest's Start over (questTalk.ts `questSayLinesHeard`). */
export function QuestStartCard({ quest, detail, data, links, heard = [] }: { quest: QuestEntry; detail: QuestDetail | undefined; data: QuestTabData; links: QuestLinks; heard?: readonly (NpcTalkRow | undefined)[] }): JSX.Element {
  const start = questStart(quest, detail, data.npcs)
  const band = bandText(zoneBandFor(start.zone))
  const canMap = links.onOpenMap !== undefined && zoneShortFor(start.zone) !== null
  return (
    <QuestCard title="Start here" testId="quests-start">
      <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0,1fr)', gap: '4px 12px', m: 0 }}>
        <Term label="Zone">
          {start.zone === undefined ? <Box component="span" sx={dim}>Not stated</Box> : <ZoneNameLink zone={start.zone} onOpen={() => links.onOpenZone(start.zone ?? '')} />}
          {band !== '' && <Box component="span" sx={{ ...dim, ml: 0.75 }}>{band}</Box>}
          {canMap && (
            <Box component="span" sx={{ ml: 0.75, fontSize: 12 }}>
              <NameLink text="Map" onOpen={() => links.onOpenMap?.(start.zone ?? '')} />
            </Box>
          )}
        </Term>
        <Term label="Giver">
          {start.givers.length === 0 ? <Box component="span" sx={dim}>Not stated</Box> : start.givers.map((g, i) => (
            <Box component="span" key={g}>
              {i > 0 && ', '}
              <NameLink text={g} onOpen={() => links.onOpenNpc(g)} />
            </Box>
          ))}
          {start.giverLevel !== undefined && <Box component="span" sx={{ ...dim, ml: 0.75 }}>L{start.giverLevel}</Box>}
          {start.loc !== undefined && start.at !== undefined && (
            <Box component="span" sx={{ ...dim, ml: 0.75 }}>
              loc{' '}
              <CopyLoc loc={questLocNumbers(start.at)} {...(start.givers[0] === undefined ? {} : { mob: start.givers[0] })} {...(start.zone === undefined ? {} : { zone: start.zone })} testId="quests-start-loc">
                {start.loc}
              </CopyLoc>
            </Box>
          )}
        </Term>
        <Term label="Say">
          <SayLines detail={detail} heard={heard} />
        </Term>
        <Term label="Rewards">
          <Rewards quest={quest} data={data} links={links} />
        </Term>
      </Box>
    </QuestCard>
  )
}
