//! Attribution + routing — where a parsed combat line lands (`src/main/combat/routing.ts`, plus
//! `otherRouting.ts` and `allyRouting.ts`, the two doors it offers a line it drops).
//!
//! `classify()` is the pure attribution decision (you / your pet / a group-mate / incoming / not our
//! fight); the `route_*` functions fold the line into the current encounter and the zone aggregate
//! under that verdict, refresh the presence axis, and engage what needs engaging. Nothing here
//! decides when a fight opens or closes — that is `lifecycle.rs`.
//!
//! The three doors are asked in a fixed order and each sees only what the one before it declined:
//! `classify` decides YOUR rows, `route_other_*` records every other combatant the log names, and
//! `route_ally_pet_*` credits somebody else's charm pet. Half a ladder mis-files a pet's damage,
//! which mis-fills `engaged`, which mis-segments the fight.
//!
//! `classify` is pure and is asked three times per line (the damage, miss and resist probes), so it
//! never also asks "…and if not, whose is it?" — an `Ignore` verdict is an OFFER to the two models
//! below, not a disposal. That leaves the roster with the engagement licence and the Group scope,
//! neither of which can move a number, which is what makes "a wrong roster can hide a row but never
//! corrupt a number" true rather than aspirational.
//!
//! An `other` or ally-pet row is AGGREGATE-ONLY: it opens no encounter, extends none, engages no
//! hostile, refreshes no presence, resolves no world instance and bumps no target ledger. One
//! friendly in `engaged` is enough to merge three pulls into a single segment.

use crate::combat::aggregate::{Agg, DamageEvent, MissFold, MissType, SourceKind, SourceRef};
use crate::combat::ally::{AllyBind, AllyVia};
use crate::combat::encounter::{TimelineRaw, ACTIVE_MS};
use crate::combat::healing::{HealInput, HealSourceKind, SELF_ROW_ID};
use crate::combat::lifecycle::encounter_for;
use crate::combat::procdetect::base_lane_name;
use crate::combat::state::EngineState;
use crate::combat::world::{PetKind, Resolved};
use eqlog::names::{id_key_ref, is_summoned_pet_name, warder_owner};
use std::borrow::Cow;

/// How a damage event `A → B` is attributed given the pet-name set.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Attribution {
    OutYou,
    OutPet {
        pet_key: String,
        pet_name: String,
        ambiguous: bool,
    },
    OutMember,
    Incoming,
    Ignore,
}

/// The three outgoing row kinds, as the damage / miss / resist paths name them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OutKind {
    You,
    Pet,
    Member,
}

impl Attribution {
    fn out_kind(&self) -> OutKind {
        match self {
            Attribution::OutYou => OutKind::You,
            Attribution::OutMember => OutKind::Member,
            _ => OutKind::Pet,
        }
    }
}

/// The attribution decision. Everything the combat model books passes through here.
///
///   You → pet-name : always outgoing to a hostile twin, never dropped as friendly fire.
///   pet-name → You : always incoming.
///   pet-name → same-name (A == B) : pet outgoing, but AMBIGUOUS — it could be your pet hitting a
///     hostile twin or a hostile twin hitting your pet. Attribute to the pet and flag it.
///   pet-name → a known player or a group-mate : IGNORE. Either the "pet" was never ours or this is
///     a duel; booking it would credit us the damage and enter that player into `engaged` as a
///     hostile, which keeps pulls from ever closing.
///   member → other : outgoing, as that member's own row.
///   member → You : IGNORED, not incoming — the incoming meter answers "what is hitting me", which
///     in this game means hostiles.
///   any mob → member : IGNORED. Incoming-on-members is a real feature and out of scope.
pub fn classify(st: &EngineState, attacker: &str, target: &str) -> Attribution {
    // Borrowed: this is the busiest identity question in the fold, and every answer but `OutPet` is
    // dropped after a comparison or a set lookup. Only the branch that retains the key pays for it.
    let a_key = id_key_ref(attacker);
    let b_key = id_key_ref(target);
    if a_key == "you" {
        // You → anything (including a pet name, which is then a hostile twin) is outgoing.
        return if b_key == "you" {
            Attribution::Ignore
        } else {
            Attribution::OutYou
        };
    }
    let b_you = b_key == "you";
    if st.pet_names.contains(a_key.as_ref()) {
        if b_you {
            return Attribution::Incoming; // pet-name → You is always incoming
        }
        if st.known_players.contains(b_key.as_ref()) || st.roster.admitted.contains(b_key.as_ref())
        {
            return Attribution::Ignore; // …but never AT a player, nor at a group-mate
        }
        if st.world.ambiguous_charm(&a_key, a_key == b_key)
            || (a_key != b_key && st.is_own_pet_target(&b_key))
        {
            return Attribution::Ignore;
        }
        let ambiguous = a_key == b_key; // same-name twin: cannot tell pet from twin
        return Attribution::OutPet {
            pet_key: a_key.into_owned(),
            pet_name: attacker.to_string(),
            ambiguous,
        };
    }
    // A group member is the attacker. Checked before the incoming rule so a member's hit on you is
    // dropped rather than filed as an enemy's; checked after the pet rules so a charmed mob that
    // shares a member's name still attributes as your pet.
    if st.roster.admitted.contains(a_key.as_ref()) {
        if b_you || st.pet_names.contains(b_key.as_ref()) {
            return Attribution::Ignore;
        }
        if st.known_players.contains(b_key.as_ref()) || st.roster.admitted.contains(b_key.as_ref())
        {
            return Attribution::Ignore;
        }
        return Attribution::OutMember;
    }
    if b_you {
        return Attribution::Incoming;
    }
    // Attacker not one of ours, target not you — offered to the two models below, not disposed of.
    Attribution::Ignore
}

/// The meter row for a combatant other than you — a group member or anyone else the log named.
///
/// One id namespace for both: the person you fought beside for ten minutes and then invited into
/// your group must be ONE bar, not one per provenance. `Agg::reid` upgrades the stored kind when the
/// roster catches up; the id never moves, so no total splits.
///
/// Keyed by NAME, not by instance — the pet rule deliberately inverted: resolving mints a world
/// instance, and a player-shaped instance can be engaged, retired, aged out and counted as hostile
/// presence. The canonical name gives one stable row and touches the world model not at all.
///
/// The name prefers the roster's spelling (the one a user has seen in the popover), then the
/// recorded spelling, then the line's own — world-model law 2 in ladder form.
fn other_source(st: &EngineState, attacker: &str, key: &str, member: bool) -> SourceRef {
    let listed = st.roster.names.get(key).map(String::as_str);
    let spelled = listed
        .or_else(|| st.others.name_of(key))
        .unwrap_or(attacker);
    // A name from the game's summoned-pet table that nobody has claimed is shown as what it is,
    // not as a person (2026-11-20). The roster's word wins: a name it lists is somebody the game
    // or the user called a group member, whatever the name looks like.
    let name = if !member && listed.is_none() && is_summoned_pet_name(key) {
        unclaimed_pet_label(spelled)
    } else {
        spelled.to_string()
    };
    SourceRef {
        id: format!("member:{key}"),
        name,
        kind: if member {
            SourceKind::Member
        } else {
            SourceKind::Other
        },
    }
}

/// The row label of a summoned pet no line has given an owner. The ally-pet row reads
/// `Pet (Jeber) - Malkil`; this is the same row before anyone is named.
pub fn unclaimed_pet_label(name: &str) -> String {
    format!("Pet ({name}) - owner unknown")
}

/// The outgoing meter row for an attributed you/pet/member action — the triple the damage, miss and
/// resist paths all need and all resolve identically. A pet resolves to its pet INSTANCE so twin
/// pets stay distinct.
fn out_source(st: &mut EngineState, attacker: &str, kind: OutKind, ts: i64) -> SourceRef {
    match kind {
        OutKind::You => SourceRef {
            id: "you".to_string(),
            name: "You".to_string(),
            kind: SourceKind::You,
        },
        OutKind::Member => other_source(st, attacker, &id_key_ref(attacker), true),
        OutKind::Pet => {
            st.world.note_pet_acted(attacker, ts);
            let inst = match st.world.pet_instance(attacker) {
                Some(i) => i,
                None => st.resolve(attacker, ts, true),
            };
            pet_source(inst, st.player_key.as_deref())
        }
    }
}

