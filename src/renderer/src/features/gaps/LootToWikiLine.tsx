// LootToWikiLine — on the Drops tab of Wiki Gaps, the door to Loot to the wiki (fork issue #41, 2026-12-17: a player
// read Wiki Gaps as the app's whole tie-in to the wiki and asked for a one-click or background send; the owner's
// reply pointed them to Preferences > Loot to the wiki). These rows are copied or published by hand; the drop database
// (requirements/drop-db-submit.md) takes the same loot without copying, and the wiki's mob loot lists show a reported
// item from its first report (agent/WIKI.md, `action=eozobservations`). One quiet line, no status read: the status
// call reads the loot in main, too dear for a hint.

import type { JSX } from 'react'
import { Link, Typography } from '@mui/material'
import type { GapDomain } from '@shared/gaps'
import { usePrefsLink } from '../../lib/prefsLink'

const WHERE = 'Preferences > Loot to the wiki'

/** The line, on the Drops domain only (nothing on the others). */
export function LootToWikiLine({ domain }: { domain: GapDomain }): JSX.Element | null {
  const open = usePrefsLink()
  if (domain !== 'drop') return null
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="gaps-loot-to-wiki">
      Loot to the wiki can send your loot to the wiki's drop database for you, in the background or with one button, and
      the mob's loot list shows an item from its first report. Turn it on in{' '}
      {open === null ? (
        WHERE
      ) : (
        <Link component="button" variant="caption" onClick={() => open('drop-obs')} data-testid="gaps-loot-to-wiki-open" sx={{ verticalAlign: 'baseline' }}>
          {WHERE}
        </Link>
      )}
      .
    </Typography>
  )
}
