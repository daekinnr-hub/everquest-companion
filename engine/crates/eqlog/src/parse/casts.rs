//! The cast lifecycle, charm and crowd control, buff fades, pet ownership, stances, gems, the
//! illusion click-off, rogue poisons, the DB-gated buff events, and — matched last of all —
//! spell-landing emotes.

use crate::event::{Ev, Key, Kind};
use crate::names::{id_key, norm};
use crate::spelldb::SpellDb;
use crate::stems::cc_stems_test;
use regex::Regex;
use std::collections::HashMap;

use super::data::{POISON_BY_COAT_MSG, POISON_DRY_MSG, POISON_PROCS};
use super::needles::Needle;
use super::Ctx;

/// The six exact sentences a pet speaks out loud, in order.
const PET_SAY_LINES: [(&str, &str); 6] = [
    ("follow", "Following you, Master."),
    ("regroup", "Now regrouping, master."),
    ("calm", "Sorry, Master... calming down."),
    (
        "hold",
        "Now holding, Master.  I will not start new attacks until ordered.",
    ),
    ("comply", "As you wish, oh great one."),
    (
        "illegalTarget",
        "I beg forgiveness, Master.  That is not a legal target.",
    ),
];

const CAST_RESUMED_LINE: &str = "You regain your concentration and continue your casting.";

pub struct CastRes {
    charm: Regex,
    uncharm: Regex,
    cc_apply: Regex,
    cc_wake: Regex,
    pet_claim: Regex,
    pet_say: Regex,
    pet_leader: Regex,
    cast_begin: Regex,
    other_cast_begin: Regex,
    cast_fizzle: Regex,
    cast_interrupt: Regex,
    other_cast_fizzle: Regex,
    other_cast_interrupt: Regex,
    song_close: Regex,
    buff_fade_pet: Regex,
    buff_fade_self: Regex,
    aa_activate: Regex,
    stance: Regex,
    invocation: Regex,
    memorize_begin: Regex,
    memorize_done: Regex,
    forget: Regex,
    spell_set: Regex,
    emote_self: Regex,
    emote_pet: Regex,
    coat_other_named: Regex,
    coat_other_generic: Regex,
    /// Last word of every proc emote to the emotes that end with it.
    proc_by_last_word: HashMap<&'static str, Vec<usize>>,
    say_kind_by_text: HashMap<&'static str, &'static str>,
}

impl Default for CastRes {
    fn default() -> Self {
        Self::new()
    }
}

