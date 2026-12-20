//! Pet buff timers with several summoned pets (issue #29). From Rulers of Kunark's launch a claim
//! (`<pet> told you, 'Attacking <mob> Master.'`) retires nothing until you would hold more pets than
//! you are allowed: the meter's rule (`combat/petcap.rs`), read here for the buff rows. Before it,
//! sending the second pet in dropped every buff on the first.
//!
//! Every player name is invented; the pet names come from the game's own pet-name table.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::buffs::{shared_core, BuffsModule};
use fold::spell_facts::SpellFacts;
use fold::EqModule;

const LAUNCHED: &str = "Sat Dec 12";
const BEFORE: &str = "Sat Dec 05";

/// Fold `body` from noon of `day`, one line a second, and answer the live rows as
/// `<spell> · <who>`, sorted, with the expiries announced on the way.
fn fold(day: &str, body: &[String]) -> (Vec<String>, Vec<String>) {
    let facts = SpellFacts::project(&eqlog::spelldb::shared());
    let mut buffs = BuffsModule::new(facts.clone(), shared_core(facts));
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        Some(eqlog::spelldb::shared()),
        Some("Thornvale".to_string()),
    );
    let mut expired = Vec::new();
    for (i, text) in body.iter().enumerate() {
        let raw = format!("[{day} 12:{:02}:{:02} 2026] {text}", i / 60, i % 60);
        let mut ev = Ev::new();
        assert!(parser.parse_event(&raw, i as i64, &mut ev), "{raw}");
        buffs.on_event(&Event::from_json(ev.finish()).unwrap(), false);
        expired.extend(buffs.take_derived().iter().map(|e| {
            let (spell, who) = (e.str("spell"), e.str("target"));
            format!("{} · {}", spell.unwrap_or("?"), who.unwrap_or("?"))
        }));
    }
    let mut rows: Vec<String> = (buffs.active_buffs().iter())
        .map(|b| format!("{} · {}", b.spell, b.target.as_deref().unwrap_or("you")))
        .collect();
    rows.sort();
    (rows, expired)
}

fn rows(day: &str, body: &[String]) -> Vec<String> {
    fold(day, body).0
}

/// You cast Spirit of the Puma and it lands on `pet`.
fn puma(pet: &str) -> [String; 2] {
    [
        "You begin casting Spirit of the Puma X.".to_string(),
        format!("{pet} growls with the spirit of the puma."),
    ]
}

/// You cast Avatar and it lands on `pet`.
fn avatar(pet: &str) -> [String; 2] {
    [
        "You begin casting Avatar.".to_string(),
        format!("{pet} has been infused with the power of an Avatar."),
    ]
}

fn attack(pet: &str) -> String {
    format!("{pet} told you, 'Attacking a gnoll Master.'")
}

/// The reporter's screenshots: two pets buffed, then both sent in.
fn buffed_then_sent_in() -> Vec<String> {
    let mut body = Vec::new();
    body.extend(puma("Vaner"));
    body.extend(puma("Genann"));
    body.extend(avatar("Vaner"));
    body.extend([attack("Vaner"), attack("Genann")]);
    body
}

#[test]
fn sending_the_second_pet_in_keeps_the_first_ones_buffs() {
    let all = [
        "Avatar · Vaner",
        "Spirit of the Puma · Genann",
        "Spirit of the Puma · Vaner",
    ];
    let mut body = buffed_then_sent_in();
    assert_eq!(rows(LAUNCHED, &body), all);
    // …and it stays so however often the two answer.
    body.extend([attack("Vaner"), attack("Genann"), attack("Vaner")]);
    assert_eq!(rows(LAUNCHED, &body), all);
}

/// Before launch you had one summoned pet, and the next one's claim is the only word that it went.
#[test]
fn before_launch_the_next_pets_claim_still_ends_the_first_ones_buffs() {
    assert_eq!(
        rows(BEFORE, &buffed_then_sent_in()),
        ["Spirit of the Puma · Genann"]
    );
}

