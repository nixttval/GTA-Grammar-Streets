# Google Photorealistic 3D Tiles and Cesium ion: terms for a free, public web game

Retrieved 2026-12-07. This is a reading of the published terms, not legal advice. Quotes are verbatim, apart from whitespace and line wrapping. Where the **saved copy** column says yes, every quote from that page was machine-checked (whitespace-normalised substring match) against the saved copy: 16 quote segments, 0 mismatches. Quotes from the other three pages were compared by eye with the scrape output.

The pages were reached with the Firecrawl scrape tool, because `developers.google.com`, `cloud.google.com` and `cesium.com` are blocked by this environment's egress proxy.

| key | page | version shown on the page | saved copy |
|---|---|---|---|
| G-POL | https://developers.google.com/maps/documentation/tile/policies (Map Tiles API Policies) | "Last updated 2026-11-19 UTC" | yes |
| G-TOS | https://cloud.google.com/maps-platform/terms (Google Maps Platform Terms of Service) | no date captured | yes |
| G-SST | https://cloud.google.com/maps-platform/terms/maps-service-terms (Service Specific Terms) | "Last modified November 24, 2026" | yes |
| C-TOS | https://cesium.com/legal/terms-of-service/ (Cesium ion SaaS MLA) | "Major updates: August 20, 2025 (Minor updates: August 27, 2025)" | yes |
| C-B2 | https://cesium.com/legal/terms-for-google/ (Appendix B-2: Google Maps Content) | "Major updates: August 20, 2025" | no: quoted from the scrape output |
| C-PRICE | https://cesium.com/platform/cesium-ion/pricing/ (plans and FAQ) | no date | no: quoted from the scrape output |
| C-GUIDE | https://cesium.com/learn/ion/content-usage-and-attribution-guide/ | no date | no: quoted from the scrape output |

The saved copies are in the R1b scratch folder, `terms/*.md`. They are not committed to the repo.

## TL;DR for Grammar Streets

1. **Live streaming only.** Both routes allow streaming the tiles live into a public web page or app. Neither allows downloading, baking or caching the tiles into a shipped build, including the Unreal export and any offline or packaged mode. The only exception is ordinary HTTP caching that honours the response headers.
2. **Attribution is mandatory and on screen:**
   - the **Google Maps logo**, 16–19 dp high, unmodified and not overlapped;
   - Google's **data attribution string**, aggregated from the `copyright` field of every visible tile;
   - when the tiles come through ion, the **Cesium ion logo** prominently on the main application window.

   Our own OSM-derived buildings, rendered beside Google tiles, must be clearly distinguishable in the attribution (the "hybrid visualizations" rule).
3. **Nothing derived from the tiles.** Our 3D content must not be "extracted, traced, or otherwise derived" from Photorealistic 3D Tiles. My reading, not a quote: using the tiles as a visual reference to model or colour our buildings would count. Keep facade and colour research sourced from photos and Wikipedia, as in this folder's dossiers.
4. **Commercial vs free.** The Cesium ion **Community (free)** plan is for "Personal and non-commercial use". A free game with no revenue, made by an individual or a company under US$50K revenue or funding, fits the FAQ's "Non-commercial personal projects". The plan caps **Google Photorealistic 3D Tiles at 1,000 root tiles a month**, so a public game would likely exhaust it quickly (my estimate; it depends on traffic and how root-tile sessions are counted). For a direct Google key, Google's terms have no separate non-commercial tier; it is pay-as-you-go above the free quota.
5. **Child-directed apps are banned (red flag).** Both Google's terms and Cesium's Google appendix forbid use in an app "directed to children" under COPPA. If Grammar Streets is aimed at school students, especially under-13s, **do not use Google tiles at all**, via either route. Get a legal opinion first.
6. **No non-Google maps alongside.** Google 3.2.3(e) bans using the Core Services "with or near a non-Google Map". That could be read to cover OSM-derived streets or minimaps rendered next to Google tiles. It is an open question for counsel. Cesium's guide reads it narrowly, using the example of Places data on a Bing map.

## A. Direct Google Map Tiles API key (Photorealistic 3D Tiles from tile.googleapis.com)

### Public, free web game

There is no clause that limits use to non-commercial or private apps. The licence is "to use the Services in Customer Application(s)" (G-TOS 3.1). The applicable limits are the restrictions below and the AUP.

> "Google grants to Customer a non-exclusive, non-transferable, non-sublicensable, license to use the Services in Customer Application(s)." (G-TOS 3.1)

The game's own terms of service must pass Google's terms through to users:

> "The Customer Application's terms of service will (A) notify users that the Customer Application includes Google Maps features and content; and (B) state that use of Google Maps features and content is subject to the then-current versions of the: (1) Google Maps End User Additional Terms of Service ... and (2) Google Privacy Policy" (G-TOS 3.2.2(a)(i))

Children:

> "Customer will not ... access or use the Services ... (vi) in a Customer Application that would be deemed to be a "Website or online service directed to children" under the Children's Online Privacy Protection Act (COPPA)." (G-TOS 3.2.1(c)(vi))

### Attribution

