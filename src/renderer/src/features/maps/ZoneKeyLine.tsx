// maps/ZoneKeyLine.tsx — "Needs a key: Trakanon Idol, from Sebilis and Veeshan's Peak Key Quest" (owner,
// 2026-12-08: zones like Old Sebilis and Howling Stones show their key and the key quests from the wiki). One
// line, shared by the Maps tab's travel row and the World map's zone panel. The key name is the app's item card
// and opens the item; a quest the Quests tab holds opens there (`lib/questPageLink`), any other stays plain
// text. A zone the wiki states no key for draws nothing (shared/zoneKeys.ts).

import { Fragment, type JSX } from 'react'
import { Box, Link } from '@mui/material'
import { zoneKeyFor, type ZoneKeyQuest } from '@shared/zoneKeys'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { useQuestPageLink } from '../../lib/questPageLink'

const LINK_SX = { fontSize: 'inherit', verticalAlign: 'baseline' } as const

function QuestName({ q }: { q: ZoneKeyQuest }): JSX.Element {
  const open = useQuestPageLink()
  if (!q.catalog || open === null) return <>{q.page}</>
  return (
    <Link component="button" type="button" color="secondary" onClick={() => open(q.page)} data-testid="zone-key-quest" sx={LINK_SX}>
      {q.page}
    </Link>
  )
}

/** The key a zone needs and how to get it, or nothing when the wiki states no key. */
export function ZoneKeyLine({ stem, onOpenItem, fontSize = 13 }: { stem: string | null | undefined; onOpenItem?: (name: string) => void; fontSize?: number | string }): JSX.Element | null {
  const k = zoneKeyFor(stem)
  if (k === null) return null
  const name =
    onOpenItem === undefined ? (
      <Box component="span" sx={{ fontWeight: 600 }}>{k.key}</Box>
    ) : (
      <Link component="button" type="button" color="secondary" onClick={() => onOpenItem(k.key)} data-testid="zone-key-item" sx={{ ...LINK_SX, fontWeight: 600 }}>
        {k.key}
      </Link>
    )
  return (
    <Box data-testid="zone-key" data-key={k.key} sx={{ fontSize, color: 'text.secondary' }}>
      <Box component="span" sx={{ color: 'warning.main', fontWeight: 600 }}>Needs a key:</Box>{' '}
      <ItemIcon name={k.key} size={16} inline hold={false} sx={{ mr: 0.5 }} />
      <KnownItemTooltip name={k.key} clickThrough>
        {name}
      </KnownItemTooltip>
      {k.quests.length > 0 && (
        <>
          {', from '}
          {k.quests.map((q, i) => (
            <Fragment key={q.page}>
              {i > 0 && ' or '}
              <QuestName q={q} />
            </Fragment>
          ))}
        </>
      )}
      {k.soldBy.length > 0 && `, sold by ${k.soldBy.map((s) => `${s.merchant} in ${s.zone}`).join(' or ')}`}
    </Box>
  )
}
