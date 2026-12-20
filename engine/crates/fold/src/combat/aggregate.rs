//! Pure accumulation over a segment (encounter or zone session): per-source / per-category /
//! per-skill damage stats, accuracy and resist counters, the target ledger, healing annotations.
//! Routing decides which aggregate a line belongs to; this file only folds.
//!
//! The ledgers beside the damage half (`heal`, `procs`, `windows`, and `SourceStat`'s `mods` /
//! `rounds` / `round_acc`) fold on ingest because the encounter event ring is capped, truncated at
//! finalize and absent for zone sessions. None of them moves a damage total — every field is a
//! count or an index over damage already booked.
//!
//! `out` / `inc` / `targets` publish their iteration order, so they are `JsMap`s, never `HashMap`s.

use crate::combat::healing::HealAccum;
use crate::combat::ownclock::{LooseClock, OwnClock};
use crate::combat::procdetect::lane_canon_key;
use crate::combat::procledger::ProcAccum;
use crate::combat::procwindows::WindowAccum;
use crate::combat::rounds::{lower, RoundAccum, SwingRecord};
use crate::jsmap::JsMap;
use std::borrow::Cow;
use std::collections::HashMap;

/// The engine's internal damage record. Sourced from the canonical `damage` event, but with a
/// non-null attacker — caster-less other-player DoTs carry `attacker: null` and are dropped by the
/// caller before this is built.
///
/// Borrows the parser's bytes: nothing on the routing path retains the record, so whatever keeps a
/// name owns it at the point of retention. `skill` and `category` are `Cow` because the engine may
/// rewrite them (lane rename, derived taxonomy fallback); every other field is a slice of the
/// payload. The lifetime is the event's, not the engine's.
#[derive(Debug, Clone)]
pub struct DamageEvent<'a> {
    pub ts: i64,
    pub attacker: &'a str,
    pub target: &'a str,
    pub amount: i64,
    pub dtype: &'a str,
    pub dclass: Option<&'a str>,
    pub skill: Cow<'a, str>,
    pub crit: bool,
    /// Taxonomy category. Derived from dtype+modifiers when the event omits it, so aggregation
    /// always has an axis.
    pub category: Cow<'a, str>,
    /// Parsed paren-modifier tokens, e.g. `["Riposte", "Critical"]`.
    pub modifiers: &'a [&'a str],
    /// The un-conjugated melee verb (`strike`, `kick`), on melee/slay lines only. The join key
    /// between a swing and the active special attack.
    pub verb: Option<&'a str>,
}

/// The identity of a meter row. Bundled because the outgoing routing paths resolve all three once
/// and hand the same triple to every `Agg` method.
#[derive(Debug, Clone)]
pub struct SourceRef {
    pub id: String,
    pub name: String,
    pub kind: SourceKind,
}

/// Meter source identity. SummonedWarder is a subtype of the renderer's `pet` role.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum SourceKind {
    You,
    Pet,
    Member,
    Other,
    AllyPet,
    Enemy,
    /// Confirmed summoned warder of the selected character. Its instance stays distinct in fights.
    SummonedWarder,
}

impl SourceKind {
    pub fn as_str(self) -> &'static str {
        match self {
            SourceKind::You => "you",
            SourceKind::Pet | SourceKind::SummonedWarder => "pet",
            SourceKind::Member => "member",
            SourceKind::Other => "other",
            SourceKind::AllyPet => "allyPet",
            SourceKind::Enemy => "enemy",
        }
    }

    pub fn is_own(self) -> bool {
        matches!(self, Self::You | Self::Pet | Self::SummonedWarder)
    }
}

/// `shared/logEvents.ts MissType` — avoided-swing outcomes, in the order the breakdown is
/// serialized in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MissType {
    Miss,
    Dodge,
    Parry,
    Riposte,
    Block,
    Absorb,
    Invulnerable,
}

pub type MissCounts = [i64; 7];

impl MissType {
    pub fn parse(s: &str) -> Option<MissType> {
        Some(match s {
            "miss" => MissType::Miss,
            "dodge" => MissType::Dodge,
            "parry" => MissType::Parry,
            "riposte" => MissType::Riposte,
            "block" => MissType::Block,
            "absorb" => MissType::Absorb,
            "invulnerable" => MissType::Invulnerable,
            _ => return None,
        })
    }

