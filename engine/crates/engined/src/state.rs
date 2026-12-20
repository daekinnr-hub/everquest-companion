//! The app's `userData`, read and written by the engine. `fold` owns the two file SHAPES; this file
//! owns the directory, what is read at attach and what each write beat hands the writer.
//! `state_journal` is the journal's format, `state_track` decides what changed, and `state_writer`
//! is the thread that puts it on the disk.
//!
//! The directory is pushed as `session.attach`'s optional `stateDir`, never discovered — the engine
//! cannot derive Electron's `userData` and must not guess. Absent means no persistence at all:
//! nothing read, nothing written, and the fold is the file-free one the equivalence oracle records.
//! Every non-app client gets that by saying nothing.
//!
//! Both formats are the app's existing ones, verbatim, because both implementations have to be able
//! to hold the same file — a user who turns the engine off must not lose their ledger.
//!
//! WHAT IS WRITTEN, AND WHEN (2026-12-05). The two files were rewritten whole on every minute that
//! changed anything: on the owner's profile 19 MB and 4 MB, 354 MB an hour of play and 55-300 ms of
//! the ingest thread per write, to say that about a kilobyte of rows had moved; most of both files is
//! archived logs' buckets that never change again. Now:
//!
//!   * at attach, the file and its journal are read and the journal replayed (`state_journal`). The
//!     journal is kept and the generation appends to it (`state_writer`'s header says when it is
//!     folded in instead), so a launch writes nothing whole: every app reader reads the file amended
//!     by its journal (`dataServer/stateJournal.ts readEngineState`). Folding it in at every attach
//!     rewrote both files whole, 23 MB a launch on the owner's profile;
//!   * each write beat whose owner's revision moved hands the writer one journal record: on the
//!     generation's first, the attached character's bucket as memory holds it differently from the
//!     disk's copy read at attach (or restated whole when the disk holds a row memory does not), then
//!     only the rows and messages that changed (`state_track`). Built on the ingest thread from what
//!     changed; framed, appended and flushed on the writer's;
//!   * the whole file is written from memory only when a record cannot say what happened (a bucket
//!     replaced or gone), when there was no file to amend, or after a write failed; and the writer
//!     folds the journal in on its own once it passes half the file (at most 4 MiB).
//!
//! Every whole write is temp + fsync + rename, in that order: a plain write onto the live path
//! truncates it first, so a process killed mid-write leaves a half-written file the reader treats
//! as empty. The fsync is a step of its own — renaming a file whose bytes are only in the page cache
//! is how an "atomic" write ends up truncated anyway. On failure the scratch file is taken back,
//! because a whole user ledger left in `.tmp` also fills the volume that just said it had no room.
//! A journal record is appended in one call and flushed before the next; `state_journal` says why a
//! torn or stale one cannot be replayed onto the wrong rows.
//!
//! A failed write is a line on stderr and a whole write at the next beat. The ledger's truth is in
//! memory, every reader comes through the fold, and the folded character re-derives its whole bucket
//! from the log on the next attach.
//!
//! The cadence is the app's: every 60th beat of the live heartbeat, and nothing during a replay —
//! structural rather than guarded, since `EventSink::tick` is the only path here and the historical
//! scan cannot reach it. A beat at the revisions the last write was planned at plans nothing at all
//! (`ResistModule::ledger_revision`, `BuffsModule::overlay_revision`, efficiency review 2026-12-03,
//! #8).
//!
//! Three app behaviours are deliberately absent. There is no quit-final write, so up to 60 s of
//! accretion for the folded character can be lost — the one bucket the next attach re-derives in
//! full. There is no retry backoff, so a genuinely full volume will re-try and re-print once a
//! minute. And there is no salvage or quarantine on the resist read: a ledger that exists but did not
//! read as one this build may replace is not written (nor its journal) for the whole generation,
//! because it holds other characters' buckets.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use crate::spawn::DIAGNOSTIC_PREFIX;
use crate::state_journal::{self, Ending, NewBucket};
use crate::state_track::{LedgerTrack, OnDisk, OverlayTrack, Plan};
use crate::state_writer::{self, Job, Kind, Stamp, StateFile};

