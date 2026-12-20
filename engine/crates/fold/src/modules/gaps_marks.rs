//! The Event log's mark on a con, a loot or a destroy, decided by the Gaps tab's own rows (owner,
//! 2026-10-23: "why are some things showing on the mobs that are missing from the wiki, but not on
//! the events log?", then "uh shouldn't they agree logically? that's odd").
//!
//! One decision, not two rules that happen to line up. The Gaps module files the event first (it is
//! registered before the event feed), then reads its own rows for the name and writes the answer
//! into a slot both modules hold; the feed's row for the same event (the same seq) carries it.
//!
//! A LOOT OR A DESTROY (owner, 2026-12-05: "event log tells me spell is missing but it doesn't show
//! anywhere in the wiki gaps"; the overlay read `Spell: Reclaim Energy destroyed — missing ·
//! screenshot it`): `unknown` exactly when the tab has an Items row for the item with no page after
//! the event was filed. The feed used to ask the item lookup instead (items.json and the wiki
//! overlay), which knows no scroll by its spell, no loose spelling, no `from Reward Chest` or
//! `(Exaltation)` tail and no redirect name, so it called missing what the tab knows
//! (`gaps_keys.rs ItemIndex`). A redirect's row is a row to check, as on a con: no mark. A destroy is
//! a sighting too: an unknown item the log only ever destroyed is filed (`gaps.rs disposal`), so its
//! mark has a row to point at.
//!
//! A CON:
//!
//!   * a Mobs row with no page: `unknown`, and `maybePlayer` beside it exactly when the tab serves
//!     the row "may be a player" (a one-word name only hailed or conned, not yet shown an NPC by an
//!     answered hail, a revisit, a con above the player cap or an NPC target line, gaps_players.rs);
//!   * no row: no mark. A known player, a name a chat, `/who`, group or `Targeted (Player)` line
//!     withdrew, a pet, a mount, familiar or warder, the player's own name: the tab files none of
//!     them, so the feed marks none of them;
//!   * a name the catalog knows whose pages have no picture: `needsImage`, one-word names too
//!     (owner, 2026-11-17: "if the wiki gaps page says missing image, it needs to show in the
//!     overlay"), unless the log showed the name to be a player.
//!
//! A redirect's row (`viaRedirect`) is a row to check, not a missing page: it marks nothing more than
//! a known name does. A mark that appears later for a feed row already shown is not drawn back onto
//! it; the next con carries it.
//!
//! A child of `gaps.rs`, apart so that file keeps its size.

use super::{Domain, GapRow, GapsModule};
use crate::event::Event;
use crate::knowledge::Knowledge;
use crate::modules::consider::mob_key;
use crate::modules::gaps_keys::item_gap_key;
use crate::modules::gaps_names::{is_tutorial_zone, owner_of_pet};
use crate::modules::resist::world::is_player_shaped_name;
use serde::Serialize;
use std::cell::Cell;
use std::rc::Rc;

/// A feed row's screenshot marks, flattened into the row as the overlay reads them
/// (`src/renderer/src/overlay/feedGapTags.ts`). Absent rather than false when off.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, serde::Deserialize)]
pub struct FeedMarks {
    /// The item or mob is in none of the app's data: a reminder to screenshot it for the wiki
    /// (owner ask, 2026-10-18). Exactly when the Gaps tab has a row for it with no page: a Mobs row
    /// on a con, an Items row on a loot or a destroy.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unknown: bool,
    /// Beside `unknown` on a con: the Gaps tab serves the row "may be a player" (owner, 2026-10-23).
    #[serde(
        default,
        rename = "maybePlayer",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub maybe_player: bool,
    /// The mob's wiki pages exist but none has a picture (the Gaps tab's Images row): screenshot
    /// it (owner, 2026-10-20). Never beside `unknown`, which wins.
    #[serde(
        default,
        rename = "needsImage",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub needs_image: bool,
}

/// The slot the Gaps module writes each con's and each loot's marks into, with the event's seq, and
/// the event feed reads for the same event. One `Rc`, cloned into both at registration
/// (`crate::registered`).
pub type MarkSlot = Rc<Cell<Option<(i64, FeedMarks)>>>;

/// The marks the Gaps module wrote for this event, or none: no knowledge, or no Gaps module beside.
#[must_use]
pub fn marks_for(slot: &MarkSlot, seq: i64) -> FeedMarks {
    match slot.get() {
        Some((at, marks)) if at == seq => marks,
        _ => FeedMarks::default(),
    }
}

