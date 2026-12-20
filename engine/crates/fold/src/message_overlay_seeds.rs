//! A miner's seeded buckets held across a fold checkpoint restore
//! (`Fold::restore_checkpoint_over_seeds`). A child of `message_overlay.rs` for its private fields,
//! and apart so that file stays under its recorded size.

use super::{MessageOverlayMiner, MessageRecord};
use crate::jsmap::JsMap;

/// A miner's buckets as the persisted seeds left them ([`MessageOverlayMiner::take_sources`]).
pub struct SeededSources(JsMap<JsMap<MessageRecord>>);

impl MessageOverlayMiner {
    /// Every bucket as the seeds left it, taken out before a checkpoint restore replaces the miner.
    pub fn take_sources(&mut self) -> SeededSources {
        SeededSources(std::mem::take(&mut self.sources))
    }

    /// After a checkpoint restore: the seeded buckets back, with `own`'s the checkpoint's (it
    /// keeps the place the seeds gave it, as `begin_source` keeps it in a full read).
    pub fn adopt_sources(&mut self, seeded: SeededSources, own: &str) {
        let mut sources = seeded.0;
        let mine = self.sources.take(own).unwrap_or_default();
        sources.insert(own.to_string(), mine);
        self.sources = sources;
    }
}