/// `<userData>/resist-ledger.json` — the app's spelling, and the only one either side may use.
const RESIST_LEDGER: &str = "resist-ledger.json";

/// `<userData>/message-overlay.json`.
const MESSAGE_OVERLAY: &str = "message-overlay.json";

/// How many live beats between writes. The heartbeat is 1 Hz, so sixty of them is the app's own
/// minute.
pub const WRITE_EVERY_BEATS: u64 = 60;

/// How long an attach waits for the previous generation's writes before it reads anyway. A write
/// still running after this is one the disk is refusing to finish; reading the file as it is costs
/// at most that write.
const PREVIOUS_WRITES: Duration = Duration::from_secs(30);

/// FNV-1a over the serialized text, paired with its length — the app's own fingerprint, ported.
///
/// It names the file a journal amends (`state_journal`) and checks each journal line, and the app
/// checks both with its own copy (`resist/ledgerFile.ts fingerprint`).
///
/// The length is UTF-16 code UNITS, so this walks `encode_utf16()` rather than `chars()`: the two
/// differ on any astral character, and the app's number is the one being matched.
#[must_use]
pub fn fingerprint(text: &str) -> String {
    let mut hash: u32 = 0x811c_9dc5;
    let mut units = 0usize;
    for unit in text.encode_utf16() {
        hash ^= u32::from(unit);
        hash = hash.wrapping_mul(0x0100_0193);
        units += 1;
    }
    format!("{units}:{hash:x}")
}

/// The app's `userData`, and what this generation has written there.
///
/// One per attach: the world was rebuilt, so the first write of a generation restates the attached
/// character's buckets whatever the last generation wrote.
pub struct StateDir {
    dir: PathBuf,
    ledger_file: Arc<StateFile>,
    overlay_file: Arc<StateFile>,
    ledger: LedgerTrack,
    overlay: OverlayTrack,
    /// The owners' revisions at the last write planned: see the module header. `None` until the
    /// first, so the first beat of a generation always plans.
    ledger_at: Option<(u64, u64)>,
    overlay_at: Option<u64>,
    /// False once the read found a ledger that must not be written over (see the module header).
    ledger_writable: bool,
    /// There was nothing on the disk to amend, so the first write is the whole file.
    ledger_whole_first: bool,
    overlay_whole_first: bool,
    /// Read only: nothing is handed to the writer ([`StateDir::peek`]).
    peek: bool,
}

/// A file's text and stamp as read, `""` and no stamp for a missing one, or `None` for one that
/// exists but could not be read.
struct Slurped {
    text: Option<String>,
    stamp: Stamp,
}

impl StateDir {
    #[must_use]
    pub fn new(dir: &Path) -> Self {
        StateDir {
            dir: dir.to_path_buf(),
            ledger_file: StateFile::new(dir.join(RESIST_LEDGER), Kind::Ledger),
            overlay_file: StateFile::new(dir.join(MESSAGE_OVERLAY), Kind::Overlay),
            ledger: LedgerTrack::new(),
            overlay: OverlayTrack::new(),
            ledger_at: None,
            overlay_at: None,
            ledger_writable: true,
            ledger_whole_first: true,
            overlay_whole_first: true,
            peek: false,
        }
    }

    /// The directory for a fold that only READS the persisted seeds and never writes: the dev
    /// verifier's second fold (`ingest/verify.rs`). Its [`StateDir::read`] hands nothing to the
    /// writer, and it is never asked to write.
    #[must_use]
    pub fn peek(dir: &Path) -> Self {
        StateDir {
            peek: true,
            ..StateDir::new(dir)
        }
    }