impl CastRes {
    pub fn new() -> Self {
        let s = crate::jsstr::JS_S;
        let six = PET_SAY_LINES
            .iter()
            .map(|(_, sentence)| regex::escape(sentence))
            .collect::<Vec<_>>()
            .join("|");
        let mut proc_by_last_word: HashMap<&'static str, Vec<usize>> = HashMap::new();
        for (i, p) in POISON_PROCS.iter().enumerate() {
            let w = match p.suffix.rfind(' ') {
                Some(at) => &p.suffix[at + 1..],
                None => p.suffix,
            };
            proc_by_last_word.entry(w).or_default().push(i);
        }
        CastRes {
            charm: Regex::new(r"^(.+?) has been charmed\.$").unwrap(),
            uncharm: Regex::new(r"^Your (.+?) spell has worn off of (.+?)\.$").unwrap(),
            cc_apply: Regex::new(r"^(.+?) has been (mesmerized|enthralled|entranced|ensnared)\.$")
                .unwrap(),
            cc_wake: Regex::new(r"^(.+?) has been awakened by (.+?)\.$").unwrap(),
            pet_claim: Regex::new(
                r"^(.+?) told you, '(?:Attacking .+ Master|I am unable to wake .+?, Master)\.'$",
            )
            .unwrap(),
            pet_say: Regex::new(&format!(r"^(.+?) says, '({six})'$")).unwrap(),
            pet_leader: Regex::new(r"^(.+?) says, 'My leader is (.+?)\.'$").unwrap(),
            cast_begin: Regex::new(r"^You begin (casting|singing) (.+?)\.$").unwrap(),
            other_cast_begin: Regex::new(r"^(.+?) begins (?:casting|singing) (.+?)\.$").unwrap(),
            cast_fizzle: Regex::new(r"^Your (.+?) spell fizzles!$").unwrap(),
            cast_interrupt: Regex::new(r"^Your (.+?) spell is interrupted\.$").unwrap(),
            // Lazy caster: a spell name may hold `'s` (`Kragg's Salve`), a name never does.
            other_cast_fizzle: Regex::new(r"^(.+?)'s (.+?) spell fizzles!$").unwrap(),
            other_cast_interrupt: Regex::new(r"^(.+?)'s (.+?) spell is interrupted\.$").unwrap(),
            song_close: Regex::new(r"^You miss a note, bringing your (.+?) to a close!$").unwrap(),
            buff_fade_pet: Regex::new(r"^Your pet's (.+?) spell has worn off\.$").unwrap(),
            buff_fade_self: Regex::new(r"^Your (.+?) spell has worn off\.$").unwrap(),
            aa_activate: Regex::new(r"^You activate (.+?)\.$").unwrap(),
            stance: Regex::new(r"^You assume an? (.+?) stance\.$").unwrap(),
            invocation: Regex::new(r"^You begin reciting the (.+?) invocation\.$").unwrap(),
            memorize_begin: Regex::new(r"^Beginning to memorize (.+?)\.\.\.$").unwrap(),
            memorize_done: Regex::new(r"^You have finished memorizing (.+?)\.$").unwrap(),
            forget: Regex::new(r"^You forget (.+?)\.$").unwrap(),
            spell_set: Regex::new(r"^Spell set (.+?) (saved|loaded|deleted)\.$").unwrap(),
            emote_self: Regex::new(r"^You (?:feel|look|sense|seem)(?-u:\b)[^.]*\.$").unwrap(),
            emote_pet: Regex::new(
                r"^([A-Z][A-Za-z'`]*(?: [A-Za-z'`]+)*) (?:feels|looks|seems)(?-u:\b)[^.]*\.$",
            )
            .unwrap(),
            coat_other_named: Regex::new(r"^(.+?) coats their blades in (.+?)!$").unwrap(),
            coat_other_generic: Regex::new(&format!(r"^(.+?){s}?coats their blades in poison\.$"))
                .unwrap(),
            proc_by_last_word,
            say_kind_by_text: PET_SAY_LINES.iter().map(|(k, s)| (*s, *k)).collect(),
        }
    }
}

/// `You begin casting|singing <Spell>.` — the player's own cast, with the verb kept.
fn own_cast_begin(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    let Some(m) = r.cast_begin.captures(c.text) else {
        return false;
    };
    out.begin(Kind::CastBegin);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Spell, crate::jsstr::js_trim(&m[2]));
    // Absent rather than false for a cast.
    if &m[1] == "singing" {
        out.b(Key::Sung, true);
    }
    true
}

/// `<Name>'s <Spell> spell is interrupted.` / `<Name>'s <Spell> spell fizzles!` — somebody else's
/// cast (a player's or a mob's) ending short of landing, `reason` `interrupted` or `fizzled`.
/// 47,857 and 558 lines in the owner's logs (Aug 12 to Dec 13), every one unknown until 2026-12-13.
fn other_cast_failed(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    for (gate, re, reason) in [
        (Needle::SpellFizzles, &r.other_cast_fizzle, "fizzled"),
        (Needle::Interrupted, &r.other_cast_interrupt, "interrupted"),
    ] {
        if c.has(gate) {
            if let Some(m) = re.captures(c.text) {
                out.begin(Kind::OtherCastFailed);
                out.envelope(c.seq, c.ts, c.raw);
                out.s(Key::Caster, &norm(&m[1]));
                out.s(Key::Spell, crate::jsstr::js_trim(&m[2]));
                out.s(Key::Reason, reason);
                return true;
            }
        }
    }
    false
}