> "Customer will display all attribution that (i) Google provides through the Services (including branding, logos, and copyright and trademark notices); or (ii) is specified in the Maps Service Specific Terms. Customer will not modify, obscure, or delete such attribution." (G-TOS 3.2.2(b))

> "You must include clear Google Maps attribution when displaying content from Google Maps Platform APIs in your app or website. Attribution should take the form of the Google Maps logo whenever possible. In cases where space is limited, the text **Google Maps** is acceptable." (G-POL)

The logo rules are:
- "Minimum logo height: 16dp"
- "Maximum logo height: 19dp"
- "Minimum logo clear space: 10dp on left, right and top, 5dp on the bottom"
- "Include an accessibility label with the text **Google Maps**."

(G-POL)

> "For Photorealistic 3D Tiles, attribution data is returned in each tile request. You must aggregate, sort, and display in a line, all attributions for displayed tiles; usually along the bottom of the rendering." (G-POL)

> "When you use the Map Tiles API to display Google Maps using a third-party renderer, you must not overlap or obscure the Google logo with any other logo, such as the renderer's logo." (G-POL)

The hybrid rule applies directly to our setup, where our own city sits in the foreground and Google tiles form the far field:

> "As an example, consider combining Photorealistic 3D Tiles (as background filler) with your own photorealistic models (in the foreground). Users could be confused regarding which components of the scene originate from Google Maps data. In such cases, you must clearly state in your UI attribution string or user flow which part of the scene originates from Google Maps data." (G-POL)

> "You may overlay your own 3D objects on Photorealistic 3D Tiles as long as the 3D objects aren't extracted, traced, or otherwise derived by hand or machine from Photorealistic 3D Tiles." (G-POL)

In Cesium for Unreal, G-POL says to enable **Show Credits On Screen**. Our `tools/unreal/ue/cesium_setup.py` already creates the tileset with credits enabled and lists a manual check that the logo shows.

### Caching and offline storage

> "(a) No Scraping. Customer will not export, extract, or otherwise scrape Google Maps Content for use outside the Services. For example, Customer will not: (i) pre-fetch, index, store, reshare, or rehost Google Maps Content outside the services; (ii) bulk download Google Maps tiles, ..." (G-TOS 3.2.3(a))

> "(b) No Caching. Customer will not cache Google Maps Content except as expressly permitted under the Maps Service Specific Terms." (G-TOS 3.2.3(b))

> "Subject to the terms of your Agreement, you must not pre-fetch, index, store, or cache any Content except under the limited conditions stated in the terms." (G-POL)

> "You may not use Map Tiles API for any non-visualization use cases, such as: ... Offline uses, including for any of the above" (G-POL)

> "Map Tiles API responses may include `Cache-Control` headers which should be implemented according to the HTTP protocol documentation ... your client must respect the `max-age` value, the `stale-while-revalidate` value, the `must-revalidate` directive, and the `private` directive" (G-POL)

**Inference, not a quote:** the Service Specific Terms list caching permissions for the Address Validation, Geocoding, Places, Routes, Solar and Pollen APIs and others. The saved copy (G-SST, last modified 2026-11-24) has **no Map Tiles API section and no caching permission for tiles**. Under 3.2.3(b), tiles may therefore only be held as the HTTP `Cache-Control` headers allow. Pre-baking tiles into the Unreal project, the web build or a CDN is not allowed.

### Derived content

> "(c) No Creating Content From Google Maps Content. Customer will not create content based on Google Maps Content. For example, Customer will not: (i) trace or digitize roadways, building outlines, utility posts, or electrical lines ...; (ii) create 3D building models from 45° Imagery ..." (G-TOS 3.2.3(c))

> "(e) No Use With Non-Google Maps. To avoid quality issues and/or brand confusion, Customer will not use the Google Maps Core Services with or near a non-Google Map in a Customer Application." (G-TOS 3.2.3(e))

### Commercial vs non-commercial

G-TOS contains no non-commercial carve-out. Billing is pay-as-you-go:

> "Free Quota. Certain Services are provided to Customer without charge up to the Fee Threshold, as applicable." (G-TOS 2.1)

You also must not split projects to stay under the free quota. C-B2 3(f) restates this, and G-TOS 3.2.1(c)(ii) says "in a manner intended to: (1) avoid incurring Fees".

## B. Through Cesium ion (ion asset 2275207, used by `tools/unreal/ue/cesium_setup.py`)

### Plan, commercial use and quotas

> Community, "Free (individual)": "For individual projects and evaluation", "Personal and non-commercial use" (C-PRICE)

> "When do I need a paid account with a commercial license? - If your company currently makes more than $50K in annual gross revenues or has raised funds in excess of $50K, or - If you are working on a government project, or - If you are working on funded educational research, or - If you exceed the usage limits of the free community account. The free community account can be used for - Non-commercial personal projects, or - Exploratory commercial or government development, e.g., evaluating if Cesium ion will meet your needs, or - Unfunded educational activities" (C-PRICE FAQ)

Community quotas (C-PRICE):

| quota | Community |
|---|---|
| Google Photorealistic 3D Tiles | "1,000 root tiles / month" |
| Streaming | "15 GB / month" |
| Global Imagery | "1,000 sessions / month" |