    /// Read both artifacts and their journals, at attach, before the first byte is folded.
    ///
    /// Never fails: a missing file, an unreadable one, a stale version or a shape from another build
    /// are all an empty seed, which is what both app readers do. Only a missing file or one
    /// `read_ledger` calls overwritable leaves the ledger writable. A journal is replayed onto the
    /// file it names and ignored otherwise; the writer then keeps it, folds it in or takes it away.
    ///
    /// `own` is the character this attach folds: the disk's copy of its bucket is handed to the
    /// trackers ([`OnDisk`]), so the generation's first record says only what the re-derived bucket
    /// holds differently. `None` (the tests' reads) restates it whole.
    #[must_use]
    pub fn read(&mut self, own: Option<&str>) -> fold::PersistedState {
        // The previous generation's writes land before this one reads: a character switch must not
        // read the file from under its own last write.
        if !state_writer::barrier(PREVIOUS_WRITES) {
            eprintln!(
                "{DIAGNOSTIC_PREFIX} state: earlier writes are still running; reading the files as they are"
            );
        }
        let ledger_read = self.slurp(RESIST_LEDGER);
        let text = ledger_read.text.as_deref().unwrap_or("");
        let mut ledger = fold::modules::resist::ledger_file::read_ledger(text);
        if let Some(notice) = &ledger.notice {
            eprintln!("{DIAGNOSTIC_PREFIX} state: {notice}");
        }
        self.ledger_writable = ledger_read
            .text
            .as_ref()
            .is_some_and(|t| t.is_empty() || ledger.overwritable);
        if !self.ledger_writable {
            eprintln!(
                "{DIAGNOSTIC_PREFIX} state: {RESIST_LEDGER} is left as it is; not written this run"
            );
        } else {
            let mut base = None;
            let journal = self.slurp_journal(&self.ledger_file).map(|journal| {
                let at = fingerprint(text);
                let replay = state_journal::replay(
                    &mut ledger.sources,
                    None,
                    &at,
                    &journal,
                    NewBucket::Sorted,
                );
                self.note_replay(RESIST_LEDGER, replay);
                // A restated bucket can be empty; a whole write never writes one, so neither does
                // the read hand one over.
                ledger.sources.retain(|s| !s.rows.is_empty());
                base = Some(at);
                (journal, replay.ending)
            });
            // Nothing on the disk worth amending, or no file at all (a journal beside a file that
            // is gone): the first write is the whole file.
            self.ledger_whole_first = ledger.sources.is_empty() || text.is_empty();
            if let Some(own) = own.filter(|_| !self.ledger_whole_first) {
                let mine = ledger.sources.iter().find(|s| s.key == own);
                if let Some(disk) = mine.and_then(|s| OnDisk::of_rows(&s.rows)) {
                    self.ledger.on_disk(own, disk);
                }
            }
            self.hand_over(&self.ledger_file, ledger_read, base, journal);
        }

        let overlay_read = self.slurp(MESSAGE_OVERLAY);
        let text = overlay_read.text.as_deref().unwrap_or("");
        let mut overlay = fold::overlay_file::read_register(text);
        let mut base = None;
        let journal = self.slurp_journal(&self.overlay_file).map(|journal| {
            let at = fingerprint(text);
            let replay =
                state_journal::replay(&mut overlay, None, &at, &journal, NewBucket::Appended);
            self.note_replay(MESSAGE_OVERLAY, replay);
            base = Some(at);
            (journal, replay.ending)
        });
        self.overlay_whole_first = overlay.is_empty() || text.is_empty();
        if let Some(own) = own.filter(|_| !self.overlay_whole_first) {
            let mine = overlay.iter().find(|s| s.key == own);
            if let Some(disk) = mine.and_then(|s| OnDisk::of_messages(&s.messages)) {
                self.overlay.on_disk(own, disk);
            }
        }
        self.hand_over(&self.overlay_file, overlay_read, base, journal);

        let overlay = fold::overlay_file::seeds_of(overlay);
        eprintln!(
            "{DIAGNOSTIC_PREFIX} state: seeded {} resist bucket(s) and {} overlay bucket(s) from {}",
            ledger.sources.len(),
            overlay.len(),
            self.dir.display()
        );
        fold::PersistedState {
            resist: ledger.sources,
            overlay,
        }
    }

