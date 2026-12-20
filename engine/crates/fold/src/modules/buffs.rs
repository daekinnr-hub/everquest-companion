//! A log-mined buff/debuff-duration model and a small simulation of which ENTITY each buff is bound
//! to. All state is derived from events; this file is the `EqModule` surface over the collaborators
//! the model is factored into.
//!
//! A buff INSTANCE is a pair (spell, target entity), keyed by (spell key, entity key). The same
//! spell can run on you AND your pet AND a mob at once — three independent instances, three
//! independent timers. There is no "pet" class: a pet is simply the entity currently claimed, and
//! buff-vs-debuff is a SPELL property read from the catalog's nature.
//!
//! An instance opens ONLY on a line that CONFIRMS the landing, keyed to the entity that line NAMES.
//! Never a cast, never an inferred or "current" target, never a resist — a resist prints no landing
//! line at all. Honest limit: where EQ surfaces no landing line, nothing is tracked. A cast records
//! a pending cast and an anchor; it displays nothing.
//!
//! This module is the only authoritative source of the RESOLVED wear-off signal. When it resolves a
//! wear-off against the live active set it synthesizes `buffExpired { spell, target }` back onto the
//! same bus so the alerts module can match one reliable kind for both sides of the question. The
//! event is stamped with the PRIMARY event's seq/ts/live, which is why those are recorded before
//! dispatching and why a derived `buffExpired` is refused at the top of `on_event`.
//!
//! An EPOCH is a character rebirth: clear all live state. What is kept is deliberate — the mined
//! durations, the everFaded/class maps, the learned emote recognition and the message overlay are
//! GAME knowledge, identical across a rebirth.
//!
//! An OFFLINE GAP is the character having been out of the world, and EQ pauses buff timers while it
//! is; it is also what answers an open log hole. It arrives drained immediately after its
//! `sessionStart`, and therefore BEFORE the zone line that follows every login — deliberate, because
//! this shift only moves clocks and the zone event landing next runs the ordinary entity censor.

use crate::event::{Event, Key, Kind};
use crate::jsmap::JsMap;
use crate::modules::buff_anchors::CastAnchors;
use crate::modules::buff_landing::{admit_landing, candidates_of, wear_off_candidates, Candidate};
use crate::modules::buff_procs::ProcStash;
use crate::modules::buffs_entities::PetEntities;
use crate::modules::buffs_instances::{BuffInstances, LandingSpec};
use crate::modules::buffs_mining::{OverlayMining, SharedMining};
use crate::modules::buffs_session::SessionFrame;
use crate::modules::buffs_shapes::{
    spell_key, EMOTE_MIN_OBSERVATIONS, EMOTE_WINDOW_MS, PERMANENT_ILLUSION, QUICK_BUFF, SELF_KEY,
};
use crate::modules::buffs_stats::SpellStats;
use crate::modules::buffs_view::ActiveBuff;
use crate::spell_facts::SpellFacts;
use crate::EqModule;
use eqlog::names::id_key;
use serde_json::{json, Value};
use std::cell::RefCell;
use std::rc::Rc;

/// Your pet's identity: a charm, a claim, a charm broken, a death. A child module, for the fields.
#[path = "buffs_pet_events.rs"]
mod pet_events;

/// The shared halves — the one cast-anchor history and the one learner, held by both this module
/// and the crowd-control one so the two cannot drift.
///
/// The borrow can never nest: the two modules are adjacent in the wiring order with nothing between
/// them, neither reaches into the other during a delivery, and each takes the borrow once at the top
/// of its own `on_event`.
/// `Default`: an empty core over no catalog, the placeholder a checkpoint restore reads a skipped
/// core into before the restoring module takes its own (`persist_state!`).
#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct BuffsCore {
    pub anchors: CastAnchors,
    pub stats: SpellStats,
}

pub type SharedCore = Rc<RefCell<BuffsCore>>;

