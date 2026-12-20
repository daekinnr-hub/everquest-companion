# Succor points: the /loc list and the wiki edits (2026-12-18, fork #42)

Status: waiting on the owner (his trip). Nothing in the app changes by hand: the owner takes the /locs below in
game, edits the wiki, and the next wiki delta brings the points in. Values below are the caches of 2026-12-18
(`scripts/sources/cache/pages`, the item cache); none is guessed.

## 1. The two wiki sources

The app reads the zone page first, then the Travel Guide for a zone whose page has no usable row. An exact
`0, 0` in either is read as no data. Numbers are in `/loc` order: the first number, then the second.

- **The zone page's infobox row `Succor/Evacuate:`.** Edit link: `https://eqlwiki.com/index.php?title=<Zone_Page>&action=edit`.
  A real row (Karnor's Castle), as it stands in the page:

  ```
  ! '''Succor/Evacuate:'''
  | 18, 302 (Zone line to Dreadlands)
  ```

  A page for several zones names each one, `<br>` between (Freeport, Kaladim, Neriak):

  ```
  | ''North Kaladim'' 494, 300 (South of the Pottery Wheel)<br>
  ''South Kaladim'' -18, -2 (Zone line to Butcherblock Mountains)
  ```

- **The Travel Guide's "Evacuate Locations" table** (where Egress, Succor, Abscond and Evacuate land, one row per
  zone). Edit link: https://eqlwiki.com/index.php?title=Travel_Guide&action=edit (the section "Evacuate Locations").
  A real row:

  ```
  | Kunark || [[Karnor's Castle]] || {{Loc | Karnor's Castle | 18, 302}} || Zone line to Dreadlands
  ```

## 2. The /loc list, in travel order

How to take one: stand in the zone, Pick Difficulty (any tier), and type `/loc` at once, before moving. The log
keeps the line `Your Location is A, B, C`; the wiki takes `A, B` in that order. Fill the last column.

The order goes from north Antonica south and east, then Faydwer, then Kunark. Change it to fit your ports.

The walk north (the app's zone map): Surefall Glade, Qeynos Hills, Blackburrow, Everfrost Peaks, then Halas; Permafrost Keep also opens off Everfrost Peaks, so take Halas and Permafrost on the same trip.

Closest port: worked out with the app's own Closest port routes (`main/zonePorts`, `shared/zoneTravel`, `shared/travelRoute`,
`shared/routeTime`) on your map packs and client spell file, over the rituals in your spellbook export of 2026-12-17
(the owner's spellbook export, every loadout's rituals); item ports left out; times at run speed (39/s), none where a
zone line on the way is not placed on its map. For Halas the app's quickest is Timorous Deep's portal room, not the walk above.

| # | Zone | Why | Zone page says | Travel Guide says | Closest port | Your /loc |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Surefall Glade | sources disagree | 0, 0 | -66, 137 | Ring of Surefall Glade (Ritual): lands here | |
| 2 | Halas | no point | 0, 0 | 0, 0 | Ring of Butcherblock (Ritual) to Butcherblock Mountains, translocator to Timorous Deep → portal to Halas | |
| 3 | Permafrost Keep | no point | 0, 0 | 0, 0 | Ring of Surefall Glade (Ritual) to Surefall Glade, walk Qeynos Hills → Blackburrow → Everfrost Peaks → Permafrost Keep (~4:54 run) | |
| 4 | The Arena | sources disagree | -11, -824 | -41, 461 | Ring of North Karana (Ritual) to The Northern Plains of Karana, walk The Southern Plains of Karana → Lake Rathetear → The Arena (~6:10 run) | |
| 5 | Rathe Mountains | sources disagree | -757, 650 | 3825, 1831 | Cazic Temple Gate (Ritual) to Cazic-Thule, walk The Feerrott → The Rathe Mountains (~1:54 run) | |
| 6 | The Lair of the Splitpaw | sources disagree | -122, 63 | -79, -7 | Ring of North Karana (Ritual) to The Northern Plains of Karana, walk The Southern Plains of Karana → The Lair of the Splitpaw (~2:50 run) | |
| 7 | Eastern Plains of Karana | sources disagree | 15, 865 | 0, 0 | Succor: East Karana (Ritual): lands here | |
| 8 | Highpass Hold | sources disagree | 164, 74 | -14, -104 | Ring of Misty Thicket (Ritual) to Misty Thicket, walk Rivervale → Kithicor Forest → Highpass Hold (~1:27 run) | |
| 9 | Misty Thicket | no point | 0,0 | 0, 0 | Ring of Misty Thicket (Ritual): lands here | |
| 10 | East Commonlands | sources disagree | 8, 4947 | 9, -1485 | North Ro Gate (Ritual) to The Northern Desert of Ro, walk East Commonlands (~1:00 run) | |
| 11 | Nektulos Forest | sources disagree | -1201, --259 | 2055, -701 | Nektulos Gate (Ritual): lands here | |
| 12 | Neriak Palace | no point | not on the Neriak page | no row | Ring of Toxxulia (Ritual) to Toxxulia Forest, walk Paineel → The Ruins of Old Paineel → portal to Neriak - Third Gate → walk Neriak Palace | |
| 13 | East Freeport | sources disagree | -599, -1023 | -1097, -648 | North Ro Gate (Ritual) to The Northern Desert of Ro, walk East Freeport (~1:09 run) | |
| 14 | Plane of Sky | no point | "Island 1 near the Key Master", no numbers | struck through: "Does not work in this zone" | Alter Plane: Sky (Ritual): lands here | |
| 15 | Northern Desert of Ro | sources disagree | 1904, 1575 | 3537, 299 | North Ro Gate (Ritual): lands here | |
| 16 | Oasis of Marr | sources disagree | 450, 904 | 490, 903 | Ring of South Ro (Ritual) to The Southern Desert of Ro, walk The Oasis of Marr (~1:03 run) | |
| 17 | Southern Desert of Ro | sources disagree | -1044, 124 | 1265, 286 | Ring of South Ro (Ritual): lands here | |
| 18 | North Kaladim | sources disagree | 494, 300 | 414, -267 | Ring of Butcherblock (Ritual) to Butcherblock Mountains, walk South Kaladim → North Kaladim (~2:39 run) | |
| 19 | Veksar | no point | no row in our caches | no row | Circle of the Emerald Jungle (Ritual) to The Emerald Jungle, walk The Field of Bone → Cabilis → Lake of Ill Omen → Veksar (~7:48 run) | |
| 20 | Howling Stones | no point | 0, 0, 0 | 0, 0 | Skyfire Mountains Portal (Ritual) to Skyfire Mountains, walk The Overthere → Howling Stones (~3:32 run) | |
| 21 | Chardok: The Halls of Betrayal | no point | no row in our caches | no row | Skyfire Mountains Portal (Ritual) to Skyfire Mountains, walk The Burning Wood → Chardok → Chardok: The Halls of Betrayal (~4:05 run) | |