pub fn classify_cast_lifecycle(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    let text = c.text;
    if text.starts_with("You begin ") && own_cast_begin(r, c, out) {
        return true;
    }
    if c.has(Needle::BeginsCasting) || c.has(Needle::BeginsSinging) {
        if let Some(m) = r.other_cast_begin.captures(text) {
            if id_key(&m[1]) != "you" {
                out.begin(Kind::OtherCastBegin);
                out.envelope(c.seq, c.ts, c.raw);
                out.s(Key::Caster, &norm(&m[1]));
                out.s(Key::Spell, crate::jsstr::js_trim(&m[2]));
                return true;
            }
        }
    }
    // The three ways a cast ends short of landing, each a substring gate over one regex. A song
    // does not print `Your <X> spell is interrupted.`: a bard who moves or is hit mid-song gets
    // `You miss a note, bringing your <X> to a close!` (190 lines over 6 songs in the owner's
    // 2026-09-25 log, every one preceded by `You begin singing <X>.`), and it is the same event.
    for (gate, re, kind) in [
        (Needle::SpellFizzles, &r.cast_fizzle, Kind::CastFizzle),
        (
            Needle::Interrupted,
            &r.cast_interrupt,
            Kind::CastInterrupted,
        ),
        (Needle::ToAClose, &r.song_close, Kind::CastInterrupted),
    ] {
        if c.has(gate) {
            if let Some(m) = re.captures(text) {
                out.begin(kind);
                out.envelope(c.seq, c.ts, c.raw);
                out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
                return true;
            }
        }
    }
    if !text.starts_with("Your ") && other_cast_failed(r, c, out) {
        return true;
    }
    if text == CAST_RESUMED_LINE {
        out.begin(Kind::CastResumed);
        out.envelope(c.seq, c.ts, c.raw);
        return true;
    }
    false
}

/// Charm application, with the DB-gated candidate list.
pub fn classify_charm(r: &CastRes, db: Option<&SpellDb>, c: &Ctx, out: &mut Ev) -> bool {
    if c.has(Needle::HasBeenCharmed) {
        let Some(m) = r.charm.captures(c.text) else {
            return false;
        };
        let cands = db.and_then(|db| db.match_cast_on_other(c.text));
        out.begin(Kind::Charm);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Mob, &norm(&m[1]));
        if let Some((entry, _)) = cands {
            let db = db.expect("a hit implies a db");
            out.cands_nd(
                Key::Candidates,
                entry
                    .cands
                    .iter()
                    .map(|&i| (db.entry(i).name.clone(), db.entry(i).duration_ms)),
            );
        }
        return true;
    }
    classify_non_enchanter_charm(db, c, out)
}

/// `<mob> blinks.` / `<mob> moans.` — admitted only when the DB's candidate list is entirely
/// charm-family, so a future scrape shrinks the rule rather than misfiling.
fn classify_non_enchanter_charm(db: Option<&SpellDb>, c: &Ctx, out: &mut Ev) -> bool {
    if !c.text.ends_with(" blinks.") && !c.text.ends_with(" moans.") {
        return false;
    }
    let Some(db) = db else { return false };
    let Some((entry, target)) = db.match_cast_on_other(c.text) else {
        return false;
    };
    if entry.cands.is_empty()
        || !entry
            .cands
            .iter()
            .all(|&i| db.is_charm_spell(&db.entry(i).name))
    {
        return false;
    }
    out.begin(Kind::Charm);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Mob, &norm(&target));
    out.cands_nd(
        Key::Candidates,
        entry
            .cands
            .iter()
            .map(|&i| (db.entry(i).name.clone(), db.entry(i).duration_ms)),
    );
    true
}

/// "worn off" — uncharm, CC refresh or named-target fade, else the targetless self/pet fade.
pub fn classify_worn_off(r: &CastRes, db: Option<&SpellDb>, c: &Ctx, out: &mut Ev) -> bool {
    let text = c.text;
    if c.has(Needle::WornOffOf) {
        let Some(m) = r.uncharm.captures(text) else {
            return false;
        };
        let is_charm = match db {
            Some(db) => db.is_charm_spell(&m[1]),
            // With no DB installed, the charm test is the stem roster itself.
            None => crate::stems::charm_stems_test(&m[1]),
        };
        if is_charm {
            out.begin(Kind::Uncharm);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Mob, &norm(&m[2]));
            out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
            return true;
        }
        if cc_stems_test(&m[1]) {
            out.begin(Kind::Cc);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Mob, &norm(&m[2]));
            out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
            out.b(Key::Refresh, true);
            return true;
        }
        out.begin(Kind::BuffFade);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
        out.s(Key::Target, &norm(&m[2]));
        return true;
    } else if c.has(Needle::WornOffStop) {
        if let Some(m) = r.buff_fade_pet.captures(text) {
            out.begin(Kind::BuffFade);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
            out.s(Key::Target, "pet");
            return true;
        }
        if let Some(m) = r.buff_fade_self.captures(text) {
            out.begin(Kind::BuffFade);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
            return true;
        }
    }
    false
}

