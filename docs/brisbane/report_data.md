BRISBANE DATA QUALITY AND BUILD PIPELINE REPORT (read-only; scratch scripts are in /tmp/claude-0/s/059008092149/scratchpad/)

Populations used below. Each count is labelled with one of these:
- [osm]: tools/brisbane/cache/osm.json. This is the padded bbox S,W,N,E = -27.481,153.009,-27.445,153.036. It has 10618 ways, 7656 areas and 10148 nodes. Areas come from both ways and multipolygon relations.
- [strict]: the geo.mjs BBOX -27.478..-27.448, 153.012..153.033. It has 7333 tagged nodes from osm.json and 10640 tagged nodes in the PBF.
- [map]: public/data/brisbane/map.json. It has 3802 buildings (3799 unique ids), 2770 roads, 2596 paths, 371 rails, 28 water, 865 parks, 59 pitches, 154 places and 5969 trees. 814 of its buildings have centroids outside EXTENT, in the 140 m margin.

== PIPELINE FACTS (file:line) ==
- tools/brisbane/geo.mjs
  - ORIGIN {lat -27.4635, lon 153.0210} at :4; BBOX at :5.
  - Projection is equirectangular; toLocal at :9. EXTENT at :13 is x -889.6..1186.1, z -1717.6..1606.8.
- tools/brisbane/fetch-osm.mjs:8-20
  - Downloads the BBBike Brisbane.osm.pbf (52 MB, cached in cache/) and runs extract_osm.py.
- tools/brisbane/extract_osm.py
  - PAD 0.003° at :15-16.
  - LINE_KEYS at :17 includes power.
  - AREA_KEYS at :18-19 has no 'boundary' and no 'power'.
  - NODE_KEYS at :20 is natural, highway, railway, public_transport, amenity, historic, tourism, leisure, barrier. It has no power, man_made, emergency, advertising or entrance.
  - Only osmium areas are kept (:38-48), which means type=multipolygon or boundary. type=building relations are NOT kept, and relations are not kept at all. Node tags are kept only for nodes that carry a NODE_KEY (:30). Way node coordinates are kept inline.
- tools/brisbane/build-map.mjs
  - DEM: cache/dem.json is AWS Terrarium z15 resampled to 4 m, 601x913, y -3..97.2. It is read at :18-24. The field is 2 m cells plus a 140 m margin (:27-31).
  - Roads at :40-63:
    - ROAD widths table at :40-44.
    - width = tag width, else lanes*3.3+(0.6 oneway | 1), else table value. It is clamped 3.5..26 (:59-60).
    - walk (footpath width each side) comes only from the table. It is zeroed only for sidewalk=no|none (:61).
    - Bridges, tunnels, covered ways and layer≠0 are atGrade=false (:47). Those are not draped or graded, but they ARE exported in map.roads with bridge/tunnel/layer.
  - Paths: highway=pedestrian is kept only when not elevated (:65). Footway, path, cycleway and steps are kept only when not elevated (:68), so footbridges and underpasses are dropped. footway=sidewalk|crossing ways are skipped outright (:67).
  - Rails: only railway=rail|light_rail (:69-70). railway=construction (Cross River Rail), platforms and subway are skipped.
  - Surfaces are produced by clipper offset and union (:93-105) and draped in 8 m pieces (:209-245). Kerbs are the walk-polygon edges, every ≤6 m (:247-256).
  - Cover-class priority loop :136-149 (later rows overwrite earlier ones). The [pitch/park→1] row at :141 runs after [wooded→5] at :138, so natural=wood inside a leisure=park (Victoria Park has 26 wood polygons) gets painted grass in class.bin. This is inferred from the order and was not sampled.
  - Buildings :260-307:
    - Skipped when: there is no `building` tag (so part-only areas are dropped, :268), building=no, location=underground, layer<0, or building=roof without height/min_height (:269); area <10 m²; centroid outside the field.
    - Height (:276) = num(height) || levels*3.4+1.2.
    - Default height (:277):
      - house/detached/terrace/... 6.5
      - garage/shed/carport/kiosk/toilets 3.2
      - apartments 16
      - HERITAGE regex 12
      - commercial/office min(40, 10+0.4*sqrt(area))
      - anything else 9, including 'tower', 'yes', 'retail', 'hotel' and 'residential'
    - roof:levels and roof:height are never read.
    - minH (:278) = min_height || building:min_level*3.4.
    - base/y0/top are relative to the mean ground under the ring (:279, :296). There is no slope stepping.
    - style comes from building:material, then height ≥45 gives glass, then type, then a random hash (:281-289).
    - roof = roof:shape || (house ? hipped : flat) (:295).
    - colour = building:colour is exported (:295), but nothing in src/world/brisbane reads it (grep shows only .style, .roof, .landmark and .height used at buildings.js:37-85).
  - Landmarks:
    - Name regex (:291-294): 'bgs' for /brisbane grammar|great hall/, 'city_hall' for /city hall/, 'roma_station' for "roma street" plus a station type. Then every building whose centroid is inside the amenity=school "Brisbane Grammar School" polygon gets 'bgs' (:301-306).
    - The comment at :290 cites src/world/brisbane/landmarks.js, which DOES NOT EXIST. src/world/brisbane holds only buildings.js, index.js and minimap.js.
  - Trees (:320-335): only natural=tree nodes, exported as [x, z, height]. Species, genus and leaf_type are discarded (:321). Woods and parks are filled with random trees at 1/90 m² and 1/700 m² (:325). Result: 5969 trees, about 1800 of them mapped. Only 1 has a nonzero h.
  - map.json writer (:349-360):
    - roads keep `nodes` (OSM node ids).
    - paths lose name, layer and id.
    - places keep only the first outer ring.
    - No furniture nodes, bridges (man_made=bridge areas) or walls/fences/retaining walls are exported.

