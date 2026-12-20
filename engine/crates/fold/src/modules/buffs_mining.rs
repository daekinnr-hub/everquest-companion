//! Which log lines are offered to the message-overlay miner.
//!
//! It mines the same way in replay and live, which is what makes the overlay a FOLD rather than a
//! session artifact, and therefore reproducible.
//!
//! `build()` is memoised on the overlay's announce cursor. The cursor moves on every line that fed
//! the miner, which is every line that can move a count or the miner's clock (`updatedAt`), so a
//! kept answer at an unmoved cursor is never stale (`engined`'s kept-key test pins that). A serve
//! beat that asks for the overlay between two fed lines, which is most of them, hands back the
//! built value again.
//!
//! `buffs` feeds it and `messageOverlay` serves it (`buffs_overlay.rs`), so it is shared between the
//! two and carries the overlay's own announce cursor.

use crate::event::{Event, Key, Kind};
use crate::message_overlay::{message_text_of, MessageOverlayMiner, SeedMessage};
use crate::modules::buff_landing::{candidates_of, wear_off_candidates};
use crate::spell_facts::{looks_landing_message, SpellFacts};
use serde_json::Value;
use std::cell::RefCell;
use std::rc::Rc;

/// The one miner, held by `buffs` (which feeds and persists it) and `messageOverlay` (which serves
/// it). Neither borrows it while the other holds the borrow: each takes it once per call.
pub type SharedMining = Rc<RefCell<OverlayMining>>;

#[derive(serde::Serialize, serde::Deserialize)]
pub struct OverlayMining {
    miner: MessageOverlayMiner,
    /// Moves whenever the served overlay may have; `messageOverlay`'s `published_seq`.
    announce: crate::announce::Announce,
    /// The overlay built at a cursor, see the header. A cache: not in a checkpoint.
    #[serde(skip)]
    built: RefCell<Option<(i64, Value)>>,
    /// Moves on every change to the miner (a fed line, a seed, a discarded bucket) and, unlike the
    /// announce cursor, is never reset: the state writer compares it against the reading it last
    /// wrote at, and a reset world must not repeat a reading.
    revision: u64,
    /// `revision` right after the last `begin_source`: the seeds' share of it. A checkpoint restore
    /// counts what was fed since from here, on top of the seeds as they are then
    /// ([`OverlayMining::adopt_seeds`]), so the reading is the one a full read reaches.
    #[serde(default)]
    base: u64,
    /// The announce cursor's moves since the last `begin_source`, applied from zero: with the
    /// count of them (`revision - base`) it is what the cursor would read from any start, so a
    /// checkpoint restore can put the cursor where a full read over today's seeds puts it.
    #[serde(default)]
    fed: crate::announce::Announce,
}

/// What [`OverlayMining::take_seeds`] holds across a checkpoint restore.
pub struct OverlaySeeds {
    sources: crate::message_overlay::SeededSources,
    revision: u64,
    cursor: i64,
}

/// An empty miner over no catalog: `BuffsCore`'s `Default`, for the same placeholder.
impl Default for OverlayMining {
    fn default() -> Self {
        OverlayMining::new(SpellFacts::default(), &[])
    }
}

impl OverlayMining {
    /// Seeded warm with the committed baseline, so a fresh install benefits from the shipped counts.
    /// Each seed carries its SOURCE KEY: the bucket a log is filed under is what lets `begin_source`
    /// replace it when that log is folded again, rather than accumulating on its own output.
    pub fn new(facts: SpellFacts, seeds: &[(&str, Vec<SeedMessage>)]) -> Self {
        let mut miner = MessageOverlayMiner::new(facts);
        for (key, counts) in seeds {
            miner.merge(counts, key);
        }
        OverlayMining {
            miner,
            announce: crate::announce::Announce::default(),
            built: RefCell::new(None),
            revision: 0,
            base: 0,
            fed: crate::announce::Announce::default(),
        }
    }

    /// The overlay's announce cursor. See [`crate::announce`].
    pub fn cursor(&self) -> i64 {
        self.announce.cursor()
    }

    /// A new world: zeroed alongside the serving module's `seq`.
    pub fn reset_announce(&mut self) {
        self.announce.reset();
    }

    /// The persistence change signal: equal readings mean [`OverlayMining::register`] would give
    /// the same register. See the field.
    pub fn revision(&self) -> u64 {
        self.revision
    }

    /// A change with no event behind it (a seed, a discarded bucket).
    fn moved(&mut self) {
        self.revision += 1;
        let at = self.announce.cursor();
        self.announce.changed(at);
        let fed = self.fed.cursor();
        self.fed.changed(fed);
    }

    /// A log is about to be folded from its first byte — file what it teaches under `key` and drop
    /// whatever that key held.
    pub fn begin_source(&mut self, key: &str) {
        self.miner.begin_source(key);
        self.moved();
        self.base = self.revision;
        self.fed = crate::announce::Announce::default();
    }

