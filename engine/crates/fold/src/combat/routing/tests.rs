use super::*;

#[test]
fn only_the_tail_characters_confirmed_summoned_warder_has_a_shared_identity() {
    let mut world = crate::combat::world::WorldModel::default();
    let me = Some("bullets");
    let unconfirmed = world.resolve("Bullets`s warder", 1, false);
    assert_eq!(pet_source(unconfirmed, me).kind, SourceKind::Pet);
    let npc = world.charm("Bullets`s warder", 2);
    assert_eq!(pet_source(npc, me).kind, SourceKind::Pet);
    let warder = world.claim("Bullets's warder", 3);
    assert_eq!(
        pet_source(warder.clone(), me).kind,
        SourceKind::SummonedWarder
    );
    assert_eq!(pet_source(warder, Some("krieg")).kind, SourceKind::Pet);
}

fn dmg<'a>(attacker: &'a str, target: &'a str, amount: i64, ts: i64) -> DamageEvent<'a> {
    DamageEvent {
        ts,
        attacker,
        target,
        amount,
        dtype: "melee",
        dclass: None,
        skill: "Melee".into(),
        crit: false,
        category: "melee".into(),
        modifiers: &[],
        verb: Some("slash"),
    }
}

fn st_with_pet(pet: &str) -> EngineState {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    st.world.claim(pet, 0);
    st.note_pet(&id_key_ref(pet));
    st
}

#[test]
fn an_npc_hitting_the_owners_warder_never_becomes_an_outgoing_charm_swing() {
    let mut st = EngineState::new();
    st.set_player_name("Bullets");
    st.world.charm("a ranger", 0);
    st.note_pet("a ranger");
    let warder = "Bullets`s warder";
    assert!(!st.pet_names.contains("bullets`s warder"));
    assert_eq!(classify(&st, "a ranger", warder), Attribution::Ignore);
    assert!(st.ally_friendly("bullets`s warder"));
    st.world.claim(warder, 1);
    st.note_pet("bullets`s warder");
    assert_eq!(classify(&st, "a ranger", warder), Attribution::Ignore);
}

/// You → a pet name is outgoing to a hostile twin, never dropped as friendly fire.
#[test]
fn you_hitting_a_pet_name_is_outgoing() {
    let st = st_with_pet("a fire giant warrior");
    assert_eq!(
        classify(&st, "You", "a fire giant warrior"),
        Attribution::OutYou
    );
}

/// A pet hitting a same-named target is the pet's, and ambiguous.
#[test]
fn a_same_named_pet_hit_is_the_pets_and_flagged() {
    let st = st_with_pet("a fire giant warrior");
    assert_eq!(
        classify(&st, "a fire giant warrior", "a fire giant warrior"),
        Attribution::OutPet {
            pet_key: "a fire giant warrior".into(),
            pet_name: "a fire giant warrior".into(),
            ambiguous: true,
        }
    );
}

/// A pet swinging at a known player is not our fight — booking it would credit us the damage and
/// enter that player into `engaged` as a hostile.
#[test]
fn a_pet_swinging_at_a_player_is_ignored() {
    let mut st = st_with_pet("Vebarn");
    st.note_player(Some("scooba"));
    assert_eq!(classify(&st, "Vebarn", "Scooba"), Attribution::Ignore);
    assert_eq!(
        classify(&st, "Vebarn", "a rock golem"),
        Attribution::OutPet {
            pet_key: "vebarn".into(),
            pet_name: "Vebarn".into(),
            ambiguous: false,
        }
    );
}

/// A landed hit opens a fight, engages the target, names the fight and moves BOTH aggregates.
#[test]
fn one_landed_hit_opens_engages_and_books() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    route(&mut st, &dmg("You", "a spite golem", 42, 1_000));
    let enc = st.current.as_ref().expect("a fight opened");
    assert_eq!(enc.id, "e1");
    assert_eq!(enc.start_ts, 1_000);
    assert!(enc.engaged.contains("a spite golem#1"));
    assert_eq!(enc.last_out_target.as_deref(), Some("a spite golem"));
    assert_eq!(Agg::sum(&enc.agg.out), 42);
    assert_eq!(Agg::sum(&st.zone_agg.out), 42);
    assert_eq!(st.zone_start_ts, 1_000);
    // …and your own swing is the one signal that files a mob.
    assert!(st.ever_struck.contains("a spite golem"));
}

/// Active time is the capped gap: the first hit adds nothing and a long lull adds at most one
/// tick.
#[test]
fn active_time_caps_the_gap_between_hits() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    route(&mut st, &dmg("You", "a bat", 10, 0));
    assert_eq!(st.current.as_ref().expect("open").active_ms, 0);
    route(&mut st, &dmg("You", "a bat", 10, 1_000));
    assert_eq!(st.current.as_ref().expect("open").active_ms, 1_000);
    route(&mut st, &dmg("You", "a bat", 10, 20_000));
    assert_eq!(
        st.current.as_ref().expect("open").active_ms,
        1_000 + ACTIVE_MS
    );
}