/// Your pet's meter row: the one id its swings book under, and the one a claim moves its earlier
/// recorded row to (`ingest.rs bind_pet_claim`).
pub(crate) fn pet_source(inst: Resolved, player_key: Option<&str>) -> SourceRef {
    let own_warder = inst.pet_kind == Some(PetKind::Summoned)
        && warder_owner(inst.name_key()).is_some_and(|owner| Some(owner) == player_key);
    SourceRef {
        id: format!("pet:{}", inst.instance_id),
        name: inst.label,
        kind: if own_warder {
            SourceKind::SummonedWarder
        } else {
            SourceKind::Pet
        },
    }
}

/// Engage an instance as a hostile of this encounter — the one door into `engaged`, and therefore
/// the one thing that can veto closure.
///
/// Neither a known player nor a group member walks through it. `engaged` membership is what closure
/// polls for "is anything still alive in this fight", so a friendly — who does not die on our
/// schedule — would hold a pull open indefinitely. Members reach this function on the ordinary
/// outgoing path via `You → <member>`: a member's TARGET engages, the member never does.
fn engage_hostile(st: &mut EngineState, inst: &Resolved, ts: i64) {
    let name_key = inst.name_key();
    if st.is_known_player(name_key) || st.is_member(name_key) {
        return;
    }
    let Some(enc) = st.current.as_mut() else {
        return;
    };
    enc.engage(&inst.instance_id, ts);
}

/// Resolve the defender's label. The CALL is not optional even where nothing reads the result:
/// `defender_label` resolves through the world model, which retires stale instances and adopts the
/// sighting's casing as the instance display — and that display is what the next `bump_target`
/// freezes into a fight's name.
///
/// Without a fresh encounter the raw name stands and the world model is not touched at all.
fn note_defender(st: &mut EngineState, target: &str, ts: i64) -> String {
    if st.fresh_encounter_id(ts) {
        st.defender_label(target, ts)
    } else {
        target.to_string()
    }
}

/// Push one instant onto the FRESH encounter's ring, or nothing at all when no fight is open. The
/// gate is the caller's, mirrored here so no path can push into a stale fight.
fn push_fresh_timeline(st: &mut EngineState, ts: i64, rec: TimelineRaw) {
    if let Some(enc) = st.fresh_encounter(ts) {
        EngineState::push_timeline(enc, rec);
    }
}

/// Fold into the open encounter's aggregate and the zone aggregate alike — the pair every routing
/// path writes, and never one without the other.
fn both(st: &mut EngineState, ts: i64, fresh_only: bool, f: impl Fn(&mut Agg)) {
    // The open fight's counter names the span a row's own clock is in (`OwnClock`); 0 is no fight.
    let fight = if st.current.is_some() { st.seq } else { 0 };
    let enc = if fresh_only {
        st.fresh_encounter(ts)
    } else {
        st.current.as_mut()
    };
    if let Some(enc) = enc {
        enc.agg.at(ts, fight);
        f(&mut enc.agg);
    }
    st.zone_agg.at(ts, fight);
    st.zone_agg.loose.note_fights(st.seq);
    f(&mut st.zone_agg);
}

/// Fold one landed damage line and report the verdict it reached. `None` means the line was ignored
/// before any verdict was needed, which is where the analytics fold returns early.
pub fn route(st: &mut EngineState, ev: &DamageEvent<'_>) -> Option<Attribution> {
    if ev.amount <= 0 {
        return None;
    }
    let at = classify(st, ev.attacker, ev.target);
    // "You hit it", filed once, off the verdict `classify` just reached — here rather than inside
    // `classify`, which is pure and asked by the miss and resist probes too, so a decision that also
    // mutated state would count one swing three times.
    if let Some(row) = super::charm_swings::candidate_row(st, ev.attacker, ev.target, ev.ts) {
        super::aggregate::add_to_source(row, ev, false);
    }
    if at == Attribution::OutYou {
        st.note_struck(&id_key_ref(ev.target), ev.dtype);
    }
    // Before the ignore gate and the outgoing/incoming split: a bound ally pet swinging at YOU
    // classifies as `Incoming` rather than `Ignore`, and that line is the strongest soft-hostile
    // proof there is (a DoT tick on you excepted, see below).
    note_ally_pet_damage_evidence(st, ev);
    // …and the same line for the other model: something that landed damage on you is a hostile,
    // whatever its name looks like.
    if at == Attribution::Incoming {
        note_other_hostile(st, ev.attacker);
    }
    if at == Attribution::Ignore {
        st.engage_swing_at_ours(ev.attacker, ev.target, ev.ts);
        // Offered to the two models that read it — the record-everything ladder first, then a third
        // party's charm pet. Both book aggregate-only; what neither claims stays dropped.
        infer_summoned_pet(st, ev.attacker, ev.target, ev.ts);
        if !route_other_damage(st, ev) {
            route_ally_pet_damage(st, ev);
        }
        return Some(at);
    }

    // Twin evidence: You→pet-name, or same-name→same-name, proves a hostile twin co-exists with the
    // pet; ensure the world model has a second instance so the two resolve to distinct identities.
    if at == Attribution::OutYou && st.pet_names.contains(id_key_ref(ev.target).as_ref()) {
        st.world.note_twin_evidence(ev.target, ev.ts);
        st.drain_retirements();
    }
    if matches!(
        &at,
        Attribution::OutPet {
            ambiguous: true,
            ..
        }
    ) {
        st.world.note_twin_evidence(ev.target, ev.ts);
        st.drain_retirements();
    }

    // A DoT tick on you can outlive its caster and its fight: `encounter_for` refuses it then.
    let Some(enc) = encounter_for(st, ev, &at) else {
        route_lone_tick(st, ev);
        return Some(at);
    };
    // Active-time accrual: the gap since the previous attributed hit, capped at `ACTIVE_MS`, so
    // a long lull counts as at most one active tick. The first hit adds 0.
    if let Some(prev) = enc.prev_damage_ts {
        enc.active_ms += (ev.ts - prev).clamp(0, ACTIVE_MS);
    }
    enc.prev_damage_ts = Some(ev.ts);
    enc.last_ts = ev.ts;
    st.last_activity_ts = ev.ts;
    // Zone-session timing: first/last attributed damage in this stay.
    if st.zone_start_ts == 0 {
        st.zone_start_ts = ev.ts;
    }
    st.zone_last_ts = ev.ts;

    if at == Attribution::Incoming {
        route_incoming_damage(st, ev);
    } else {
        route_outgoing_damage(st, ev, &at);
    }
    Some(at)
}

/// A hostile (or the pet) hit YOU. Resolve the attacker to an instance so twins are distinct in the
/// incoming list.
fn route_incoming_damage(st: &mut EngineState, ev: &DamageEvent<'_>) {
    let att = st.resolve(ev.attacker, ev.ts, false);
    both(st, ev.ts, false, |agg| {
        agg.add_inc(&att.instance_id, &att.label, ev)
    });
    engage_hostile(st, &att, ev.ts);
    // An incoming instant lanes under the attacker's skill, so it gets its own row.
    if let Some(enc) = st.current.as_mut() {
        EngineState::push_timeline(
            enc,
            TimelineRaw {
                ts: ev.ts,
                lane: ev.skill.to_string(),
                category: ev.category.to_string(),
                amount: ev.amount,
                crit: ev.crit,
                modifiers: own_mods(ev.modifiers),
                kind: "enemy",
                outcome: None,
                detail: None,
                target: None,
            },
        );
    }
    st.log_lazy(ev.ts, ev.dtype, "enemy", || {
        format!(
            "{} → You  {}{}  {}",
            att.label,
            ev.amount,
            if ev.crit { "*" } else { "" },
            ev.skill
        )
    });
}

