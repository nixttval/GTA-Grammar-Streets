// OSM ids of the buildings the hero landmarks (heroes.js) model in place of the generic builders. buildings.js plans
// them as mode 'hero' (drawn by ./index.js, collision from the outline as before); tools/unreal/export-meshes.mjs
// writes the hero geometry instead of its own walls for them. Keep in step with heroes.js.
export const HERO_IDS = new Set([
  // Brisbane Grammar School: Main Building, Administration, War Memorial Library, School House, New Building,
  // S.W. Griffith Building, 1963 west addition, heritage toilet block
  64142489, 64142490, 480017436, 62752010, 62753309, 62752069, 64142488, 62751996, 62753308,   // + the Lilley Centre (2010)
  243893440, 10836280,   // Brisbane City Hall: clock tower and the hall body (full replacement: portico, colonnades, dome)
  140809008,   // MacArthur Chambers (AMP Building, F. R. Hall 1931-34, QHR 600147): full replacement of the glass-slab placeholder
  1188913743,  // People's Palace, 308 Edward St (1910-11, QHR 600096): full replacement
  1357127285,  // Regent Theatre / Regent Building, 167 Queen St (1928-29, QHR 600140): full replacement
  8040447,      // Parliament House
  1384456307,   // The Old Windmill
  482272245,    // Roma Street station (1873 building)
  148276861,    // St Stephen's Cathedral
  7772386,      // Treasury Building
  20588068,     // Land Administration Building
  26253545,     // Customs House
  17252786,     // General Post Office
  27150587,     // Old Museum Building
  26384715,     // St John's Cathedral (Anglican)
  146577878,    // Albert Street Uniting Church
  23731495, 1460165987, 1460165999,   // Nepal Peace Pagoda and its two side pavilions (southbank.js builds them; collision walls stay)
  141298955,    // Brisbane Arcade (Queen St Mall / Adelaide St fronts; the Shrine and Anzac Square planting are node-sited sites without OSM ids)
  23579443, 927498188,   // Old State Library (1879 block and the 1959 extension)
  141453765, 141453775,  // Queensland Government Printing Office (George St and William St buildings)
  23579352,    // Harris Terrace
  23579447,    // Commissariat Store
  23579480,    // Department of Primary Industries Building (National Trust House, QHR 601093)
  361550693,    // Old Government House (Tiffin 1862, QHR 600118): the SE front (ring edges 27-31) proved against the Commons front-facade photo
  24228971,     // Gallery of Modern Art (Architectus 2006): long axis bearing 49/229, glazed NE river end, dark SW Stanley Place end, cantilever roof
  146305691,    // State Library of Queensland (Gibson 1988 + 2006 redevelopment): stepped river terraces, Knowledge Walk slot
  146305201, 558992192,   // Queensland Performing Arts Centre (Gibson 1985; main ring) and the Glasshouse Theatre (2026): stacked concrete boxes, Grey St fin bay, glazed river foyers
  7698202, 18157403,   // Queensland Art Gallery (Gibson 1982) and Queensland Museum (Gibson 1986): pale board-formed concrete boxes, planted river terraces, SE entrances
  1476696349,  // Brisbane Transit Centre / old busway-roof outline: demolished 2020 (Cross River Rail Roma St station site); romast.js draws a works site, no hero mesh
  18377129, 1267671508, 1267671509,   // Queen's Wharf podium parts (casino / Leisure Deck, west terraced podium, south riverfront podium): qwharf.js draws them; collision walls stay
  565816564, 565765970, 145078167,   // Brisbane Convention & Exhibition Centre (main hall + the two Grey St extension rings): full replacement, map heights are placeholders
  140804995,   // Waterfront Place outline (162 m, one hole tiled by the 11 tower parts): not drawn (it would wrap the parts in a full-height 4.5 m rim); the parts stand from the ground and heroes.js waterfront() dresses them. Collision walls stay
  23892775,    // St Stephen's Chapel (Old St Stephen's, 1850)
  101469384,   // Ann Street Presbyterian Church (1873)
  185028159,   // St Andrew's Uniting Church, Creek St (1905)
  49233019,    // Masonic Temple, Ann St (1930)
  90942499,    // Former Queensland National Bank, 308 Queen St (Stanley 1885, QHR 600153): full replacement
  44363539,    // Baptist City Tabernacle, 163 Wickham Tce (Gailey 1890, QHR 600175): full replacement
  28741969,    // Queensland Club (Stanley 1884, QHR 600113): full replacement
  140792955,   // The Mansions (Addison 1889): full replacement
  23892825,    // Naldham House, 193 Mary St (McCredie Bros & Chambers 1888, QHR 600133): full replacement
  48850876,    // Old Mineral House, 2 Edward St (Gailey 1888, QHR 600092): full replacement
  128689093, 140809488,   // Tattersalls Club (Hall & Prentice 1926 / Art Deco 1939, QHR 600093): full replacement of both outline parts
  48850870,    // The Port Office, 39 Edward St (Stanley 1879-80): full replacement
  49748194,    // Metro Arts, 109-117 Edward St (1890): full replacement
  24317203,    // Naval Offices, 3 Edward St (1900-01): full replacement
  49748198, 49748199,   // Spencers Building, 43-51 Edward St (Stanley 1889-90): full replacement of both halves
  130636821,   // National Australia Bank, 180 Queen St (Henderson 1930): full replacement of the generic glass slab
  140806847,   // Perry House / Royal Albert Hotel (Chambers 1911-13, QHR 600103): full replacement
  90723941,    // Commonwealth Government Offices, 232 Adelaide St (Murdoch 1933-36): full replacement of the glass-slab placeholder
  141456051, 90723937,   // Queensland Government Offices / Anzac Square Building (two OSM parts, drawn as one block): full replacement
  185028090,   // Shell House / Rothbury on Ann, 301 Ann St (Hall & Phillips 1933): full replacement
  130996364,   // Colonial Mutual Chambers, 62 Queen St (Gailey 1883, QHR 600160): full replacement
  188543073,   // United Service Club Premises, 183 Wickham Tce (Montpelier c1910 + the Green House c1907): full replacement of the 17.2 m white box
  187141249,   // Wickham House, 155-157 Wickham Tce (F. R. Hall 1923-24, QHR 601180): full replacement of the red-brick placeholder box
  646139850,   // Theosophical Society Building (Callender House), 355 Wickham Tce (QHR 600169, 1863-64 + Dods 1910-12): full replacement
  186586595,   // Orient Hotel, 560 Queen St at Ann St (Gailey 1875/1884, QHR): full replacement of the 4-storey placeholder box
  141002667,   // Treasury Hotel, 175 George St (John Hall & Son 1887-88, QHR): full replacement of the 3-level brick box
  141002668, 129998387, 129998388,   // Hunters Buildings, 179-191 George St (Gailey 1886, QHR): the three-lot cream three-storey frontage next to the Treasury Hotel
  316746073,   // John Mills Himself Building, 40 Charlotte St (1919, QHR 1992): full replacement of the 3-level brick box
  140799320,   // St Luke's Church of England, 18 Charlotte St (J. S. Murdoch 1904, QHR 1992): full replacement of the extruded box
  106225768,   // Church House, Ann St (QHR 600077): full replacement of the 4-storey placeholder
  186079887,   // Inchcolm, 73 Wickham Tce (J I Green & Son 1930, QHR 600170): full replacement
  49748178,    // Brisbane Synagogue, 98 Margaret St (Morry 1885-86, QHR 600127): full replacement of the glass-slab placeholder
  141001956,   // Bank of New South Wales, 33 Queen St (Hall & Devereux 1928-30, QHR 600154): full replacement of the glass-tower placeholder
  44362503,    // Craigston, 217 Wickham Tce (Atkinson & Conrad 1927, QHR 600165): full replacement of the brick-override box
  186247884,   // Webber House, 439 Ann St (1904, QHR 600079): full replacement of the six-level placeholder
  93414426,    // The Manor Apartment Hotel (Colonial Mutual Life Building, 1930-31): full replacement
  48850877,    // Smellie's Building, 32 Edward St (Chambers 1895-96, QHR 600097): full replacement
  125140110,   // Port Office Hotel, 40 Edward St (Cowlishaw 1876, QHR 600098): full replacement of the 2-level placeholder
  140808685,   // Catholic Centre (Edwards Dunlop Building), 143/149 Edward St (Slatyer & Cosh 1900, QHR 600091): full replacement of the 5-level placeholder
  108292994,   // Exchange (Stock Exchange) Hotel, 131 Edward St at Charlotte St (Brisbane Heritage Register 2056): full replacement of the 2-level placeholder
  49748193,    // Victory Hotel, 127 Edward St (Brisbane City Council Heritage Register; built 1855 per Wikipedia, rebuilt after 2008 fire): full replacement of the 2-level placeholder
  49748205, 49748206, 49748207, 49748208,   // Youngs Building, 93-103 Edward St at Mary St (1910, repaired 1912, QHR 600102): full replacement of the three red-brick strips and the corner render lot
  140809613,   // Embassy Hotel (Hotel Embassy), 178 Edward St (OSM address 188) at Elizabeth St (BCC Heritage Register 2060): full replacement of the 5-level placeholder
  140806952,   // Invicta House, 172 Edward St at Elizabeth St (BCC Heritage Register 2059): full replacement of the 5-level placeholder
  140806953,   // Pioneer House, 166 Edward St (listed on the Brisbane heritage register): full replacement of the generic 5-level placeholder
  124476474,   // Henry Box & Son Coachbuilders Building (former), 104 Edward St (BCC Heritage Register 276): full replacement of the 5-level placeholder
  128686899,    // Heckelmanns Building, 171 Elizabeth St (Stombuco 1884, rebuilt 1891, QHR 600104): full replacement of the 5-level placeholder
  128686898,    // Tara House (Irish Club), 175 Elizabeth St (Richard Gailey c1878, QHR 600105): full replacement of the 5-level placeholder
  49748167,    // Mooneys Building, 130-132 Mary St (Stanley 1883, QHR 600130): full replacement of the glass-slab placeholder
  49748188,    // Perkins & Co wine and spirit store, 138 Mary St (c1901, QHR 600131): full replacement of the glass-slab placeholder
  49748203,    // 169 Mary St (Coal Board Building; Gailey 1887-88, QHR 600132): full replacement of the 5-level placeholder
  1153872936,  // Rothwells (237) and Rowes (235) Buildings, Edward St (1885, QHR 600094 / 600095): one OSM way, full replacement of the 12-level glass placeholder
  108179952,   // Telecommunications House (Corbett Chambers), 283 Elizabeth St (Chambers 1906-07, QHR 600110): full replacement of the 5-level placeholder
  141195653,   // Charlotte House, 139-145 Charlotte St (Lough 1888-89, QHR 600082): full replacement of the 5-level brick placeholder
  108180190,   // F. H. Faulding & Co Warehouse, 168 Charlotte St (Brisbane Heritage Register; OSM labels it Queensland Holocaust Museum): full replacement of the generic 1-level concrete box
  125718781,   // Acme Engineering Works / HB Sales, 125 Margaret St (Longland 1912, QHR): full replacement of the 13-level glass placeholder (abuts Watson)
  125442484,   // Watson Brothers Building, 129 Margaret St (Gailey 1887, QHR 600126): full replacement of the glass-tower placeholder
  49748197,    // R Martin & Co Building, 41 Edward St (Wilson 1885-86, QHR 600099): full replacement of the 3-level placeholder
  153774395,   // Transcontinental Hotel, 462-468 George St (Stanley 1883-84, QHR 600122): full replacement of the 5-level placeholder
  141281678,   // Palings Building, 86 Queen St (Gailey 1885, QHR): full replacement of the 4-level placeholder
  26385311,    // St Martin's House, 373 Ann St (Lange Powell 1922, QHR): full replacement of the 3-level placeholder
  187141408,   // Ballow Chambers, 121 Wickham Tce (Lange Powell 1924-26, QHR 600164): full replacement of the 6-level red-brick placeholder
  106225770,   // The Deanery (Adelaide House), 417 Ann St (c1853, QHR 600078): full replacement of the hipped stone placeholder
  129902331,   // Trustees Chambers (ANZ), 43 Queen St (Addison & Corrie c.1900, QHR 600157): full replacement of the 2-level placeholder
  141278384, 141278409, 141278427,   // Queen St 114-120: Edwards & Chapman (Stanley 1881-82, QHR 600139), Hardy Brothers (Gailey 1881, QHR 600138), Gardams (1881, QHR 600137): full replacement of the three L3 brick strips
  186994808,   // Lister House, 79 Wickham Tce (Nowland 1930, QHR): full replacement of the 2-level brick placeholder
  186247899,   // Castlemaine Perkins Building, 418-420 Adelaide St (T. R. Hall 1918-19, QHR): full replacement of the 3-level brick placeholder
  153545832,   // McDonnell & East Ltd Building, 414 George St (T R Hall 1912-13 / Hall & Prentice 1925-28, QHR 600120): full replacement of the 3-level brick placeholder
  24515019,   // Brisbane Dental Hospital and College, 168 Turbot St (R. C. Nowland 1938-41, QHR): full replacement of the 2-level placeholder
  236155563,   // Queensland Brewery Company Building, 501 Ann St (H. S. Macdonald 1940-42, QHR 600080): full replacement of the 3-level brick placeholder
  118521509,   // Athol Place, 307 Wickham Tce (Alexander McNab 1860s, QHR 600167): full replacement of the 2-level placeholder
  118521506,   // Bryntirion, 281-287 Wickham Tce (Furnival 1861, QHR 600166): full replacement of the 2-level placeholder
  102234985,   // Brisbane School of Arts, 166 Ann St (1865-66, QHR 600072): full replacement of the 13-level glass placeholder
  186995046,   // Espie Dods House, 97 Wickham Tce (Robin Dods c1906, QHR 600172): full replacement of the 1-level brick placeholder
  1312341622,   // Cliveden Mansions, 17 Gregory Tce (Addison 1888 / 1915, QHR 602186): full replacement of the generic 2-level placeholder
  963343041, 963343042, 963343043, 963343044, 963343045, 963343046,   // Brisbane Square podium strips -> coloured pods (the shaft 963343038/39/40 stays generic)
  102370117,   // BAFS Building, 331-333 George St (Lange L. Powell 1915-16, QHR 601825): full replacement of the 3-level brick placeholder
]);

// the Shrine of Remembrance's terrace (heroes.js anzacShrine): centre = OSM memorial node 1548316448, u along (0.755,-0.656),
// v (0.656,0.755) toward the stair and the lawn. Trees from the map are kept out of it (brisbane/index.js).
export const SHRINE = { c: [541.03, 314.02], u: [0.755, -0.656], u0: -11, u1: 11, v0: -8, v1: 9.2 };
export const inShrine = (x, z, pad = 0.8) => {
  const dx = x - SHRINE.c[0], dz = z - SHRINE.c[1], u = dx * SHRINE.u[0] + dz * SHRINE.u[1], v = -dx * SHRINE.u[1] + dz * SHRINE.u[0];
  return u > SHRINE.u0 - pad && u < SHRINE.u1 + pad && v > SHRINE.v0 - pad && v < SHRINE.v1 + pad;
};