impl GapsModule {
    /// A Gaps module that tells the event feed holding the same slot what each con is.
    #[must_use]
    pub fn sharing(mark_slot: MarkSlot) -> Self {
        Self {
            mark_slot,
            ..Self::default()
        }
    }

    /// Whether the catalog knows the name, and the name a Mobs row for it is filed under: an unknown
    /// mob's pet is filed under the mob (`gaps_names.rs`).
    /// Not in the EQ Legends Tutorial, whose `a fragile pet` and `a rambunctious pet` are mobs by those
    /// whole names (owner, 2026-10-23: "there is no 'a fragile'"). Elsewhere the shape is a mob's pet:
    /// the owner's log has 918 lines of `a dar ghoul knight pet`, 570 of `a worry wraith pet`.
    pub(super) fn filed_as<'a>(&self, k: &dyn Knowledge, name: &'a str) -> (bool, &'a str) {
        let known = self
            .installed
            .mob_names
            .known_in(k, name, self.zone.as_deref());
        let whole = self.zone.as_deref().is_some_and(is_tutorial_zone);
        (
            known,
            if known || whole {
                name
            } else {
                owner_of_pet(name)
            },
        )
    }

    /// The tab's "may be a player": a one-word name only hailed or conned that the log has not yet
    /// shown to be an NPC (`gaps_players.rs`).
    pub(super) fn maybe_player(&self, row: &GapRow) -> bool {
        let only_met = row
            .kinds
            .iter()
            .all(|k| *k == "hailed" || *k == "considered");
        only_met && is_player_shaped_name(&row.name) && !self.who.is_npc(&row.name)
    }

    /// The marks a con of `name` carries, read off the rows as they stand after the con was filed.
    pub(super) fn con_marks_of(&self, name: &str) -> FeedMarks {
        let Some(k) = self.installed.knowledge.as_deref() else {
            return FeedMarks::default();
        };
        let (known, filed) = self.filed_as(k, name);
        // A known NPC's row for the quests its page lacks (gaps_quest_givers.rs) is no missing page.
        match self.rows.get(&(Domain::Mob, mob_key(filed))) {
            Some(row) if row.via_redirect.is_none() && row.quest_gaps.is_none() => FeedMarks {
                unknown: true,
                maybe_player: self.maybe_player(row),
                needs_image: false,
            },
            _ => FeedMarks {
                needs_image: known
                    && !self.who.is_player(name)
                    && self.installed.mob_names.needs_image(k, name),
                ..FeedMarks::default()
            },
        }
    }

    /// The marks a loot or a destroy of `item` carries, read off the rows as they stand after the
    /// event was filed: missing exactly when the tab has an Items row for it that is no redirect's.
    pub(super) fn item_marks_of(&self, item: &str) -> FeedMarks {
        let row = self.rows.get(&(Domain::Item, item_gap_key(item)));
        FeedMarks {
            unknown: row.is_some_and(|r| r.via_redirect.is_none()),
            ..FeedMarks::default()
        }
    }

    /// Hand the event feed the marks of a loot or destroy line, after it was filed.
    pub(super) fn mark_loot(&self, ev: &Event) {
        if let Some(item) = ev.str("item") {
            self.mark_slot
                .set(Some((ev.seq(), self.item_marks_of(item))));
        }
    }

    /// A /con: a mob met, maybe placed by a `/loc`, the standing a later offer from it carries, and
    /// then, by the rows as they now stand, the marks the Event log draws on it.
    pub(super) fn considered(&mut self, ev: &Event) -> bool {
        let Some(mob) = ev.str("mob") else {
            return false;
        };
        self.standings.con(mob, ev.str("faction"));
        self.stock.conned(mob, ev.int("level"), ev.str("faction"));
        let zone = self.zone.clone();
        let placed = self.mob_locs.target(mob, ev.ts(), zone.as_deref());
        // A player's con is no mob's level (gaps_players.rs).
        let leveled = !self.who.is_player(mob)
            && self
                .mob_cons
                .con(mob, ev.int("level"), ev.bool("rare"), zone.as_deref());
        let filed = placed | leveled | self.met(mob, false, ev);
        self.mark_slot.set(Some((ev.seq(), self.con_marks_of(mob))));
        filed
    }
}

#[cfg(test)]
#[path = "gaps_marks_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "gaps_loot_marks_tests.rs"]
mod loot_tests;
