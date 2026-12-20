//! A loot the Loot window's Auto-collect filed straight into the Collections book (parse/world.rs
//! `loot_stored`, disposition `collection`). The lines are the owner's log of 2026-12-08
//! (eqlog_Drywrought_oggok.txt), verbatim: no trailing period, `a`/`an`, a ` +N` tier, and a Reward
//! Chest with no `corpse`.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};

fn parse_one(p: &Parser, raw: &str) -> String {
    let mut ev = Ev::new();
    assert!(p.parse_event(raw, 0, &mut ev), "line was not timestamped");
    ev.finish().to_string()
}

fn bare() -> Parser {
    Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    )
}

#[test]
fn an_auto_collected_loot_is_a_loot_with_the_collection_disposition() {
    let p = bare();
    let cases = [
        (
            "[Tue Dec 08 17:05:23 2026] You looted a Deepwater Bracer from frenzied pox scarab's corpse and stored it in your collections",
            r#""item":"Deepwater Bracer","source":"frenzied pox scarab","disposition":"collection"}"#,
        ),
        (
            "[Tue Dec 08 17:32:25 2026] You looted a Singing Steel Vambraces from froglok repairer's corpse and stored it in your collections",
            r#""item":"Singing Steel Vambraces","source":"froglok repairer","disposition":"collection"}"#,
        ),
        (
            "[Tue Dec 08 17:50:09 2026] You looted a Coif of Wrath from Reward Chest and stored it in your collections",
            r#""item":"Coif of Wrath","source":"Reward Chest","disposition":"collection"}"#,
        ),
        (
            "[Tue Dec 08 17:50:10 2026] You looted an Elder Spiritist's Bracer +1 from Reward Chest and stored it in your collections",
            r#""item":"Elder Spiritist's Bracer +1","source":"Reward Chest","disposition":"collection"}"#,
        ),
        (
            "[Tue Dec 08 17:27:54 2026] You looted a Jaundiced Bone Helm from an Iksar necromancer's corpse and stored it in your collections",
            r#""item":"Jaundiced Bone Helm","source":"an Iksar necromancer","disposition":"collection"}"#,
        ),
    ];
    for (line, tail) in cases {
        let out = parse_one(&p, line);
        assert!(out.starts_with(r#"{"kind":"loot""#), "{out}");
        assert!(out.ends_with(tail), "{out}");
    }
}

/// The sibling stored forms keep their own dispositions, and a period at the end is taken too.
#[test]
fn the_sibling_stored_forms_are_unchanged() {
    let p = bare();
    let out = parse_one(
        &p,
        "[Wed Aug 19 16:21:47 2026] You looted a Crystallized Sulfur from Reward Chest and stored it in your tradeskill depot",
    );
    assert!(out.ends_with(r#""disposition":"depot"}"#), "{out}");
    let out = parse_one(
        &p,
        "[Wed Aug 19 16:21:47 2026] You looted a Dragon Scale from a drake's corpse and stored it in your Dragon Hoard",
    );
    assert!(out.ends_with(r#""disposition":"hoard"}"#), "{out}");
    let out = parse_one(
        &p,
        "[Tue Dec 08 17:05:23 2026] You looted a Deepwater Bracer from frenzied pox scarab's corpse and stored it in your collections.",
    );
    assert!(out.ends_with(r#""disposition":"collection"}"#), "{out}");
}

/// Another player's line, or a chat line quoting one, is not this character's loot.
#[test]
fn only_the_characters_own_line_is_a_loot() {
    let p = bare();
    let out = parse_one(
        &p,
        "[Tue Dec 08 17:05:23 2026] Soandso tells the guild, 'You looted a Deepwater Bracer from frenzied pox scarab's corpse and stored it in your collections'",
    );
    assert!(!out.contains(r#""disposition":"collection""#), "{out}");
}

/// Auto-collect into a piece the book already holds: `merged it in your collections to create` the
/// next tier (the owner's log of 2026-12-08, verbatim). The source is the corpse, the disposition
/// `collection`, and `created` names the book's copy; `loot_combine` never takes it.
#[test]
fn a_merge_into_the_book_is_a_collection_loot_with_the_tier_created() {
    let p = bare();
    let cases = [
        (
            "[Tue Dec 08 21:42:00 2026] You looted a Jaundiced Bone Vambraces from a necrosis scarab's corpse and merged it in your collections to create a Jaundiced Bone Vambraces +1",
            r#""item":"Jaundiced Bone Vambraces","source":"a necrosis scarab","disposition":"collection","created":"Jaundiced Bone Vambraces +1"}"#,
        ),
        (
            "[Tue Dec 08 22:19:01 2026] You looted a Deepwater Bracer from frenzied pox scarab's corpse and merged it in your collections to create a Deepwater Bracer +1",
            r#""item":"Deepwater Bracer","source":"frenzied pox scarab","disposition":"collection","created":"Deepwater Bracer +1"}"#,
        ),
        (
            "[Tue Dec 08 22:25:37 2026] You looted a Jaundiced Bone Vambraces +1 from a necrosis scarab's corpse and merged it in your collections to create a Jaundiced Bone Vambraces +2",
            r#""item":"Jaundiced Bone Vambraces +1","source":"a necrosis scarab","disposition":"collection","created":"Jaundiced Bone Vambraces +2"}"#,
        ),
        (
            "[Tue Dec 08 22:32:18 2026] You looted a Tolan's Darkwood Vambraces from blood of chottal's corpse and merged it in your collections to create a Tolan's Darkwood Vambraces +1",
            r#""item":"Tolan's Darkwood Vambraces","source":"blood of chottal","disposition":"collection","created":"Tolan's Darkwood Vambraces +1"}"#,
        ),
    ];
    for (line, tail) in cases {
        let out = parse_one(&p, line);
        assert!(out.starts_with(r#"{"kind":"loot""#), "{out}");
        assert!(out.ends_with(tail), "{out}");
    }
}
