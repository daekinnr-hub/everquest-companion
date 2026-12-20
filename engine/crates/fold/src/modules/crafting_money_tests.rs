//! Purchases, sales, each merchant's newest trade, depot draws and a line that changes nothing, on the
//! parent test file's helpers (split out for the factoring bar, 2026-12-06).

use super::*;

#[test]
fn a_purchase_files_quantity_coin_merchant_and_zone() {
    let m = fold(&[
        at("00:10:00", "You have entered The Feerrott."),
        // Two spaces after `for`, as the game prints it.
        at(
            "00:15:14",
            "You purchased 20 Gold Bar from Jeweler Anvo for  210 platinum.",
        ),
        at(
            "00:15:20",
            "You purchased 2 Gold Bar from Jeweler Bex for  21 platinum 1 gold 5 silver 2 copper.",
        ),
        at(
            "00:15:30",
            "You purchased 1 Ruby from Jeweler Anvo for  131 platinum 2 gold 5 silver.",
        ),
    ]);
    assert_eq!(
        state(&m)["bought"],
        json!([
            { "item": "Gold Bar", "qty": 22, "copper": 231_152, "lastQty": 2, "lastCopper": 21_152,
              "merchant": "Jeweler Bex", "zone": "The Feerrott", "ts": 1786752920000i64 },
            { "item": "Ruby", "qty": 1, "copper": 131_250, "lastQty": 1, "lastCopper": 131_250,
              "merchant": "Jeweler Anvo", "zone": "The Feerrott", "ts": 1786752930000i64 }
        ])
    );
}

#[test]
fn a_merchants_payment_is_a_sale_and_other_coin_is_not() {
    let m = fold(&[
        at("00:18:40", "You receive 4 gold 3 silver 9 copper from Jeweler Anvo for the Silver Malachite Ring(s)."),
        at("00:18:44", "You receive 141 platinum 7 gold 5 silver from Jeweler Bex for the Silver Malachite Ring(s)."),
        at("00:18:50", "You receive 6 gold from Jeweler Anvo."),
        at("00:18:51", "You receive 3 platinum, 5 gold and 8 copper from the corpse."),
    ]);
    assert_eq!(
        state(&m)["sold"],
        json!([{ "item": "Silver Malachite Ring", "lines": 2, "copper": 142_189, "lastCopper": 141_750,
                 "merchant": "Jeweler Bex", "ts": 1786753124000i64 }])
    );
}

/// Each merchant keeps its own newest buy or sell, though an item row names only its newest merchant.
#[test]
fn each_merchant_keeps_its_newest_trade() {
    let m = fold(&[
        at(
            "00:15:14",
            "You purchased 20 Gold Bar from Jeweler Anvo for  210 platinum.",
        ),
        at(
            "00:15:20",
            "You purchased 2 Gold Bar from Jeweler Bex for  21 platinum.",
        ),
        at(
            "00:18:44",
            "You receive 141 platinum from Jeweler Bex for the Silver Malachite Ring(s).",
        ),
        at("00:18:50", "You receive 6 gold from Jeweler Anvo."),
    ]);
    assert_eq!(state(&m)["bought"][0]["merchant"], "Jeweler Bex");
    assert_eq!(
        state(&m)["merchants"],
        json!([{ "merchant": "Jeweler Anvo", "ts": 1786752914000i64 }, { "merchant": "Jeweler Bex", "ts": 1786753124000i64 }])
    );
}

#[test]
fn a_depot_draw_states_what_is_left() {
    assert_eq!(
        consumed_of("Consumed 2 x Enchanted Gold Bar (leaving 21) from your personal depot."),
        Some(Consumed {
            qty: 2,
            item: "Enchanted Gold Bar",
            left: 21
        })
    );
    assert_eq!(
        consumed_of("You have deposited 4 Ruby to your personal depot."),
        None
    );
    let m = fold(&[
        at(
            "00:15:14",
            "Consumed 1 x Malachite (leaving 67) from your personal depot.",
        ),
        at(
            "00:15:14",
            "Consumed 2 x Enchanted Gold Bar (leaving 21) from your personal depot.",
        ),
        at(
            "00:15:20",
            "Consumed 1 x Malachite (leaving 66) from your personal depot.",
        ),
    ]);
    assert_eq!(
        state(&m)["depot"],
        json!([
            { "item": "Malachite", "left": 66, "ts": 1786752920000i64 },
            { "item": "Enchanted Gold Bar", "left": 21, "ts": 1786752914000i64 }
        ])
    );
}

#[test]
fn a_line_that_changes_nothing_does_not_announce() {
    let mut m = fold(&[at("00:15:14", RAISE_4), at("00:15:14", MADE)]);
    let (before, cursor) = (state(&m), m.published_seq());
    read(
        &mut m,
        &[
            at("00:15:20", TRIVIAL),
            at("00:15:30", RAISE_4),
            at("00:15:40", "You say, 'hello'"),
        ],
    );
    assert_eq!(state(&m), before);
    assert_eq!(m.published_seq(), cursor);
}
