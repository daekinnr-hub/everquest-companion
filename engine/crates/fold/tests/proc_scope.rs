//! Proc attribution when several players are attacking the same enemy.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::ingest::ingest_event;
use fold::combat::procdetect::lane_count;
use fold::combat::procledger::ProcAccum;
use fold::combat::procviews::{build_procs_view, effect_landings, ProcsViewSpec};
use fold::combat::state::EngineState;
use fold::event::Event;

const SWING: &str = "You slash a gorgon for 70 points of damage.";
const ALLY_SWING: &str = "Malkil slashes a gorgon for 61 points of damage.";
const EMOTE: &str = "A gorgon screams as poison burns their veins!";
const VENOM: &str = "cobra venom strike";
const PET_CLAIM: &str = "Kasobtik says, 'My leader is Primitive.'";
const PET_SWING: &str = "Kasobtik crushes a gorgon for 242 points of damage.";
const PET_DRAIN: &str = "Kasobtik hit a gorgon for 105 points of magic damage by Lifedraw.";

fn replay(lines: &[(u8, &str)]) -> EngineState {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Primitive".into()),
    );
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    st.roster.members.insert("malkil".into());
    st.roster.admitted.insert("malkil".into());
    st.roster.names.insert("malkil".into(), "Malkil".into());
    // A former member can still have an outgoing damage row after leaving the group.
    st.roster.admitted.insert("dranix".into());
    st.roster.members.insert("orlen".into());
    st.roster.admitted.insert("orlen".into());
    st.roster.stale.insert("orlen".into());
    for (seq, (sec, msg)) in lines.iter().enumerate() {
        let raw = format!("[Wed Dec 16 18:20:{sec:02} 2026] {msg}");
        let mut ev = Ev::new();
        assert!(parser.parse_event(&raw, seq as i64, &mut ev), "{raw}");
        ingest_event(&mut st, &Event::from_json(ev.finish()).unwrap());
    }
    st
}

fn scopes(st: &EngineState) -> [&ProcAccum; 2] {
    [
        &st.zone_agg.procs,
        &st.current.as_ref().expect("fight").agg.procs,
    ]
}

#[test]
fn target_messages_do_not_credit_you_or_a_nearby_rogue() {
    let st = replay(&[
        (0, SWING),
        (0, ALLY_SWING),
        (1, "A gorgon blinks, looking confused!"),
        (1, "A gorgon's blessings wither!"),
        (1, "A gorgon begins to sway!"),
        (
            1,
            "Malkil hit a gorgon for 101 points of poison damage by Cobra Venom Strike III.",
        ),
        (1, EMOTE),
        (
            1,
            "Malkil healed himself for 28 hit points by Blood Draw Strike.",
        ),
        (
            2,
            "You hit a gorgon for 246 points of magic damage by Earthquake.",
        ),
        (
            2,
            "You hit a gorgon for 246 points of magic damage by Earthquake.",
        ),
    ]);
    let fight = st.current.as_ref().expect("fight");
    for (kind, agg) in [("zone", &st.zone_agg), ("fight", &fight.agg)] {
        let view = build_procs_view(&ProcsViewSpec {
            st: &st,
            agg,
            kind,
            id: "test",
            duration_sec: 2.,
            active_sec: 2.,
            start_ts: fight.start_ts,
            end_ts: fight.last_ts,
            enc: (kind == "fight").then_some(fight),
            landings: &effect_landings(agg),
        });
        assert_eq!(
            view.strike_count, 4,
            "encounter emotes remain in the poison dashboard"
        );
        assert_eq!(view.personal_lanes.len(), 1);
        assert_eq!(view.personal_lanes[0].name, "Earthquake");
        assert_eq!(view.personal_lanes[0].count, 1);
        assert_eq!(view.group_procs.len(), 1);
        let ally = &view.group_procs[0];
        assert_eq!(ally.key, "malkil");
        assert_eq!(ally.lanes.len(), 1);
        assert_eq!(ally.lanes[0].name, "Cobra Venom Strike III");
        assert_eq!(ally.lanes[0].count, 1);
        assert_eq!(ally.lanes[0].spell_blade_count, None);
    }
}

