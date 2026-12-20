import { useEffect, useState } from 'react'

/** Confirmation belongs to the exact character, trio and start that the player saw. */
export function useJourneyRestart(identity: string, startTs: number | null, start: () => void): {
  confirming: boolean
  request: () => void
  cancel: () => void
  confirm: () => void
} {
  const [pending, setPending] = useState<{ identity: string; startTs: number } | null>(null)
  useEffect(() => { setPending(null) }, [identity, startTs])
  const confirming = pending !== null && pending.identity === identity && pending.startTs === startTs
  return {
    confirming,
    request: () => {
      if (startTs === null) start()
      else setPending({ identity, startTs })
    },
    cancel: () => { setPending(null) },
    confirm: () => {
      if (confirming) start()
      setPending(null)
    }
  }
}
