//! `auctionHouse` over the owner's real Auction House lines (2026-12-10 to 2026-12-16), through the
//! real parser. Other players' names are the repo's test names.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::auction_house::AuctionHouseModule;
use fold::EqModule;
use serde_json::{json, Value};

const SOLD: &str = "[Sat Dec 12 16:04:43 2026] Your Auction House listing of Spell: Aegis of Ro x18 sold for 1,350 platinum. After commission, 1,282 platinum has been sent to your parcels.";
const SOLD_TIER: &str = "[Thu Dec 10 20:35:37 2026] Your Auction House listing of Mrylokar's Greaves +2 x1 sold for 1,000 platinum. After commission, 950 platinum has been sent to your parcels.";
const PARCEL: &str = "[Sat Dec 12 16:04:43 2026] You have received a new parcel delivery containing 1282 platinum  from Auction House!";

fn read(m: &mut AuctionHouseModule, lines: &[&str]) {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            let ev = Event::from_json(ev.finish()).expect("a JSON object");
            m.on_event(&ev, false);
        }
    }
}

fn state(lines: &[&str]) -> Value {
    let mut m = AuctionHouseModule::new();
    read(&mut m, lines);
    m.snapshot()["state"].clone()
}

/// A row without its clock, which the first test pins.
fn bare(state: &Value) -> Vec<Value> {
    let rows = state["rows"].as_array().expect("rows").clone();
    (rows.into_iter())
        .map(|mut r| {
            let r = r.as_object_mut().expect("a row");
            for k in ["ts", "day", "at"] {
                r.remove(k);
            }
            json!(r)
        })
        .collect()
}

#[test]
fn a_sale_while_playing_names_the_item_and_both_amounts_and_its_pickup_settles_it() {
    let s = state(&[SOLD, PARCEL]);
    let row = &s["rows"][0];
    assert_eq!(row["day"], "2026-12-12");
    assert_eq!(row["at"], "16:04:43");
    assert_eq!(
        bare(&s),
        [
            json!({ "kind": "sale", "item": "Spell: Aegis of Ro", "tier": 0, "count": 18, "gross": 1350, "net": 1282 })
        ],
        "the parcel line adds nothing"
    );
    let s = state(&[
        SOLD,
        PARCEL,
        "[Sat Dec 12 16:20:00 2026] Klok Koglin hands you the Money (1282p) that was sent from Auction House.",
    ]);
    assert_eq!(s["rows"].as_array().unwrap().len(), 1, "one sale, not two");
    assert_eq!(
        s["rows"][0]["paid"].as_i64().unwrap() - s["rows"][0]["ts"].as_i64().unwrap(),
        917_000
    );
}

#[test]
fn money_no_sale_line_explains_is_a_sale_made_while_away() {
    let s = state(&[
        SOLD_TIER,
        "[Fri Dec 11 19:20:00 2026] Trooper Zishrin hands you the Money (950p) that was sent from Auction House.",
        "[Fri Dec 11 19:20:00 2026] Trooper Zishrin hands you the Money (95p) that was sent from Auction House.",
        "[Fri Dec 11 19:20:00 2026] Trooper Zishrin hands you the Money (95p) that was sent from Auction House.",
    ]);
    let rows = bare(&s);
    assert_eq!(rows.len(), 3);
    assert_eq!(rows[0]["item"], "Mrylokar's Greaves");
    assert_eq!(rows[0]["tier"], 2);
    for away in &rows[1..] {
        assert_eq!(away["net"], 95);
        assert!(away.get("item").is_none() && away.get("gross").is_none());
        assert!(away["paid"].is_i64());
    }
}

const BOUGHT: [&str; 4] = [
    "[Thu Dec 10 17:54:27 2026] You have received a new parcel delivery containing 4 Spell: Manastorm from Auction House!",
    "[Thu Dec 10 17:54:27 2026] You send80 platinum to Soandso.",
    "[Thu Dec 10 17:54:27 2026] You successfully purchased 4 Spell: Manastorm(s) from Soandso. The item has been sent to your parcels.",
    "[Thu Dec 10 17:55:00 2026] Trooper Zishrin hands you the stack of 4 Spell: Manastorm that was sent from Auction House.",
];

