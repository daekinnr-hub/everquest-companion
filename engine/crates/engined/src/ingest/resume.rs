//! The fold checkpoint at the ingest (`docs/community/plans/2026-12-05-engine-checkpoint.md`, P2):
//! restore at the attach and fold only the bytes since, save at the landing.
//!
//! * ATTACH. After the sink is built (seeds read, defines applied) and before the first byte: the
//!   file is read only when the attach has a `stateDir` and the log names a character. A marker left
//!   by a resume that never landed, the key, the live log's print, each prior log's print and the
//!   body's digest are checked in that order, before a byte of state is parsed (E2). Then the
//!   restore; the event count must come back as the header says. Any refusal is a full read, from a
//!   sink built afresh when the restore had begun (E1): never fold on into a half-restored world.
//! * LANDING. After the read reaches the end of the log and before the first heartbeat (A7, E5):
//!   the fold is serialized on this thread (it is not `Send`, E7) and the file is written off it.
//!   Not when anything was written to the fold during the read (a define, a confirmed sighting:
//!   E5), not when the held defines moved since they were applied, not when the log changed
//!   identity under the read, and not when nothing came since the checkpoint it resumed from.
//! * FAILURE. A generation that panics or errors deletes its log's checkpoint (`start`), and a
//!   resume that never lands leaves its marker for the next attach (E3): a bad checkpoint cannot loop.

use std::fs::File;
use std::io::{self, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::Instant;

use super::{verify, Attach, EventSink, IngestCost, Serving};
use crate::checkpoint::{self, Header, Key, Print, Refused};
use crate::spawn::DIAGNOSTIC_PREFIX;

/// Where the read starts: byte 0 and seq 0 for a full read.
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct Start {
    pub offset: u64,
    pub seq: i64,
    pub resumed: bool,
}

/// What the stitched scan folded of each prior log: its path and the bytes read, and whether every
/// prior line came before the live log's last stamped line (`stitch.rs`), the condition under which
/// a full read later would fold the new lines after all of them, as a resume does.
pub(super) struct Folded {
    pub logs: Vec<(PathBuf, u64)>,
    pub live_last: bool,
}

/// What an attach builds its sink and its checkpoint key from: the held defines and the attach
/// instant are read once, here, so a sink built again after a failed restore is built the same.
pub(super) struct Attaching<'a> {
    pub attach: &'a Attach,
    pub character: Option<&'a str>,
    pub db: &'a std::sync::Arc<eqlog::spelldb::SpellDb>,
    pub zone: eqlog::Zone,
    pub attached_at_ms: i64,
    pub defines: Vec<(String, serde_json::Value)>,
    pub generation: u64,
}

impl<'a> Attaching<'a> {
    pub(super) fn new(
        attach: &'a Attach,
        character: Option<&'a str>,
        db: &'a std::sync::Arc<eqlog::spelldb::SpellDb>,
        zone: eqlog::Zone,
        (world, generation): (&crate::world::World, u64),
    ) -> Self {
        Self {
            generation,
            attach,
            character,
            db,
            zone,
            attached_at_ms: super::wall_clock_ms(),
            defines: world.held_defines(),
        }
    }
}

/// One attach's checkpoint: the file, the key, what the attach found.
pub(super) struct Resume {
    path: Option<PathBuf>,
    key: Option<Key>,
    log: PathBuf,
    /// The header restored from, when this attach resumed.
    resumed: Option<Header>,
    /// The stitched scan's priors, at the landing of a full read of several logs.
    folded: Option<Folded>,
    /// The defines this fold was built with, and since the landing what it has been told: what a
    /// define held by the world is compared against ([`Resume::catch_up`]).
    applied: Vec<(String, serde_json::Value)>,
    /// What the dev verifier's second fold is built from, kept only when it is on.
    verify: Option<verify::Job>,
    generation: u64,
}

impl Resume {
    /// The key of this attach, or a `Resume` that does nothing (no `stateDir`, no character, no
    /// engine stamp).
    pub(super) fn new(at: &Attaching<'_>) -> Self {
        let (attach, character, defines) = (at.attach, at.character, &at.defines[..]);
        let path = attach
            .state_dir
            .as_deref()
            .and_then(|dir| checkpoint::path_for(dir, &attach.log))
            .filter(|_| character.is_some());
        let key = path.as_ref().and_then(|_| {
            Some(Key {
                body_format: fold::checkpoint::FORMAT,
                engine: checkpoint::engine_stamp()?.to_owned(),
                log: attach.log.to_string_lossy().into_owned(),
                character: character?.to_owned(),
                bucket: attach.key.clone().unwrap_or_default(),
                zone: at.zone.name(),
                defines: checkpoint::defines_hash(defines),
                priors: attach
                    .prior
                    .iter()
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect(),
            })
        });
        Self {
            path: key.as_ref().and(path),
            key,
            log: attach.log.clone(),
            resumed: None,
            folded: None,
            verify: verify::Job::when_on(at),
            applied: at.defines.clone(),
            generation: at.generation,
        }
    }