/// Crowd-control application (mez/root, not charm), with the DB-gated candidate list.
pub fn classify_cc_apply(r: &CastRes, db: Option<&SpellDb>, c: &Ctx, out: &mut Ev) -> bool {
    if !c.has(Needle::HasBeen) {
        return false;
    }
    let Some(m) = r.cc_apply.captures(c.text) else {
        return false;
    };
    let hit = db.and_then(|db| db.match_cast_on_other(c.text));
    out.begin(Kind::Cc);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Mob, &norm(&m[1]));
    out.s(Key::Verb, &m[2]);
    if let Some((entry, _)) = hit {
        let db = db.expect("a hit implies a db");
        out.cands_nd(
            Key::Candidates,
            entry
                .cands
                .iter()
                .map(|&i| (db.entry(i).name.clone(), db.entry(i).duration_ms)),
        );
    }
    true
}

pub fn classify_cc_wake(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    if !c.has(Needle::HasBeenAwakenedBy) {
        return false;
    }
    let Some(m) = r.cc_wake.captures(c.text) else {
        return false;
    };
    out.begin(Kind::CcWake);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Mob, &norm(&m[1]));
    out.s(Key::By, &norm(&m[2]));
    true
}

pub fn classify_pet_claim(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    if !c.has(Needle::ToldYou) {
        return false;
    }
    let Some(m) = r.pet_claim.captures(c.text) else {
        return false;
    };
    out.begin(Kind::PetClaim);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Name, &norm(&m[1]));
    out.s(Key::Via, "tell");
    true
}

pub fn classify_pet_say(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    if !c.has(Needle::Says) {
        return false;
    }
    let Some(m) = r.pet_say.captures(c.text) else {
        return false;
    };
    let Some(say) = r.say_kind_by_text.get(&m[2]) else {
        return false;
    };
    out.begin(Kind::PetSay);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Name, &norm(&m[1]));
    out.s(Key::Say, say);
    true
}

/// `<Name> says, 'My leader is <You>.'` — the `/pet who leader` answer, which binds.
/// `<pet> says, 'My leader is <owner>.'`: yours when the owner is you (`petClaim`), somebody
/// else's when the owner is a player-shaped name (`allyPetLeader`), in that order. One capture
/// answers both, and `character_key` is the character's trimmed, lowercased name, lowered once by
/// the parser rather than on every such line (the two used to capture and lower twice).
pub fn classify_pet_leaders(
    r: &CastRes,
    character_key: Option<&str>,
    c: &Ctx,
    out: &mut Ev,
) -> bool {
    let Some(self_key) = character_key else {
        return false;
    };
    if !c.has(Needle::SaysMyLeaderIs) {
        return false;
    }
    let Some(m) = r.pet_leader.captures(c.text) else {
        return false;
    };
    let owner = &m[2];
    if owner.to_lowercase() == self_key {
        out.begin(Kind::PetClaim);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Name, &norm(&m[1]));
        out.s(Key::Via, "leader");
        return true;
    }
    if !crate::names::is_player_shaped_name(owner) {
        return false;
    }
    out.begin(Kind::AllyPetLeader);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Pet, &norm(&m[1]));
    out.s(Key::Owner, &norm(owner));
    true
}

pub fn classify_aa_activate(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    if !c.text.starts_with("You activate ") {
        return false;
    }
    let Some(m) = r.aa_activate.captures(c.text) else {
        return false;
    };
    out.begin(Kind::AaActivate);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Name, crate::jsstr::js_trim(&m[1]));
    true
}

pub fn classify_stance(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    if c.text.starts_with("You assume ") {
        if let Some(m) = r.stance.captures(c.text) {
            out.begin(Kind::StanceChange);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Stance, &crate::jsstr::js_trim(&m[1]).to_lowercase());
            return true;
        }
    }
    if c.text.starts_with("You begin reciting ") {
        if let Some(m) = r.invocation.captures(c.text) {
            out.begin(Kind::InvocationChange);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(
                Key::Invocation,
                &crate::jsstr::js_trim(&m[1]).to_lowercase(),
            );
            return true;
        }
    }
    classify_arte(c, out)
}

