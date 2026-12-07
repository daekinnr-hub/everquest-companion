//! `src/main/modules/progression.ts` — the range-queryable time series behind the leveling
//! analytics. Experience, CREDITED kills, WITNESSED kills, loot (an activity signal), the zone
//! timeline, the offline intervals, coin and deaths (`progression_ledger`) and a mirror of the
//! level/AA series, folded into ONE columnar snapshot so `shared/progressionStats.rangeStats`
//! has a single input.
//!
//! Not part of `leveling` because the contracts differ: `LevelingSnap` is deliberately UNCAPPED,
//! while this series grows at ~1.7k rows/day and must be capped — folding a drop-oldest ring into a
//! snapshot whose contract is "everything, forever" is a semantic trap. It duplicates ~220 level/AA
//! rows on purpose and duplicates no DERIVATION.
//!
//! `killTs` holds only kills the log attributes to YOU: your own killing blow, plus a bound pet's.
//! Measured against the experience lines of the same span that is a strong correlation and never an
//! identity (a group-mate's blow still pays party exp; grey kills pay nothing). Third-party kills go
//! to `witnessTs` and enter no rate, so a busy zone cannot inflate your farming.
//!
//! Pet binding mirrors the combat engine with the one distinction a world-model-less module can
//! make: SUMMONED pets persist across zones, CHARMED pets do not, so a zone line clears only the
//! charmed set. A charmed mob also sends the pet-claim tell, so a claim for a name already charmed
//! re-arms the charm rather than being promoted — otherwise one tell would credit that mob's kills
//! to you forever, in every zone.
//!
//! The experience join looks BACKWARD, and the direction is measured: over a full-log sweep the
//! slain line nearest an experience line is the one AFTER it, at a gap of 0-1 s, and not one
//! experience line in the log follows its kill inside 4 s. So a kill takes the most recent
//! UNCLAIMED line within `KILL_EXP_JOIN_MS` before it, the claim CONSUMES the line, and every kill
//! line consumes — witnessed ones included, or a group-mate's party experience would be handed to
//! your own next kill. A kill with no line in its window carries no exp at all, which the UI states
//! as such and never as 0% (law 1).
//!
//! Offline intervals are the one column that is a derived absence rather than a log line — the
//! `offlineGap` events `fold::session` synthesizes — and they are folded VERBATIM, with no merging
//! and no inference. `rangeStats` is the single place that decides what a logout means for idle
//! time, active time and every rate.
//!
//! The TS's pending-delta twin is absent: `flush_delta` is defaulted in this crate and no caller
//! reads it, so every published field comes off the live columns. `dropped` and `windowStart` are
//! published and are kept in full.

use super::progression_crawls::Crawls;
use super::progression_ledger::Ledger;
use crate::event::{Event, Kind};
use crate::jsfn::starts_with_you_word;
use crate::EqModule;
use eqlog::names::id_key;
use serde::Serialize;
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

/// Drop-oldest caps — a retention FLOOR, not a hard length (see `TRIM_BATCH`). At these caps the
/// columnar payload is ~124k numbers plus ~4k short strings, covering roughly 24 days of heavy
/// play. Deliberately not downsampled or bucketed: a mixed-resolution store makes every range query
/// lie about its own precision. Nothing is persisted — the store is rebuilt from the log at launch.
const EXP_CAP: usize = 40_000;
const KILL_CAP: usize = 40_000;
const WITNESS_CAP: usize = 20_000;
const LOOT_CAP: usize = 20_000;
/// Zone bands are the cheapest and most valuable column — this covers months.
const ZONE_CAP: usize = 4_000;
/// Like the zone bands but rarer by orders of magnitude; it exists only so no column here can grow
/// without a stated bound.
const OFFLINE_CAP: usize = 4_000;
/// The named recent-kills ring, capped by COUNT rather than by the column policy: it is a display
/// feed for a card that renders 25 rows, so 50 is one screenful of headroom.
const RECENT_KILL_CAP: usize = 50;

