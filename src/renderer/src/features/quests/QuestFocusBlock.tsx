// quests/QuestFocusBlock.tsx — the step panel's first block (owner, 2026-12-03, on Blessing of Nobility: "i
// need also a quick way to know what's the INPUT and OUTPUT here. TURN IN and REWARD. so much here it's
// hard to focus on what i need to do"): what the step takes, each with have / need and a tick, what it
// gives, where to go (with the copyable spot when the data has one), one status line (Ready, or the first
// thing it lacks), the spawn lines ("Spawn first: …" / "Spawns: Miragul", questSpawn.ts), and the step's
// danger, which is never folded away. Then the page's cautions as quiet secondary text (owner, 2026-12-04: "we
// should show information to the person so that they can make educated decisions"): the step's note and the
// losses on a faction the plan needs; and on a step a faction gate holds back, "How to raise" it, folded
// (QuestRaiseFold.tsx). The words are shared/quests/questFocus.ts; this file only draws them. The Done switch
// sits at its top right (`done`).

import type { JSX, ReactNode } from 'react'
import { Box, Typography } from '@mui/material'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questFocus, type QuestFocus, type QuestFocusInput, type QuestFocusTone } from '@shared/quests/questFocus'
import { questItemCardName, questItemShownName } from '@shared/quests/questItemCard'
import { formatQuestLoc } from '@shared/quests/questPageView'
import { questNodeWay } from '@shared/quests/questWay'
import { CopyLoc } from '../../components/CopyLoc'
import type { QuestTabData } from './questData'
import type { QuestLinks } from './questPlaces'
import { ItemIcon } from '../../lib/ItemIcon'
import { QuestItemCard } from './QuestItemText'
import { QuestMarkIcon } from './QuestMarkIcons'
import { QuestRaiseFold } from './QuestRaiseFold'
import { useQuestMarkColors } from './questMarkColors'
import { QuestAwayTag } from './QuestAwayTag'
import { questZoneList } from '@shared/quests/questZoneWords'
import { questWarnLines } from '@shared/quests/questPageWarns'
import { questTakesLines } from '@shared/quests/questWaitTime'
import { NameLink, QuestWikiLink, ZoneNameLinks } from './questUi'

const dim = { color: 'text.secondary' }
const LABEL = { ...dim, fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase' } as const

const TONE: Record<QuestFocusTone, { color: string; mark: string }> = {
  done: { color: 'success.main', mark: '✓' },
  ready: { color: 'success.light', mark: '●' },
  // every input held, one not on you: "Get from bank first", yellow like the input's "In bank" (owner 2026-12-08:
  // "make it like YELLOW with IN bank or something"); a missing input reads in the error colour, so the two differ
  fetch: { color: 'warning.main', mark: '▲' },
  blocked: { color: 'error.light', mark: '✕' },
  unknown: { color: 'text.secondary', mark: '?' }
}

/** An item's name: its card on hover, a click opens it in the side panel. */
function ItemName({ item, data, links }: { item: string; data: QuestTabData; links: QuestLinks }): JSX.Element {
  return (
    <>
      <ItemIcon name={questItemCardName(item, data.items[item])} size={20} inline sx={{ mr: 0.5 }} />
      <QuestItemCard item={item} info={data.items[item]}>
        <Box
          component="span"
          role="button"
          tabIndex={0}
          data-testid="quest-focus-item"
          onClick={() => links.onOpenItem(item)}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              links.onOpenItem(item)
            }
          }}
          sx={{ cursor: 'pointer', '&:hover, &:focus-visible': { textDecoration: 'underline' }, outline: 'none' }}
        >
          {questItemShownName(item, data.items[item])}
        </Box>
      </QuestItemCard>
    </>
  )
}

/** An input's mark: a green tick on you, a yellow ▲ held but not on you (owner 2026-12-08), a ring not held. */
function InputMark({ i }: { i: QuestFocusInput }): JSX.Element {
  const [mark, color, label] = !i.done ? ['○', 'text.disabled', 'not yet'] : i.away !== undefined ? ['▲', 'warning.main', 'not on you'] : ['✓', 'success.main', 'in hand']
  return (
    <Box component="span" aria-label={label} sx={{ width: 14, flex: 'none', color }}>
      {mark}
    </Box>
  )
}

/** One input: a tick (in hand) or a ring on a step that hands things over, the name large with its quiet
 *  wiki ↗ (the old "Hand over" list's door), its have / need, and where an unmet one comes from ("from:
 *  Zimel's Blades"). */
