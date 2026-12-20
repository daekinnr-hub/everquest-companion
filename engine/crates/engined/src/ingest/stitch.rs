//! One character, several logs: the scan of an attach that names `priorLogs`.
//!
//! Rulers of Kunark added aliases: one character, several names, picked at Character Select. Each
//! name writes its own `eqlog_<Name>_<server>.txt`, and the sessions interleave (a name played
//! until 11:15, the alias from 11:15 to 11:19, the first name again from 11:23). So the character's
//! history is every one of those files read as ONE stream, merged by their lines' stamps:
//!
//! * each file is read as its own file, chunk by chunk with its own [`TailCore`] (the scan's line
//!   law), and never written;
//! * the merge only ever takes a file's NEXT line, so every file's own order is kept whatever its
//!   stamps say; a line without a stamp sorts with its file's last stamped line;
//! * equal stamps keep the file last read from first, so a second's burst is not interleaved;
//! * every line is parsed by its own file's parser, which knows that file's name (the self rules:
//!   `/who`, the pet leader);
//! * the live log is index 0 and its [`TailCore`] is what the scan hands back, so every offset the
//!   engine reports afterwards (mark, checkpoint, the tail's start) is the live log's own.
//!
//! A prior log that cannot be opened (deleted between the app's listing and the attach) is left
//! out with a line on stderr; the live log failing to open fails the attach, as it always did.

use std::collections::VecDeque;
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::sync::mpsc::Receiver;
use std::sync::Arc;

use eqlog::event::Ev;
use eqlog::parse::Parser;
use eqlog::tail::TailCore;
use eqlog::{spelldb, Clock};

use super::resume::Folded;
use super::{
    answer_asks, answer_writes, character_of, pct_of, Ask, Cadence, Event, EventSink, Serving,
    Write, SCAN_READ_BYTES,
};
use crate::spawn::DIAGNOSTIC_PREFIX;
use crate::world::{FoldMark, World};

/// How many merged lines are folded between two looks at the world (ownership, progress, asks).
const LINES_PER_TURN: usize = 4096;

/// One file's lines, read ahead a chunk at a time, each with the key the merge orders by.
struct Source {
    file: File,
    core: TailCore,
    size: u64,
    lines: VecDeque<(i64, String)>,
    /// The key of the last stamped line read, which an unstamped line takes.
    last_key: i64,
    /// The largest key of any line read: a prior log's must stay below the live log's last for a
    /// checkpoint (`resume.rs`, `Folded::live_last`).
    max_key: i64,
    /// The last stamp text and its millis: a second of play shares one stamp.
    memo: Option<(String, i64)>,
    done: bool,
}

impl Source {
    fn open(path: &Path) -> io::Result<Self> {
        let file = File::open(path)?;
        let size = file.metadata()?.len();
        Ok(Self {
            file,
            core: TailCore::at(0),
            size,
            lines: VecDeque::new(),
            last_key: i64::MIN,
            max_key: i64::MIN,
            memo: None,
            done: false,
        })
    }

    /// The merge key of `line`: its stamp in millis, or the file's last one when it has none.
    fn key(&mut self, clock: &Clock, line: &str) -> i64 {
        let Some(stamp) = stamp_of(line) else {
            return self.last_key;
        };
        let ms = match &self.memo {
            Some((text, ms)) if text == stamp => *ms,
            _ => {
                let ms = clock.parse_eq_timestamp(stamp);
                self.memo = Some((stamp.to_owned(), ms));
                ms
            }
        };
        if ms != 0 {
            self.last_key = ms;
        }
        self.last_key
    }

    /// Read until a line is waiting or the file is at its end.
    fn fill(&mut self, clock: &Clock, buf: &mut [u8]) -> io::Result<()> {
        while self.lines.is_empty() && !self.done {
            let got = self.file.read(buf)?;
            if got == 0 {
                self.done = true;
                break;
            }
            let mut read = Vec::new();
            self.core
                .consume(&buf[..got], |line| read.push(line.to_owned()));
            for line in read {
                let key = self.key(clock, &line);
                self.max_key = self.max_key.max(key);
                self.lines.push_back((key, line));
            }
        }
        Ok(())
    }
}

/// The text between a line's leading `[` and the first `]`, the stamp the parser reads.
fn stamp_of(line: &str) -> Option<&str> {
    let rest = line.strip_prefix('[')?;
    let close = rest.find(']')?;
    Some(&rest[..close])
}

/// The merged reader over the live log (index 0) and the prior logs that opened.
pub(super) struct Stitch {
    sources: Vec<Source>,
    /// The prior logs that opened, in source order from index 1.
    priors: Vec<PathBuf>,
    last: usize,
    clock: Clock,
    buf: Vec<u8>,
}

impl Stitch {
    /// Open the live log (its failure is the attach's) and every prior log that will open.
    pub(super) fn open(live: &Path, prior: &[PathBuf], clock: Clock) -> io::Result<Self> {
        let mut sources = vec![Source::open(live)?];
        let mut priors = Vec::new();
        for path in prior {
            match Source::open(path) {
                Ok(source) => {
                    sources.push(source);
                    priors.push(path.clone());
                }
                Err(e) => eprintln!(
                    "{DIAGNOSTIC_PREFIX} a prior log of this character could not be opened, so it \
                     is left out of the fold: {}: {e}",
                    path.display()
                ),
            }
        }
        Ok(Self {
            sources,
            priors,
            last: 0,
            clock,
            buf: vec![0u8; SCAN_READ_BYTES],
        })
    }