/// How much slack a full column is allowed before it is trimmed back to its cap.
///
/// Trimming the front of a 40k array costs a full memmove, so trimming on every sample past the cap
/// would make a long historical replay quadratic. The consequence, and the reason the caps are a
/// retention FLOOR: a column can transiently hold up to this many entries more than its cap, and it
/// never holds fewer.
const TRIM_BATCH: usize = 1024;

/// `shared/kills.ts KILL_EXP_JOIN_MS` — how far BACK a kill may reach for its experience line.
const KILL_EXP_JOIN_MS: i64 = 2500;

/// How far back a credited kill takes the level the player's `/con` of that mob stated, in the same
/// zone stay (owner, 2026-12-05: "match by the mob's level from /con"). Five minutes: on both
/// players' logs the latest con of the same name within it keys XP per kill as well as the con
/// printed just before the kill, with a third more kills (MEASURED.md, "XP per kill").
const CON_KILL_JOIN_MS: i64 = 300_000;

/// A named row for a credited kill — a display duplicate; no statistic reads it. Public because
/// `kills.recent` is a view over this ring, and a view reads the module's own rows.
#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressionKill {
    /// When, on the log's own clock.
    pub ts: i64,
    /// The mob's raw display name — what the deep link into the Mobs surface is built from.
    pub name: String,
    /// `0` for your own killing blow, `1` for a bound pet's.
    pub credit: i64,
    /// Raw zone name, or `''` before the first zone line — the same "unknown, never fabricated"
    /// rule the -1 zone index states in the column.
    pub zone: String,
    /// Bitfield: `1` the exp line stated no percentage, `2` it was party exp. Absent means there
    /// was no exp line at all, which is a different sentence from "an exp line that said nothing".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exp_flag: Option<i64>,
    /// The percentage the line stated, when it stated one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exp_pct: Option<f64>,
}

/// An experience line waiting to be claimed by the kill line that follows it.
#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
struct PendingExp {
    ts: i64,
    pct: Option<f64>,
    party: bool,
    bonus: bool,
}

/// `expFlag` bits: `1` no percentage stated, `2` party experience, `4` an XP event's `(with a
/// bonus)` line (owner, 2026-11-28). The first two keep their meaning.
fn exp_flag(pct: Option<f64>, party: bool, bonus: bool) -> i64 {
    i64::from(pct.is_none()) | if party { 2 } else { 0 } | if bonus { 4 } else { 0 }
}

/// `ProgressionSnap` — the published columns, index-aligned in groups.
#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Snap {
    exp_ts: Vec<i64>,
    exp_pct: Vec<f64>,
    exp_flag: Vec<i64>,
    kill_ts: Vec<i64>,
    kill_zone: Vec<i64>,
    kill_credit: Vec<i64>,
    /// Index into `killNames`: every credited kill's mob, so the app can measure XP per kill by
    /// mob, level and zone (MEASURED.md, "XP per kill"). A name table, not a string column.
    kill_name: Vec<i64>,
    /// The joined experience line's stated percent, or -1 (no line, or one that stated none).
    kill_exp_pct: Vec<f64>,
    /// The joined line's `expFlag` bits, or -1 when no experience line was joined.
    kill_exp_flag: Vec<i64>,
    /// The mob's level from the latest `/con` of that name in the same zone stay, at most
    /// `CON_KILL_JOIN_MS` before the kill, or -1: XP per kill can be keyed by the mob's level.
    #[serde(default)]
    kill_con_level: Vec<i64>,
    /// Every distinct credited-kill name, in first-seen order. Never trimmed: it is bounded by the
    /// game's mob names, and a trim would renumber every `killName`.
    kill_names: Vec<String>,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    kill_name_at: HashMap<String, i64>,
    witness_ts: Vec<i64>,
    recent_kills: Vec<ProgressionKill>,
    loot_ts: Vec<i64>,
    zone_start: Vec<i64>,
    zone_end: Vec<i64>,
    zone_name: Vec<String>,
    offline_start: Vec<i64>,
    offline_end: Vec<i64>,
    offline_camped: Vec<i64>,
    level_ts: Vec<i64>,
    level_value: Vec<i64>,
    aa_gain_ts: Vec<i64>,
    aa_gain_amount: Vec<i64>,
    #[serde(flatten)]
    ledger: Ledger,
    #[serde(flatten)]
    crawls: Crawls,
    last_ts: i64,
    window_start: i64,
    dropped: i64,
}