/// A group member never engages, but their target does — the mob your group-mate is fighting is
/// the mob you are fighting.
#[test]
fn a_members_target_engages_and_the_member_never_does() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    st.roster.admitted.insert("dranix".into());
    st.roster.members.insert("dranix".into());
    route(&mut st, &dmg("Dranix", "a spite golem", 30, 1_000));
    let enc = st.current.as_ref().expect("open");
    assert!(enc.engaged.contains("a spite golem#1"));
    assert!(!enc.engaged.iter().any(|id| id.starts_with("dranix")));
    // …and the row is the member's own, keyed by name.
    assert!(enc.agg.out.contains_key("member:dranix"));
}

/// A mob-vs-mob line neither of your models claims is recorded under its own row — and that row
/// engages nothing and opens nothing.
#[test]
fn a_stranger_fighting_a_mob_gets_a_row_and_nothing_else() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    // No fight is open, so the line books to the zone lane and nowhere else.
    route(&mut st, &dmg("Scooba", "a spite golem", 25, 1_000));
    assert!(st.current.is_none(), "an 'other' row may not open a fight");
    assert!(st.zone_agg.out.contains_key("member:scooba"));
    assert_eq!(Agg::sum(&st.zone_agg.out), 25);
    // …and the target ledger is untouched, so a fight's name stays a fact about what you fought.
    assert!(st.zone_agg.targets.is_empty());
}

/// An article-named mob is never recorded as a combatant of its own — the shape gate.
#[test]
fn mob_versus_mob_between_two_article_names_stays_dropped() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    route(
        &mut st,
        &dmg("a fire giant warrior", "a spite golem", 25, 1_000),
    );
    assert!(st.zone_agg.out.is_empty());
}

/// Something you have been killing is never recorded as a person either, even when its name is
/// player-shaped — the `ever_struck` rung.
#[test]
fn a_proper_named_mob_you_have_struck_never_earns_its_own_row() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    route(&mut st, &dmg("You", "Drelzna", 40, 1_000));
    route(&mut st, &dmg("Drelzna", "a spite golem", 25, 2_000));
    assert!(!st.zone_agg.out.contains_key("member:drelzna"));
}

/// A heal on an engaged hostile is enemy healing and refreshes its presence; one on a mob we
/// have never touched is neither.
#[test]
fn enemy_healing_needs_the_target_to_be_engaged() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    route(&mut st, &dmg("You", "a spite golem", 40, 1_000));
    route_heal(
        &mut st,
        &HealLine {
            ts: 2_000,
            target: "a spite golem",
            healer: Some("a spite golem"),
            amount: 15,
            raw_amount: None,
            spell: None,
            crit: false,
        },
    );
    let enc = st.current.as_ref().expect("open");
    assert_eq!(Agg::sum_heal(&enc.agg.enemy_heal), 15);
    assert_eq!(
        enc.engaged_seen.get("a spite golem#1").copied(),
        Some(2_000)
    );

    route_heal(
        &mut st,
        &HealLine {
            ts: 3_000,
            target: "a bat",
            healer: Some("a bat"),
            amount: 15,
            raw_amount: None,
            spell: None,
            crit: false,
        },
    );
    assert_eq!(
        Agg::sum_heal(&st.current.as_ref().expect("open").agg.enemy_heal),
        15
    );
}

/// A miss neither opens nor extends a fight, and it still counts toward the zone lane.
#[test]
fn a_miss_never_opens_a_fight() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    route_miss(
        &mut st,
        &MissLine {
            ts: 1_000,
            attacker: "You",
            target: "a spite golem",
            mtype: MissType::Dodge,
            verb: Some("slash"),
            verb_skill: Some("Melee"),
            modifiers: &[],
        },
    );
    assert!(st.current.is_none());
    assert_eq!(st.zone_agg.out.get("you").expect("row").misses, 1);
}

/// The special-attack lane renames a miss's ROUND lane and never its aggregation lane, and only
/// for your swings — the state line is first-person-only.
#[test]
fn the_special_lane_renames_only_your_round_lane() {
    let mut st = EngineState::new();
    st.set_player_name("Primitive");
    st.specials.note("Dragon Punch");
    let line = MissLine {
        ts: 1_000,
        attacker: "You",
        target: "a spite golem",
        mtype: MissType::Miss,
        verb: Some("strike"),
        verb_skill: Some("Strike"),
        modifiers: &[],
    };
    let mine = miss_fold(&st, &line, true);
    assert_eq!(mine.skill, "Melee");
    assert_eq!(mine.lane_skill.as_deref(), Some("Dragon Punch"));
    let theirs = miss_fold(&st, &line, false);
    assert_eq!(theirs.lane_skill.as_deref(), Some("Strike"));
}