== (1) BUILDING TAGS ==
Tag counts [osm], 5298 building areas (5250 from ways, 48 from MP relations); [strict] centroid = 3123:
- height 165
- building:levels 1340
- roof:shape 123
- roof:levels 115
- roof:height 6
- roof:colour 30
- building:colour 3
- building:material 11
- min_height 2
- building:min_level 10
- name 839
- wikidata 91
- layer 200
- start_date 18
- heritage 7
- addr:housenumber 1981

Tag counts on the same keys over the 3799 [map] building ids:
- height 157
- building:levels 959
- roof:shape 83
- roof:levels 90
- roof:height 6
- roof:colour 12
- building:colour 3
- building:material 5
- min_height 2
- building:min_level 8
- name 699
- wikidata 90

Value breakdowns [osm, buildings + parts]:
- roof:shape: flat 85, hipped 35, skillion 32, gabled 24, pyramidal 9, round 7, hipped-and-gabled 4, many 3, half-hipped 2, mansard 1.
- material: metal 20, brick 14, glass 9, wood 2, concrete 1.
- building:colour: '#c3bb8d' ×31; that value is on parts only.

Building types [osm]: yes 2622, residential 625, house 362, commercial 355, apartments 285, office 206, retail 182, roof 155, university 88, school 65, tower 58, hotel 43, industrial 35, ...

building:part areas [osm] = 271, of which 264 are part-only and 7 are both building and part, so they render twice. 232 are in [strict]. Part tags:
- height 140
- building:levels 116
- roof:shape 79
- roof:height 62
- roof:colour 83
- building:colour 47
- building:material 36
- min_height 16
- building:min_level 20
- roof:direction 19

Part values: yes 188, tower 27, roof 22, commercial 11, elevator 6, ...

How parts relate to outlines:
- 241 of the 264 part-only areas sit inside a building outline, across 97 distinct outlines. 23 have no outline.
- type=building relations: 40 in the whole PBF, 18 touching the bbox (outline+part roles; e.g. 7704162 has 27 parts, 7617582 "The Skyneedle"). They are absent from osm.json, which keeps no relations. Parts are linked only geometrically.
- Parts never reach map.json (:268 drops them).
- 33 outlines have no height/levels themselves but their parts do.
- 44 [map] outlines are lower than their tallest part by more than 20 m. Examples (map height → part max):

| Building | map height | part max |
|---|---|---|
| The One Residences | 15 | 264 |
| Meriton Infinity Tower | 14.8 (outline levels=4 = podium) | 249 |
| Soleil | 24 | 243 |
| unnamed 1568527390 | 9 | 161 |
| Brisbane Square (height='0') | 37.9 | 151 |
| River Place | 11.4 | 137 |
| Evolution Apartments | 14.8 | 120 |
| Brisbane 1 Towers | 9 | 107 |
| Admiralty Quays | 16 | 110 |
| Parliamentary Annexe | 12 | 100 |
| Park Regis | 8 | 84 |
| Mercure KGS | 11.4 | 77 |
| Pullman KGS | 11.4 | 67 |

