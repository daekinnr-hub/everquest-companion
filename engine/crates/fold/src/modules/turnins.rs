//! `src/main/modules/turnins.ts` — completed NPC trades / quest turn-ins.
//!
//! Offers accumulate per NPC until the matching "complete the trade" line closes the group. A trade
//! with a DIFFERENT npc than the open offer group records nothing and still drops the group, which
//! is the TS's exact shape (its `pendingOffer = null` sits outside the `if`).
//!
//! `given` is what the trade really took, for the log-only item count (fork #2): each offer with
//! its stack count, less a cancel (every open offer), an NPC's refusal (its last offer, as
//! `gaps_quest_log.rs` reads them) and an offer older than `TRADE_MS` when the next one comes (its
//! trade never completed). `items` keeps every offer as before; Sky quest crediting reads
//! `given` (`turnInCelebration.ts`), so a cancelled or refused offer is no turn-in there either.
//!
//! `back` is what the refusals took out. The log never names the item an NPC hands back, so "its
//! last offer" is a guess, and on the owner's log it was wrong: Holwin (2026-09-20) was offered the
//! three Test of Fists items with a wrong rune among them, returned the rune, and completed the
//! quest. `settleRefusals` (`turnInCelebration.ts`) puts such a row right from the quest list,
//! which this crate does not have. The field is absent on a trade with no refusal, so such a row
//! is what it always was, and a row from an older archive simply has none.
//!
//! `factions` is what the trade moved (owner, 2026-12-03: "it says no faction hit but i just got one
//! when i turned this thing in"). The game prints a hand-in's faction lines between the NPC's answer
//! and `You complete the trade with X.`, in the trade's own second (all 67 such blocks on the owner's
//! log to 2026-12-03; none after the trade line). So a faction line counts while a trade is open and
//! at most `FACTION_MS` before its trade line; a death line drops what came before it (a kill prints
//! its own faction lines just before its death line, `gaps_trade.rs`), and so do a cancel and an
//! offer to another NPC. One entry per faction, in log order: two rewards in one trade (a stack of
//! two) print every line twice, so the amounts are summed and a repeated cap line is one. Absent on
//! a trade that moved nothing and on a row folded before it existed.

use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::modules::gaps::quests::{bank_opened, refused_here, trade_cancelled, REFUSAL, TRADE_MS};
use crate::modules::gaps_players::speaker_of;
use crate::modules::gaps_trade::faction_of;
use crate::EqModule;
use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct Given {
    item: String,
    count: i64,
}

/// The most a hand-in's faction line may precede its trade line: the same second or the next two
/// (the owner's Oracle of K`Arnon hand-in, 2026-12-03: offer at :49, NPC answer, faction lines and
/// the trade line all at :51).
pub const FACTION_MS: i64 = 3_000;

/// One faction a trade moved: `amount` summed over its adjust lines, none for a cap line alone
/// (`could not possibly get any better` says the way, not how far).
#[derive(Debug, Clone, Serialize, PartialEq, serde::Deserialize)]
pub struct TradeFaction {
    faction: String,
    up: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    amount: Option<i64>,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct TurnInRow {
    ts: i64,
    npc: String,
    items: Vec<String>,
    given: Vec<Given>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    back: Vec<Given>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    factions: Vec<TradeFaction>,
}

/// The faction lines held for the open trade, in log order, one entry per faction.
fn trade_factions(
    lines: Vec<(i64, String, Option<i64>, bool)>,
    trade_ts: i64,
) -> Vec<TradeFaction> {
    let mut out: Vec<TradeFaction> = Vec::new();
    for (at, faction, amount, up) in lines {
        if trade_ts - at > FACTION_MS {
            continue;
        }
        match out
            .iter_mut()
            .find(|f| f.faction.eq_ignore_ascii_case(&faction))
        {
            Some(f) => {
                if let Some(a) = amount {
                    let sum = f.amount.unwrap_or(0) + a;
                    f.amount = Some(sum);
                    if sum != 0 {
                        f.up = sum > 0;
                    }
                }
            }
            None => out.push(TradeFaction {
                faction,
                up,
                amount,
            }),
        }
    }
    out
}

#[derive(serde::Serialize, serde::Deserialize)]
struct PendingOffer {
    npc: String,
    items: Vec<String>,
    /// (offered at, what) — the instant places a refusal on its offer.
    given: Vec<(i64, Given)>,
    /// What refusals took out of `given`, oldest refusal first.
    back: Vec<(i64, Given)>,
    /// Faction lines since the trade opened (at, faction, amount, raised); see the header.
    factions: Vec<(i64, String, Option<i64>, bool)>,
    /// The other side put an item in the window (`Malkil has offered you 1 X.`): only a player does,
    /// so this is a trade with a player, and a banker's greeting does not close it (owner, 2026-12-06).
    #[serde(default)]
    with_player: bool,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct TurnInsModule {
    turn_ins: Vec<TurnInRow>,
    pending_offer: Option<PendingOffer>,
    seq: i64,
    /// The log's character: a refusal naming someone else hands back their item, not ours.
    player: Option<String>,
    /// Who last put an item in a trade window for us (`Malkil has offered you 1 X.`), and when: only a
    /// player does, whichever side offers first.
    #[serde(default)]
    offered_by: Option<(String, i64)>,
    /// The announce cursor — see [`crate::announce`]. `pending_offer` is not published state: a
    /// handed-over item is a half-formed group nobody can read until the trade closes it.
    announce: crate::announce::Announce,
}

impl TurnInsModule {
    pub fn new(player: Option<&str>) -> Self {
        Self {
            player: player.map(str::to_string),
            ..Self::default()
        }
    }

