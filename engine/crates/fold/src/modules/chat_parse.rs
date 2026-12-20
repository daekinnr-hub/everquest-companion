//! One log line → one chat message, or nothing. The parser behind [`super::chat`], kept apart so it
//! is tested without a fold (owner, 2026-12-06: the Chat tab, after upstream PR #42's idea).
//!
//! THE SHAPES, measured on the owner's log and archives (Aug 12 to Dec 6, 2026; 7.7M lines, about
//! 100k chat lines):
//!
//! * channel `X tells General:1, '…'` (82,472), `You tell General:1, '…'` (816); the channel's name
//!   is kept as printed (`General`, `General1`, `NewPlayers`…).
//! * group `X tells the group, '…'` (3,168), `You tell your party, '…'` (4,077).
//! * guild `X tells the guild, '…'` (891), `You say to your guild, '…'`.
//! * tell `X tells you, '…'` (1,177) and `You told X, '…'`. `X told you, '…'` (3,550) is an NPC
//!   (a merchant's price, a pet's "Attacking … Master") and is no chat.
//! * raid `X tells the raid, '…'`, `You tell your raid, '…'` (none in the owner's log yet).
//! * say: only the player's own `You say, '…'` (3,040). Another player's say reads exactly like NPC
//!   speech (`X says, '…'`, 6,056, nearly all NPCs), so it is never filed (PR #42 made the same call).
//! * out of character `X says out of character, '…'`, `You say out of character, '…'`.
//! * shout `X shouts, '…'`, `You shout, '…'`; auction `X auctions, '…'`, `You auction, '…'`.
//!
//! A SPEAKER IS ONE WORD of letters and backticks, as a player's name is: `Innoruuk, the Prince of
//! Hate shouts, '…'` and `A guard tells you, '…'` are NPCs and never filed.
//!
//! THE TEXT IS DATA. Other players write it; nothing here or downstream acts on what it says.

/// Where a message was said.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Channel {
    Tell,
    Group,
    Guild,
    Raid,
    Say,
    Ooc,
    Shout,
    Auction,
    /// A numbered channel (`General:1`); its name is in [`Chat::chan`].
    Channel,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chat<'a> {
    pub ch: Channel,
    /// A numbered channel's name as printed, `General`; None for every other channel.
    pub chan: Option<&'a str>,
    /// The speaker; `You` for the player's own line.
    pub who: &'a str,
    /// A tell the player sent: to whom.
    pub to: Option<&'a str>,
    pub msg: &'a str,
}

/// A player's name: one word of letters and backticks.
fn is_name(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_alphabetic() || c == '`')
}

/// `…, 'the message'` (the text after the clause) → the message. The closing quote may be followed
/// by stray spaces; a line cut before it keeps what is there.
fn body(rest: &str) -> Option<&str> {
    rest.strip_prefix(", '").map(trim_msg)
}

/// The player's own lines: a fixed opening, then the message.
const OWN: [(&str, Channel); 8] = [
    ("You tell your party", Channel::Group),
    ("You say to your guild", Channel::Guild),
    ("You tell your raid", Channel::Raid),
    ("You say out of character", Channel::Ooc),
    ("You say", Channel::Say),
    ("You shout", Channel::Shout),
    ("You auction", Channel::Auction),
    ("You tell the raid", Channel::Raid),
];

/// Another player's lines: `X<clause>, '…'`.
const OTHER: [(&str, Channel); 6] = [
    (" tells you", Channel::Tell),
    (" tells the group", Channel::Group),
    (" tells the guild", Channel::Guild),
    (" tells the raid", Channel::Raid),
    (" says out of character", Channel::Ooc),
    (" shouts", Channel::Shout),
];

fn own(text: &str) -> Option<Chat<'_>> {
    let rest = text.strip_prefix("You ")?;
    if let Some(r) = rest.strip_prefix("told ") {
        let (to, tail) = r.split_once(", '")?;
        return is_name(to).then(|| Chat {
            ch: Channel::Tell,
            chan: None,
            who: "You",
            to: Some(to),
            msg: trim_msg(tail),
        });
    }
    for (open, ch) in OWN {
        if let Some(r) = text.strip_prefix(open) {
            if let Some(msg) = body(r) {
                return Some(Chat {
                    ch,
                    chan: None,
                    who: "You",
                    to: None,
                    msg,
                });
            }
        }
    }
    // `You tell General:1, '…'`
    let r = rest.strip_prefix("tell ")?;
    channel_line("You", r)
}

/// The message after `, '` was already split off: drop the closing quote.
fn trim_msg(tail: &str) -> &str {
    let t = tail.trim_end();
    t.strip_suffix('\'').unwrap_or(t)
}

/// `General:1, '…'` after the speaker's `tell(s) ` → a channel message.
fn channel_line<'a>(who: &'a str, r: &'a str) -> Option<Chat<'a>> {
    let (head, tail) = r.split_once(", '")?;
    let (chan, num) = head.split_once(':')?;
    let ok = !chan.is_empty()
        && chan.chars().all(|c| c.is_ascii_alphanumeric())
        && !num.is_empty()
        && num.chars().all(|c| c.is_ascii_digit());
    ok.then(|| Chat {
        ch: Channel::Channel,
        chan: Some(chan),
        who,
        to: None,
        msg: trim_msg(tail),
    })
}

fn other(text: &str) -> Option<Chat<'_>> {
    let (who, _) = text.split_once(' ')?;
    if !is_name(who) || who == "You" {
        return None;
    }
    let rest = &text[who.len()..];
    for (clause, ch) in OTHER {
        if let Some(r) = rest.strip_prefix(clause) {
            return body(r).map(|msg| Chat {
                ch,
                chan: None,
                who,
                to: None,
                msg,
            });
        }
    }
    if let Some(r) = rest.strip_prefix(" auctions") {
        return body(r).map(|msg| Chat {
            ch: Channel::Auction,
            chan: None,
            who,
            to: None,
            msg,
        });
    }
    let r = rest.strip_prefix(" tells ")?;
    channel_line(who, r)
}

/// The chat message on this line's text (the part after the timestamp), or None.
pub fn chat_of(text: &str) -> Option<Chat<'_>> {
    // Cheap first: every chat line holds `, '`, and most log lines (combat) do not.
    if !text.contains(", '") {
        return None;
    }
    if text.starts_with("You ") {
        own(text)
    } else {
        other(text)
    }
}

#[cfg(test)]
#[path = "chat_parse_tests.rs"]
mod tests;