    fn slot(self) -> usize {
        self as usize
    }

    /// The log's own word for the outcome — a timeline instant's `detail`.
    pub fn as_str(self) -> &'static str {
        match self {
            MissType::Miss => "miss",
            MissType::Dodge => "dodge",
            MissType::Parry => "parry",
            MissType::Riposte => "riposte",
            MissType::Block => "block",
            MissType::Absorb => "absorb",
            MissType::Invulnerable => "invulnerable",
        }
    }
}

/// One avoided swing as the aggregate folds it. `verb` / `lane_skill` / `modifiers` / `target` are
/// the additive, amount-free inputs to the round grouper and the modifier tallies.
#[derive(Debug, Clone)]
pub struct MissFold<'a> {
    pub mtype: MissType,
    /// The accuracy lane the miss counts against — `Melee` for every avoided swing.
    pub skill: &'static str,
    /// Un-conjugated verb off the miss line, when it named one.
    pub verb: Option<&'a str>,
    /// The round lane's display name for that verb (special-attack renamed) — never the aggregation
    /// lane above, which stays `Melee`. Owned: it is the engine's state, not the line's.
    pub lane_skill: Option<String>,
    pub modifiers: &'a [&'a str],
    pub target: &'a str,
    pub ts: i64,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct SkillStat {
    pub name: String,
    /// `lane_canon_key(name)`, fixed with the name: the key every proc-lane join compares against,
    /// computed once when the lane opens rather than through a regex per lane per join per view.
    pub canon: String,
    pub total: i64,
    pub hits: i64,
    pub crits: i64,
    pub max: i64,
    /// Smallest landed amount on this lane; 0 = "no landed hit yet" (see `accrue_min`).
    pub min: i64,
    pub misses: i64,
    pub resists: i64,
}

fn new_skill(name: &str) -> SkillStat {
    SkillStat {
        name: name.to_string(),
        canon: lane_canon_key(name),
        ..SkillStat::default()
    }
}

/// Fold a landed amount into a per-skill running minimum. 0 is the "nothing landed yet" sentinel:
/// `route()` drops `amount <= 0`, so every value reaching here is > 0 and a lane that only missed
/// or resisted keeps min 0.
fn accrue_min(prev: i64, amount: i64) -> i64 {
    if prev == 0 {
        amount
    } else {
        prev.min(amount)
    }
}

/// Per-category rollup within a source (drill-down level 2). Holds the category total plus its own
/// per-skill breakdown (level 3).
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct CategoryStat {
    pub category: String,
    pub total: i64,
    pub hits: i64,
    pub crits: i64,
    pub max: i64,
    pub resists: i64,
    pub by_skill: JsMap<SkillStat>,
}

/// One base modifier's tally on a source. Counts, plus the landed line's own amount re-read into
/// `total`.
///
/// The log prints 14 compound modifier forms which decompose over 8 bases (Critical, Riposte, Slay
/// Undead, Finishing Blow, Flurry, Rampage, Crippling Blow, Strikethrough). The parser decomposes;
/// this tallies the components. A `Riposte` beside `Strikethrough` never arrives: the parser drops
/// it, since that swing struck through the defender's riposte (`taxonomy::parse_modifiers`).
///
/// `total` is an index, not a second accumulation — `add_to_source` already booked the amount into
/// the source, the category and the lane. Avoided swings carry no amount and contribute 0.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ModifierTally {
    pub name: String,
    /// Annotated swings/casts — landed AND avoided.
    pub count: i64,
    /// Of those, how many carried no amount (an avoided swing).
    pub avoided: i64,
    pub total: i64,
}

