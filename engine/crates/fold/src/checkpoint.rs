//! The fold checkpoint's body: the whole fold state at a byte offset of the log, so a fold restored
//! from it and handed the rest of the log equals a fold of the whole log
//! (`docs/community/plans/2026-12-05-engine-checkpoint.md`, P1).
//!
//! The body is line-oriented: one line per part, `<id> <compact JSON>\n`, in a fixed order — the
//! `header` (format and codec), every registered module in delivery order, then
//! `combat`, then `fold` (the event count, the log clock, the two detectors). Compact JSON never
//! holds a raw newline, so a line is a part, and a part is read without parsing the rest. The
//! header comes first and is always this JSON line, so another codec (a binary one, researched in
//! `docs/community/audits/2026-12-05-checkpoint-binary-format.md`) can follow it without a format
//! break: a reader learns the codec before it reads a byte of state. The file around the body
//! (key, fingerprint, offset, digest) is the engine's (P2); this is what a fold can say about
//! itself.
//!
//! A restore goes into a fold built EXACTLY as a full read builds it — the same `ClusterDeps`, the
//! knowledge installed, the held defines applied, the persisted seeds put back — and then takes
//! every part. A part missing, an extra one, one a module cannot read, another format or another
//! codec is a refusal, and the caller folds the whole log instead.

use std::io::Write;

use serde::{Deserialize, Serialize};

use crate::Fold;

/// The checkpoint body's format. A different number is a refusal, never a migration.
// Pre-0.1.80 Krieg snapshots lack the new crawl and combat state. Rebuild from the raw log.
pub const FORMAT: u32 = 7;

/// The only codec this build writes and reads.
pub const CODEC: &str = "json";

/// The first line: what the rest is.
#[derive(Serialize, Deserialize)]
struct Header {
    format: u32,
    codec: String,
}

/// The fold's own part: what sits beside the registry on the bus.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FoldPart {
    events: u64,
    last_ts: i64,
    epoch_fired: bool,
    sessions: crate::session::SessionDetector,
}

impl Fold {
    /// Write the whole fold state as a checkpoint body. Taken between two primary events, which
    /// is the only place a caller can stand: the derived queue is empty there.
    ///
    /// # Errors
    /// The writer's, or a value serde cannot write (named with its part).
    pub fn save_checkpoint(&self, out: &mut dyn Write) -> std::io::Result<()> {
        // Between two primary events the derived queue is empty; anywhere else a save would drop
        // what is queued, so it is refused in every build, not only in debug (plan P2, E5).
        if !self.derived.is_empty() {
            return Err(std::io::Error::other(
                "a checkpoint is taken between two deliveries, never inside one",
            ));
        }
        let header = Header {
            format: FORMAT,
            codec: CODEC.to_owned(),
        };
        write_part(out, "header", |w| serde_json::to_writer(w, &header))?;
        for m in &self.registry.mods {
            write_part(out, m.id(), |w| m.save_state(w))?;
        }
        if let Some(c) = &self.combat {
            write_part(out, "combat", |w| c.save_state(w))?;
        }
        let part = FoldPart {
            events: self.events,
            last_ts: self.last_ts,
            epoch_fired: self.epoch.fired(),
            sessions: self.sessions.clone(),
        };
        write_part(out, "fold", |w| crate::persist::to_writer(w, &part))
    }

    /// Put back a body [`Fold::save_checkpoint`] wrote. `self` must be freshly constructed the way
    /// the saving fold was (see the module header); on an error it is left half-restored and must
    /// be discarded.
    ///
    /// # Errors
    /// A missing, extra, repeated or unreadable part, or a body of another format or codec.
    pub fn restore_checkpoint(&mut self, body: &[u8]) -> Result<(), String> {
        let mut parts = Parts::new(body);
        let header: Header =
            serde_json::from_slice(parts.expect("header")?).map_err(|e| format!("header: {e}"))?;
        if header.format != FORMAT || header.codec != CODEC {
            return Err(format!(
                "format {} codec {} (this build reads {FORMAT} {CODEC})",
                header.format, header.codec
            ));
        }
        let _ctx = crate::persist::Restoring::begin(crate::persist::Context {
            facts: self.registry.spell_facts(),
        });
        for m in &mut self.registry.mods {
            let id = m.id();
            let json = parts.expect(id)?;
            m.restore_state(json).map_err(|e| format!("{id}: {e}"))?;
        }
        if let Some(c) = &mut self.combat {
            let json = parts.expect("combat")?;
            c.restore_state(json).map_err(|e| format!("combat: {e}"))?;
        }
        let part: FoldPart =
            serde_json::from_slice(parts.expect("fold")?).map_err(|e| format!("fold: {e}"))?;
        parts.end()?;
        self.events = part.events;
        self.last_ts = part.last_ts;
        self.epoch.set_fired(part.epoch_fired);
        self.sessions = part.sessions;
        self.derived.clear();
        Ok(())
    }
}

