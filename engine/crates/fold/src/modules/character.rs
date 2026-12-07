//! `src/main/modules/character.ts` — the active CharacterRef, the current zone and the current
//! level, on one transport.
//!
//! The ref is pushed in, not folded: a construction input (`ClusterDeps::character`) derived from
//! the log's filename, so it states a fact about the RUN rather than about the log's contents.
//! `reset()` keeps it; everything log-derived clears.
//!
//! The level is the latest statement with `/who` breaking a tie, and it never enters the ding
//! series — a `/who` row is not a level-up, and the chart, the per-level history and the projection
//! are all anchored on that series.
//!
//! `seq` is this module's own revision, monotonic and never reset: state here moves without a log
//! event (`set_character`), and `useModule` dedupes with `d.seq <= knownSeq`.

use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::modules::gaps_locs::loc_of;
use crate::modules::move_speeds::MoveSpeeds;
use crate::modules::pet_gear::PetGearReader;
use crate::modules::pet_summons::PetSummons;
use crate::EqModule;
use serde::Serialize;
use serde_json::{json, Value};

/// `shared/currentLevel.ts LevelStatement`.
#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct LevelStatement {
    level: i64,
    /// LOG timestamp of the line that stated it (not a wall clock).
    ts: i64,
    #[serde(with = "crate::persist::static_str")]
    source: crate::persist::Static,
}

/// `laterStatement` — latest wins, `/who` breaks a tie. Total, so the winner is decided by the rule
/// rather than by arrival order.
fn next_wins(held: &LevelStatement, next: &LevelStatement) -> bool {
    if next.ts > held.ts {
        return true;
    }
    if next.ts < held.ts {
        return false;
    }
    next.source == "who"
}

/// `shared/characterTypes.ts LoggedLoc` — one `Your Location is` line (EQ Legends writes `/loc`
/// to the log), in `/loc`'s own order: north/south, west/east, elevation.
#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct LoggedLoc {
    ns: f64,
    ew: f64,
    z: f64,
    /// LOG timestamp of the line.
    ts: i64,
}

/// How many logged positions are kept: the Maps tab's marker and the one before it (its heading).
const LOCS_KEPT: usize = 2;

/// The game's one bind line (agent/MEASURED.md, "What the log says about ports"): Bind Affinity's
/// cast-on-you text, so a `buffApply` with the spell DB and a `spellEmote` without it. A death proves
/// nothing (EQ Legends returns you to the zone's safe point), so only this line moves the bind.
const BIND_LINE: &str = "You feel yourself bind to the area.";

/// `shared/characterTypes.ts BindPoint` — the last bind the log saw: the zone the log stood in at that
/// line (absent when no zone line had come yet) and the line's LOG timestamp.
#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct BindPoint {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    zone: Option<String>,
    ts: i64,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct CharacterModule {
    /// The `CharacterRef` as JSON, or `None` for the null the snapshot publishes.
    character: Option<Value>,
    zone: Option<String>,
    /// The current zone's last logged positions, oldest first; a zone line empties it.
    locs: Vec<LoggedLoc>,
    level: Option<LevelStatement>,
    /// The last `You feel yourself bind to the area.` and where it was.
    bind: Option<BindPoint>,
    /// The module's own revision, monotonic for the life of the process. See the header.
    rev: i64,
    /// The ref waiting for the first reset. The double option is the point: the outer is "has
    /// `set_character` been called yet", the inner is the ref it was called with — and the call
    /// itself moves the revision, so a `None` ref and no call at all publish different seqs.
    pending: Option<Option<Value>>,
    /// The newest `/pet inventory check` (`pet_gear.rs`). Kept through a rebirth: nothing states
    /// that a rebirth empties the pet inventory, and the check carries its own stamp.
    pet_gear: PetGearReader,
    /// Your newest pet summon cast per spell line (`pet_summons.rs`): which pet you run, at which
    /// rank. Cleared with the rest of the log-derived state; a reincarnation needs no rule, the
    /// first summon after it is newer than every old one.
    #[serde(default)]
    pet_summons: PetSummons,
    /// Your fastest run and mount pair of `/loc` lines (`move_speeds.rs`, the Maps tab's zone size).
    #[serde(default)]
    speeds: MoveSpeeds,
}

impl CharacterModule {
    pub fn new(character: Option<Value>) -> Self {
        CharacterModule {
            character: None,
            zone: None,
            locs: Vec::new(),
            level: None,
            bind: None,
            rev: 0,
            pending: Some(character),
            pet_gear: PetGearReader::default(),
            pet_summons: PetSummons::default(),
            speeds: MoveSpeeds::default(),
        }
    }