function InputRow({ i, ticked, b }: { i: QuestFocusInput; ticked: boolean; b: Pick<FocusProps, 'data' | 'links'> }): JSX.Element {
  const shown = i.item === undefined ? i.name : <ItemName item={i.item} data={b.data} links={b.links} />
  return (
    <Box data-testid="quest-focus-input" data-done={i.done ? 'true' : undefined} sx={{ display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
      {ticked && <InputMark i={i} />}
      <Box sx={{ minWidth: 0 }}>
        <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
          {shown}
          {i.count !== undefined && ` ×${String(i.count)}`}
        </Box>
        {i.item !== undefined && <QuestWikiLink page={questItemCardName(i.item, b.data.items[i.item])} what={i.item} />}
        {i.tally !== undefined && <Box component="span" sx={{ ...dim, fontSize: 12, ml: 0.75 }}>{i.tally}</Box>}
        {i.away !== undefined && <QuestAwayTag away={i.away} />}
        {i.from !== undefined && (
          <Box data-testid="quest-focus-from" sx={{ ...dim, fontSize: 12 }}>
            {`from: ${i.from}`}
          </Box>
        )}
      </Box>
    </Box>
  )
}

interface FocusProps {
  f: QuestFocus
  n: QuestGraphNode
  data: QuestTabData
  links: QuestLinks
}

function Inputs({ f, n, data, links }: FocusProps): JSX.Element {
  const ticked = n.kind === 'hand' || n.kind === 'combine'
  return (
    <Box data-testid="quest-focus-in">
      <Typography component="h4" data-testid="quest-focus-in-verb" sx={LABEL}>
        {f.inHand === '' ? f.inVerb : `${f.inVerb} · ${f.inHand}`}
      </Typography>
      {f.inputs.length === 0 && <Box sx={{ ...dim, fontSize: 13 }}>Nothing the page names</Box>}
      {f.inputs.map((i, at) => (
        <InputRow key={`${String(at)}:${i.name}`} i={i} ticked={ticked} b={{ data, links }} />
      ))}
      {f.tail !== undefined && <Box sx={{ ...dim, fontSize: 13 }}>{f.tail}</Box>}
    </Box>
  )
}

function Outputs({ f, data, links }: FocusProps): JSX.Element | null {
  if (f.outVerb === '' || f.outputs.length === 0) return null
  return (
    <Box data-testid="quest-focus-out" sx={{ mt: 1 }}>
      <Typography component="h4" data-testid="quest-focus-out-verb" sx={LABEL}>
        {`→ ${f.outVerb}`}
      </Typography>
      {f.outputs.map((o, i) => (
        <Box key={o} sx={{ fontSize: 15, fontWeight: 600, color: 'secondary.main' }}>
          {data.items[o] === undefined ? o : <ItemName item={o} data={data} links={links} />}
          {/* a kill dropping two items: each with its own have / need */}
          {f.outTallies?.[i] !== undefined && (
            <Box component="span" data-testid="quest-focus-out-tally" sx={{ ...dim, fontSize: 12, fontWeight: 400, ml: 0.75 }}>
              {f.outTallies[i]}
            </Box>
          )}
        </Box>
      ))}
    </Box>
  )
}

/** "To: Inte Akera · The Plane of Sky · loc 12, 34" (the spot copies its /waypoint). */
function ToLine({ f, n, data, links }: FocusProps): JSX.Element | null {
  const to = f.to
  if (to === undefined) return null
  const way = questNodeWay(n, data)
  const zone = to.zone
  return (
    <Box data-testid="quest-focus-to" sx={{ mt: 1, fontSize: 13 }}>
      <Box component="span" sx={dim}>{`${to.word}: `}</Box>
      {to.who !== undefined && <NameLink text={to.whoShown ?? to.who} onOpen={() => links.onOpenNpc(to.who ?? '')} />}
      {to.who !== undefined && questZoneList(to).length > 0 && ' · '}
      {questZoneList(to).length > 0 && <ZoneNameLinks at={to} onOpen={links.onOpenZone} />}
      {way !== undefined && (
        <Box component="span" sx={dim}>
          {' · '}
          <CopyLoc loc={{ ns: way.y, ew: way.x, ...(way.z === undefined ? {} : { z: way.z }) }} mob={way.who} {...(zone === undefined ? {} : { zone })} testId="quest-focus-loc">
            {formatQuestLoc(way)}
          </CopyLoc>
        </Box>
      )}
    </Box>
  )
}

/** The one status line: Ready, "Can't yet: ..." (every lack in its hover), "Ready if: ...", Done. */
function StatusLine({ f }: { f: QuestFocus }): JSX.Element {
  const t = TONE[f.status.tone]
  return (
    <Box data-testid="quest-focus-status" data-tone={f.status.tone} title={f.status.all.length > 1 ? f.status.all.join('\n') : undefined} sx={{ mt: 1, fontSize: 13, fontWeight: 600, color: t.color, display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
      <Box component="span" aria-hidden sx={{ flex: 'none' }}>
        {t.mark}
      </Box>
      <span>{f.status.text}</span>
    </Box>
  )
}

/** The spawn lines (questSpawn.ts): "Spawn first: give … (spawns Miragul)" on a step whose NPC another step
 *  spawns, unless the status line already says it; "Spawns: Miragul" (and the page's caution) on the spawn step. */
function SpawnLines({ f }: { f: QuestFocus }): JSX.Element | null {
  const first = f.spawnFirst !== undefined && !f.status.text.startsWith('Spawn first:') ? f.spawnFirst : undefined
  if (first === undefined && f.spawns === undefined) return null
  return (
    <>
      {first !== undefined && (
        <Box data-testid="quest-focus-spawn-first" sx={{ mt: 0.75, fontSize: 13, color: 'warning.main' }}>
          {first}
        </Box>
      )}
      {f.spawns !== undefined && (
        <Box data-testid="quest-focus-spawns" sx={{ mt: 0.75, fontSize: 13 }}>
          <Box component="span" sx={{ fontWeight: 600 }}>{f.spawns}</Box>
          {f.spawnsNote !== undefined && <Box component="span" sx={dim}>{` · ${f.spawnsNote}`}</Box>}
        </Box>
      )}
    </>
  )
}

/** A step needing faction: the player's /con of its NPC (warning when below the tier), then the plain note
 *  that race, class, deity and illusion move the tier (owner, 2026-12-04). Never folded. */
function FactionLines({ f }: { f: QuestFocus }): JSX.Element | null {
  if (f.factionNote === undefined) return null
  return (
    <>
      {(f.cons ?? []).map((c) => (
        <Box key={c} data-testid="quest-focus-con" sx={{ mt: 0.75, fontSize: 13, color: c.endsWith('not ready') ? 'warning.main' : 'text.primary' }}>
          {c}
        </Box>
      ))}
      <Box data-testid="quest-focus-faction-note" sx={{ ...dim, mt: 0.75, fontSize: 12 }}>
        ⓘ {f.factionNote}
      </Box>
    </>
  )
}

/** The page's caution for the step (its note: a despawn timer, "he attacks", "the one with charges") and the
 *  losses on a faction a gate of the plan needs: secondary text, never a step. */
function CautionLines({ f }: { f: QuestFocus }): JSX.Element | null {
  const m = useQuestMarkColors()
  if (f.note === undefined && f.factionCost === undefined) return null
  return (
    <>
      {(f.factionCost ?? []).map((c) => (
        <Box key={c} data-testid="quest-focus-faction-cost" sx={{ mt: 0.75, fontSize: 13, color: m.hurts, display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
          <QuestMarkIcon kind="hurts" color={m.hurts} size={12} />
          <span>{c}</span>
        </Box>
      ))}
      {f.note !== undefined && (
        <Box data-testid="quest-focus-note" sx={{ ...dim, mt: 0.75, fontSize: 12, display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
          <QuestMarkIcon kind="note" color={m.note} size={12} />
          <span>{f.note}</span>
        </Box>
      )}
    </>
  )
}

/** The walkthrough's warnings for the step (questPageWarns.ts, owner 2026-12-08: he left Ooglyn's wait spot because no step
 *  said not to): each in the danger style, never folded, never hidden. */
function PageWarnLines({ warns }: { warns: readonly string[] | undefined }): JSX.Element | null {
  const m = useQuestMarkColors()
  const lines = questWarnLines(warns)
  if (lines.length === 0) return null
  return (
    <>
      {lines.map((w, i) => (
        <Box key={`${String(i)}:${w}`} data-testid="quest-focus-page-warn" sx={{ mt: 0.75, fontSize: 13, color: m.danger, display: 'flex', gap: 0.75, alignItems: 'baseline', fontWeight: i === 0 ? 600 : 400 }}>
          <QuestMarkIcon kind="danger" color={m.danger} size={13} />
          <span>{w}</span>
        </Box>
      ))}
    </>
  )
}

/** A timed run's length at the top of its first step (owner, 2026-12-08: "we need it to say ! WARNING: Step will take 1
 *  hour, or something"), in the danger style, and the player's own time from the log under it (questWaitTime.ts). */
function WaitRunLines({ n, nodes }: { n: QuestGraphNode; nodes: Iterable<QuestGraphNode> }): JSX.Element | null {
  const m = useQuestMarkColors()
  if (n.waitRun === undefined) return null
  const t = questTakesLines(n.waitRun, nodes)
  return (
    <>
      <Box data-testid="quest-focus-wait-run" sx={{ mt: 0.75, fontSize: 13, color: m.danger, display: 'flex', gap: 0.75, alignItems: 'baseline', fontWeight: 700 }}>
        <QuestMarkIcon kind="danger" color={m.danger} size={13} />
        <span>{t.warn}</span>
      </Box>
      {t.took !== undefined && (
        <Box data-testid="quest-focus-wait-took" sx={{ ml: 2.5, fontSize: 12, color: 'text.secondary' }}>
          {t.took}
        </Box>
      )}
    </>
  )
}

/** What the owner saw in his own log on this step (questPageWarns.ts `questAddObserved`), with where: kept until the wiki says it. */
function ObservedLines({ observed }: { observed: QuestGraphNode['observed'] }): JSX.Element | null {
  const m = useQuestMarkColors()
  if (observed === undefined || observed.length === 0) return null
  return (
    <>
      {observed.map((o) => (
        <Box key={o.note} data-testid="quest-focus-observed" sx={{ mt: 0.75, fontSize: 13, display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
          <QuestMarkIcon kind="note" color={m.note} size={12} />
          <span>
            {o.note}{' '}
            <Box component="span" sx={{ color: 'text.secondary', fontSize: 12 }}>
              ({o.source})
            </Box>
          </span>
        </Box>
      ))}
    </>
  )
}

/** The step's danger in the page's words, with the danger mark: never folded, never hidden. */
function DangerLine({ warn }: { warn: string | undefined }): JSX.Element | null {
  const m = useQuestMarkColors()
  if (warn === undefined) return null
  return (
    <Box data-testid="quest-focus-danger" sx={{ mt: 0.75, fontSize: 13, color: m.danger, display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
      <QuestMarkIcon kind="danger" color={m.danger} size={13} />
      <span>{warn}</span>
    </Box>
  )
}

export interface QuestFocusBlockProps {
  n: QuestGraphNode
  graph: { byKey: ReadonlyMap<string, QuestGraphNode> }
  standings: Readonly<Record<string, string>>
  data: QuestTabData
  links: QuestLinks
  /** the Done switch, at the top right */
  done: ReactNode
}

export function QuestFocusBlock({ n, graph, standings, data, links, done }: QuestFocusBlockProps): JSX.Element {
  const m = useQuestMarkColors()
  const f = questFocus(n, { byKey: graph.byKey, standings, npcs: data.npcs, details: data.details, questName: (page) => data.byPage.get(page)?.name, items: data.items })
  const b: FocusProps = { f, n, data, links }
  return (
    <Box
      data-testid="quest-focus"
      data-kind={n.kind}
      data-tone={f.status.tone}
      sx={{ bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1.25, mt: 0.5, ...(n.warn === undefined && n.pageWarns === undefined && n.waitRun === undefined ? {} : { borderLeft: `3px dashed ${m.danger}` }) }}
    >
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Inputs {...b} />
        </Box>
        <Box sx={{ flex: 'none', mt: -0.75, mr: -0.5 }}>{done}</Box>
      </Box>
      <WaitRunLines n={n} nodes={graph.byKey.values()} />
      <Outputs {...b} />
      <ToLine {...b} />
      <StatusLine f={f} />
      <SpawnLines f={f} />
      <FactionLines f={f} />
      <DangerLine warn={n.warn} />
      <PageWarnLines warns={n.pageWarns} />
      <ObservedLines observed={n.observed} />
      <CautionLines f={f} />
      {(f.raise ?? []).map((faction) => (
        <QuestRaiseFold key={faction} faction={faction} byKey={graph.byKey} standings={standings} links={links} />
      ))}
    </Box>
  )
}
