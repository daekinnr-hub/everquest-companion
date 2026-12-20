//! The gaps module's event handlers past the item and mob ones: trades, offers, unparsed lines, NPCs
//! met, merchants, a kill's factions, deaths, pets and casts. Split out of `gaps.rs` for the
//! factoring bar (2026-12-06).

use super::*;

impl GapsModule {
    /// A purchase (an item and its merchant), a vendor sale or a corpse's coin (held for the kill
    /// after it), or an unparsed line (a price quote, or a faction line held for the kill after it).
    pub(super) fn trade(&mut self, ev: &Event) -> bool {
        match ev.kind_of() {
            Kind::Purchase => self.item_event(ev) | self.merchant(ev) | self.stocked(ev),
            Kind::Coin => {
                self.kill_coin.line(ev);
                self.merchant(ev)
            }
            Kind::Unknown => {
                self.kill_factions.line(ev);
                // The zone is borrowed beside the one reader that takes it; `|` keeps the order.
                let located = {
                    let Self { zone, mob_locs, .. } = self;
                    mob_locs.line(ev, zone.as_deref())
                };
                located
                    | self.quest_line(ev)
                    | self.unparsed(ev)
                    | self.merchant(ev)
                    | self.offered(ev)
                    | self.stocked(ev)
            }
            _ => self.merchant(ev),
        }
    }

    /// A merchant's offer for an item (owner, 2026-10-20: "more information is gathered about the
    /// items if a merchant tries to sell"): an unknown item is filed as `appraised`, placed nowhere,
    /// with the offer and the player's standing with that merchant on its row (`gaps_offers.rs`).
    pub(super) fn offered(&mut self, ev: &Event) -> bool {
        let filed = |o: &Offer| self.item_named(o.item, "appraised", ev);
        let Some(o) = offer_of(message_text_of(ev.raw())).filter(filed) else {
            return false;
        };
        let (at, standing) = (
            stamp_of(ev.raw()).unwrap_or_default(),
            self.standings.of(o.merchant),
        );
        let row = self.rows.get_mut(&(Domain::Item, item_gap_key(o.item)));
        // A known item's offer filed only its Given proof (gaps_quests.rs `handed_over`): a change all the same.
        row.is_none_or(|r| r.details.offer(&o, standing, self.zone.as_deref(), &at))
    }

    /// An unparsed line the parser has no family for: a forage, a hail, or a player's chat.
    pub(super) fn unparsed(&mut self, ev: &Event) -> bool {
        let text = message_text_of(ev.raw());
        if let Some(t) = target_of(text) {
            return self.targeted(&t);
        }
        if let Some(item) = caught_of(text) {
            return self.fished(item, ev);
        }
        if let Some(filed) = self.item_line(text, ev) {
            return filed;
        }
        if let Some(name) = hail_of(text) {
            return self.met(name, true, ev);
        }
        // `A fallen froglok says, '...'` (owner, 2026-10-19): a mob-shaped name speaking is an NPC met.
        // An emote run into the say (`Froham the Forgotten sighs heavily and says`, owner 2026-12-08):
        // the wiki's longest name the head opens with, else the words before its first emote word.
        let spoke = {
            let knowledge = self.installed.knowledge.as_deref();
            let known = |n: &str| knowledge.is_some_and(|k| self.filed_as(k, n).0);
            speaker_known(text, &known)
        };
        if let Some(name) = spoke {
            if self.npc_met(Some(name), "spoke", ev) {
                return true;
            }
        }
        // An NPC emote run into its speech (`... on Norrath. The Bartender says, '...'`): the name
        // after the last sentence break, only when the wiki knows it (owner, 2026-12-06).
        if let Some(name) = emote_speaker_of(text) {
            let known =
                (self.installed.knowledge.as_deref()).is_some_and(|k| self.filed_as(k, name).0);
            if known && self.npc_met(Some(name), "spoke", ev) {
                return true;
            }
        }
        match self.who.line(text, ev.ts()) {
            Some(player) => self.rows.remove(&(Domain::Mob, mob_key(&player))).is_some(),
            None => false,
        }
    }

    /// An NPC met by giving it an item or hearing it speak. Only a mob-shaped name (`a fallen
    /// froglok`): a one-word name says and trades as players do, so it takes the hail/con path.
    pub(super) fn npc_met(&mut self, name: Option<&str>, kind: &'static str, ev: &Event) -> bool {
        match name {
            Some(n) if !is_player_shaped_name(n) => self.mob(Some(n), kind, ev),
            _ => false,
        }
    }