/// Cumulative drops per capped column — feeds `windowStart`.
#[derive(Default, serde::Serialize, serde::Deserialize)]
struct DropFront {
    exp: i64,
    kill: i64,
    witness: i64,
    loot: i64,
    zone: i64,
    offline: i64,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct ProgressionModule {
    s: Snap,
    seq: i64,
    dropped_by: DropFront,
    /// Summoned pets (pet-claim tells, never charmed). They follow you through a zone line.
    claimed: HashSet<String>,
    /// Pets bound right now by charm. Charm cannot survive a zone transition (law 4).
    charmed: HashSet<String>,
    /// Every name ever charmed this epoch — a charmed mob tells you it is your pet too, and that
    /// claim must never promote it to a zone-surviving summoned pet.
    ever_charmed: HashSet<String>,
    pending_exp: Option<PendingExp>,
    /// The latest `/con` of each mob (`id_key`) in this zone stay: `(ts, level)`. A zone line clears
    /// it; it appears in no snapshot.
    #[serde(default)]
    cons: HashMap<String, (i64, i64)>,
    /// The announce cursor — see [`crate::announce`]. It moves on every column push, trim and
    /// rebirth, and NOT on the `Snap::last_ts` advance (efficiency review 2026-12-03 #2). That
    /// advance is once per active log second, and announcing it made every reader re-fetch the
    /// whole snapshot (0.6 MB live, 3.2 MB with log history merged in main) for one integer. The
    /// integer is announced by the `logClock` module instead (`log_clock.rs`), and the app puts it
    /// back into the snapshot it holds (`shared/progressionSettle.ts withLogClock`), so
    /// `zoneBands.ts` still clamps the open zone interval's right edge to a `lastTs` that grows.
    ///
    /// The three pet arms, which mutate binding sets nobody can read, say nothing on their own.
    announce: crate::announce::Announce,
    /// Moves with every column push, trim and rebirth: everything in `Snap` but `last_ts`.
    cols_rev: u64,
    /// The `state` built at a column revision. `last_ts` moves while the ~150k integers in the
    /// columns stand still, so a snapshot asked between two column moves (a window opening, a
    /// re-ask after a character frame) clones the memo and patches `lastTs` in.
    #[serde(skip)]
    state_at: RefCell<Option<(u64, Value)>>,
}

/// Drop-oldest across parallel columns that must stay index-aligned. Returns how many leading
/// entries went (0 while the column is still inside `cap + TRIM_BATCH`).
///
/// The length decision is made once here and each caller applies the same `drop` to its own
/// columns, because the borrow checker will not hand out several `&mut` fields through one slice.
pub(crate) fn cap_drop(cap: usize, len: usize) -> usize {
    if len < cap + TRIM_BATCH {
        0
    } else {
        len - cap
    }
}

impl ProgressionModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// The recent-kills pull seam — the ring the Overview's kill feed draws, oldest first as the
    /// module keeps it. The view reverses it; a module that reversed for a view would have an
    /// opinion about who is reading.
    #[must_use]
    pub fn recent_kills(&self) -> &[ProgressionKill] {
        &self.s.recent_kills
    }