    /// The prior logs that opened, index `i + 1` in the merge.
    pub(super) fn priors(&self) -> &[PathBuf] {
        &self.priors
    }

    /// The next line of the merged history and the index of the file it came from; `None` once
    /// every file is at its end.
    pub(super) fn next_line(&mut self) -> io::Result<Option<(usize, String)>> {
        for source in &mut self.sources {
            source.fill(&self.clock, &mut self.buf)?;
        }
        let mut best: Option<(usize, i64)> = None;
        for (i, source) in self.sources.iter().enumerate() {
            let Some(&(key, _)) = source.lines.front() else {
                continue;
            };
            let better = match best {
                None => true,
                Some((at, held)) => {
                    key < held || (key == held && i == self.last && at != self.last)
                }
            };
            if better {
                best = Some((i, key));
            }
        }
        let Some((i, _)) = best else {
            return Ok(None);
        };
        self.last = i;
        Ok(self.sources[i].lines.pop_front().map(|(_, line)| (i, line)))
    }

    /// The progress frame: the live log's own checkpoint, `pct` over every file's bytes.
    fn mark(&self, events: i64, sink: &dyn EventSink) -> FoldMark {
        let read: u64 = self.sources.iter().map(|s| s.core.read_offset()).sum();
        let size: u64 = self
            .sources
            .iter()
            .map(|s| s.size.max(s.core.read_offset()))
            .sum();
        let live = &self.sources[0];
        FoldMark {
            checkpoint: live.core.checkpoint_offset(),
            events,
            pct: pct_of(read, size),
            total: live.size.max(live.core.read_offset()),
            last_ts: sink.report().last_ts,
            skew_ms: None,
            live: false,
        }
    }

    /// The live log's reader, where the scan left it: the tail and the landed mark start here. With
    /// it, what was folded of each prior log, for the landing's checkpoint.
    pub(super) fn into_live(mut self) -> (TailCore, Folded) {
        let live_last = self.sources[0].last_key;
        let priors_max = self.sources[1..].iter().map(|s| s.max_key).max();
        let folded = Folded {
            logs: self
                .priors
                .iter()
                .zip(&self.sources[1..])
                .map(|(path, source)| (path.clone(), source.core.read_offset()))
                .collect(),
            live_last: priors_max.is_none_or(|max| max < live_last),
        };
        (self.sources.swap_remove(0).core, folded)
    }
}

/// What the merged scan needs of the attach's `run`.
pub(super) struct Scan<'a> {
    pub world: &'a World,
    pub generation: u64,
    pub log: &'a Path,
    pub prior: &'a [PathBuf],
    pub live: &'a Parser,
    pub db: &'a Arc<spelldb::SpellDb>,
    pub sink: &'a mut dyn EventSink,
    pub ev: &'a mut Ev,
    pub seq: &'a mut i64,
    pub cadence: &'a mut Cadence,
    pub answers: &'a Receiver<Ask>,
    pub writes: &'a Receiver<Write>,
    pub serving: &'a mut Serving,
}

/// Fold every file's history as one, merged by stamp. `Some(live reader, what was folded)` once all
/// of it is folded, `None` when a newer attach took the world.
pub(super) fn scan(s: Scan<'_>) -> io::Result<Option<(TailCore, Folded)>> {
    let mut stitch = Stitch::open(s.log, s.prior, Clock::new(s.live.clock().zone()))?;
    let parsers: Vec<Parser> = stitch
        .priors()
        .iter()
        .map(|path| {
            Parser::new(
                Clock::new(s.live.clock().zone()),
                Some(Arc::clone(s.db)),
                character_of(path),
            )
        })
        .collect();
    eprintln!(
        "{DIAGNOSTIC_PREFIX} ingest: one character, {} logs folded as one history",
        parsers.len() + 1
    );
    loop {
        let mut finished = false;
        for _ in 0..LINES_PER_TURN {
            let Some((i, line)) = stitch.next_line()? else {
                finished = true;
                break;
            };
            let parser = if i == 0 { s.live } else { &parsers[i - 1] };
            if parser.parse_event(&line, *s.seq, s.ev) {
                let (json, payload) = s.ev.done();
                s.sink.event(&Event {
                    json,
                    payload,
                    seq: *s.seq,
                    live: false,
                });
                *s.seq += 1;
            }
        }
        if !s.world.owns(s.generation) {
            return Ok(None);
        }
        if s.cadence.due()
            && !s
                .world
                .report_progress(s.generation, stitch.mark(*s.seq, &*s.sink))
        {
            return Ok(None);
        }
        answer_asks(s.answers, None, &*s.sink, s.serving);
        answer_writes(s.writes, s.sink, s.serving);
        if finished {
            return Ok(Some(stitch.into_live()));
        }
    }
}

#[cfg(test)]
#[path = "stitch_tests.rs"]
mod tests;
