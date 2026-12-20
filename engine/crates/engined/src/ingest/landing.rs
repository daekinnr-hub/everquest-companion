//! The landing of a read, and the pacing and progress frames around it: where the scan hands the
//! world to the live tail (`run`), with the fold checkpoint written between the two
//! (`ingest/resume.rs`). Apart from `ingest.rs` so that file stays under its recorded size.

use std::fs::File;
use std::path::Path;
use std::time::{Duration, Instant};

use eqlog::tail::{FileTail, TailCore, LIVE};

use super::resume::Resume;
use super::{wall_clock_ms, EventSink, Serving, SinkRows, PROGRESS_EVERY, TICK_EVERY};
use crate::clock;
use crate::spawn::DIAGNOSTIC_PREFIX;
use crate::world::{FoldMark, World};

/// Where the scan stopped, as the landing needs it.
pub(super) struct Scanned<'a> {
    pub world: &'a World,
    pub generation: u64,
    pub log: &'a Path,
    pub core: &'a TailCore,
    pub size: u64,
    pub seq: i64,
    pub file: &'a File,
    pub scanning: Instant,
}

/// Land the read: the whole fold's progress frame, the checkpoint, the go-live beat, `live`. The
/// mark the tail starts from and the live heartbeat, or `None` when this turn no longer owns the
/// world.
pub(super) fn land(
    at: &Scanned<'_>,
    sink: &mut dyn EventSink,
    serving: &mut Serving,
    resume: &mut Resume,
) -> Option<(FoldMark, Ticking)> {
    let (world, generation) = (at.world, at.generation);
    // The final measurement is not optional and does not ask the cadence. It is the one frame that
    // states the whole fold — `pct` at its ceiling and the exact event count — and a client whose
    // loading bar depends on it must never lose it to a fold that finished inside one interval.
    let landed = mark(at.core, at.size, at.seq, &*sink);
    let landed_at = Instant::now();
    // The scan's own bill, closed at the instant it landed. `read_offset` rather than the file's
    // size at open: the file may have grown under the scan, and this measurement is about the bytes
    // this fold actually read. With a checkpoint it includes the restore.
    serving.cost.scan_ms =
        Some(u64::try_from(at.scanning.elapsed().as_millis()).unwrap_or(u64::MAX));
    serving.cost.scan_bytes = Some(at.core.read_offset());
    if !world.report_progress(generation, landed) {
        return None;
    }
    // The fold checkpoint, before the first beat: the fold of exactly the bytes up to the mark, the
    // state a full read reaches (plan 2026-12-05, A7 and E5).
    resume.land(&*sink, at.file, landed.checkpoint, at.seq, serving);
    // …then the defines the app pushed during the read, applied now that the history is folded.
    serving.reading = false;
    if resume.catch_up(sink, &world.held_defines()) {
        serving.kept.forget();
    }

    // The fold lands. The handoff is `ScanResult.endOffset` → `TailStart::At`: the tail picks up at
    // the end of the last complete line the scan folded, so bytes appended during the scan are read
    // rather than skipped and none are read twice. The landing is a reset per open subscription,
    // carrying rows; `landed_at` is the instant the scan finished, so the first frame of a
    // generation reports the honest fold-to-frame cost.
    //
    // One tick before the cadence, ordered BEFORE `report_fold_landed` on purpose. That call
    // publishes `status: "live"`, which is the edge every client waits on, so ticking afterwards
    // would leave a window in which the engine served a world the app had already swept. It is also
    // exactly what `session.ts startHeartbeat` does: one `registry.tick(Date.now())` before the
    // interval is armed and before anything publishes.
    let mut ticking = Ticking::new();
    ticking.beat(&mut *sink);
    if !world.report_fold_landed(
        generation,
        landed,
        &SinkRows(&*sink),
        Some(landed_at),
        &mut serving.meter,
    ) {
        return None;
    }
    // Live and served: a resume that got here landed (its crash marker was kept until now).
    resume.went_live();
    // Read back through the one door: this diagnostic states the world's copy of the coordinate
    // rather than the ingest's local one, so a mark the world failed to record cannot print as if
    // it had.
    let recorded = world.mark();
    eprintln!(
        "{DIAGNOSTIC_PREFIX} fold landed: {} events, mark {} of {}, now live",
        recorded.events,
        recorded.checkpoint,
        recorded.log.as_deref().unwrap_or(at.log).display()
    );
    // …and beside it, what serving every open window off that fold cost. Forced rather than left to
    // the meter's cadence: a session quiet enough never to reach the cadence would otherwise never
    // report the one pass it did make.
    serving.say(true);
    Some((landed, ticking))
}

/// The live world's own clock — one cadence and one wall-clock read.
///
/// One per attach, constructed at the landing rather than at the top of the ingest: a heartbeat
/// belongs to a live world, and that is where the value is created rather than a policy in a flag.
///
/// The interval is the app's `setInterval(…, 1000)`; the tail polls every 400 ms on a quiet log and
/// every `nap::BUSY_POLL` while lines flow, so a beat lands on every third to twenty-fifth turn of
/// the loop. It is a ceiling and not a promise: a turn that ran late
/// beats once, not twice, because "age the model to now" is idempotent in `now`.
pub(super) struct Ticking {
    cadence: Cadence,
}