/// You, your pet or a group member landed a hit.
fn route_outgoing_damage(st: &mut EngineState, ev: &DamageEvent<'_>, at: &Attribution) {
    let src = out_source(st, ev.attacker, at.out_kind(), ev.ts);
    let mut ambiguous = false;
    if let Attribution::OutPet {
        ambiguous: amb,
        ..
    } = at
    {
        ambiguous = *amb;
        // The pet is trading blows with its target — record that engagement for death case (b).
        st.world
            .note_pet_engagement(ev.attacker, &id_key_ref(ev.target));
    }
    // A member's hit records no pet engagement and no charm evidence: a member is not a pet. The one
    // thing it does beyond its own row is engage its TARGET, because the mob your group-mate is
    // fighting is the mob you are fighting.

    // The game states the damage type on every typed spell line ("… for 53 points of POISON damage
    // by Asp Venom Strike."), so a poison lane is a fact the log printed, not a name-matched guess.
    // Outgoing only, and additive — a second index over damage already counted, so no total moves.
    if ev.dclass == Some("poison") {
        // The ledger is about the venom, not the meter row: a cast-less firing's meter lane carries
        // the origin marker and this counter must not inherit it.
        let venom = base_lane_name(&ev.skill).to_string();
        both(st, ev.ts, false, |agg| {
            agg.procs.add_poison_damage(&venom, ev.amount)
        });
    }
    // Resolve the target to an instance. For a same-name ambiguous pet hit the target is the hostile
    // twin (`prefer_charmed = false` picks it).
    let tgt = st.resolve(ev.target, ev.ts, false);
    both(st, ev.ts, false, |agg| {
        agg.add_out(&src, ev, ambiguous);
        agg.bump_target(&tgt.instance_id, &tgt.label, ev.amount);
    });
    engage_hostile(st, &tgt, ev.ts);
    // The live fight is named after whatever you are presently swinging at; finalize switches to the
    // largest target.
    if let Some(enc) = st.current.as_mut() {
        enc.last_out_target = Some(tgt.label.clone());
        // An outgoing instant lanes under the skill/spell name, and `target` carries the
        // instance-resolved defender label — the same value `bump_target` aggregates under, so the
        // per-mob breakdown can answer "what did I land on THIS mob".
        EngineState::push_timeline(
            enc,
            TimelineRaw {
                ts: ev.ts,
                lane: ev.skill.to_string(),
                category: ev.category.to_string(),
                amount: ev.amount,
                crit: ev.crit,
                modifiers: own_mods(ev.modifiers),
                kind: src.kind.as_str(),
                outcome: None,
                detail: None,
                target: Some(tgt.label.clone()),
            },
        );
    }
    // The ambiguous mark `~` replaces the crit star rather than joining it: "could not attribute
    // cleanly" outranks "it crit".
    let cat = if ambiguous { "ambiguous" } else { ev.dtype };
    let mark = if ambiguous {
        "~"
    } else if ev.crit {
        "*"
    } else {
        ""
    };
    st.log_lazy(ev.ts, cat, src.kind.as_str(), || {
        format!(
            "{} → {}  {}{mark}  {}",
            src.name, tgt.label, ev.amount, ev.skill
        )
    });
}

/// The avoided swing as the aggregates fold it. `skill` stays `Melee` for every miss — that is the
/// accuracy lane — while `verb`/`lane_skill`/`modifiers`/`target` are the amount-free inputs to the
/// round grouper and the modifier tallies. The lane label goes through the same two steps a landed
/// swing does: the parser's melee-skill answer, then the log's statement of which special is live in
/// that verb lane, gated on the attacker being You because the state line is first-person-only.
///
/// Borrowed from the event, like `DamageEvent`: a miss line is a sixth of the owner's log, and
/// owning its five strings cost more than routing it did.
pub struct MissLine<'a> {
    pub ts: i64,
    pub attacker: &'a str,
    pub target: &'a str,
    pub mtype: MissType,
    pub verb: Option<&'a str>,
    /// The parser's own `meleeSkill(verb)` answer, carried on the event.
    pub verb_skill: Option<&'static str>,
    pub modifiers: &'a [&'a str],
}

fn miss_fold<'a>(st: &EngineState, ev: &'a MissLine<'a>, is_you: bool) -> MissFold<'a> {
    let lane_skill = match ev.verb {
        None => None,
        Some(verb) => {
            let special = if is_you {
                st.specials.lane_skill(Some(verb)).map(str::to_string)
            } else {
                None
            };
            special.or_else(|| ev.verb_skill.map(str::to_string))
        }
    };
    MissFold {
        mtype: ev.mtype,
        skill: "Melee",
        verb: ev.verb,
        lane_skill,
        modifiers: ev.modifiers,
        target: ev.target,
        ts: ev.ts,
    }
}

/// Consume a miss (avoided swing) with the same attribution rules as damage. A zero-amount damage
/// probe is synthesized so `classify` is asked exactly the question it was asked for the landed
/// twin; a melee skill name is not in the miss line, so avoided swings bucket under `Melee`.
pub fn route_miss(st: &mut EngineState, ev: &MissLine<'_>) -> Attribution {
    let at = classify(st, ev.attacker, ev.target);
    if !st.charm.idle() {
        let fold = miss_fold(st, ev, false);
        if let Some(row) = super::charm_swings::candidate_row(st, ev.attacker, ev.target, ev.ts) {
            super::aggregate::add_miss_to_source(row, &fold);
        }
    }
    // An ally pet's swing at a friendly proves the break whether or not it connected.
    note_ally_pet_evidence(st, ev.attacker, ev.target, ev.ts);
    if at == Attribution::Ignore {
        st.engage_swing_at_ours(ev.attacker, ev.target, ev.ts);
        // The same two offers the damage path makes, in the same order. No hostile-evidence read on
        // the incoming side: that rung was measured on landed damage, and a swing that connected
        // with nothing is not what was measured.
        infer_summoned_pet(st, ev.attacker, ev.target, ev.ts);
        let fold = miss_fold(st, ev, false);
        if !route_other_miss(st, ev, &fold) {
            route_ally_pet_miss(st, ev, &fold);
        }
        return at;
    }
    let fold = miss_fold(st, ev, at == Attribution::OutYou);
    // Presence: a swing exchanged with an already-engaged mob proves it is still in the fight even
    // though nothing landed. Liveness only; no damage timing moves.
    let who = if at == Attribution::Incoming {
        ev.attacker
    } else {
        ev.target
    };
    st.note_presence(who, ev.ts);

    if at == Attribution::Incoming {
        let att = st.resolve(ev.attacker, ev.ts, false);
        // A mob swinging at you is in the open fight whether or not it connected, as a landed hit
        // engages it (`route_incoming_damage`). Never opens one.
        engage_hostile(st, &att, ev.ts);
        let (id, name) = (att.instance_id, att.label);
        both(st, ev.ts, true, |agg| agg.add_inc_miss(&id, &name, &fold));
        // An incoming swing absorbed by YOUR rune is a mitigation instant and belongs to the healing
        // ledger. `Incoming` means the defender is you (a swing at your pet classifies as `Ignore`),
        // so this can never pick up a pet's or a mob's own rune. The parser emits exactly one event
        // per line whichever regex claims it, so this and `absorbSwing` cannot double-count.
        if ev.mtype == MissType::Absorb {
            both(st, ev.ts, true, |agg| agg.heal.add_absorbed_swing());
        }
        st.log_lazy(ev.ts, "miss", "enemy", || {
            format!("{name} ✕ You ({})", ev.mtype.as_str())
        });
    } else {
        route_outgoing_miss(st, ev, &fold, at.out_kind());
    }
    at
}

/// A miss YOU, your pet or a group member swung.
fn route_outgoing_miss(
    st: &mut EngineState,
    ev: &MissLine<'_>,
    fold: &MissFold<'_>,
    kind: OutKind,
) {
    let src = out_source(st, ev.attacker, kind, ev.ts);
    both(st, ev.ts, true, |agg| agg.add_out_miss(&src, fold));
    // A miss tick lanes under `Melee`. The defender goes through `defender_label` so it matches the
    // instance label the damage path writes; a raw name piles every whiff at a twin onto a bare row.
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(
        st,
        ev.ts,
        TimelineRaw {
            ts: ev.ts,
            lane: "Melee".to_string(),
            category: "melee".to_string(),
            amount: 0,
            crit: false,
            modifiers: Vec::new(),
            kind: src.kind.as_str(),
            outcome: Some("miss"),
            detail: Some(ev.mtype.as_str().to_string()),
            target: Some(tgt_name.clone()),
        },
    );
    st.log_lazy(ev.ts, "miss", src.kind.as_str(), || {
        format!("{} ✕ {tgt_name} ({})", src.name, ev.mtype.as_str())
    });
}