    /// `setCharacter` — called by index.ts when the tailed character changes.
    pub fn set_character(&mut self, character: Option<Value>) {
        self.character = character;
        self.rev += 1;
    }

    /// Fold one statement in. A row restating a level you already dinged to still moves the
    /// revision: the age of the statement is part of the fact, and the surfaces hedge on it.
    fn state_level(&mut self, next: LevelStatement) {
        if let Some(held) = &self.level {
            if !next_wins(held, &next) {
                return;
            }
        }
        self.level = Some(next);
        self.rev += 1;
    }

    /// A `/loc` line: kept as the zone's newest position, the oldest past `LOCS_KEPT` dropped.
    fn logged_loc(&mut self, ev: &Event) {
        let Some([ns, ew, z]) = loc_of(message_text_of(ev.raw())) else {
            return;
        };
        // a zone line empties `locs`, so the newest one is in this zone
        if let Some(prev) = self.locs.last() {
            self.speeds
                .observe((prev.ns, prev.ew, prev.ts), (ns, ew, ev.ts()));
        }
        self.locs.push(LoggedLoc {
            ns,
            ew,
            z,
            ts: ev.ts(),
        });
        if self.locs.len() > LOCS_KEPT {
            self.locs.remove(0);
        }
        self.rev += 1;
    }

    /// The bind line: you are bound in the zone the log stands in now.
    fn bound(&mut self, ev: &Event) {
        if message_text_of(ev.raw()) != BIND_LINE {
            return;
        }
        self.bind = Some(BindPoint {
            zone: self.zone.clone(),
            ts: ev.ts(),
        });
        self.rev += 1;
    }
}

impl EqModule for CharacterModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "character"
    }

    fn reset(&mut self) {
        // The ref survives; see the header.
        self.zone = None;
        self.locs.clear();
        self.level = None;
        self.bind = None;
        self.pet_gear.clear();
        self.pet_summons.clear();
        self.speeds.clear();
        self.rev += 1;
        // The construction ref lands here, once: `rev` IS the published `seq`, so the ORDER of the
        // two bumps is observable, and the composition root spends them as reset-then-setCharacter.
        // A cluster built before `Fold::new` resets it would spend them the other way round.
        if let Some(character) = self.pending.take() {
            self.set_character(character);
        }
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        let gear = self.pet_gear.observe(ev);
        let summons = self.pet_summons.observe(ev);
        if summons {
            self.pet_gear.new_pet();
        }
        if gear || summons {
            self.rev += 1;
        }
        match ev.kind_of() {
            Kind::Epoch => {
                // Character rebirth: the wiped character's level, zone and bind say nothing about
                // this one. The ref is pushed in and stays.
                self.zone = None;
                self.locs.clear();
                self.level = None;
                self.bind = None;
                self.pet_summons.clear();
                self.rev += 1;
            }
            Kind::Zone => {
                let zone = ev.str("zone").map(str::to_string);
                // Any zone line, the same zone again included: a position from before it is not
                // where you are now.
                let had_locs = !self.locs.is_empty();
                self.locs.clear();
                if zone != self.zone || had_locs {
                    self.zone = zone;
                    self.rev += 1;
                }
            }
            Kind::Unknown => self.logged_loc(ev),
            Kind::BuffApply | Kind::SpellEmote => self.bound(ev),
            Kind::Level => self.state_level(LevelStatement {
                level: ev.int("level").unwrap_or(0),
                ts: ev.ts(),
                source: "ding",
            }),
            Kind::SelfWho => self.state_level(LevelStatement {
                level: ev.int("level").unwrap_or(0),
                ts: ev.ts(),
                source: "who",
            }),
            _ => {}
        }
    }

    /// The same cursor `snapshot` publishes, without building the state to read it.
    fn published_seq(&self) -> Option<i64> {
        Some(self.rev)
    }

    fn snapshot(&self) -> Value {
        // Three fields, two different absences: `character` publishes null (the TS field is
        // `CharacterRef | null`) while `zone`/`level` are `undefined` and `JSON.stringify` drops
        // them.
        let mut state = serde_json::Map::new();
        state.insert(
            "character".to_string(),
            self.character.clone().unwrap_or(Value::Null),
        );
        if let Some(zone) = &self.zone {
            state.insert("zone".to_string(), json!(zone));
        }
        if let Some(level) = &self.level {
            state.insert("level".to_string(), serde_json::to_value(level).expect("a"));
        }
        // Absent until the first bind line.
        if let Some(bind) = &self.bind {
            state.insert("bind".to_string(), serde_json::to_value(bind).expect("a"));
        }
        // Absent, like `zone`, until a `/loc` line in this zone.
        if !self.locs.is_empty() {
            state.insert(
                "locs".to_string(),
                serde_json::to_value(&self.locs).expect("a"),
            );
        }
        // Absent until a `/loc` pair fast enough to be a run (`move_speeds.rs`).
        if !self.speeds.is_empty() {
            state.insert(
                "moveSpeeds".to_string(),
                serde_json::to_value(&self.speeds).expect("a"),
            );
        }
        // Absent until the first `/pet inventory check`.
        if let Some(gear) = self.pet_gear.gear() {
            state.insert(
                "petGear".to_string(),
                serde_json::to_value(gear).expect("a"),
            );
        }
        // Absent until the game refuses your pet its weapon's proc after the newest check or summon.
        if let Some(ts) = self.pet_gear.refused_at() {
            state.insert("petProcRefusedAt".to_string(), json!(ts));
        }
        // Absent until your first pet summon cast; newest first.
        if !self.pet_summons.casts().is_empty() {
            state.insert(
                "petSpells".to_string(),
                serde_json::to_value(self.pet_summons.casts()).expect("a"),
            );
        }
        json!({ "seq": self.rev, "state": Value::Object(state) })
    }
}

