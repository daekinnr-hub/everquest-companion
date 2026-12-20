//! An alert on `buffApply` fires for a spell landing on somebody else (issue #30, Pox of
//! Bertoxxulous). The wiki writes the third-person landing `... purulent pock marks.`; the game
//! prints `... purulent pustules.`, so before the correction (`spellCorrectionsList.ts`) the line
//! was no event at all and only the landing on you could fire. The lines are the owner's log of
//! 2026-12-11 with the player's name changed. Roots and Steelskin are two of the same kind from the
//! wording sweep that followed (`spellCorrectionsWording.ts`).

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::alerts::AlertsModule;
use fold::{Defines, EqModule};
use serde_json::json;

/// The raw lines an alert on `spell` landing fired on, in order.
fn fired_on(spell: &str, lines: &[&str]) -> Vec<String> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        Some(eqlog::spelldb::shared()),
        Some("Thornvale".to_string()),
    );
    let mut alerts = AlertsModule::new();
    alerts.define(&json!([{
        "id": "landed",
        "name": "It landed",
        "enabled": true,
        "cooldownMs": 0,
        "sound": { "packId": "p", "soundId": "s" },
        "trigger": {
            "type": "event",
            "kind": "buffApply",
            "where": { "spell": spell }
        }
    }]));
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            alerts.on_event(&Event::from_json(ev.finish()).unwrap(), true);
        }
    }
    (alerts.take_fires().into_iter())
        .map(|f| f.message)
        .collect()
}

#[test]
fn pox_of_bertoxxulous_fires_on_a_target_as_it_does_on_you() {
    let fired = fired_on(
        "Pox of Bertoxxulous",
        &[
            "[Fri Dec 11 21:05:45 2026] Spectral caller begins casting Pox of Bertoxxulous.",
            "[Fri Dec 11 21:05:47 2026] Orrinth's skin erupts in purulent pustules.",
            "[Fri Dec 11 22:10:40 2026] Your skin erupts in purulent pustules.",
        ],
    );
    assert_eq!(fired.len(), 2, "{fired:?}");
    assert!(fired[0].contains("Orrinth's skin erupts"), "{fired:?}");
    assert!(fired[1].contains("Your skin erupts"), "{fired:?}");
}

#[test]
fn a_root_and_a_self_buff_fire_on_somebody_else_in_the_games_words() {
    let fired = fired_on(
        "Enveloping Roots",
        &[
            "[Wed Sep 09 21:02:52 2026] A frenzied ghoul begins casting Enveloping Roots.",
            "[Wed Sep 09 21:02:53 2026] a frenzied ghoul hit Orrinth for 112 points of magic damage by Enveloping Roots.",
            "[Wed Sep 09 21:02:53 2026] Orrinth becomes entwined in roots.",
        ],
    );
    assert_eq!(fired.len(), 1, "{fired:?}");
    assert!(fired[0].contains("Orrinth becomes entwined"), "{fired:?}");
    let fired = fired_on(
        "Steelskin",
        &[
            "[Wed Aug 12 21:40:58 2026] A wan ghoul knight begins casting Steelskin.",
            "[Wed Aug 12 21:41:03 2026] a wan ghoul knight's skin gleams like steel.",
        ],
    );
    assert_eq!(fired.len(), 1, "{fired:?}");
}
