//! A raid target that is a PACK: the game's list names the group, the log names only its members, so
//! [`super::kills`] files one kill of the group when the last of its members falls.
//!
//! Drolvarg Looters in Veeshan's Peak (the owner's log, 2026-12-13 00:52:47 to 00:53:46): five named
//! drolvargs fight together (a Mender, a Brute, a Tracker, a Shocktrooper, a Scoundrel, two with a
//! `... pet`), each dies to a groupmate between 00:53:06 and 00:53:33, a chest is looted, and the
//! game's `Conqueror of Veeshan's Peak` completes 13 seconds later with the Looters as its seventh
//! name. No line names "Drolvarg Looters". Three of the five names also die beside Commander
//! Grimsnarl every run (00:40:39 to 00:41:20 the same night), so a member alone proves nothing: the
//! pack is filed only once ALL its members have died in its zone inside [`PACK_WINDOW_MS`].

use serde::{Deserialize, Serialize};

/// `(the target, its members as the death lines spell them, the zone)`.
const PACKS: [(&str, &[&str], &str); 1] = [(
    "Drolvarg Looters",
    &[
        "Drolvarg Mender",
        "Drolvarg Brute",
        "Drolvarg Tracker",
        "Drolvarg Shocktrooper",
        "Drolvarg Scoundrel",
    ],
    "Veeshan's Peak",
)];

/// How far apart a pack's first and last deaths may be. The one fight logged took 27 seconds from
/// the first member's death to the last; ten minutes is a bound on a memory (a wipe and a second
/// pull), not a measurement, and keeps Grimsnarl's adds of an earlier pull from standing in.
const PACK_WINDOW_MS: i64 = 10 * 60 * 1000;

/// One member's last counted death.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Fallen {
    pack: usize,
    member: usize,
    ts: i64,
    credited: bool,
}

/// The members fallen so far, per pack, until the pack is complete.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct PackDeaths {
    fallen: Vec<Fallen>,
}

impl PackDeaths {
    /// A counted kill of `name` at `ts` in `zone` (the last zone line's name). When it was the last of
    /// its pack's members to fall, the pack's name and whether any member's kill was credited; the pack
    /// starts over.
    pub fn note(
        &mut self,
        name: &str,
        zone: &str,
        ts: i64,
        credited: bool,
    ) -> Option<(&'static str, bool)> {
        let (pack, member) = member_of(name, zone)?;
        self.fallen
            .retain(|f| !(f.pack == pack && (f.member == member || ts - f.ts > PACK_WINDOW_MS)));
        self.fallen.push(Fallen {
            pack,
            member,
            ts,
            credited,
        });
        let (target, members, _) = PACKS[pack];
        let mine = || self.fallen.iter().filter(|f| f.pack == pack);
        if mine().count() < members.len() {
            return None;
        }
        let any_credited = mine().any(|f| f.credited);
        self.fallen.retain(|f| f.pack != pack);
        Some((target, any_credited))
    }

    pub fn clear(&mut self) {
        self.fallen.clear();
    }
}

/// The pack and member index of `name`, when `zone` is that pack's zone.
fn member_of(name: &str, zone: &str) -> Option<(usize, usize)> {
    PACKS
        .iter()
        .enumerate()
        .find_map(|(p, (_, members, place))| {
            if !zone.starts_with(place) {
                return None;
            }
            members
                .iter()
                .position(|m| m.eq_ignore_ascii_case(name))
                .map(|m| (p, m))
        })
}

#[cfg(test)]
mod tests {
    use super::super::kills::KillsModule;
    use crate::event::Event;
    use crate::EqModule;
    use serde_json::{json, Value};

    const PEAK: &str = "Veeshan's Peak - Group 2 (Adaptive)";

    /// A zone line, then `(seconds, name, credited)` death lines: a credited one follows an experience line.
    fn fold(zone: &str, deaths: &[(i64, &str, bool)]) -> Value {
        let mut m = KillsModule::new();
        let mut lines =
            vec![json!({ "kind": "zone", "seq": 1, "ts": 0, "raw": "z", "zone": zone })];
        for (i, (s, name, credited)) in deaths.iter().enumerate() {
            let seq = 2 * i as i64 + 2;
            if *credited {
                lines.push(json!({ "kind": "expGain", "seq": seq, "ts": s * 1000, "raw": "x" }));
            }
            lines.push(json!({ "kind": "death", "seq": seq + 1, "ts": s * 1000, "raw": "d", "name": name, "bySelf": false, "killer": "Rykkerr" }));
        }
        for line in lines {
            m.on_event(&Event::from_json(&line.to_string()).expect("object"), false);
        }
        m.snapshot()["state"]["mobs"].clone()
    }

    /// The order and the gaps of the logged fight, with the pets that died first.
    const FIGHT: [(i64, &str, bool); 7] = [
        (3175, "Drolvarg Mender pet", false),
        (3175, "Drolvarg Shocktrooper pet", false),
        (3186, "Drolvarg Mender", false),
        (3195, "Drolvarg Brute", true),
        (3204, "Drolvarg Tracker", false),
        (3209, "Drolvarg Shocktrooper", true),
        (3213, "Drolvarg Scoundrel", true),
    ];

    #[test]
    fn the_last_member_down_files_one_credited_pack_kill_at_the_instance_tier() {
        let mobs = fold(PEAK, &FIGHT);
        let pack = &mobs["drolvarg looters"];
        assert_eq!(pack["display"], "Drolvarg Looters");
        assert_eq!(pack["count"], 1);
        assert_eq!(
            pack["tiers"]["2"],
            json!({ "count": 1, "firstTs": 3_213_000, "lastTs": 3_213_000, "credited": 1, "lastCreditedTs": 3_213_000 })
        );
        assert_eq!(pack["zones"], json!({ PEAK: 1 }));
        // The members stay kills of their own.
        assert_eq!(mobs["drolvarg tracker"]["count"], 1);
    }

    #[test]
    fn grimsnarls_adds_and_a_partial_pack_file_nothing() {
        // The three names that die beside Commander Grimsnarl, then the pack twelve minutes later.
        let adds = [
            (2439, "Drolvarg Brute", true),
            (2474, "Drolvarg Mender", true),
            (2480, "Drolvarg Shocktrooper", true),
        ];
        assert!(fold(PEAK, &adds).get("drolvarg looters").is_none());
        let late = [
            adds.as_slice(),
            &[
                (3204, "Drolvarg Tracker", false),
                (3213, "Drolvarg Scoundrel", true),
            ],
        ]
        .concat();
        assert!(
            fold(PEAK, &late).get("drolvarg looters").is_none(),
            "the adds are out of the window"
        );
        assert!(
            fold(PEAK, &FIGHT[..6]).get("drolvarg looters").is_none(),
            "the Scoundrel still stands"
        );
        let both = fold(PEAK, &[adds.as_slice(), &FIGHT].concat());
        assert_eq!(both["drolvarg looters"]["count"], 1);
        assert_eq!(both["drolvarg looters"]["lastTs"], 3_213_000);
    }

    #[test]
    fn two_packs_are_two_kills_and_another_zone_none() {
        let mut twice = FIGHT.to_vec();
        twice.extend(FIGHT.iter().map(|&(s, n, c)| (s + 3600, n, c)));
        assert_eq!(fold(PEAK, &twice)["drolvarg looters"]["count"], 2);
        assert!(fold("Karnor's Castle - Group", &FIGHT)
            .get("drolvarg looters")
            .is_none());
        assert!(fold("The Skyfire Mountains", &FIGHT)
            .get("drolvarg looters")
            .is_none());
    }
}
