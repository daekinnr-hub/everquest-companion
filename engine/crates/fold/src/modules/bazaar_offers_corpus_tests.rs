//! The offer reader over a whole chat corpus, for measuring a change to its rules. Ignored: it needs a
//! corpus file, named by `OFFERS_CORPUS`.

use super::{scroll_index, scroll_offers};
use crate::modules::bazaar_parse::ItemIndex;

fn item_names() -> Vec<String> {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../src/main/data/items.json"
    );
    let db: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let items = db["items"].as_object().unwrap().values();
    items
        .filter_map(|e| e["page"].as_str().map(str::to_string))
        .collect()
}

/// Every chat line of the corpus read as the app would: `OFFERS_CORPUS=<chat lines> [OFFERS_ITEMS=1]
/// cargo test --release -p fold offers_corpus -- --ignored --nocapture`. With `OFFERS_ITEMS` every
/// item counts as a scroll, so the words are measured on every giveaway and sale people post.
#[test]
#[ignore]
fn offers_corpus() {
    let corpus = std::env::var("OFFERS_CORPUS").expect("OFFERS_CORPUS");
    let db = eqlog::spelldb::shared();
    let spells = db.spells.iter().map(|s| s.name.as_str());
    let start = std::time::Instant::now();
    let ix = if std::env::var("OFFERS_ITEMS").is_ok() {
        ItemIndex::new(item_names()).all_as_scrolls()
    } else {
        scroll_index(item_names(), spells)
    };
    eprintln!("index {:?}", start.elapsed());
    let (mut lines, mut offering) = (0, 0);
    for l in std::fs::read_to_string(corpus).unwrap().lines() {
        let Some((lead, said)) = l.split_once(", '") else {
            continue;
        };
        lines += 1;
        let msg = said.trim_end().trim_end_matches('\'');
        let offers = scroll_offers(msg, &ix);
        if offers.is_empty() {
            continue;
        }
        offering += 1;
        let said: Vec<String> = (offers.iter())
            .map(|o| format!("{:?} {} {:?}", o.deal, o.spell, o.price))
            .collect();
        let who = lead.split_once("] ").map_or(lead, |x| x.1);
        println!("OFFER\t{who}\t{msg}\t{}", said.join(" | "));
    }
    println!("lines {lines} offering {offering}");
}
