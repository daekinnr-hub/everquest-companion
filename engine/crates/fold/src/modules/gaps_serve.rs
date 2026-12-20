//! The gaps module's serving half: rows bucketed by domain, the capped list, one row's JSON and its
//! suggestion. Split out of `gaps.rs` for the factoring bar (2026-12-06).

use super::*;

impl GapsModule {
    /// Every row under the domain it is served under, in one pass over the rows: the snapshot
    /// asks for eight domains and `served_under` is a lookup per row, so one pass beats eight.
    pub(super) fn bucketed(&self) -> HashMap<Domain, Vec<(&String, &GapRow)>> {
        let mut by_domain: HashMap<Domain, Vec<(&String, &GapRow)>> = HashMap::new();
        for ((d, k), r) in &self.rows {
            if let Some(served) = self.served_under(*d, k) {
                by_domain.entry(served).or_default().push((k, r));
            }
        }
        by_domain
    }

    /// The domain's rows with their keys, most mentioned first, then by name; the first
    /// CAP_PER_DOMAIN of them. `count` is how many the domain holds before the cap.
    pub(super) fn served<'a>(
        &self,
        bucket: Option<&[(&'a String, &'a GapRow)]>,
    ) -> (Vec<(&'a String, &'a GapRow)>, usize) {
        let mut rows: Vec<(&String, &GapRow)> = bucket.map(<[_]>::to_vec).unwrap_or_default();
        rows.sort_by(|a, b| {
            b.1.count
                .cmp(&a.1.count)
                .then_with(|| a.1.name.cmp(&b.1.name))
        });
        let count = rows.len();
        rows.truncate(CAP_PER_DOMAIN);
        (rows, count)
    }

    /// The row as served: its fields, and `suggest` when one known name is within reach.
    pub(super) fn serve_row(&self, domain: Domain, key: &str, row: &GapRow) -> Value {
        let mut v = serde_json::to_value(row).unwrap_or(Value::Null);
        if domain == Domain::Mob && self.maybe_player(row) {
            v["maybePlayer"] = json!(true);
        }
        // Its plain name is taken by zone-titled pages: the new page is titled with its zone too.
        if domain == Domain::Mob && self.installed.mob_names.zone_titled(&row.name) {
            v["zoneTitled"] = json!(true);
        }
        self.serve_extras(domain, key, &mut v);
        if let Some(s) = self.suggestion(domain, key) {
            v["suggest"] = json!(s);
        }
        v
    }

    /// Computed once per (domain, key) and cached; mobs have no list to compare against.
    pub(super) fn suggestion(&self, domain: Domain, key: &str) -> Option<Suggest> {
        let candidates: &[Candidate] = match domain {
            Domain::Item => &self.installed.item_candidates,
            Domain::Spell => spell_candidates(),
            Domain::Mob
            | Domain::Merchant
            | Domain::Forage
            | Domain::Depot
            | Domain::Given
            | Domain::Notice
            | Domain::Quest => return None,
        };
        let mut cache = self.suggests.lock().ok()?;
        cache
            .entry((domain, key.to_string()))
            .or_insert_with(|| suggest(&loose_key(key), candidates))
            .clone()
    }
}
