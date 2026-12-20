// ThanksSetting — the Preferences section that says whose pictures these are (JOS-198).
//
// WHY IT EXISTS. Every item icon and every raid-boss portrait in this app was made by, or
// uploaded to, one of two volunteer-run EverQuest wikis. Until this ticket the app fetched them
// at runtime, which at least meant a user could see where they came from in a network log if
// they went looking. Now the bytes SHIP INSIDE THE INSTALLER — 780 files, ~3.75 MB — and nothing
// on screen would say so. Art you redistribute without naming the source is the kind of quiet
// borrowing that is fine right up until it is not, and the people it borrows from are two
// hobbyist wikis that never asked for anything. So the credit is a section a user can find, not
// a line in a file only developers read.
//
// It carries the DISCLOSURE as well as the thanks, because the two are one sentence: the images
// are copies, they are stored in the app, and the app therefore does not phone the wikis to draw
// them. That last clause is also the honest answer to "does this thing talk to the internet",
// which the app answers in several other places and should not contradict here.
//
// The URLs are real links. Both hosts are already on `EXTERNAL_LINK_ALLOWLIST` (security.ts) —
// which is exactly the allowlist that lets `setWindowOpenHandler` hand them to
// `shell.openExternal` — so a credit that names a site can also open it. Nothing here is a new
// permission; the same two hosts have been openable since the mob and item pages linked them.
//
// A SECTION, not a line under Updates, for the same reason What's new and Usage analytics are
// sections: it is a reading surface with no controls, and burying an attribution under something
// else is most of the way back to not making it.

import type { JSX } from 'react'
import { Link, Stack, Typography } from '@mui/material'
import FavoriteIcon from '@mui/icons-material/Favorite'
import { GUIDE_CREDITS, guideCreditLine } from '@shared/guideCredits'
import { SOURCE_CREDITS } from '@shared/sourceCredits'
import { EQLWIKI_TEXT_LICENCE } from '@shared/wiki'
import type { PrefSection } from './PreferencesView'

/** One credited source: who they are, what of theirs is in the app, and where to find them. */
interface Credit {
  readonly host: string
  readonly url: string
  readonly what: string
  /**
   * The licence the source states for its text, and the page of theirs that states it. Only a
   * licence the source itself publishes is named here; the link stays on their (allowlisted) host.
   */
  readonly licence?: { readonly text: string; readonly url: string }
}

/**
 * The two wikis, in the order their contribution is visible to a user. Portraits first: they are
 * the pictures somebody actually looks at, and two thirds of the bundle by bytes.
 *
 * This list is checkable rather than decorative — `tests/bundledImages.test.mts` asserts every
 * shipped file's URL passes the runtime host allowlist, which is the same two hosts, so a third
 * source could not arrive without that test going red first.
 */
export const IMAGE_CREDITS: readonly Credit[] = [
  {
    host: 'wiki.project1999.com',
    url: 'https://wiki.project1999.com/',
    what: 'the raid-boss portraits on the Raid targets cards'
  },
  {
    host: 'eqlwiki.com',
    url: 'https://eqlwiki.com/',
    what: "the item icons throughout loot, inventory and the planner - and the item, spell and quest knowledge behind them (a few item fields from the wiki's own Eye of Zomm data pack), and the quest pages' own text in the Quests tab's Wiki guide",
    // The wiki's About page: "all original text on EQL Wiki is licensed under Creative Commons
    // Attribution-ShareAlike 4.0 International", reused "with credit and attribution". One
    // constant for every credit of the wiki's text (shared/wiki.ts; the Wiki guide's credit line too).
    licence: {
      text: `${EQLWIKI_TEXT_LICENCE.credit} text is licensed ${EQLWIKI_TEXT_LICENCE.short} (${EQLWIKI_TEXT_LICENCE.name})`,
      url: EQLWIKI_TEXT_LICENCE.about
    }
  }
]

/**
 * Every other outside source, with the page that credits it (owner, 2026-12-14: "make sure we credit things like
 * this in readme, about/thanks, and on the page"; shared/sourceCredits.ts). Names only, as the guides.
 */
function SourceCredits(): JSX.Element {
  return (
    <Stack spacing={0.5} data-testid="prefs-thanks-sources">
      <Typography variant="body2">Guides, tools and models the app learned from or downloads:</Typography>
      {SOURCE_CREDITS.map((c) => (
        <Stack key={c.id} spacing={0.25}>
          <Typography variant="body2" data-testid={`prefs-thanks-source-${c.id}`}>
            {`${c.name}, by ${c.by}`}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {c.where === undefined ? `${c.what}.` : `${c.what}. On screen: ${c.where}.`}
          </Typography>
        </Stack>
      ))}
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        The Maps tab draws the map files in your own EverQuest folder and shows the credit each map file carries.
        None of these is affiliated with this app.
      </Typography>
    </Stack>
  )
}