#[test]
fn a_purchase_takes_its_price_from_the_payment_line_before_it() {
    assert_eq!(
        bare(&state(&BOUGHT)),
        [
            json!({ "kind": "buy", "item": "Spell: Manastorm", "tier": 0, "count": 4, "gross": 80, "who": "Soandso" })
        ]
    );
    let comma = "[Thu Dec 10 17:54:27 2026] You send1,250 platinum to Soandso.";
    assert_eq!(state(&[comma, BOUGHT[2]])["rows"][0]["gross"], 1250);
    let other = "[Thu Dec 10 17:54:27 2026] You send 80 platinum to Nobody.";
    assert!(
        state(&[other, BOUGHT[2]])["rows"][0].get("gross").is_none(),
        "platinum handed to somebody else is not this price"
    );
}

const DOWN: [&str; 3] = [
    "[Tue Dec 15 20:04:55 2026] Your listing has been taken down. The item is on its way to your parcels.",
    "[Tue Dec 15 20:04:55 2026] You have received a new parcel delivery containing 3 Spell: Aegis from Auction House!",
    "[Tue Dec 15 20:05:10 2026] Trooper Zishrin hands you the stack of 3 Spell: Aegis that was sent from Auction House.",
];

#[test]
fn a_take_down_is_named_by_the_parcel_after_it_and_listings_are_only_counted() {
    let mut lines = DOWN.to_vec();
    lines.push("[Tue Dec 15 20:06:00 2026] Your item is now listed at the Auction House.");
    lines.push("[Tue Dec 15 20:06:30 2026] Your listing's price has been changed.");
    let s = state(&lines);
    assert_eq!(
        bare(&s),
        [json!({ "kind": "down", "item": "Spell: Aegis", "tier": 0, "count": 3 })]
    );
    assert_eq!(s["listed"], 1);
}

#[test]
fn a_sale_s_money_landing_between_a_take_down_and_its_parcel_does_not_name_it() {
    // The parcel line came a second after the take-down twice in the owner's log (2026-12-15).
    let s = state(&[
        "[Sat Dec 12 16:04:42 2026] Your listing has been taken down. The item is on its way to your parcels.",
        SOLD,
        PARCEL,
        "[Sat Dec 12 16:04:43 2026] You have received a new parcel delivery containing 3 Spell: Aegis from Auction House!",
    ]);
    let rows = bare(&s);
    assert_eq!(
        rows[0],
        json!({ "kind": "down", "item": "Spell: Aegis", "tier": 0, "count": 3 })
    );
    assert_eq!(rows[1]["net"], 1282);
}