/// 15638 `You cease the arte.` (no `arte`) and 15642/15644/15646 `You enact the <name> arte.`
/// (`triumvirate`, `summoner`, `unyielding defensive`): the client's own text (`eqstr_us.txt`),
/// built before a logged line. An Arte suppresses the stance or invocation, so it is a choice of the
/// same kind; the fold reads it as a change of the pet allowance (`petcap.rs`).
fn classify_arte(c: &Ctx, out: &mut Ev) -> bool {
    if c.text == ARTE_CEASE {
        out.begin(Kind::ArteChange);
        out.envelope(c.seq, c.ts, c.raw);
        return true;
    }
    let Some(name) = (c.text.strip_prefix(ARTE_ENACT))
        .and_then(|rest| rest.strip_suffix(" arte."))
        .map(crate::jsstr::js_trim)
        .filter(|name| !name.is_empty())
    else {
        return false;
    };
    out.begin(Kind::ArteChange);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Arte, &name.to_lowercase());
    true
}

const ARTE_CEASE: &str = "You cease the arte.";
const ARTE_ENACT: &str = "You enact the ";

/// The memorize / forget / spell-set family. Each of the four prefixes returns, match or not.
pub fn classify_spell_gems(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    let text = c.text;
    if text.starts_with("You forget ") {
        let Some(m) = r.forget.captures(text) else {
            return false;
        };
        out.begin(Kind::SpellForget);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
        return true;
    }
    if text.starts_with("You have finished memorizing ") {
        let Some(m) = r.memorize_done.captures(text) else {
            return false;
        };
        out.begin(Kind::SpellMemorize);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
        out.b(Key::Done, true);
        return true;
    }
    if text.starts_with("Beginning to memorize ") {
        let Some(m) = r.memorize_begin.captures(text) else {
            return false;
        };
        out.begin(Kind::SpellMemorize);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Spell, crate::jsstr::js_trim(&m[1]));
        out.b(Key::Done, false);
        return true;
    }
    if text.starts_with("Spell set ") {
        if let Some(m) = r.spell_set.captures(text) {
            out.begin(Kind::SpellSet);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Set, crate::jsstr::js_trim(&m[1]));
            out.s(Key::Action, &m[2]);
            return true;
        }
    }
    false
}

pub fn classify_illusion_fade(c: &Ctx, out: &mut Ev) -> bool {
    if c.text != "Your illusion fades." {
        return false;
    }
    out.begin(Kind::IllusionFade);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Target, "self");
    true
}

/// Rogue poisons, coat half: first- and third-person.
pub fn classify_poison_coat(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    let text = c.text;
    if text.starts_with("You coat your blades ") && text.ends_with('.') {
        // An unknown coat line is still a coat — say so, decline to name the poison.
        let p = POISON_BY_COAT_MSG.iter().find(|(msg, _, _)| *msg == text);
        out.begin(Kind::PoisonCoat);
        out.envelope(c.seq, c.ts, c.raw);
        match p {
            Some((_, name, group)) => {
                out.s(Key::Poison, name);
                out.s(Key::Group, group);
            }
            None => {
                out.s(Key::Poison, "unknown");
                out.s(Key::Group, "unknown");
            }
        }
        out.s(Key::Who, "you");
        return true;
    }
    if c.has(Needle::CoatsTheirBladesIn) {
        if let Some(m) = r.coat_other_named.captures(text) {
            let probe = format!("You coat your blades in {}.", crate::jsstr::js_trim(&m[2]));
            let p = POISON_BY_COAT_MSG.iter().find(|(msg, _, _)| *msg == probe);
            out.begin(Kind::PoisonCoat);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Poison, p.map_or("unknown", |(_, name, _)| name));
            out.s(Key::Group, p.map_or("unknown", |(_, _, group)| group));
            out.s(Key::Who, &norm(&m[1]));
            return true;
        }
        if let Some(m) = r.coat_other_generic.captures(text) {
            out.begin(Kind::PoisonCoat);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Poison, "unknown");
            out.s(Key::Group, "unknown");
            out.s(Key::Who, &norm(&m[1]));
            return true;
        }
    }
    false
}