export function ThanksSetting(): JSX.Element {
  return (
    <Stack spacing={1.25} data-testid="prefs-thanks">
      {/* Whose work this is, first (owner, 2026-12-05: make plain, kindly, which parts are Josh's).
          The original app and its code are his and keep his copyright line, which FSL-1.1-MIT
          requires; the Community Edition builds on it; the compass logo is the edition's own. His
          repo stays findable on purpose and labelled as the original. */}
      <Stack spacing={0.25} data-testid="prefs-thanks-original">
        <Typography variant="body2">
          EQ Legends Companion was created by Josh Moyers. The original app and its code are his
          work, and he holds the copyright on them (© 2026 Josh Moyers, FSL-1.1-MIT). This
          Community Edition builds on his work and is maintained by Kaltinril and contributors. It
          would not exist without him. Thank you, Josh.
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="prefs-thanks-logo">
          The compass logo is the Community Edition&apos;s own.
        </Typography>
        <Link
          href="https://github.com/jmoyers/everquest-companion"
          target="_blank"
          rel="noreferrer"
          variant="caption"
          sx={{ color: 'text.secondary' }}
          data-testid="prefs-thanks-link-original"
        >
          The original app on GitHub (no longer updated; this build updates from kaltinril&apos;s fork)
        </Link>
      </Stack>
      <Typography variant="body2">
        The pictures in this app are not ours. Item icons and boss portraits come from two
        volunteer-run EverQuest wikis, and they are copied into the app when it is built - so they
        are here on your machine, and drawing them never asks those sites for anything.
      </Typography>
      <Stack spacing={1}>
        {IMAGE_CREDITS.map((c) => (
          <Stack key={c.host} spacing={0.25}>
            <Link
              href={c.url}
              target="_blank"
              rel="noreferrer"
              variant="body2"
              data-testid={`prefs-thanks-link-${c.host}`}
            >
              {c.host}
            </Link>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {c.what}
            </Typography>
            {c.licence && (
              <Link
                href={c.licence.url}
                target="_blank"
                rel="noreferrer"
                variant="caption"
                sx={{ color: 'text.secondary' }}
                data-testid={`prefs-thanks-licence-${c.host}`}
              >
                {c.licence.text}
              </Link>
            )}
          </Stack>
        ))}
      </Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Both are run by people who have spent years writing this game down for everyone else, and
        neither is affiliated with this app. If you have ever looked something up mid-raid, you owe
        them one.
      </Typography>
      {/* The two tradeskill guides (owner, 2026-11-20: "make sure we give credit to the guide
          author"). Names only: neither guide's host is on the external link allowlist. */}
      <Stack spacing={0.5} data-testid="prefs-thanks-guides">
        <Typography variant="body2">
          The Tradeskills section builds on two guides written by players, copied into the app when
          it is built. They did the work of finding out what to make and where to buy it.
        </Typography>
        {GUIDE_CREDITS.map((g) => (
          <Stack key={g.id} spacing={0.25}>
            <Typography variant="body2" data-testid={`prefs-thanks-guide-${g.id}`}>
              {guideCreditLine(g)}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {g.what}
            </Typography>
          </Stack>
        ))}
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Neither author is affiliated with this app.
        </Typography>
      </Stack>
      <SourceCredits />
    </Stack>
  )
}

/**
 * The section descriptor, beside its own card — the arrangement PerfSetting/GraphicsSetting
 * established, and the reason PreferencesView.tsx only names it in the table.
 */
export function thanksSection(): PrefSection {
  return {
    id: 'thanks',
    label: 'Thanks',
    icon: <FavoriteIcon fontSize="small" />,
    items: [
      {
        id: 'image-credits',
        label: 'Who made it, and where the art comes from',
        keywords:
          'about copyright author josh moyers original community edition logo kaltinril contributors ' +
          'thanks credit credits attribution wiki wikis eqlwiki project1999 p99 image images icon icons ' +
          'art portrait portraits picture source sources license attribution offline bundled shipped ' +
          'tradeskill tradeskills guide guides author authors zakarsis myztikal kornerstore ' +
          'almar almars eqlogparser eql info amerzel eqemu stacking kokoro voice rickman sound pack eye of zomm maps ' +
          'patch notes daybreak official everquestlegends',
        content: <ThanksSetting />
      }
    ]
  }
}
