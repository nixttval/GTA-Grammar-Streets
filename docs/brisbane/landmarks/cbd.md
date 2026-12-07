# CBD, Spring Hill and Petrie Terrace landmarks: dossier (R1b)

The machine-readable companion is `cbd.json` (same folder), which uses the same building keys as `bgs.json`. Licence terms for Google and Cesium photorealistic tiles are in `tile-terms.md`.

Area: bbox SW -27.4780,153.0120 to NE -27.4480,153.0330. Coordinates are in game metres: +X east, -Z north (z grows to the south), origin lat -27.4635 lon 153.0210.

## Counts

| set | count |
|---|---|
| matched buildings | **147** (37 curated + 110 auto-extracted) |
| distinct map.json ids assigned | **193** |
| ids shared between entries | none |
| unmatched | **90** (12 are not buildings; 41 have a "probable" footprint that was deliberately not adopted) |

## Method and confidence

**Discovery.**
- Wikipedia `list=geosearch` over the bbox found 351 articles.
- Wikidata CirrusSearch `nearcoord:2500m` around -27.4630,153.0225 found 782 items; adding `haswbstatement:P2967` (Queensland Heritage Register id) found 260.
- `wbgetentities` fetched claims for 791 QIDs: P31, P186 material, P2048 height, P1101 floors, P625 coords, P2967 QHR id, P149 style, P84 architect.
- Within the bbox that left 495 items, filtered to 263 building-like candidates (about 160 with a QHR id). After dropping demolished, non-building and duplicate items, 235 went into the matcher.
- `query.wikidata.org` (SPARQL) is blocked by the proxy, so the API search stood in for it.

**Text.**
- Raw wikitext for 266 articles came from the MediaWiki API: infobox fields plus the "Description" sections.
- The Queensland Heritage Register pages were **not read directly**. `apps.des.qld.gov.au` redirects to the root of `qhr.detsi.qld.gov.au`, which the proxy blocks. Most QHR-listed Wikipedia articles are CC-BY transcriptions of the register entries, so they stand in for it.
- Wikidata coverage among the 263 candidates: P1101 floors on 37, P2048 height on 2, P186 material on 4. These are carried into `cbd.json` `wikidata{}`, and P1101 is the storeys fallback. Heights come mainly from **"List of tallest buildings in Brisbane"**; its parsed table has 21 rows, all 150 m or taller.

**Matching** to `public/data/brisbane/map.json` takes the first rule that applies:
1. **osm-tag:** the OSM element carries `wikidata=<QID>`. 92 map.json buildings carry a wikidata tag in `tools/brisbane/cache/osm.json`.
2. **name:** the OSM name matches within 150 m. Generic words do not count, and exact names beat substring matches.
3. **address:** the infobox street number and street equal map.json `addrNum` and `addrStreet` within 250 m. The number must have the same parity and range spans must be 12 or fewer.

Then:
- matched outlines are expanded to their `building:part` records and to every id carrying the same map.json `landmark` tag;
- a building that OSM tags with a *different* QID is never taken by name or address.

**Point-in-polygon alone is never used.** Wikidata points have 4-decimal precision (about 10 m) and CBD lots are 10–20 m wide, and it fails in practice. For example, the Old Windmill's point falls in the Tower Mill Hotel, and Old St Stephen's falls in the new Cathedral. Such footprints are listed under `unmatched[].probableOsmIds` only. Two curated entries were confirmed by extra OSM tags instead of a name:
- Lands Administration Building: `addr 130 William Street`, and OSM's Treasury hotel tag.
- 443 Queen St: `building:levels=47` equals the listed 47 floors.

**Tiers.**
- **curated** (37): the landmarks named in the task plus the main towers. Each was hand-checked, with materials, roof and storeys taken from the article text. Markers: [S] = stated in a source, [I] = my estimate.
- **auto** (110): materials are keyword-extracted from description sentences, which are kept in `materialEvidence`. The hex values are a palette lookup. Lower confidence.

**Hex colours are all estimates.** One photo was measured: Parliament House, Commons `File:QueenslandBuilding0005.jpg`. A part-shaded facade patch gave `#a7877f`, lightened by eye. The other thumbnail downloads from `upload.wikimedia.org` failed: 6 of the first 7 attempts got no response (curl status 000, probably rate-limited), so the job was stopped. A follow-up should k-means Commons photos, as R1a did for BGS.

Auto-tier palette (all [I]):

| material | wall hex |
|---|---|
| Helidon/Brisbane sandstone or freestone | `#d6c3a0` |
| Woogaroo sandstone | `#c8a78c` |
| Brisbane tuff (porphyry) | `#a8908a` |
| Benedict stone | `#e0d6bd` |
| face brick | `#9a5640` |
| render | `#e3dac6` |
| granite | `#8d8a86` |
| painted timber | `#efece4` |
| concrete | `#bdb8ae` |
| glass | `#8fa6b3` |

| roof material | hex |
|---|---|
| slate | `#4c5157` |
| terracotta tile | `#a8553a` |
| copper patina | `#6f8f7c` |
| corrugated or sheet metal | `#8f969a` |

## Corrections to the current map.json and renderer guesses

- **Parliament House (8040447):**
  - `style: glass` is wrong. It is **Woogaroo sandstone**, a warm pinkish buff: `#c8a78c`, sampled.
  - The roof is **sheet copper** (1980s) in curved mansards, a dome-like pavilion roof at the George/Alice corner and pyramidal mansards with iron cresting.
  - In the one photo checked, uploaded 2008 and possibly older, the copper reads dark brown-mauve (`#6a5552`). Its current colour is **unverified**, so do not change `roofColour` on this alone.
  - It has 3 storeys over a raised basement.
  - The Parliamentary Annexe parts (482731560, 482731561, 8486993) are a separate 1979 tower and should not inherit any of this.
- **Brisbane City Hall clock tower (243893440):**
  - `style: glass` is wrong. The tower is steel-framed and **clad in Helidon sandstone** like the hall.
  - Its top is an open belfry stage with a copper-roofed cupola.
  - Height: Wikipedia gives 87.47 m above ground; map.json has 85 m.
  - The hall 10836280 needs the **copper auditorium dome**, the largest in the southern hemisphere, and the Corinthian portico facing King George Square. The square is north-east of the hall, a direction derived from map.json.
