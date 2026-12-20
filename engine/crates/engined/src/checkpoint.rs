//! The fold checkpoint's FILE: the key it was written under, the fingerprint of the log bytes it
//! covers, and the one-at-a-time durable write
//! (`docs/community/plans/2026-12-05-engine-checkpoint.md`, P0 and P2). The body is `fold`'s
//! (`Fold::save_checkpoint_for`); when it is taken and put back is `ingest/resume.rs`'s.
//!
//! `<stateDir>/fold-checkpoint/<name>_<server>.json`, one per character log, beside the engine's two
//! state files. Line 1 is the [`Header`] (compact JSON); the rest is the body, whose length and
//! SHA-256 the header states. A checkpoint is restored only when every part of the [`Key`] is the
//! same as now, the log is the same file grown only past the covered bytes ([`Print`]), and the body
//! is whole. Any doubt is a full read, which is exactly a launch without a checkpoint.
//!
//! No file is ever written without a `stateDir`, so `parity`, the goldens and every client that
//! states none stay file-free.

use std::fs::{self, File};
use std::io::{self, BufRead, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};

use crate::spawn::DIAGNOSTIC_PREFIX;

/// The folder under `stateDir`.
pub const DIR: &str = "fold-checkpoint";

/// This file's own format (the header's shape). The body's is `fold::checkpoint::FORMAT`, in the key.
pub const FILE_FORMAT: u32 = 2;

/// The log's first 64 KiB and the 64 KiB before the covered end: the archive's `HEAD_BYTES` rule.
const EDGE: u64 = 64 * 1024;
/// Sixteen blocks of 4 KiB at offsets fixed by the covered length.
const BLOCK: u64 = 4 * 1024;
const BLOCKS: u64 = 16;

/// A checkpoint file not written for this long, or whose log is gone, is swept.
const UNUSED: Duration = Duration::from_secs(30 * 24 * 3600);
/// A scratch file this old was left by a write that was killed.
const STALE_SCRATCH: Duration = Duration::from_secs(3600);

/// Everything the fold of the covered bytes depended on besides those bytes (plan P0). All must be
/// equal for a restore.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Key {
    /// The body's format, `fold::checkpoint::FORMAT`.
    pub body_format: u32,
    /// SHA-256 of this engine's own executable: every source, every embedded file, the toolchain.
    pub engine: String,
    /// The log as attached.
    pub log: String,
    /// The character off its file name.
    pub character: String,
    /// The bucket key the attach named (`characterKey`), empty for the log's own.
    pub bucket: String,
    /// The resolved zone's name or fixed offset.
    pub zone: String,
    /// SHA-256 over the five define families as applied before the first byte.
    pub defines: std::collections::BTreeMap<String, String>,
    /// The character's other logs (`priorLogs`), as the attach named them.
    pub priors: Vec<String>,
}

/// What a log's covered bytes were: the length covered, the file's creation time, and SHA-256 over
/// its first 64 KiB, the 64 KiB before the covered end and 16 blocks between (P0's fingerprint). A
/// same-length edit between the samples is missed (plan Q1, the owner's default).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Print {
    pub len: u64,
    pub created: Option<u64>,
    pub sample: String,
}

/// Line 1 of the file.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    pub file: u32,
    pub key: Key,
    /// The live log up to B, the end of the last complete line folded.
    pub live: Print,
    /// Each prior log as folded, whole: it must not have grown since.
    pub priors: Vec<(String, Print)>,
    /// The event count at B: the scan's seq goes on from it.
    pub events: i64,
    pub body_len: u64,
    pub body_sha256: String,
}

/// Why a launch reads the whole log. The perf panel shows the short form; stderr the long.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refused {
    None,
    Unreadable(String),
    Damaged,
    Key(&'static str),
    Log(&'static str),
    Prior,
    Interrupted,
    Restore(String),
}

impl Refused {
    /// The panel's words.
    #[must_use]
    pub fn short(&self) -> &'static str {
        match self {
            Refused::None => "no checkpoint",
            Refused::Unreadable(_) => "checkpoint unreadable",
            Refused::Damaged => "checkpoint damaged",
            Refused::Key(what) | Refused::Log(what) => what,
            Refused::Prior => "another log of the character changed",
            Refused::Interrupted => "the last resume did not finish",
            Refused::Restore(_) => "the restore refused it",
        }
    }

    /// The stderr line's words.
    #[must_use]
    pub fn long(&self) -> String {
        match self {
            Refused::Unreadable(e) => format!("checkpoint unreadable ({e})"),
            Refused::Restore(e) => format!("the restore refused it ({e})"),
            other => other.short().to_owned(),
        }
    }
}