    /// The seeded buckets and revision of a fold built for a checkpoint restore, before the restore
    /// replaces them.
    pub fn take_seeds(&mut self) -> OverlaySeeds {
        OverlaySeeds {
            sources: self.miner.take_sources(),
            revision: self.revision,
            cursor: self.announce.cursor(),
        }
    }

    /// After a checkpoint restore: the seeds back with `own`'s bucket the checkpoint's, and the
    /// revision the seeds' share now plus what the checkpoint's fold was fed since its own seeds.
    pub fn adopt_seeds(&mut self, seeds: OverlaySeeds, own: &str) {
        self.miner.adopt_sources(seeds.sources, own);
        let moves = self.revision.saturating_sub(self.base);
        let cursor = seeds.cursor + i64::try_from(moves).unwrap_or(i64::MAX);
        self.announce.set(cursor.max(self.fed.cursor()));
        self.revision = seeds.revision + moves;
        self.base = seeds.revision;
        *self.built.borrow_mut() = None;
    }

    /// Offer one event to the miner. A cast is the association ANCHOR; the message-bearing events
    /// are candidate messages associated to the nearest anchor within the window.
    ///
    /// A line that reaches the miner moves the overlay's cursor: the CALL, not the miner's own
    /// verdict, because the miner's clock (`updatedAt`) moves on every line it is fed, count or no
    /// count, and the announce law says to bump whenever the served state may have moved.
    pub fn observe(&mut self, ev: &Event) {
        if self.feed(ev) {
            self.revision += 1;
            self.announce.changed(ev.seq());
            self.fed.changed(ev.seq());
        }
    }

    /// Whether `ev` fed the miner.
    fn feed(&mut self, ev: &Event) -> bool {
        match ev.kind_of() {
            Kind::CastBegin => {
                let spell = ev.str(Key::Spell).unwrap_or_default();
                self.miner.observe_cast(spell, ev.ts());
                true
            }
            // A line the parser matched to catalog spells is your cast's only when one of them is
            // that cast's spell: the landing gate's own candidates and join (`landing_owners`).
            Kind::BuffApply => {
                let catalog: Vec<String> = candidates_of(ev).into_iter().map(|c| c.name).collect();
                self.note(ev, "landing", &catalog);
                true
            }
            Kind::SpellEmote => {
                self.note(ev, "landing", &[]);
                true
            }
            // Not `BuffFade`: `Your <Spell> spell has worn off[ of <target>].` names its own spell,
            // so filing it under whatever was cast in the last six seconds only ever mis-files it
            // (2026-12-05: Harmony of Nature's fade "verified" as Conflagration's wear-off).
            Kind::BuffWearOff => {
                self.note(ev, "wearsOff", &wear_off_candidates(ev));
                true
            }
            Kind::IllusionFade => {
                self.note(ev, "wearsOff", &[]);
                true
            }
            // The AA potion quaff is a landing message the leveling analytics claim as their own
            // kind, but it is absent from spells.json so the overlay learned it here. It keeps the
            // same miner path so the learned overlay stays what it was.
            Kind::AaPotion | Kind::Unknown => {
                // A line the parser classified as nothing but that could be an un-catalogued landing
                // message, where the wiki's own cast-on-you text is wrong and the DB never matched
                // it. Only flavor-SHAPED lines are fed; the miner's unambiguous-anchor and count
                // rules discard coincidental pairings, so a wrong candidate never verifies.
                // Borrowed: this arm runs on every unclaimed line and the miner copies the text
                // only when it files it.
                let t = message_text_of(ev.raw());
                if !looks_landing_message(t) {
                    return false;
                }
                self.miner.observe_message(t, ev.ts(), "landing");
                true
            }
            _ => false,
        }
    }

    fn note(&mut self, ev: &Event, role: &'static str, catalog: &[String]) {
        self.miner
            .observe_line(message_text_of(ev.raw()), ev.ts(), role, catalog);
    }

    /// Seed one persisted bucket, through the same `merge` the committed baseline arrives by.
    ///
    /// Separate from `new` on purpose: the baseline is a fact about committed data and is compiled
    /// in, while the user register is a file, and a constructor that could reach a file would not be
    /// reproducible by the goldens. This is the extra act, made by the one caller that has been
    /// handed a state directory.
    pub fn seed(&mut self, key: &str, counts: &[SeedMessage]) {
        self.miner.merge(counts, key);
        self.moved();
    }

    /// The persistence view — every bucket's raw counts, filed under the source that produced them.
    pub fn register(&self) -> crate::message_overlay::OverlayRegister {
        self.miner.register()
    }

