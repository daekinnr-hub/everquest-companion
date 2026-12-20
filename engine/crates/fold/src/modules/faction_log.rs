//! `factionLog`: every faction standing line the fold read, served so main never opens the log for
//! them (fork #20; owner 2026-12-05: "we should only have 1 thing read the log file, and then the
//! parts of the app all consume that").
//!
//! The Factions tab corrects a stale `/outputfile faction` dump with the log's lines since the dump
//! was written (`src/shared/factionLog.ts`, which holds the rules). Main used to read those lines
//! itself: a 32 MB tail plus, for an old dump, up to 480 MB before it, again whenever the log grew.
//! The engine already reads every line once and tails the rest, so this module keeps what that read
//! found and main asks for it (`src/main/factionsEvidence.ts`).
//!
//! WHAT IS KEPT. Every faction line in log order, compactly (time, interned name, amount or pin),
//! and every Factions dump receipt (`Outputfile Complete: …-Factions.txt`) with its place among
//! them. About 30 bytes a line: the owner's 99 MB log holds 11,196.
//!
//! WHAT IS SERVED is sized by the factions and a day of play, never by the log:
//! - `tail`: the raw lines of the last `TAIL_SPAN_MS` before the newest faction line, with the
//!   receipts among them. Main folds a dump written inside it with its own rule, line by line, and
//!   tallies the "moved recently" window (a day at most) off it.
//! - `sinceDump`: for each of the newest `DUMP_FOLDS` receipt seconds older than the tail, the
//!   evidence folded with main's rule for a dump written in that second (see `counts_after`), and
//!   `pre`, that second's lines before the receipt (almost always none): a dump file stamped in the
//!   second before its receipt counts them too.
//! - `all`: the evidence folded over every line, for a dump older than the log's first line.
//! - `firstTs`: the first line's time, where main's coverage starts (the archive ledgers before it).
//!
//! AND ONE PART, NOT IN THE SNAPSHOT: `factionLog/lines`, every line kept (`snapshot_part`), asked
//! once per archive inside the capture so the moved log's faction ledger is built from it rather
//! than from a second read of the whole log (`src/main/logArchive/factionLedgerFile.ts`).
//!
//! THE RULES ARE MAIN'S, restated where the engine must fold: the lines are read by the engine's one
//! faction line reader (`gaps_trade.rs faction_of`, anchored at the message; the two shapes
//! `factionLog.ts parseFactionLogLine` reads), the fold is `foldFactionEvidence`'s (a pin restarts the sum), and the grouping key
//! is `outputs/factions.ts factionNameKey`'s (trimmed, case folded, four aliases). A TS test reads
//! the alias table below against the TS one. Epochs are not handled: main never knew them, and a
//! dump is always newer than launch.

use super::gaps_trade::faction_of;
use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use serde_json::{json, Value};
use std::collections::HashMap;

/// How far back from the newest faction line the raw lines are served: a day (main's longest
/// recent window) plus an hour for a log stamped ahead of the PC clock.
pub const TAIL_SPAN_MS: i64 = 25 * 60 * 60 * 1000;

/// How many receipt seconds older than the tail get a fold of their own. The dump main holds is the
/// newest one on disk, whose receipt is the newest in the log; older ones cover a dump that did not
/// load.
pub const DUMP_FOLDS: usize = 8;

/// `outputs/factions.ts ACHIEVEMENT_FACTION_ALIASES`, lowercased on both sides. Kept equal to the
/// TS table by `tests/factionLogEngine.test.mts`, which reads this file. The last row is a
/// rename (2026-12-15 patch notes: Foreign Quarter Inhabitants is now Foreign Explorers), so
/// lines before and after the patch are one faction.
const FACTION_ALIASES: [(&str, &str); 5] = [
    ("coalition of tradesfolk", "coalition of tradefolk"),
    ("freeport militia", "the freeport militia"),
    ("corrupt qeynos guard", "corrupt qeynos guards"),
    ("da bashers", "dabashers"),
    ("foreign quarter inhabitants", "foreign explorers"),
];

const RECEIPT_PREFIX: &str = "outputfile complete: ";
const RECEIPT_SUFFIX: &str = "-factions.txt";

/// `factionNameKey`: trimmed, lowercased, one of the aliases applied.
pub fn faction_key(name: &str) -> String {
    let folded = name.trim().to_lowercase();
    match FACTION_ALIASES.iter().find(|(from, _)| *from == folded) {
        Some((_, to)) => (*to).to_string(),
        None => folded,
    }
}

/// What one line said: an exact adjustment, or a pin at the top or the bottom.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum Said {
    Adjust(i64),
    High,
    Low,
}