Every other zone in the classic and Kunark eras has a point that both sources agree on, within 30 units, or that
only one source states.

## 3. The edit list

For each zone, the line as it stands on each page. Replace the numbers with your /loc; leave the words unless they
are wrong too. Edit both pages, so they agree.

1. **Halas.** Zone page https://eqlwiki.com/index.php?title=Halas&action=edit
   `| 0, 0 (Pier across the lake from the zone line to Everfrost)`. Travel Guide:
   `| Antonica || [[Halas]] || {{Loc | Halas | 0, 0}} || Pier across the lake from the zone line to Everfrost`.
   Replace with the /loc.
2. **Permafrost Keep.** Zone page https://eqlwiki.com/index.php?title=Permafrost&action=edit
   `| 0, 0 (Near the zone line to Everfrost Peaks)`. Travel Guide:
   `| Antonica || [[Permafrost]] || {{Loc | Permafrost | 0, 0}} || Near the zone line to Everfrost`.
   Replace with the /loc.
3. **Surefall Glade.** Zone page https://eqlwiki.com/index.php?title=Surefall_Glade&action=edit
   `| 0, 0 (Outside the tunnel to Qeynos Hills)`. Travel Guide:
   `| Antonica || [[Surefall Glade]] || {{Loc | Surefall Glade | -66, 137}} || Outside the tunnel to Qeynos Hills`.
   Replace with the /loc.
4. **The Arena.** Zone page https://eqlwiki.com/index.php?title=The_Arena&action=edit
   `| -11, -824 (Lake Rathetear zone line)`. Travel Guide:
   `| Antonica || [[The Arena]] || {{Loc | The Arena | -41, 461}} || The center of the arena`.
   Replace with the /loc.
5. **Rathe Mountains.** Zone page https://eqlwiki.com/index.php?title=Rathe_Mountains&action=edit
   `| -757, 650 (North of Froglok starting area)`. Travel Guide:
   `| Antonica || [[Rathe Mountains]] || {{Loc | Rathe Mountains | 3825, 1831}} || Zone line to Lake Rathetear`.
   Replace with the /loc.
6. **The Lair of the Splitpaw.** Zone page https://eqlwiki.com/index.php?title=Splitpaw_Lair&action=edit
   `| -122, 63 (Zone line to South Karana)`. Travel Guide:
   `| Antonica || [[Splitpaw Lair]] || {{Loc | Splitpaw Lair | -79, -7}} || Zone line to South Karana`.
   Replace with the /loc.
7. **Eastern Plains of Karana.** Zone page https://eqlwiki.com/index.php?title=Eastern_Plains_of_Karana&action=edit
   `| 15, 865 (On the bridge to North Karana)`. Travel Guide:
   `| Antonica || [[Eastern Plains of Karana]] || {{Loc | Eastern Plains of Karana | 0, 0}} || East of the bridge to North Karana`.
   Replace with the /loc.
8. **Highpass Hold.** Zone page https://eqlwiki.com/index.php?title=Highpass_Hold&action=edit
   `| 164, 74 (Northeast of High Keep)`. Travel Guide:
   `| Antonica || [[Highpass Hold]] || {{Loc | Highpass Hold | -14, -104}} || Zone line to High Keep`.
   Replace with the /loc.