/// The file for one character log, or `None` for a log whose name states no character.
#[must_use]
pub fn path_for(state_dir: &Path, log: &Path) -> Option<PathBuf> {
    let name = log.file_name()?.to_string_lossy().to_lowercase();
    let stem = name.strip_prefix("eqlog_")?.strip_suffix(".txt")?;
    if stem.is_empty() || stem.contains(['/', '\\', '.']) {
        return None;
    }
    Some(state_dir.join(DIR).join(format!("{stem}.json")))
}

/// The marker a resume leaves until its world has gone live (the go-live beat and the first
/// served rows, the likeliest place for a bad restored state to panic), holding this process's
/// token and the generation. Found at an attach by ANOTHER process, the resume did not finish
/// (that engine died in it), so the checkpoint is deleted and the log read whole (plan E3). One
/// left by this process is a generation a newer attach took, or one still running: never a reason
/// by itself.
#[must_use]
pub fn marker_of(path: &Path) -> PathBuf {
    path.with_extension("json.resuming")
}

/// This process's token: its pid and the instant it first asked, so a later process that Windows
/// gave the same pid is still another process.
fn process_token() -> &'static str {
    static TOKEN: OnceLock<String> = OnceLock::new();
    TOKEN.get_or_init(|| {
        let at = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        format!("{}-{at}", std::process::id())
    })
}

/// The marker text of one generation of this process.
#[must_use]
pub fn marker_text(generation: u64) -> String {
    format!("{} {generation}", process_token())
}

/// Did an engine that is not this one leave a resume unfinished?
#[must_use]
pub fn interrupted(path: &Path) -> bool {
    fs::read_to_string(marker_of(path))
        .is_ok_and(|text| text.split(' ').next() != Some(process_token()))
}

/// Take the marker away when it is this generation's own (it went live, or a newer attach took it
/// cleanly). Another generation's marker is left as it is.
pub fn clear_marker(path: &Path, generation: u64) {
    let marker = marker_of(path);
    if fs::read_to_string(&marker).is_ok_and(|text| text == marker_text(generation)) {
        let _ = fs::remove_file(marker);
    }
}

/// Generations that failed, ever, in this process: a write handed to the writer before a failure
/// is dropped before its rename ([`fail`]).
static FAILURES: AtomicU64 = AtomicU64::new(0);

/// A generation failed (E3): no write handed over before now may land, and the file and marker go.
/// Waits for a write in flight, so its rename cannot land after the delete.
pub fn fail(path: &Path) {
    FAILURES.fetch_add(1, Ordering::SeqCst);
    let _one = WRITING.lock();
    forget(path);
}

/// Delete a checkpoint and its marker, quietly: both may be absent.
pub fn forget(path: &Path) {
    let _ = fs::remove_file(path);
    let _ = fs::remove_file(marker_of(path));
}

/// SHA-256 of this engine's executable, once per process. `None` (no checkpoint at all) when the
/// executable cannot be read.
#[must_use]
pub fn engine_stamp() -> Option<&'static str> {
    static STAMP: OnceLock<Option<String>> = OnceLock::new();
    STAMP
        .get_or_init(|| {
            let exe = std::env::current_exe().ok()?;
            let mut file = File::open(exe).ok()?;
            let mut hash = Sha256::new();
            let mut buf = vec![0u8; 1 << 20];
            loop {
                let got = file.read(&mut buf).ok()?;
                if got == 0 {
                    break;
                }
                hash.update(&buf[..got]);
            }
            Some(hex(&hash.finalize()))
        })
        .as_deref()
}

/// SHA-256 of each define family's payload as the world holds it (compact JSON: `serde_json`'s map
/// sorts its keys, so the app's key order cannot move it), by family, so a refusal can name the
/// families that moved ([`settings_changed`]).
#[must_use]
pub fn defines_hash(
    defines: &[(String, serde_json::Value)],
) -> std::collections::BTreeMap<String, String> {
    defines
        .iter()
        .map(|(family, payload)| (family.clone(), sha256_hex(payload.to_string().as_bytes())))
        .collect()
}