    /// A mob hailed or conned. A mob-shaped name is filed as before; a one-word name is filed too
    /// (owner, 2026-10-19) unless the log showed it to be a player, and served "may be a player"
    /// until it shows an NPC.
    pub(super) fn met(&mut self, name: &str, hail: bool, ev: &Event) -> bool {
        let kind = if hail { "hailed" } else { "considered" };
        if !is_player_shaped_name(name) {
            return self.mob(Some(name), kind, ev);
        }
        // A con above any player's level at the line's own time is an NPC outright (gaps_players.rs,
        // `player_level_cap`: 50, then 55 from Rulers of Kunark).
        if !hail
            && self
                .who
                .conned_at(name, ev.int("level"), player_level_cap(ev.ts()))
        {
            self.players.remove(&mob_key(name));
        } else if self.who.is_player(name) {
            return false;
        }
        {
            let Self { zone, who, .. } = self;
            who.candidate(name, zone.as_deref(), ev.ts(), hail);
        }
        self.mob(Some(name), kind, ev)
    }

    /// An NPC the event shows trading, filed unless the wiki lists it as a merchant.
    pub(super) fn merchant(&mut self, ev: &Event) -> bool {
        let Some((name, kind)) = merchant_of(ev) else {
            return false;
        };
        let known = (self.installed.knowledge.as_ref()).is_some_and(|k| k.known_merchant(name));
        self.note(Domain::Merchant, mob_key(name), name, known, kind, ev)
    }

    /// A death claims the faction lines and the corpse coin just before it (`gaps_trade.rs`,
    /// `gaps_coin.rs`).
    pub(super) fn kill_factions_of(&mut self, ev: &Event) -> bool {
        let Self {
            zone,
            kill_factions,
            kill_coin,
            ..
        } = self;
        ev.str("name").is_some_and(|mob| {
            kill_factions.death(ev, mob, zone.as_deref())
                | kill_coin.death(mob, ev.ts(), zone.as_deref())
        })
    }

    /// The death rule from the module header: a player-shaped name that dies to a mob is a player
    /// (or a pet), filed as one, and its row — if a kill or a /con filed one earlier — withdrawn.
    pub(super) fn death(&mut self, ev: &Event) -> bool {
        let Some(name) = ev.str("name") else {
            return false;
        };
        // A one-word killer the catalog has (`Terror`) is a mob too, so its victim is a pet.
        let known = |k: &str| {
            self.installed
                .knowledge
                .as_ref()
                .is_some_and(|kn| kn.known_mob(k))
        };
        if is_player_death(name, ev.str("killer"), known) {
            let key = mob_key(name);
            self.players.insert(key.clone());
            return self.rows.remove(&(Domain::Mob, key)).is_some();
        }
        self.mob(Some(name), "killed", ev)
    }

    /// A player's pet, by its own words: filed as a player, and any row it had withdrawn.
    /// The player's own pet: never a row, and its kills count as the player's.
    pub(super) fn own_pet(&mut self, name: Option<&str>) -> bool {
        let added = name.is_some_and(|n| self.own_pets.insert(n.to_string()));
        self.player_pet(name) | added
    }

    pub(super) fn player_pet(&mut self, name: Option<&str>) -> bool {
        let Some(key) = name.map(mob_key) else {
            return false;
        };
        self.players.insert(key.clone());
        self.rows.remove(&(Domain::Mob, key)).is_some()
    }

    pub(super) fn spell(&mut self, ev: &Event) -> bool {
        let Some(name) = ev.str("spell").filter(|n| !no_spell(n)) else {
            return false;
        };
        let key = spell_gap_key(name);
        let known = spell_known(name)
            || aa_known(name)
            || self.installed.item_effects.contains(&loose_key(&key));
        let display = strip_rank_tail(name);
        let effect = self.installed.item_effects.contains(&loose_key(&key));
        if let Some(spell) = spell_via_redirect(name).filter(|_| !aa_known(name) && !effect) {
            return self.redirected(Domain::Spell, key, display.trim(), spell, "cast", ev);
        }
        self.note(Domain::Spell, key, display.trim(), known, "cast", ev)
    }
}