- **Roma Street:** map.json tags `landmark=roma_station` on two ids. 482272245 is the 1873 heritage building: face brick, stone dressings, hipped slate roof, two-storey centre with one-storey wings. **234987262 is a busway platform** and should not get heritage styling.
- **Old Windmill (1384456307):**
  - A circular tapering tower in mock-ashlar render over stone (lower floors) and brick (upper floors). It is about 8.4 m in diameter at the base and 4.5 m at the top, and "about 16 m" tall excluding the time-ball mast.
  - It is topped by a cantilevered observation platform with an iron railing, a small hexagonal timber cabin and a time ball on a timber mast. It has no cap or sails.
  - map.json says 21.5 m; the source says 16 m plus the mast.
- **Height errors** against the tallest-buildings list:

  | building | id | map.json | list |
  |---|---|---|---|
  | 1 William St (tower part) | 483361173 | 179.1 m | 267 m |
  | 480 Queen St | 26387267 | 57.2 m | 153 m |
  | Riparian Plaza | 140808831 | 188 m | 200 m roof, 250 m spire |
  | Infinity Tower | 153552187 | 249 m | 262 m |
  | The One | 651860063 | 264 m | 274 m |

- **Sandstone-family core.** The Treasury Building, Lands Administration Building, GPO, Old Government House, Shrine of Remembrance and the City Hall facades are all pale Helidon or Brisbane freestone, cream to honey. They should share one sandstone material, with granite plinths where noted. St John's Cathedral and the Cathedral of St Stephen sides are **Brisbane tuff**, pink-mauve-grey, with sandstone dressings.
- **Red brick with pale dressings:** Albert Street Uniting Church (Oamaru stone trims, slate roof), the Old Museum (polychrome red brick), Brisbane Arcade and the 1873 Roma Street building.

## Curated landmarks

