use super::{NpcTalkModule, NPC_TALK_CAP, TEXT_CAP};
use crate::event::Event;
use crate::EqModule;
use serde_json::{json, Value};

const STAMP: &str = "[Sat Dec 05 21:06:39 2026] ";

fn feed(m: &mut NpcTalkModule, seq: i64, ts: i64, kind: &str, raw: &str) {
    let line = json!({ "kind": kind, "seq": seq, "ts": ts, "raw": format!("{STAMP}{raw}") });
    m.on_event(&Event::from_json(&line.to_string()).expect("object"), false);
}

fn say(m: &mut NpcTalkModule, seq: i64, ts: i64, words: &str) {
    feed(m, seq, ts, "unknown", &format!("You say, '{words}'"));
}

fn npc(m: &mut NpcTalkModule, seq: i64, ts: i64, name: &str, words: &str) {
    feed(m, seq, ts, "unknown", &format!("{name} says, '{words}'"));
}

fn rows(m: &NpcTalkModule) -> Value {
    m.snapshot()["state"].clone()
}

fn texts(m: &NpcTalkModule) -> Vec<String> {
    rows(m)
        .as_array()
        .expect("rows")
        .iter()
        .map(|r| r["text"].as_str().expect("text").to_string())
        .collect()
}

const BROOM: &str = "I will construct a replica of the broom of Trilon for you, but I will need the following components to make it.";
const SHOVEL: &str = "I will create a replica of the shovel of Ponz for you, but I will need the following components to make it.";

/// An NPC's line right after the player's say is filed under the NPC, with the say, the time and the zone.
#[test]
fn an_answer_is_filed_with_the_say_it_answers() {
    let mut m = NpcTalkModule::new();
    let zone = json!({ "kind": "zone", "seq": 0, "ts": 1, "raw": "z", "zone": "The Temple of Solusek Ro" });
    m.on_event(&Event::from_json(&zone.to_string()).expect("object"), false);
    say(&mut m, 1, 5_000, "I am interested in the broom");
    npc(&mut m, 2, 5_000, "Vira", BROOM);
    assert_eq!(
        rows(&m),
        json!([{ "key": "vira", "npc": "Vira", "said": "I am interested in the broom", "text": BROOM, "ts": 5_000, "zone": "The Temple of Solusek Ro" }])
    );
    assert_eq!(
        m.published_seq(),
        Some(3),
        "the cursor moves past the answer's seq"
    );
}

/// Every line in the window answers (a hand-in's three lines in one second); one after it, or with
/// no say before it, does not.
#[test]
fn only_lines_within_the_answer_window_are_filed() {
    let mut m = NpcTalkModule::new();
    npc(
        &mut m,
        1,
        1_000,
        "Vira",
        "Solusek Ro does not believe in half measures.",
    );
    say(&mut m, 2, 10_000, "I am interested in the shovel");
    npc(
        &mut m,
        3,
        10_000,
        "Vira",
        "The shovel of Ponz was crafted by the earthen master of the same name.",
    );
    npc(&mut m, 4, 13_000, "Vira", SHOVEL);
    npc(&mut m, 5, 13_001, "Vira", "Too late to answer anything.");
    assert_eq!(
        texts(&m),
        [
            "The shovel of Ponz was crafted by the earthen master of the same name.",
            SHOVEL
        ]
    );
    assert_eq!(rows(&m)[1]["said"], "I am interested in the shovel");
}

/// The same exchange again moves its row to the end with the new time; a new reply is a new row.
#[test]
fn the_same_exchange_again_moves_to_the_end() {
    let mut m = NpcTalkModule::new();
    say(&mut m, 1, 1_000, "I am interested in the broom");
    npc(&mut m, 2, 1_000, "Vira", BROOM);
    say(&mut m, 3, 2_000, "I am interested in the shovel");
    npc(&mut m, 4, 2_000, "Vira", SHOVEL);
    say(&mut m, 5, 9_000, "I am interested in the broom");
    npc(&mut m, 6, 9_000, "Vira", BROOM);
    assert_eq!(texts(&m), [SHOVEL, BROOM]);
    assert_eq!(rows(&m)[1]["ts"], 9_000);
    assert_eq!(m.published_seq(), Some(7), "a moved row announces");
}