/// The proc emote's target (the text before the suffix), or None when this proc doesn't match.
fn poison_proc_target(text: &str, suffix: &str) -> Option<String> {
    let tail = if suffix.starts_with("'s") {
        suffix.to_string()
    } else {
        format!(" {suffix}")
    };
    if !text.ends_with(&tail) || text.len() <= tail.len() {
        return None;
    }
    let t = crate::jsstr::js_trim(&text[..text.len() - tail.len()]);
    if t.is_empty() {
        None
    } else {
        Some(t.to_string())
    }
}

/// Rogue poisons, dry + Strike-proc half.
pub fn classify_poison_proc(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    let text = c.text;
    if let Some((_, group)) = POISON_DRY_MSG.iter().find(|(msg, _)| *msg == text) {
        out.begin(Kind::PoisonDry);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Group, group);
        return true;
    }
    if !(text.ends_with('!') || text.ends_with('.')) {
        return false;
    }
    let last_word = match text.rfind(' ') {
        Some(at) => &text[at + 1..],
        None => text,
    };
    let Some(cands) = r.proc_by_last_word.get(last_word) else {
        return false;
    };
    for &i in cands {
        let p = &POISON_PROCS[i];
        if let Some(target) = poison_proc_target(text, p.suffix) {
            out.begin(Kind::PoisonProc);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Strike, p.strikes[0]);
            out.strs(
                Key::Candidates,
                &p.strikes.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            );
            out.s(Key::Effect, p.effect);
            out.s(Key::Target, &norm(&target));
            return true;
        }
    }
    false
}

/// `spell`, `illusion` and `durationMs` come from the first candidate.
fn buff_apply_event(db: &SpellDb, c: &Ctx, out: &mut Ev, target: &str, cands: &[usize]) {
    let first = db.entry(cands[0]);
    out.begin(Kind::BuffApply);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Target, target);
    out.s(Key::Spell, &first.name);
    out.b(Key::Illusion, first.illusion);
    out.i_or_null(Key::DurationMs, first.duration_ms);
    out.cands_ndi(
        Key::Candidates,
        cands.iter().map(|&i| {
            let s = db.entry(i);
            (s.name.clone(), s.duration_ms, s.illusion)
        }),
    );
}

/// Message-driven buff events — DB-gated, additive. With no DB these never fire.
pub fn classify_db_buff(db: Option<&SpellDb>, c: &Ctx, out: &mut Ev) -> bool {
    let Some(db) = db else { return false };
    if let Some(cands) = db.cast_on_you(c.text) {
        if !cands.is_empty() {
            let cands = cands.to_vec();
            buff_apply_event(db, c, out, "self", &cands);
            return true;
        }
    }
    if let Some(worn) = db.wears_off(c.text) {
        if !worn.is_empty() {
            out.begin(Kind::BuffWearOff);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Spell, &db.entry(worn[0]).name);
            out.strs(
                Key::Candidates,
                &worn
                    .iter()
                    .map(|&i| db.entry(i).name.clone())
                    .collect::<Vec<_>>(),
            );
            out.s(Key::Target, "self");
            return true;
        }
    }
    if let Some((entry, target)) = db.match_cast_on_other(c.text) {
        let cands = entry.cands.clone();
        buff_apply_event(db, c, out, &norm(&target), &cands);
        return true;
    }
    false
}

/// Spell-landing emotes — matched last so they never shadow a real family.
pub fn classify_spell_emote(r: &CastRes, c: &Ctx, out: &mut Ev) -> bool {
    if c.text.starts_with("You ") {
        if r.emote_self.is_match(c.text) {
            out.begin(Kind::SpellEmote);
            out.envelope(c.seq, c.ts, c.raw);
            out.s(Key::Subject, "self");
            out.s(Key::Text, c.text);
            return true;
        }
        return false;
    }
    let Some(m) = r.emote_pet.captures(c.text) else {
        return false;
    };
    if id_key(&m[1]) == "you" {
        return false;
    }
    out.begin(Kind::SpellEmote);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Subject, &norm(&m[1]));
    out.s(Key::Text, c.text);
    true
}
