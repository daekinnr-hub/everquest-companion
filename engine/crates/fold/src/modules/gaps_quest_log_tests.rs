//! The quest log against the owner's lines of 2026-10-22 (eqlog_Drywrought_oggok.txt).

use super::{quest_key, QuestLogs};
use serde_json::json;

/// Feeds `(seconds, text)` lines; an item given or offered is `GIVEN:<item>` / `OFFER:<item>|<npc>`,
/// a finished trade `TRADE:<npc>`, a zone change `ZONE:<zone>` (Lake Nerius until one).
fn feed(q: &mut QuestLogs, lines: &[(i64, &str)]) {
    feed_knowing(q, lines, &[]);
}

/// `feed`, with the NPC names the fold knows (`QuestLogs::line`'s `known`).
fn feed_knowing(q: &mut QuestLogs, lines: &[(i64, &str)], npcs: &[&str]) {
    let known = |name: &str| npcs.iter().any(|n| n.eq_ignore_ascii_case(name));
    let mut zone = "Lake Nerius".to_string();
    for (s, text) in lines {
        let ts = 1_787_000_000_000 + s * 1000;
        if let Some(item) = text.strip_prefix("GIVEN:") {
            q.given(item, ts);
        } else if let Some((item, npc)) =
            text.strip_prefix("OFFER:").and_then(|r| r.split_once('|'))
        {
            q.offered(item, npc, ts, Some(&zone));
        } else if let Some(npc) = text.strip_prefix("TRADE:") {
            q.trade_done(npc);
        } else if let Some(z) = text.strip_prefix("ZONE:") {
            zone = z.to_string();
        } else if text.starts_with("You gain ") && text.ends_with("experience!") {
            // A typed event (`expGain`) in the real fold, never an unparsed line.
            q.experience(ts);
        } else {
            q.line(text, ts, Some(&zone), &format!("2026-10-22 t{s}"), &known);
        }
    }
}

/// The epoch ms `feed` stamps second `s` with.
fn at(s: i64) -> i64 {
    1_787_000_000_000 + s * 1000
}

/// A talk line's speaker and words.
fn said(t: &serde_json::Value) -> (&str, &str) {
    (
        t["who"].as_str().unwrap_or(""),
        t["text"].as_str().unwrap_or(""),
    )
}

/// A log whose character is `Testplayer`.
fn played() -> QuestLogs {
    let mut q = QuestLogs::default();
    q.set_player(Some("Testplayer"));
    q
}

/// Unfortunate news, 2026-10-22 23:52:49-23:53:50: three letters offered a minute before the task
/// lines, a refusal said to another player in between, the trade's end after the task lines.
#[test]
fn a_hand_in_is_the_open_trade_however_long_it_stood() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "ZONE:The Temple of Solusek Ro"),
            (0, "You have been assigned the task 'Unfortunate news'."),
            (5, "ZONE:Lake Nerius"),
            (100, "OFFER:Exorbitant Commission|Dorian G`Wyn"),
            (103, "OFFER:A Curt Dismissal|Dorian G`Wyn"),
            (104, "OFFER:Ordination of Might|Dorian G`Wyn"),
            (141, "Dorian G`Wyn says, 'I have no need for this, Otherguy. You can have it back.'"),
            // His hail greeting to another player, logged a second before their hail: not this quest's.
            (152, "Dorian G`Wyn says, 'You seem to have survived the ghosts and zombies out there!'"),
            (153, "Otherguy says, 'Hail, Dorian G`Wyn'"),
            (161, "Your task 'Unfortunate news' has been updated."),
            (161, "Dorian G`Wyn says, 'Curses! ... You, however, Testplayer , you will always be welcome amongst our kind.'"),
            (161, "Your task 'Unfortunate news' has been updated."),
            (161, "Your faction standing with Nerius Trade Association has been adjusted by 200."),
            (161, "You gain experience!"),
            (161, "TRADE:Dorian G`Wyn"),
            (172, "You have completed achievement: Race Unlock - Half Dark Elves"),
        ],
    );
    let v = q.served(&quest_key("Unfortunate news")).unwrap();
    let step = &v["steps"][1];
    assert_eq!(step["npc"], json!("Dorian G`Wyn"));
    assert_eq!(
        step["offered"],
        json!([
            "Exorbitant Commission",
            "A Curt Dismissal",
            "Ordination of Might"
        ])
    );
    assert_eq!(
        step["achievements"],
        json!(["Race Unlock - Half Dark Elves"])
    );
    let said = step["talk"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["text"].as_str().unwrap())
        .collect::<Vec<_>>()
        .join(" ");
    assert!(
        said.contains("You, however, Soandso , you"),
        "the player's name is the wiki's Soandso: {said}"
    );
    assert!(!said.contains("Testplayer"));
    assert!(
        !said.contains("ghosts and zombies"),
        "an answer to another player's hail: {said}"
    );
    assert_eq!(
        v["zone"],
        json!("The Temple of Solusek Ro"),
        "the start zone is where the task was assigned"
    );
}

