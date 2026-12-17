//! The proc ledger a segment's aggregate carries: Strike, poison and dispel lanes, the coats
//! applied, and the swing and active-time denominators a proc rate is read against.

use crate::combat::procdetect::{add_spell_proc, SpellProcFold, SpellProcLane};
use crate::jsmap::JsMap;
use std::collections::HashSet;

pub const SPELL_BLADE_STATE: &str = "invocation:spellblade";

/// A whole-second log records evidence of one second of melee per isolated attack round.
/// Swings up to ten seconds apart bridge one continuous stretch. Simultaneous swings share it.
#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct MeleeClock {
    last: Option<i64>,
    ms: i64,
}

impl MeleeClock {
    fn note(&mut self, ts: i64) {
        let delta = self.last.map_or(1_000, |last| match ts - last {
            gap if gap <= 0 => 0,
            gap @ 1..=10_000 => gap,
            _ => 1_000,
        });
        self.ms += delta;
        self.last = Some(self.last.map_or(ts, |last| ts.max(last)));
    }
}

#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct MeleeExposure {
    all: MeleeClock,
    blade: MeleeClock,
    /// Old checkpoints contain counts but no clock. Never divide those counts by partial time.
    unmeasured: bool,
}

impl MeleeExposure {
    fn legacy() -> Self {
        Self {
            unmeasured: true,
            ..Self::default()
        }
    }

    pub fn note(&mut self, ts: i64, blade_active: bool) {
        self.all.note(ts);
        if blade_active {
            self.blade.note(ts);
        }
    }

    pub fn end_blade_interval(&mut self) {
        self.blade.last = None;
    }

    pub fn seconds(&self) -> Option<(f64, f64)> {
        (!self.unmeasured).then_some((self.all.ms as f64 / 1000., self.blade.ms as f64 / 1000.))
    }
}

/// A rogue-poison Strike lane. Keyed by the display name, ambiguity included — an emote shared by
/// two Strikes keeps both in one ` / `-joined label. The count is exact, the name may not be.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct StrikeLane {
    pub name: String,
    /// The canon key of every Strike the label may name (`strike_keys`), fixed with the label.
    pub keys: Vec<String>,
    pub count: i64,
    pub ambiguous: bool,
}

/// An emote label may name several Strikes — one emote sentence is shared by two venoms — and the
/// ledger keeps both in one ` / `-joined label. Every candidate is joined against the damage lanes
/// and every candidate suppresses its spell-proc twin.
pub fn strike_keys(label: &str) -> Vec<String> {
    label
        .split(" / ")
        .map(|n| eqlog::names::spell_canon_key(n.trim()))
        .collect()
}

/// A poison-typed damage lane. The game states the damage type on every typed spell line, so this
/// is printed fact rather than a name-matched guess. An index over damage already counted.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PoisonLane {
    pub name: String,
    pub count: i64,
    pub total: i64,
}

/// A dispel landing lane. Every one is ambiguous by construction — each message tier is shared by
/// 2–3 spells.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DispelLane {
    pub name: String,
    pub count: i64,
}

/// One coat applied inside a segment, in order.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct CoatMark {
    pub poison: String,
    pub ts: i64,
}

/// Only the observations attributable to a group member or pet. Their invocation, inventory
/// and unattributed poison emotes cannot be read from the local player's log.
#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct MemberProcs {
    pub swings: i64,
    pub melee_exposure: MeleeExposure,
    pub spell_procs: JsMap<SpellProcLane>,
    pub slay: i64,
    pub finishing_blow: i64,
}

impl MemberProcs {
    pub(super) fn add_swing(&mut self, ts: i64, verb: Option<&str>) {
        self.swings += 1;
        if verb != Some("shoot") {
            self.melee_exposure.note(ts, false);
        }
    }

    pub(super) fn add_spell_proc(&mut self, f: &SpellProcFold) {
        add_spell_proc(&mut self.spell_procs, f, self.swings);
    }

    /// Keep the accumulated observations but never bridge a departure and a later rejoin.
    pub(super) fn end_interval(&mut self) {
        self.melee_exposure.all.last = None;
        for lane in self.spell_procs.values_mut() {
            lane.end_interval();
        }
    }
}

/// Distinguish pets by owner and canonical name, even when one player has multiple summons.
#[derive(Debug, serde::Serialize, serde::Deserialize)]
pub struct PetProcs {
    pub owner_key: String,
    pub name: String,
    pub actor: MemberProcs,
}

