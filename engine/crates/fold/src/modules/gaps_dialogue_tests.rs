//! The dialogue reader on synthetic lines (moved out of `gaps_dialogue.rs` for the factoring bar,
//! 2026-12-06).

use super::Dialogues;
use crate::modules::consider::mob_key;
use serde_json::{json, Value};

const NPC: &str = "Malloy the Songbird";
const HAIL: &str = "Hello, Drywrought! I am Malloy the Songbird.  I have traveled back to Norrath from the halls of the Realm of Heroes to reward those who perform heroic acts in the eyes of the gods. Are you just [traveling] through, or would you like to hear a song of my [adventures]?";
const TRAVEL: &str = "Very well, then, good luck to you on your travels.  If you journey to Qeynos, you may want to speak to Jaylia the Faithful.  She has adventures of her own that she may wish to tell you.";
const ADVENTURES: &str = "Ah, excellent!  Would you like to hear about my [childhood] or would you like to hear how I was sent to the Hall of the [Realm of Heroes]?";
const CHILD: &str = "I was born Malloy Birtonel on a farm in the westerns plains of the Karanas.  My parents, Tralvin and Dortha, were very poor and struggled to keep the [farmstead] going.";
const LEAVE: &str = "Would you mind leaving already? I don't like people.";
const FARM: &str = "Our farm is bright and cheery, O, how I treasure it so.";
const HEROES: &str = "Those who perform heroic acts in the eyes of the gods usually get sent to the Realm of Heroes.  While I'm not sure what heroic act I performed, I was sent to the Realm of Heroes by a [vision of loveliness].";
const VISION: &str = "While I traveled from Qeynos to Freeport, the most beautiful female I have ever seen followed along behind me.  I found myself in the [Plane of Music] where a concert was performed in my presence.";
const MUSIC: &str = "With harmonic winds blowing across the demi-plane...";
const VERSES: [&str; 5] = [
    "From each grain planted to the rain that falls...",
    "To the sunlight that brightens and glistens it all...",
    "To the creatures that roam the fields of corn...",
    "To the moonlight that guides us home, O, how I treasure it so.",
    "I would often travel to Qeynos at sunset after work on the farm was completed for the day.",
];

fn you(d: &mut Dialogues, s: i64, said: &str) {
    d.line(&format!("You say, '{said}'"), s * 1000);
}

fn npc(d: &mut Dialogues, s: i64, said: &str) -> bool {
    d.line(&format!("{NPC} says, '{said}'"), s * 1000)
}

fn hail(d: &mut Dialogues, s: i64) {
    you(d, s, &format!("Hail, {NPC}"));
    npc(d, s + 1, HAIL);
}

fn served(d: &Dialogues) -> Value {
    let mut v = json!({});
    d.serve(&mob_key(NPC), &mut v);
    v["dialogue"].clone()
}

fn answer(v: &Value, said: &str) -> Vec<String> {
    let turn = v["asked"]
        .as_array()
        .and_then(|a| a.iter().find(|t| t["said"] == said));
    turn.and_then(|t| t["lines"].as_array())
        .map_or_else(Vec::new, |l| {
            l.iter()
                .filter_map(|x| x.as_str().map(str::to_string))
                .collect()
        })
}

/// The owner's conversation, 2026-11-21 16:10:22 to 16:14:43, seconds from 16:10:00.
fn malloy() -> Dialogues {
    let mut d = Dialogues::default();
    hail(&mut d, 22);
    you(&mut d, 27, "traveling");
    npc(&mut d, 27, TRAVEL);
    hail(&mut d, 30);
    you(&mut d, 31, "adventures");
    npc(&mut d, 32, ADVENTURES);
    you(&mut d, 35, "childhood");
    npc(&mut d, 36, CHILD);
    you(&mut d, 40, "farmstead");
    npc(&mut d, 40, LEAVE);
    npc(&mut d, 41, FARM);
    hail(&mut d, 64);
    you(&mut d, 66, "adventures");
    npc(&mut d, 66, ADVENTURES);
    you(&mut d, 67, "Realm of Heroes");
    npc(&mut d, 68, HEROES);
    you(&mut d, 69, "vision of loveliness");
    npc(&mut d, 69, VISION);
    you(&mut d, 71, "Plane of Music");
    npc(&mut d, 71, MUSIC);
    hail(&mut d, 78);
    you(&mut d, 79, "traveling");
    npc(&mut d, 79, TRAVEL);
    hail(&mut d, 81);
    you(&mut d, 83, "adventures");
    npc(&mut d, 83, ADVENTURES);
    you(&mut d, 84, "childhood");
    npc(&mut d, 84, CHILD);
    you(&mut d, 86, "farmstead");
    npc(&mut d, 86, LEAVE);
    npc(&mut d, 86, FARM);
    for (s, verse) in [125, 164, 203, 242, 283].into_iter().zip(VERSES) {
        npc(&mut d, s, verse);
    }
    d
}

