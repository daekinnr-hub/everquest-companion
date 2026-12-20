// gear/useClassPools.ts — the install's `Resources/basedata.txt` as a lookup (shared/classPools.ts), for Best in
// slot's HP and Mana chips and the Gear tab's BEST column, which share one board (useBisData.ts).
//
// Asked once per mount; main keeps the parse by the file's own stamp, so a re-ask is one stat. Undefined until
// main answers and when the install has no table: the classic formulas stand (tierWeights.conversionsFor). The
// last table is held at module level so a remount does not flip the board's numbers back to the classic ones.

import { useEffect, useState } from 'react'
import { classPoolTable, type ClassPoolTable, type ClassPoolsPayload } from '@shared/classPools'

let held: { key: string; table: ClassPoolTable } | undefined

/** The reply as a table, the held one while the file and its stamp are the same (no second model rebuild). */
function tableOf(reply: ClassPoolsPayload): ClassPoolTable | undefined {
  if (reply.file === null || reply.rows.length === 0) {
    held = undefined
    return undefined
  }
  const key = `${reply.file}|${reply.stamp}`
  if (held?.key !== key) held = { key, table: classPoolTable(reply.rows) }
  return held.table
}

export function useClassPools(): ClassPoolTable | undefined {
  const [table, setTable] = useState<ClassPoolTable | undefined>(() => held?.table)
  useEffect(() => {
    let alive = true
    window.eq.classPools().then(
      (reply) => {
        const next = tableOf(reply)
        if (alive) setTable(next)
      },
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [])
  return table
}