    /// The level column — `(ts, level)` pairs, in fold order. Uncapped, because the chart needs
    /// every ding; ~5k rows a year including the AA column beside it.
    pub fn levels(&self) -> impl Iterator<Item = (i64, i64)> + '_ {
        self.s
            .level_ts
            .iter()
            .copied()
            .zip(self.s.level_value.iter().copied())
    }

    /// The AA column — `(ts, amount)` pairs, in fold order.
    pub fn aa_gains(&self) -> impl Iterator<Item = (i64, i64)> + '_ {
        self.s
            .aa_gain_ts
            .iter()
            .copied()
            .zip(self.s.aa_gain_amount.iter().copied())
    }

    /// The view layer's change signal — `foldsink::source_revision` — and it is the announce
    /// cursor: every push to a column a view reads (`levels`, `aa_gains`, `recent_kills`) bumps it
    /// (see `fold` and `push_kill`), as does a rebirth, so it can never miss a row. No view reads
    /// `last_ts`, so the clock no longer moves it. The fold's own `seq` was reported here before,
    /// and re-cut the progression and kills windows on every event of the fold.
    #[must_use]
    pub fn revision(&self) -> i64 {
        self.announce.cursor()
    }

    /// A pet addressed you as master. For a name never seen charmed this is the only binding signal
    /// a random-named SUMMONED pet gets, and summoned pets follow you across zones, so it binds
    /// permanently. For a name we HAVE seen charmed it is a charmed mob restating a relationship a
    /// zone line ends, so it re-arms the charmed set instead.
    fn on_claim(&mut self, key: String) {
        if self.ever_charmed.contains(&key) {
            self.charmed.insert(key);
        } else {
            self.claimed.insert(key);
        }
    }

    fn push_exp(&mut self, ts: i64, pct: Option<f64>, party: bool, bonus: bool) {
        // A line that stated no pct is stored as -1 plus flag bit 1 — never 0.
        let flag = exp_flag(pct, party, bonus);
        self.s.exp_ts.push(ts);
        self.s.exp_pct.push(pct.unwrap_or(-1.0));
        self.s.exp_flag.push(flag);
        // Offer it to the kill line that follows. An unclaimed older line is simply replaced: two
        // experience lines with no kill between them means the first one's kill never printed, and
        // a stale line handed to a later kill is a fabricated attribution.
        self.pending_exp = Some(PendingExp {
            ts,
            pct,
            party,
            bonus,
        });
        self.trim();
        self.columns_moved();
    }

    /// The experience line this kill line claims, or `None`. Claiming CONSUMES it.
    fn take_exp(&mut self, ts: i64) -> Option<PendingExp> {
        let p = self.pending_exp.take()?;
        if ts < p.ts || ts - p.ts > KILL_EXP_JOIN_MS {
            return None;
        }
        Some(p)
    }

    /// A `/con`: the mob's level, kept for a kill of that mob in this zone stay.
    fn on_consider(&mut self, ev: &Event) {
        let level = ev.int("level").unwrap_or(0);
        if level > 0 {
            self.cons
                .insert(id_key(ev.str("mob").unwrap_or_default()), (ev.ts(), level));
        }
    }

    /// Self kill / bound-pet kill (credited) vs everybody else's (witnessed).
    fn on_death(&mut self, ev: &Event) {
        let ts = ev.ts();
        let exp = self.take_exp(ts);
        let name = ev.str("name").unwrap_or_default().to_string();
        if ev.bool("bySelf") {
            self.push_kill(ts, 0, &name, exp);
            return;
        }
        // `X has been slain by You` is the third-person twin of the self shape, so counting it
        // would double every one of your own kills (`reducers.ts isCountedKill`, same rule).
        let killer = ev.str("killer").unwrap_or_default();
        if killer.is_empty() || starts_with_you_word(killer) {
            return;
        }
        let k = id_key(killer);
        if self.claimed.contains(&k) || self.charmed.contains(&k) {
            self.push_kill(ts, 1, &name, exp);
            return;
        }
        self.s.witness_ts.push(ts);
        self.trim();
        self.columns_moved();
    }

    fn push_kill(&mut self, ts: i64, credit: i64, name: &str, exp: Option<PendingExp>) {
        // -1 before the first zone line: unknown zone, never a fabricated one.
        let zone = self.s.zone_start.len() as i64 - 1;
        self.s.kill_ts.push(ts);
        self.s.kill_zone.push(zone);
        self.s.kill_credit.push(credit);
        let at = self.name_index(name);
        self.s.kill_name.push(at);
        self.s
            .kill_exp_pct
            .push(exp.and_then(|e| e.pct).unwrap_or(-1.0));
        self.s
            .kill_exp_flag
            .push(exp.map_or(-1, |e| exp_flag(e.pct, e.party, e.bonus)));
        let con = self
            .cons
            .get(&id_key(name))
            .filter(|(at, _)| ts >= *at && ts - at <= CON_KILL_JOIN_MS);
        self.s
            .kill_con_level
            .push(con.map_or(-1, |&(_, level)| level));
        self.push_kill_row(ts, credit, name, exp);
        self.trim();
        self.columns_moved();
    }

    /// The name's row in `killNames`, added on first sight.
    fn name_index(&mut self, name: &str) -> i64 {
        if let Some(&i) = self.s.kill_name_at.get(name) {
            return i;
        }
        let i = self.s.kill_names.len() as i64;
        self.s.kill_names.push(name.to_string());
        self.s.kill_name_at.insert(name.to_string(), i);
        i
    }

    fn push_kill_row(&mut self, ts: i64, credit: i64, name: &str, exp: Option<PendingExp>) {
        let mut row = ProgressionKill {
            ts,
            name: name.to_string(),
            credit,
            zone: self.s.zone_name.last().cloned().unwrap_or_default(),
            exp_flag: None,
            exp_pct: None,
        };
        if let Some(e) = exp {
            row.exp_flag = Some(exp_flag(e.pct, e.party, e.bonus));
            row.exp_pct = e.pct;
        }
        self.s.recent_kills.push(row);
        // Drop-oldest by COUNT, exactly — a 50-entry splice needs no TRIM_BATCH slack — and
        // deliberately outside the trim path: this ring's churn must not move `dropped`.
        if self.s.recent_kills.len() > RECENT_KILL_CAP {
            let over = self.s.recent_kills.len() - RECENT_KILL_CAP;
            self.s.recent_kills.drain(0..over);
        }
    }

    /// A derived absence: the character was out of the world between two known instants. Both edges
    /// arrive stated (the detector emits the gap at the login line that ended it), so this is a
    /// plain append and there is no open-ended offline interval. Non-positive spans are dropped —
    /// an interval covering no time is not evidence of anything.
    ///
    /// Note what is deliberately not done here: no zone interval is closed and no idle bookkeeping
    /// happens. The columns stay a record of what the log said.
    fn push_offline(&mut self, from_ts: i64, to_ts: i64, camped: bool) {
        if to_ts <= from_ts {
            return;
        }
        self.s.offline_start.push(from_ts);
        self.s.offline_end.push(to_ts);
        self.s.offline_camped.push(i64::from(camped));
        self.trim();
        self.columns_moved();
    }

    /// Close the open interval at the new zone's start, then open the next one.
    fn on_zone(&mut self, ts: i64, zone: &str) {
        let n = self.s.zone_start.len();
        if n > 0 && self.s.zone_end[n - 1] == 0 {
            self.s.zone_end[n - 1] = ts;
        }
        self.s.zone_start.push(ts);
        self.s.zone_end.push(0);
        self.s.zone_name.push(zone.to_string());
        // Charm cannot survive a zone transition; a summoned pet does (law 4).
        self.charmed.clear();
        // A con names a mob in this zone stay only.
        self.cons.clear();
        self.trim();
        self.columns_moved();
    }

    /// Enforce every cap, then re-derive the retention floor.
    /// A column moved: the revision the state memo is keyed on, and the announce cursor.
    fn columns_moved(&mut self) {
        self.cols_rev = self.cols_rev.wrapping_add(1);
        self.announce.changed(self.seq);
    }

    /// The published state, from the memo when the columns have not moved (see `state_at`).
    fn state(&self) -> Value {
        if let Some((rev, state)) = self.state_at.borrow().as_ref() {
            if *rev == self.cols_rev {
                let mut state = state.clone();
                state["lastTs"] = json!(self.s.last_ts);
                return state;
            }
        }
        let state = serde_json::to_value(&self.s).unwrap_or(Value::Null);
        *self.state_at.borrow_mut() = Some((self.cols_rev, state.clone()));
        state
    }

    fn clear(&mut self) {
        self.s = Snap::default();
        self.dropped_by = DropFront::default();
        self.claimed.clear();
        self.charmed.clear();
        self.ever_charmed.clear();
        self.pending_exp = None;
        self.cons.clear();
    }

    fn fold(&mut self, ev: &Event) {
        // Both see every event (their kinds are disjoint today; `|` keeps it so if they ever meet).
        if self.s.ledger.fold(ev) | self.s.crawls.fold(ev) {
            self.trim();
            self.columns_moved();
        }
        match ev.kind_of() {
            Kind::ExpGain => {
                self.push_exp(ev.ts(), ev.f64("pct"), ev.bool("party"), ev.bool("bonus"))
            }
            Kind::Death => self.on_death(ev),
            Kind::Zone => self.on_zone(ev.ts(), ev.str("zone").unwrap_or_default()),
            Kind::OfflineGap => self.push_offline(
                ev.int("fromTs").unwrap_or(0),
                ev.int("toTs").unwrap_or(0),
                ev.bool("camped"),
            ),
            Kind::Loot => {
                // A destroy counts here: `lootTs` is timestamps only, an ACTIVITY signal for the
                // idle heuristic and the zone bands, never a drop count. Emptying your bags is you
                // at the keyboard, so excluding it would manufacture idle time out of real play.
                self.s.loot_ts.push(ev.ts());
                self.trim();
                self.columns_moved();
            }
            Kind::Level => {
                // Uncapped (with aaGain): ~5k rows/year, and the chart needs every ding.
                self.s.level_ts.push(ev.ts());
                self.s.level_value.push(ev.int("level").unwrap_or(0));
                self.columns_moved();
            }
            Kind::AaGain => {
                self.s.aa_gain_ts.push(ev.ts());
                self.s.aa_gain_amount.push(ev.int("amount").unwrap_or(0));
                self.columns_moved();
            }
            // The three pet arms publish nothing: they move the claimed/charmed/ever-charmed sets,
            // which decide whether a LATER kill is credited or witnessed and appear in no snapshot.
            Kind::PetClaim => self.on_claim(id_key(ev.str("name").unwrap_or_default())),
            // Publishes nothing until a kill of that mob takes its level (`killConLevel`).
            Kind::Consider => self.on_consider(ev),
            Kind::Charm => {
                let key = id_key(ev.str("mob").unwrap_or_default());
                self.charmed.insert(key.clone());
                self.ever_charmed.insert(key);
            }
            Kind::Uncharm => {
                self.charmed
                    .remove(&id_key(ev.str("mob").unwrap_or_default()));
            }
            _ => {}
        }
    }
}

/// The trim and the window (2026-12-06): a child module for the factoring bar.
#[path = "progression_window.rs"]
mod window;

impl EqModule for ProgressionModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "progression"
    }

    fn reset(&mut self) {
        self.clear();
        self.seq = 0;
        self.cols_rev = self.cols_rev.wrapping_add(1);
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        // Character rebirth: everything before the boundary belongs to a dead same-name character
        // and would contaminate every rate. Note the early return — `lastTs` is not advanced by
        // the boundary event itself.
        if ev.kind_of() == Kind::Epoch {
            self.clear();
            self.columns_moved();
            return;
        }
        if ev.ts() > self.s.last_ts {
            // Not announced: `logClock` announces this same advance (see the `announce` field).
            // Every column push below bumps for itself.
            self.s.last_ts = ev.ts();
        }
        self.fold(ev);
    }

    /// Moves on a column push, a trim or a rebirth; the clock is `logClock`'s. See `announce`.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.state() })
    }

    /// The view pull seam. See `EqModule::as_progression`.
    fn as_progression(&self) -> Option<&ProgressionModule> {
        Some(self)
    }
}