/// Borrowed from the event like `MissLine`: a resist line is routed once and nothing here
/// outlives the call, so the three names are the parser's bytes and not three copies of them.
pub struct ResistLine<'a> {
    pub ts: i64,
    pub caster: &'a str,
    pub target: &'a str,
    pub spell: &'a str,
    pub incoming: bool,
}

/// Whose resisted cast this was, or `None` when it is none of ours. Separate from `classify`
/// because a resist names a CASTER and a TARGET, not an attacker and a defender.
fn resist_caster(st: &EngineState, caster_key: &str) -> Option<OutKind> {
    if caster_key == "you" {
        return Some(OutKind::You);
    }
    if st.pet_names.contains(caster_key) {
        return Some(OutKind::Pet);
    }
    st.is_admitted_member(caster_key).then_some(OutKind::Member)
}

/// Consume a spell RESIST — the caster-side analogue of a miss.
///
/// Resisted detrimental spells are direct spells in the taxonomy, so every resist categorizes as
/// `spell` and sorts into the spell lanes. They carry no amount, so category totals are unaffected;
/// the lane is the display spell name, so a resist tick lands beside landed casts of that spell.
pub fn route_resist(st: &mut EngineState, ev: &ResistLine<'_>) {
    const CATEGORY: &str = "spell";
    // Presence: refresh whichever side is a hostile we are already engaged with — the caster on an
    // incoming resist, the target on our own resisted cast. `note_presence` ignores anything not
    // engaged, so the you/pet side is a no-op.
    let who = if ev.incoming { ev.caster } else { ev.target };
    st.note_presence(who, ev.ts);

    if ev.incoming {
        // You resisted a mob's spell — attribute to the mob (the incoming caster).
        let att = st.resolve(ev.caster, ev.ts, false);
        let (id, name) = (att.instance_id, att.label);
        both(st, ev.ts, true, |agg| {
            agg.add_inc_resist(&id, &name, ev.spell, CATEGORY)
        });
        push_fresh_timeline(
            st,
            ev.ts,
            TimelineRaw {
                ts: ev.ts,
                lane: ev.spell.to_string(),
                category: CATEGORY.to_string(),
                amount: 0,
                crit: false,
                modifiers: Vec::new(),
                kind: "enemy",
                outcome: Some("resist"),
                detail: Some("resisted".to_string()),
                target: Some("You".to_string()),
            },
        );
        st.log_lazy(ev.ts, "resist", "info", || {
            format!("You resisted {name}'s {}", ev.spell)
        });
        return;
    }

    let Some(kind) = resist_caster(st, &id_key_ref(ev.caster)) else {
        // A resisted cast by a combatant the log named — the record-everything ladder, asked of the
        // CASTER because a resist has no attacker/defender pair to classify.
        if route_other_resist(st, ev, CATEGORY) {
            return;
        }
        // A hostile mob's spell resisted by another mob is out of scope, and said so: a line the
        // engine deliberately refused is what the `dropped` role is for.
        st.log_lazy(ev.ts, "resist", "dropped", || {
            format!("{}'s {} resisted by {}", ev.caster, ev.spell, ev.target)
        });
        return;
    };
    let src = out_source(st, ev.caster, kind, ev.ts);
    both(st, ev.ts, true, |agg| {
        agg.add_out_resist(&src, ev.spell, CATEGORY)
    });
    // Same instance resolution as the miss and damage paths: a resisted cast at a twin lands on that
    // twin's per-mob row, not on a bare-named ghost.
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(
        st,
        ev.ts,
        TimelineRaw {
            ts: ev.ts,
            lane: ev.spell.to_string(),
            category: CATEGORY.to_string(),
            amount: 0,
            crit: false,
            modifiers: Vec::new(),
            kind: src.kind.as_str(),
            outcome: Some("resist"),
            detail: Some("resisted".to_string()),
            target: Some(tgt_name.clone()),
        },
    );
    st.log_lazy(ev.ts, "resist", src.kind.as_str(), || {
        format!("{}'s {} resisted by {tgt_name}", src.name, ev.spell)
    });
}

/// Borrowed from the event like `MissLine`: the three readers of a heal line (routing, the death
/// recap, the heal-proc inference) all run inside the one ingest call, and copying the names first
/// was three allocations per heal line of the fold.
pub struct HealLine<'a> {
    pub ts: i64,
    pub target: &'a str,
    pub healer: Option<&'a str>,
    pub amount: i64,
    /// Raw/pre-overheal amount, present only on the `for N (M) hit points` lines.
    pub raw_amount: Option<i64>,
    pub spell: Option<&'a str>,
    pub crit: bool,
}

impl<'a> HealLine<'a> {
    fn input(&self) -> HealInput<'a> {
        HealInput {
            amount: self.amount,
            raw_amount: self.raw_amount,
            spell: self.spell,
            crit: self.crit,
        }
    }
}

/// Consume a heal. A heal on an engaged HOSTILE is enemy healing (it undoes our damage); a heal on
/// You or one of your pets is incoming healing; both also fold into the healing ledger. Your own heal
/// on anyone else (a group mate, their pet) is your output and books on your own row. Heals between
/// other people are ignored for aggregation: the log gives no faction for an arbitrary name.
///
/// Zero-effective heals (`… for 0 (2) hit points …`) are the overheal evidence and belong to the
/// ledger; the `enemy_heal` / `inc_heal` maps keep their `amount <= 0` gate.
pub fn route_heal(st: &mut EngineState, ev: &HealLine<'_>) {
    if ev.amount < 0 {
        return;
    }
    let t_key = id_key_ref(ev.target);
    let healer_key = ev.healer.map(id_key_ref);
    let is_you_tgt = t_key == "you";
    let is_pet_tgt = !is_you_tgt && st.pet_names.contains(t_key.as_ref());

    st.learn_player_key(healer_key.as_deref(), &t_key, is_you_tgt, is_pet_tgt);
    let is_player_tgt = st.player_key.as_deref() == Some(t_key.as_ref());

    // Known-player evidence, ONE direction only: a heal landing on the owner names its healer as a
    // friendly player. The other direction — "`You healed <X>` ⇒ X is a player" — is false in this
    // log, because a player heals their own PETS by name, and a "player" is never a hostile and
    // never a pet's target, so the claim silently deletes real pet damage.
    if (is_you_tgt || is_player_tgt) && healer_key.is_some() {
        st.note_player(healer_key.as_deref());
    }
    if is_you_tgt || is_pet_tgt || is_player_tgt {
        add_friendly_heal(st, ev, healer_key.as_deref());
        return;
    }
    if add_hostile_heal(st, ev, healer_key.as_deref()) {
        return;
    }
    // One line per heal in your own log, so no second angle can count it again.
    if let Some((id, kind)) = outgoing_heal_row(st, healer_key.as_deref(), &t_key) {
        add_outgoing_heal(st, ev, &id, kind);
    }
}

/// The row a heal on somebody else books on, if any (owner rulings 2026-10-26). Yours: any target
/// that is not an engaged hostile. Your pet's: only a pet bound by evidence (a charm still awaiting
/// corroboration is not) healing a roster member or a pet the ally model has bound to one ("if my
/// pet can be truly tracked to me and healed a group mate"). Anything less certain books nothing.
fn outgoing_heal_row(
    st: &EngineState,
    healer_key: Option<&str>,
    t_key: &str,
) -> Option<(String, HealSourceKind)> {
    let hk = healer_key?;
    if hk == SELF_ROW_ID {
        return Some((SELF_ROW_ID.to_string(), HealSourceKind::You));
    }
    let bound_pet = st.pet_names.contains(hk);
    let mates_pet = st
        .ally
        .creditable(t_key)
        .is_some_and(|b| st.is_member(&b.charmer_key));
    (bound_pet && (st.is_member(t_key) || mates_pet))
        .then(|| (format!("heal:{hk}"), HealSourceKind::Pet))
}

