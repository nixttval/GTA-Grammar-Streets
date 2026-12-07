// OSM ids of the buildings the hero landmarks (heroes.js) model in place of the generic builders. buildings.js plans
// them as mode 'hero' (drawn by ./index.js, collision from the outline as before); tools/unreal/export-meshes.mjs
// writes the hero geometry instead of its own walls for them. Keep in step with heroes.js.
export const HERO_IDS = new Set([
  // Brisbane Grammar School: Main Building, Administration, War Memorial Library, School House, New Building,
  // S.W. Griffith Building, 1963 west addition, heritage toilet block
  64142489, 64142490, 480017436, 62752010, 62753309, 62752069, 64142488, 62751996,
  243893440,    // Brisbane City Hall clock tower (the hall stays the facade kit's; its dome and portico are added)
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
]);