/// The legacy melee-rounds heuristic: `skill_lower` → (`floor(ts/1000)` → hits in that bucket),
/// with the hits-per-round histogram over those buckets kept in step with them.
///
/// The histogram used to be derived at view time by walking every second of every lane, which a
/// zone session makes unbounded. It is now folded on ingest: a hit that takes a bucket from `n` to
/// `n + 1` moves that bucket from `hist[n - 1]` to `hist[n]`, which is exactly the recount
/// (`finalize_rounds` is pinned to it by a test). `HashMap` and not `JsMap` because nothing here
/// publishes an order.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct RoundsAccum {
    bucket: HashMap<String, HashMap<i64, i64>>,
    /// `hist[k - 1]` = buckets holding exactly `k` hits. Its length is the largest bucket, which
    /// only ever grows, so it never carries a trailing zero.
    hist: Vec<i64>,
}

impl RoundsAccum {
    /// Add `hits` to the `(skill_lower, second)` bucket, moving it along the histogram.
    fn add_hits(&mut self, skill_lower: &str, second: i64, hits: i64) {
        // One hash on the common path: the lane exists and is found by the borrowed key. Only a
        // lane's first hit pays for the owned key.
        let slot = match self.bucket.get_mut(skill_lower) {
            Some(seconds) => seconds.entry(second).or_insert(0),
            None => self
                .bucket
                .entry(skill_lower.to_string())
                .or_default()
                .entry(second)
                .or_insert(0),
        };
        let before = *slot;
        *slot += hits;
        let after = *slot;
        if before > 0 {
            self.hist[(before - 1) as usize] -= 1;
        }
        let idx = (after - 1).max(0) as usize;
        if self.hist.len() <= idx {
            self.hist.resize(idx + 1, 0);
        }
        self.hist[idx] += 1;
    }

    /// Fold another accumulator's buckets into this one — the row move a pet claim makes.
    pub fn merge(&mut self, from: RoundsAccum) {
        for (skill, seconds) in from.bucket {
            for (second, hits) in seconds {
                self.add_hits(&skill, second, hits);
            }
        }
    }

    /// The buckets as they stand: `skill_lower` → (second → hits). Read-only; the tests recount
    /// the histogram from it.
    #[cfg(test)]
    fn buckets(&self) -> &HashMap<String, HashMap<i64, i64>> {
        &self.bucket
    }
}

fn accrue_round(r: &mut RoundsAccum, skill: &str, ts: i64) {
    r.add_hits(&lower(skill), ts.div_euclid(1_000), 1);
}

/// The hits-per-round histogram over the buckets. Read-only and repeatable: it is the histogram
/// the accumulator keeps, so calling it at snapshot or finalize walks nothing.
pub fn finalize_rounds(r: &RoundsAccum) -> Vec<i64> {
    r.hist.clone()
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SourceStat {
    pub name: String,
    pub kind: SourceKind,
    /// This source's own attacking time, the divisor of its DPS.
    pub clock: OwnClock,
    pub total: i64,
    pub hits: i64,
    pub crits: i64,
    pub ambiguous_hits: i64,
    pub ambiguous_total: i64,
    /// Avoided swings by this source, all outcomes.
    pub misses: i64,
    /// Outcomes for all physical attacks, including archery, indexed by `MissType`.
    pub miss: MissCounts,
    /// The ranged subset, subtracted for the melee-only swing ledger. Required in the
    /// checkpoint so older state with no way to identify ranged misses is replayed.
    pub ranged_hits: i64,
    pub ranged_miss: MissCounts,
    pub resists: i64,
    pub by_skill: JsMap<SkillStat>,
    pub by_category: JsMap<CategoryStat>,
    /// The legacy melee-rounds heuristic.
    pub rounds: RoundsAccum,
    /// Base-modifier tallies — see `ModifierTally`.
    pub mods: JsMap<ModifierTally>,
    /// Per (verb, swings-per-round) counters, built by the pure grouper in `rounds.rs`. It reads a
    /// swing's amount for the fan-out signature and stores none of it.
    pub round_acc: RoundAccum,
}

pub fn new_source(name: &str, kind: SourceKind) -> SourceStat {
    SourceStat {
        name: name.to_string(),
        kind,
        clock: OwnClock::default(),
        total: 0,
        hits: 0,
        crits: 0,
        ambiguous_hits: 0,
        ambiguous_total: 0,
        misses: 0,
        miss: MissCounts::default(),
        ranged_hits: 0,
        ranged_miss: MissCounts::default(),
        resists: 0,
        by_skill: JsMap::new(),
        by_category: JsMap::new(),
        rounds: RoundsAccum::default(),
        mods: JsMap::new(),
        round_acc: RoundAccum::new(),
    }
}

/// A damage total booked against a named entity — the `targets`, `enemy_heal` and `inc_heal` shape.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct NamedTotal {
    pub name: String,
    pub amount: i64,
    /// Only `inc_heal` counts; the other two carry 0 and never publish it.
    pub count: i64,
}