#[test]
fn venom_uses_the_named_attacker_once_and_keeps_independent_melee_clocks() {
    let st = replay(&[
        (0, "You begin reciting the spellblade invocation."),
        (0, SWING),
        (1, ALLY_SWING),
        (
            1,
            "Malkil hit a gorgon for 84 points of poison damage by Cobra Venom Strike III.",
        ),
        (1, EMOTE),
        (1, "Zobn slashes a gorgon for 50 points of damage."),
        (
            1,
            "Zobn hit a gorgon for 55 points of poison damage by Cobra Venom Strike III.",
        ),
        (1, EMOTE),
        (1, "Dranix slashes a gorgon for 44 points of damage."),
        (1, "Orlen slashes a gorgon for 44 points of damage."),
        (
            1,
            "Dranix hit a gorgon for 40 points of poison damage by Cobra Venom Strike III.",
        ),
        (1, EMOTE),
        (2, SWING),
        (
            2,
            "You hit a gorgon for 82 points of poison damage by Cobra Venom Strike III.",
        ),
        (2, EMOTE),
        (3, EMOTE),
        (5, "Malkil tries to slash a gorgon, but misses!"),
    ]);
    for ledger in scopes(&st) {
        let own = ledger.spell_procs.get(VENOM).expect("your venom");
        assert_eq!((lane_count(own), own.damage), (1, 82));
        assert_eq!(ledger.melee_exposure.seconds(), Some((3., 3.)));

        assert_eq!(ledger.group.len(), 1);
        let ally = ledger.group.get("malkil").expect("current member");
        let venom = ally.spell_procs.get(VENOM).expect("Malkil's venom");
        assert_eq!(venom.name, "Cobra Venom Strike III");
        assert_eq!((lane_count(venom), venom.damage), (1, 84));
        assert_eq!(ally.swings, 2);
        assert_eq!(ally.melee_exposure.seconds(), Some((5., 0.)));
    }
}

#[test]
fn member_earthquake_excludes_manual_casts_and_splits_only_on_their_own_swings() {
    let quake = "Malkil hit a gorgon for 246 points of magic damage by Earthquake.";
    let st = replay(&[
        (0, SWING),
        (0, ALLY_SWING),
        (1, "Malkil begins casting Earthquake."),
        (4, quake),
        (4, quake),
        (
            4,
            "You hit a gorgon for 200 points of magic damage by Earthquake.",
        ),
        (6, ALLY_SWING),
        (6, quake),
        (6, SWING),
        (6, quake),
        (6, ALLY_SWING),
        (6, quake),
        (6, quake),
    ]);
    for ledger in scopes(&st) {
        let own = ledger.spell_procs.get("earthquake").expect("your proc");
        assert_eq!((lane_count(own), own.damage), (1, 200));
        let ally = ledger.group.get("malkil").expect("current member");
        let lane = ally.spell_procs.get("earthquake").expect("member procs");
        assert_eq!((lane_count(lane), lane.damage), (2, 984));
    }
}

#[test]
fn member_melee_clock_excludes_archery_and_idle_time() {
    let st = replay(&[
        (0, SWING),
        (
            1,
            "Malkil slashes a gorgon for 586 points of damage. (Slay Undead)",
        ),
        (
            3,
            "Malkil slashes a gorgon for 690 points of damage. (Finishing Blow)",
        ),
        (5, "Malkil shoots a gorgon for 80 points of damage."),
        (6, "Malkil tries to shoot a gorgon, but misses!"),
        (15, ALLY_SWING),
    ]);
    for ledger in scopes(&st) {
        let ally = ledger.group.get("malkil").expect("current member");
        assert_eq!((ally.slay, ally.finishing_blow), (1, 1));
        // Three seconds from 1 through 3, then one isolated second after a 12-second gap.
        assert_eq!(ally.melee_exposure.seconds(), Some((4., 0.)));
        assert_eq!(ledger.melee_exposure.seconds(), Some((1., 0.)));
    }
}