    /// The miner, read-only: the state writer looks at each bucket's messages to write only the
    /// ones that changed, where [`OverlayMining::register`] copies them all.
    pub fn miner(&self) -> &MessageOverlayMiner {
        &self.miner
    }

    /// The served overlay: built once per cursor, with the clock patched in (see the header).
    pub fn build(&self) -> Value {
        let cursor = self.announce.cursor();
        let mut built = self.built.borrow_mut();
        if let Some((at, value)) = built.as_mut() {
            if *at == cursor {
                value["updatedAt"] = Value::String(self.miner.updated_at());
                return value.clone();
            }
        }
        let value = self.miner.build();
        *built = Some((cursor, value.clone()));
        value
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(kind: &str, ts: i64, text: &str, extra: &str) -> Event<'static> {
        let raw = format!("[Sat Dec 05 12:00:00 2026] {text}");
        Event::from_json(&format!(
            r#"{{"kind":"{kind}","seq":{ts},"ts":{ts},"raw":{}{extra}}}"#,
            serde_json::to_string(&raw).expect("a string")
        ))
        .expect("event")
    }

    fn texts(m: &OverlayMining) -> Vec<String> {
        m.build()["messages"]
            .as_array()
            .expect("messages")
            .iter()
            .map(|m| m["text"].as_str().unwrap_or_default().to_owned())
            .collect()
    }

    /// One nuke cast every few seconds pairs every line around it with that nuke (2026-12-05): a
    /// system line, an item's focus line and a fade that names its own spell teach nothing, and a
    /// line the baseline already holds is not served. A real landing beside them still is.
    #[test]
    fn a_repeated_nuke_learns_no_system_line_and_no_named_fade() {
        let faction = "Your faction standing with Vox could not possibly get any worse.";
        let seed: Vec<SeedMessage> = vec![(
            faction.to_owned(),
            "landing",
            vec![("Chaos Flux".to_owned(), 84)],
        )];
        let mut m = OverlayMining::new(SpellFacts::default(), &[("baseline", seed)]);
        for i in 0..3 {
            let t = 1_000_000 + i * 10_000;
            let nuke = r#","spell":"Garrison's Mighty Mana Shock X""#;
            m.observe(&ev(
                "castBegin",
                t,
                "You begin casting Garrison's Mighty Mana Shock X.",
                nuke,
            ));
            let lines = [
                "Your faction standing with Ring of Scale could not possibly get any better.",
                "Your Signet Ring of Tests (Exaltation) flickers with a pale light.",
                "You feel your skin combust.",
            ];
            for (n, text) in lines.iter().enumerate() {
                m.observe(&ev("unknown", t + 1 + n as i64, text, ""));
            }
            let fade = r#","spell":"Harmony of Nature VI","target":"a sand golem""#;
            m.observe(&ev(
                "buffFade",
                t + 9,
                "Your Harmony of Nature VI spell has worn off of a sand golem.",
                fade,
            ));
        }
        assert_eq!(texts(&m), vec!["You feel your skin combust.".to_owned()]);
    }

    /// 2026-12-06, Malkil's log: `You begin casting Rend X.`, then a group-mate's
    /// `Zobarn hit Master Yael for 181 points of prismatic damage by Puma Maw III.` and
    /// `Master Yael is rent by a savage maw.` The landing is Puma Maw's in the catalog, so it is
    /// never Rend's; the miner learned it as Rend's (served "contradicts wiki") until then.
    #[test]
    fn a_landing_the_catalog_names_for_another_spell_is_not_learned_for_your_cast() {
        let facts = SpellFacts::project(&eqlog::spelldb::shared());
        let mut m = OverlayMining::new(facts.clone(), &[]);
        for i in 0..3 {
            let t = 2_000_000 + i * 10_000;
            m.observe(&ev(
                "castBegin",
                t,
                "You begin casting Rend X.",
                r#","spell":"Rend X""#,
            ));
            let maw = r#","spell":"Puma Maw","target":"Master Yael","candidates":[{"name":"Puma Maw","durationMs":null,"illusion":false}]"#;
            m.observe(&ev(
                "buffApply",
                t + 1,
                "Master Yael is rent by a savage maw.",
                maw,
            ));
        }
        assert!(texts(&m).is_empty(), "{:?}", texts(&m));
        // The same rows in a bucket saved before the fix (or the baseline) are not served either,
        // while a line the catalog names for no spell still is.
        let saved: Vec<SeedMessage> = vec![
            (
                "Master Yael is rent by a savage maw.".to_owned(),
                "landing",
                vec![("Rend X".to_owned(), 5)],
            ),
            (
                "You feel a strange tingle.".to_owned(),
                "landing",
                vec![("Rend X".to_owned(), 5)],
            ),
        ];
        let old = OverlayMining::new(facts, &[("Malkil@oggok", saved)]);
        assert_eq!(texts(&old), vec!["You feel a strange tingle.".to_owned()]);
    }
}