/// A heal on somebody else, as the healer's output: per spell, overheal from `(M)` as for a
/// self-heal. Ledger only: `inc_heal` is healing YOU received, and this was not.
fn add_outgoing_heal(st: &mut EngineState, ev: &HealLine<'_>, id: &str, kind: HealSourceKind) {
    let name = ev.healer.unwrap_or("You");
    let input = ev.input();
    both(st, ev.ts, true, |agg| {
        agg.heal.add_friendly(id, name, kind, &input)
    });
}

/// Incoming heal to You (or the player by name) / your pet. The `inc_heal` map keeps its
/// `amount <= 0` gate; the ledger takes the zero-effective lines too, because they are the overheal
/// evidence.
fn add_friendly_heal(st: &mut EngineState, ev: &HealLine<'_>, healer_key: Option<&str>) {
    let hk = healer_key.unwrap_or("unknown").to_string();
    let healer_name = ev.healer.unwrap_or("Unknown");
    if ev.amount > 0 {
        both(st, ev.ts, true, |agg| {
            agg.add_inc_heal(&hk, healer_name, ev.amount)
        });
    }
    // Healing ledger: ranked by HEALER. Row id `you` for self-heals keys the healing meter's primary
    // row the same way the damage meter's is.
    let kind = if hk == "you" {
        HealSourceKind::You
    } else if st.pet_names.contains(&hk) {
        HealSourceKind::Pet
    } else {
        HealSourceKind::Other
    };
    let id = if hk == "you" {
        "you".to_string()
    } else {
        format!("heal:{hk}")
    };
    let input = ev.input();
    both(st, ev.ts, true, |agg| {
        agg.heal.add_friendly(&id, healer_name, kind, &input)
    });
}

/// Consume an announced-but-unvalued heal — `You mend your wounds and heal some damage.`
///
/// It reaches the healing ledger as a COUNT on its own lane and nothing else. Everything the valued
/// path does with an amount is skipped rather than done with a zero: no `inc_heal`, no proc
/// analytics (a 0-amount "Mend proc" is a fabricated observation), no min/max/overheal.
///
/// No world-model evidence is read off it either, unlike every other heal line: the sentence names
/// nobody, so there is nothing to learn and nothing to get wrong.
pub fn route_heal_unstated(st: &mut EngineState, ts: i64, skill: &str) {
    let skill = skill.to_string();
    both(st, ts, true, |agg| agg.heal.add_unstated(&skill));
}

/// One absorption / mitigation line.
pub struct MitigationLine<'a> {
    pub ts: i64,
    /// `rune` · `absorbSwing` · `absorbDamageShield`.
    pub mtype: &'a str,
    pub amount: Option<i64>,
}

/// Consume an absorption / mitigation line — damage PREVENTED, not hit points restored, so it never
/// touches a damage total. It does reach the healing total: rune counters fold in as a row
/// classified `absorbed`, while the two count-only families carry no amount and reach no total.
///
/// These lines never open, join or extend an encounter and never move the damage timeline, the same
/// rule miss and resist follow (law 8). A rune ticking out of combat belongs to the zone lane only.
pub fn route_mitigation(st: &mut EngineState, ev: &MitigationLine) {
    let mtype = ev.mtype.to_string();
    // The amount is required by the regex; a rune with no amount is a count we cannot value.
    let amount = ev.amount.unwrap_or(0);
    both(st, ev.ts, true, |agg| match mtype.as_str() {
        "rune" => {
            if amount > 0 {
                agg.heal.add_rune(amount);
            }
        }
        "absorbSwing" => agg.heal.add_absorbed_swing(),
        _ => agg.heal.add_absorbed_damage_shield(),
    });
}

/// Heal on a hostile instance we are currently engaged with → enemy healing. `true` when it was.
fn add_hostile_heal(st: &mut EngineState, ev: &HealLine<'_>, healer_key: Option<&str>) -> bool {
    let t_key = id_key_ref(ev.target);
    // A known player is never a hostile, so their heals are never enemy healing. Stated here as well
    // as in `engage_hostile` so the two rules cannot disagree.
    if st.is_known_player(&t_key) {
        return false;
    }
    // …and neither is a group member. Stated here rather than left to `engage_hostile`'s refusal
    // because the next line RESOLVES the target, and resolving mints a world instance — a friendly
    // must not acquire one just because somebody healed them.
    if st.is_member(&t_key) {
        return false;
    }
    let inst = st.resolve(ev.target, ev.ts, false);
    let engaged = st
        .current
        .as_ref()
        .is_some_and(|e| e.engaged.contains(&inst.instance_id));
    if !engaged {
        return false;
    }
    if ev.amount > 0 {
        let (id, name) = (inst.instance_id.clone(), inst.label.clone());
        both(st, ev.ts, false, |agg| {
            agg.add_enemy_heal(&id, &name, ev.amount)
        });
    }
    // Counter-healing ledger, ranked by the HEALER (a mob healing itself is its own row). It takes
    // the zero-effective lines the map above refuses, for the reason the friendly side does.
    let hk = healer_key.unwrap_or("unknown").to_string();
    let healer_name = ev.healer.unwrap_or("Unknown");
    let input = ev.input();
    both(st, ev.ts, false, |agg| {
        agg.heal
            .add_hostile(&format!("heal:{hk}"), healer_name, &input)
    });
    // A heal on an engaged hostile proves BOTH ends are still in the fight — the mob receiving it,
    // and (when a second mob cast it) the healer, who may have landed nothing for seconds while
    // healing. Liveness only; enemy healing is an annotation, never damage.
    st.note_presence_id(&inst.instance_id, ev.ts);
    if let Some(name) = ev.healer {
        st.note_presence(name, ev.ts);
    }
    true
}

/// May this name be recorded as a combatant of its own? The refusal ladder in evaluation order,
/// cheapest and most authoritative first, so a busy raid log's mob-vs-mob traffic leaves after one
/// or two lookups.
///
/// `target` matters for exactly one thing: A == B. EQ prints self-damage (`Vektik hit Vektik for 6
/// points of magic damage by Lifespike.` — a lifetap resolving on its own caster), and a same-name
/// line is the pet model's twin-ambiguity case, not a fight.
fn records_other<'a>(
    st: &mut EngineState,
    attacker: &'a str,
    target: &str,
) -> Option<Cow<'a, str>> {
    let key = id_key_ref(attacker);
    let target_key = id_key_ref(target);
    if key == target_key {
        return None;
    }
    if !recordable_attacker(st, attacker, &key) {
        return None;
    }
    // The other half, asked of the DEFENDER. A recorded combatant swinging at you, at your pet, at a
    // group-mate, at anyone the heal stream proved a player, or at another recorded combatant is not
    // a fight this meter models. Dropped rather than booked, and never filed as incoming. Not the
    // ally model's caster set (`friendly_person`): a proper-named mob that casts is in it.
    if st.friendly_person(&target_key) || st.others.is_recorded(&target_key) {
        return None;
    }
    Some(key)
}

fn recordable_attacker(st: &mut EngineState, attacker: &str, key: &str) -> bool {
    if key.is_empty() || key == "you" || Some(key) == st.player_key.as_deref() {
        return false;
    }
    // The pet you have NOW has its own row, under you.
    if st.pet_names.contains(key) {
        return false;
    }
    // A name that was a pet ONCE (yours, or one a leader line or a charm bound) is refused, with
    // one exception: a name from the game's summoned-pet table. Those names come round again, so
    // the same name acting with no live bind is a NEW pet, yours or anybody's, and its damage is
    // real. Refusing it dropped everything a group mate's pet did before its leader line when the
    // name was one your own pet once had (owner, 2026-11-19: Malkil's Xabantik). It is recorded
    // as a pet nobody has claimed, and a claim or a leader line moves the row (`rekey_other`).
    let was_pet = st.ever_pet.contains(key) || st.others.is_pet(key);
    if was_pet && !is_summoned_pet_name(key) {
        return false;
    }
    if st.others.is_hostile(key) {
        return false;
    }
    if st.ever_struck.contains(key) || st.charm.ever_charmed(key) {
        return false;
    }
    // Somebody else's charm pet already has a row, under the person who charmed it. Two rows for one
    // entity is the "aggregates lie" failure with two names on it.
    if st.ally.bind_of(key).is_some() {
        return false;
    }
    st.others.shaped(attacker, key)
}