/// The define families whose payload differs between two keys (present in one only included).
#[must_use]
pub fn settings_changed(saved: &Key, now: &Key) -> Vec<String> {
    let families: std::collections::BTreeSet<&String> =
        saved.defines.keys().chain(now.defines.keys()).collect();
    families
        .into_iter()
        .filter(|f| saved.defines.get(*f) != now.defines.get(*f))
        .cloned()
        .collect()
}

/// SHA-256 of `bytes`, as hex.
#[must_use]
pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(&Sha256::digest(bytes))
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;
    bytes.iter().fold(String::with_capacity(64), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// The print of `file`'s first `len` bytes. Moves the handle's cursor.
///
/// # Errors
/// A read that fails or comes up short (the file is shorter than `len`).
pub fn print_of(file: &File, len: u64) -> io::Result<Print> {
    let mut reader = file;
    let mut hash = Sha256::new();
    let mut buf = vec![0u8; usize::try_from(EDGE).unwrap_or(65_536)];
    let mut take = |at: u64, n: u64| -> io::Result<()> {
        let n = usize::try_from(n).unwrap_or(0);
        reader.seek(SeekFrom::Start(at))?;
        reader.read_exact(&mut buf[..n])?;
        hash.update(&buf[..n]);
        Ok(())
    };
    take(0, len.min(EDGE))?;
    take(len.saturating_sub(EDGE), len.min(EDGE))?;
    for i in 1..=BLOCKS {
        let at = len * i / (BLOCKS + 1);
        take(at, BLOCK.min(len - at))?;
    }
    Ok(Print {
        len,
        created: created_of(file),
        sample: hex(&hash.finalize()),
    })
}

/// The file's creation time in nanoseconds, where the platform has one. A log the archive renamed
/// away and the game made again is a new file; its first 64 KiB differ too, so a file system that
/// carries a creation time over to a new file of the same name is still caught.
fn created_of(file: &File) -> Option<u64> {
    let created = file.metadata().ok()?.created().ok()?;
    let ns = created
        .duration_since(SystemTime::UNIX_EPOCH)
        .ok()?
        .as_nanos();
    u64::try_from(ns).ok()
}

/// Is the log at `path` the file `file` was opened on, still holding at least `len` bytes? The
/// landing asks before writing: a log archived or replaced under the read is not checkpointed.
#[must_use]
pub fn still_the_file(path: &Path, file: &File, len: u64) -> bool {
    let Ok(now) = File::open(path) else {
        return false;
    };
    let long_enough = now.metadata().is_ok_and(|m| m.len() >= len);
    long_enough && created_of(&now) == created_of(file)
}

/// Is the log at `path` still what `print` covered? `grown_ok`: the live log may have grown past
/// it; a prior log may not.
pub fn check_print(path: &Path, print: &Print, grown_ok: bool) -> Result<File, &'static str> {
    let file = File::open(path).map_err(|_| "the log is gone")?;
    let len = file.metadata().map_err(|_| "the log is gone")?.len();
    if len < print.len {
        return Err("the log is shorter than the checkpoint");
    }
    if len > print.len && !grown_ok {
        return Err("another log of the character grew");
    }
    let now = print_of(&file, print.len).map_err(|_| "the log could not be read")?;
    if now != *print {
        return Err("the log is not the one the checkpoint was written for");
    }
    Ok(file)
}

/// One write at a time, and a read waits for the write in flight (a quick switch back).
static WRITING: Mutex<()> = Mutex::new(());

/// The file's header and body, read whole and checked against its own digest.
///
/// # Errors
/// What a full read is for: missing ([`Refused::None`]), unreadable, damaged.
pub fn read(path: &Path) -> Result<(Header, Vec<u8>), Refused> {
    let mut bytes = {
        let _wait = WRITING.lock();
        match fs::read(path) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Err(Refused::None),
            Err(e) => return Err(Refused::Unreadable(e.to_string())),
        }
    };
    let end = bytes
        .iter()
        .position(|&b| b == b'\n')
        .ok_or(Refused::Damaged)?;
    let header: Header =
        serde_json::from_slice(&bytes[..end]).map_err(|e| Refused::Unreadable(e.to_string()))?;
    if header.file != FILE_FORMAT {
        return Err(Refused::Key("another checkpoint format"));
    }
    let body = bytes.split_off(end + 1);
    if u64::try_from(body.len()).ok() != Some(header.body_len)
        || sha256_hex(&body) != header.body_sha256
    {
        return Err(Refused::Damaged);
    }
    Ok((header, body))
}

