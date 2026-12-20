//! Real line shapes from the owner's log (Aug 12 to Dec 6, 2026).

use super::{chat_of, Channel, Chat};

fn chat(
    ch: Channel,
    chan: Option<&'static str>,
    who: &'static str,
    to: Option<&'static str>,
    msg: &'static str,
) -> Option<Chat<'static>> {
    Some(Chat {
        ch,
        chan,
        who,
        to,
        msg,
    })
}

#[test]
fn numbered_channels_keep_their_printed_name() {
    assert_eq!(
        chat_of("Choppa tells General1:1, 'And Knowing is half the battle!'"),
        chat(
            Channel::Channel,
            Some("General1"),
            "Choppa",
            None,
            "And Knowing is half the battle!"
        )
    );
    assert_eq!(
        chat_of("Ragan tells General:1, 'shout out if you find her'"),
        chat(
            Channel::Channel,
            Some("General"),
            "Ragan",
            None,
            "shout out if you find her"
        )
    );
    assert_eq!(
        chat_of("You tell General:1, 'anyone know where the gnome is?'"),
        chat(
            Channel::Channel,
            Some("General"),
            "You",
            None,
            "anyone know where the gnome is?"
        )
    );
    assert_eq!(
        chat_of("Soak tells NewPlayers:2, 'hi'").map(|c| c.chan),
        Some(Some("NewPlayers"))
    );
}

#[test]
fn group_guild_and_raid() {
    assert_eq!(
        chat_of("Malkil tells the group, 'Yo'"),
        chat(Channel::Group, None, "Malkil", None, "Yo")
    );
    assert_eq!(
        chat_of("You tell your party, 'hello'"),
        chat(Channel::Group, None, "You", None, "hello")
    );
    assert_eq!(
        chat_of("Kamas tells the guild, 'heyo'"),
        chat(Channel::Guild, None, "Kamas", None, "heyo")
    );
    assert_eq!(
        chat_of("You say to your guild, 'abc'"),
        chat(Channel::Guild, None, "You", None, "abc")
    );
    assert_eq!(
        chat_of("Vox tells the raid, 'go'"),
        chat(Channel::Raid, None, "Vox", None, "go")
    );
    assert_eq!(
        chat_of("You tell your raid, 'go'"),
        chat(Channel::Raid, None, "You", None, "go")
    );
}

#[test]
fn tells_in_and_out_but_never_an_npc_told_you() {
    assert_eq!(
        chat_of("Batal tells you, 'ok ty alot'"),
        chat(Channel::Tell, None, "Batal", None, "ok ty alot")
    );
    assert_eq!(
        chat_of("You told batal, 'should spawn in 3 mins per the timer'"),
        chat(
            Channel::Tell,
            None,
            "You",
            Some("batal"),
            "should spawn in 3 mins per the timer"
        )
    );
    assert_eq!(
        chat_of("Islan Hetston told you, 'That'll be 4 platinum for the Dagger.'"),
        None
    );
    assert_eq!(
        chat_of("Kibtik told you, 'Attacking a gnoll Master.'"),
        None
    );
    assert_eq!(chat_of("A guard tells you, 'move along'"), None);
}

#[test]
fn only_the_players_own_say() {
    assert_eq!(
        chat_of("You say, 'Hail, The Kerran Sha`rr'"),
        chat(Channel::Say, None, "You", None, "Hail, The Kerran Sha`rr")
    );
    // Another player's say reads like an NPC's: never filed.
    assert_eq!(chat_of("Holwin says, 'Ah, the test of tranquility.'"), None);
    assert_eq!(chat_of("Malkil says, 'hi'"), None);
}

#[test]
fn ooc_shout_and_auction() {
    assert_eq!(
        chat_of("Nimrod says out of character, 'Can I get a bind at the bank?'"),
        chat(
            Channel::Ooc,
            None,
            "Nimrod",
            None,
            "Can I get a bind at the bank?"
        )
    );
    assert_eq!(
        chat_of("You say out of character, 'lfg'"),
        chat(Channel::Ooc, None, "You", None, "lfg")
    );
    assert_eq!(
        chat_of("Ragan shouts, 'train to zone'"),
        chat(Channel::Shout, None, "Ragan", None, "train to zone")
    );
    assert_eq!(
        chat_of("You shout, 'help'"),
        chat(Channel::Shout, None, "You", None, "help")
    );
    assert_eq!(
        chat_of("Leric auctions, 'WTS Cloak 6k'"),
        chat(Channel::Auction, None, "Leric", None, "WTS Cloak 6k")
    );
    // An NPC's shout has a name of several words.
    assert_eq!(
        chat_of(
            "Innoruuk, the Prince of Hate shouts, 'You seek to challenge me in my realm, do you?'"
        ),
        None
    );
}

#[test]
fn a_message_keeps_its_own_quotes_and_commas() {
    assert_eq!(
        chat_of("Kamas tells the guild, 'he said, 'no' then left'").map(|c| c.msg),
        Some("he said, 'no' then left")
    );
    assert_eq!(
        chat_of("Kamas tells the guild, 'trailing'   ").map(|c| c.msg),
        Some("trailing")
    );
}

#[test]
fn not_chat() {
    for line in [
        "You punch a decaying skeleton for 19 points of damage.",
        "You have slain a decaying skeleton!",
        "You looted a Mote of Lesser Potential from a gnoll's corpse and stored it in your currency",
        "Your task 'Potential of the Void - Innoruuk - Weekly' has been updated.",
        "You offered 1 Wind Rune Caza to Wizard Schrock.",
        "Constructed Potential says, 'Greetings ... Iksar.'",
    ] {
        assert_eq!(chat_of(line), None, "{line}");
    }
}