For comparison, Commercial ($149/month individual) allows 5,000 root tiles a month.

> "All Cesium ion plans have no limit to the number of apps and end users for your apps. ... All of the usage generated by your apps and end users just needs to fit into the usage limits of your Cesium ion account." (C-PRICE FAQ)

> "Contact us if you plan to integrate Cesium ion into solutions used outside your organization." (C-PRICE, footnote to the paid plans)

### Public display

C-TOS 2.2 permits display to third parties, but 2.2.1 restricts access to the service itself. Quoted together:

> "(b) to graphically display Cesium Data Output provided or generated during the Term internally within Your organization and externally to third parties; provided that, for clarity, it is noted that neither You nor any third party may continue to display or otherwise use Cesium Data Output after the Term" (C-TOS 2.2(b))

> "2.2.1 Access. The Licensed Services: (a) must be inaccessible to third parties; and (b) may not be operated (alone or as part of a Your Application) as, or to perform, a service for or on behalf of any third parties" (C-TOS 2.2.1)

**Reading.** Streaming tiles to players' browsers is "display ... externally to third parties". The game must not, however, expose the ion account or token as a service that third parties can drive. A public web game must embed an ion access token in the client. Restrict that token to the needed assets, and to our domain if ion's token settings allow it. This is my suggestion; that setting was not checked in the scraped pages. Whether a public game "operate[s] ... a service ... on behalf of third parties" is ambiguous; ask Cesium sales, as the pricing page suggests.

### Attribution

> "You must give proper acknowledgment of the copyright(s), trademarks and other proprietary notices of Cesium, including at a minimum making the "Cesium ion" logo prominently viewable to users ... the "Cesium ion" logo must be prominently displayed on the main application window of Your Application except that, for mobile applications and for immersive media like VR applications, it will be sufficient for You to display the logo on a splash screen, about page or other location" (C-TOS 2.2.3)

> "Your software or content must display the Google Maps logo if it includes Google data, such as Google Photorealistic 3D Tiles. Cesium client software does this for you." (C-GUIDE)

> "Cesium's client software displays data attribution by default, usually behind a link labeled "Data attribution."" (C-GUIDE)

Because Google's own terms are incorporated, all of section A's attribution rules also apply. C-B2 Schedule I §1(c) incorporates the Map Tiles API Policies.

### Caching and offline storage

> "2.2.2 Offline Use. Except for Clips to the extent expressly permitted under Section 2.3 below, You may not copy, store, or redistribute any portion of Cesium Data Output in, or for use in, an offline, disconnected, or local computer environment. However, client-side and proxy-based caching are allowed as long as it is a general caching mechanism for performance that caches other internet traffic as well, and not just Cesium Data Output." (C-TOS 2.2.2)

> "b. No Caching. You will not cache Google Maps Content except as expressly permitted under the Maps Service Specific Terms" (C-B2 Schedule I 3(b))

> "(iii) download Google Maps tiles or Street View tiles for storage or rehosting" (C-B2 Schedule I 3(a)(iii))

> "Do not cache Cesium or third-party assets for use in your software or content for a period longer than is specified by those assets." (C-GUIDE)

Clips (C-TOS 2.3) cover Cesium-hosted data the user clips. They **do not** make Google tiles cacheable: B-2 still prohibits that.

### Children, non-Google maps, other

> "j. No Use in Applications Directed to Children. You will not use the Google Maps Content in a Your Application that would be deemed to be a "Web site or online service directed to children" under the Children's Online Privacy Protection Act (COPPA)." (C-B2 Schedule I 3(j))

> "e. No Use with Non-Google Maps. You will not use the Google Maps Content with or near a non-Google map in a Your Application." (C-B2 Schedule I 3(e))

> "You may not combine Google Maps Platform data with a non-Google map. For example, you may not combine Google's Places API data with the Bing Maps Road asset available through Cesium ion." (C-GUIDE)

Do not use the Bing geocoder or Bing imagery together with Google tiles (C-GUIDE "Geocoders").

The ion AI clause (C-TOS 2.2.4(xiii)) forbids using output "in, or to train, artificial intelligence models or applications".

## C. Recommendation

- **Web game (three.js):** keep Google and ion tiles **out of the shipped web game** until the COPPA question is answered. Our OSM- and DEM-based city has no such restrictions beyond OSM's ODbL attribution, already in `map.json` `attribution`.
- **Unreal far field (`cesium_setup.py`):** acceptable for **local, non-commercial development and evaluation** on the Community plan, which explicitly allows "Exploratory ... development". For a public, packaged build:
  - Tiles cannot be baked in: they must stream live.
  - The Google Maps logo, the data credits and the Cesium ion logo must be visible.
  - A public audience will exceed 1,000 root tiles a month.
  - A child-directed audience is prohibited outright.
- **Our facade research must not use Google 3D tiles or Street View as a source** (G-TOS 3.2.3(c); G-POL overlay rule). The landmark dossiers in this folder use Wikipedia and Wikidata text and Wikimedia Commons photos only.