/// The per-segment proc accumulator. Pure counters, incremented on ingest from lines the game
/// printed, so a downsampled or truncated timeline can never move a number here.
#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct ProcAccum {
    pub strikes: JsMap<StrikeLane>,
    /// Weakening-Strike landings — broken out because it is the one we time.
    pub slow_lands: i64,
    /// Absolute ts of the first slow landing in this segment (0 = none).
    pub first_slow_ts: i64,
    pub poison_damage: JsMap<PoisonLane>,
    pub dispels: JsMap<DispelLane>,
    /// Your coats applied inside this segment, in order.
    pub coats: Vec<CoatMark>,
    pub stance_switches: i64,
    pub invocation_switches: i64,
    /// Your logged swing attempts here: melee + slay hits, plus your misses. The mechanical
    /// denominator for a chance-on-hit proc rate. The log does not distinguish main-hand from
    /// off-hand or double/triple attack, so this is swings as logged.
    pub swings: i64,
    #[serde(default = "MeleeExposure::legacy")]
    pub melee_exposure: MeleeExposure,
    /// `<kind>:<key>` → how many of those swings were logged while that state was open. The other
    /// half of a link: "it never fired without it" is evidence only in proportion to the swings
    /// there were without it.
    pub swings_by_state: JsMap<i64>,
    /// Ms of the meter's own active time that elapsed while a state was open — the PPM denominator
    /// for a lane whose source window is known. Folded from the same per-hit delta the window ledger
    /// receives, so the two cannot drift.
    pub active_ms_by_state: JsMap<i64>,
    /// Cast-less spell lanes, keyed by `spell_canon_key`. Their damage is already inside this
    /// segment's outgoing total — an index, never a second accumulation.
    pub spell_procs: JsMap<SpellProcLane>,
    /// Separate from the local player's totals. Only observations made during membership count.
    #[serde(default)]
    pub group: JsMap<MemberProcs>,
    #[serde(default)]
    pub pets: JsMap<PetProcs>,
}

impl ProcAccum {
    pub(super) fn end_member_interval(&mut self, key: &str) {
        if let Some(m) = self.group.get_mut(key) {
            m.end_interval();
        }
        for pet in self.pets.values_mut().filter(|pet| pet.owner_key == key) {
            pet.actor.end_interval();
        }
    }

    /// Count one of your logged swing attempts against the states open when you made it. The total
    /// and the per-state split move together so no call site can update one without the other.
    pub fn add_swing(&mut self, active: &HashSet<String>) {
        self.swings += 1;
        for key in active {
            bump_state(&mut self.swings_by_state, key, 1);
        }
    }

    /// Charge one hit's active-time delta to every state open for it. Called on every folded damage
    /// line, incoming included, because that is what the meter's own `active_ms` counts — the two
    /// denominators must mean the same thing to be comparable.
    pub fn add_active_ms(&mut self, ms: i64, active: &HashSet<String>) {
        if ms <= 0 {
            return;
        }
        for key in active {
            bump_state(&mut self.active_ms_by_state, key, ms);
        }
    }

    pub fn add_spell_proc(&mut self, f: &SpellProcFold) {
        add_spell_proc(&mut self.spell_procs, f, self.swings);
    }

    pub fn add_strike(&mut self, name: &str, ambiguous: bool, ts: i64, is_slow: bool) {
        if !self.strikes.contains_key(name) {
            self.strikes.insert(
                name.to_string(),
                StrikeLane {
                    name: name.to_string(),
                    keys: strike_keys(name),
                    count: 0,
                    ambiguous,
                },
            );
        }
        self.strikes.get_mut(name).expect("just inserted").count += 1;
        if is_slow {
            self.slow_lands += 1;
            if self.first_slow_ts == 0 {
                self.first_slow_ts = ts;
            }
        }
    }

    pub fn add_poison_damage(&mut self, skill: &str, amount: i64) {
        if !self.poison_damage.contains_key(skill) {
            self.poison_damage.insert(
                skill.to_string(),
                PoisonLane {
                    name: skill.to_string(),
                    count: 0,
                    total: 0,
                },
            );
        }
        let s = self.poison_damage.get_mut(skill).expect("just inserted");
        s.count += 1;
        s.total += amount;
    }

    pub fn add_dispel(&mut self, label: &str) {
        if !self.dispels.contains_key(label) {
            self.dispels.insert(
                label.to_string(),
                DispelLane {
                    name: label.to_string(),
                    count: 0,
                },
            );
        }
        self.dispels.get_mut(label).expect("just inserted").count += 1;
    }
}

fn bump_state(map: &mut JsMap<i64>, key: &str, by: i64) {
    *map.get_or_insert_with(key, || 0) += by;
}
