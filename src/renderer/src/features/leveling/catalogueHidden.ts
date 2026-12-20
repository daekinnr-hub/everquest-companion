// leveling/catalogueHidden.ts — HOW MANY SPELLS THE CATALOGUE'S "your classes" SCOPE HIDES (owner, 2026-12-15: "we
// need to make sure nothing is ever hidden if we don't have a filter to bring it back"). The engine filters the
// client table (ruling 4), so the count is two of its own answers to the same question, every class and your
// classes, read off their `total`s: nothing here re-derives a row. The Best spells catalogue says it as
// "N hidden: other classes · Show" (AGENTS.md "UI conventions").

/** The one field of an engine answer the count reads. */
interface Answer {
  total: number
  spellTable: string
}

/**
 * The spells every class matches and your classes do not, or 0 while either answer is missing, either table is
 * unreadable, or the list is not scoped.
 */
export function otherClassesHidden(scoped: boolean, yours: Answer | null, every: Answer | null): number {
  if (!scoped || yours === null || every === null) return 0
  if (yours.spellTable !== 'ok' || every.spellTable !== 'ok') return 0
  return Math.max(0, every.total - yours.total)
}