/// The per-segment aggregate. Keyed by instance id (or `you` / `pet:<instanceId>` / `member:<key>` /
/// `allypet:<charmer>:<pet>`); `name` holds the display spelling, refreshed on every arrival because
/// the log's latest spelling wins.
#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct Agg {
    pub out: JsMap<SourceStat>,
    pub inc: JsMap<SourceStat>,
    pub targets: JsMap<NamedTotal>,
    /// Healing received by hostile instances engaged here (instanceId → total).
    pub enemy_heal: JsMap<NamedTotal>,
    /// Healing received by You / your pets: healerKey → { name, total, count }.
    pub inc_heal: JsMap<NamedTotal>,
    /// The meter-grade healing + absorption ledger. On the same aggregate as the damage bars so the
    /// healing overlays inherit fight / zone-session selection, the finalized freeze and the
    /// encounter history for free. `enemy_heal` / `inc_heal` above are untouched by it.
    pub heal: HealAccum,
    /// Proc ledger — Strikes, poison-typed lanes, non-damage spell landings on engaged mobs, and the
    /// stance/coat bookkeeping. On the `Agg` for the same reason the healing ledger is.
    pub procs: ProcAccum,
    /// The minute-window ledger the Tier-B counterfactual is computed from. On the `Agg` for the
    /// same reason again: a finalized zone session inherits it frozen.
    pub windows: WindowAccum,
    /// Your and your pets' attacking time taken together: the You scope's clock. Two writers: a row
    /// door (`stamp_self`) and a claim that moves a recorded row to your pet (`rekey.rs move_out`).
    pub self_clock: OwnClock,
    /// Outgoing damage outside any fight of ours. Only a stay's aggregate ever stamps it.
    pub loose: LooseClock,
    /// First and last instant of an outgoing row's action: a hit, a miss or a resist aimed at a mob,
    /// by anyone the rows count (you, pets, members, their pets, strangers). Stamped where the rows'
    /// own clocks are (`out_row`), so it is the union of those clocks. A fight's Fight DPS clock
    /// (`Encounter::fight_clock_ms`; owner, 2026-12-13, "yes like EQL Parser", whose raid time is the
    /// hits and misses aimed at the NPCs): a mob's hits on you before anyone attacks it, or after the
    /// last attack on it, are not in it. `None` until a row is written, and in a checkpoint written
    /// before it.
    #[serde(default)]
    pub out_span: Option<(i64, i64)>,
    /// The instant and the fight (encounter counter, 0 for none) of the line being folded, set by
    /// `at` (ownclock.rs) before a row is written so every row door stamps its clock the same way.
    pub(crate) cur: (i64, u64),
}

impl Agg {
    pub fn new() -> Self {
        Agg::default()
    }

    /// Sum of a source map's totals — the DPS numerator for a segment.
    pub fn sum(map: &JsMap<SourceStat>) -> i64 {
        map.values().map(|s| s.total).sum()
    }

    pub fn sum_heal(map: &JsMap<NamedTotal>) -> i64 {
        map.values().map(|t| t.amount).sum()
    }

    /// True when this aggregate recorded nothing at all — the drop rule `finalize_current` is gated
    /// on, so a shell opened by a mez that somebody else killed never reaches the history.
    ///
    /// Map emptiness, not a total: a miss creates a source row with no damage, and that encounter is
    /// kept because the hit-rate is real even when the damage is zero.
    pub fn is_empty(&self) -> bool {
        self.out.is_empty() && self.inc.is_empty()
    }