Using part heights is the cheapest single fix.

Height source in [map], using the num() logic of :276:
- default 2798 (73.6%)
- building:levels 848
- height 156

By zone (OSM admin_level=9 suburb polygons pulled from the PBF; default/levels/height):

| Zone | default | levels | height | Default footprint |
|---|---|---|---|---|
| Brisbane City (CBD) | 215 | 228 | 132 | 163k m² of 582k m² |
| Spring Hill | 877 | 148 | 15 | 248k of 347k m² |
| Petrie Terrace | 365 | 32 | 0 | |
| Fortitude Valley | 302 | 21 | 4 | |
| Kelvin Grove | 182 | 56 | 0 | |
| Herston | 85 | 23 | 0 | |
| South Brisbane | 70 | 175 | 2 | |
| Bowen Hills | 36 | 5 | 1 | |
| Red Hill | 10 | 0 | 0 | |
| outside EXTENT (margin) | 655 | 157 | 2 | |

By type (default/levels/height):

| Type | default | levels | height |
|---|---|---|---|
| yes | 1791 | 88 | 12 |
| residential | 407 | 53 | 4 |
| house | 139 | 77 | 0 |
| commercial | 78 | 156 | 28 |
| office | 69 | 90 | 38 |
| retail | 58 | 82 | 4 |
| apartments | 45 | 133 | 24 |
| university | 35 | 42 | 14 |
| school | 32 | 18 | 0 |
| tower | 24 (all → 9 m) | 16 | 16 |
| hotel | 8 | 24 | 10 |
| church | 12 | 2 | 0 |

Default values used: 9 m ×1929, 6.5 m ×563, 12 m ×91, 16 m ×46, 3.2 m ×21; commercial/office sqrt formula 17–40 m.

Notable CBD defaults:
- Casino (Treasury) retail 10097 m² → 9 m
- Parliamentary Annexe 12 m
- Queen Adelaide Building 9 m
- unnamed train_station 1476696349 (3727 m², Roma St) → 12 m
- 360 Queen (construction) 9 m
- Skyline 9 m
- Brisbane Arcade 9 m
- St John's Cathedral 12 m
- 18 CBD/Spring Hill building=tower outlines at 9 m, e.g. Grand Chancellor 3046 m² and UniLodge on Margaret

CBD tagged heights [map]: n=361; p10 8, p25 11.4, p50 24, p75 62.4, p90 118, p99 195; max 269.7 (Skytower).

== (2) LANDMARKS (OSM ids are way ids unless noted) ==
Brisbane Grammar School: amenity=school 17017619, 78,443 m², centroid local (-471, -524).
- 25 buildings inside it. Levels are given only on: Centenary Hall 63603060 (2), Centenary Building 63603064 (2), Great Hall 64142489 (2, 1487 m²), Middle School 64142477 (3), Centre for Art (2), Middle School Amphitheatre 64142479 (2), Music Block (4), H Block (4), Administration (2), War Memorial Library 480017436 (1).
- No levels on: Sports Centre 9858931 (3726 m², layer 1), Science Labs, Harlin House, Roe Building, S.W. Griffith, Lilley Centre (2430 m²), N Block, W Block, Cricket Pavilion.
- No roof, material or height tags at all. [map] gives 28 bgs buildings with Great Hall and Centenary Hall at 8 m.
- Pitches: R.A. Henderson Oval 62686010 (soccer, 7121 m²), Number 2 Oval 62686009 (soccer, 5955 m²), unnamed cricket;rugby 480017435 (19,781 m²), cricket_nets.
- Also: Boarders Lawn, a wood, Old Boys' Bridge (man_made=bridge 703248158 plus a footway bridge layer 1), 4 footbridges, 4 steps, a retaining wall, Harlin Lane. The Inner Northern Busway runs under it (layer -1).
- Separate area "Brisbane Grammar School Playing Fields" 59535970 (12,739 m², at -363, -797) with 10 tennis courts, a parking area and 6 small buildings.