/// A faction's stock reply, a corpse's last words and a known player's line are no answer.
#[test]
fn stock_replies_corpses_and_players_are_not_filed() {
    let mut m = NpcTalkModule::new();
    feed(&mut m, 1, 500, "unknown", "Malkil tells you, 'inc'");
    say(&mut m, 2, 1_000, "I will assist the great Xelha");
    npc(&mut m, 3, 1_000, "Xelha Nevagon", "I wonder how much I could get for the tongue of a blithering fool?  Leave before I decide to find out for myself.");
    npc(
        &mut m,
        4,
        1_000,
        "Lady Sileniu Everling",
        "Oh look, a talking lump of refuse.  How novel!",
    );
    feed(
        &mut m,
        5,
        1_000,
        "unknown",
        "Basher Dreg's corpse says, 'Curse you!'",
    );
    npc(&mut m, 6, 1_000, "Malkil", "hi there");
    assert_eq!(rows(&m), json!([]));
    assert_eq!(
        m.published_seq(),
        Some(0),
        "nothing filed, nothing announced"
    );
}

/// A row goes once its name turns out to be a player.
#[test]
fn a_row_goes_when_its_name_is_a_player() {
    let mut m = NpcTalkModule::new();
    say(&mut m, 1, 1_000, "danger");
    npc(&mut m, 2, 1_000, "Redkloud", "danger");
    npc(
        &mut m,
        3,
        1_500,
        "Voidling",
        "Your hubris risks our very reality itself.",
    );
    feed(
        &mut m,
        4,
        2_000,
        "unknown",
        "Redkloud has joined the group.",
    );
    assert_eq!(texts(&m), ["Your hubris risks our very reality itself."]);
    assert_eq!(m.published_seq(), Some(5));
}

/// The newest NPC_TALK_CAP rows are kept, and a long reply is clipped at a character boundary.
#[test]
fn rows_and_text_are_bounded() {
    let mut m = NpcTalkModule::new();
    for i in 0..=NPC_TALK_CAP {
        let n = i64::try_from(i).expect("small") * 10;
        say(&mut m, n, n, &format!("word {i}"));
        npc(&mut m, n + 1, n, "Vira", &format!("answer {i}"));
    }
    let kept_rows = texts(&m);
    assert_eq!(kept_rows.len(), NPC_TALK_CAP);
    assert_eq!(kept_rows[0], "answer 1", "the oldest fell off");
    let mut long = NpcTalkModule::new();
    say(&mut long, 1, 1_000, "story");
    npc(&mut long, 2, 1_000, "Vira", &"é".repeat(TEXT_CAP));
    let kept = texts(&long);
    assert!(kept[0].len() <= TEXT_CAP && kept[0].chars().all(|c| c == 'é'));
}

/// A rebirth clears the rows, the players and the waiting say.
#[test]
fn a_rebirth_clears_everything() {
    let mut m = NpcTalkModule::new();
    feed(&mut m, 1, 500, "unknown", "Malkil tells you, 'inc'");
    say(&mut m, 2, 1_000, "I am interested in the broom");
    npc(&mut m, 3, 1_000, "Vira", BROOM);
    say(&mut m, 4, 2_000, "hello");
    feed(&mut m, 5, 2_000, "epoch", "e");
    npc(
        &mut m,
        6,
        2_000,
        "Vira",
        "after the rebirth, answering nothing",
    );
    assert_eq!(rows(&m), json!([]));
    say(&mut m, 7, 3_000, "hi");
    npc(&mut m, 8, 3_000, "Malkil", "a name the rebirth forgot");
    assert_eq!(texts(&m), ["a name the rebirth forgot"]);
}

/// The state saved and restored serves the same rows and still answers a waiting say.
#[test]
fn a_checkpoint_round_trips() {
    let mut m = NpcTalkModule::new();
    say(&mut m, 1, 1_000, "I am interested in the broom");
    npc(&mut m, 2, 1_000, "Vira", BROOM);
    say(&mut m, 3, 2_000, "I am interested in the shovel");
    let mut saved = Vec::new();
    m.save_state(&mut saved).expect("saved");
    let mut back = NpcTalkModule::new();
    back.restore_state(&saved).expect("restored");
    assert_eq!(rows(&back), rows(&m));
    npc(&mut back, 4, 2_000, "Vira", SHOVEL);
    assert_eq!(texts(&back), [BROOM, SHOVEL]);
}

/// An emote run into the reply is the NPC's answer, filed under its name (owner's log, North Freeport,
/// Tue Dec 08 20:00:29 2026: the Shaman Epic's `You can buy booze.` talk step).
#[test]
fn an_emote_reply_is_filed_under_its_npc() {
    let mut m = NpcTalkModule::new();
    say(&mut m, 1, 5_000, "You can buy booze.");
    feed(
        &mut m,
        2,
        5_500,
        "unknown",
        "Bondl Felligan suddenly becomes completely sober and says, 'Very well, shaman, please come with me.'",
    );
    let r = &rows(&m)[0];
    assert_eq!(r["npc"], "Bondl Felligan");
    assert_eq!(r["key"], "bondl felligan");
    assert_eq!(r["said"], "You can buy booze.");
    assert_eq!(r["text"], "Very well, shaman, please come with me.");
}
