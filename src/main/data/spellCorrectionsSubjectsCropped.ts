// THE REST OF THE CROPPED AND WRONG SUBJECTS (2026-12-12), after the wording sweep
// (spellCorrectionsWording.ts names the two logs; `hits` is both added). The client's string table
// gives every one of these spells the same sentence with the target's name in front, which settles
// the only open claim, that a name was cropped. Then the two shapes that file describes:
//   * a MINT needs lines of its own (a cast or damage line, or no other spell with the sentence);
//   * a JOIN goes in on `db`, as the JOS-412 joins did: a sibling already owns the sentence.
// Mints without a line stay out (BRANCH_NOTES.md, Buffs, lists them), and so do the rogue poisons.
//
// LEFT OUT WITH EVIDENCE: the four ranger arrows (Searing, Flaming, Burning, Scorching), whose
// `'s skin ignites.` is cropped and has about 33,800 lines of their own. They are a hit plus a
// six-second burn, so the correction draws a 6 to 8 second debuff row for nearly every shot:
// 21,339 rows in the second player's log. Their damage, ticks and wear-offs are read without it.
// Adding them is the owner's call.
//
// READ `spellCorrectionsSubjects.ts` FIRST: the defect and the rules are there. Next door to the
// earlier waves (`spellCorrectionsSubjectsList.ts`) because that file is near its code-mass ceiling.

import type { SubjectDrift } from './spellCorrectionsSubjects'

