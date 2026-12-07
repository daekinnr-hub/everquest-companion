//! The speaker-name rule on the owner's own line and on ordinary say lines.

use super::{emote_speaker_of, is_speaker_name};
use crate::modules::gaps_players::speaker_of;

/// The owner's line, Paineel, Fri Dec 04 23:06:14 2026 (log prefix off).
const BARTENDER: &str = "Taralani Rahnta removes a satchel from under the counter. He opens it up to reveal a collection of strange looking tools. You have never seen their likeness anywhere on Norrath. The Bartender says, 'A traveling merchant sold these to me a while ago. They belonged to one of the ancient Vah`Shir before they removed. They're worth thousands of platinum based on their historical significance alone, but I'll part with them for only 1000. Some collector's item, eh?'";

#[test]
fn an_emote_run_into_a_say_is_no_speaker_but_its_tail_is_the_candidate() {
    assert_eq!(speaker_of(BARTENDER), None);
    assert_eq!(emote_speaker_of(BARTENDER), Some("The Bartender"));
}

#[test]
fn ordinary_speakers_still_read_whole() {
    for (line, name) in [
        (
            "A fallen froglok says, 'I have no need for this...'",
            "A fallen froglok",
        ),
        ("a gnoll says, 'You will die.'", "a gnoll"),
        ("Kaelin K`Toz says, 'Welcome.'", "Kaelin K`Toz"),
        ("Vinny V. D`vicci says, 'Hello.'", "Vinny V. D`vicci"),
        ("A.S.A. VI says, 'Beep.'", "A.S.A. VI"),
        ("Basher Dreg's corpse says, 'Curse you!'", "Basher Dreg"),
        (
            "Hoptor Thaggelum says, 'You will die. Again!'",
            "Hoptor Thaggelum",
        ),
    ] {
        assert_eq!(speaker_of(line), Some(name), "{line}");
        assert_eq!(emote_speaker_of(line), None, "{line}");
    }
}

#[test]
fn a_name_is_short_and_has_no_sentence_in_it() {
    assert!(is_speaker_name("Taralani Rahnta"));
    assert!(is_speaker_name("an O'Gamel trader"));
    assert!(!is_speaker_name(""));
    assert!(!is_speaker_name("He waves. The Guard"));
    assert!(!is_speaker_name("What? The Guard"));
    assert!(!is_speaker_name("Hey! The Guard"));
    assert!(!is_speaker_name(&"a".repeat(65)));
    assert!(is_speaker_name("a bottomless devourer (Howling Stones)"));
}

#[test]
fn a_tail_that_is_no_name_is_no_candidate() {
    assert_eq!(emote_speaker_of("He bows. You says, 'x'"), None);
    assert_eq!(emote_speaker_of("He bows. Xober's warder says, 'x'"), None);
    assert_eq!(emote_speaker_of("He bows and smiles says, 'x'"), None);
}