/// What one incoming line proves about the thing that threw it — read off damage already attributed
/// to `Incoming`, i.e. a line whose target is YOU. It writes its own set and never touches
/// `known_players`, so nothing here can un-file a player and hand a real person back to `engaged`.
/// The worst it can do is hide a row.
fn note_other_hostile(st: &mut EngineState, attacker: &str) {
    let key = id_key_ref(attacker);
    if key.is_empty() || key == "you" || st.is_known_player(&key) {
        return;
    }
    if st.pet_names.contains(key.as_ref()) || st.ever_pet.contains(key.as_ref()) {
        return;
    }
    if !st.others.shaped(attacker, &key) {
        return;
    }
    st.others.note_hostile(&key);
}

fn route_other_damage(st: &mut EngineState, ev: &DamageEvent<'_>) -> bool {
    let Some(key) = records_other(st, ev.attacker, ev.target) else {
        return false;
    };
    st.others.note(&key, ev.attacker);
    let src = other_source(st, ev.attacker, &key, false);
    both(st, ev.ts, true, |agg| agg.add_out(&src, ev, false));
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(st, ev.ts, damage_instant(ev, "other", tgt_name.clone()));
    st.log_lazy(ev.ts, ev.dtype, "other", || {
        format!(
            "{} → {tgt_name}  {}{}  {}",
            src.name,
            ev.amount,
            if ev.crit { "*" } else { "" },
            ev.skill
        )
    });
    true
}

fn route_other_miss(st: &mut EngineState, ev: &MissLine<'_>, fold: &MissFold<'_>) -> bool {
    let Some(key) = records_other(st, ev.attacker, ev.target) else {
        return false;
    };
    st.others.note(&key, ev.attacker);
    let src = other_source(st, ev.attacker, &key, false);
    both(st, ev.ts, true, |agg| agg.add_out_miss(&src, fold));
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(st, ev.ts, miss_instant(ev, "other", tgt_name.clone()));
    st.log_lazy(ev.ts, "miss", "other", || {
        format!("{} ✕ {tgt_name} ({})", src.name, ev.mtype.as_str())
    });
    true
}

fn route_other_resist(st: &mut EngineState, ev: &ResistLine<'_>, category: &str) -> bool {
    let Some(key) = records_other(st, ev.caster, ev.target) else {
        return false;
    };
    st.others.note(&key, ev.caster);
    let src = other_source(st, ev.caster, &key, false);
    both(st, ev.ts, true, |agg| {
        agg.add_out_resist(&src, ev.spell, category)
    });
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(
        st,
        ev.ts,
        TimelineRaw {
            ts: ev.ts,
            lane: ev.spell.to_string(),
            category: category.to_string(),
            amount: 0,
            crit: false,
            modifiers: Vec::new(),
            kind: "other",
            outcome: Some("resist"),
            detail: Some("resisted".to_string()),
            target: Some(tgt_name.clone()),
        },
    );
    st.log_lazy(ev.ts, "resist", "other", || {
        format!("{}'s {} resisted by {tgt_name}", src.name, ev.spell)
    });
    true
}

/// The retention point for a damage line's modifier tokens. The record borrows the parser's bytes; a
/// timeline instant outlives the event, so this is the only place the tokens are copied.
fn own_mods(mods: &[&str]) -> Vec<String> {
    mods.iter().map(|s| (*s).to_string()).collect()
}

/// The timeline instant a RECORDED combatant's (or an ally pet's) landed hit leaves.
fn damage_instant(ev: &DamageEvent<'_>, kind: &'static str, target: String) -> TimelineRaw {
    TimelineRaw {
        ts: ev.ts,
        lane: ev.skill.to_string(),
        category: ev.category.to_string(),
        amount: ev.amount,
        crit: ev.crit,
        modifiers: own_mods(ev.modifiers),
        kind,
        outcome: None,
        detail: None,
        target: Some(target),
    }
}

/// …and the avoided-swing twin, which lanes under `Melee` like every other whiff.
fn miss_instant(ev: &MissLine<'_>, kind: &'static str, target: String) -> TimelineRaw {
    TimelineRaw {
        ts: ev.ts,
        lane: "Melee".to_string(),
        category: "melee".to_string(),
        amount: 0,
        crit: false,
        modifiers: Vec::new(),
        kind,
        outcome: Some("miss"),
        detail: Some(ev.mtype.as_str().to_string()),
        target: Some(target),
    }
}

/// The ally pet's own meter row. The row id carries the CHARMER — `allypet:<charmer>:<pet>` — because
/// the same mob re-charmed by a different enchanter is a different person's contribution, and one
/// row summing both would be the "aggregates lie" failure with two names on it.
pub(crate) fn ally_pet_source(bind: &AllyBind) -> SourceRef {
    SourceRef {
        id: format!("allypet:{}:{}", bind.charmer_key, bind.name_key),
        // The broadcast's spelling, not the damage line's: EQ sentence-cases a leading article, and
        // a row flickering between `a rock golem` and `A rock golem` is world-model law 2's
        // complaint.
        name: ally_pet_label(bind),
        kind: SourceKind::AllyPet,
    }
}

/// `Pet (Jeber) - Malkil`, and `Pet (Jeber) - Malkil (guessed)` while the owner is only inferred
/// from a summon (`AllyVia::Summon`): a guess the reader cannot see is a guess nobody can correct.
fn ally_pet_label(bind: &AllyBind) -> String {
    let guessed = if bind.via == AllyVia::Summon {
        " (guessed)"
    } else {
        ""
    };
    format!("Pet ({}) - {}{guessed}", bind.display, bind.charmer)
}

/// RULE 3 (requirements/pet-rules.md): a summoned-pet name with no owner swings at something the
/// group is fighting. When exactly one group mate's pet summon is waiting for a name, the pet is
/// theirs until a leader line or a claim says otherwise, and what it did before moves to its row.
///
/// Asked on a line no stronger model claimed (`Attribution::Ignore`), before the record-everything
/// ladder, so the line that makes the bind is credited by it.
fn infer_summoned_pet(st: &mut EngineState, attacker: &str, target: &str, ts: i64) {
    let key = id_key_ref(attacker);
    if !is_summoned_pet_name(&key) {
        return;
    }
    if st.pet_names.contains(key.as_ref()) || st.is_player_side(&key) {
        return;
    }
    if st.ally.bind_of(&key).is_some() {
        return;
    }
    // Stamped whatever it swung at: a pet seen before the cast is nobody's new pet.
    let since = st.ally.watch.note_unbound(&key, ts);
    if !st.is_engaged_hostile(&id_key_ref(target)) {
        return;
    }
    let members = &st.roster.members;
    let Some(bind) = (st.ally).infer_summon_owner(&key, attacker, ts, |k| members.contains(k))
    else {
        return;
    };
    let to = ally_pet_source(&bind);
    let why = format!("first acted after {}'s pet summon", bind.charmer);
    st.rekey_other(&key, &to, &why, Some(since));
    st.log_lazy(ts, "charm", "info", || {
        format!(
            "⚡ {attacker} first acted after {}'s pet summon - crediting its damage to them \
             (a guess: a leader line settles it)",
            bind.charmer
        )
    });
}

/// A landed line, offered to the ally-charm model — unless it is a DoT tick on you. A tick names who
/// cast it, not when, and keeps ticking after its caster is charmed (`You have taken 3 damage from
/// Strong Disease by a scorn banshee.` three times after Kamas charmed it, 2026-10-07), so it proves
/// nothing about the pet now. A tick on anyone else is offered as before.
fn note_ally_pet_damage_evidence(st: &mut EngineState, ev: &DamageEvent<'_>) {
    if ev.dtype == "dot" && id_key_ref(ev.target) == "you" {
        return;
    }
    // A pet's own spell landing on itself is one pet, not two: EQ prints a lifetap as `Zarartik hit
    // Zarartik for 6 points of magic damage by Lifebite.` Read as a twin it made the bind ambiguous
    // for good, so the pet was credited nothing from then on, and no `/pet leader` could bring it
    // back (owner, 2026-11-20: Malkil's Zarartik). It still proves the pet is here.
    if lands_on_its_caster(ev) {
        st.ally.note_activity(&id_key_ref(ev.attacker), ev.ts);
        return;
    }
    note_ally_pet_evidence(st, ev.attacker, ev.target, ev.ts);
}