Roma Street station:
- railway=station node 9586829503.
- Heritage Station Building 482272245: train_station, levels 2, roof hipped, roof:colour black.
- Unnamed train_station 1476696349: layer 1, 3727 m², defaults to 12 m, and NOT tagged landmark because the :294 regex needs "roma street" in the name.
- Roma Street Services Building 1476696350; Feeder Station; busway station 623239809.
- Platforms 3/4 and Platforms 1–10 (some layer 1).
- [map] roma_station = Heritage building plus "Roma Street busway, platform 1" (building=transportation).

Roma Street Parklands: leisure=park 703310650, 153,042 m², at (-327, -143).
- Two lakes (natural=water 19792459 at 5041 m², 569158374 at 276 m²); streams 6 plus 3 in tunnel.
- Amphitheatre: amenity=theatre theatre:type=amphi 19792450 (1280 m²; an area, not a building).
- Spectacle Garden 7080 m²; lawns Celebration, Sunset Glade, Banyan.
- 3 piers, 1 man_made=bridge; footway bridges (8 at layer 1, 6 unlayered, 1 at layer 2) such as Allee Bridge and Fern Gully Bridge; 81 footways, 6 steps, 2 cliffs.
- 13 small buildings (Garden Room, The Hub, Harry Oakman Pavilion).
- Nodes inside: 17 drinking_water, 12 benches, 12 picnic tables, 9 artworks, 7 memorials, 6 bbq, 5 waste baskets, 2 fountains, 2 playgrounds.

City Hall: 10836280, civic, levels 4 → 14.8 m in [map].
- Clock Tower 243893440: building=yes, man_made=tower, height 85, layer 1. It is a separate building; both get landmark city_hall.

King George Square: highway=pedestrian, place=square, MP relation 19557523, 8598 m², paving_stones.
- Contains: busway station (KGS Platform 1/2 layer -2), roof canopies (373595547 height 8, 1045 m²), Adelaide Street Concourse ×2, 7 small gardens, a kerb way.
- Nodes: 15 trees, 6 benches, 3 elevators, 2 subway entrances, 2 artworks, 4 bollards.
- Neighbours: King George Central 101469133 (129 m / 27 levels); Mercure and Pullman whose parts are 77 m and 67 m.

