// achievements/useAchievementBook.ts — the dump as the tree the game draws, asked of main.
//
// ASKED AGAIN WHEN THE DUMP IS RE-READ, WITHOUT A CHANNEL OF ITS OWN. Main re-reads the
// achievements dump when the file changes, writes `achievementsSource` and pushes `onProgress`
// (OutputKindLine's header argues that push). `readAt` moving is therefore the whole signal:
// typing `/outputfile achievements` in game refreshes an open tab by itself, and so does
// switching characters, whose progress carries another dump's instant or none.
//
// THE LAST ANSWER IS KEPT FOR THE WINDOW (2026-12-12), for its character (lib/characterEpoch.ts). A
// remount used to start with no book and then get its own copy: every visit to Quests or the World map
// saw the collection book's pieces leave and come back, and built the Quests evidence twice for it.

import { useEffect, useState } from 'react'
import type { AchievementBook } from '@shared/outputs/achievementBook'
import type { ProgressState } from '@shared/types'
import { characterEpoch, heldNow, holdFor, type Held } from '../../lib/characterEpoch'

export interface BookData {
  /** null until the first read settles, and after it when there is no dump */
  book: AchievementBook | null
  /** when this app last read the dump, for the freshness line */
  readAt: number | null
  /** the first read has settled, so "no dump" can be told from "not yet" */
  ready: boolean
}

const NOT_YET: BookData = { book: null, readAt: null, ready: false }

/** The last answer this window got, for its character. */
let held: Held<BookData> | null = null

/** The held answer when it is of the same read of the dump (one object for every reader), else the new one, now held. */
function answerOf(asked: number, book: AchievementBook | null, readAt: number | null): BookData {
  const had = heldNow(held)
  if (had?.readAt === readAt) return had
  const next: BookData = { book, readAt, ready: true }
  held = holdFor(asked, next) ?? held
  return next
}

export function useAchievementBook(): BookData {
  // What this reader starts from: the held answer, or nothing.
  const [seed] = useState<BookData>(() => heldNow(held) ?? NOT_YET)
  const [data, setData] = useState<BookData>(seed)
  useEffect(() => {
    let alive = true
    // A held answer stands for its own read of the dump: only another one is asked for.
    let asked: number | null | undefined = seed.ready ? seed.readAt : undefined
    // A failed read is not "never run": what was shown stays, and `asked` is cleared so the next
    // progress push asks again even when it carries the same instant.
    const ask = (readAt: number | null): void => {
      const epoch = characterEpoch()
      window.eq.achievementsBook().then(
        (book) => {
          if (alive && asked === readAt) setData(answerOf(epoch, book, readAt))
        },
        () => {
          if (!alive || asked !== readAt) return
          asked = undefined
          setData((prev) => ({ ...prev, ready: true }))
        }
      )
    }
    const onProgress = (p: ProgressState): void => {
      const readAt = p.achievementsSource?.readAt ?? null
      if (!alive || readAt === asked) return
      asked = readAt
      ask(readAt)
    }
    // The first reply can be read before a push and land after it; once a push has come, that
    // reply is stale and is dropped.
    let pushed = false
    void window.eq.getProgress().then(
      (p) => {
        if (!pushed) onProgress(p)
      },
      () => {
        /* a failed read leaves what is shown alone */
      }
    )
    const off = window.eq.onProgress((p) => {
      pushed = true
      onProgress(p)
    })
    return () => {
      alive = false
      off()
    }
  }, [seed])
  return data
}
