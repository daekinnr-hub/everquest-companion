//! The respawn history read as rows: `respawn.history` (the log archive's learned rows, with the live
//! watch list untouched) and the one row builder the watch list shares with it.

use super::{
    base_of, id_key, MobHistory, RespawnModule, RespawnRow, RespawnWatchPref, SHARED_NAME_FLOOR_MS,
};
use crate::modules::consider::mob_key;
use crate::modules::respawn_wiki::{floor_of, resolve_respawn, wiki_row};

impl RespawnModule {
    /// Every history entry of these mob keys as a row, as if each mob were watched with no time of
    /// the player's own and no shared name, and the watch list untouched (`respawn.history`, app
    /// review 2026-12-13 architecture-4).
    ///
    /// The log archive keeps every remembered mob's learned rows. It used to read them by swapping
    /// the live watch list for batches of these keys, which every window watching the list could see
    /// for those seconds; this is the same row, cut from the same history, with nothing swapped. Not
    /// ordered and not capped: the caller keys the rows by id, and bounds the keys it asks about.
    /// A key asked as an older fold wrote it (`*deep`) is read through the mob key, as history is.
    #[must_use]
    pub fn history_rows(&self, keys: &[String]) -> Vec<RespawnRow> {
        let wanted: std::collections::HashSet<String> = keys.iter().map(|k| mob_key(k)).collect();
        self.history
            .values()
            .filter(|h| wanted.contains(&h.key))
            .map(|h| {
                let watch = RespawnWatchPref {
                    key: h.key.clone(),
                    display: h.key.clone(),
                    custom_sec: None,
                    shared_name: false,
                };
                self.row_with(h, &watch)
            })
            .collect()
    }

    /// One history entry as the row this watch would give it.
    pub(super) fn row_with(&self, h: &MobHistory, watch: &RespawnWatchPref) -> RespawnRow {
        let custom_ms = watch.custom_sec.map(|s| s * 1000);
        let wiki_row = wiki_row(&h.key);
        let wiki_ms = wiki_row.and_then(|w| w.seconds).map(|s| s * 1000);
        // A shared name's short gaps are two spawns mixed (owner, 2026-11-09): only the gaps of ten
        // minutes or more count, and the lowest of those is the estimate.
        let (min_gap_ms, samples) = if watch.shared_name {
            self.pooled_gaps_above(h, SHARED_NAME_FLOOR_MS)
        } else {
            self.pooled_gaps(h)
        };
        // Three agreeing gaps beat a longer wiki time (fork #8); a shared name's short gaps stay out.
        let agreed_ms = self.agreed_gap(
            h,
            if watch.shared_name {
                SHARED_NAME_FLOOR_MS
            } else {
                0
            },
        );
        let (estimate_ms, source) =
            resolve_respawn(custom_ms, min_gap_ms, samples, floor_of(wiki_ms, agreed_ms));
        let base = base_of(h);
        let away = self.away.since(&h.zone, base);
        let mut row = RespawnRow {
            id: format!("{}::{}", id_key(&h.zone), h.key),
            key: h.key.clone(),
            display: h.display.clone(),
            zone: h.zone.clone(),
            base_ts: base,
            basis: if base == h.last_ts {
                "death"
            } else {
                "sighting"
            },
            source,
            samples,
            kills: h.kills,
            seen_ts: None,
            seen_via: None,
            estimate_ms,
            observed_ms: min_gap_ms,
            gaps_ms: None,
            custom_ms,
            shared_name: watch.shared_name,
            wiki_text: wiki_row.map(|w| w.text.clone()),
            wiki_ms,
            // The page those words came from, so the edit modal can link to it: quoting a source
            // the reader cannot open is half a provenance.
            wiki_page: wiki_row.map(|w| w.page.clone()),
            agreed_ms,
            away_ms: Some(away.ms).filter(|ms| *ms > 0),
            away_since: away.since,
        };
        // A mention from the fight that KILLED the mob is not a sighting of the spawn that follows,
        // so a row must never open in the seen state.
        if h.seen_ts.is_some_and(|s| s > base) {
            row.seen_ts = h.seen_ts;
            row.seen_via = h.seen_via;
        }
        // Newest first on the wire, and a COPY, so a reader holding a snapshot never sees the fold
        // mutate it.
        if !h.gaps.is_empty() {
            let mut out = h.gaps.clone();
            out.reverse();
            row.gaps_ms = Some(out);
        }
        row
    }
}