    /// True when nothing here is yours: no damage you took, and no row but other combatants' and
    /// their pets', which are booked with no fight of yours open. The drop rule
    /// `finalize_zone_session` is gated on, so a zone you only passed through is not a session.
    pub fn nothing_of_ours(&self) -> bool {
        let theirs = |s: &SourceStat| matches!(s.kind, SourceKind::Other | SourceKind::AllyPet);
        self.inc.is_empty() && self.out.values().all(theirs)
    }

    /// Re-state a row's identity from the ref that just arrived: latest display name wins, and the
    /// a roster admission or warder confirmation refines the existing row without splitting it.
    ///
    /// One-way on purpose: the roster's admission set is cleared by a self-leave, and what a fight's
    /// damage was must not change when the group ends.
    fn reid(s: &mut SourceStat, r: &SourceRef) {
        if s.name != r.name {
            s.name = r.name.clone();
        }
        if matches!(
            (s.kind, r.kind),
            (SourceKind::Other, SourceKind::Member) | (SourceKind::Pet, SourceKind::SummonedWarder)
        ) {
            s.kind = r.kind;
        }
    }

    fn out_row(&mut self, r: &SourceRef) -> &mut SourceStat {
        let cur = self.stamp_self(r.kind);
        self.out_span = Some(match self.out_span {
            Some((first, last)) => (first.min(cur.0), last.max(cur.0)),
            None => (cur.0, cur.0),
        });
        let s = self
            .out
            .get_or_insert_with(&r.id, || new_source(&r.name, r.kind));
        Agg::reid(s, r);
        s.clock.stamp(cur.0, cur.1);
        s
    }

    fn inc_row(&mut self, id: &str, name: &str) -> &mut SourceStat {
        let cur = self.cur;
        let s = self
            .inc
            .get_or_insert_with(id, || new_source(name, SourceKind::Enemy));
        s.clock.stamp(cur.0, cur.1);
        s
    }

    /// Drop a recorded row. The one caller is `retract_other`: a name a stronger model has just
    /// claimed as a pet must not keep a second bar beside the pet's own. Safe because an `Other` row
    /// enters no you/pet total and no target/engaged set.
    pub fn drop_out(&mut self, id: &str) -> bool {
        self.loose.forget_row(id);
        self.out.remove(id)
    }

    pub fn add_out(&mut self, r: &SourceRef, ev: &DamageEvent<'_>, ambiguous: bool) {
        // Landed damage only: the total this time divides holds no misses, and your own opening
        // miss lands just before its fight opens.
        if self.cur.1 == 0 {
            self.loose.stamp(&r.id, self.cur.0);
        }
        add_to_source(self.out_row(r), ev, ambiguous);
    }

    pub fn add_inc(&mut self, id: &str, name: &str, ev: &DamageEvent<'_>) {
        add_to_source(self.inc_row(id, name), ev, false);
    }

    pub fn add_out_miss(&mut self, r: &SourceRef, m: &MissFold<'_>) {
        add_miss_to_source(self.out_row(r), m);
    }

    pub fn add_inc_miss(&mut self, id: &str, name: &str, m: &MissFold<'_>) {
        add_miss_to_source(self.inc_row(id, name), m);
    }

    pub fn add_out_resist(&mut self, r: &SourceRef, spell: &str, category: &str) {
        add_resist_to_source(self.out_row(r), spell, category);
    }

    pub fn add_inc_resist(&mut self, id: &str, name: &str, spell: &str, category: &str) {
        add_resist_to_source(self.inc_row(id, name), spell, category);
    }

    pub fn add_enemy_heal(&mut self, id: &str, name: &str, amount: i64) {
        bump(&mut self.enemy_heal, id, name, amount, false);
    }

    pub fn add_inc_heal(&mut self, healer_key: &str, name: &str, amount: i64) {
        bump(&mut self.inc_heal, healer_key, name, amount, true);
    }

    pub fn bump_target(&mut self, id: &str, name: &str, amount: i64) {
        bump(&mut self.targets, id, name, amount, false);
    }
}