    /// A cancel or a refusal while a trade is open: what it takes back from `given`.
    fn line(&mut self, ev: &Event) {
        let text = message_text_of(ev.raw());
        if let Some((who, _)) = text.split_once(" has offered you ") {
            self.offered_by = Some((who.to_string(), ev.ts()));
            if let Some(open) = self.pending_offer.as_mut().filter(|o| o.npc == who) {
                open.with_player = true;
            }
            return;
        }
        let Some(open) = self.pending_offer.as_mut() else {
            return;
        };
        if trade_cancelled(text) && !(open.with_player && bank_opened(text)) {
            open.given.clear();
            open.back.clear();
            open.factions.clear();
            return;
        }
        if let Some((faction, amount, Some(up))) = faction_of(text) {
            open.factions
                .push((ev.ts(), faction.to_string(), amount, up));
            return;
        }
        let Some(name) = speaker_of(text) else { return };
        if !text.contains(REFUSAL)
            || !open.npc.eq_ignore_ascii_case(name)
            || !refused_here(text, self.player.as_deref())
        {
            return;
        }
        // Refusals print with the trade, at any age of the offer (every one of the owner's, to
        // 2026-11-23, within a second of its trade line), so no window applies here.
        if let Some(refused) = open.given.pop() {
            open.back.push(refused);
        }
    }

    fn offer(&mut self, ev: &Event) {
        let npc = ev.str("npc").unwrap_or_default().to_string();
        let item = ev.str("item").unwrap_or_default().to_string();
        let given = Given {
            item: item.clone(),
            count: ev.int("count").unwrap_or(1),
        };
        match self.pending_offer.as_mut() {
            Some(open) if open.npc == npc => {
                // An offer whose trade never completed went back to the bags (`gaps_quests.rs`
                // `offered` has the same rule): it is not part of the trade that closes later.
                let ts = ev.ts();
                open.given.retain(|(at, _)| ts - at <= TRADE_MS);
                open.back.retain(|(at, _)| ts - at <= TRADE_MS);
                open.items.push(item);
                open.given.push((ts, given));
            }
            _ => {
                let with_player = self
                    .offered_by
                    .as_ref()
                    .is_some_and(|(who, at)| *who == npc && ev.ts() - at <= TRADE_MS);
                self.pending_offer = Some(PendingOffer {
                    npc,
                    items: vec![item],
                    given: vec![(ev.ts(), given)],
                    back: Vec::new(),
                    factions: Vec::new(),
                    with_player,
                })
            }
        }
    }
}

impl EqModule for TurnInsModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "turnins"
    }

    fn reset(&mut self) {
        self.turn_ins.clear();
        self.pending_offer = None;
        self.offered_by = None;
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        match ev.kind_of() {
            // Character rebirth. A half-formed offer group goes with it.
            Kind::Epoch => {
                self.turn_ins.clear();
                self.pending_offer = None;
                self.announce.changed(self.seq);
            }
            // An offer publishes nothing: it opens or extends the pending group, which is not in
            // `snapshot()`. Handing items to an NPC and walking away leaves the ledger as it was.
            Kind::Offer => self.offer(ev),
            Kind::Unknown => self.line(ev),
            // A zone change or a camp closes the trade window: what was offered went back to the bags
            // (as a cancel; a banker's greeting is one too, `trade_cancelled`).
            Kind::Zone | Kind::OfflineGap => {
                if let Some(open) = self.pending_offer.as_mut() {
                    open.given.clear();
                    open.back.clear();
                    open.factions.clear();
                }
            }
            // A kill's faction lines print just before its death line: they are not the trade's.
            Kind::Death => {
                if let Some(open) = self.pending_offer.as_mut() {
                    open.factions.clear();
                }
            }
            Kind::Trade => {
                let npc = ev.str("npc").unwrap_or_default();
                if let Some(open) = self.pending_offer.take() {
                    if open.npc == npc {
                        self.turn_ins.push(TurnInRow {
                            ts: ev.ts(),
                            npc: open.npc,
                            items: open.items,
                            given: open.given.into_iter().map(|(_, g)| g).collect(),
                            back: open.back.into_iter().map(|(_, g)| g).collect(),
                            factions: trade_factions(open.factions, ev.ts()),
                        });
                        self.announce.changed(self.seq);
                    }
                }
            }
            _ => {}
        }
    }

    /// Moves on the trade that CLOSED a group, not on every line that passed by. See `announce`.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.turn_ins })
    }
}

#[cfg(test)]
#[path = "turnins_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "turnins_window_tests.rs"]
mod window_tests;