#[test]
fn a_finished_or_cancelled_trade_leaves_nothing_for_the_next_step() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'Call for Aid'."),
            (10, "OFFER:Fish Scales|Nikko Canti"),
            (11, "TRADE:Nikko Canti"),
            (20, "OFFER:Imp Blood|Dorian G`Wyn"),
            (25, "You have cancelled the trade."),
            (40, "You say, 'Hail, Sir Mollin'"),
            (41, "Sir Mollin says, 'Well met.'"),
            (42, "Your task 'Call for Aid' has been updated."),
        ],
    );
    let v = q.served(&quest_key("Call for Aid")).unwrap();
    let step = &v["steps"][1];
    assert!(
        step.get("offered").is_none(),
        "spent and cancelled offers are no hand-in: {step}"
    );
    assert_eq!(step["npc"], json!("Sir Mollin"));
}

#[test]
fn a_refusal_said_to_the_player_takes_the_offer_back() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'Call for Aid'."),
            (10, "OFFER:A Curt Dismissal|Sir Mollin"),
            (
                11,
                "Sir Mollin says, 'I have no need for this, Testplayer. You can have it back.'",
            ),
            (12, "OFFER:Plea to Freeport|Sir Mollin"),
            (13, "Your task 'Call for Aid' has been updated."),
        ],
    );
    let v = q.served(&quest_key("Call for Aid")).unwrap();
    assert_eq!(v["steps"][1]["offered"], json!(["Plea to Freeport"]));
}

/// 2026-10-22 23:48:22-23:50:22: a hail answered by an emote with a quote, the hand-in 108 s later.
#[test]
fn an_emote_with_a_quote_from_the_npc_addressed_is_its_line() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'Call for Aid'."),
            (100, "You say, 'Hail, Lord Lyfyx of Burwood'"),
            (100, "Lord Lyfyx of Burwood bows as a courtesy.  His face gleams as if tinged with red.  'Greetings, my friend.  Welcome to the Temple of Ro.'"),
            (105, "Guard Sheg smirks and shakes his head. 'That's what you get for messing with the Freeport Militia!'"),
            (208, "OFFER:Solusek Petition|Lord Lyfyx of Burwood"),
            (220, "GIVEN:Ordination of Might"),
            (220, "Your task 'Call for Aid' has been updated."),
            (220, "Lord Lyfyx of Burwood says, 'A petition for aid against some unknown evil?'"),
            (220, "TRADE:Lord Lyfyx of Burwood"),
        ],
    );
    let v = q.served(&quest_key("Call for Aid")).unwrap();
    let step = &v["steps"][1];
    assert_eq!(step["npc"], json!("Lord Lyfyx of Burwood"));
    assert_eq!(step["offered"], json!(["Solusek Petition"]));
    assert_eq!(step["given"], json!(["Ordination of Might"]));
    let talk = step["talk"].as_array().unwrap();
    assert_eq!(
        said(&talk[0]),
        ("You", "Hail, Lord Lyfyx of Burwood"),
        "the talk starts at the hail"
    );
    assert_eq!(
        talk[0]["ms"],
        json!(at(100)),
        "each line carries its time, for log order"
    );
    assert_eq!(step["offeredMs"], json!([at(208)]));
    assert_eq!(step["givenMs"], json!([at(220)]));
    assert!(
        talk.iter()
            .any(|t| t["text"] == json!("Greetings, my friend.  Welcome to the Temple of Ro.")),
        "{talk:?}"
    );
    assert!(
        !talk
            .iter()
            .any(|t| t["text"].as_str().unwrap().contains("Freeport Militia")),
        "an NPC not addressed is not this step's"
    );
}

