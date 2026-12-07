//! Is a `<speaker> says, '...'` head a NAME? (owner, 2026-12-06, on a Gaps mob row named
//! `Taralani Rahnta removes a satchel from under the counter. He opens it up ... The Bartender`:
//! "what in the world is this MOB name?"). An NPC emote can run into its speech on one line, and
//! everything before ` says, '` was taken for the speaker. Read by `gaps_players::speaker_of` (the
//! Gaps tab's mobs, quests and dialogue) and `respawn_seen`'s speech names.

use crate::modules::gaps_players::speaker_of;

/// The speaker of an NPC emote that runs into its speech: the name after the emote's last sentence
/// break (`... anywhere on Norrath. The Bartender says, '...'` → `The Bartender`). None for an
/// ordinary say line (that is `speaker_of`'s) and for a tail that is no name. A caller files it
/// only when the wiki knows the name: the tail of a sentence is a guess until a page says otherwise.
pub fn emote_speaker_of(text: &str) -> Option<&str> {
    if speaker_of(text).is_some() {
        return None;
    }
    let (head, _) = text.split_once(" says, '")?;
    let tail = &head[last_sentence_break(head)?..];
    (tail != "You" && is_speaker_name(tail) && !tail.contains("'s ")).then_some(tail)
}

/// The longest speaker read as a name, in bytes. The wiki's longest NPC title is 38 bytes, and
/// that one carries a zone note the game never prints (`a bottomless devourer (Howling Stones)`,
/// mobs.json 2026-12-06); an emote run into a say is far longer (170 bytes in the owner's log).
const SPEAKER_MAX: usize = 64;

/// Whether a `<speaker> says, '...'` head can be a name: not empty, not longer than [`SPEAKER_MAX`],
/// no `!` or `?`, and no sentence break ([`last_sentence_break`]); an initial is no break
/// (`Vinny V. D`vicci`, `A.S.A. VI`, both wiki NPCs).
pub fn is_speaker_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= SPEAKER_MAX
        && !name.contains(['!', '?'])
        && last_sentence_break(name).is_none()
}

/// The byte index just past the last sentence break in `text`: a `!` or `?` and a space, or a `.`
/// and a space after a word of two or more characters. A single-letter initial (`V. `, `A.S.A. `) is
/// no break.
fn last_sentence_break(text: &str) -> Option<usize> {
    text.match_indices(['.', '!', '?'])
        .filter(|&(i, mark)| {
            text[i + 1..].starts_with(' ')
                && (mark != "."
                    || text[..i]
                        .rsplit([' ', '.'])
                        .next()
                        .is_some_and(|w| w.chars().count() >= 2))
        })
        .map(|(i, _)| i + 2)
        .next_back()
}

#[cfg(test)]
#[path = "gaps_speaker_tests.rs"]
mod tests;