/// One faction line's (faction, what it said), or `None`: the engine's one faction line reader,
/// `gaps_trade.rs faction_of`, with the name trimmed and an adjustment whose amount does not parse
/// dropped (`parseFactionLogLine` matches neither). A pin reads as `faction_of` reads it: "better"
/// is the top, any other word the bottom (the log has only "better" and "worse").
pub fn parse_line(text: &str) -> Option<(&str, Said)> {
    let (name, amount, raised) = faction_of(text)?;
    let said = match (amount, raised) {
        (Some(n), _) => Said::Adjust(n),
        (None, Some(true)) => Said::High,
        (None, Some(false)) => Said::Low,
        (None, None) => return None,
    };
    Some((name.trim(), said))
}

/// `^\[…\] Outputfile Complete: .*-Factions\.txt$`, case-insensitive, on the message text.
pub fn is_factions_receipt(text: &str) -> bool {
    let text = text.trim_end_matches('\r');
    let lower = text.to_ascii_lowercase();
    lower.starts_with(RECEIPT_PREFIX) && lower.ends_with(RECEIPT_SUFFIX)
}

#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
struct Line {
    ts: i64,
    /// Index into `names`.
    name: u32,
    said: Said,
}

/// One faction's folded evidence: `factionLog.ts FactionEvidence`.
struct Row {
    /// The first spelling the window read.
    name: u32,
    cap: Option<Said>,
    sum: i64,
    hits: i64,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct FactionLogModule {
    /// The first event's time: where the read began (0 before any).
    first_ts: i64,
    /// Every spelling, in first-seen order, and the grouping key each folds under.
    names: Vec<String>,
    name_ids: HashMap<String, u32>,
    name_key: Vec<u32>,
    key_ids: HashMap<String, u32>,
    lines: Vec<Line>,
    /// Each Factions dump receipt: its time and how many lines came before it.
    receipts: Vec<(i64, usize)>,
    seq: i64,
    announce: crate::announce::Announce,
}

impl FactionLogModule {
    pub fn new() -> Self {
        Self::default()
    }

    fn intern(&mut self, name: &str) -> u32 {
        if let Some(&id) = self.name_ids.get(name) {
            return id;
        }
        let key = faction_key(name);
        let next_key = u32::try_from(self.key_ids.len()).unwrap_or(u32::MAX);
        let key_id = *self.key_ids.entry(key).or_insert(next_key);
        let id = u32::try_from(self.names.len()).unwrap_or(u32::MAX);
        self.names.push(name.to_string());
        self.name_ids.insert(name.to_string(), id);
        self.name_key.push(key_id);
        id
    }

    /// `foldFactionEvidence` over the lines `keep` takes, in log order, rows in first-seen order.
    fn fold(&self, keep: impl Fn(usize, &Line) -> bool) -> Value {
        let mut slot: Vec<Option<usize>> = vec![None; self.key_ids.len()];
        let mut rows: Vec<Row> = Vec::new();
        for (i, l) in self.lines.iter().enumerate() {
            if !keep(i, l) {
                continue;
            }
            let k = self.name_key[l.name as usize] as usize;
            let at = *slot[k].get_or_insert_with(|| {
                rows.push(Row {
                    name: l.name,
                    cap: None,
                    sum: 0,
                    hits: 0,
                });
                rows.len() - 1
            });
            let row = &mut rows[at];
            row.hits += 1;
            match l.said {
                Said::Adjust(n) => row.sum += n,
                pin => {
                    row.cap = Some(pin);
                    row.sum = 0;
                }
            }
        }
        Value::Array(
            rows.iter()
                .map(|r| {
                    json!({
                        "name": self.names[r.name as usize],
                        "cap": match r.cap {
                            Some(Said::High) => json!("high"),
                            Some(Said::Low) => json!("low"),
                            _ => Value::Null,
                        },
                        "sum": r.sum,
                        "hits": r.hits,
                    })
                })
                .collect(),
        )
    }

