//! A raid boss that LEAVES when it is beaten: the log prints no `has been slain` line and no experience
//! line for it, so [`super::kills`] files the kill from the boss's own parting shout.
//!
//! Venril Sathir in Veeshan's Peak (the owner's log, 2026-12-11 00:34:26 and 2026-12-12 00:28:17): the
//! shout below, twelve seconds of fight, then a chest with his loot; no death line either time, and the
//! game's achievement list has him done. The zone is part of the rule: the shout names no place, and the
//! wiki has another Venril Sathir in Karnor's Castle.

/// `(who, the shout's first and last words, the zone)`.
const LEAVING: [(&str, &str, &str, &str); 1] = [(
    "Venril Sathir",
    "ENOUGH!  While this fight",
    "I believe it's time I take my leave.'",
    "Veeshan's Peak",
)];

/// The boss whose parting shout `text` is, when `zone` (the last zone line's name) is the one it leaves.
pub(super) fn leaving_boss(text: &str, zone: &str) -> Option<&'static str> {
    LEAVING
        .iter()
        .find(|(who, first, last, place)| {
            text.ends_with(last)
                && zone.starts_with(place)
                && text
                    .strip_prefix(who)
                    .and_then(|r| r.strip_prefix(" shouts, '"))
                    .is_some_and(|said| said.starts_with(first))
        })
        .map(|(who, ..)| *who)
}

#[cfg(test)]
mod tests {
    use super::super::kills::KillsModule;
    use super::leaving_boss;
    use crate::event::Event;
    use crate::EqModule;
    use serde_json::{json, Value};

    const SHOUT: &str = "Venril Sathir shouts, 'ENOUGH!  While this fight, and indeed this whole expedition, has been most elucidating, I believe it's time I take my leave.'";

    fn fold(zone: &str, text: &str) -> Value {
        let mut m = KillsModule::new();
        for line in [
            json!({ "kind": "zone", "seq": 1, "ts": 1_000, "raw": "z", "zone": zone }),
            json!({ "kind": "unknown", "seq": 2, "ts": 2_000, "raw": format!("[Sat Dec 12 00:28:17 2026] {text}") }),
        ] {
            m.on_event(&Event::from_json(&line.to_string()).expect("object"), false);
        }
        m.snapshot()["state"]["mobs"].clone()
    }

    #[test]
    fn the_parting_shout_is_a_credited_kill_at_the_instance_tier() {
        let mobs = fold("Veeshan's Peak - Group 1 (Awakened)", SHOUT);
        let vs = &mobs["venril sathir"];
        assert_eq!(vs["display"], "Venril Sathir");
        assert_eq!(vs["tiers"]["1"], json!({ "count": 1, "firstTs": 2_000, "lastTs": 2_000, "credited": 1, "lastCreditedTs": 2_000 }));
    }

    #[test]
    fn another_zone_another_speaker_or_other_words_file_nothing() {
        assert_eq!(fold("Karnor's Castle - Group", SHOUT), json!({}));
        let peak = "Veeshan's Peak - Group";
        assert_eq!(leaving_boss(SHOUT, peak), Some("Venril Sathir"));
        for text in [
            "Rykkerr shouts, 'ENOUGH!  While this fight is on, I believe it's time I take my leave.'",
            "Rykkerr tells General:1, 'Venril Sathir shouts, 'ENOUGH!  While this fight ... I believe it's time I take my leave.'",
            "Venril Sathir shouts, 'INTRUDERS!'",
        ] {
            assert_eq!(leaving_boss(text, peak), None, "{text}");
        }
    }
}