impl Ticking {
    /// Armed from now, not owed: [`Ticking::beat`] is called once at go-live, so the cadence's job
    /// is the interval after that one.
    pub(super) fn new() -> Self {
        Self {
            cadence: Cadence::from_now(TICK_EVERY),
        }
    }

    /// Beat if the cadence allows.
    pub(super) fn due(&mut self, sink: &mut dyn EventSink) {
        if self.cadence.due() {
            self.beat(sink);
        }
    }

    /// Beat now, whatever the cadence says — the go-live sweep. Reads the wall clock once and hands
    /// it in; nothing here interprets it, which is the whole of this seam's contract with the fold.
    pub(super) fn beat(&mut self, sink: &mut dyn EventSink) {
        sink.tick(wall_clock_ms());
    }
}

/// The tail's own progress frame: the tail's checkpoint and read offset, the skew sentinel's reading.
pub(super) fn live_mark(
    tail: &FileTail,
    events: i64,
    sink: &dyn EventSink,
    resolved: &eqlog::ResolvedZone,
    skew_said: &mut bool,
) -> FoldMark {
    let live_total = tail.read_offset();
    let skew_ms = clock::skew_of(sink.report().last_ts, resolved, skew_said);
    FoldMark {
        checkpoint: tail.checkpoint_offset(),
        events,
        pct: pct_of(tail.checkpoint_offset(), live_total),
        // The live denominator is the tail's own read offset: the file has no fixed size
        // once EverQuest is appending to it.
        total: live_total,
        last_ts: sink.report().last_ts,
        skew_ms,
        // The tail says so, with the same constant it stamps on every event it folds. The
        // frame is otherwise indistinguishable from the last frame of a scan — `pct` at its
        // ceiling, the count moving — so a client cannot tell them apart without it.
        live: LIVE,
    }
}

/// Build the measurement one progress frame carries, from the scan's own coordinates.
pub(super) fn mark(core: &TailCore, size: u64, events: i64, sink: &dyn EventSink) -> FoldMark {
    // The file may have grown under the scan, so the denominator is the larger of what it was and
    // what has actually been read. `pct` then never exceeds 100 and never claims an unseen byte.
    let total = size.max(core.read_offset());
    FoldMark {
        checkpoint: core.checkpoint_offset(),
        events,
        pct: pct_of(core.checkpoint_offset(), total),
        // The denominator rides along: computed here anyway, and it buys the loading bar its human
        // units, which `pct` alone cannot reconstruct.
        total,
        last_ts: sink.report().last_ts,
        // A historical line's age is not a clock reading — see the tail's own measurement.
        skew_ms: None,
        // The scan's own stamp. This helper is the scan's and only the scan's — the tail builds its
        // `FoldMark` inline because its denominator is its own read offset — so the constant is
        // honest here rather than a parameter every caller has to be trusted to pass correctly.
        live: false,
    }
}

/// `offset / total * 100`, as a float, clamped to [0, 100] and answering 0 for a log with no bytes
/// in it rather than a NaN.
pub(super) fn pct_of(offset: u64, total: u64) -> f64 {
    if total == 0 {
        return 0.0;
    }
    #[allow(clippy::cast_precision_loss)]
    let pct = (offset as f64) / (total as f64) * 100.0;
    pct.clamp(0.0, 100.0)
}

/// A pacer: it decides how often something is announced, never what is announced, and a skipped
/// tick changes no state — which is why it may read a clock at all.
///
/// Two cadences use it at different rates: progress is ~4/s because a loading bar needs no more,
/// and the view layer is ~10/s, the rate the diff protocol names for a live meter.
pub(super) struct Cadence {
    last: Instant,
    every: Duration,
}

impl Cadence {
    /// The progress pacer.
    pub(super) fn new() -> Self {
        Self::every(PROGRESS_EVERY)
    }

    pub(super) fn every(interval: Duration) -> Self {
        // Set back a full interval so the first boundary of a long fold announces immediately
        // rather than after a quarter second of silence.
        Self {
            last: Instant::now() - interval,
            every: interval,
        }
    }

    /// The same pacer, armed rather than owed: the first `due()` comes one whole interval from now.
    ///
    /// For a caller that has already done the thing once — [`Ticking`], whose go-live beat mirrors
    /// `session.ts`'s single `registry.tick(Date.now())` before its `setInterval` is armed. Built
    /// with `every()` instead, the loop's very next turn would beat again a millisecond later.
    pub(super) fn from_now(interval: Duration) -> Self {
        Self {
            last: Instant::now(),
            every: interval,
        }
    }

    pub(super) fn due(&mut self) -> bool {
        let now = Instant::now();
        if now.duration_since(self.last) < self.every {
            return false;
        }
        self.last = now;
        true
    }
}