9. **Misty Thicket.** Zone page https://eqlwiki.com/index.php?title=Misty_Thicket&action=edit
   `| 0,0 (Just outside the wall)`. Travel Guide:
   `| Antonica || [[Misty Thicket]] || {{Loc | Misty Thicket | 0, 0}} || Just outside the wall`.
   Replace with the /loc.
10. **East Commonlands.** Zone page https://eqlwiki.com/index.php?title=East_Commonlands&action=edit
    `| 8, 4947 (West Freeport zoneline)`. Travel Guide:
    `| Antonica || [[East Commonlands]] || {{Loc | East Commonlands | 9, -1485}} || Zone line to West Freeport`.
    Replace with the /loc.
11. **Nektulos Forest.** Zone page https://eqlwiki.com/index.php?title=Nektulos_Forest&action=edit
    `| -1201, --259 (Southeast of the bridge)`. Travel Guide:
    `| Antonica || [[Nektulos Forest]] || {{Loc | Nektulos Forest | 2055, -701}} || Outside the gates of Neriak`.
    Replace with the /loc.
12. **Neriak Palace.** Zone page https://eqlwiki.com/index.php?title=Neriak&action=edit: its row names Foreign
    Quarter, Commons and Third Gate only; add a line `''Neriak Palace'' <your /loc> (<where>)` after a `<br>`.
    Travel Guide: no row; add one beside the other Neriak rows, in their layout. Replace with the /loc.
13. **East Freeport.** Zone page https://eqlwiki.com/index.php?title=Freeport&action=edit, the East Freeport line
    of its row: `''East Freeport'' -599, -1023 (East of the newbie yard gate along the East wall)`. Travel Guide:
    `| Antonica || [[Freeport|Freeport - East Freeport]] || {{Loc | East Freeport | -1097, -648}} || Zone line to North Ro`.
    Replace with the /loc.
14. **Plane of Sky.** Zone page https://eqlwiki.com/index.php?title=Plane_of_Sky&action=edit
    `| Island 1 near the [[Key Master]]`. Travel Guide:
    `| Planes || [[Plane of Sky]] || <strike>{{Loc | Plane of Sky | 1415, 614}}</strike> || Does not work in this zone`.
    If Pick Difficulty moves you, replace with the /loc; if not, leave both.
15. **Northern Desert of Ro.** Zone page https://eqlwiki.com/index.php?title=The_Northern_Desert_of_Ro&action=edit
    `| 1904, 1575 (Tunnel opening to [[East Commonlands]])`. Travel Guide:
    `| Antonica || [[Northern Desert of Ro]] || {{Loc | Northern Desert of Ro | 3537, 299}} || Zone line to East Freeport`.
    Replace with the /loc.
16. **Oasis of Marr.** Zone page https://eqlwiki.com/index.php?title=Oasis_of_Marr&action=edit
    `| 450, 904 (Northwest corner of the lake)`. Travel Guide:
    `| Antonica || [[Oasis of Marr]] || {{Loc | Oasis of Marr | 490, 903}} || By the lake`.
    Replace with the /loc.
17. **Southern Desert of Ro.** Zone page https://eqlwiki.com/index.php?title=Southern_Desert_of_Ro&action=edit
    `| -1044, 124 (On top of the Wizard portal)`. Travel Guide:
    `| Antonica || [[Southern Desert of Ro]] || {{Loc | Southern Desert of Ro | 1265, 286}} || Zone line to Oasis of Marr`.
    Replace with the /loc.
18. **North Kaladim.** Zone page https://eqlwiki.com/index.php?title=Kaladim&action=edit, the North Kaladim line
    of its row: `''North Kaladim'' 494, 300 (South of the Pottery Wheel)<br>`. Travel Guide:
    `| Faydwer || [[Kaladim | Kaladim - North Kaladim]] || {{Loc | North Kaladim | 414, -267}} || Eastern zone line to South Kaladim`.
    Replace with the /loc.
19. **Veksar.** No zone page row in our caches: find its page with https://eqlwiki.com/index.php?search=Veksar
    and add the infobox row in the layout of section 1. Travel Guide: add a Kunark row. Replace with the /loc.
20. **Howling Stones.** Zone page https://eqlwiki.com/index.php?title=Howling_Stones&action=edit
    `| 0, 0, 0 (Entrance)`. Travel Guide:
    `| Kunark || [[Howling Stones|Howling Stones / Charasis]] || {{Loc | Howling Stones | 0, 0}} || Zone-in`.
    Replace with the /loc.
21. **Chardok: The Halls of Betrayal.** No zone page row in our caches: find its page with
    https://eqlwiki.com/index.php?search=Halls+of+Betrayal and add the row; the Travel Guide has a Kunark row for
    Chardok only (`{{Loc | Chardok | 119, 859}}`), so add one for this zone. Replace with the /loc.

## 4. After the wiki edits

The next wiki delta (`scripts/community/wiki-delta.sh`) re-reads the edited pages and regenerates
`src/shared/succorPoints.json` (`gen-succor-points.mts`, then its `--check`), naming each zone whose point changed.