    /// What the writer must know of a file read at attach: the text a journal amends (and its
    /// fingerprint, when the replay took it), and the journal found beside it, if any, with how its
    /// replay ended, to keep or fold in. A file that could not be read is not handed over: the first
    /// write is then the whole file.
    fn hand_over(
        &self,
        file: &Arc<StateFile>,
        read: Slurped,
        base: Option<String>,
        journal: Option<(String, Ending)>,
    ) {
        let Some(text) = read.text.filter(|_| !self.peek) else {
            return;
        };
        state_writer::submit(Job::Attach {
            file: Arc::clone(file),
            text,
            base,
            stamp: read.stamp,
            journal,
        });
    }

    fn note_replay(&self, name: &str, replay: state_journal::Replay) {
        if replay.applied > 0 || replay.ending != state_journal::Ending::Clean {
            eprintln!(
                "{DIAGNOSTIC_PREFIX} state: {name} journal: {} record(s) replayed, {:?}",
                replay.applied, replay.ending
            );
        }
    }

    /// The seed is in: from here the disk holds every bucket as memory does, except `own`, the
    /// attached character's, which the attach emptied and the fold is re-deriving. Called by the
    /// sink after `seed_persisted`, and again by anything that replaces the resist or buffs state
    /// after it (a checkpoint restore): the disk's copy of `own` read at attach is kept until the
    /// first write, so a second settle still diffs against it.
    pub fn seeded(&mut self, registry: &fold::Registry, own: &str) {
        if let Some(resist) = registry.resist() {
            self.ledger.settle(resist.ledger(), Some(own));
        }
        if let Some(buffs) = registry.buffs() {
            buffs.with_overlay_miner(|miner| self.overlay.settle(miner, Some(own), None));
        }
    }

    /// The `.journal` beside a file, `None` when there is none or it could not be read.
    fn slurp_journal(&self, file: &StateFile) -> Option<String> {
        match fs::read_to_string(&file.journal) {
            Ok(text) => Some(text),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => {
                eprintln!(
                    "{DIAGNOSTIC_PREFIX} state: {} could not be read ({e}); the file alone is read",
                    file.journal.display()
                );
                None
            }
        }
    }