Victoria Park / Barrambin: MP relation 13060802, 536,159 m² plus a second ring of 147,977 m².
- No leisure=golf_course anywhere (0 areas, 0 golf ways). The park has description "Former golf course", and "Victoria Park Golf Complex" 970770624 is a building tagged disused:golf=clubhouse.
- landuse=construction "Brisbane Olympic Stadium" 20973629, 287,306 m².
- 26 wood and 6 scrub polygons (Murray Spinaze Bushland); 3 ponds.
- Centenary Pool ×2; Terrace Tennis; netball, skate, BMX track, dog park.
- Ways: 47 footways, 28 cycleways (Diamond Jubilee Walk, North Brisbane Bikeway, Mosch's Tunnel), 9 steps.
- Footbridges: footway bridge 1 at layer 1 and 4 at layer 2; cycleway bridge 3 at layer 1; 3 man_made=bridge areas; Victoria Park landbridge leisure=park layer 1 23630882; Barrambin–Spring Hill Green Bridge leisure=garden layer 2 710779635.
- Busways at grade, plus in tunnel and on bridge.
- 1273 tree nodes inside.

Inner City Bypass (highway=motorway, ref M3 on most ways) [osm]:

| Segment | Ways | Length |
|---|---|---|
| at grade (lanes 2–5) | 39 | ~4.9 km |
| bridge=yes layer 1 | 11 | ~440 m |
| tunnel=yes layer -1 (lanes 2–4) | 6 | ~950 m |

- M3 motorway_link: bridges at layer 1/2/3, 23 ways, ~3.2 km.
- Other motorways in or near the area:
  - Hale St (M3): mostly at grade; one tunnel layer -1 and one bridge layer 1.
  - Riverside Expressway (M3): bridges layer 1–2, ~2.9 km.
  - Pacific Motorway: bridge layer 3.
  - Legacy Way (M5): tunnel layer -1, 9 km.
  - Clem Jones Tunnel (M7): layer -3.
- Inner Northern Busway: 69 ways, tunnels at layers -1/-2/-3 and bridges at layer 1/2.
- No cutting/embankment tags on roads. There are 17 man_made=embankment ways and 114 man_made=bridge areas [osm], neither used.

Rail [osm]: all railway=rail, 1067 mm gauge (some 1067;1435), electrified contact_line.
- Lines: Main, Suburban, North Coast, Inner City, Gold Coast, Interstate, Western, Mayne Freight Bypass, and the Merivale Bridge (bridge layer 1).
- Bridges: 47 ways at layer 1, plus a few at layer 2.
- Tunnels: 37 at layer -1 and 6 at layer -2. Examples: Inner City Line tunnel ~2.9 km and Suburban Line tunnel ~2.3 km (Central/Fortitude Valley underground platforms at layer -1).
- Cross River Rail railway=construction: tunnels layer -3 (~11.4 km) and cutting=yes ×2 (~500 m). These are the only cutting tags.
- Yard/sidings at Roma St / Mayne.
- In [map]: 371 rails with bridge/tunnel/atGrade. No platforms, no catenary, no construction lines.

Emma Miller Place: leisure=park 32923355, 6856 m², at (70, 377).
- Only 5 footways and 2 steps. Inner Northern Busway tunnel (layer -2, 9 ways) underneath. 2 toilets, 2 drinking water. No trees mapped inside.

== (3) STREET FURNITURE ==
In OSM [strict, osm.json nodes]:
- natural=tree 1815
- highway=crossing 964
- barrier=kerb 951
- amenity=bench 451
- highway=traffic_signals 437 (traffic_signals:direction forward 337 / backward 94)
- highway=bus_stop 226: shelter=yes 154, bench=yes 178, lit=yes 174, bin=yes 98
- public_transport=platform 224
- amenity=waste_basket 171
- drinking_water 149
- bicycle_parking 118
- give_way 115
- highway=street_lamp 100: only 21 have support/lamp_mount
- bollard 88
- recycling 88
- parking_entrance 91
- stop 75
- railway=switch 71
- gate 63
- picnic_table 63
- artwork 59
- information 52
- telephone 49
- elevator 41
- vending 38
- toilets 29
- memorial 28
- post_box 27
- subway_entrance 15
- amenity=fountain 14 (one named, Walter Hill Fountain)
- bbq 12
- shelter 11
- clock 3
- traffic_calming=hump/bump/table: a few

Dropped by NODE_KEYS [strict, PBF]:
- man_made=surveillance 279
- man_made=street_cabinet 128 (125 traffic_control)
- entrance 191
- emergency=fire_hydrant 17
- emergency=phone 15
- defibrillator 11
- traffic_calming=table/bump/island 46
- traffic_sign 20
- flagpole 4
- manhole 6

Power: 0 power=pole, 0 power=tower, 0 power=line/minor_line nodes or ways. Only generator ×39 (rooftop solar), substation 11, transformer 3 and cable 3. Overhead lines would have to be synthetic.

Trees [strict, 1815]:
- leaf_type 758: broadleaved 634, palm 89, needleleaved 35.
- denotation 721: park 627, street 65, avenue 16, urban 13.
- species 130: Jacaranda mimosifolia 27, Roystonea regia 23, Araucaria cunninghamii 22, Grevillea robusta 17, Cupaniopsis 7, Buckinghamia 6, Delonix regia 4, ...
- genus 121: Ficus 35, Melaleuca 35, Cupaniopsis 13, Araucaria 13, ...
- leaf_cycle 125; height 1. natural=tree_row: 10 ways.
- All of these tags are discarded at :321.

None of the furniture reaches map.json (only trees). To place it, an adapter needs a new export. Join test against [map] roads[].nodes (padded populations):

| Feature | Total | On a map.json road node list |
|---|---|---|
| signals | 581 | 548 |
| crossings | 1398 | 1266 |
| stop/give_way | 308 | 292 |
| kerb | 1389 | 1 |
| lamps | 234 | 0 |
| bus_stops | 319 | 2 |

Signals, crossings and stop/give_way can be placed by node id along road polylines once their coordinates are exported. Kerbs sit on the dropped sidewalk/crossing ways. Lamps and bus stops are free-standing, so they need raw lat/lon.

== (4) FOOTPATHS / KERBS ==
- Road ways [osm] 3300:
  - sidewalk=* 206 (both 76, left 44, no 42, separate 38, right 6)
  - sidewalk:both 323 (separate 318)
  - sidewalk:left 249 (separate 223)
  - sidewalk:right 248 (no 223)
  - Only sidewalk=no|none is honoured (:61). 'separate' and the :left/:right/:both forms are ignored, so the synthetic walk band is drawn beside roads whose real footpath is a separate way (and that way is deleted by :67).
- Separate sidewalks: footway=sidewalk 1456 ways, ~161 km [osm]. footway=crossing ways 1014 (traffic_signals 490, unmarked 449, uncontrolled 63). traffic_island 80. All dropped at :67.
- Kerb nodes: kerb tags on barrier=kerb nodes [osm]: lowered 584, flush 343, raised 6, rolled 1, untagged 17. barrier=kerb ways: 29.
- area:highway: traffic_island 10, steps 9, footway 7, pedestrian 1. Only pedestrian is used (:96).
- Crossing nodes [strict]:

| crossing | markings | count |
|---|---|---|
| traffic_signals | (none) | 462 |
| traffic_signals | yes | 23 |
| traffic_signals | dashes | 20 |
| unmarked | no | 288 |
| uncontrolled | zebra | 28 |
| other | | rest |

- Road attributes:
  - lanes 1843
  - lanes:forward/backward 73/74
  - turn:lanes 195 (+31 fwd/back)
  - placement 40
  - width 12
  - lit 730
  - surface 2873 (asphalt 2482, concrete 229)
  - maxspeed 2114
  - cycleway:* lane/shared_lane ~170
  - parking:* ~10
  - map.json keeps only lanes, width, oneway and maxspeed. turn:lanes, placement, cycleway and surface are lost.
- Barrier ways [osm]: wall 220, retaining_wall 194, fence 182, guard_rail 31, hedge 23, jersey_barrier 13. None are exported.

== (5) HEIGHT IMPROVEMENTS ==
1. Read building:part.
   - Export parts with min_height / building:min_level, height or levels, roof:shape, roof:height and colour as their own extrusions. Then raise the outline to max(part height), or suppress the outline under parts.
   - Fixes 44 outlines that are >20 m too low, including the 3 tallest towers in the city.
   - Keep type=building relations by adding a relation pass in extract_osm.py (:38-48 only sees multipolygons).
2. Treat height='0' as missing (Brisbane Square).
3. Levels-to-height factor.
   - Where both tags exist [osm, n=109, levels>2], height/levels median is 4.42 m (p25 3.68, p75 4.83), against the code's 3.4/level+1.2.
   - Recommend about 4.0 m/level (CBD offices 3.8–4.2 floor-to-floor) plus roof:levels*3 + about 4 m for the roof plant.
4. Map 'tower' to the commercial/office or apartment rule; it currently defaults to 9 m.
5. Neighbour inference: use the median of tagged buildings within 60 m.

| Zone | Defaults with ≥2 tagged neighbours | Median (neighbour − default) | Tagged median |
|---|---|---|---|
| CBD | 140 of 215 | +21.8 m | 24 m |
| Fortitude Valley | 22 of 302 | +8.8 m | 14.8 m |
| Kelvin Grove | 18 of 182 | +10.9 m | |
| Spring Hill | 126 of 877 | −1.0 m (defaults roughly right) | 11.4 m |
| Petrie Terrace | 81 of 365 | −0.2 m | |

   Inside the CBD, clamp to typical Brisbane values: CBD tower median ~24 m, p75 62 m, p90 118 m, max 270 m (Skytower). Brisbane's height cap is 274.3 m AHD under the airport OLS.
6. Lookup tables.
   - 26 default-height buildings carry wikidata, and 280 are named. Wikidata P2048 or P1101 (floors above ground) would fill named towers.
   - 646 defaults have addresses.
7. Open download sources (names only; coverage and licence NOT verified):
   - Geoscience Australia ELVIS LiDAR point clouds / 1 m DEM and DSM for Brisbane: free via elevation.fsdf.org.au. DSM minus DEM gives per-building heights and also a much better DEM than Terrarium z15.
   - Overture Maps buildings theme: public S3/Azure GeoParquet with height and num_floors where sourced.
   - Microsoft GlobalMLBuildingFootprints: some regions have height estimates.
   - Brisbane City Council / QSpatial open data: footprint, contour and DEM layers.
   - Geoscape Buildings (heights and roof types) is commercial, not free.

Gaps an adapter must expect: a new export of
- furniture nodes, with lat/lon to local via geo.mjs toLocal and Y from level.groundY
- parts
- elevated paths and footbridges with layer
- sidewalk ways
- walls/fences
- man_made=bridge decks
- tree species
- platforms

Everything is in osm.json except relations and the NODE_KEYS-excluded tags, which need an extract_osm.py change and a re-run on the cached PBF.