# Brisbane Grammar School (BGS): real-world dossier

The hero location. The machine-readable companion is `bgs.json` (same folder): per-building `osmIds`, materials, hex colours, roof, storeys, heights, features and sources, plus `ambiguous`, `offCampus` and `site` blocks.

Coordinates use game metres: +X east, -Z north, Y up, origin lat -27.4635 lon 153.0210.
Confidence labels:
- **[S] sourced**: stated in a cited source.
- **[I] inferred**: my estimate from photos, the OSM position or the DEM.

Every hex colour is [I] unless noted.

## Sources

| key | URL | status |
|---|---|---|
| QHR-W | https://en.wikipedia.org/wiki/Brisbane_Grammar_School_Buildings | fetched (raw wikitext). A CC-BY transcription of QHR entry 600124 |
| QHR | https://apps.des.qld.gov.au/heritage-register/detail/?id=600124 | **not verified directly**: the page returned "page not found" from here |
| WP | https://en.wikipedia.org/wiki/Brisbane_Grammar_School | fetched |
| AAU | https://architectureau.com/articles/lilley-cente/ | fetched via Firecrawl, because direct fetch was blocked |
| C01..C10 | https://commons.wikimedia.org/wiki/File:Brisbane_Grammar_School_Buildings,_2020,_NN.jpg (01, 03, 06, 07, 08, 10) | thumbnails viewed; colours sampled by k-means |
| CSWG | https://commons.wikimedia.org/wiki/File:S_W_Griffith_Building_BGS.jpg | viewed |
| OSM | `tools/brisbane/cache/osm.json`, `public/data/brisbane/map.json` | local |
| DEM | `tools/brisbane/cache/dem.bin` (Terrarium z15) | local, coarse |

Wikidata and the Commons category API were rate-limited (HTTP 429) and were not used. Commons files 05, 09, 11 and 12 and the Administration Building photo were also rate-limited.

## Corrections to current assumptions

- **No tower.** BGS has no clock tower or bell tower. Its vertical accents are the steep Great Hall gables, the pyramidal flèche on the Administration Building with a memorial bellcote and clock on its west gable (1928), and the spire-like octagonal slate roof of the War Memorial Library. [S] QHR-W
- **Brick, not sandstone.** The core buildings are face brick with cream rendered or cement dressings. Sandstone appears only as dressings on the War Memorial Library and the S.W. Griffith Building. The Main Building porch is **Oamaru stone**, a pale New Zealand limestone. [S] QHR-W
- **Main Building frontage.** The Main Building's principal frontage faces **south to College Road**, overlooking the CBD. It does not face Gregory Terrace. Gregory Terrace, to the east, carries the main entrance drive and the westward vista to the War Memorial Library. [S] QHR-W
- **map.json is wrong for all 28 `bgs` footprints:**
  - Every roof is `roof: flat`, and the heights are 5.2–9.2 m.
  - The Main Building and the Library are `style: stone`.
  - The real heritage buildings have steep gables, hips and pyramids roofed in slate or tile.

## Site [S] QHR-W unless noted

- **Address:** 24 Gregory Terrace, Spring Hill. Listed on the QHR on 21 Aug 1992 (id 600124). The Wikipedia coordinate (-27.4598, 153.0171) converts to about (x -385, z -411) [I].
- **Bounds:**
  - South: College Road (formerly New Road). In the game it sits at z ≈ -326 at x -360 and runs WNW to (-632, -426) [OSM].
  - East: Gregory Terrace (x ≈ -226..-260). The main entrance is from Gregory Terrace.
  - North: the North Coast railway cutting.
- **Terrain:** the buildings sit on a ridge crest, a finger-shaped plateau running west from Gregory Terrace.
  - The primary buildings (Main Building, Administration Building, Library) stand on the highest point.
  - Secondary buildings sit on the north and east slopes.
  - The sports grounds lie to the NW on a lower terrace cut into the hill.
  - The south side is screened from College Road by a vegetated embankment.
- **Elevations from the repo DEM [I]:**
  - Plateau: about 56 m (Boarders Lawn 57.5).
  - College Road below the Main Building: 42.4. At the Lilley Centre: 44.9. At the Gregory Terrace junction: 51.0.
  - Main oval: 42.8. Lower oval: 26.5.
  - The drop is roughly 13 m from the plateau to College Road, and again from the plateau to the oval.