/// Past your allowance the pet seen least lately goes, and a swing is being seen.
#[test]
fn a_pet_past_your_allowance_takes_the_one_seen_least_lately() {
    let mut body =
        vec!["You cannot have more pets: you have 2, and Bifurcation allows 2.".to_string()];
    body.extend(buffed_then_sent_in());
    body.push("Vaner hits a gnoll for 42 points of damage.".to_string());
    body.push(attack("Jaber"));
    assert_eq!(
        rows(LAUNCHED, &body),
        ["Avatar · Vaner", "Spirit of the Puma · Vaner"]
    );
    // An invocation change may have changed the allowance: the date's three again.
    body.truncate(body.len() - 1);
    body.push("You begin reciting the recovery invocation.".to_string());
    body.push(attack("Jaber"));
    assert_eq!(rows(LAUNCHED, &body).len(), 3);
}

fn summon(spell: &str) -> String {
    format!("You begin casting {spell}.")
}

/// The game keeps one pet per spell, so a pet made by a summon you cast again is gone (the owner's
/// log, 2026-12-08 15:31:51: `Frenzied Spirit X` again, and no line for the old pet).
#[test]
fn casting_the_same_summon_again_ends_the_old_pets_buffs() {
    let warder = "Thornvale`s warder";
    let mut body = vec![summon("Frenzied Spirit X"), attack("Gobtik")];
    body.extend(puma("Gobtik"));
    body.extend([summon("Spirit of Omakin IV"), attack(warder)]);
    body.extend(puma(warder));
    assert_eq!(rows(LAUNCHED, &body).len(), 2);
    body.extend([summon("Frenzied Spirit X"), attack("Jibtik")]);
    assert_eq!(
        rows(LAUNCHED, &body),
        ["Spirit of the Puma · Thornvale`s warder"]
    );
}

/// Two summons cast before either pet speaks name neither, and a summon the game refused made no
/// pet: neither ends anyone's buffs.
#[test]
fn a_summon_that_proves_nothing_ends_nothing() {
    let both = ["Spirit of the Puma · Genann", "Spirit of the Puma · Vaner"];
    let mut body = vec![summon("Frenzied Spirit X"), summon("Spirit of Omakin IV")];
    body.extend([puma("Vaner"), puma("Genann")].concat());
    body.extend([attack("Vaner"), attack("Genann")]);
    assert_eq!(rows(LAUNCHED, &body), both);

    let mut body = vec![summon("Frenzied Spirit X"), attack("Vaner")];
    body.extend(puma("Vaner"));
    body.extend([
        summon("Frenzied Spirit X"),
        "You already have an active pet from that spell.".to_string(),
    ]);
    body.extend(puma("Genann"));
    body.push(attack("Genann"));
    assert_eq!(rows(LAUNCHED, &body), both);
}

/// One pet's death ends that pet's buffs and no other's.
#[test]
fn one_pets_death_ends_its_own_buffs_only() {
    let mut body = buffed_then_sent_in();
    body.push("Vaner has been slain by a gnoll!".to_string());
    assert_eq!(rows(LAUNCHED, &body), ["Spirit of the Puma · Genann"]);
}

/// `Your pet's <X> spell has worn off.` names no pet: it ends the copy that landed first among your
/// pets holding that spell, the rule every unnamed wear-off follows.
#[test]
fn an_unnamed_pet_wear_off_ends_the_pet_that_holds_the_spell() {
    let worn = |spell: &str| format!("Your pet's {spell} spell has worn off.");
    let mut body = buffed_then_sent_in();
    body.push(worn("Avatar"));
    let (live, expired) = fold(LAUNCHED, &body);
    assert_eq!(
        live,
        ["Spirit of the Puma · Genann", "Spirit of the Puma · Vaner"]
    );
    assert_eq!(expired, ["Avatar · Vaner"]);
    body.push(worn("Spirit of the Puma"));
    let (live, expired) = fold(LAUNCHED, &body);
    assert_eq!(live, ["Spirit of the Puma · Genann"]);
    assert_eq!(expired[1], "Spirit of the Puma · Vaner");
    // Landed first decides, not claimed first.
    let mut body: Vec<String> = [puma("Genann"), puma("Vaner")].concat();
    body.extend([
        attack("Vaner"),
        attack("Genann"),
        worn("Spirit of the Puma"),
    ]);
    assert_eq!(rows(LAUNCHED, &body), ["Spirit of the Puma · Vaner"]);
}

