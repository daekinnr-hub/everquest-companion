// shared/sourceCredits.ts - the OUTSIDE SOURCES the app learned from or downloads, beside the ones Preferences >
// Thanks already lists on its own (the original app, the two wikis' pictures and text, the two tradeskill guides
// in `guideCredits.ts`). Owner, 2026-12-14, on Best in slot's credit to Almar's guides: "make sure we credit things
// like this in readme, about/thanks, and on the page, but behind the i is fine I suppose".
//
// Each entry says whose it is, what of theirs the app uses, and where the page that uses it says so. The words are
// shown under Preferences > Thanks; the page credits read `sourceCreditText` so the two never differ; README.md
// "Thanks" says the same with the links. In the app: names only, no links (owner, 2026-11-20, on the guides:
// "reference the links in our readme, but don't put them in the app other than that"). None of them is affiliated
// with this app. Facts only: what the code takes, as its comments state it.

export interface SourceCredit {
  /** stable id, the Thanks row's test id */
  readonly id: string
  /** the source as it names itself */
  readonly name: string
  /** its author or project */
  readonly by: string
  /** what of theirs the app uses */
  readonly what: string
  /** where the page that uses it credits it; absent when its facts are spread over several screens with no credit line of their own */
  readonly where?: string
}

export const SOURCE_CREDITS: readonly SourceCredit[] = [
  {
    id: 'almar',
    name: "Almar's Guides, classic class guides",
    by: 'Almar',
    what: "Best in slot's starting stat tiers for your classes are our reading of these guides (they give advice in prose, not tiers)",
    where: 'Best in slot, the (i) beside Start from'
  },
  {
    id: 'eqlogparser',
    name: 'EQLogParser',
    by: 'kauffman12',
    what: "the damage meter's Fight mode times a fight as its raid time does, and the log reader was checked against its rules (ripostes, pets named after their owner, heals, fizzles)",
    where: 'Preferences > Combat, How DPS is timed'
  },
  {
    id: 'eql-info',
    name: 'EQL Info',
    by: 'Amerzel',
    what: 'the spell upgrade rates marked "Reported" come from its tooltip captures, and its port of the stacking check was read beside ours',
    where: "Spells, a spell's upgrade table (the Source hover)"
  },
  {
    id: 'eqemu',
    name: 'EQEmu',
    by: 'the EQEmu project',
    what: "the buff stacking check is a port of its stacking rules (CheckStackConflict), run over your own EverQuest spell file",
    where: 'Spells, the suggested buffs: the (i) beside the stacking line'
  },
  {
    id: 'trioforge',
    name: 'TrioForge, an EQ Legends gear planner',
    by: 'dumpstering',
    what: "it pointed us to the game's own class tables: Best in slot reads HP and mana a point from your EverQuest's Resources/basedata.txt (our own reading of the file and your log; nothing of theirs is copied)",
    where: "Best in slot, the HP and Mana chips' menus"
  },
  {
    id: 'patch-notes',
    name: 'EverQuest Legends patch notes (everquestlegends.com)',
    by: 'Daybreak',
    what: "rules and changes the app applies from the official notes where the wiki has not caught up: AA corrections on the AAs tab, the weekly raid lockout reset (Tuesday 8 AM Pacific), the Void Fragment of the Beyond's line on Void motes, renamed spells and a removed voidling"
  },
  {
    id: 'kokoro',
    name: 'Kokoro-82M voice model',
    by: 'hexgrad',
    what: 'the natural voice for spoken alerts (Apache-2.0), downloaded from our mirror of the kokoro-onnx files by thewh1teagle (MIT)',
    where: 'Preferences > Voice, the (i) beside Voice engine'
  },
  {
    id: 'rickman',
    name: 'Alan Rickman sound pack',
    by: 'utensils (openpeon)',
    what: 'the default alert sounds (CC-BY-4.0), downloaded on first launch; every other pack carries its own credit',
    where: 'Alerts, the hover on Sound packs…'
  }
]

/** One source's credit in a sentence, for the page that uses it: "EQLogParser, by kauffman12: the ...". */
export function sourceCreditText(id: string): string {
  const c = SOURCE_CREDITS.find((s) => s.id === id)
  return c === undefined ? '' : `${c.name}, by ${c.by}: ${c.what}.`
}