- **Retaining structures:**
  - A brick batter wall at the New Building [S].
  - An oval terrace cut into the hill [S].
  - The Lilley Centre's lower two storeys are dug into the College Road cliff [S] AAU.
  - A porphyry (Brisbane tuff) squared rubble wall runs along part of the south boundary [S]. Colour about `#9a7a74` [I].
  - Steel gates on brick posts at the SE boundary (disused) [S].
  - A low stone wall at the College Road entrance (1955) and entrance gates (1959) [S].
- **Landscape:**
  - Remnants of the 1879 Moreton Bay fig avenue from the gates. Figs on its north side were replaced by cocos palms in 1918 [S].
  - Royal fig trees planted in 1881 by Princes Albert Victor and George [S].
  - Lone Pine trees (1978) on the bank by the field gun [S].
  - Tall palms and bromeliad beds, and an asphalt car park south of the Main Building [S] C06/C07 photos.
- **Memorials:**
  - An Austro-Hungarian 10.4 cm field gun on a plinth south of the Main Building, beside the porch (1921) [S], C03.
  - An octagonal sandstone drinking fountain east of the Administration Building [S].

## Heritage buildings (primary group: brick Collegiate Gothic)

### Main Building, OSM `64142489` (named "Great Hall" in OSM). Match [S]

This one footprint covers the whole building. It sits at centroid (-365, -399), measures 72.6 × 31.1 m, has a long E–W axis and the highest base (52.3 m).

- **History [S] QHR-W:**
  - Foundation stone laid 28 Nov 1879. Occupied 1881. Architect **James Cowlishaw**, contractor W MacFarlane, cost about £12,000.
  - 1925: a second storey was added to the wings by the PWD (A.E. Brooks, modified by L.J. Kempster).
  - 1935: the hall's slate roof was renewed (T.R. Hall).
  - 1963: a 4-classroom addition was built at the west end.
- **Plan [S]:**
  - A central **Great Hall running N–S**, rising above two cruciform classroom wings that run E–W.
  - An Oamaru stone porch on the south.
  - A 1912 Science Wing to the NE and the 1963 classrooms to the NW.
- **Part dimensions [I]:** hall about 12 × 31 m; each wing about 30 × 12 m; porch about 8 × 6 m.
- **Walls:**
  - Dark red-brown brick, `#73544b` [I]. C03/C06/C07 sunlit clusters: #836b65, #6d554f.
  - Cream render dressings, `#e6e0cf` [I]: toothed window surrounds, hood moulds, dentil cornices, copings and buttress weatherings.
  - Oamaru porch `#c9c7b4` [I].
- **Roof [S]:**
  - Intersecting steep gables following each room's long axis, with parapeted gables and corner buttresses on the projecting bays.
  - Covered in slate with bands of fish-tailed slates. Originally banded Bangor slate with cast-iron ridge cresting.
  - Colour: pale pinkish-grey `#c3b6b2` with bands `#a29692` and `#e2dad6` [I, C06].
- **South facade (to College Road) [S]:**
  - Three double-storey projecting bays: the hall bay plus two end bays.
  - An arcaded awning between them, with a sheet-metal roof, rendered spandrels and paired cast-iron columns with Gothic capitals.
  - The bays carry pairs of pointed-arch tracery windows with a rosette above. Rectangular windows with pointed-arch motifs sit between the bays.
- **Other facades [S]:**
  - East and west: one central projecting gabled bay each.
  - North: timber verandahs (paired posts, battened balustrades). Only the hall's bay shows on this side.
- **Great Hall [S]:**
  - Large traceried stained-glass windows at the N and S ends (Ferguson & Urie, c.1881).
  - Lancets along the sides.
  - Interior: arched braced timber trusses and a sky-blue ceiling with about 500 gold stars.
- **Porch [S]:** an aedicule with arched entries on the east and west (pediments, paired half-columns) and two arches to the south. Carved oak, holly and shamrock capitals. Quatrefoil cornice, pediment and balustrade.
- **Storeys and heights:** 2 storeys [S]. Heights [I]: wing eaves about 8.5 m, wing ridge about 13 m, bay gable apex about 14 m, hall ridge about 16.5 m, porch about 6 m.

### Administration Building (former Science Wing), OSM `64142490`. Match [S]

Centroid (-339, -424), 27.6 × 13.4 m. It joins the north side of the Main Building's east wing.