fn bump(map: &mut JsMap<NamedTotal>, id: &str, name: &str, amount: i64, counted: bool) {
    let t = map.get_or_insert_with(id, || NamedTotal {
        name: name.to_string(),
        amount: 0,
        count: 0,
    });
    t.amount += amount;
    if counted {
        t.count += 1;
    }
}

pub(super) fn add_to_source(src: &mut SourceStat, ev: &DamageEvent<'_>, ambiguous: bool) {
    src.total += ev.amount;
    src.hits += 1;
    if ev.crit {
        src.crits += 1;
    }
    if ambiguous {
        src.ambiguous_hits += 1;
        src.ambiguous_total += ev.amount;
    }
    {
        let s = lane(&mut src.by_skill, &ev.skill);
        s.total += ev.amount;
        s.hits += 1;
        if ev.crit {
            s.crits += 1;
        }
        s.max = s.max.max(ev.amount);
        s.min = accrue_min(s.min, ev.amount);
    }
    add_to_category(src, ev);
    add_swing_counters(src, ev);
}

/// The count-only counters a landed swing feeds: the melee-rounds heuristic, the base modifier
/// tallies, and the attack-round grouper. None of them touches `src.total`, a category total or a
/// lane total.
fn add_swing_counters(src: &mut SourceStat, ev: &DamageEvent<'_>) {
    let is_swing = ev.category == "melee" || ev.category == "slay";
    // Only melee/slay hits cluster into rounds; spells and DoTs are single applications.
    if is_swing {
        if ev.verb == Some("shoot") {
            src.ranged_hits += 1;
        }
        accrue_round(&mut src.rounds, &ev.skill, ev.ts);
    }
    tally_modifiers(src, ev.modifiers, false, ev.amount);
    // A swing is a melee/slay line that named its verb — the round grouper's join key. Spells, DoTs
    // and damage shields name no verb and are not swings.
    if is_swing {
        if let Some(verb) = ev.verb {
            src.round_acc.add(&SwingRecord {
                ts: ev.ts,
                verb,
                skill: ev.skill.as_ref(),
                target: ev.target,
                amount: ev.amount,
                avoided: false,
                modifiers: ev.modifiers,
            });
        }
    }
}

/// Fold the decomposed base modifiers of one line into a source's tallies. An avoided swing passes
/// amount 0 and is the only caller that may.
fn tally_modifiers<S: AsRef<str>>(src: &mut SourceStat, mods: &[S], avoided: bool, amount: i64) {
    for name in mods {
        let name = name.as_ref();
        let t = src.mods.get_or_insert_with(name, || ModifierTally {
            name: name.to_string(),
            count: 0,
            avoided: 0,
            total: 0,
        });
        t.count += 1;
        if avoided {
            t.avoided += 1;
        } else {
            t.total += amount;
        }
    }
}

/// Category rollup: the same skill breakdown, partitioned by taxonomy category so a source can be
/// opened into melee/slay/spell/dot/ds.
fn add_to_category(src: &mut SourceStat, ev: &DamageEvent<'_>) {
    let c = src
        .by_category
        .get_or_insert_with(ev.category.as_ref(), || CategoryStat {
            category: ev.category.to_string(),
            ..CategoryStat::default()
        });
    c.total += ev.amount;
    c.hits += 1;
    if ev.crit {
        c.crits += 1;
    }
    c.max = c.max.max(ev.amount);
    let cs = lane(&mut c.by_skill, &ev.skill);
    cs.total += ev.amount;
    cs.hits += 1;
    if ev.crit {
        cs.crits += 1;
    }
    cs.max = cs.max.max(ev.amount);
    cs.min = accrue_min(cs.min, ev.amount);
}