#[test]
fn pets_own_their_casts_melee_time_and_lifetaps_in_both_views() {
    let st = replay(&[
        (0, SWING),
        (0, PET_CLAIM),
        (1, PET_SWING),
        (1, PET_DRAIN),
        (
            1,
            "Kasobtik healed itself for 0 (105) hit points by Lifedraw.",
        ),
        (
            1,
            "Kasobtik healed itself for 6 hit points by Blessing of the Lord Commander.",
        ),
        (2, "Kasobtik begins casting Water Elemental Attack."),
        (
            2,
            "Kasobtik hit a gorgon for 39 points of cold damage by Water Elemental Attack.",
        ),
        (3, "Kasobtik tries to bash a gorgon, but misses!"),
        (4, "Malkil begins casting Lifedraw."),
        (4, PET_DRAIN),
        (4, "Kasobtik healed itself for 105 hit points by Lifedraw."),
        (
            4,
            "Malkil hit a gorgon for 105 points of magic damage by Lifedraw.",
        ),
        (17, PET_SWING),
    ]);
    for ledger in scopes(&st) {
        assert!(ledger.spell_procs.is_empty() && ledger.group.is_empty());
        let pet = ledger.pets.get("you:kasobtik").unwrap();
        assert_eq!((&*pet.name, &*pet.owner_key), ("Kasobtik", "you"));
        assert_eq!(pet.actor.swings, 3);
        assert_eq!(pet.actor.melee_exposure.seconds(), Some((4., 0.)));
        let spells = &pet.actor.spell_procs;
        assert_eq!(spells.len(), 2);
        let drain = spells.get("lifedraw").unwrap();
        assert_eq!((lane_count(drain), drain.damage), (2, 210));
        assert_eq!(
            lane_count(spells.get("blessing of the lord commander").unwrap()),
            1
        );
    }
}

#[test]
fn only_owned_pets_and_current_group_pets_and_no_bystanders() {
    let st = replay(&[
        (0, SWING),
        (0, "Malkil`s warder begins casting Inner Fire."),
        (
            1,
            "Malkil`s warder healed itself for 12 hit points by Inner Fire.",
        ),
        (1, "Malkil`s warder bites a gorgon for 45 points of damage."),
        (2, "Varober says, 'My leader is Malkil.'"),
        (2, "Varober crushes a gorgon for 46 points of damage."),
        (
            2,
            "Varober hit a gorgon for 100 points of magic damage by Puma Maw V.",
        ),
        (3, "Malkil`s warder tries to bite a gorgon, but misses!"),
        (3, "Xasann says, 'My leader is Dranix.'"),
        (
            3,
            "Xasann hit a gorgon for 200 points of magic damage by Puma Maw V.",
        ),
        (4, "Orlen`s warder bites a gorgon for 45 points of damage."),
        (4, "Zobn`s warder bites a gorgon for 45 points of damage."),
        (4, PET_SWING),
        (4, PET_DRAIN),
    ]);
    for ledger in scopes(&st) {
        assert_eq!(ledger.pets.len(), 2);
        let warder = &ledger.pets.get("malkil:malkil`s warder").unwrap().actor;
        assert_eq!(warder.melee_exposure.seconds(), Some((3., 0.)));
        assert!(warder.spell_procs.is_empty());
        let mage_pet = &ledger.pets.get("malkil:varober").unwrap().actor;
        assert_eq!(mage_pet.melee_exposure.seconds(), Some((1., 0.)));
        assert_eq!(lane_count(mage_pet.spell_procs.get("puma maw").unwrap()), 1);
        assert!(ledger.spell_procs.is_empty() && ledger.group.is_empty());
    }
}

#[test]
fn a_new_pet_with_the_same_name_cannot_inherit_a_cast_or_bridge_a_death() {
    let st = replay(&[
        (0, SWING),
        (0, PET_CLAIM),
        (0, PET_SWING),
        (1, "Kasobtik begins casting Lifedraw."),
        (2, "Kasobtik has been slain by a gorgon!"),
        (3, PET_DRAIN),
        (4, PET_CLAIM),
        (4, PET_SWING),
        (4, PET_DRAIN),
    ]);
    let pet = &st.zone_agg.procs.pets.get("you:kasobtik").unwrap().actor;
    assert_eq!(pet.melee_exposure.seconds(), Some((2., 0.)));
    assert_eq!(lane_count(pet.spell_procs.get("lifedraw").unwrap()), 1);
}