    /// Restore from the checkpoint when it is valid, and say where the read starts. `fresh` builds
    /// the sink again, for a restore that failed half-way.
    ///
    /// # Errors
    /// Only the seek onto the covered end; every refusal is a full read.
    pub(super) fn open(
        &mut self,
        sink: &mut Box<dyn EventSink>,
        file: &mut File,
        fresh: &dyn Fn() -> Box<dyn EventSink>,
        cost: &mut IngestCost,
    ) -> io::Result<Start> {
        let (Some(path), Some(key)) = (self.path.clone(), self.key.clone()) else {
            return Ok(Start::default());
        };
        let started = Instant::now();
        match restore(&path, &key, &self.log, &mut **sink, self.generation) {
            Ok(header) => {
                let start = Start {
                    offset: header.live.len,
                    seq: header.events,
                    resumed: true,
                };
                file.seek(SeekFrom::Start(start.offset))?;
                let ms = ms_since(started);
                cost.resumed_at = Some(start.offset);
                cost.restore_ms = Some(ms);
                eprintln!(
                    "{DIAGNOSTIC_PREFIX} checkpoint: resumed at byte {} ({} events), restored in {ms} ms",
                    start.offset, start.seq
                );
                self.resumed = Some(header);
                Ok(start)
            }
            Err((refused, touched)) => {
                if touched {
                    *sink = fresh();
                }
                cost.full_read = Some(refused.short());
                eprintln!(
                    "{DIAGNOSTIC_PREFIX} checkpoint: full read: {}",
                    refused.long()
                );
                Ok(Start::default())
            }
        }
    }

    /// The stitched scan's priors, for the landing's write.
    pub(super) fn folded(&mut self, folded: Folded) {
        self.folded = Some(folded);
    }

    /// The landing: write the checkpoint at `b` (the end of the last complete line folded) when
    /// nothing above forbids it; then, in a dev app, verify a resumed read against a full one.
    pub(super) fn land(
        &mut self,
        sink: &dyn EventSink,
        file: &File,
        b: u64,
        events: i64,
        serving: &mut Serving,
    ) {
        let Some(path) = self.path.clone() else {
            return;
        };
        let at = Landing {
            sink,
            file,
            b,
            events,
            wrote_during_read: serving.wrote,
        };
        let (header, body) = match self.prepare(&at, &path, &mut serving.cost) {
            Ok(ready) => ready,
            Err(why) => {
                eprintln!("{DIAGNOSTIC_PREFIX} checkpoint: not written: {why}");
                return;
            }
        };
        if let Some(job) = self.verify.take().filter(|_| self.resumed.is_some()) {
            verify::spawn(job.at(b, body.clone()), &serving.resume_check);
        }
        let _writer = checkpoint::write_off_thread(path, header, body);
    }

    /// At the landing, after the checkpoint: every define the world holds that differs from what
    /// this fold was built with (a push during the read, or one that came between the attach's read
    /// of the held set and the opening of the write door) is applied now, in family order. True when
    /// anything was.
    pub(super) fn catch_up(
        &mut self,
        sink: &mut dyn EventSink,
        held: &[(String, serde_json::Value)],
    ) -> bool {
        let mut moved = false;
        for (family, payload) in held {
            let same = self
                .applied
                .iter()
                .any(|(f, p)| f == family && p == payload);
            if !same {
                sink.define(family, payload);
                self.applied.retain(|(f, _)| f != family);
                self.applied.push((family.clone(), payload.clone()));
                moved = true;
            }
        }
        if moved {
            eprintln!("{DIAGNOSTIC_PREFIX} ingest: the settings pushed during the read applied at the landing");
        }
        moved
    }

    /// The world went live (the go-live beat ran and the first rows were served): a resume that got
    /// this far landed, and its marker goes (E3).
    pub(super) fn went_live(&self) {
        if let Some(path) = &self.path {
            checkpoint::clear_marker(path, self.generation);
        }
    }

    fn prepare(
        &self,
        at: &Landing<'_>,
        path: &Path,
        cost: &mut IngestCost,
    ) -> Result<(Header, Vec<u8>), String> {
        let key = self.key.clone().ok_or("no key")?;
        if at.wrote_during_read {
            return Err("a confirmed sighting reached the fold during the read".to_owned());
        }
        if at.b == 0 {
            return Err("no complete line".to_owned());
        }
        if self.resumed.as_ref().is_some_and(|h| h.live.len == at.b) {
            return Err(format!("nothing new since {}", path.display()));
        }
        let priors = self.priors()?;
        if !checkpoint::still_the_file(&self.log, at.file, at.b) {
            return Err("the log changed under the read".to_owned());
        }
        let live = checkpoint::print_of(at.file, at.b).map_err(|e| e.to_string())?;
        let started = Instant::now();
        let body = at
            .sink
            .checkpoint()
            .ok_or("this fold keeps no checkpoint")?
            .map_err(|e| e.to_string())?;
        cost.checkpoint_ms = Some(ms_since(started));
        let header = Header {
            file: checkpoint::FILE_FORMAT,
            key,
            live,
            priors,
            events: at.events,
            body_len: 0,
            body_sha256: String::new(),
        };
        Ok((header, body))
    }