/// A spell, tick or shield whose attacker and target are one name. A melee swing is not: that is
/// the line that does prove a second creature of the same name.
fn lands_on_its_caster(ev: &DamageEvent<'_>) -> bool {
    matches!(ev.dtype, "spell" | "dot" | "ds") && id_key_ref(ev.attacker) == id_key_ref(ev.target)
}

/// What one swing by a third party's charm pet proves — read off every attributed and every ignored
/// line, before the meter decides what to do with it.
///
/// Two judgements, both ENDINGS rather than admissions: the soft-hostile proof (the bound pet swung
/// at a friendly, landed or avoided, because the intent is the proof) and twin ambiguity (attacker
/// and target share the pet's name, so the bind survives and credits nothing).
///
/// And a third that is not a judgement: the pet is still here, so its hold slides. Done here rather
/// than in the two routing paths because this is the one seam that sees a line whatever the meter
/// does with it — a twin-ambiguous bind books nothing and must still not be reaped for silence.
fn note_ally_pet_evidence(st: &mut EngineState, attacker: &str, target: &str, ts: i64) {
    if st.ally.idle() {
        return;
    }
    let a_key = id_key_ref(attacker);
    if st.ally.bind_of(&a_key).is_none() {
        return;
    }
    st.ally.note_activity(&a_key, ts);
    // The bind is read again for its display name and charmer at each ending, because
    // `mark_ambiguous`/`soft_hostile` take `&mut st.ally` and a borrow of the bind cannot span one.
    if a_key == id_key_ref(target) {
        let said = st.ally.mark_ambiguous(&a_key);
        if said {
            if let Some(b) = st.ally.bind_of(&a_key) {
                let (display, charmer) = (b.display.clone(), b.charmer.clone());
                st.log_lazy(ts, "charm", "dropped", || {
                    format!("~ {display}: a second one is active - {charmer}'s pet is unreadable")
                });
            }
        }
        return;
    }
    if !st.ally_friendly(&id_key_ref(target)) {
        return;
    }
    // `soft_hostile` hands back the bind it retired, which is what the line needs to name: after the
    // call there is nothing left to look up.
    if let Some(gone) = st.ally.soft_hostile(&a_key) {
        st.log_lazy(ts, "charm", "dropped", || {
            format!(
                "✕ {} turned on {target} - {}'s charm broke",
                gone.display, gone.charmer
            )
        });
    }
}

/// Book one mob-vs-mob damage line to the ally who owns the attacker. Called only for lines
/// `classify` ignored, and only while the bind is live and unambiguous. See the module header for
/// every side effect it deliberately does not have.
fn route_ally_pet_damage(st: &mut EngineState, ev: &DamageEvent<'_>) {
    if st.ally.idle() {
        return;
    }
    // Damage a pet's lifetap does to the pet itself is not damage it dealt.
    if lands_on_its_caster(ev) {
        return;
    }
    let Some(bind) = st.ally.creditable(&id_key_ref(ev.attacker)) else {
        return;
    };
    let src = ally_pet_source(bind);
    both(st, ev.ts, true, |agg| agg.add_out(&src, ev, false));
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(st, ev.ts, damage_instant(ev, "allyPet", tgt_name.clone()));
    st.log_lazy(ev.ts, ev.dtype, "allyPet", || {
        format!(
            "{} → {tgt_name}  {}{}  {}",
            src.name,
            ev.amount,
            if ev.crit { "*" } else { "" },
            ev.skill
        )
    });
}

/// The avoided-swing twin, on the same aggregate-only terms. A miss carries no amount, so it can
/// move no total anywhere (law 8).
fn route_ally_pet_miss(st: &mut EngineState, ev: &MissLine<'_>, fold: &MissFold<'_>) {
    if st.ally.idle() {
        return;
    }
    let Some(bind) = st.ally.creditable(&id_key_ref(ev.attacker)) else {
        return;
    };
    let src = ally_pet_source(bind);
    both(st, ev.ts, true, |agg| agg.add_out_miss(&src, fold));
    let tgt_name = note_defender(st, ev.target, ev.ts);
    push_fresh_timeline(st, ev.ts, miss_instant(ev, "allyPet", tgt_name.clone()));
    st.log_lazy(ev.ts, "miss", "allyPet", || {
        format!("{} ✕ {tgt_name} ({})", src.name, ev.mtype.as_str())
    });
}

/// The incoming row for damage the log gives no source (`You were hit by non-melee for N damage.`).
pub const ENVIRONMENT: &str = "Environment";
/// No `#`, so no world instance (`<name>#<gen>`) can share the row.
const ENVIRONMENT_ID: &str = "environment";

/// Lava, a trap, a fall: damage you took, booked where damage taken is (the fresh fight, if one is
/// open, and the zone session) but aggregate-only, so it opens no fight, extends none, engages
/// nothing and is credited to no mob (owner, 2026-10-25).
pub fn route_environment_damage(st: &mut EngineState, ev: &DamageEvent<'_>) {
    if ev.amount <= 0 {
        return;
    }
    both(st, ev.ts, true, |agg| {
        agg.add_inc(ENVIRONMENT_ID, ENVIRONMENT, ev)
    });
    let instant = TimelineRaw {
        target: None,
        ..damage_instant(ev, "enemy", String::new())
    };
    push_fresh_timeline(st, ev.ts, instant);
    st.log_lazy(ev.ts, ev.dtype, "enemy", || {
        format!("{ENVIRONMENT} → You  {}  {}", ev.amount, ev.skill)
    });
}