#[cfg(test)]
mod tests {
    use super::CharacterModule;
    use crate::event::Event;
    use crate::EqModule;

    fn ev(json: &str) -> Event<'static> {
        Event::from_json(json).expect("json")
    }

    fn loc(text: &str, ts: i64) -> Event<'static> {
        ev(&format!(
            r#"{{"kind":"unknown","ts":{ts},"seq":1,"raw":"[Sun Oct 18 20:02:54 2026] {text}"}}"#
        ))
    }

    fn zone(name: &str, ts: i64) -> Event<'static> {
        ev(&format!(
            r#"{{"kind":"zone","ts":{ts},"seq":1,"zone":"{name}"}}"#
        ))
    }

    #[test]
    fn a_loc_pair_in_one_zone_serves_your_speed_and_a_zone_line_breaks_the_pair() {
        let mut m = CharacterModule::new(None);
        m.reset();
        m.on_event(&zone("The Southern Plains of Karana", 0), false);
        m.on_event(
            &loc("Your Location is 2049.85, 907.50, 44.91", 1_000),
            false,
        );
        m.on_event(
            &loc("Your Location is -2056.33, 907.50, -0.33", 65_000),
            false,
        );
        let ups = m.snapshot()["state"]["moveSpeeds"]["mount"]["ups"].as_f64();
        assert!(ups.is_some_and(|u| (u - 64.16).abs() < 0.01), "{ups:?}");
        // across a zone line the two positions are in different zones: no pair
        m.on_event(&zone("Lake Rathetear", 66_000), false);
        m.on_event(
            &loc("Your Location is 3000.00, 900.00, 0.00", 70_000),
            false,
        );
        assert!(m.snapshot()["state"]["moveSpeeds"].get("run").is_none());
    }

    #[test]
    fn the_zone_keeps_its_last_two_logged_locs_and_a_zone_line_empties_them() {
        let mut m = CharacterModule::new(None);
        m.reset();
        m.on_event(&zone("Crushbone", 0), false);
        assert!(
            m.snapshot()["state"].get("locs").is_none(),
            "absent before any /loc"
        );
        m.on_event(&loc("Your Location is 1.00, 2.00, 3.00", 1_000), false);
        m.on_event(&loc("You say, 'Hail, a gnoll'", 1_500), false);
        m.on_event(&loc("Your Location is 4.50, -5.25, 6.00", 2_000), false);
        let seq = m.snapshot()["seq"].clone();
        m.on_event(&loc("Your Location is -7.00, 8.00, 9.00", 3_000), false);
        let snap = m.snapshot();
        assert_ne!(snap["seq"], seq, "a /loc moves the revision");
        assert_eq!(
            snap["state"]["locs"],
            serde_json::json!([
                { "ns": 4.5, "ew": -5.25, "z": 6.0, "ts": 2_000 },
                { "ns": -7.0, "ew": 8.0, "z": 9.0, "ts": 3_000 }
            ]),
            "the two newest, oldest first, in /loc order"
        );
        m.on_event(&zone("Crushbone", 4_000), false);
        assert!(
            m.snapshot()["state"].get("locs").is_none(),
            "any zone line, the same zone too, forgets them"
        );
    }

    fn landed(kind: &str, text: &str, ts: i64) -> Event<'static> {
        ev(&format!(
            r#"{{"kind":"{kind}","ts":{ts},"seq":1,"raw":"[Sat Nov 28 17:05:31 2026] {text}"}}"#
        ))
    }

    #[test]
    fn the_bind_line_binds_you_in_the_zone_the_log_stands_in() {
        let mut m = CharacterModule::new(None);
        m.reset();
        let bind = "You feel yourself bind to the area.";
        m.on_event(&landed("spellEmote", bind, 500), false);
        assert_eq!(
            m.snapshot()["state"]["bind"],
            serde_json::json!({ "ts": 500 }),
            "before any zone line the bind has no zone"
        );
        m.on_event(&zone("North Kaladim", 1_000), false);
        m.on_event(&landed("spellEmote", bind, 2_000), false);
        m.on_event(&zone("South Kaladim", 3_000), false);
        assert_eq!(
            m.snapshot()["state"]["bind"],
            serde_json::json!({ "zone": "North Kaladim", "ts": 2_000 }),
            "a later zone line leaves the bind where it was"
        );
        m.on_event(&zone("Dagnor's Cauldron", 4_000), false);
        let seq = m.snapshot()["seq"].clone();
        // With the spell DB the same line is Bind Affinity's buffApply.
        m.on_event(&landed("buffApply", bind, 5_000), false);
        let snap = m.snapshot();
        assert_ne!(snap["seq"], seq, "a bind moves the revision");
        assert_eq!(
            snap["state"]["bind"],
            serde_json::json!({ "zone": "Dagnor's Cauldron", "ts": 5_000 })
        );
        m.on_event(
            &landed(
                "spellEmote",
                "You cannot seem to develop an affinity for this place. Try a city.",
                6_000,
            ),
            false,
        );
        m.on_event(&landed("buffApply", "You feel quick.", 6_500), false);
        assert_eq!(snap["state"]["bind"], m.snapshot()["state"]["bind"]);
        m.reset();
        assert!(
            m.snapshot()["state"].get("bind").is_none(),
            "a reset forgets it"
        );
    }

    #[test]
    fn a_pet_inventory_check_rides_the_snapshot_as_pet_gear() {
        let mut m = CharacterModule::new(None);
        m.reset();
        assert!(
            m.snapshot()["state"].get("petGear").is_none(),
            "absent before a check"
        );
        let seq = m.snapshot()["seq"].clone();
        m.on_event(
            &loc("Your pet has the following items equipped:", 7_000),
            false,
        );
        m.on_event(&loc("Primary: Fangol +10", 7_000), false);
        let snap = m.snapshot();
        assert_ne!(snap["seq"], seq, "a check moves the revision");
        assert_eq!(
            snap["state"]["petGear"],
            serde_json::json!({ "ts": 7_000, "items": [{ "slot": "Primary", "name": "Fangol +10" }] })
        );
        m.reset();
        assert!(
            m.snapshot()["state"].get("petGear").is_none(),
            "a reset forgets it"
        );
    }

    #[test]
    fn your_pet_summon_casts_ride_the_snapshot_as_pet_spells_newest_first() {
        let cast = |spell: &str, ts: i64| {
            ev(&format!(
                r#"{{"kind":"castBegin","ts":{ts},"seq":1,"raw":"[Sat Dec 05 19:27:51 2026] You begin casting {spell}.","spell":"{spell}"}}"#
            ))
        };
        let mut m = CharacterModule::new(None);
        m.reset();
        m.on_event(&cast("Burnout III", 1_000), false);
        assert!(
            m.snapshot()["state"].get("petSpells").is_none(),
            "absent before a summon"
        );
        let seq = m.snapshot()["seq"].clone();
        m.on_event(&cast("Greater Conjuration: Earth IX", 2_000), false);
        m.on_event(&cast("Lesser Summoning: Air", 3_000), false);
        let snap = m.snapshot();
        assert_ne!(snap["seq"], seq, "a summon moves the revision");
        assert_eq!(
            snap["state"]["petSpells"],
            serde_json::json!([
                { "name": "Lesser Summoning: Air", "ts": 3_000 },
                { "name": "Greater Conjuration: Earth IX", "ts": 2_000 }
            ])
        );
        m.reset();
        assert!(
            m.snapshot()["state"].get("petSpells").is_none(),
            "a reset forgets them"
        );
    }

    #[test]
    fn the_games_proc_refusal_rides_the_snapshot_until_the_next_summon() {
        let mut m = CharacterModule::new(None);
        m.reset();
        m.on_event(
            &loc(
                "Your pet's will is not sufficient to command its weapon.",
                5_000,
            ),
            false,
        );
        assert_eq!(m.snapshot()["state"]["petProcRefusedAt"], 5_000);
        m.on_event(
            &ev(r#"{"kind":"castBegin","ts":9000,"seq":1,"raw":"[Sat Dec 05 19:27:51 2026] You begin casting Frenzied Spirit X.","spell":"Frenzied Spirit X"}"#),
            false,
        );
        let snap = m.snapshot();
        assert!(
            snap["state"].get("petProcRefusedAt").is_none(),
            "a new pet starts over"
        );
    }
}