- **History [S]:** built 1912 to designs by G.D. Payne. Bellcote added 1928 (A.E. Brooks). Converted to administration offices in 1966 (Colin Trapp).
- **Materials [S]:** brick with light dressings, a pitched **tiled** roof and a pyramidal **flèche**. Parapeted gabled bays with corner buttresses on the north, east and west.
- **Colours [I]:** brick `#73544b`, roof `#8a8683` (grey tile seen at the edge of C07; the colour is not stated in any source).
- **Elevations [S]:**
  - East and west gables: two large pointed-arch windows below three small lancets.
  - West gable: a memorial bellcote with a **clock** below the bell.
  - North: a gabled bay with two pointed-arch windows and a rosette, flanked by two single-storey gabled bays.
  - The 1966 work replaced the windows with steel mullions and concrete spandrels.
- **Storeys and heights:** 2 storeys. Heights [I]: eaves about 8 m, ridge about 13 m, flèche about 17 m.

### War Memorial Library, OSM `480017436`. Match [S]

Centroid (-318, -404), about 11 × 9.4 m octagon, directly east of the Main Building. It closes the westward vista from Gregory Terrace, which is framed by two 1960s buildings.

- **History [S]:** foundation stone laid on Anzac Day 1923; opened 11 Nov 1924. Architect **John Barr**, supervised by A.E. Brooks. Builder Peter Frew. Stained glass by C.E. Tute.
- **Walls:**
  - **Red brick in English bond**, `#8a5b45` [I, C08]. Noticeably more orange than the Main Building.
  - Sandstone dressings `#cdbfa6` [I]: hood moulds, toothed surrounds, a trefoil battlement, and two courses of rough-hewn stone at the base. Concrete was substituted for freestone in the parapets [S].
- **Roof:** a steep octagonal **slate** pyramid with four dormers and an apex spike [S]. Colour `#8f8782` [I].
- **Features [S]:**
  - Stepped buttresses at the corners with pinnacles.
  - The faces alternate between paired lancets and single lancets with a dormer above. There are 12 high stained-glass windows.
  - Pointed-arch doors on the north and south with gabled sandstone surrounds.
- **Storeys and heights:** 1 tall storey. Heights [I, from C08 proportions]: parapet about 8.5 m, apex about 15 m, finial about 17 m.

## Heritage buildings (secondary group)

### New Building (1916), OSM `62753309` "N Block". Match [I]

The register describes a 2-storey building with an E–W axis, immediately north of the Main Building. N Block fits: 42.8 × 14.8 m, E–W axis, base about 6 m below the plateau.

- **Design and build [S]:** G.D. Payne, with PWD drawings by H.J. Parr. Contractor John MacArthur.
- **Materials [S]:** brick, rendered concrete lintels, timber verandahs on the north and south, and a **gambrel roof of fibro-cement tiles**. Payne originally specified red fibro-cement slates.
- **Siting [S]:** cut into the escarpment, so it is 1 storey on the south and 2 on the north. A brick batter wall retains the slope, and a timber bridge crosses it at first-floor level.
- **Gables [S]:** vertical battens with a tulip motif and curved valances.
- **North verandahs [S]:** serve as a grandstand for the oval.
- **Colours [I]:** walls `#7a5244`, roof `#8c4a3c`. Neither colour is verified.

### School House (1887), OSM `62752010` "Roe Building". Match [I]

The register puts it west of the Main Building on a slope, with the 1972 wing adjoining to the north. Roe Building fits that position, and headmaster R.H. Roe lived in the School House.

- **Design and build [S]:** architect **Richard Gailey**. Opened in 1887.
- **Form and materials [S]:** 3 storeys of painted brick, originally "red-and-white brick".
- **Roof [S]:** **red terracotta tiles** (slate was replaced in the 1950s). A low central hip with steeper edges cut by gables.
- **Elevations [S]:**
  - East and west: symmetrical gabled bays with paired windows.
  - South: a 1½-storey portico flanked by bay windows.
- **Windows [S]:** triangular heads on the top floor, arched on the first floor, flatter arches on the ground floor.
- **Other details [S]:** rounded triangular vents in the gables and patterned brick string courses.
- **Colours [I]:** walls `#9b5a44`, roof `#a3503a`. Heights [I]: eaves about 10.5 m, ridge about 15 m.