/// The first part of the key that differs, in the words the panel shows.
#[must_use]
pub fn key_difference(saved: &Key, now: &Key) -> Option<&'static str> {
    if saved == now {
        return None;
    }
    Some(
        if saved.body_format != now.body_format || saved.engine != now.engine {
            "the engine was updated"
        } else if saved.defines != now.defines {
            "a setting changed"
        } else if saved.zone != now.zone {
            "the time zone changed"
        } else if saved.priors != now.priors {
            "the character's logs changed"
        } else {
            "another log or character"
        },
    )
}

/// Write `header` (its body fields filled here) and `body` off the ingest thread: SHA-256, temp +
/// fsync + rename, then the sweep. A failure is a line on stderr and the next launch reads in full.
/// The thread's handle, for a test that waits on it; `None` when no thread could be started.
pub fn write_off_thread(
    path: PathBuf,
    mut header: Header,
    body: Vec<u8>,
) -> Option<std::thread::JoinHandle<()>> {
    let failures = FAILURES.load(Ordering::SeqCst);
    let spawned = std::thread::Builder::new()
        .name("engined-checkpoint".to_owned())
        .spawn(move || {
            let _one = WRITING.lock();
            let failed = || FAILURES.load(Ordering::SeqCst) != failures;
            let started = std::time::Instant::now();
            header.body_len = u64::try_from(body.len()).unwrap_or(u64::MAX);
            header.body_sha256 = sha256_hex(&body);
            let written = serde_json::to_vec(&header)
                .map_err(io::Error::other)
                .and_then(|line| write_durable(&path, &[&line, b"\n", &body], &failed));
            match written {
                Ok(()) => eprintln!(
                    "{DIAGNOSTIC_PREFIX} checkpoint: written, {} bytes in {} ms",
                    body.len(),
                    started.elapsed().as_millis()
                ),
                Err(e) => {
                    eprintln!("{DIAGNOSTIC_PREFIX} checkpoint: not written ({e})");
                    forget(&path);
                }
            }
            if let Some(dir) = path.parent() {
                sweep(dir, &path);
            }
        });
    spawned
        .map_err(|e| eprintln!("{DIAGNOSTIC_PREFIX} checkpoint: no writer thread ({e})"))
        .ok()
}

/// Temp + fsync + rename (`state::write_durable`'s order, for bytes in parts).
fn write_durable(path: &Path, parts: &[&[u8]], failed: &dyn Fn() -> bool) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("json.tmp");
    let filled = File::create(&tmp).and_then(|mut file| {
        for part in parts {
            file.write_all(part)?;
        }
        file.sync_all()?;
        if failed() {
            return Err(io::Error::other("its generation failed"));
        }
        Ok(())
    });
    let done = filled.and_then(|()| fs::rename(&tmp, path));
    if done.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    done
}

/// Remove the checkpoints of logs that are gone or unused for 30 days, and scratch files a killed
/// write left. `keep` is the file just written.
fn sweep(dir: &Path, keep: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path == keep {
            continue;
        }
        let age = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|at| at.elapsed().ok())
            .unwrap_or_default();
        let name = path.to_string_lossy().into_owned();
        let stale = if name.ends_with(".json.tmp") {
            age > STALE_SCRATCH
        } else if name.ends_with(".json") {
            age > UNUSED || !log_of(&path).is_some_and(|log| log.exists())
        } else {
            false
        };
        if stale {
            forget(&path);
            let _ = fs::remove_file(path.with_extension("json.tmp"));
        }
    }
}

/// The log a checkpoint file was written for, off its header line.
fn log_of(path: &Path) -> Option<PathBuf> {
    let mut line = String::new();
    io::BufReader::new(File::open(path).ok()?)
        .read_line(&mut line)
        .ok()?;
    let header: Header = serde_json::from_str(&line).ok()?;
    Some(PathBuf::from(header.key.log))
}

#[cfg(test)]
#[path = "checkpoint_tests.rs"]
mod tests;
