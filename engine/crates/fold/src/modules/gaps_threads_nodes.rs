//! The four node builders (talk, hand-ins, purchases, fights) and the upsert they share. Split out of
//! `gaps_threads_graph.rs` for the factoring bar (2026-12-06).

use super::*;

/// The node with `id`, made by `make` the first time; every later sighting adds its time.
fn upsert(
    nodes: &mut Vec<Node>,
    id: String,
    ts: i64,
    make: impl FnOnce(String) -> Node,
) -> &mut Node {
    match nodes.iter().position(|n| n.id == id) {
        Some(i) => {
            nodes[i].times.push(ts);
            &mut nodes[i]
        }
        None => {
            nodes.push(make(id));
            nodes.last_mut().expect("just pushed")
        }
    }
}

/// Greetings (a hail and its answer, or an unprompted `[keyword]` line) and asked keywords, each
/// distinct one once: hailing Doug three times is one greeting.
pub(super) fn talk_nodes(turns: &[Turn], nodes: &mut Vec<Node>) {
    let mut greetings: BTreeMap<(String, String), String> = BTreeMap::new();
    for t in turns {
        let first = t.replies[0].text.clone();
        let (kind, id) = match &t.said {
            Some(s) => (Kind::Ask, format!("ask:{}:{}", t.npc, s.to_lowercase())),
            None => {
                let n = greetings.len();
                let id = greetings
                    .entry((t.npc.clone(), first))
                    .or_insert_with(|| format!("greet:{}#{n}", t.npc))
                    .clone();
                (Kind::Greet, id)
            }
        };
        upsert(nodes, id, t.ts, |id| {
            let mut n = Node::new(id, kind, t.ts, &t.at, t.zone.as_ref());
            n.npc = Some(t.npc.clone());
            n.said.clone_from(&t.said);
            let you = match &t.said {
                Some(s) => s.clone(),
                None => format!("Hail, {}", t.npc),
            };
            n.lines.push(Line {
                who: "You".into(),
                text: you,
                ms: t.ts,
            });
            n.lines.extend(t.replies.iter().cloned());
            n
        });
    }
}

/// Hand-ins of the same items to the same NPC are one node, counted (six trades of two skulls each).
pub(super) fn hand_in_nodes(hs: &[HandIn], nodes: &mut Vec<Node>) {
    for h in hs {
        let mut set: Vec<&str> = h.items.iter().map(String::as_str).collect();
        set.sort_unstable();
        set.dedup();
        let id = format!("handin:{}:{}", h.npc, set.join("+"));
        let node = upsert(nodes, id, h.ts, |id| {
            let mut n = Node::new(id, Kind::HandIn, h.ts, &h.at, h.zone.as_ref());
            n.npc = Some(h.npc.clone());
            n.lines.clone_from(&h.replies);
            n.factions.clone_from(&h.factions);
            n.achievements.clone_from(&h.achievements);
            n
        });
        node.experience |= h.experience;
        let mut this: BTreeMap<String, u32> = BTreeMap::new();
        for i in &h.items {
            *node.items.entry(i.clone()).or_insert(0) += 1;
            *this.entry(i.clone()).or_insert(0) += 1;
        }
        if node.trades == 0 {
            node.per_trade = this;
        } else {
            for (k, v) in &this {
                node.per_trade
                    .entry(k.clone())
                    .and_modify(|n| *n = (*n).min(*v))
                    .or_insert(*v);
            }
        }
        node.trades += 1;
        for g in &h.given {
            *node.rewards.entry(g.clone()).or_insert(0) += 1;
        }
    }
}

/// Purchases, each item from each merchant once, counted.
pub(super) fn buy_nodes(talk: &VecDeque<Raw>, nodes: &mut Vec<Node>) {
    for r in talk {
        if let Raw::Buy { npc, item, ts, at } = r {
            let node = upsert(nodes, format!("buy:{npc}:{item}"), *ts, |id| {
                let mut n = Node::new(id, Kind::Buy, *ts, at, None);
                n.npc = Some(npc.clone());
                n
            });
            *node.items.entry(item.clone()).or_insert(0) += 1;
        }
    }
}

/// Loots of an item some hand-in took, and the kills of the mob that dropped it.
pub(super) fn fight_nodes(fight: &VecDeque<Fight>, nodes: &mut Vec<Node>) {
    let handed: HashSet<String> = nodes
        .iter()
        .filter(|n| n.kind == Kind::HandIn)
        .flat_map(|n| n.items.keys().cloned())
        .collect();
    for f in fight {
        if let Fight::Loot { item, mob, ts, at } = f {
            if handed.contains(item) {
                let node = upsert(nodes, format!("loot:{mob}:{item}"), *ts, |id| {
                    let mut n = Node::new(id, Kind::Loot, *ts, at, None);
                    n.mob = Some(mob.clone());
                    n
                });
                *node.items.entry(item.clone()).or_insert(0) += 1;
            }
        }
    }
    let loots: Vec<(String, i64, i64)> = nodes
        .iter()
        .filter(|n| n.kind == Kind::Loot)
        .filter_map(|n| Some((n.mob.clone()?, n.first(), *n.times.iter().max()?)))
        .collect();
    for (mob, first, last) in loots {
        for f in fight {
            if let Fight::Kill {
                mob: m,
                ts,
                at,
                zone,
            } = f
            {
                if *m == mob && *ts >= first - KILLS_BEFORE_MS && *ts <= last {
                    let node = upsert(nodes, format!("kill:{mob}"), *ts, |id| {
                        let mut n = Node::new(id, Kind::Kill, *ts, at, zone.as_ref());
                        n.mob = Some(mob.clone());
                        n
                    });
                    node.count += 1;
                }
            }
        }
    }
}