#[test]
fn malloys_whole_conversation_each_keyword_once_with_the_song() {
    let v = served(&malloy());
    assert_eq!(v["hail"], json!([HAIL]));
    let said: Vec<&str> = v["asked"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|t| t["said"].as_str())
        .collect();
    assert_eq!(
        said,
        [
            "traveling",
            "adventures",
            "childhood",
            "farmstead",
            "Realm of Heroes",
            "vision of loveliness",
            "Plane of Music"
        ]
    );
    assert_eq!(answer(&v, "traveling"), [TRAVEL]);
    assert_eq!(answer(&v, "Plane of Music"), [MUSIC]);
    let mut farm = vec![LEAVE, FARM];
    farm.extend(VERSES);
    assert_eq!(answer(&v, "farmstead"), farm);
}

#[test]
fn a_hail_answer_alone_is_left_to_the_greeting() {
    let mut d = Dialogues::default();
    hail(&mut d, 0);
    assert_eq!(served(&d), Value::Null);
}

/// The owner's logs: what would have been pulled in by a looser rule.
#[test]
fn a_line_outside_the_verse_band_or_after_a_trade_is_not_the_answers() {
    let mut d = Dialogues::default();
    hail(&mut d, 0);
    you(&mut d, 2, "ingredients");
    npc(&mut d, 2, "First answer.");
    assert!(
        !npc(
            &mut d,
            20,
            "This is great so far, but I need all of the components I asked for."
        ),
        "a hand-in's reply, 18 s on"
    );
    assert!(!npc(&mut d, 58, "Too late for the run, which ended above."));
    you(&mut d, 60, "dice");
    npc(&mut d, 60, "Second answer.");
    d.traded();
    assert!(!npc(&mut d, 95, "Thanks for that."), "a trade opened");
    let v = served(&d);
    assert_eq!(answer(&v, "ingredients"), ["First answer."]);
    assert_eq!(answer(&v, "dice"), ["Second answer."]);
}

#[test]
fn another_players_exchange_stays_out() {
    let mut d = Dialogues::default();
    hail(&mut d, 0);
    you(&mut d, 2, "farmstead");
    npc(&mut d, 2, FARM);
    // Logged a second before their say, as Dorian G`Wyn's greeting was.
    assert!(npc(&mut d, 41, VERSES[0]));
    assert!(
        d.line("Bacon says, 'farmstead'", 42_000),
        "their say takes the verse back"
    );
    assert_eq!(answer(&served(&d), "farmstead"), [FARM]);
    assert!(!npc(&mut d, 43, VERSES[1]));
    hail(&mut d, 50);
    you(&mut d, 52, "farmstead");
    npc(&mut d, 52, FARM);
    d.line(&format!("Bacon says, 'Hail, {NPC}'"), 60_000);
    assert!(!npc(&mut d, 91, VERSES[0]), "their hail ended the exchange");
    // A greeting to someone else names a keyword.
    hail(&mut d, 100);
    you(&mut d, 102, "farmstead");
    npc(&mut d, 102, FARM);
    assert!(!npc(
        &mut d,
        140,
        "Hello, Bacon! Are you just [traveling] through?"
    ));
    assert_eq!(answer(&served(&d), "farmstead"), [FARM]);
}

/// The owner's log, 2026-10-13 00:43:35: Malkil hailed Guard Shilster a second before the player's
/// say, and the guard's greeting to them printed in the second of its answer.
#[test]
fn a_greeting_to_someone_else_in_the_answers_second_stays_out() {
    let mut d = Dialogues::default();
    hail(&mut d, 0);
    you(&mut d, 2, "adventures");
    npc(&mut d, 3, ADVENTURES);
    assert!(!npc(&mut d, 3, HAIL), "its own hail answer");
    assert_eq!(answer(&served(&d), "adventures"), [ADVENTURES]);
    d.line(&format!("Malkil says, 'Hail, {NPC}'"), 10_000);
    you(&mut d, 11, "childhood");
    npc(&mut d, 12, CHILD);
    assert!(
        !npc(
            &mut d,
            12,
            "Hey, hey! I have some Blackburrow Stout for sale."
        ),
        "a further line beside their hail"
    );
    assert_eq!(answer(&served(&d), "childhood"), [CHILD]);
}

#[test]
fn a_say_with_no_answer_and_a_say_long_after_the_hail_are_no_turns() {
    let mut d = Dialogues::default();
    hail(&mut d, 0);
    you(&mut d, 3, "anyone here");
    assert!(!npc(&mut d, 9, "A bark six seconds later."));
    you(&mut d, 200, "much later");
    assert!(!npc(&mut d, 200, "Not to that say."));
    assert_eq!(served(&d), Value::Null);
}

#[test]
fn a_full_store_keeps_what_it_holds() {
    let mut d = Dialogues::default();
    hail(&mut d, 0);
    d.bytes = super::BYTES_CAP;
    you(&mut d, 2, "adventures");
    assert!(!npc(&mut d, 2, ADVENTURES));
    assert_eq!(d.by[&mob_key(NPC)].hail, [HAIL], "nothing is evicted");
}