impl Fold {
    /// [`Fold::save_checkpoint`] for the engine, whose fold was seeded with the app's persisted
    /// buckets: the resist ledger and the message overlay write only `own`'s bucket (the attached
    /// source's) and a hole for every other. The others are the app's files' and a restore takes
    /// them from the files as they are then ([`Fold::restore_checkpoint_over_seeds`]).
    ///
    /// # Errors
    /// As [`Fold::save_checkpoint`].
    pub fn save_checkpoint_for(&self, out: &mut dyn Write, own: &str) -> std::io::Result<()> {
        let _only = crate::persist::OnlySource::begin(own);
        self.save_checkpoint(out)
    }

    /// [`Fold::restore_checkpoint`] into a fold the engine built and SEEDED as a full read builds
    /// it (`Registry::seed_persisted(own, ..)`): the seeded resist ledger and overlay buckets are
    /// held aside, the checkpoint restored, then the seeds put back with `own`'s bucket the
    /// checkpoint's. Every other source (another character, an archive, the shipped baseline) is
    /// the files' as they are now, which is the ledger a full read builds: a fold files counts only
    /// in its own bucket and reads the others only when serving (plan P0).
    ///
    /// # Errors
    /// As [`Fold::restore_checkpoint`]; the fold must then be discarded.
    pub fn restore_checkpoint_over_seeds(&mut self, body: &[u8], own: &str) -> Result<(), String> {
        let ledger = self
            .registry
            .mods
            .iter_mut()
            .find_map(|m| m.as_resist_mut())
            .map(crate::modules::resist::ResistModule::take_seeded_ledger);
        let overlay = self
            .registry
            .mods
            .iter_mut()
            .find_map(|m| m.as_buffs_mut())
            .map(|b| b.take_overlay_seeds());
        self.restore_checkpoint(body)?;
        if let Some(ledger) = ledger {
            if let Some(resist) = self
                .registry
                .mods
                .iter_mut()
                .find_map(|m| m.as_resist_mut())
            {
                resist.adopt_seeded_ledger(ledger, own);
            }
        }
        if let Some(seeds) = overlay {
            if let Some(buffs) = self.registry.mods.iter_mut().find_map(|m| m.as_buffs_mut()) {
                buffs.adopt_overlay_seeds(seeds, own);
            }
        }
        Ok(())
    }
}

/// One `<id> <json>\n` line.
fn write_part(
    out: &mut dyn Write,
    id: &str,
    save: impl FnOnce(&mut dyn Write) -> serde_json::Result<()>,
) -> std::io::Result<()> {
    out.write_all(id.as_bytes())?;
    out.write_all(b" ")?;
    save(out).map_err(|e| std::io::Error::other(format!("{id}: {e}")))?;
    out.write_all(b"\n")
}

/// The body's lines, read in order.
struct Parts<'a> {
    rest: &'a [u8],
}

impl<'a> Parts<'a> {
    fn new(body: &'a [u8]) -> Self {
        Parts { rest: body }
    }

    /// The next line, which must be `id`'s.
    fn expect(&mut self, id: &str) -> Result<&'a [u8], String> {
        let end = memchr_newline(self.rest).ok_or_else(|| format!("{id}: missing"))?;
        let line = &self.rest[..end];
        self.rest = &self.rest[end + 1..];
        let space = line
            .iter()
            .position(|&b| b == b' ')
            .ok_or("a part with no id")?;
        let (got, json) = (&line[..space], &line[space + 1..]);
        if got != id.as_bytes() {
            return Err(format!(
                "expected {id}, found {}",
                String::from_utf8_lossy(got)
            ));
        }
        Ok(json)
    }

    fn end(&self) -> Result<(), String> {
        if self.rest.is_empty() {
            Ok(())
        } else {
            Err("parts after the last".to_owned())
        }
    }
}

fn memchr_newline(bytes: &[u8]) -> Option<usize> {
    bytes.iter().position(|&b| b == b'\n')
}

// The checkpoint law's three steps, shared by `tests/checkpoint_resume.rs`, `engined`'s foldsink
// test and `parity --resume-check`, so the three cannot drift into proving different things.

/// Fold `bytes`, which begin at byte `offset` of the log, with the event seq going on from `seq`,
/// the way the engine's scan reads a log (`engined::ingest::run`: `TailCore`'s line split, every
/// line historical). Returns the next seq.
pub fn feed(fold: &mut Fold, parser: &eqlog::Parser, offset: u64, bytes: &[u8], seq: i64) -> i64 {
    let mut seq = seq;
    let mut core = eqlog::tail::TailCore::at(offset);
    let mut ev = eqlog::event::Ev::new();
    core.consume(bytes, |line| {
        if parser.parse_event(line, seq, &mut ev) {
            let (_json, payload) = ev.done();
            fold.on_primary(&crate::event::Event::typed(payload), false);
            seq += 1;
        }
    });
    seq
}

