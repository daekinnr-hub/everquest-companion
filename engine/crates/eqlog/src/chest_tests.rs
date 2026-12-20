//! The Kunark raid chest's loot line, split from lib.rs's tests for the file-size ceiling.

use super::*;
use crate::event::Ev;

fn parse_one(p: &Parser, raw: &str) -> String {
    let mut ev = Ev::new();
    assert!(p.parse_event(raw, 0, &mut ev), "line was not timestamped");
    ev.finish().to_string()
}

fn bare() -> Parser {
    Parser::new(
        Clock::new(crate::Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Primitive".to_string()),
    )
}

/// The Kunark raid chest (owner's log, 2026-12-09 19:28 on): `from Chest .`, a space before the
/// period. The item must come out bare, or every raid-chest loot reads as an unknown item.
#[test]
fn the_raid_chest_loot_line_takes_the_chest_out_of_the_item_name() {
    let p = bare();
    for (line, want) in [
        (
            "[Wed Dec 09 21:02:09 2026] --You have looted a Shield of the Red Dragon +1 from Chest .--",
            r#""item":"Shield of the Red Dragon +1","source":"Chest"}"#,
        ),
        (
            "[Wed Dec 09 21:02:10 2026] --You have looted 2 Spell: Banishment from Chest .--",
            r#""item":"Spell: Banishment","source":"Chest","count":2}"#,
        ),
        (
            "[Wed Dec 09 21:02:11 2026] --You have looted a Spell: Greater Vocaration: Water from Chest .--",
            r#""item":"Spell: Greater Vocaration: Water","source":"Chest"}"#,
        ),
        (
            "[Wed Dec 09 21:02:37 2026] --You have looted a Torn, Burnt Book from Chest .--",
            r#""item":"Torn, Burnt Book","source":"Chest"}"#,
        ),
        (
            "[Wed Dec 09 21:04:06 2026] --You have looted a Selo`s Drums of the March +1 from Chest .--",
            r#""item":"Selo`s Drums of the March +1","source":"Chest"}"#,
        ),
        (
            "[Wed Dec 09 21:04:07 2026] --You have looted an Orb of Tishan from Chest .--",
            r#""item":"Orb of Tishan","source":"Chest"}"#,
        ),
    ] {
        let out = parse_one(&p, line);
        assert!(out.contains(want), "{line}\n{out}");
    }
    // The currency form of the same chest (two spaces before `and`) names it too.
    let out = parse_one(
        &p,
        "[Wed Dec 09 21:01:35 2026] You looted a Mote of Infinitesimal Potential from Chest  and stored it in your currency",
    );
    assert!(
        out.contains(
            r#""item":"Mote of Infinitesimal Potential","source":"Chest","disposition":"currency""#
        ),
        "{out}"
    );
    // An item's own trailing period still parses, chest or not.
    let out = parse_one(
        &p,
        "[Wed Aug 19 16:21:47 2026] --You have looted a Bone Chips from a rat's corpse .--",
    );
    assert!(
        out.contains(r#""item":"Bone Chips","source":"a rat""#),
        "{out}"
    );
}
