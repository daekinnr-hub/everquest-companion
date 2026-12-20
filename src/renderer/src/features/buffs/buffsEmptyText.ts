// buffs/buffsEmptyText.ts — what the active list says when it draws no rows. The header chip counts every buff
// the model holds (permanent ones too), and the permanent switch only changes what is drawn, so "3 active" above
// "No active buffs." contradicted itself (UI review, 2026-12-11).

/** The empty-list line: says so when the missing rows are permanent buffs the switch is hiding. */
export function noBuffsText(total: number, permanentCount: number, showPermanent: boolean): string {
  if (total > 0 && !showPermanent && permanentCount > 0) {
    return `No timed buffs. ${String(permanentCount)} permanent ${permanentCount === 1 ? 'buff is' : 'buffs are'} hidden - click "${String(permanentCount)} permanent" above to show ${permanentCount === 1 ? 'it' : 'them'}.`
  }
  return 'No active buffs.'
}
