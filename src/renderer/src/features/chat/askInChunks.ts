// chat/askInChunks.ts — one paint's text asks, sent to main in chunks no larger than main answers.
//
// Main answers at most a fixed number of texts per call (src/main/itemLookup.ts TEXT_ASK_MAX, src/main/chatMentions.ts
// SPAN_ASK_MAX, both 200) and drops the rest. The chat panel alone draws up to 300 rows, so one paint can ask for
// more than that. Review of 0.1.66: the texts past the cap were cached as "no links" and never asked again. Here a
// batch goes out in chunks of the cap, and a text main did not answer is not remembered, so it is asked again on
// a later paint. A failed call answers `fallback` for its chunk, as before, so a broken bridge does not ask forever.

/** Texts per call to main's text matchers (main's TEXT_ASK_MAX and SPAN_ASK_MAX). */
export const TEXT_ASK_CHUNK = 200

export interface ChunkedAsk<T> {
  /** texts per call (main's cap) */
  cap: number
  ask: (chunk: string[]) => Promise<readonly T[]>
  /** what a failed call answers for each text of its chunk */
  fallback: T
  remember: (text: string, answer: T) => void
}

/** Asks `texts` of main `cap` at a time and hands each answered text to `remember`. Never rejects; resolves to
 *  how many texts were remembered (0 means nothing changed, so the caller need not repaint). */
export async function askInChunks<T>(texts: readonly string[], { cap, ask, fallback, remember }: ChunkedAsk<T>): Promise<number> {
  let remembered = 0
  const step = Math.max(1, Math.floor(cap))
  for (let at = 0; at < texts.length; at += step) {
    const chunk = texts.slice(at, at + step)
    let answers: readonly T[] | null
    try {
      const got = await ask(chunk)
      answers = Array.isArray(got) ? got : []
    } catch {
      answers = null
    }
    chunk.forEach((t, i) => {
      if (answers === null) remember(t, fallback)
      else if (i < answers.length) remember(t, answers[i] ?? fallback)
      else return
      remembered++
    })
  }
  return remembered
}