/// Fold a miss (avoided swing) into a source's accuracy stats. The lane is created lazily, which is
/// what makes an encounter of nothing but whiffs a real encounter rather than an empty one.
pub(super) fn add_miss_to_source(src: &mut SourceStat, m: &MissFold<'_>) {
    src.misses += 1;
    src.miss[m.mtype.slot()] += 1;
    if m.verb == Some("shoot") {
        src.ranged_miss[m.mtype.slot()] += 1;
    }
    lane(&mut src.by_skill, m.skill).misses += 1;
    // A miss line can carry an annotation (`… but miss! (Flurry)`), and roughly half the log's
    // flurry annotations are on miss lines, so counting only landed ones would halve the stat.
    tally_modifiers(src, m.modifiers, true, 0);
    if let Some(verb) = m.verb {
        src.round_acc.add(&SwingRecord {
            ts: m.ts,
            verb,
            skill: m.lane_skill.as_deref().unwrap_or(m.skill),
            target: m.target,
            amount: 0,
            avoided: true,
            modifiers: m.modifiers,
        });
    }
}

/// Fold a spell resist into a source's stats — the caster-side analogue of a miss. It carries no
/// damage, so only the resist counters move. The lane is created lazily, so a spell that was always
/// resisted still shows a row (0 hits / N resists).
fn add_resist_to_source(src: &mut SourceStat, spell: &str, category: &str) {
    src.resists += 1;
    lane(&mut src.by_skill, spell).resists += 1;
    if !src.by_category.contains_key(category) {
        src.by_category.insert(
            category.to_string(),
            CategoryStat {
                category: category.to_string(),
                ..CategoryStat::default()
            },
        );
    }
    let c = src.by_category.get_mut(category).expect("just inserted");
    c.resists += 1;
    lane(&mut c.by_skill, spell).resists += 1;
}