    /// Where the served raw lines start: past every line older than `TAIL_SPAN_MS` before the
    /// newest, walking back from the end so a step back in the log's clock stops the walk.
    fn tail_from(&self) -> (usize, i64) {
        let Some(last) = self.lines.last() else {
            return (0, 0);
        };
        let floor = last.ts - TAIL_SPAN_MS;
        let mut from = self.lines.len();
        while from > 0 && self.lines[from - 1].ts >= floor {
            from -= 1;
        }
        (from, floor)
    }
}

/// A line's word on the wire: the amount, or `"high"` / `"low"` for a pin.
fn said_json(said: Said) -> Value {
    match said {
        Said::Adjust(n) => json!(n),
        Said::High => json!("high"),
        Said::Low => json!("low"),
    }
}

/// Main's rule for a dump written in second `second` (`factionsEvidence.ts collector`): a line
/// counts when it is stamped after that second, or in it and after the first receipt stamped in it.
/// Log stamps are whole seconds, so for any dump instant inside the second this is the same set.
fn counts_after(second: i64, receipt_at: usize) -> impl Fn(usize, &Line) -> bool {
    move |i, l| l.ts >= second + 1000 || (l.ts == second && i >= receipt_at)
}

impl EqModule for FactionLogModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "factionLog"
    }

    fn reset(&mut self) {
        *self = Self::default();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        if self.first_ts == 0 && ev.ts() > 0 {
            self.first_ts = ev.ts();
            self.announce.changed(self.seq);
        }
        match ev.kind_of() {
            Kind::Unknown => {
                if let Some((name, said)) = parse_line(message_text_of(ev.raw())) {
                    let name = self.intern(name);
                    self.lines.push(Line {
                        ts: ev.ts(),
                        name,
                        said,
                    });
                    self.announce.changed(self.seq);
                }
            }
            Kind::OutputFile if is_factions_receipt(message_text_of(ev.raw())) => {
                self.receipts.push((ev.ts(), self.lines.len()));
                self.announce.changed(self.seq);
            }
            _ => {}
        }
    }

    /// Moves on every faction line, every Factions receipt, and the first event.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    fn snapshot(&self) -> Value {
        let (from, floor) = self.tail_from();
        let mut prev = floor;
        let rows: Vec<Value> = self.lines[from..]
            .iter()
            .map(|l| {
                let dt = l.ts - prev;
                prev = l.ts;
                json!([dt, l.name, said_json(l.said)])
            })
            .collect();
        let tail_receipts: Vec<Value> = self
            .receipts
            .iter()
            .filter(|(_, at)| *at >= from)
            .map(|(ts, at)| json!([ts, at]))
            .collect();
        // The newest receipt seconds before the tail, each folded once, at its first receipt. Older
        // by TIME (stamped before the tail's floor), which is how main picks the tail or a fold: a
        // receipt with no faction line between it and the tail (a dump at the end of a session,
        // play resumed days later) sits at index `from` and is still older than the tail.
        let mut seconds: Vec<(i64, usize)> = Vec::new();
        for &(ts, at) in self
            .receipts
            .iter()
            .filter(|(ts, _)| from > 0 && *ts < floor)
        {
            if !seconds.iter().any(|(s, _)| *s == ts) {
                seconds.push((ts, at));
            }
        }
        let since_dump: Vec<Value> = seconds
            .iter()
            .rev()
            .take(DUMP_FOLDS)
            .map(|&(second, at)| {
                // The lines of the receipt's own second before it: a dump whose file time fell in
                // the second before the receipt counts them too (main joins them ahead of `rows`).
                let pre: Vec<Value> = self.lines[..at]
                    .iter()
                    .rev()
                    .take_while(|l| l.ts >= second)
                    .filter(|l| l.ts == second)
                    .map(|l| json!([l.name, said_json(l.said)]))
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect();
                json!({ "at": second, "rows": self.fold(counts_after(second, at)), "pre": pre })
            })
            .collect();
        json!({
            "seq": self.seq,
            "state": {
                "firstTs": self.first_ts,
                "count": self.lines.len(),
                "names": self.names,
                "tail": { "from": from, "baseTs": floor, "rows": rows, "receipts": tail_receipts },
                "sinceDump": since_dump,
                "all": self.fold(|_, _| true),
            }
        })
    }

    /// `lines`: every faction line kept, in log order, as `[ts, name index, amount | "high" |
    /// "low"]`, with `firstTs` and `names`. Sized by the log's faction lines (the owner's 99 MB log:
    /// 11,196, about 250 KB of JSON), so it is never in the snapshot: an archive asks it once, for
    /// the moved log's faction ledger (`src/main/logArchive/factionLedgerFile.ts`), instead of main
    /// reading the whole log again.
    fn snapshot_part(&self, part: &str) -> Option<Value> {
        if part != "lines" {
            return None;
        }
        let lines: Vec<Value> = self
            .lines
            .iter()
            .map(|l| json!([l.ts, l.name, said_json(l.said)]))
            .collect();
        Some(json!({
            "seq": self.seq,
            "state": { "firstTs": self.first_ts, "names": self.names, "lines": lines }
        }))
    }
}

#[cfg(test)]
#[path = "faction_log_tests.rs"]
mod tests;