pub fn shared_core(facts: SpellFacts) -> SharedCore {
    Rc::new(RefCell::new(BuffsCore {
        anchors: CastAnchors::new(),
        stats: SpellStats::new(facts),
    }))
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct BuffsModule {
    pub(crate) seq: i64,
    #[serde(with = "crate::persist::shared")]
    pub(crate) core: SharedCore,
    /// The pet/charm/target identity slots (the who/what).
    pub(crate) pets: PetEntities,
    /// The live (spell, entity) instances + every mutation over them.
    pub(crate) inst: BuffInstances,
    /// ts from which the Permanent Illusion AA is owned (self illusions become permanent).
    permanent_illusion_owned_ts: Option<i64>,
    /// Emote learning: recognize real landing-emote texts.
    emote_text_count: JsMap<i64>,
    /// Landings the gate refused for want of a swing, held for the swing line that follows.
    stash: ProcStash,
    /// Last-seen clock + the log-hole question.
    frame: SessionFrame,
    /// The observed-message overlay: which lines the miner is fed. Served by `messageOverlay`.
    #[serde(with = "crate::persist::shared")]
    mining: SharedMining,
    /// A read-only copy of the catalog for the landing gate, which asks it about NATURE. Taking a
    /// second copy rather than reaching through the shared borrow is what keeps `admit_landing` a
    /// plain function over immutable facts.
    #[serde(skip)]
    facts: SpellFacts,
    /// `stats.build_stats()` at a store version, handed back while the version stands: every write
    /// to the store bumps it, so an equal reading is the same record, and what the memo saves is
    /// sorting every key's samples again for a snapshot asked between two writes.
    #[serde(skip)]
    stats_at: RefCell<Option<(u64, serde_json::Map<String, Value>)>>,
    /// The `buffExpired` events synthesized while folding the current PRIMARY event, in emission
    /// order, waiting for the registry to take them.
    #[serde(skip)]
    derived: Vec<Event<'static>>,
    /// The last primary event's identity, which is what an expiry is stamped with. It is a FIELD
    /// rather than a parameter because a wall-clock tick synthesizes expiries too and has no event
    /// of its own to name — and the stamp is deliberately the log's last instant rather than the
    /// host's clock, because a derived event carrying a wall time would put a number into the event
    /// stream that no line of the log ever said.
    ///
    /// Not cleared by `reset()`, and unobservable: a fresh world's first expiry cannot precede its
    /// first event.
    cur_seq: i64,
    cur_ts: i64,
    /// The announce cursor — see [`crate::announce`]. It is not a revision counter; it is the same
    /// question asked one level up, where `on_event` has the whole event in front of it. Two
    /// things are published (`active`, `stats`); each arm answers whether it could have
    /// moved one of them, the arms that could not are named individually, and anything nobody can
    /// answer without reopening the buff system answers `true`. So it over-reports on a subset that
    /// excludes the catch-all arm, which is where every line of a melee round lands.
    pub(crate) announce: crate::announce::Announce,
}

impl BuffsModule {
    pub fn new(facts: SpellFacts, core: SharedCore) -> Self {
        BuffsModule {
            seq: 0,
            core,
            pets: PetEntities::new(),
            inst: BuffInstances::new(),
            permanent_illusion_owned_ts: None,
            emote_text_count: JsMap::new(),
            stash: ProcStash::default(),
            frame: SessionFrame::new(),
            mining: Rc::new(RefCell::new(OverlayMining::new(
                facts.clone(),
                &[(
                    crate::message_overlay::BASELINE_SOURCE,
                    crate::message_overlay::baseline_counts(),
                )],
            ))),
            facts,
            stats_at: RefCell::new(None),
            derived: Vec::new(),
            cur_seq: 0,
            cur_ts: 0,
            announce: crate::announce::Announce::default(),
        }
    }

    /// Drain the instance store's resolved expiries into the derived queue, stamped with the PRIMARY
    /// event's identity. The `raw` is a synthesized human-readable line, which is what an alert's
    /// recent-fires panel shows.
    fn flush_expiries(&mut self, seq: i64, ts: i64) {
        for e in std::mem::take(&mut self.inst.expired) {
            let who = if e.target == "self" { "you" } else { &e.target };
            self.derived.push(Event::from_value(json!({
                "kind": "buffExpired",
                "seq": seq,
                "ts": ts,
                "raw": format!("{} wore off {}.", e.spell, who),
                "spell": e.spell,
                "target": e.target,
            })));
        }
    }

    fn on_cast_begin(&mut self, ev: &Event, core: &mut BuffsCore) {
        let spell = ev.str(Key::Spell).unwrap_or_default().to_string();
        let key = spell_key(&spell);
        core.anchors.note_self_cast(&spell, ev.ts());
        core.stats.touch_last_seen(&key, ev.ts());
        self.inst.begin_cast(key, ev.ts());
        self.pets.note_cast(&spell);
    }

    /// A landing emote adjacent to a cast, learned by REPETITION: a text seen twice next to a cast
    /// is trusted to name that cast's subject, which proves a SELF cast even while a pet is live.
    fn on_spell_emote(&mut self, ev: &Event) {
        let ts = ev.ts();
        let Some((began_ts, already_named)) = self
            .inst
            .pending
            .as_ref()
            .map(|p| (p.began_ts, p.emote_subject_key.is_some()))
        else {
            return;
        };
        if ts - began_ts > EMOTE_WINDOW_MS || ts < began_ts || already_named {
            return;
        }
        let text = ev.str(Key::Text).unwrap_or_default().to_string();
        let n = self.emote_text_count.get(&text).copied().unwrap_or(0) + 1;
        self.emote_text_count.insert(text, n);
        if n >= EMOTE_MIN_OBSERVATIONS {
            let subject = ev.str(Key::Subject).unwrap_or_default();
            let key = if subject == "self" {
                SELF_KEY.to_string()
            } else {
                id_key(subject)
            };
            // Re-taken because the count write above ended the first borrow.
            if let Some(p) = self.inst.pending.as_mut() {
                p.emote_subject_key = Some(key);
            }
        }
    }

    /// Anchors attribute a landing to its caster. A unique beneficial self landing can also prove
    /// the buff without a known source (`unknownSource`, on unless the player turned it off);
    /// third-party broadcasts still require an anchor.
    fn on_buff_apply(&mut self, ev: &Event, core: &mut BuffsCore) {
        let cands = candidates_of(ev);
        let target = ev.str(Key::Target).unwrap_or_default();
        self.apply_landing(target, ev.ts(), &cands, core);
    }

    /// The landing itself, apart from the event it came on: a swing line replays a held one.
    fn apply_landing(&mut self, target: &str, ts: i64, cands: &[Candidate], core: &mut BuffsCore) {
        let landing = {
            let inst = &self.inst;
            let has_active = |k: &str| inst.has_active_spell(k);
            admit_landing(cands, target, ts, &core.anchors, &self.facts, &has_active)
        };
        let Some(landing) = landing else {
            // Refused for want of a swing, maybe: the proc prints BEFORE its swing's own line.
            return self.stash.hold(target, ts, cands, &core.anchors);
        };
        let spec = LandingSpec {
            target: target.to_string(),
            ts,
            illusion: landing.illusion,
            duration_ms: landing.duration_ms,
            caster: Some(landing.caster),
            line_key: landing.line_key,
            cast_name: landing.cast_name,
            candidates: landing.candidates,
            permanent_illusion_owned_ts: self.permanent_illusion_owned_ts,
        };
        self.inst
            .apply_message_buff(&landing.spell, &spec, &mut core.stats, &mut self.pets);
    }

    /// Every line no arm above claims. A ding or your own `/who` row states your level, which a
    /// level-formula floor is read at; anything else may be a swing.
    fn on_other(&mut self, ev: &Event, core: &mut BuffsCore) -> bool {
        if matches!(ev.kind_of(), Kind::Level | Kind::SelfWho) {
            return self.on_level(ev.int(Key::Level), core);
        }
        self.pets.note_acted(ev);
        self.on_swing(ev, core)
    }

    /// The log stated your level. The floors read the highest since the last rebirth
    /// (`buffs_floor.rs`); when that moves, every live row whose floor is a level formula counts
    /// down from a number that just moved, so every row is restated, as a duration choice restates
    /// them (`buffs_restat.rs`). A lower or repeated level, or one the line did not state (no
    /// number, or 0), changes nothing.
    fn on_level(&mut self, level: Option<i64>, core: &mut BuffsCore) -> bool {
        let Some(level) = level.filter(|&l| l > 0) else {
            return false;
        };
        if !core.stats.note_level(level) {
            return false;
        }
        self.inst.restat_all(&core.stats, &self.pets);
        true
    }

    /// A rebirth: the live rows, the pet bindings and your level go; game knowledge stays.
    fn clear_for_rebirth(&mut self, core: &mut BuffsCore) {
        self.inst.clear_for_gap();
        self.pets.clear_for_gap();
        self.pets.allowance.forget_stated();
        core.stats.clear_level();
    }

    /// A swing of YOURS is the proc gate's evidence (`buff_procs.rs`), and the landings it was
    /// holding for that swing are applied now. Published only when one was replayed; a swing on its
    /// own moves nothing a client can read.
    fn on_swing(&mut self, ev: &Event, core: &mut BuffsCore) -> bool {
        let held = self.stash.note_swing(&mut core.anchors, ev);
        for p in &held {
            self.apply_landing(&p.target, p.ts, &p.cands, core);
        }
        !held.is_empty()
    }

    /// A HoT tick is not a landing. `You healed <X> over time for N by <Spell>.` is printed once per
    /// tick by an already-landed heal-over-time and is cast-detached by construction, so treating it
    /// as a landing would restart the clock every tick and mint every tick→fade span as a sample.
    /// Only the DIRECT heal line opens anything here.
    fn on_heal(&mut self, ev: &Event, core: &mut BuffsCore) {
        if ev.bool(Key::OverTime) {
            return;
        }
        let Some(spell) = ev.str(Key::Spell).filter(|s| !s.is_empty()) else {
            return;
        };
        if id_key(ev.str(Key::Healer).unwrap_or_default()) != "you" {
            return;
        }
        let key = spell_key(spell);
        let Some(row) = self.facts.get(&key) else {
            return;
        };
        let Some(duration_ms) = row.duration_ms else {
            return;
        };
        let (name, illusion) = (row.name.clone(), row.illusion);
        let spec = LandingSpec {
            target: "self".to_string(),
            ts: ev.ts(),
            illusion,
            duration_ms: Some(duration_ms),
            caster: None,
            line_key: None,
            cast_name: None,
            candidates: None,
            permanent_illusion_owned_ts: self.permanent_illusion_owned_ts,
        };
        self.inst
            .apply_message_buff(&name, &spec, &mut core.stats, &mut self.pets);
    }

    fn on_buff_fade(&mut self, ev: &Event, core: &mut BuffsCore) {
        let spell = ev.str(Key::Spell).unwrap_or_default().to_string();
        let key = spell_key(&spell);
        core.stats.note_ever_faded(&key);
        // The wear-off channel is witnessed only for the TARGET-NAMED sentence. `Your <X> spell has
        // worn off of <target>.` is the one line proving this spell announces its own end on
        // somebody who is not you, which is what lets a later silence over a corpse mean anything.
        // The targetless shapes are a different channel: the parser emits no target at all for a
        // self buff and the literal `pet` for the possessive form, and a mob can never be called
        // `pet`, so the two cannot collide.
        let target = ev.str(Key::Target);
        if target.is_some_and(|t| t != "pet") {
            core.stats.witness_wear_off_channel(&key);
        }
        // Resolve the fade's target entity: the possessive `pet` form to the pet of yours holding the
        // spell, a named mob to that mob's key, targetless to self.
        let holder = self.inst.pet_holding(&key, &self.pets);
        let (entity_key, _disp) = self.pets.fade_target_entity(target, holder);
        // A fade is not a landing: retro-landing the pending cast to measure the span is unsound
        // whenever the fade belongs to an EARLIER instance of the same spell.
        self.inst.clear_pending_cast(&key);
        self.inst.record_fade(
            &key,
            &entity_key,
            &spell,
            ev.ts(),
            &mut core.stats,
            &self.pets,
        );
        // `buffFade` already carries a resolved spell and target, so the derived event is
        // synthesized outright: one alert kind covers every shape of wear-off.
        let display = self.pets.buff_fade_target_display(target, &entity_key);
        self.inst
            .expired
            .push(crate::modules::buffs_instances::Expiry {
                spell,
                target: display,
            });
    }

    /// Every live instance, oldest first, typed — the same seam `build_state` reads, so the bars and
    /// the Buffs tab can never disagree about what is running. The order is `started_ts` because
    /// that is what `build_state` publishes, and the projection's stable sort runs on top of it.
    #[must_use]
    pub fn active_buffs(&self) -> Vec<ActiveBuff> {
        self.active_instances()
            .into_iter()
            .map(|(_, b)| b)
            .collect()
    }

    /// The same, with the instance key each was filed under.
    ///
    /// The key is the model's own identity, handed out rather than rebuilt: a view needs a stable
    /// row key across serve passes, and deriving one from the projected fields would be a second
    /// identity waiting to disagree the first time a spell resolves to a different display name.
    #[must_use]
    pub fn active_instances(&self) -> Vec<(String, ActiveBuff)> {
        let mut active: Vec<(String, ActiveBuff)> = self
            .inst
            .active
            .iter()
            .map(|(k, v)| (k.to_owned(), v.clone()))
            .collect();
        active.sort_by_key(|(_, a)| a.started_ts);
        active
    }

    /// The view layer's change signal: the announce cursor.
    ///
    /// It moves whenever `active` — what `active_instances` reads and what the snapshot publishes —
    /// or the stats could have moved: a landing, a wear-off, a retirement by the log or by the wall
    /// clock, a gap, a rebirth, a define. Under-announcing is the one direction the cursor is built
    /// to forbid (`crate::announce`), which is the property the view layer's correctness needs.
    ///
    /// The buff and timer windows carry no cell that is a function of `now` (`endsAt` is
    /// `startedTs + durationMs`), so a signal that moves only with the model is complete for them,
    /// and a beat on which nothing landed or wore off re-cuts neither. The fold's own `seq` was
    /// reported here before, and re-cut both windows on every line of a melee round.
    #[must_use]
    pub fn revision(&self) -> i64 {
        self.announce.cursor()
    }

    /// A new log is about to be folded from its first byte.
    ///
    /// Mining is GAME knowledge and survives `reset()` on purpose — a spell's cast messages are the
    /// same for every character — but the counts THIS log accounts for are about to be re-stated in
    /// full, so its bucket is discarded rather than added to.
    pub fn begin_overlay_source(&mut self, key: &str) {
        self.mining.borrow_mut().begin_source(key);
    }

    /// Seed one persisted bucket. See `OverlayMining::seed` for why it is not part of construction,
    /// and [`BuffsModule::begin_overlay_source`] for the call that must follow it.
    pub fn seed_overlay(&mut self, key: &str, counts: &[crate::message_overlay::SeedMessage]) {
        self.mining.borrow_mut().seed(key, counts);
    }

    /// The overlay as the files seeded it, taken out before a checkpoint restore
    /// (`Fold::restore_checkpoint_over_seeds`).
    pub fn take_overlay_seeds(&self) -> crate::modules::buffs_mining::OverlaySeeds {
        self.mining.borrow_mut().take_seeds()
    }

    /// After the restore: the seeds back, `own`'s bucket the checkpoint's.
    pub fn adopt_overlay_seeds(
        &self,
        seeds: crate::modules::buffs_mining::OverlaySeeds,
        own: &str,
    ) {
        self.mining.borrow_mut().adopt_seeds(seeds, own);
    }

    /// The persistence view of the mined overlay — raw counts per source, no verdicts.
    #[must_use]
    pub fn overlay_register(&self) -> crate::message_overlay::OverlayRegister {
        self.mining.borrow().register()
    }

    /// The mined overlay, read-only, for the length of `f`: what the state writer diffs against
    /// what it last wrote, without the copy [`BuffsModule::overlay_register`] makes.
    pub fn with_overlay_miner<R>(
        &self,
        f: impl FnOnce(&crate::message_overlay::MessageOverlayMiner) -> R,
    ) -> R {
        f(self.mining.borrow().miner())
    }

    /// The mined overlay's change signal, for the state writer: equal readings mean
    /// [`BuffsModule::overlay_register`] would give the same register.
    #[must_use]
    pub fn overlay_revision(&self) -> u64 {
        self.mining.borrow().revision()
    }

    /// The miner, for the module that serves it (`buffs_overlay.rs`).
    #[must_use]
    pub fn shared_mining(&self) -> SharedMining {
        Rc::clone(&self.mining)
    }

    fn build_state(&self, stats: &SpellStats) -> Value {
        let active = self.active_buffs();
        json!({
            "active": active,
            "stats": self.stats_memo(stats),
            "pets": self.pets.live_pets(),
        })
    }

    /// See the `stats_at` field.
    fn stats_memo(&self, stats: &SpellStats) -> serde_json::Map<String, Value> {
        if let Some((version, built)) = self.stats_at.borrow().as_ref() {
            if *version == stats.version() {
                return built.clone();
            }
        }
        let built = stats.build_stats();
        *self.stats_at.borrow_mut() = Some((stats.version(), built.clone()));
        built
    }
}

impl EqModule for BuffsModule {
    crate::persist_state!(keep: [facts], shared: [core, mining]);

    fn id(&self) -> &'static str {
        "buffs"
    }

    fn reset(&mut self) {
        self.seq = 0;
        self.announce.reset();
        self.inst.reset();
        {
            let mut core = self.core.borrow_mut();
            core.stats.reset();
            core.anchors.reset();
        }
        self.emote_text_count.clear();
        self.frame.reset();
        self.permanent_illusion_owned_ts = None;
        self.pets.reset();
        self.stash.clear();
        // Not reset: the message-overlay mining. It is game knowledge, and
        // `begin_overlay_source` — not `reset` — is what discards a source's bucket.
    }

    /// `live` is unused here, and stating that is the point: the drain re-uses the PRIMARY event's
    /// own flag for everything it delivers, so the derived `buffExpired` gets the same value by a
    /// shorter route. Nothing else in the buffs model reads it.
    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        // A derived `buffExpired` is our own synthesized event — never fold it. It exists purely for
        // the alerts module to match.
        if ev.kind_of() == Kind::BuffExpired {
            return;
        }
        let core_rc = Rc::clone(&self.core);
        let mut core = core_rc.borrow_mut();
        if ev.kind_of() == Kind::Epoch {
            self.frame.close_hole();
            self.clear_for_rebirth(&mut core);
            self.announce.changed(self.seq);
            return;
        }
        if ev.kind_of() == Kind::OfflineGap {
            let from_ts = ev.int(Key::FromTs).unwrap_or(0);
            let to_ts = ev.int(Key::ToTs).unwrap_or(0);
            self.frame.close_hole();
            self.inst
                .on_offline_pause(from_ts, to_ts - from_ts, &core.stats, &self.pets);
            // A logout despawns your pet, so the bindings go even though the buffs on YOU stay; the
            // instances bound to those entities are censored by the zone line that follows the
            // login. The last-event ts is NOT advanced: the gap restates an instant the primary
            // event already recorded.
            self.pets.clear_for_gap();
            self.announce.changed(self.seq);
            return;
        }
        let (seq, ts) = (ev.seq(), ev.ts());
        // Record the primary event's identity so any `buffExpired` synthesized while folding it —
        // or on a later wall-clock tick, which has no event of its own — is stamped with it.
        self.cur_seq = seq;
        self.cur_ts = ts;
        self.pets.allowance.read_line(ev);
        // The per-event prelude. All four of these run for EVERY line, so each has to answer for
        // itself whether it published anything. First: a log hole no login ever explained means we
        // lost the thread rather than the character having left, so what was standing when it
        // opened goes, and the pet bindings with it.
        let mut published = false;
        if let Some(unexplained_before) = self.frame.observe(ev) {
            self.inst.drop_predating(unexplained_before);
            self.pets.clear_for_gap();
            published = true;
        }
        // Not counted: `pending` is a cast in flight and is not in `build_state`, so dropping one
        // that never landed changes nothing a client can read.
        self.inst.drop_unconfirmed_pending(ts);
        published |=
            self.inst
                .sweep_hygiene(ts, self.frame.held_before_ts(), &core.stats, &self.pets);

        // Overlay mining: feed the anchor cast and any candidate message line so the miner accretes
        // (message, spell) associations across replay AND live. The overlay is served by
        // `messageOverlay`, whose cursor the miner moves itself.
        self.mining.borrow_mut().observe(ev);

        // Every arm answers one question: can this move `active` or `stats`? The arms
        // answering `false` move the anchors, the pending cast, the pet bindings or the AA ownership
        // stamp — real state, none of it in the snapshot. Everything else says `true`, the
        // over-approximation the announce law asks for.
        published |= match ev.kind_of() {
            Kind::CastBegin => {
                self.on_cast_begin(ev, &mut core);
                true
            }
            Kind::SpellEmote => {
                self.on_spell_emote(ev);
                true
            }
            // An anchor ONLY for a caster on the externals allowlist (default: nobody). The anchors
            // enforce that; the event is folded either way so the refusal lives in one place.
            Kind::OtherCastBegin => {
                core.anchors.note_other_cast(
                    ev.str(Key::Caster).unwrap_or_default(),
                    ev.str(Key::Spell).unwrap_or_default(),
                    ts,
                );
                // An anchor is what a LATER landing is attributed by. It is not published.
                false
            }
            Kind::CastFizzle | Kind::CastInterrupted => {
                let spell = ev.str(Key::Spell).unwrap_or_default().to_string();
                self.inst.clear_pending_cast(&spell_key(&spell));
                core.anchors.clear_cast(&spell);
                self.pets.note_cast_failed(&spell);
                // A cast that never landed opened nothing to retract — see `begin_cast`.
                false
            }
            // `You activate Quick Buff.` is a SELF anchor naming a window rather than a spell: it
            // applies many spells at once with no cast line of their own, so a rule demanding one
            // per spell would refuse the player's own buffs.
            Kind::AaActivate => {
                if id_key(ev.str(Key::Name).unwrap_or_default()) == QUICK_BUFF {
                    core.anchors.note_quick_buff(ts);
                }
                // A window an anchor is read through — not published.
                false
            }
            Kind::AaSpend => {
                if self.permanent_illusion_owned_ts.is_none()
                    && id_key(ev.str(Key::Ability).unwrap_or_default()) == PERMANENT_ILLUSION
                {
                    self.permanent_illusion_owned_ts = Some(ts);
                }
                // The stamp decides how a LATER illusion is classified; no snapshot carries it.
                false
            }
            Kind::BuffApply => {
                self.on_buff_apply(ev, &mut core);
                true
            }
            // The wear-off emote prints to the buff HOLDER, so it clears the SELF instance. Many
            // spells share one wear-off message, so it is resolved against the ACTIVE self set.
            Kind::BuffWearOff => {
                let cands = wear_off_candidates(ev);
                self.inst
                    .remove_shared_wear_off(&cands, SELF_KEY, ts, &mut core.stats, &self.pets);
                true
            }
            // `Your illusion fades.` — only one illusion is ever active on self, so this removes
            // whichever illusion self buff is active. No spell name needed: the line is 27-way
            // ambiguous by design.
            Kind::IllusionFade => {
                self.inst.clear_self_illusion(&core.stats);
                true
            }
            Kind::Heal => {
                self.on_heal(ev, &mut core);
                true
            }
            Kind::BuffFade => {
                self.on_buff_fade(ev, &mut core);
                true
            }
            Kind::PlayerDeath => {
                self.inst.on_player_death(&core.stats, &self.pets);
                true
            }
            // These three are `true` by the unsure rule rather than by audit: a charm or a claim
            // rebinds an entity and instances are held against entities, so whether a rebinding
            // censors a live row is left answered the safe way.
            Kind::Charm => {
                self.on_charm(ev);
                true
            }
            Kind::PetClaim => {
                self.on_pet_claim(ev);
                true
            }
            // Which cast the next claim answers is published nowhere.
            Kind::PetLimit => {
                self.pets.note_summon_refused();
                false
            }
            Kind::Uncharm => {
                self.on_uncharm(ev);
                true
            }
            Kind::Cc => {
                let mob = ev.str(Key::Mob).unwrap_or_default().to_string();
                self.pets.pet_target_key = Some(id_key(&mob));
                self.pets.pet_target_display = Some(mob);
                // Which mob your pet is on. It names the target a later landing binds to and is
                // published nowhere.
                false
            }
            Kind::Death => {
                self.on_death(ev, &mut core);
                true
            }
            Kind::Zone => {
                self.inst.on_zone(&core.stats, &mut self.pets);
                true
            }
            _ => self.on_other(ev, &mut core),
        };
        drop(core);
        if published {
            self.announce.changed(self.seq);
        }
        self.flush_expiries(seq, ts);
    }

    /// The wall-clock heartbeat: the same two calls `on_event` makes, with the wall clock where the
    /// log's clock goes. A cast nothing confirmed inside the landing window is dropped, and the
    /// hygiene sweep retires every active past its per-spell cap — without which a live engine
    /// serves buffs for a log whose last line was days ago.
    ///
    /// It deliberately does NOT rule on an open log hole: a hole is a question about the LOG, and
    /// only the log's own next line can answer it. The tick only AGES the model, and the sweep still
    /// honours whatever `held_before_ts` an open absence is protecting.
    ///
    /// The borrow is immutable, unlike `on_event`'s: the sweep reads the learner's durations and
    /// writes none. Expiries are flushed through the same door a folded event's are, stamped with
    /// the last event's identity — see `cur_seq`/`cur_ts`.
    fn on_tick(&mut self, now_ms: i64, _rows: &[crate::modules::buff_timer_rows::BuffTimerRow]) {
        let core_rc = Rc::clone(&self.core);
        let core = core_rc.borrow();
        self.inst.drop_unconfirmed_pending(now_ms);
        let retired =
            self.inst
                .sweep_hygiene(now_ms, self.frame.held_before_ts(), &core.stats, &self.pets);
        drop(core);
        // A buff retired by the wall clock has no event behind it. `Announce::changed` lands
        // strictly above the fold position, so the sweep can announce a removal the log never
        // mentioned — and a beat that retired nothing stays silent.
        if retired {
            self.announce.changed(self.seq);
        }
        self.flush_expiries(self.cur_seq, self.cur_ts);
    }

    /// The dirty bit: a landing, a wear-off, a retirement, a mined message, or a rebirth. See the
    /// `announce` field and `crate::announce`.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    fn snapshot(&self) -> Value {
        let core = self.core.borrow();
        json!({ "seq": self.seq, "state": self.build_state(&core.stats) })
    }

    fn take_derived(&mut self) -> Vec<Event<'static>> {
        std::mem::take(&mut self.derived)
    }

    /// The one producer of derived events (`buffExpired`).
    fn wants_derived(&self) -> bool {
        true
    }

    fn as_defines(&mut self) -> Option<&mut dyn crate::Defines> {
        Some(self)
    }

    /// The view pull seam. See `EqModule::as_buffs`.
    fn as_buffs(&self) -> Option<&BuffsModule> {
        Some(self)
    }

    /// The persisted-overlay write seam. See `EqModule::as_buffs_mut`.
    fn as_buffs_mut(&mut self) -> Option<&mut BuffsModule> {
        Some(self)
    }
}
