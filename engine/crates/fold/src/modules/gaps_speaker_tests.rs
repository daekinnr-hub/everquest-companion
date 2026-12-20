//! The speaker-name rule on the owner's own line and on ordinary say lines.

use super::{emote_speaker_of, is_speaker_name, known_prefix, said_by_speaker, speaker_known};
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

/// Emotes run into a say, from the owner's log and archives (2026-12-06 to 2026-12-08, log prefix off).
const EMOTE_SAYS: [(&str, &str); 9] = [
    ("Froham the Forgotten sighs heavily and says, 'Looks like it's not comin'. You know, Abe told me of a great treasure a ways away from here.'", "Froham the Forgotten"),
    ("Froham the Forgotten obviously has trouble communicating.  He shifts uncomfortably and says, 'Well I'm not sure, but it's real important.'", "Froham the Forgotten"),
    ("Srafen the Soaked looks around frantically a moment then laughs and says, 'Ohhh, them!  Hehehe!'", "Srafen the Soaked"),
    ("Bondl Felligan suddenly becomes completely sober and says, 'Very well, shaman, please come with me.'", "Bondl Felligan"),
    ("Bondl Felligan burps loudly in your face and says, 'Bah! Leave me be, <hic> fool!'", "Bondl Felligan"),
    ("Kargek Redblade looks up from his forge and says, 'Hello there. Can I help you?'", "Kargek Redblade"),
    ("Erudite traveler clears his throat and says, 'ahh yes, hail... I am busy.'", "Erudite traveler"),
    ("Guard Sheg smacks the flat of his blade against the palm of his hand and says, 'Move along.'", "Guard Sheg"),
    ("Captain Vekeros grins and says, 'Aye.'", "Captain Vekeros"),
];

#[test]
fn an_emote_run_into_a_say_names_its_npc() {
    for (line, name) in EMOTE_SAYS {
        assert_eq!(speaker_of(line), Some(name), "{line}");
        assert_eq!(emote_speaker_of(line), None, "{line}");
    }
}

#[test]
fn a_name_with_lowercase_words_stays_whole() {
    for (line, name) in [
        (
            "a lesser spirit says, 'Did you take this person's life, shaman?'",
            "a lesser spirit",
        ),
        (
            "Abe the Abandoned says, 'Nothing is hidden.'",
            "Abe the Abandoned",
        ),
        (
            "Dillon the Drowned says, 'Hey Srafen.'",
            "Dillon the Drowned",
        ),
        ("Froglok ilis knight says, 'Die!'", "Froglok ilis knight"),
        ("A dry bones skeleton says, 'Die!'", "A dry bones skeleton"),
        (
            "Froglok ilis knight growls and says, 'Die!'",
            "Froglok ilis knight",
        ),
        (
            "a lesser spirit sighs and says, 'So be it.'",
            "a lesser spirit",
        ),
    ] {
        assert_eq!(speaker_of(line), Some(name), "{line}");
    }
}

#[test]
fn the_wikis_longest_name_wins_over_the_cut() {
    let known = |n: &str| ["A dry bones skeleton", "A dry"].contains(&n);
    let line = "A dry bones skeleton rattles and says, 'Die!'";
    assert_eq!(speaker_known(line, &known), Some("A dry bones skeleton"));
    assert_eq!(
        known_prefix("Froham the Forgotten sighs heavily and", &|n| n
            == "Froham the Forgotten"),
        Some("Froham the Forgotten")
    );
    assert_eq!(
        speaker_known(EMOTE_SAYS[0].0, &|_| false),
        Some("Froham the Forgotten")
    );
    // an ordinary say is read whole whatever the wiki knows
    assert_eq!(
        speaker_known("Abe the Abandoned says, 'x'", &|n| n == "Abe"),
        Some("Abe the Abandoned")
    );
}

#[test]
fn an_emote_reply_is_its_npcs_words() {
    assert_eq!(
        said_by_speaker(EMOTE_SAYS[3].0, "Bondl Felligan"),
        Some("Very well, shaman, please come with me.")
    );
    assert_eq!(
        said_by_speaker("Vira says, 'I will.'", "vira"),
        Some("I will.")
    );
    assert_eq!(
        said_by_speaker("Vira's corpse says, 'Curse you!'", "Vira"),
        None
    );
    assert_eq!(said_by_speaker("Viran says, 'x'", "Vira"), None);
    assert_eq!(said_by_speaker("Vira the Old says, 'x'", "Vira"), None);
}