    /// Each prior log as folded: the resumed checkpoint's (checked unchanged at the attach), or the
    /// stitched scan's, every one opened and none grown since.
    fn priors(&self) -> Result<Vec<(String, Print)>, String> {
        if let Some(header) = &self.resumed {
            return Ok(header.priors.clone());
        }
        let wanted = self.key.as_ref().map_or(0, |k| k.priors.len());
        if wanted == 0 {
            return Ok(Vec::new());
        }
        let folded = self.folded.as_ref().ok_or("the logs were not stitched")?;
        if folded.logs.len() != wanted {
            return Err("a prior log could not be opened".to_owned());
        }
        if !folded.live_last {
            return Err("the live log is not the newest of the character's logs".to_owned());
        }
        folded
            .logs
            .iter()
            .map(|(p, read)| {
                let file = File::open(p).map_err(|e| e.to_string())?;
                if file.metadata().map_err(|e| e.to_string())?.len() != *read {
                    return Err("a prior log grew during the read".to_owned());
                }
                let print = checkpoint::print_of(&file, *read).map_err(|e| e.to_string())?;
                Ok((p.to_string_lossy().into_owned(), print))
            })
            .collect()
    }
}

/// The landing, as [`Resume::prepare`] reads it.
struct Landing<'a> {
    sink: &'a dyn EventSink,
    file: &'a File,
    b: u64,
    events: i64,
    wrote_during_read: bool,
}

/// Validate and restore. `Err((why, touched))`: `touched` when the sink may be half-restored.
fn restore(
    path: &Path,
    key: &Key,
    log: &Path,
    sink: &mut dyn EventSink,
    generation: u64,
) -> Result<Header, (Refused, bool)> {
    if checkpoint::interrupted(path) {
        checkpoint::forget(path);
        return Err((Refused::Interrupted, false));
    }
    let (header, body) = checkpoint::read(path).map_err(|r| (r, false))?;
    if let Some(why) = checkpoint::key_difference(&header.key, key) {
        if header.key.defines != key.defines {
            eprintln!(
                "{DIAGNOSTIC_PREFIX} checkpoint: the define families that moved since it was written: {}",
                checkpoint::settings_changed(&header.key, key).join(", ")
            );
        }
        return Err((Refused::Key(why), false));
    }
    checkpoint::check_print(log, &header.live, true).map_err(|why| (Refused::Log(why), false))?;
    for (prior, print) in &header.priors {
        checkpoint::check_print(Path::new(prior), print, false)
            .map_err(|_| (Refused::Prior, false))?;
    }
    if let Err(e) = std::fs::write(
        checkpoint::marker_of(path),
        checkpoint::marker_text(generation),
    ) {
        return Err((Refused::Unreadable(format!("no marker: {e}")), false));
    }
    let restored = sink.restore(&body).and_then(|()| {
        let events = sink.report().events;
        if events == header.events {
            Ok(())
        } else {
            Err(format!(
                "{events} events, the header says {}",
                header.events
            ))
        }
    });
    if let Err(e) = restored {
        checkpoint::forget(path);
        return Err((Refused::Restore(e), true));
    }
    Ok(header)
}

/// After a generation that panicked or ended in an error: its log's checkpoint goes (E3).
pub(super) fn after_failure(attach: &Attach) {
    if let Some(path) = attach
        .state_dir
        .as_deref()
        .and_then(|dir| checkpoint::path_for(dir, &attach.log))
    {
        if path.exists() {
            eprintln!(
                "{DIAGNOSTIC_PREFIX} checkpoint: {} deleted after the failure; the next attach reads in full",
                path.display()
            );
        }
        checkpoint::fail(&path);
    }
}

/// After a generation a newer attach took cleanly: its own resume marker goes, so the next launch
/// does not take it for a death.
pub(super) fn after_preempted(attach: &Attach, generation: u64) {
    if let Some(path) = attach
        .state_dir
        .as_deref()
        .and_then(|dir| checkpoint::path_for(dir, &attach.log))
    {
        checkpoint::clear_marker(&path, generation);
    }
}

fn ms_since(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}

#[cfg(test)]
#[path = "resume_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "resume_push_tests.rs"]
mod push_tests;