export const CROPPED_SUBJECT_DRIFTS: readonly SubjectDrift[] = [
  {
    spells: ['Scream of Death'],
    from: "'s hands are covered by a nimbus of deathly darkness.",
    to: "Someone's hands are covered by a nimbus of deathly darkness.",
    hits: 120,
    attribution: 'cast',
    evidence:
      '55 + 65 lines, 31 + 37 of them 0-3 s after a Scream of Death cast. A join: Shroud of Death owns the sentence.'
  },
  {
    spells: ['Lesser Familiar'],
    from: 'Player summons forth a lesser familiar.',
    to: 'Someone summons forth a lesser familiar.',
    hits: 36,
    attribution: 'cast',
    evidence:
      '20 + 16 lines, 10 + 12 after a Lesser Familiar cast (2-10 s), with no DB owner before. No other spell in the DB has the sentence.'
  },
  {
    spells: ['Tears of Arlyxir'],
    from: "Soandso's skin blisters as the tears of Arlyxir rain upon them.",
    to: "Someone's skin blisters as the tears of Arlyxir rain upon them.",
    hits: 9,
    attribution: 'cast',
    evidence: '9 + 0 lines, all in the second of Tears of Arlyxir damage on the same target, with no DB owner before.'
  },
  {
    spells: ["Elnerick's Electrical Rending"],
    from: "'s body is rent by vicious arcs of electricity.",
    to: "Someone's body is rent by vicious arcs of electricity.",
    hits: 4,
    attribution: 'cast',
    evidence: '1 + 3 lines, all 6-7 s after an NPC`s Elnerick`s Electrical Rending cast, with no DB owner before.'
  },
  {
    spells: ['Vision Shift'],
    from: "Target's eyes shift in and out of focus.",
    to: "Someone's eyes shift in and out of focus.",
    hits: 4,
    evidence:
      '1 + 3 lines, none beside a cast line (Quick Buff prints none), with no DB owner before. Neither the DB nor the client`s table has the sentence for any other spell.'
  },
  {
    spells: ['Ward of Calrena'],
    from: 'Player has been surrounded in a dull blue aura.',
    to: 'Someone has been surrounded in a dull blue aura.',
    hits: 2,
    attribution: 'cast',
    evidence: '1 + 1 lines, both 2 s after a Ward of Calrena cast, with no DB owner before.'
  },
  {
    spells: ['Funeral Pyre of Kelador'],
    from: 'Soandso is enveloped in a funeral pyre.',
    to: 'Someone is enveloped in a funeral pyre.',
    hits: 1,
    attribution: 'cast',
    evidence: '1 + 0 lines (2026-11-29), 3 s after an NPC`s Funeral Pyre of Kelador cast and followed by its damage on the same target, with no DB owner before.'
  },
  {
    spells: ['Soul Orb'],
    from: "Soandso's soul shivers in pain.",
    to: "Someone's soul shivers in pain.",
    hits: 1,
    attribution: 'cast',
    evidence: '1 + 0 lines (2026-12-09), 4 s after an NPC`s Soul Orb cast and in the second of its damage on the same target, with no DB owner before.'
  },
  {
    spells: ['Remove Curse'],
    from: "Player's aura glows slightly.",
    to: "Someone's aura glows slightly.",
    hits: 1,
    attribution: 'cast',
    evidence: '0 + 1 lines (2026-10-24), 1 s after a Remove Curse cast, with no DB owner before.'
  },
  {
    spells: ['Remove Lesser Curse', 'Remove Minor Curse'],
    from: "Target's aura glows slightly.",
    to: "Someone's aura glows slightly.",
    hits: 1,
    attribution: 'db',
    evidence:
      'A JOIN with Remove Curse above, which prints the same sentence in the client`s table. Left cropped, their landings would all read as Remove Curse`s.'
  },
  {
    spells: ['Celestial Health', 'Celestial Remedy'],
    from: "'s body is covered with a soft glow.",
    to: "Someone's body is covered with a soft glow.",
    hits: 52,
    attribution: 'cast',
    evidence:
      '35 + 17 lines: 1 + 4 after a Celestial Health cast, 3 + 0 after a Celestial Remedy cast (1-3 s). A join: Celestial Healing, Elixir and Cleansing own the sentence.'
  },
  {
    spells: ['Illusion: Imp'],
    from: "Player's image shimmers.",
    to: "Someone's image shimmers.",
    hits: 706,
    attribution: 'cast',
    evidence: '385 + 321 lines, 2 + 6 of them 0-2 s after an Illusion: Imp cast. A join: the illusions own the sentence.'
  },
  {
    spells: [
      'Form of Bleached Bone', 'Form of Chilled Bone', 'Illusion: Frost Bone', 'Illusion: Kerran', 'Illusion: Orc'
    ],
    from: "'s image shimmers.",
    to: "Someone's image shimmers.",
    hits: 706,
    attribution: 'db',
    evidence: 'A JOIN: the same 385 + 321 lines, owned by 25 illusions already. No cast of these five is in either log.'
  },
  {
    spells: ['Greater Immobilize'],
    from: 'Soandso adheres to the ground.',
    to: 'Someone adheres to the ground.',
    hits: 4218,
    attribution: 'cast',
    evidence:
      '1,964 + 2,254 lines, 2 + 0 of them 1-2 s after an NPC`s Greater Immobilize cast. A join: Root, Instill and Immobilize own the sentence.'
  },
  {
    spells: ['Circle of Butcherblock'],
    from: 'Player creates a mystic portal.',
    to: 'Someone creates a mystic portal.',
    hits: 703,
    attribution: 'cast',
    evidence: '342 + 361 lines, 1 + 0 of them 3 s after a Circle of Butcherblock cast. A join: the druid circles own the sentence.'
  },
  {
    spells: ['Ethereal Remedy'],
    from: "'s wounds fade away.",
    to: "Someone's wounds fade away.",
    hits: 13,
    attribution: 'db',
    evidence: 'A JOIN: Remedy owns the sentence. 13 + 0 lines of it, none after an Ethereal Remedy cast.'
  },
  {
    spells: ["Fufil's Diminishing Dirge"],
    from: "'s hair stands on end.",
    to: "Someone's hair stands on end.",
    hits: 7,
    attribution: 'db',
    evidence: 'A JOIN: Fufil`s Curtailing Chant, the same bard line, owns the sentence. 5 + 2 lines of it, none after a Dirge.'
  },
  {
    spells: ['Swarm of Retribution'],
    from: 'Soandso is engulfed by a swarm of deadly insects.',
    to: 'Someone is engulfed by a swarm of deadly insects.',
    hits: 7,
    attribution: 'db',
    evidence: 'A JOIN: Winged Death prints the sentence (spellCorrectionsWording.ts), and the 1 + 6 lines are all its own.'
  },
  {
    spells: ['Dreams of Ayonae'],
    from: "'s head nods.",
    to: "Someone's head nods.",
    hits: 4,
    attribution: 'db',
    evidence: 'A JOIN: Kelin`s Lucid Lullaby owns the sentence, and the 4 + 0 lines are its own.'
  },
  {
    spells: ['Calming Visage'],
    from: 'Player takes on a non-threatening visage.',
    to: 'Someone takes on a non-threatening visage.',
    hits: 2,
    attribution: 'db',
    evidence: 'A JOIN: Glamorous Visage owns the sentence. 1 + 1 lines of it, none beside a cast line.'
  },
  {
    spells: ['Haunting Visage'],
    from: 'Player takes on a threatening visage.',
    to: 'Someone takes on a threatening visage.',
    hits: 1,
    attribution: 'db',
    evidence: 'A JOIN: Horrifying Visage owns the sentence. 0 + 1 lines of it, not beside a cast line.'
  },
  {
    spells: ['Blessing of Aegolism'],
    from: "'s eye gleams with the power of Aegolism.",
    to: "Someone's eye gleams with the power of Aegolism.",
    hits: 0,
    attribution: 'db',
    evidence: 'A JOIN: Aegolism owns the sentence. Neither log has printed it, so no line moves.'
  }
]
