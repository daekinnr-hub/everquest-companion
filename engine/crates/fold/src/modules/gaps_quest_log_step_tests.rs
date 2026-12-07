//! The quest log's steps: a hand-in's items and factions, keyword steps, chains, zone changes, visits
//! and checkpoints, on the parent test file's helpers (split out for the factoring bar, 2026-12-06).

use super::*;

#[test]
fn a_hand_in_step_gets_its_items_factions_experience_and_the_next_quest() {
    let mut q = QuestLogs::default();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'Something Fishy'."),
            (60, "OFFER:Defiled Fish Scales|Nikko Canti"),
            (61, "GIVEN:Defiled Fish Scales"),
            (61, "Your task 'Something Fishy' has been updated."),
            (
                61,
                "Your faction standing with Nerius Trade Association has been adjusted by 10.",
            ),
            (61, "You gain experience!"),
            (61, "You have been assigned the task 'Alchemical Solution'."),
            // A refused hand-in is no hand-in: Dorian hands the Imp Blood back.
            (290, "OFFER:Imp Blood|Ty`Klerr"),
            (
                291,
                "Ty`Klerr says, 'I have no need for this, Testplayer. You can have it back.'",
            ),
            // Two lines of one task in a second are one step.
            (300, "OFFER:Imp Blood|Dorian G`Wyn"),
            (302, "OFFER:Putrid Bile|Dorian G`Wyn"),
            (303, "Your task 'Alchemical Solution' has been updated."),
            (
                303,
                "Dorian G`Wyn says, 'Ahh, excellent! I've got a plan that I think will work.'",
            ),
            (303, "Your task 'Alchemical Solution' has been updated."),
            // Assigned again: a re-run, not logged twice.
            (900, "You have been assigned the task 'Something Fishy'."),
        ],
    );
    let fishy = q.served(&quest_key("Something Fishy")).unwrap();
    let last = &fishy["steps"][1];
    assert_eq!(last["npc"], json!("Nikko Canti"));
    assert_eq!(last["offered"], json!(["Defiled Fish Scales"]));
    assert_eq!(last["given"], json!(["Defiled Fish Scales"]));
    assert_eq!(
        last["factions"][0]["faction"],
        json!("Nerius Trade Association")
    );
    assert_eq!(last["experience"], json!(true));
    assert_eq!(last["next"], json!("Alchemical Solution"));
    assert_eq!(fishy["reruns"], json!(1));
    assert_eq!(fishy["steps"].as_array().unwrap().len(), 2);
    // Assigned in the second of Something Fishy's hand-in: chained from it, with no giver or start
    // zone of its own; Nikko's talk and the hand-in stay on Something Fishy's step.
    let alch = q.served(&quest_key("Alchemical Solution")).unwrap();
    assert_eq!(alch["chainedFrom"], json!("Something Fishy"));
    assert!(alch["giver"].is_null() && alch["zone"].is_null(), "{alch}");
    assert!(alch["steps"][0].get("offered").is_none() && alch["steps"][0].get("talk").is_none());
    assert_eq!(
        alch["steps"][1]["offered"],
        json!(["Imp Blood", "Putrid Bile"])
    );
    assert_eq!(
        alch["steps"][1]["lines"],
        json!(2),
        "two task lines in one second are one step of two lines"
    );
    assert_eq!(alch["steps"].as_array().unwrap().len(), 2);
    assert_eq!(alch["npcs"], json!(["Dorian G`Wyn"]));
}