/// A DoT tick on you that `encounter_for` refused: still damage taken, booked like environment
/// damage (the fresh fight, if one is open, and the zone session) on the caster's newest row, and
/// never resolved or engaged, so a dead caster stays dead.
fn route_lone_tick(st: &mut EngineState, ev: &DamageEvent<'_>) {
    let att = match st.world.newest(ev.attacker) {
        Some(r) => r,
        None => st.resolve(ev.attacker, ev.ts, false),
    };
    let (id, name) = (att.instance_id, att.label);
    both(st, ev.ts, true, |agg| agg.add_inc(&id, &name, ev));
    let instant = TimelineRaw {
        target: None,
        ..damage_instant(ev, "enemy", String::new())
    };
    push_fresh_timeline(st, ev.ts, instant);
    st.log_lazy(ev.ts, ev.dtype, "enemy", || {
        format!("{name} → You  {}  {}", ev.amount, ev.skill)
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_tail_characters_confirmed_summoned_warder_has_a_shared_identity() {
        let mut world = crate::combat::world::WorldModel::default();
        let me = Some("bullets");
        let unconfirmed = world.resolve("Bullets`s warder", 1, false);
        assert_eq!(pet_source(unconfirmed, me).kind, SourceKind::Pet);
        let npc = world.charm("Bullets`s warder", 2);
        assert_eq!(pet_source(npc, me).kind, SourceKind::Pet);
        let warder = world.claim("Bullets's warder", 3);
        assert_eq!(
            pet_source(warder.clone(), me).kind,
            SourceKind::SummonedWarder
        );
        assert_eq!(pet_source(warder, Some("krieg")).kind, SourceKind::Pet);
    }

    fn dmg<'a>(attacker: &'a str, target: &'a str, amount: i64, ts: i64) -> DamageEvent<'a> {
        DamageEvent {
            ts,
            attacker,
            target,
            amount,
            dtype: "melee",
            dclass: None,
            skill: "Melee".into(),
            crit: false,
            category: "melee".into(),
            modifiers: &[],
            verb: Some("slash"),
        }
    }

    fn st_with_pet(pet: &str) -> EngineState {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        st.world.claim(pet, 0);
        st.note_pet(&id_key_ref(pet));
        st
    }

    #[test]
    fn an_npc_hitting_the_owners_warder_never_becomes_an_outgoing_charm_swing() {
        let mut st = EngineState::new();
        st.set_player_name("Bullets");
        st.world.charm("a ranger", 0);
        st.note_pet("a ranger");
        let warder = "Bullets`s warder";
        assert!(!st.pet_names.contains("bullets`s warder"));
        assert_eq!(classify(&st, "a ranger", warder), Attribution::Ignore);
        assert!(st.ally_friendly("bullets`s warder"));
        st.world.claim(warder, 1);
        st.note_pet("bullets`s warder");
        assert_eq!(classify(&st, "a ranger", warder), Attribution::Ignore);
    }

    /// You → a pet name is outgoing to a hostile twin, never dropped as friendly fire.
    #[test]
    fn you_hitting_a_pet_name_is_outgoing() {
        let st = st_with_pet("a fire giant warrior");
        assert_eq!(
            classify(&st, "You", "a fire giant warrior"),
            Attribution::OutYou
        );
    }

    /// A pet hitting a same-named target is the pet's, and ambiguous.
    #[test]
    fn a_same_named_pet_hit_is_the_pets_and_flagged() {
        let st = st_with_pet("a fire giant warrior");
        assert_eq!(
            classify(&st, "a fire giant warrior", "a fire giant warrior"),
            Attribution::OutPet {
                pet_key: "a fire giant warrior".into(),
                pet_name: "a fire giant warrior".into(),
                ambiguous: true,
            }
        );
    }

    /// A pet swinging at a known player is not our fight — booking it would credit us the damage and
    /// enter that player into `engaged` as a hostile.
    #[test]
    fn a_pet_swinging_at_a_player_is_ignored() {
        let mut st = st_with_pet("Vebarn");
        st.note_player(Some("scooba"));
        assert_eq!(classify(&st, "Vebarn", "Scooba"), Attribution::Ignore);
        assert_eq!(
            classify(&st, "Vebarn", "a rock golem"),
            Attribution::OutPet {
                pet_key: "vebarn".into(),
                pet_name: "Vebarn".into(),
                ambiguous: false,
            }
        );
    }

    /// A landed hit opens a fight, engages the target, names the fight and moves BOTH aggregates.
    #[test]
    fn one_landed_hit_opens_engages_and_books() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        route(&mut st, &dmg("You", "a spite golem", 42, 1_000));
        let enc = st.current.as_ref().expect("a fight opened");
        assert_eq!(enc.id, "e1");
        assert_eq!(enc.start_ts, 1_000);
        assert!(enc.engaged.contains("a spite golem#1"));
        assert_eq!(enc.last_out_target.as_deref(), Some("a spite golem"));
        assert_eq!(Agg::sum(&enc.agg.out), 42);
        assert_eq!(Agg::sum(&st.zone_agg.out), 42);
        assert_eq!(st.zone_start_ts, 1_000);
        // …and your own swing is the one signal that files a mob.
        assert!(st.ever_struck.contains("a spite golem"));
    }

    /// Active time is the capped gap: the first hit adds nothing and a long lull adds at most one
    /// tick.
    #[test]
    fn active_time_caps_the_gap_between_hits() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        route(&mut st, &dmg("You", "a bat", 10, 0));
        assert_eq!(st.current.as_ref().expect("open").active_ms, 0);
        route(&mut st, &dmg("You", "a bat", 10, 1_000));
        assert_eq!(st.current.as_ref().expect("open").active_ms, 1_000);
        route(&mut st, &dmg("You", "a bat", 10, 20_000));
        assert_eq!(
            st.current.as_ref().expect("open").active_ms,
            1_000 + ACTIVE_MS
        );
    }

    /// A group member never engages, but their target does — the mob your group-mate is fighting is
    /// the mob you are fighting.
    #[test]
    fn a_members_target_engages_and_the_member_never_does() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        st.roster.admitted.insert("dranix".into());
        st.roster.members.insert("dranix".into());
        route(&mut st, &dmg("Dranix", "a spite golem", 30, 1_000));
        let enc = st.current.as_ref().expect("open");
        assert!(enc.engaged.contains("a spite golem#1"));
        assert!(!enc.engaged.iter().any(|id| id.starts_with("dranix")));
        // …and the row is the member's own, keyed by name.
        assert!(enc.agg.out.contains_key("member:dranix"));
    }

    /// A mob-vs-mob line neither of your models claims is recorded under its own row — and that row
    /// engages nothing and opens nothing.
    #[test]
    fn a_stranger_fighting_a_mob_gets_a_row_and_nothing_else() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        // No fight is open, so the line books to the zone lane and nowhere else.
        route(&mut st, &dmg("Scooba", "a spite golem", 25, 1_000));
        assert!(st.current.is_none(), "an 'other' row may not open a fight");
        assert!(st.zone_agg.out.contains_key("member:scooba"));
        assert_eq!(Agg::sum(&st.zone_agg.out), 25);
        // …and the target ledger is untouched, so a fight's name stays a fact about what you fought.
        assert!(st.zone_agg.targets.is_empty());
    }

    /// An article-named mob is never recorded as a combatant of its own — the shape gate.
    #[test]
    fn mob_versus_mob_between_two_article_names_stays_dropped() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        route(
            &mut st,
            &dmg("a fire giant warrior", "a spite golem", 25, 1_000),
        );
        assert!(st.zone_agg.out.is_empty());
    }

    /// Something you have been killing is never recorded as a person either, even when its name is
    /// player-shaped — the `ever_struck` rung.
    #[test]
    fn a_proper_named_mob_you_have_struck_never_earns_its_own_row() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        route(&mut st, &dmg("You", "Drelzna", 40, 1_000));
        route(&mut st, &dmg("Drelzna", "a spite golem", 25, 2_000));
        assert!(!st.zone_agg.out.contains_key("member:drelzna"));
    }

    /// A heal on an engaged hostile is enemy healing and refreshes its presence; one on a mob we
    /// have never touched is neither.
    #[test]
    fn enemy_healing_needs_the_target_to_be_engaged() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        route(&mut st, &dmg("You", "a spite golem", 40, 1_000));
        route_heal(
            &mut st,
            &HealLine {
                ts: 2_000,
                target: "a spite golem",
                healer: Some("a spite golem"),
                amount: 15,
                raw_amount: None,
                spell: None,
                crit: false,
            },
        );
        let enc = st.current.as_ref().expect("open");
        assert_eq!(Agg::sum_heal(&enc.agg.enemy_heal), 15);
        assert_eq!(
            enc.engaged_seen.get("a spite golem#1").copied(),
            Some(2_000)
        );

        route_heal(
            &mut st,
            &HealLine {
                ts: 3_000,
                target: "a bat",
                healer: Some("a bat"),
                amount: 15,
                raw_amount: None,
                spell: None,
                crit: false,
            },
        );
        assert_eq!(
            Agg::sum_heal(&st.current.as_ref().expect("open").agg.enemy_heal),
            15
        );
    }

    /// A miss neither opens nor extends a fight, and it still counts toward the zone lane.
    #[test]
    fn a_miss_never_opens_a_fight() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        route_miss(
            &mut st,
            &MissLine {
                ts: 1_000,
                attacker: "You",
                target: "a spite golem",
                mtype: MissType::Dodge,
                verb: Some("slash"),
                verb_skill: Some("Melee"),
                modifiers: &[],
            },
        );
        assert!(st.current.is_none());
        assert_eq!(st.zone_agg.out.get("you").expect("row").misses, 1);
    }

    /// The special-attack lane renames a miss's ROUND lane and never its aggregation lane, and only
    /// for your swings — the state line is first-person-only.
    #[test]
    fn the_special_lane_renames_only_your_round_lane() {
        let mut st = EngineState::new();
        st.set_player_name("Primitive");
        st.specials.note("Dragon Punch");
        let line = MissLine {
            ts: 1_000,
            attacker: "You",
            target: "a spite golem",
            mtype: MissType::Miss,
            verb: Some("strike"),
            verb_skill: Some("Strike"),
            modifiers: &[],
        };
        let mine = miss_fold(&st, &line, true);
        assert_eq!(mine.skill, "Melee");
        assert_eq!(mine.lane_skill.as_deref(), Some("Dragon Punch"));
        let theirs = miss_fold(&st, &line, false);
        assert_eq!(theirs.lane_skill.as_deref(), Some("Strike"));
    }
}
