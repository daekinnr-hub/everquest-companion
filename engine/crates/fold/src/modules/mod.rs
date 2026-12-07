//! The ported modules. One file per `src/main/modules/*.ts`, named after it, each stating its TS
//! twin's design rules rather than pointing at them.
//!
//! `combo` and `resist` each have a directory beside them, mirroring their TS twin's own factoring:
//! a shell over pure siblings. Exactly one `EqModule` impl per subtree either way.
//!
//! The `buff*` files stay flat rather than becoming a directory, so this crate's layout matches the
//! folder their TS twins share. `buffs.rs` and `buff_timers.rs` hold one `EqModule` each and share
//! their cast anchors and their learner.

pub mod alerts;
/// The alerts module's speech half — `shared/alertCaptures.ts` plus `shared/alertTargets.ts`, one
/// file because both answer "what may this firing say" and both enforce the same threat model.
pub mod alerts_captures;
/// The alerts module's schedule half — `shared/earlyWarning.ts` plus
/// `main/modules/alertsEarlyWarning.ts`, one file because the Electron boundary that splits them
/// over there does not exist here.
pub mod alerts_early;
/// The alerts module's matcher half: the evaluator is a different kind of thing from the two maps
/// the fold keeps, and one file would put it past the repo's factoring ceiling.
pub mod alerts_rules;
pub mod bazaar;
pub mod bazaar_parse;
pub mod bazaar_words;
pub mod buff_anchors;
pub mod buff_conflicts;
pub mod buff_landing;
pub mod buff_procs;
pub mod buff_rounds;
/// The timer-row projection — `src/shared/buffTimers.ts`'s model half. A pure fold over two
/// modules' published state, read by the view layer and the alerts evaluator. Holds no `EqModule`.
pub mod buff_timer_rows;
pub mod buff_timers;
pub mod buffs;
pub mod buffs_defines;
pub mod buffs_entities;
pub mod buffs_floor;
pub mod buffs_instance_rules;
pub mod buffs_instances;
pub mod buffs_mining;
/// `messageOverlay`: the mined message overlay, served apart from `buffs`.
pub mod buffs_overlay;
pub mod buffs_overrides;
pub mod buffs_restat;
pub mod buffs_session;
pub mod buffs_shapes;
pub mod buffs_stats;
pub mod buffs_view;
pub mod character;
pub mod chat;
pub mod chat_parse;
pub mod class_unlocks;
pub mod combo;
pub mod consider;
/// `crafting`: combines per item, crafting spans, merchant money, depot stock, and fishing and
/// forage outcomes (fork #6).
pub mod crafting;
pub mod crafting_gather;
#[cfg(test)]
mod crafting_gather_tests;
pub mod crafting_money;
pub mod crafting_spans;
#[cfg(test)]
mod crafting_tests;
/// `crawlKills`: the Dungeon Crawl kill counter, its runs and the rules for which kills count.
pub mod crawl_kills;
pub mod crawl_kills_rules;
pub mod event_feed;
/// `factionLog`: every faction standing line and Factions dump receipt, so main never reads the log
/// for them (fork #20).
pub mod faction_log;
pub mod gaps;
pub mod gaps_coin;
pub mod gaps_cons;
pub mod gaps_details;
pub mod gaps_fight;
pub mod gaps_keys;
pub mod gaps_locs;
pub mod gaps_names;
pub mod gaps_offers;
pub mod gaps_players;
/// `killFactionSamples`: the kill-faction pairs' proof lines, served apart from `gaps`.
pub mod gaps_samples;
pub mod gaps_speaker;
pub mod gaps_specials;
pub mod gaps_suggest;
pub mod gaps_trade;
/// `hails`: each mob the player hailed and when, for the Zone & loot overlay's Interaction sort.
pub mod hails;
pub mod item_tiers;
pub mod kills;
pub mod leveling;
pub mod leveling_aa;
/// `logClock`: `progression`'s `lastTs` alone, so a clock tick is not a progression fetch.
pub mod log_clock;
pub mod loot;
/// `met`: the names the log met and the roster's kill records, served small for the era verdicts.
pub mod met;
/// Your own pet summon casts, newest per line, published on `character` (the Pets tab's pet and rank).
pub mod move_speeds;
/// `npcTalk`: what NPCs said back to the player, by NPC, for the Quests tab's talk steps.
pub mod npc_talk;
pub mod observed_spell_ranks;
pub mod output_files;
/// `/pet inventory check`: the pet's equipped items, published on `character`.
pub mod pet_gear;
pub mod pet_summons;
pub mod progression;
pub mod progression_crawls;
pub mod progression_ledger;
/// `questReads`: each time the log shows a quest item's text (a right-click), for the Quests tab.
pub mod quest_reads;
pub mod resist;
pub mod respawn;
pub mod respawn_learned;
pub mod respawn_seen;
#[cfg(test)]
mod respawn_tests;
pub mod respawn_wiki;
pub mod roster;
pub mod roster_who;
/// `skills`: the newest level the log stated per skill, and this session's raises.
pub mod skills;
pub mod spell_sets;
pub mod turnins;