### 1972 boarding wing, OSM `62751998` "Harlin House (boarding)". Match [I]

A 3-storey reinforced-concrete wing by Colin Trapp [S].

### S.W. Griffith Building (Old Correspondence School), OSM `62752069`. Match [S]

Named in the register. It stands west of the School House on a lower terrace and fronts College Road.

- **History [S]:** built 1899 by the PWD as the Stock Institute. A rear wing was added in 1923–25. Acquired by BGS in 1992.
- **Form and materials [S]:**
  - 2 storeys of **banded red brick**, `#a85c3e` [I, CSWG].
  - Sandstone or beige brick courses, `#d9ccb0` [I].
  - A blue-grey brick base band.
  - A **red corrugated-iron hipped roof**, `#8e3b2e` [I].
- **Entry and windows [S]:**
  - A sandstone-arched portico with rusticated pilasters.
  - Splayed brick flat arches on the upper windows.
  - Sandstone lintels and keystones on the 1899 section.

### Toilet block, OSM `62751996` (tagged amenity=toilets). Match [I]

A 2-storey brick block on the escarpment NW of the Main Building, with a corrugated-iron roof, rendered lintels and a portico [S].

### 1963 west classroom addition, OSM `64142488` "W Block". Match [I, low confidence]

Placed by its position NW of the Main Building.

## Modern buildings

| OSM id | OSM name | real identity | date | architect | notes | match |
|---|---|---|---|---|---|---|
| 63603060 | Centenary Hall | Centenary/Centennial Hall | opened 14 Oct 1969 (plaque, C10) | not found | Assembly hall with gallery [S] WP; materials unknown | [S] name |
| 63603064 | Centenary Building | probably the 1969 centenary library | c.1969 | not found | With Centenary Hall, frames the Gregory Tce vista | [I] |
| 62753308 | The Lilley Centre | Lilley Centre | opened 26 Feb 2010 | **Wilson Architects** (Hamilton Wilson) | 4 storeys to College Rd, reads as 2 from campus; dark **zinc** (`#2f3d4b` [I, C01]), **mirror glass** NE facade reflecting the Great Hall, frameless green glass, perforated aluminium fringe, brick datum walls W/S, translucent glass-channel "barcode", vertical fins SW, "Ned Kelly" slot, no visible roof [S] AAU | [S] |
| 9858931 | Brisbane Grammar Sports Centre | Indoor Sports Centre | opened 3 Mar 2000 | not found | double court, 10-lane 25 m pool [S] WP | [S] |
| 64142478 | Centre for Art | former gymnasium (Frank Walker Gym, 1953?) | conversion after 2000 | not found | WP: old gym became Centre for Art | [I] |
| 64142477 | Middle School | Middle School | 2002 (first intake 2003) | not found | | [S] |
| 64142479 | Middle School Amphitheatre | | c.2002 | | | [S] name |
| 64142487 | Music Block | probably incl. Music Auditorium (1982) | | | | [I] |
| 62752048 | Cricket Pavilion | possibly the 1961 players pavilion | | | | [I] |

**Ambiguous; no identity chosen:**

| OSM id | OSM name | candidates |
|---|---|---|
| 62751995 | Science Labs | 1960 science block, or 1965 Advanced Science Labs |
| 64142491 | H Block | 1975 Humanities Building, or 1967 Manual Training Building raised in 1981 |
| 62752103 | Assistant Head of Boarding Residence | the 1962 headmaster's brick residence? |
| 479987194, 479987195, 480017412 | unnamed | small outbuildings |

**Off campus:** `1495327944`, `1495441429`, `1495441430` and `1549831418` are tagged `bgs` because they fall inside the school polygons. They sit at z < -590, in the playing fields and tennis area north of the railway. 1495327944 may be the tennis grandstand (unverified).

**Missing from the map:** the **STEAM precinct** (opened 2024, near the Indoor Sports Centre) has no OSM footprint.

## Not verified

- The QHR page itself (not reachable from here).
- Wikidata (rate-limited).
- Architects of the 1960s and 2000s buildings, other than the Lilley Centre.
- Current roof colours of the Administration Building, New Building and School House.
- All heights. No published heights were found; every figure is an [I] estimate.
- Hex values. They come from 960 px Commons thumbnails, which are affected by sun and shade, so treat them as ±10% in lightness.