#[test]
fn two_equal_sales_in_one_second_are_two_sales_and_their_money_settles_both() {
    let picked = "[Sat Dec 12 16:20:00 2026] Klok Koglin hands you the Money (1282p) that was sent from Auction House.";
    let s = state(&[SOLD, PARCEL, SOLD, PARCEL, picked, picked]);
    let rows = s["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 2);
    assert!(rows
        .iter()
        .all(|r| r["paid"].is_i64() && r["item"] == "Spell: Aegis of Ro"));
}

/// A restart in the middle of the log: the state saved at any line and read back goes on as if it
/// never stopped, the sale waiting for its money and the take-down waiting for its name included.
#[test]
fn a_restart_at_any_line_changes_nothing() {
    let mut lines = vec![SOLD, SOLD_TIER, SOLD];
    lines.extend(BOUGHT);
    lines.extend(DOWN);
    lines.push("[Tue Dec 15 21:00:00 2026] Klok Koglin hands you the Money (1282p) that was sent from Auction House.");
    lines.push("[Tue Dec 15 21:00:00 2026] Klok Koglin hands you the Money (71p) that was sent from Auction House.");
    let whole = state(&lines);
    for cut in 0..=lines.len() {
        let mut first = AuctionHouseModule::new();
        read(&mut first, &lines[..cut]);
        let mut saved = Vec::new();
        first.save_state(&mut saved).expect("saves");
        let mut second = AuctionHouseModule::new();
        second.restore_state(&saved).expect("restores");
        read(&mut second, &lines[cut..]);
        assert_eq!(second.snapshot()["state"], whole, "cut at line {cut}");
    }
}

/// The clock put back an hour (or a trip west): sales in the hour read twice are all new ones.
#[test]
fn a_clock_set_back_loses_no_sale() {
    let s = state(&[
        SOLD,
        "[Sat Dec 12 15:04:43 2026] Your Auction House listing of Malo x1 sold for 100 platinum. After commission, 95 platinum has been sent to your parcels.",
        "[Sat Dec 12 15:30:00 2026] Klok Koglin hands you the Money (1282p) that was sent from Auction House.",
        "[Sat Dec 12 15:30:00 2026] Klok Koglin hands you the Money (475p) that was sent from Auction House.",
    ]);
    let rows = s["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 3);
    assert!(
        rows[0]["paid"].is_i64(),
        "settled though its money is stamped earlier"
    );
    assert_eq!(rows[1]["item"], "Malo");
    assert_eq!(rows[2]["net"], 475);
}

#[test]
fn a_merchant_s_latest_offer_is_kept_per_name_and_an_offer_of_nothing_is_not() {
    let s = state(&[
        "[Sat Dec 12 12:00:00 2026] Klok Sass told you, 'I'll give you 50 platinum per Spell: Aegis of Ro'",
        "[Sat Dec 12 12:00:05 2026] Klok Sass told you, 'I'll give you 53 platinum 5 gold 6 silver 9 copper per Spell: Aegis of Ro'",
        "[Sat Dec 12 12:00:09 2026] Klok Sass told you, 'I'll give you absolutely nothing for the Rusty Dagger.'",
        "[Sat Dec 12 12:00:12 2026] Klok Sass told you, 'I'll give you 4 platinum for the Noble's Robes +4.'",
    ]);
    let offers: Vec<_> = (s["merchant"].as_array().unwrap().iter())
        .map(|m| (m["item"].as_str().unwrap(), m["copper"].as_i64().unwrap()))
        .collect();
    assert_eq!(
        offers,
        [("Noble's Robes +4", 4_000), ("Spell: Aegis of Ro", 53_569)]
    );
}

#[test]
fn the_same_stretch_read_twice_or_three_times_adds_nothing() {
    let mut lines = vec![
        "[Tue Dec 08 15:57:34 2026] There are currently 22 sellers with 347 items listed at the Auction House.",
        SOLD_TIER,
    ];
    lines.splice(1..1, BOUGHT);
    lines.extend([
        "[Fri Dec 11 19:20:00 2026] Trooper Zishrin hands you the Money (950p) that was sent from Auction House.",
        "[Fri Dec 11 19:20:00 2026] Trooper Zishrin hands you the Money (95p) that was sent from Auction House.",
        "[Fri Dec 11 19:20:00 2026] Trooper Zishrin hands you the Money (95p) that was sent from Auction House.",
        SOLD,
    ]);
    lines.extend(DOWN);
    let once = state(&lines);
    assert_eq!(once["rows"].as_array().unwrap().len(), 6);
    for times in [2, 3] {
        let again: Vec<&str> = lines
            .iter()
            .copied()
            .cycle()
            .take(lines.len() * times)
            .collect();
        assert_eq!(state(&again), once, "{times} times over");
    }
    // What comes after the second reading still counts.
    let mut more: Vec<&str> = lines.iter().chain(&lines).copied().collect();
    more.push("[Tue Dec 15 21:00:00 2026] Klok Koglin hands you the Money (1282p) that was sent from Auction House.");
    more.push("[Tue Dec 15 21:00:00 2026] Klok Koglin hands you the Money (71p) that was sent from Auction House.");
    let s = state(&more);
    assert_eq!(s["rows"].as_array().unwrap().len(), 7);
    assert!(s["rows"][4]["paid"].is_i64(), "the waiting sale is settled");
}

#[test]
fn a_sale_for_another_character_is_kept_and_never_waits_for_money_here() {
    let s = state(&[
        "[Sat Dec 12 13:48:24 2026] Your Auction House listing of Bone Chips x2 sold for 100 platinum. After commission, 95 platinum has been sent to Soandso's parcels.",
        "[Sat Dec 12 14:48:24 2026] Klok Koglin hands you the Money (95p) that was sent from Auction House.",
    ]);
    assert_eq!(s["rows"][0]["sentTo"], "Soandso");
    assert!(s["rows"][0].get("paid").is_none());
    assert_eq!(s["rows"].as_array().unwrap().len(), 2);
}

#[test]
fn players_talking_about_it_change_nothing() {
    let s = state(&[
        "[Sat Dec 12 13:48:24 2026] Soandso tells General:1, 'Your Auction House listing of Malo x1 sold for 100 platinum. After commission, 95 platinum has been sent to your parcels.'",
        "[Sat Dec 12 13:48:25 2026] Soandso tells you, 'hands you the Money (95p) that was sent from Auction House.'",
        "[Sat Dec 12 13:48:26 2026] The Auction House is closed.",
    ]);
    assert_eq!(
        s,
        json!({ "rows": [], "merchant": [], "listed": 0, "vendor": [] })
    );
}

/// The owner's whole history: `AH_LOG=<a file of his log lines> cargo test -p fold --test
/// auction_house_lines -- --ignored --nocapture` prints the totals the tab opens on.
#[test]
#[ignore = "needs AH_LOG"]
fn the_owners_log() {
    let path = std::env::var("AH_LOG").expect("AH_LOG names a file of log lines");
    let text = String::from_utf8_lossy(&std::fs::read(path).expect("the log")).into_owned();
    let lines: Vec<&str> = text.lines().map(|l| l.trim_end_matches('\r')).collect();
    let s = state(&lines);
    let rows = s["rows"].as_array().unwrap();
    let sum = |kind: &str, field: &str, away: Option<bool>| -> (usize, i64) {
        let of = rows
            .iter()
            .filter(|r| r["kind"] == kind && away.is_none_or(|a| a == r.get("item").is_none()));
        of.fold((0, 0), |(n, t), r| {
            (n + 1, t + r[field].as_i64().unwrap_or(0))
        })
    };
    println!(
        "sales {:?}, away {:?}",
        sum("sale", "net", None),
        sum("sale", "net", Some(true))
    );
    println!("purchases {:?}", sum("buy", "gross", None));
    println!(
        "taken down {:?}, listed {}",
        sum("down", "net", None).0,
        s["listed"]
    );
    println!(
        "merchant prices {}",
        s["merchant"].as_array().unwrap().len()
    );
    let vendor = s["vendor"].as_array().unwrap();
    let sold = vendor.iter().filter(|v| v.get("sold").is_some()).count();
    println!("vendor prices {}, with a sale {sold}", vendor.len());
    let unnamed = rows
        .iter()
        .filter(|r| r["kind"] == "down" && r.get("item").is_none());
    println!("take-downs with no name {}", unnamed.count());
    let unpaid = rows
        .iter()
        .filter(|r| r["kind"] == "buy" && r.get("gross").is_none());
    println!("purchases with no price {}", unpaid.count());
}

/// `vendor`'s rows as (item, offered for one, sold for one, sale count).
fn vendor(s: &Value) -> Vec<(String, Option<i64>, Option<i64>, Option<i64>)> {
    (s["vendor"].as_array().unwrap().iter())
        .map(|v| {
            (
                v["item"].as_str().unwrap().to_string(),
                v["offered"]["copper"].as_i64(),
                v["sold"]["copper"].as_i64(),
                v["sold"]["count"].as_i64(),
            )
        })
        .collect()
}

const ROBES_OFFER: &str = "[Sat Dec 12 12:00:12 2026] Klok Sass told you, 'I'll give you 4 platinum for the Noble's Robes +4.'";
const ROBES_SALE: &str =
    "[Sat Dec 12 12:00:13 2026] You receive 4 platinum from Klok Sass for the Noble's Robes +4(s).";

#[test]
fn a_sale_after_a_for_the_offer_is_one_item_at_its_coin() {
    let s = state(&[ROBES_OFFER, ROBES_SALE]);
    assert_eq!(
        vendor(&s),
        [("Noble's Robes +4".into(), Some(4_000), Some(4_000), Some(1))]
    );
    assert!(s["vendor"][0]["sold"]["ts"].is_i64());
}

#[test]
fn a_stack_sold_after_a_per_offer_is_priced_for_one_by_the_offer() {
    // The owner's log, 2026-08-20: 3,906 copper per Pearl, 7 platinum 8 gold 1 silver 2 copper for two.
    let s = state(&[
        "[Thu Aug 20 20:33:54 2026] Klok Koglin told you, 'I'll give you 3 platinum 9 gold 6 copper per Pearl'",
        "[Thu Aug 20 20:33:55 2026] You receive 7 platinum 8 gold 1 silver 2 copper from Klok Koglin for the Pearl(s).",
    ]);
    assert_eq!(
        vendor(&s),
        [("Pearl".into(), Some(3_906), Some(3_906), Some(2))]
    );
}

#[test]
fn a_sale_whose_count_cannot_be_told_is_left_out() {
    let s = state(&[
        // No offer before it.
        "[Sat Dec 12 12:00:00 2026] You receive 5 gold from Klok Sass for the Bone Chips(s).",
        // The offer came from another merchant.
        "[Sat Dec 12 12:01:00 2026] Klok Sass told you, 'I'll give you 3 copper per Pearl'",
        "[Sat Dec 12 12:01:01 2026] You receive 6 copper from Klok Koglin for the Pearl(s).",
        // Not a whole multiple of the offer.
        "[Sat Dec 12 12:02:00 2026] Klok Sass told you, 'I'll give you 3 copper per Ruby'",
        "[Sat Dec 12 12:02:01 2026] You receive 7 copper from Klok Sass for the Ruby(s).",
        // The offer is too old.
        "[Sat Dec 12 12:03:00 2026] Klok Sass told you, 'I'll give you 4 platinum for the Rusty Axe.'",
        "[Sat Dec 12 13:03:00 2026] You receive 4 platinum from Klok Sass for the Rusty Axe(s).",
    ]);
    let sold: Vec<_> = vendor(&s).into_iter().filter(|v| v.2.is_some()).collect();
    assert_eq!(sold, []);
}

#[test]
fn the_highest_offer_and_the_highest_sale_are_kept_whatever_came_last() {
    let s = state(&[
        "[Sat Dec 12 12:00:00 2026] Klok Sass told you, 'I'll give you 2 platinum for the Rusty Axe.'",
        "[Sat Dec 12 12:00:01 2026] You receive 2 platinum from Klok Sass for the Rusty Axe(s).",
        "[Sun Dec 13 12:00:00 2026] Klok Koglin told you, 'I'll give you 5 platinum for the Rusty Axe.'",
        "[Mon Dec 14 12:00:00 2026] Klok Sass told you, 'I'll give you 3 platinum for the Rusty Axe.'",
        "[Mon Dec 14 12:00:01 2026] You receive 3 platinum from Klok Sass for the Rusty Axe(s).",
        "[Tue Dec 15 12:00:00 2026] Klok Sass told you, 'I'll give you 1 platinum for the Rusty Axe.'",
        "[Tue Dec 15 12:00:01 2026] You receive 1 platinum from Klok Sass for the Rusty Axe(s).",
        "[Tue Dec 15 12:00:09 2026] Klok Sass told you, 'I'll give you absolutely nothing for the Rusty Axe.'",
    ]);
    assert_eq!(
        vendor(&s),
        [("Rusty Axe".into(), Some(5_000), Some(3_000), Some(1))]
    );
}

#[test]
fn vendor_prices_read_twice_are_the_same() {
    let once = state(&[ROBES_OFFER, ROBES_SALE]);
    let twice = state(&[ROBES_OFFER, ROBES_SALE, ROBES_OFFER, ROBES_SALE]);
    assert_eq!(once, twice);
}