/// Everything a reader can be served, at the log's own instant: every module's snapshot and
/// announce cursor, the module parts asked by name (`factionLog/lines`), the combat snapshot and
/// every fight's own view, the event count and the clock.
#[must_use]
pub fn everything(fold: &Fold) -> serde_json::Value {
    let now = fold.last_ts();
    let mut out = fold.registry.snapshots();
    let roster = fold.registry.roster();
    if let Some(combat) = fold.combat.as_ref() {
        out["combat"] = combat.snapshot(now, &crate::combat::SnapshotOpts::full(), roster);
        out["scopes"] = serde_json::Value::Array(combat.walk_scopes(now, roster));
    }
    out["cursors"] = serde_json::json!(fold.registry.published_seqs());
    out["factionLines"] = serde_json::json!(fold.registry.snapshot_of("factionLog/lines"));
    out["events"] = serde_json::json!(fold.events());
    out["lastTs"] = serde_json::json!(fold.last_ts());
    out
}

/// The landing's go-live, as the engine takes it after a read: the meter set live, then one
/// wall-clock tick (here 90 s after the last line, so buffs and timers age).
pub fn go_live(fold: &mut Fold) {
    let at = fold.last_ts() + 90_000;
    if let Some(c) = fold.combat.as_mut() {
        c.set_live();
    }
    fold.tick(at);
}

/// A checkpoint body, part by part, each part canonical: arrays sorted by their text, since sets
/// and hash maps write in their own order. Two equal states read equal. The engine's dev verifier
/// and its checkpoint tests compare whole states this way.
///
/// # Panics
/// On a body that is not one [`Fold::save_checkpoint`] wrote.
#[must_use]
pub fn canonical_parts(body: &[u8]) -> Vec<(String, serde_json::Value)> {
    body.split(|&b| b == b'\n')
        .filter(|l| !l.is_empty())
        .map(|l| {
            let sp = l.iter().position(|&b| b == b' ').expect("an id");
            let v: serde_json::Value = serde_json::from_slice(&l[sp + 1..]).expect("a part's JSON");
            (String::from_utf8_lossy(&l[..sp]).into_owned(), canon(&v))
        })
        .collect()
}

fn canon(v: &serde_json::Value) -> serde_json::Value {
    use serde_json::Value;
    match v {
        Value::Array(a) => {
            let mut items: Vec<Value> = a.iter().map(canon).collect();
            items.sort_by_cached_key(std::string::ToString::to_string);
            Value::Array(items)
        }
        Value::Object(o) => Value::Object(o.iter().map(|(k, v)| (k.clone(), canon(v))).collect()),
        _ => v.clone(),
    }
}

/// The first difference between two [`canonical_parts`] lists, `None` when equal.
#[must_use]
pub fn parts_difference(
    a: &[(String, serde_json::Value)],
    b: &[(String, serde_json::Value)],
) -> Option<String> {
    for ((ia, va), (ib, vb)) in a.iter().zip(b) {
        if ia != ib {
            return Some(format!("part order {ia} vs {ib}"));
        }
        if let Some(d) = first_difference(va, vb) {
            return Some(format!("part {ia}: {d}"));
        }
    }
    (a.len() != b.len()).then(|| "part count".to_owned())
}

/// The first path at which two published values differ, with both values cut short: the checkpoint
/// law's failure message (`tests/checkpoint_resume.rs`, `parity --resume-check`). `None` when equal.
#[must_use]
pub fn first_difference(a: &serde_json::Value, b: &serde_json::Value) -> Option<String> {
    difference_at(a, b, "")
}

fn difference_at(a: &serde_json::Value, b: &serde_json::Value, path: &str) -> Option<String> {
    use serde_json::Value;
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => {
            let keys: std::collections::BTreeSet<&String> = x.keys().chain(y.keys()).collect();
            keys.into_iter().find_map(|k| match (x.get(k), y.get(k)) {
                (Some(p), Some(q)) => difference_at(p, q, &format!("{path}.{k}")),
                (p, q) => Some(format!(
                    "{path}.{k}: present {} vs {}",
                    p.is_some(),
                    q.is_some()
                )),
            })
        }
        (Value::Array(x), Value::Array(y)) if x.len() == y.len() => x
            .iter()
            .zip(y)
            .enumerate()
            .find_map(|(i, (p, q))| difference_at(p, q, &format!("{path}[{i}]"))),
        (Value::Array(x), Value::Array(y)) => {
            Some(format!("{path}: {} items vs {}", x.len(), y.len()))
        }
        _ if a == b => None,
        _ => Some(format!("{path}: {} vs {}", cut_short(a), cut_short(b))),
    }
}

fn cut_short(v: &serde_json::Value) -> String {
    let s = v.to_string();
    match s.char_indices().nth(160) {
        Some((at, _)) => format!("{}...", &s[..at]),
        None => s,
    }
}