/// The allowance is for summoned pets; the one charmed pet stands beside them, as on the meter.
#[test]
fn a_charmed_pet_and_summoned_ones_keep_their_buffs_together() {
    let mut body = vec![
        "You begin casting Charm.".to_string(),
        "a gnoll pup has been charmed.".to_string(),
    ];
    body.extend(puma("a gnoll pup"));
    body.extend(puma("Vaner"));
    body.extend([attack("Vaner"), attack("a gnoll pup")]);
    assert_eq!(
        rows(LAUNCHED, &body),
        [
            "Spirit of the Puma · Vaner",
            "Spirit of the Puma · a gnoll pup"
        ]
    );
}

/// A summon that fizzled or was interrupted made no pet, so it waits for no claim: the next claim is
/// read as if it had never been cast.
#[test]
fn a_fizzled_or_interrupted_summon_waits_for_no_claim() {
    for failed in [
        "Your Frenzied Spirit X spell is interrupted.",
        "Your Frenzied Spirit X spell fizzles!",
    ] {
        let mut body = vec![summon("Frenzied Spirit X"), attack("Gobtik")];
        body.extend(puma("Gobtik"));
        body.extend(puma("Genann"));
        // The recast fails, then a pet that was already out (no cast of its own) answers.
        body.extend([
            summon("Frenzied Spirit X"),
            failed.to_string(),
            attack("Genann"),
        ]);
        assert_eq!(
            rows(LAUNCHED, &body),
            ["Spirit of the Puma · Genann", "Spirit of the Puma · Gobtik"],
            "{failed}"
        );
    }
    // A failed summon of another spell leaves the one that landed as the one waiting.
    let mut body = vec![
        summon("Spirit of Omakin IV"),
        "Your Spirit of Omakin IV spell is interrupted.".to_string(),
        summon("Frenzied Spirit X"),
        attack("Gobtik"),
    ];
    body.extend(puma("Gobtik"));
    body.extend([summon("Frenzied Spirit X"), attack("Jibtik")]);
    assert_eq!(
        rows(LAUNCHED, &body),
        Vec::<String>::new(),
        "Gobtik was Frenzied Spirit's pet"
    );
}

/// A warder is named after its owner, so the one a re-cast summon makes has the old one's name: it is
/// a new pet all the same, with none of the old one's buffs, and the cast is answered.
#[test]
fn a_resummoned_pet_of_the_same_name_is_a_new_pet() {
    let warder = "Thornvale`s warder";
    let mut body = vec![summon("Frenzied Spirit X"), attack("Gobtik")];
    body.extend(puma("Gobtik"));
    body.extend([summon("Spirit of Omakin IV"), attack(warder)]);
    body.extend(puma(warder));
    body.extend([summon("Spirit of Omakin IV"), attack(warder)]);
    assert_eq!(rows(LAUNCHED, &body), ["Spirit of the Puma · Gobtik"]);
    // The re-summon was answered: a later pet with no cast of its own ends nobody.
    body.extend(puma(warder));
    body.extend(puma("Genann"));
    body.push(attack("Genann"));
    assert_eq!(
        rows(LAUNCHED, &body),
        [
            "Spirit of the Puma · Genann",
            "Spirit of the Puma · Gobtik",
            "Spirit of the Puma · Thornvale`s warder"
        ]
    );
    // Without a re-cast, the warder answering again is the same pet with its buffs.
    body.push(attack(warder));
    assert_eq!(rows(LAUNCHED, &body).len(), 3);
}