    /// A file's whole text and stamp, `""` for a missing one, or `None` for one that exists but
    /// could not be read.
    ///
    /// An empty string is not valid JSON, so both flow into the "reads as empty" arm the readers
    /// already have. A file that exists but cannot be read is worth a line, and gets one. The stamp
    /// is taken off the handle the text was read through.
    fn slurp(&self, name: &str) -> Slurped {
        let path = self.dir.join(name);
        let read = File::open(&path).and_then(|mut f| {
            let mut text = String::new();
            f.read_to_string(&mut text)?;
            let meta = f.metadata()?;
            Ok((text, Some((meta.len(), meta.modified()?))))
        });
        match read {
            Ok((text, stamp)) => Slurped {
                text: Some(text),
                stamp,
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Slurped {
                text: Some(String::new()),
                stamp: None,
            },
            Err(e) => {
                eprintln!(
                    "{DIAGNOSTIC_PREFIX} state: {name} could not be read ({e}); starting empty"
                );
                Slurped {
                    text: None,
                    stamp: None,
                }
            }
        }
    }

    /// Plan both artifacts' writes and hand them to the writer. Called on every 60th live beat and
    /// never during a replay.
    ///
    /// A file whose owner's revision has not moved since the last planned write is not even looked
    /// at (module header), unless the generation still owes the attached character's restatement.
    ///
    /// Answers the bytes handed to the writer (none when nothing changed), for a slow tick's line in
    /// slow-reads.log (`ingest/turns.rs`): a record's or the whole file's, before framing.
    pub fn write(&mut self, registry: &fold::Registry) -> u64 {
        let mut wrote = 0;
        if let Some(resist) = registry.resist().filter(|_| self.ledger_writable) {
            wrote += self.write_ledger(resist);
        }
        if let Some(buffs) = registry.buffs() {
            wrote += self.write_overlay(buffs);
        }
        wrote
    }

    /// [`StateDir::write`] for the resist ledger: the bytes handed to the writer.
    fn write_ledger(&mut self, resist: &fold::modules::resist::ResistModule) -> u64 {
        let at = resist.ledger_revision();
        let whole =
            std::mem::take(&mut self.ledger_whole_first) | self.ledger_file.take_needs_whole();
        if !(whole || self.ledger_at != Some(at) || self.ledger.owes_restatement()) {
            return 0;
        }
        let plan = if whole {
            Plan::Whole
        } else {
            self.ledger.plan(resist.ledger())
        };
        let mut wrote = 0;
        match plan {
            Plan::Nothing => {}
            Plan::Record { json } => {
                wrote += byte_count(&json);
                self.send_record(&self.ledger_file, json);
            }
            Plan::Whole => {
                if let Ok(text) = serde_json::to_string(&resist.user_ledger_file()) {
                    wrote += byte_count(&text);
                    self.send_whole(&self.ledger_file, text);
                    self.ledger.whole_written(resist.ledger());
                }
            }
        }
        self.ledger_at = Some(at);
        wrote
    }

    /// [`StateDir::write`] for the message overlay: the bytes handed to the writer.
    fn write_overlay(&mut self, buffs: &fold::modules::buffs::BuffsModule) -> u64 {
        let at = buffs.overlay_revision();
        let whole =
            std::mem::take(&mut self.overlay_whole_first) | self.overlay_file.take_needs_whole();
        if !(whole || self.overlay_at != Some(at) || self.overlay.owes_restatement()) {
            return 0;
        }
        let plan = if whole {
            Plan::Whole
        } else {
            buffs.with_overlay_miner(|miner| self.overlay.plan(miner))
        };
        let mut wrote = 0;
        match plan {
            Plan::Nothing => {}
            Plan::Record { json } => {
                wrote += byte_count(&json);
                self.send_record(&self.overlay_file, json);
            }
            Plan::Whole => {
                let file = fold::overlay_file::register_file_of(buffs.overlay_register());
                if let Ok(text) = serde_json::to_string(&file) {
                    wrote += byte_count(&text);
                    self.send_whole(&self.overlay_file, text);
                    buffs.with_overlay_miner(|miner| self.overlay.whole_written(miner));
                }
            }
        }
        self.overlay_at = Some(at);
        wrote
    }

    fn send_record(&self, file: &Arc<StateFile>, json: String) {
        state_writer::submit(Job::Record {
            file: Arc::clone(file),
            json,
        });
    }

    fn send_whole(&self, file: &Arc<StateFile>, text: String) {
        state_writer::submit(Job::Whole {
            file: Arc::clone(file),
            text,
        });
    }
}

fn byte_count(text: &str) -> u64 {
    u64::try_from(text.len()).unwrap_or(u64::MAX)
}

/// Wait for every write handed to the writer so far: for the tests and the measurement, which read
/// the disk right after a beat.
#[cfg(test)]
pub(crate) fn settle_writes() {
    assert!(
        state_writer::barrier(Duration::from_secs(60)),
        "the writer finished"
    );
}

/// Temp + fsync + rename, in that order. The scratch file is `<path>.tmp`, the same spelling
/// app-side.
///
/// One writer per file is what makes a single scratch path safe: every write happens on the one
/// writer thread (`state_writer`), in the order it was asked for.
///
/// The directory is created if missing, because a `stateDir` pushed before Electron had created it
/// is a race the engine should absorb rather than fail on.
///
/// On any failure the scratch file is removed, and the removal's own error is dropped: the caller is
/// already being told the write failed, and a second message would bury the first.
pub(crate) fn write_durable(path: &Path, text: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(match path.extension() {
        Some(ext) => format!("{}.tmp", ext.to_string_lossy()),
        None => "tmp".to_owned(),
    });
    if let Err(e) = fill_and_flush(&tmp, text) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    Ok(())
}

/// The scratch file, written and flushed to the device. `sync_all` is the fsync — see the module
/// header for why it is a step of its own and not a synonym for the rename.
fn fill_and_flush(tmp: &Path, text: &str) -> std::io::Result<()> {
    let mut file = File::create(tmp)?;
    file.write_all(text.as_bytes())?;
    file.sync_all()
}

#[cfg(test)]
#[path = "state_tests.rs"]
mod tests;