#[test]
fn a_keyword_step_is_the_npc_that_spoke_or_the_one_that_answers() {
    let mut q = QuestLogs::default();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'What`s going on here?'."),
            (90, "You say, 'barriers'"),
            (90, "The Great Zultor says, 'Firstly, the Clockwork Council of Ak'Anon must throw open the doors of the tinkering art.'"),
            (91, "You say, 'timeline'"),
            (91, "Your task 'What`s going on here?' has been updated."),
            (300, "You say, 'dorian'"),
            (300, "Blergagh says, 'Dorian our best customer. Buys many plants. Dunno why, but does not [smell] like other human.'"),
            (302, "You say, 'smell'"),
            (302, "Your task 'What`s going on here?' has been updated."),
            (303, "Blergagh says, 'Ya know, rat smell like rat.'"),
        ],
    );
    let v = q.served(&quest_key("What's going on here?")).unwrap();
    assert_eq!(v["steps"][1]["npc"], json!("The Great Zultor"));
    assert_eq!(v["steps"][2]["npc"], json!("Blergagh"));
    let talk: Vec<String> = v["steps"][2]["talk"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["text"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(talk.first().map(String::as_str), Some("dorian"));
    assert_eq!(
        talk.last().map(String::as_str),
        Some("Ya know, rat smell like rat.")
    );
}

/// 2026-10-22 23:50:22, the owner's log in this order: the petition's hand-in updates Call for Aid,
/// pays faction and experience, assigns Unfortunate news, then Lord Lyfyx answers. All of it is Call
/// for Aid's last step; Unfortunate news is chained from it, with no giver or start zone of its own.
#[test]
fn a_task_assigned_by_another_quests_hand_in_is_chained_from_it() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'Call for Aid'."),
            (100, "ZONE:The Temple of Solusek Ro"),
            (100, "You say, 'Hail, Lord Lyfyx of Burwood'"),
            (208, "OFFER:Solusek Petition|Lord Lyfyx of Burwood"),
            (220, "GIVEN:Ordination of Might"),
            (220, "Your task 'Call for Aid' has been updated."),
            (
                220,
                "Your faction standing with Nerius Trade Association has been adjusted by 150.",
            ),
            (220, "You gain experience!"),
            (220, "You have been assigned the task 'Unfortunate news'."),
            (
                220,
                "Lord Lyfyx of Burwood says, 'A petition for aid against some unknown evil?'",
            ),
            (220, "TRADE:Lord Lyfyx of Burwood"),
        ],
    );
    let aid = q.served(&quest_key("Call for Aid")).unwrap();
    let last = &aid["steps"][1];
    assert_eq!(last["next"], json!("Unfortunate news"));
    assert_eq!(last["experience"], json!(true));
    assert_eq!(
        last["factions"][0]["faction"],
        json!("Nerius Trade Association")
    );
    let talk: Vec<_> = last["talk"].as_array().unwrap().iter().map(said).collect();
    assert_eq!(
        talk.last(),
        Some(&(
            "Lord Lyfyx of Burwood",
            "A petition for aid against some unknown evil?"
        ))
    );
    let news = q.served(&quest_key("Unfortunate news")).unwrap();
    assert_eq!(news["chainedFrom"], json!("Call for Aid"));
    assert!(news["giver"].is_null() && news["zone"].is_null(), "{news}");
    let first = &news["steps"][0];
    assert!(
        first.get("npc").is_none() && first.get("talk").is_none() && first.get("given").is_none(),
        "{first}"
    );
}

#[test]
fn a_zone_change_ends_an_open_trade() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "You have been assigned the task 'Call for Aid'."),
            (10, "OFFER:Plea to Freeport|Sir Mollin"),
            (20, "ZONE:North Freeport"),
            (40, "You say, 'Hail, Guard Jup'"),
            (41, "Guard Jup says, 'Move along.'"),
            (42, "Your task 'Call for Aid' has been updated."),
        ],
    );
    let step = &q.served(&quest_key("Call for Aid")).unwrap()["steps"][1];
    assert!(step.get("offered").is_none(), "{step}");
    assert_eq!(step["npc"], json!("Guard Jup"));
}

