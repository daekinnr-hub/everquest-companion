//! Is a `<speaker> says, '...'` head a NAME? (owner, 2026-12-06, on a Gaps mob row named
//! `Taralani Rahnta removes a satchel from under the counter. He opens it up ... The Bartender`:
//! "what in the world is this MOB name?"). An NPC emote can run into its speech on one line, and
//! everything before ` says, '` was taken for the speaker. Read by `gaps_players::speaker_of` (the
//! Gaps tab's mobs, quests and dialogue) and `respawn_seen`'s speech names.

use crate::modules::gaps_players::speaker_of;

/// The head of an NPC emote run into its say: `Froham the Forgotten sighs heavily and says, '...'`
/// → `Froham the Forgotten sighs heavily and` (owner, 2026-12-08: a Gaps row named `Froham the
/// Forgotten sighs heavily and`). Every such head in the owner's log and archives ends in ` and`
/// (`... looks around frantically a moment then laughs and`, `... burps loudly in your face and`,
/// `... obviously has trouble communicating.  He shifts uncomfortably and`); no name does.
pub fn emote_say_head(text: &str) -> Option<&str> {
    let (head, _) = text.split_once(" says, '")?;
    head.ends_with(" and").then_some(head)
}

/// The NPC of an emote head ([`emote_say_head`]): the words before its first emote word, a lowercase
/// verb or adverb (`sighs`, `looks`, `burps`, `clears`, `smacks`, `obviously`, `suddenly`), so a
/// lowercase word that is part of a name stays (`Erudite traveler`, `a lesser spirit`). None when no
/// such word leads to a name. A caller with the wiki's names prefers [`known_prefix`].
pub fn emote_say_name(head: &str) -> Option<&str> {
    let act = head.strip_suffix(" and")?;
    let name = act
        .match_indices(' ')
        .map(|(i, _)| i)
        .find(|&i| is_emote_word(act[i + 1..].split(' ').next().unwrap_or_default()))
        .map(|i| act[..i].trim_end())?;
    (name != "You" && is_speaker_name(name) && !name.contains("'s ")).then_some(name)
}

/// A lowercase third-person verb (`sighs`, `glances`) or adverb (`suddenly`). Not a word ending in
/// `is` or `ss` (`Froglok ilis knight`, `a froglok vis knight`, `his`) or a possessive.
fn is_emote_word(w: &str) -> bool {
    w.starts_with(|c: char| c.is_ascii_lowercase())
        && w.len() >= 3
        && (w.ends_with("ly") || (w.ends_with('s') && !w.ends_with("is") && !w.ends_with("ss")))
}

/// The longest run of an emote head's leading words that `known` takes for an NPC (`Froham the
/// Forgotten sighs heavily and` → `Froham the Forgotten` when the wiki has the page).
pub fn known_prefix<'a>(head: &'a str, known: &dyn Fn(&str) -> bool) -> Option<&'a str> {
    let act = head.strip_suffix(" and").unwrap_or(head);
    act.match_indices(' ')
        .map(|(i, _)| act[..i].trim_end())
        .rev()
        .find(|n| !n.is_empty() && known(n))
}

/// The speaker of a say line, the wiki's names first: an emote head's longest known name, else
/// [`speaker_of`] (which cuts an emote head at its first emote word).
pub fn speaker_known<'a>(text: &'a str, known: &dyn Fn(&str) -> bool) -> Option<&'a str> {
    emote_say_head(text)
        .and_then(|h| known_prefix(h, known))
        .or_else(|| speaker_of(text))
}

/// What `name` said on a say line whose speaker it is ([`speaker_of`], case-blind), an emote head
/// included: `Bondl Felligan suddenly becomes completely sober and says, 'Very well, shaman, please
/// come with me.'` → `Very well, shaman, please come with me.`. None for a corpse's line.
pub fn said_by_speaker<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    let rest = text
        .get(..name.len())
        .filter(|h| h.eq_ignore_ascii_case(name))
        .map(|h| &text[h.len()..])?;
    if rest.starts_with("'s corpse") {
        return None;
    }
    let (act, said) = rest.split_once(" says, '")?;
    let emote = act.is_empty() || (act.starts_with(' ') && emote_say_head(text).is_some());
    emote.then(|| said.strip_suffix('\'')).flatten()
}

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