/// The 2026-10-23 review: an emote is the hailed NPC's only when the line's name is that NPC's whole
/// name. `A gnoll pup` opens with `a gnoll`, so a line from the pup, a mob the fold knows, is not his;
/// the gnoll's own emote is, whatever the case of its first letter.
#[test]
fn an_emote_from_a_longer_name_is_not_the_hailed_npcs() {
    let mut q = played();
    feed_knowing(
        &mut q,
        &[
            (0, "You have been assigned the task 'Call for Aid'."),
            (100, "You say, 'Hail, a gnoll'"),
            (
                101,
                "A gnoll pup growls at you. 'Grr, you smell of the swamp.'",
            ),
            (
                102,
                "A gnoll scratches his ear. 'What do you want, little one?'",
            ),
            (110, "Your task 'Call for Aid' has been updated."),
        ],
        &["a gnoll", "a gnoll pup"],
    );
    let v = q.served(&quest_key("Call for Aid")).unwrap();
    let talk = v["steps"][1]["talk"].as_array().unwrap();
    let words: Vec<&str> = talk.iter().map(|t| t["text"].as_str().unwrap()).collect();
    assert!(
        words.contains(&"What do you want, little one?"),
        "the gnoll's own emote: {words:?}"
    );
    assert!(
        !words.iter().any(|w| w.contains("smell of the swamp")),
        "the pup's emote is not the gnoll's: {words:?}"
    );
}

#[test]
fn a_quest_first_seen_mid_way_states_no_start_zone() {
    let mut q = played();
    feed(
        &mut q,
        &[(0, "Your task 'Something Fishy' has been updated.")],
    );
    let v = q.served(&quest_key("Something Fishy")).unwrap();
    assert!(v["zone"].is_null());
}

#[test]
fn an_assignment_names_its_giver_and_the_talk_that_led_to_it() {
    let mut q = QuestLogs::default();
    feed(
        &mut q,
        &[
            (0, "You say, 'Hail, Nikko Canti'"),
            (0, "Nikko Canti says, 'Oi, you there! Are you the one who's been sneak thieving my fish!? Well come on now was it you or [not]?'"),
            (2, "Malkil says, 'help'"),
            (35, "You say, 'feed'"),
            (36, "Nikko Canti says, 'Would you be willing to [help] me restock my catch so that my family may eat?'"),
            (39, "You say, 'help'"),
            (39, "You have been assigned the task 'Something Fishy'."),
            (39, "Nikko Canti says, 'That's so kind of you! Here I have an old fishing pole you can use, and some bait!'"),
            // A catch updates the task with no NPC.
            (400, "Your task 'Something Fishy' has been updated."),
        ],
    );
    let v = q.served(&quest_key("Something Fishy")).unwrap();
    assert_eq!(v["giver"], json!("Nikko Canti"));
    assert_eq!(v["zone"], json!("Lake Nerius"));
    let talk = &v["steps"][0]["talk"];
    assert_eq!(said(&talk[0]), ("You", "Hail, Nikko Canti"));
    assert!(
        !talk
            .as_array()
            .unwrap()
            .iter()
            .any(|t| t["who"] == "Malkil"),
        "another player's words never count"
    );
    assert_eq!(
        talk.as_array().unwrap().last().unwrap()["text"],
        json!("That's so kind of you! Here I have an old fishing pole you can use, and some bait!")
    );
    assert_eq!(v["steps"][1]["kind"], json!("updated"));
    assert!(v["steps"][1].get("npc").is_none(), "a catch names no NPC");
}

/// Steps, chains, visits and checkpoints (2026-12-06): a file of their own for the factoring bar.
#[path = "gaps_quest_log_step_tests.rs"]
mod steps;