fn lane<'a>(map: &'a mut JsMap<SkillStat>, name: &str) -> &'a mut SkillStat {
    map.get_or_insert_with(name, || new_skill(name))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hit(skill: &str, amount: i64, crit: bool) -> DamageEvent<'_> {
        DamageEvent {
            ts: 0,
            attacker: "You",
            target: "a bat",
            amount,
            dtype: "melee",
            dclass: None,
            skill: skill.into(),
            crit,
            category: "melee".into(),
            modifiers: &[],
            verb: None,
        }
    }

    fn you() -> SourceRef {
        SourceRef {
            id: "you".into(),
            name: "You".into(),
            kind: SourceKind::You,
        }
    }

    /// The per-lane minimum uses 0 as "nothing landed yet".
    #[test]
    fn the_lane_minimum_treats_zero_as_no_landed_hit_yet() {
        let mut a = Agg::new();
        a.add_out(&you(), &hit("Melee", 30, false), false);
        a.add_out(&you(), &hit("Melee", 12, false), false);
        let s = a.out.get("you").expect("row");
        assert_eq!(s.by_skill.get("Melee").expect("lane").min, 12);
        assert_eq!(s.by_skill.get("Melee").expect("lane").max, 30);
    }

    /// A miss creates a row, which is why the drop rule reads map size and not a total.
    #[test]
    fn an_encounter_of_pure_misses_is_not_empty() {
        let mut a = Agg::new();
        assert!(a.is_empty());
        a.add_out_miss(
            &you(),
            &MissFold {
                mtype: MissType::Dodge,
                skill: "Melee",
                verb: None,
                lane_skill: None,
                modifiers: &[],
                target: "a bat",
                ts: 0,
            },
        );
        assert!(!a.is_empty());
        assert_eq!(Agg::sum(&a.out), 0);
        let s = a.out.get("you").expect("row");
        assert_eq!(s.misses, 1);
        assert_eq!(s.miss[MissType::Dodge as usize], 1);
    }

    /// A resist moves no damage total and still opens the lane it was resisted on.
    #[test]
    fn a_resist_opens_a_lane_and_moves_no_total() {
        let mut a = Agg::new();
        a.add_out(&you(), &hit("Melee", 30, false), false);
        a.add_out_resist(&you(), "Cajoling Whispers", "spell");
        let s = a.out.get("you").expect("row");
        assert_eq!(s.total, 30);
        assert_eq!(s.resists, 1);
        assert_eq!(s.by_skill.get("Cajoling Whispers").expect("lane").hits, 0);
        assert_eq!(
            s.by_skill.get("Cajoling Whispers").expect("lane").resists,
            1
        );
    }

    /// The one legal kind transition is `Other` → `Member`, and it is one-way.
    #[test]
    fn a_recorded_row_upgrades_to_member_and_never_back() {
        let mut a = Agg::new();
        let other = SourceRef {
            id: "member:dranix".into(),
            name: "Dranix".into(),
            kind: SourceKind::Other,
        };
        let member = SourceRef {
            kind: SourceKind::Member,
            ..other.clone()
        };
        a.add_out(&other, &hit("Melee", 10, false), false);
        assert_eq!(
            a.out.get("member:dranix").expect("row").kind,
            SourceKind::Other
        );
        a.add_out(&member, &hit("Melee", 10, false), false);
        assert_eq!(
            a.out.get("member:dranix").expect("row").kind,
            SourceKind::Member
        );
        a.add_out(&other, &hit("Melee", 10, false), false);
        assert_eq!(
            a.out.get("member:dranix").expect("row").kind,
            SourceKind::Member
        );
        // …and the whole time it is one row, one id, one total.
        assert_eq!(a.out.len(), 1);
        assert_eq!(Agg::sum(&a.out), 30);
    }

    /// `inc_heal` is the one named-total map that counts as well as sums.
    #[test]
    fn only_the_incoming_heal_ledger_counts_its_lines() {
        let mut a = Agg::new();
        a.add_inc_heal("dranix", "Dranix", 100);
        a.add_inc_heal("dranix", "Dranix", 50);
        a.add_enemy_heal("a bat#1", "a bat", 20);
        assert_eq!(a.inc_heal.get("dranix").expect("row").count, 2);
        assert_eq!(a.inc_heal.get("dranix").expect("row").amount, 150);
        assert_eq!(a.enemy_heal.get("a bat#1").expect("row").count, 0);
        assert_eq!(Agg::sum_heal(&a.enemy_heal), 20);
    }

    /// The histogram as it used to be derived: a walk over every (skill, second) bucket.
    fn recount(r: &RoundsAccum) -> Vec<i64> {
        let mut hist: Vec<i64> = Vec::new();
        for seconds in r.buckets().values() {
            for &hits in seconds.values() {
                let idx = (hits - 1).max(0) as usize;
                if hist.len() <= idx {
                    hist.resize(idx + 1, 0);
                }
                hist[idx] += 1;
            }
        }
        hist
    }

    /// A fixture fold: a deterministic spread of hits over four lanes (spelled in mixed case, as
    /// the log does) and a few hundred seconds, clustered so buckets reach one to six hits.
    fn rounds_fixture(seed: u64, hits: usize) -> RoundsAccum {
        const LANES: [&str; 4] = ["Melee", "Backstab", "KICK", "Flying Kick"];
        let mut r = RoundsAccum::default();
        let mut x = seed;
        for _ in 0..hits {
            x = x
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            let lane = LANES[(x >> 60) as usize % LANES.len()];
            let second = ((x >> 33) % 300) as i64;
            accrue_round(&mut r, lane, second * 1_000 + ((x >> 20) % 1_000) as i64);
        }
        r
    }

    /// The incremental histogram is the recount, on a fold and after a merge.
    #[test]
    fn the_rounds_histogram_kept_on_ingest_is_the_recount_of_the_buckets() {
        let r = rounds_fixture(7, 900);
        let hist = finalize_rounds(&r);
        assert_eq!(hist, recount(&r));
        assert!(
            hist.len() >= 3,
            "the fixture reaches multi-hit buckets: {hist:?}"
        );
        assert_ne!(*hist.last().expect("some bucket"), 0, "no trailing zero");
        // Lanes are keyed lowercase whatever the line's casing, so a `KICK` and a `kick` share.
        assert!(r.buckets().contains_key("kick"));
        assert!(!r.buckets().contains_key("KICK"));

        let mut into = rounds_fixture(11, 400);
        into.merge(rounds_fixture(13, 500));
        assert_eq!(finalize_rounds(&into), recount(&into));
        // …and an empty merge into anything, or anything into empty, is the recount too.
        let mut empty = RoundsAccum::default();
        empty.merge(rounds_fixture(17, 50));
        assert_eq!(finalize_rounds(&empty), recount(&empty));
        assert!(finalize_rounds(&RoundsAccum::default()).is_empty());
    }
}