/// The EverQuest Legends Tutorial, 2026-10-23 (owner: "i need to be able to force a quest
/// association"): Doug gives errands with no task line at all. His visit is served whole, once, the
/// player's name written Soandso; chat on a channel and a player's say never join it.
#[test]
fn a_visit_no_task_line_claims_is_served_for_the_player_to_name() {
    let mut q = played();
    let hello = "Hail and well met, Testplayer. If you'd like to help me with a couple of errands, [let's talk].";
    let errand =
        "Let's stretch out those legs a bit. Go talk to my old man in the cave to the south.";
    feed(
        &mut q,
        &[
            (0, "ZONE:EverQuest Legends Tutorial"),
            (0, "You say, 'Hail, Doug'"),
            (0, &format!("Doug says, '{hello}'")),
            (
                2,
                "Steelriver tells General:2, 'i dont want to be a cleric'",
            ),
            (50, "You say, 'Hail, Doug'"),
            (50, &format!("Doug says, '{hello}'")),
            (57, "You say, 'let's talk'"),
            (58, &format!("Doug says, '{errand}'")),
            (60, "Bacon says, 'hi all'"),
        ],
    );
    let talks = q.served_talks();
    assert_eq!(talks.len(), 1, "one visit: the second hail is inside it");
    let v = serde_json::to_value(talks[0]).unwrap();
    assert_eq!(v["npc"], "Doug");
    assert_eq!(v["zone"], "EverQuest Legends Tutorial");
    assert_eq!(v["id"], format!("Doug@{}", at(0)));
    let lines: Vec<(&str, &str)> = v["talk"].as_array().unwrap().iter().map(said).collect();
    assert_eq!(
        lines,
        vec![
            ("You", "Hail, Doug"),
            ("Doug", "Hail and well met, Soandso. If you'd like to help me with a couple of errands, [let's talk]."),
            ("You", "let's talk"),
            ("Doug", errand),
        ]
    );
}

/// A visit a task step falls in is that quest's already; a zone change ends a visit, so the next hail
/// opens another.
#[test]
fn a_visit_with_a_task_step_in_it_is_claimed_and_a_zone_change_ends_one() {
    let mut q = played();
    feed(
        &mut q,
        &[
            (0, "You say, 'Hail, Nikko Canti'"),
            (
                0,
                "Nikko Canti says, 'Would you be willing to [help] me restock my catch?'",
            ),
            (3, "You say, 'help'"),
            (4, "You have been assigned the task 'Something Fishy'."),
            (4, "Nikko Canti says, 'That's so kind of you!'"),
            (30, "ZONE:Nektulos Forest"),
            (40, "You say, 'Hail, a Nektulos ranger'"),
            (40, "a Nektulos ranger says, 'Well met.'"),
            (50, "ZONE:Lake Nerius"),
            (60, "You say, 'Hail, a Nektulos ranger'"),
        ],
    );
    let ids: Vec<String> = q
        .served_talks()
        .iter()
        .map(|e| {
            serde_json::to_value(e).unwrap()["id"]
                .as_str()
                .unwrap_or("")
                .to_string()
        })
        .collect();
    assert_eq!(
        ids,
        vec![
            format!("a Nektulos ranger@{}", at(40)),
            format!("a Nektulos ranger@{}", at(60))
        ]
    );
}

/// A fold checkpoint cut between two task lines of one second (three items handed in print three
/// lines): the restored step keeps its count of one, so the second line makes it two, as in a full
/// read. `lines` is left out of the published row at one, and was left out of the checkpoint too.
#[test]
fn a_checkpoint_between_two_task_lines_of_one_second_keeps_the_steps_line_count() {
    let head: &[(i64, &str)] = &[
        (0, "You have been assigned the task 'Alchemical Solution'."),
        (300, "OFFER:Imp Blood|Dorian G`Wyn"),
        (303, "Your task 'Alchemical Solution' has been updated."),
    ];
    let rest: &[(i64, &str)] = &[(303, "Your task 'Alchemical Solution' has been updated.")];
    let mut whole = QuestLogs::default();
    feed(&mut whole, head);
    feed(&mut whole, rest);
    let mut cut = QuestLogs::default();
    feed(&mut cut, head);
    let mut saved = Vec::new();
    crate::persist::to_writer(&mut saved, &cut).expect("a checkpoint");
    let mut resumed: QuestLogs = serde_json::from_slice(&saved).expect("the checkpoint reads back");
    feed(&mut resumed, rest);
    let key = quest_key("Alchemical Solution");
    let full = whole.served(&key).expect("the quest");
    assert_eq!(full["steps"][1]["lines"], json!(2), "{full}");
    assert_eq!(resumed.served(&key).expect("the quest"), full);
}