| key | osmIds | match | storeys | height (m) | wall | trim | glass | roof | materials (short) |
|---|---|---|---|---|---|---|---|---|---|
| city_hall | 10836280, 243893440 | osm-tag | 3 | clockTower 87.47 | `#d8c6a2` | `#e6d9bc` | - | flat/terrace roofs behind balustraded parapet; central copper dome over auditorium; tower:; copper (dome), membrane (flat) [I] `#5f7a6c` | Helidon freestone (sandstone) cladding on E, N, W sides [S]; Camp Mountain granite base courses [S] |
| parliament_house | 8040447 | osm-tag | 3 | domeTop 28 [I] (map.json 24) | `#c8a78c` | `#d9bfa6` | - | curved (convex) mansard dome over the George/Alice corner pavilion; tall pyramidal mansard; sheet copper [S] `#6a5552` | Woogaroo sandstone ashlar, warm pinkish-buff [S material; colour sampled]; sheet copper roof (Mount Isa copper, 1980s, replacing zinc/galvan |
| old_windmill | 1384456307 | name | 4 | 16 (map.json 21.5) | `#e2d8c2` | `#cfc3a8` | - | cantilevered observation platform with iron railing on top of the tower, carrying a small ; timber cabin, iron railing [S] `#6d6d6a` | stone (ashlar, lime mortar) ground and first floors; English-bond clay brick above [S]; whole exterior rendered in mock-ashlar finish (renew |
| roma_street_1873 | 482272245 | name | 2 | 11 [I] (map.json 10) | `#9a5a42` | `#ddd1b6` | - | hipped over the two-storey centre, separately hipped over the single-storey flanking wings; slate [S] `#4d5359` | loadbearing face brick (paint stripped in 1990s restoration) [S]; stone/cement dressings and mouldings [S] |
| treasury_building | 7772386 | osm-tag | 4 | 24 [I] | `#d7c39c` | `#e3d4b2` | - | low roofs hidden behind balustraded parapets; central towers one storey higher with pedime; not visible from street [I] `#7d7f80` | sandstone ashlar faces [S]; smooth banded rusticated basement [S] |
| lands_administration | 20588068 | address | 4 | 24 [I] | `#d8c4a0` | `#e5d7b8` | - | hidden behind parapet; central pavilion open segmental pediment with allegorical sculpture; not visible [I] `#7d7f80` | Helidon and Warwick sandstone facing [S]; plinth of alternating Enoggera and Mount Crosby granite courses [S] |
| gpo | 17252786 | osm-tag | 2 | 14 [I] | `#ddcdae` | `#ece2cc` | - | roof hidden behind parapet/balustrade; central pediment with clock over the main entrance ; corrugated iron (hidden) [I] `#8f969a` | local freestone (sandstone) and brick [S]; facade finished in pale freestone/rendered cream [I] |
| st_stephens_cathedral | 148276861 | osm-tag | 1 | spires 35 [I] | `#d9cdb6` | `#e6dcc8` | - | steep gabled nave and transepts [I]; slate/metal [I] `#575c61` | Brisbane tuff walls with freestone (sandstone) dressings [S]; restored spires in glass-reinforced concrete [S] |
| old_st_stephens | 23892775 | osm-tag | 1 | 11 [I] | `#c9b596` | `#d8c8aa` | - | steep gable; small stone bell-cote over west gable (recreated) [S]; slate or timber shingle [S, conflicting] `#5a5a57` | locally quarried sandstone (badly weathered) [S]; wooden window tracery (replacing stone) [S] |
| st_johns_cathedral | 26384715 | name | 1 | westSpires 50 [I] | `#b39a8c` | `#d9c9a7` | - | steep gabled nave/choir with stone-vaulted interior; twin west towers with pyramidal/spire; slate/copper [I] `#555a5f` | Brisbane tuff (pink-mauve volcanic stone) [S]; Helidon sandstone dressings and later stages (quarry bought for the project) [S] |
| customs_house | 26253545 | osm-tag | 2 | 13 [I] (map.json 20) | `#e2d3b2` | `#efe6d2` | - | large copper dome on drum over the semi-circular northern end; balustraded parapets elsewh; copper (green patina) [S copper; I patina] `#5e8c78` | rendered brick, cream [S rendered brick; I colour]; copper dome [S] |
| old_museum | 27150587 | osm-tag | 2 | 15 [I] (map.json 14) | `#a0503a` | `#e3d3b3` | - | pitched roofs with corner towers carrying domed/ogee cupolas [S towers; I shape]; corrugated iron/terracotta [I] `#7b4a3a` | red face brick (~1.3 million bricks) [S]; cream brick/render banding and arches [I] |
| qeii_courts | 174609595 | address | 19 | 90 [I] (map.json 78) | `#d9d6cd` | `#f0efe9` | `#8ea6b0` | flat with oversailing thin roof canopy [I]; metal [I] `#d0d0cc` | glass curtain wall [I]; pale stone/precast and timber-look screens [I] |
| albert_st_uniting | 146577878 | osm-tag | 1 | spire 40 [I] (map.json 12) | `#9e4d38` | `#ece5d4` | - | steep gabled nave; corner tower with tall spire [I]; slate [S] `#4b5055` | red brick (Milton clay) [S]; white Oamaru stone trimmings [S] |
| old_government_house | 361550693 | osm-tag | 2 | 11 [I] | `#d4bf9b` | `#e7dcc4` | - | hipped roofs; upper terraces roofed as verandahs (1873) [S]; corrugated/sheet metal [I] `#7f8a8c` | sandstone facades [S]; Brisbane tuff to service areas [S] |
| brisbane_arcade | 141298955 | osm-tag | 3 | 14 [I] | `#9b6450` | `#e5dccb` | - | arcade spine with skylights; street fronts end in parapets with triangular pediments (Quee; metal + glass [I] `#7e8285` | face brickwork with cement dressings [S] |
| tattersalls_club | 128689093, 140809488 | address | 4 | 17 [I] | `#e0d5bc` | `#ebe3d0` | - | flat behind parapet; "TATTERSALLS CLUB" lettering on the parapet [S]; membrane [I] `#7d7f80` | Benedict stone facing on a concrete frame [S]; cantilevered steel awnings [S] |
| one_william_street | 483361173, 521115345 | osm-tag | 46 | 267 (map.json 179.1) | `#a8b7bf` | `#e7eaea` | `#7f9cab` | flat, with a tall open crown frame/blade [I]; metal `#d6d9da` | glass curtain wall with external sun-shading fins and horizontal blades [I] |
| brisbane_skytower | 683336940 | osm-tag | 90 | 274.3 (map.json 269.7) | `#d9dee2` | `#f1f2f2` | `#6f8fa6` | flat; top-level infinity pool at 270.5 m; crown lighting [S pool; I crown]; glass/metal `#c9ced2` | glass curtain wall with white balcony/slab edges [I] |
| infinity_tower | 153552187, 482352141 | name | 81 | 262 (map.json 249) | `#e1e3e2` | `#f2f2f0` | `#3f5568` | flat with illuminated crown [I]; metal `#9aa3aa` | reinforced concrete structure [S]; dark blue-grey glazing with white concrete balcony bands [I] |
| one_one_one_eagle | 134816032, 134816030 | name/address | 54 | 194.7 (map.json 195) | `#cfd5d6` | `#eef0ef` | `#6e8f99` | flat, facade screen extends above roof [I]; metal `#c8cccc` | steel structural frame [S]; glass curtain wall behind an external diagonal (diagrid-like) white aluminium sun-screen [I] |
| riparian_plaza | 140808831 | name | 53 | roof 200; spire 250 (map.json 188) | `#c4ccd1` | `#e9ecee` | `#6d8ca3` | flat with a 50 m communications spire [S]; metal `#b8bec2` | glass curtain wall; lower half is the car-park podium with curved shading [I] |
| aurora_tower | 44173034, 186424546 | name | 69 | 207 | `#dfe3e5` | `#f2f3f3` | `#5e86a8` | flat with lit crown/frame [I]; metal `#b9c3ca` | blue glass with white concrete balcony bands [I] |
| waterfront_place | 140804995, 1208436368, 1208436369, 1208436370, 1208436371, 1208436372, 1208436373, 1208436374, 1208436375, 1208436376, 1208436377, 1208436378 | osm-tag | 40 | 162 | `#8b9a9f` | `#c9c4ba` | `#4f6a73` | stepped/chamfered top [I]; metal `#8b9396` | reflective glass curtain wall [S glass panes]; stone-clad podium [I] |
| santos_place | 153545818 | name | 38 | 150 (map.json 146) | `#c9d0d3` | `#e8ebec` | `#7896a4` | flat with rooftop rainwater tanks [S]; metal `#b5bbbe` | high-performance double glazing with substantial external sun shading [S]; 20% recycled concrete, 90% recycled steel [S] |
| queen_480 | 26387267 | name | 34 | 153 (map.json 57.2) | `#cdd3d4` | `#eceeee` | `#7d98a3` | flat with screened plant [I]; metal `#b8bec0` | glass with deep external aluminium shading fins/louvres [I] |
| central_plaza_1 | 138278498, 138278768 | osm-tag | 44 | 174 (map.json 174) | `#8e7f78` | `#b7aba2` | `#3f4c55` | flat with former AAMI rooftop sign [S]; metal `#7f8487` | granite-clad frame with dark tinted glazing [I, low confidence] |
| soleil | 224320346, 568836536 | name | 74 | 251 | `#e0e4e6` | `#f3f4f4` | `#6a8ba3` | flat with lit crown [I]; metal `#c0c7cc` | glass with white balcony bands [I] |
| george_300 | 651860065 | osm-tag | 41 | 182.2 (map.json 182.2) | `#c6cfd4` | `#e9ecee` | `#7b98a8` | flat [I]; metal `#b5bcc0` | glass curtain wall [I] |
| the_one | 651860063 | name | 82 | 274 (map.json 264) | `#dde2e5` | `#f1f2f3` | `#7394a8` | flat with crown [I]; metal `#c3c9cd` | glass with white horizontal bands [I] |
| queen_443 | 1568527388, 1568527389 | levels | 47 | 183.7 (map.json 189.2) | `#e2e0d8` | `#f0efea` | `#7d9298` | flat roof garden [I]; concrete + planting `#6f8a4a` | exposed white concrete frame with deep sun-shading and vertical green walls; perforated "breathing" open atriums [I] |
| brisbane_square | 963343038, 963343039, 963343040, 963343041, 963343042, 963343043, 963343044, 963343045, 963343046 | osm-tag | 38 | 151 | `#cfd2d3` | `#ecedee` | `#7e95a1` | flat [I]; metal `#b9bdbf` | grey-white aluminium grid facade with glazing [I]; four rectangular coloured boxes near the base [S] |
| george_275 | 144178323, 144179730 | osm-tag | 32 | 142 (roof; 171 incl. crown spire) | `#c3ccd1` | `#e7eaec` | `#6f8ea0` | flat with crown fins [I]; metal `#b2b9bd` | glass curtain wall with exposed structure [I] |
| riverside_centre | 134816031 | osm-tag | 40 | - | `#e4e1da` | `#f0eee9` | `#3e4b52` | flat [I]; concrete `#b9b6ae` | white/off-white precast concrete with dark-tinted glazing and sun-shading [I] |
| george_400 | 153545827 | name | 34 | 150 | `#c3ccd1` | `#e7eaec` | `#6a8a9e` | flat [I]; metal `#b2b9bd` | glass curtain wall [I] |
| skyline_apartments | 236155562, 236155564 | name | 48 | 150 | `#dfe2e4` | `#f2f3f3` | `#6c8aa0` | flat [I]; metal `#c0c6ca` | glass and white balcony bands [I] |
| brisbane_180 | 243870312 | name | 34 | 152 (map.json 152) | `#b9c5cc` | `#e6e9ea` | `#6f8c9c` | flat [I]; metal `#b2b9bd` | glass curtain wall with a large printed/patterned image on the facade [S image; I technique] |

Full per-building detail is in `cbd.json`: features, built date, architect, style, `match.why`, current map.json values (`osm[]`) and sources.

### Notes on individual curated entries

- **Brisbane City Hall (+ clock tower)** (city_hall, Q4968552, QHR 600065): King George Square frontage (faces north-east: the square/busway station centroid in map.json is ~(290,530) vs hall centroid (253,599)) [I direction]: portico of Corinthian columns carrying a sculpted tympanum, Ionic columns either side [S]; lion heads above columns [S]; four clock faces 4.8 m diameter, Westminster chimes, observation platform above clocks [S] **map.json:** clock tower part 243893440 is style "glass": must be sandstone/stone; hall 10836280 is "stone" (ok) roof flat (add dome)
- **Parliament House** (parliament_house, Q153825, QHR 600069): two-level arcaded loggias (round arches on piers with pilasters) along George St and Alice St [I from photo]; porte-cochere on George St with balustraded terrace above [S]; Speaker's Green forecourt [S] **map.json:** style "glass" is wrong: should be sandstone/stone; roof mansard ok; levels 4 -> 3 above a raised basement
- **The Old Windmill (Observatory), 226 Wickham Terrace** (old_windmill, Q3522086, QHR 600173): circular, tapering tower: 8.4 m diameter at base, 4.5 m at top [S]; mock-ashlar render [S]; six narrow windows on part of the third floor [S]
- **1873 Roma Street railway station building** (roma_street_1873, Q29325407, QHR 601208): symmetrical: two-storey centre, one-storey wings [S]; southern arcade and porte-cochere with rusticated corner columns and castellated parapet [S]; round-arched upper windows with moulded hoods; string courses; pilasters [S]
- **Treasury Building (Queen/George/Elizabeth/William Sts)** (treasury_building, Q7836792, QHR 600143): perimeter block around a large central courtyard [S]; arcades on NE, NW, SW elevations; SE elevation has none [S]; symmetrical arcaded facades with central pedimented towers; projecting corner pavilions [S]
- **Lands Administration Building (George/William Sts, Queens Gardens)** (lands_administration, Q6484993, QHR 600123): banded rustication on the lower two storeys supporting a giant-order Ionic colonnade [S]; pavilions at each corner and centre of the principal elevation [S]; recessed balcony behind upper colonnades [S]
- **General Post Office, 261 Queen Street** (gpo, Q5532113): deep two-storey colonnaded verandahs [S]; clock in the pediment above the entrance [S]; faces Post Office Square / Anzac Square axis [S]
- **Cathedral of St Stephen (Catholic), Elizabeth St** (st_stephens_cathedral, Q607293, QHR 600107): twin spire-topped sandstone towers flanking the west front [S]; large west window (Ascension), Harry Clarke "Mayne" window in east wall [S]; Munich stained glass [S]
- **Old St Stephen's Church (St Stephen's Chapel)** (old_st_stephens, Q19876675, QHR 600108): oldest church building in Brisbane [I]; west window with stained glass of St Stephen [S]
- **St John's Cathedral (Anglican), Ann St** (st_johns_cathedral, Q1566208, QHR 600076): west front towers with massive buttresses, corner turrets and spires [S]; completed 2009, reconsecrated 29 Oct 2009 [S]
- **Customs House** (customs_house, Q1146279, QHR 600156): focal point at the bend of Queen St facing the river [S]; Corinthian colonnade and double entrance [S/I]; coat of arms with emu and kangaroo on facade [S]
- **Old Museum Building, Gregory Tce / Bowen Bridge Rd** (old_museum, Q7084585, QHR 600209): multiple towers incl. a western tower [S]; arched portico with terracotta tiles [S]
- **Queen Elizabeth II Courts of Law (Supreme & District Courts), 415 George St** (qeii_courts, Q16899004): 19 floors [S]; shares site with the Sir Harry Gibbs Legal Heritage Centre [S]
- **Albert Street Uniting Church (Albert/Ann Sts)** (albert_st_uniting, Q16821228, QHR 600066): red brick with white stone banding and window dressings (polychrome) [S/I]; spire on the Albert/Ann St corner [I]
- **Old Government House, George St (QUT Gardens Point)** (old_government_house, Q2018368, QHR 600118): two-storey with verandahs and cast-iron balustrades [S]; pedimented entrance portico [I]
- **Brisbane Arcade, 160 Queen St to Adelaide St** (brisbane_arcade, Q4968533, QHR 600058): three storeys, five window bays to each street [S]; classical pediments on Queen St front [S]; galleried interior arcade [I]
- **Tattersalls Club (206 Edward St per infobox/map.json)** (tattersalls_club, Q19879824, QHR 600093): Queen St: three bays separated by giant-order pilasters [S]; Edward St: arched top-level openings, cantilevered balcony with cast-iron railings [S]
- **1 William Street (Queensland Government tower)** (one_william_street, Q4596031): tallest office tower in Brisbane [S]; George/Alice St corner by the river [I]; shading fins vary by orientation [I]
- **Brisbane Skytower, 222 Margaret St** (brisbane_skytower, Q4631224): equilateral-triangle footprint, the first in Australia [S]; tallest building in Brisbane [S]
- **Infinity Tower** (infinity_tower, Q6030049): Meriton development by the Roma St / Herschel St corner [I]
- **One One One Eagle Street** (one_one_one_eagle, Q11696609): facade pattern "based on the algorithm of the way plants grow towards the light" [S]; 6-star Green Star [S]
- **Riparian Plaza** (riparian_plaza, Q597184): 50 m spire [S]; curved/bulging facade panels on the river side [I]
- **Aurora Tower** (aurora_tower, Q10747862): 
- **Waterfront Place** (waterfront_place, Q7974089): over 200 glass panes have failed (nickel sulfide) since 1990 [S]
- **Santos Place** (santos_place, Q14935554): 6-star Green Star [S]; North Quarter precinct with 400 George and 275 George [S]
- **480 Queen Street** (queen_480, Q4638584): very large floor plates (up to 2,800 m2) [S]; riverside plaza at the base [I]
- **Central Plaza 1** (central_plaza_1, Q5061672): nicknamed the "AAMI Building" [S]
- **Soleil** (soleil, Q7557553): 
- **300 George Street office tower (Brisbane Quarter)** (george_300, Q16823864): 
- **The One (Brisbane Quarter residential tower)** (the_one): tallest tower of the three Brisbane Quarter buildings [S]
- **443 Queen Street** (queen_443, Q21609046): highly visible green facade by Petrie Bight [I]
- **Brisbane Square** (brisbane_square, Q4968615): coloured boxes house the City Council customer centre and Brisbane Square Library [S]; 5-star Green Star [S]
- **275 George Street** (george_275, Q4632527): 
- **Riverside Centre** (riverside_centre, Q7338447): triangular-geometry plan [I]; riverside plaza and Eagle St Pier [I]
- **400 George Street** (george_400, Q14935332): 
- **Skyline Apartments** (skyline_apartments, Q7537890): 
- **180 Brisbane (180 Ann St)** (brisbane_180): "Notable for the large image of the course of the Brisbane River on its facade" [S]

## Auto-extracted heritage and notable buildings (lower confidence)

Materials are keyword-matched from the Wikipedia description, and the hexes come from the palette above. "conf" is the match confidence.

| key | osmIds | conf | QHR | storeys | wall | roof | materials |
|---|---|---|---|---|---|---|---|
| queensland_museum | 18157403 | osm-tag | - | - | - | - | - |
| gallery_of_modern_art | 24228971 | osm-tag | - | - | - | - | - |
| 169_mary_street | 49748203 | osm-tag | 600132 | 3 | `#e3dac6` | gabled, parapet; corrugated/sheet metal | render, concrete, face brick |
| mcdonnell_east_ltd_building | 153545832 | address | 600120 | 3 | `#9a5640` | - | face brick, render |
| 171_edward_street | 140808688 | osm-tag | - | - | - | - | - |
| edwards_and_chapman_building | 141278384 | address | 600139 | 3 | `#9a5640` | - | face brick |
| 138_mary_street | 49748188 | osm-tag | 600131 | - | `#9a5640` | - | face brick, render, sandstone |
| britannia_foundry | 48850878 | address | 600068 | 2 | `#9a5640` | gabled; corrugated/sheet metal | face brick, render |
| regent_theatre | 1357127285 | address | 600140 | 5 | `#e3dac6` | terracotta tile | render, face brick, concrete |
| brisbane_magistrates_court_building | 154287011 | osm-tag | - | 14 | - | - | - |
| wintergarden | 128689096 | osm-tag | - | 2 | - | - | - |
| st_andrew_s_uniting_church | 185028159 | osm-tag | 600086 | - | `#9a5640` | gabled, dome; terracotta tile | face brick, concrete |
| queensland_government_printing_office | 141453765, 141453775 | address | 600114 | 3 | `#d6c3a0` | mansard; slate | sandstone, face brick, render |
| youngs_building | 49748205, 49748206, 49748207 | address | 600102 | - | `#9a5640` | - | face brick, render |
| first_church_of_christ_scientist | 28485566 | osm-tag | 650017 | 2 | `#9a5640` | - | face brick, concrete |
| rs_exton_and_co_building | 49233018 | address | 601142 | - | `#9a5640` | - | face brick, render |
| main_roads_building | 26385530 | address | 602830 | 15 | `#bdb8ae` | flat | concrete |
| naldham_house | 23892825 | osm-tag | 600133 | 3 | `#9a5640` | - | face brick, render |
| shell_house | 185028090 | address | - | 7 | `#a8908a` | - | Brisbane tuff, Benedict stone, granite |
| the_deanery | 106225770 | name | 600078 | 2 | `#a8908a` | hipped, pyramidal, dormers | Brisbane tuff, sandstone |
| hunters_buildings | 129998387, 141002668 | address | 600116 | 3 | `#9a5640` | parapet | face brick, render, concrete |
| ann_street_presbyterian_church | 101469384 | name | 600071 | 2 | `#9a5640` | gabled | face brick, render |
| queensland_brewery_company_building | 236155563 | address | 600080 | 3 | `#9a5640` | - | face brick, concrete |
| coronation_hotel | 500025116 | osm-tag | 600298 | 2 | `#9a5640` | hipped, gabled; corrugated/sheet metal | face brick, render |
| uptown | 141001636, 246103012 | name | - | 3 | - | - | - |
| church_house | 106225768 | address | 600077 | 2 | `#9a5640` | gabled, parapet; terracotta tile | face brick, concrete |
| macarthur_chambers | 140809008 | osm-tag | 600147 | 9 | `#d6c3a0` | - | sandstone, granite, concrete |
| metro_arts_theatre | 49748194 | osm-tag | 600090 | 5 | `#9a5640` | corrugated/sheet metal | face brick |
| webber_house | 186247884 | osm-tag | 600079 | 3 | `#9a5640` | slate | face brick, render |
| queensland_club | 28741969 | name | 600113 | 3 | `#9a5640` | - | face brick, render |
| bank_of_new_south_wales_building | 141001956 | osm-tag | 600154 | 6 | `#bdb8ae` | - | concrete, sandstone, granite |
| the_skyneedle | 497078293 | osm-tag | - | 12 | - | - | - |
| hardy_brothers_building | 141278409 | address | 600138 | 2 | `#9a5640` | - | face brick, render |
| old_mineral_house | 48850876 | address | 600092 | 5 | `#9a5640` | - | face brick, render |
| 160_ann_street | 141457309 | address | - | 23 | - | - | - |
| mooneys_building | 49748167 | address | 600130 | 2 | `#e3dac6` | gabled | render, Brisbane tuff, sandstone |
| roundhouse_theatre | 1510750222, 60115947 | name | - | - | - | - | - |
| ballow_chambers | 187141408 | address | 600164 | 3 | `#9a5640` | - | face brick, render |
| united_service_club_premises | 188543073 | address | 601776 | 3 | `#efece4` | gabled, parapet; corrugated/sheet metal | painted timber, face brick, render |
| museum_of_lands_mapping_and_surveying | 13605503 | address | - | - | - | - | - |
| palings_building | 141281678 | address | 600161 | 4 | `#e3dac6` | - | render, concrete |
| r_martin_co_building | 49748197 | address | 600099 | 3 | `#a8908a` | - | Brisbane tuff, face brick, sandstone, render |
| commonwealth_law_courts | 153546468 | name | - | 13 | - | - | - |
| victory_hotel | 49748193 | osm-tag | - | - | - | - | - |
| people_s_palace | 1188913743 | address | 600096 | 5 | `#9a5640` | dormers; terracotta tile | face brick, render |
| the_mansions | 140792955 | osm-tag | 600119 | 3 | `#9a5640` | parapet; corrugated/sheet metal | face brick |
| manor_apartment_hotel | 93414426 | name | 600150 | 10 | `#a8908a` | parapet; terracotta tile | Brisbane tuff, Benedict stone, concrete |
| treasury_hotel | 141002667 | osm-tag | 600115 | 3 | `#9a5640` | - | face brick |
| naval_offices | 24317203 | name | 600101 | 2 | `#9a5640` | hipped | face brick, render |
| brisbane_convention_exhibition_centre | 145078167, 565765970, 565816564 | name | - | - | `#bdb8ae` | - | concrete |
| queensland_performing_arts_centre | 146305201 | osm-tag | - | - | - | - | - |
| st_martin_s_house | 26385311 | osm-tag | 600075 | 2 | `#d6c3a0` | terracotta tile | sandstone, face brick, Brisbane tuff |
| south_railway_station | 73320073 | osm-tag | 600307 | 2 | `#9a5640` | hipped; corrugated/sheet metal | face brick, render |
| national_australia_bank | 90942499 | address | 600153 | 3 | `#d6c3a0` | - | sandstone, face brick, concrete |
| brisbane_administration_centre | 141295835 | address | - | 22 | - | - | - |
| bryntirion | 118521503 | address | 600166 | - | - | gabled; corrugated/sheet metal | - |
| 111_george_street | 141453792 | osm-tag | - | 31 | - | - | - |
| theosophical_society_building | 646139850 | name | 600169 | 2 | `#9a5640` | gabled; corrugated/sheet metal | face brick |
| john_mills_himself_building | 316746073 | osm-tag | 600084 | 3 | `#9a5640` | - | face brick, render |
| brisbane_synagogue | 49748178 | name | 600127 | - | `#9a5640` | - | face brick, render, concrete |
| hellesvere | 172270009 | address | 600280 | - | `#9a5640` | pyramidal, dormers; corrugated/sheet metal | face brick, painted timber |
| port_office_hotel | 125140110 | name | 600098 | 2 | `#9a5640` | hipped; corrugated/sheet metal | face brick, render |
| catholic_centre | 140808685 | name | 600091 | 4 | `#9a5640` | - | face brick |
| charlotte_house | 124476472, 141195653 | address | 600082 | 4 | `#9a5640` | - | face brick, render |
| amp_place | 24317212 | osm-tag | - | 35 | - | - | - |
| smellie_s_building | 48850877 | address | 600097 | - | `#9a5640` | - | face brick |
| king_george_central | 101469133 | name | - | 27 | - | - | - |
| the_tivoli | 1091812882 | name | - | - | - | - | - |
| craigston | 44362503 | address | 600165 | 8 | `#9a5640` | parapet; terracotta tile | face brick, render, concrete, Brisbane tuff |
| family_services_building | 140799322 | osm-tag | 600111 | 8 | `#d6c3a0` | - | sandstone, face brick, granite, concrete |
| harris_terrace | 23579352 | osm-tag | 600121 | 2 | `#9a5640` | gabled, dormers; terracotta tile | face brick |
| brisbane_dental_hospital_and_college | 24515019 | osm-tag | 601909 | 2 | `#e3dac6` | parapet | render, concrete, granite |
| commissariat_store | 23579447 | osm-tag | 600176 | 3 | `#a8908a` | hipped, gabled, dormers; corrugated/sheet metal | Brisbane tuff, concrete |
| 123_albert_street | 140806846 | address | - | 31 | - | - | - |
| brisbane_school_of_arts | 102234985 | name | 600072 | 2 | `#9a5640` | hipped | face brick |
| department_of_primary_industries_building | 23579480 | osm-tag | 601093 | 2 | `#9a5640` | hipped; corrugated/sheet metal | face brick, render |
| festival_towers | 140794397 | name | - | 41 | - | - | - |
| port_office | 48850870 | name | 600088 | 2 | `#9a5640` | - | face brick, render |
| spencers_building | 49748199 | address | 600100 | 4 | `#9a5640` | - | face brick, render |
| orient_hotel | 186586595 | osm-tag | 602122 | 3 | `#e3dac6` | hipped, skillion; corrugated/sheet metal | render, painted timber |
| inchcolm_spring_hill | 186079887 | name | 600170 | 4 | `#9a5640` | - | face brick, render, sandstone |
| st_luke_s_church_of_england | 140799320 | osm-tag | 600083 | - | `#9a5640` | gabled | face brick |
| bille_brown_theatre | 528449535 | osm-tag | - | - | - | - | - |
| macarthur_central | 140809005, 481478789 | osm-tag | - | 10 | - | - | - |
| drill_shed_fortitude_valley | 1507996996 | osm-tag | 602797 | - | `#efece4` | gabled, skillion; corrugated/sheet metal | painted timber, concrete |
| st_stephens_school | 108180092 | osm-tag | 600106 | 3 | `#9a5640` | - | face brick, render |
| aubigny_north_quay | 1208471258 | osm-tag | - | - | - | - | - |
| wickham_terrace_car_park | 16381172 | name | 601511 | - | `#bdb8ae` | - | concrete |
| queensland_national_bank_south | 506312539 | address | 602134 | 2 | `#9a5640` | parapet; corrugated/sheet metal | face brick, render |
| baptist_city_tabernacle | 44363539 | name | 600175 | 4 | `#9a5640` | parapet; corrugated/sheet metal | face brick, render |
| perry_house | 140806847 | address | 600103 | 8 | `#9a5640` | - | face brick, render |
| castlemaine_perkins_building | 186247899 | address | 602684 | 3 | `#9a5640` | gabled, parapet; corrugated/sheet metal | face brick |
| commonwealth_government_offices | 90723941 | address | 600064 | 7 | `#d6c3a0` | flat | sandstone, face brick, render, granite, concrete |
| masonic_temple | 49233019 | osm-tag | 600074 | - | `#8d8a86` | - | granite, sandstone, face brick, concrete |
| gardams_building | 141278427 | address | 600137 | 2 | `#9a5640` | - | face brick, render |
| lister_house | 186994808 | address | 600171 | 2 | `#9a5640` | terracotta tile | face brick, render |
| st_mary_s_church_south | 528449587, 528449595 | address | 602187 | 2 | `#e3dac6` | corrugated/sheet metal | render, painted timber |
| telecommunications_house | 108179952 | address | 600110 | 4 | `#9a5640` | - | face brick, render |
| queensland_academy_for_creative_industries | 59449250 | name | - | - | - | - | - |
| wickham_house_spring_hill | 187141249 | osm-tag | 601180 | 5 | `#9a5640` | - | face brick, render, concrete, sandstone |
| all_saints_anglican_church | 185930981 | osm-tag | 600168 | - | `#a8908a` | gabled | Brisbane tuff, sandstone |
| colonial_mutual_chambers | 130996364 | address | 600160 | 3 | `#9a5640` | - | face brick, render, sandstone |
| queensplaza | 141300663 | osm-tag | - | 5 | - | - | - |
| transcontinental_hotel | 153774395 | address | 600122 | 3 | `#9a5640` | hipped; corrugated/sheet metal | face brick, render, Brisbane tuff |
| rowes_building | 1153872936 | osm-tag | 600095 | 5 | `#9a5640` | - | face brick |
| university_of_queensland_mayne_medical_school | 654312911 | address | 601167 | 3 | `#9a5640` | dome, flat, parapet; copper | face brick, concrete, render |
| old_state_library_building | 23579443, 927498188 | osm-tag | 600177 | 3 | `#a8908a` | copper | Brisbane tuff, sandstone, concrete |
| espie_dods_house | 186995046 | address | 600172 | - | `#9a5640` | dormers; terracotta tile | face brick, render |
| state_law_building | 141295842, 1208640580, 1208640581, 1208640582, 1208640583 | osm-tag | - | 30 | - | - | - |
| anzac_square_building | 141456051 | osm-tag | 600059 | 7 | `#d6c3a0` | - | sandstone, granite, face brick, render |

## Consistency checks (map.json vs published)

These entries' footprints disagree with the published storeys or heights. Check the match, or fix map.json, before restyling.

- **one_william_street** (483361173, 521115345): map.json max height 179.1 m vs published 267 m
- **queen_480** (26387267): map.json max height 57.2 m vs published 153 m
- **wintergarden** (128689096): map.json footprint is 25.2 m tall but the building has 2 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **uptown** (141001636, 246103012): map.json footprint is 50 m tall but the building has 3 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **bank_of_new_south_wales_building** (141001956): map.json footprint is 52 m tall but the building has 6 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **mooneys_building** (49748167): map.json footprint is 69.2 m tall but the building has 2 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **people_s_palace** (1188913743): map.json footprint is 37.2 m tall but the building has 5 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **charlotte_house** (124476472, 141195653): map.json footprint is 45.2 m tall but the building has 4 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **brisbane_school_of_arts** (102234985): map.json footprint is 53.2 m tall but the building has 2 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK
- **rowes_building** (1153872936): map.json footprint is 50 m tall but the building has 5 storeys: the match may cover a newer tower on the same lot, or map heights are wrong. CHECK

## Tall footprints with no entry (map-side sweep, 120 m and up)

map.json footprints >= 120 m not assigned to any entry (map-side sweep). Not researched: likely Queen's Wharf towers (8 Margaret St part of 18377129), and residential towers not in the Wikipedia list. 205 North Quay (172.1 m, 40 fl) and 360 Queen Street (157 m, 37 fl) from the list could not be matched with confidence.

| id | name | addr | height | levels | part of |
|---|---|---|---|---|---|
| 1267671507 | - | 8 Margaret Street | 209.1 | 63 | 18377129 |
| 1017694360 | - | - | 173.2 | 43 | - |
| 49748184 | M on Mary | 70 Mary Street | 143 | 43 | - |
| 224320345 | Macrossan Residences | 483 Queen Street | 143 | 37 | - |
| 1208471267 | - | - | 141.2 | 35 | 153549214 |
| 128686875 | Oaks Charlotte Towers | 128 Charlotte Street | 138 | 44 | - |
| 141295964 | Heritage Lanes | 80 Ann Street | 137.2 | 34 | - |
| 26386614 | Riverplace Apartments | 82 Boundary Street | 137 | 41 | 236155565 |
| 481145058 | Abian | 140 Alice Street | 136 | 41 | - |
| 140808722 | Blue Tower | 12 Creek Street | 134 | 35 | - |
| 141282241 | Hitachi | 239 George Street | 134 | 30 | - |
| 140804554 | - | - | 133 | 40 | 8486992 |
| 186586603 | Spire Residences | 550 Queen Street | 131.1 | 39 | - |
| 683336939 | The Westin Brisbane | 111 Mary Street | 130.6 | 38 | 1465613265 |
| 140792852 | Education House | 30 Mary Street | 130 | 30 | - |
| 26386582 | Admiralty Quays | 32 Macrossan Street | 129.2 | 32 | 236155566 |
| 141318514 | Commonwealth Bank | 240 Queen Street | 127 | 28 | 141318681 |
| 651860064 | - | - | 126.3 | 33 | 1227322381 |
| 26386543 | Admiralty Towers II | 501 Queen Street | 126 | 38 | - |
| 141318819 | - | 215 Adelaide Street | 126 | 28 | - |
| 702445485 | Tower Three | - | 125.2 | 31 | 1220211695 |
| 995119866 | Cordelia Street Project | 13-17 Cordelia Street | 125.2 | 31 | - |
| 140794201 | River City Apartments | 79 Albert Street | 124 | 37 | - |
| 93414424 | - | 307 Queen Street | 122 | 27 | - |
| 702445483 | Tower One | - | 121.2 | 30 | 1220211695 |
| 1554383917 | - | 185 Wharf Street | 121.2 | 30 | - |
| 146581572 | - | 38 Wharf Street | 120 | 36 | - |

## Unmatched (no footprint adopted)

These have no osmIds. "probable" footprints contain the Wikidata point but have no corroboration, so check them before use. Entries marked *non-building* are memorials, shelters, shafts and the like.

- Shrine of Remembrance, ANZAC Square (Ann St) (Q7504073): The Shrine is a monument, not a building, in OSM. No map.json footprint. ANZAC Square (QHR 600062) is a park. The Wikidata point (x 494, z 310) is next to Commonwealth Government Offices 90723941. Model as a separate prop
- Central railway station (heritage station building, Ann St) (Q5062143): The Wikidata point lies inside 26307218, a 69 m glass office tower over the platforms, not the heritage station building. No OSM footprint is identified as the 1899/1901 station building
- Roma Street railway station (Q7361491)
- Queensland Conservatorium Griffith University (Q4218672): probable 1122163
- Brisbane Grammar School (Q4968573)
- Kelvin Grove State College (Q6386670)
- 500 George Street (Q21609048): probable 153776656
- Albert Street railway station (Q104842610)
- Cliveden Mansions (Q19872335): probable 1312341622
- Monier Ventilation Shaft 2 (Q19875716) *non-building*
- South African War Memorial, Brisbane (Q19879187)
- Executive Building (Q131314406): probable 141001636
- Normanby Hotel (Q19817774)
- National Mutual Life Building (Q19876084)
- Grangehill (Q19873904): probable 1564617097
- ANZAC Square (Q2819304) *non-building*
- Holy Name Cathedral, Brisbane (Q2942922)
- William Grigor's House (Q21072567): probable 1365008225
- Moody's Cottages (Q19875722)
- Petrie Terrace Police Depot (Q19817780): probable 64420788
- Spring Hill Baths (Q19879336) *non-building*: probable 1133028748
- Finney Isles & Co Building (Q15217712): probable 141300663
- BAFS Building (Q19871029)
- Cremorne Theatre (Q5184117)
- Normanby railway station (Q27962043)
- Spring Hill Reservoirs (Q7580596) *non-building*
- Queensland Country Life Building facade (Q19877366)
- City Congregational Church, Brisbane (Q5123130)
- McWhinneys Brick Cottage (Q19875479): probable 1365971242
- Mooney Memorial Fountain (Q19875728) *non-building*
- Lonsdale House (Q19875312): probable 1305255911
- Brisbane Central State School (Q19871579)
- Brisbane Grammar School Buildings (Q28164827): probable 64142489
- 30 Albert Street, Brisbane (Q21609045)
- Brisbane Graduate School of Business (Q4968576): probable 362219008
- Villa Maria Hostel (Q20047281): probable 513385318
- Mountview House (Q19817765)
- ANZ Bank Building (Q16868913): probable 129902331
- Heckelmanns Building (Q19874210): probable 128686899
- Albert Park (North) Air Raid Shelter (Q19870583) *non-building*
- Allan and Stark Building (Q16868914): probable 141285998
- Tara House (Q19879795): probable 128686898
- Watson Brothers Building (Q20861561)
- Victoria Barracks, Brisbane (Q14935588)
- Brisbane Central Technical College (Q16846754)
- Lady Bowen Hospital, Spring Hill (Q16893884)
- St James College, Brisbane (Q14935564)
- Royal Children's Hospital, Brisbane (Q42850202)
- Vision Brisbane (Q1982118)
- Wenley House (Q24089820): probable 49748211
- King Edward Park Air Raid Shelter (Q19874930) *non-building*
- Sir William Glasgow Memorial (Q16900231) *non-building*
- Albert Hall, Brisbane (Q65044374)
- Royal Brisbane Hospital Nurses' Homes (Q19878216)
- Warriston, Red Hill (Q24089810): probable 558734880
- Victoria Flats (Q24041067)
- Suncorp Metway Plaza (Q7639074): probable 373595546
- Queensland Centre for Photography (Q5694912): probable 192901617
- Victoria Park Golf Clubhouse (Q24089811)
- 205 North Quay (Q132775496): probable 64143003
- T & G Building, Brisbane (Q7672619): probable 128972120
- Oscar Towers (Q139827109): probable 140793586
- Prince Consort Hotel (Q19817785): probable 543431357
- Exhibition railway station (Q5420232)
- A1 @ SW1 South Bank (Q4648956): probable 192901620
- Mercy Heritage Centre Brisbane (Q6818742): probable 1210283450
- National Australia Bank (Q19876051): probable 141300663
- Gona Barracks (Q19873820)
- Austral Motors Building (Q19870820): probable 16368565
- Monier Ventilation Shaft 1 (Q19875715) *non-building*
- Ann Street Church of Christ (Q4766692): probable 26384906
- ANZAC Square Arcade (Q4653098): probable 141456051
- St Pauls Presbyterian Church Hall, Spring Hill (Q19817797)
- Australian Cinémathèque (Q130755218): probable 7698202
- St Andrews War Memorial Hospital Administration Building (Q19879368)
- Victoria Park, Brisbane (Q21030032)
- Athol Place (Q19870799): probable 118521503
- Bellmount, Spring Hill (Q19871244): probable 1365008217
- St Pauls Presbyterian Church, Spring Hill (Q19817798)
- Canberra Hotel, Brisbane (Q20392000): probable 141456629
- Kelvin Grove State College buildings (Q107970021): probable 10075636
- St Brigid's Convent, Red Hill (Q19879371)
- Albert Park (South) Air Raid Shelter (Q19870585) *non-building*
- Wharf Street Congregational Church, Brisbane (Q7990663) *non-building*: probable 26253030
- Acme Engineering Works (Q19817725): probable 125442483
- TAFE Halls of Residence, Kelvin Grove (Q19879753)
- Rothwells Building (Q19878181)
- Baroona Hall (Q19871119): probable 558784544
- Centenary Pool Complex (Q19817738) *non-building*
- Broadway on the Mall (Q4972553): probable 141300663

## Sources

- **Wikipedia (raw wikitext via the MediaWiki API):** each building's article, plus https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_Brisbane. Per-entry URLs are in `cbd.json`.
- **Wikidata (API, not SPARQL):** https://www.wikidata.org/wiki/<QID> for each entry; property P2967 holds the QHR id.
- **Queensland Heritage Register:** ids cited as https://apps.des.qld.gov.au/heritage-register/detail/?id=<id>. **These were not read.** The host redirects to a blocked domain, and Wikipedia's transcriptions were used instead.
- **OSM:** `tools/brisbane/cache/osm.json` (wikidata, name and addr tags) and `public/data/brisbane/map.json`.
- **Photo:** https://en.wikipedia.org/wiki/File:Parliament_House,_Brisbane.jpg, the Wikipedia lead image, used for the Parliament House colour sample.
