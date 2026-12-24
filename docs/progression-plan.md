# Boat progression and deep-sea life

Goal: give people a reason to keep holding habits by making each goal's boat visibly
grow as its anchor goes deeper, and by filling deeper water with stranger, glowing life.

Everything is derived on the frontend from data the overview already sends per goal
(`depth` in metres, `zone`, `streak`), so there is no backend or database change and
existing users immediately see the tier they have earned.

## 1. Ship paths, one per anchor

The anchor a goal is given when it's created (classic, navy, mushroom, grapnel, danforth,
plough) now also picks that goal's ship line. Each anchor has its own 9-tier path at the
same depths, so goals with different anchors grow into very different ships.

Three tiers in every path are **whole-ship rehauls** that replace the hull, deckhouse and
rig with a new silhouette (a new ship class), and the tiers between them add themed
fittings to the current ship:

| Tier | Depth | Kind |
|---|---|---|
| 0 | 0 m | Starting ship (class 1) |
| 1 | 100 m | Fitting |
| 2 | 300 m | Fitting |
| 3 | 500 m | Fitting |
| 4 | 1,000 m | **Rehaul: class 2** (Midnight zone) |
| 5 | 2,000 m | Fitting |
| 6 | 4,000 m | **Rehaul: class 3, the flagship** (Abyss) |
| 7 | 6,000 m | Fitting (Trenches) |
| 8 | 10,935 m | **Legendary finish** of the flagship (Challenger Deep) |

Fittings carry over into the new class where they fit (lanterns stay lanterns), and
each class is drawn so its bow hawse pipe lines up with the anchor chain.

### Classic: the sailing line
0 Sloop (today's boat) · 1 Brass fittings · 2 Signal flags · 3 Running lights ·
**4 Brigantine** (two masts, square sails on the foremast, longer hull) · 5 Figurehead and bowsprit ·
**6 Tall clipper** (three masts, sleek raked hull, full spread of sail) · 7 Abyssal glow on sail edges and waterline ·
**8 Golden clipper** (gilded hull, star mainsail, gold pennant)

### Navy: the warship line
0 Patrol boat (grey steel, small bow gun, low wheelhouse) · 1 Hull number and dazzle stripe · 2 Radar mast · 3 Signal lamps ·
**4 Destroyer** (long low hull, two turrets, raked funnel) · 5 Radar dish that turns ·
**6 Battleship** (stepped superstructure, three triple turrets, twin funnels) · 7 Searchlights sweeping the water ·
**8 Dreadnought flagship** (gold trim, admiral's flag, glowing bridge)

### Mushroom: the explorer line
0 Fishing trawler (high bow, net boom) · 1 Brass portholes · 2 Deck crane · 3 Floodlights ·
**4 Research vessel** (A-frame at the stern, survey mast, lab deckhouse) · 5 Sonar dome and a little yellow submersible on deck ·
**6 Deep-sea mothership** (big white hull, helideck, submersible hangar) · 7 Bioluminescent hull lights ·
**8 Bathyscaphe flagship** (gold bathyscaphe on the crane, star on the funnel)

### Grapnel: the pirate line
0 Patched sloop (dark wood hull, patched sail) · 1 Skull-and-anchor flag · 2 Swivel cannons · 3 Lanterns ·
**4 Brigantine raider** (black sails, gun ports, crow's nest) · 5 Carved serpent figurehead ·
**6 Galleon** (high stern castle with stern windows, three masts, two gun decks) · 7 Ghost-lantern glow ·
**8 Ghost galleon** (spectral teal sails and glowing rigging)

### Danforth: the speed line
0 Speedboat (sleek fibreglass hull, windscreen) · 1 Racing stripes in the goal colour · 2 Pennant aerial · 3 Navigation lights ·
**4 Racing trimaran** (main hull plus outriggers, tall wing sail) · 5 Hydrofoils ·
**6 Superyacht** (three tiered white decks, tinted glass) · 7 Underwater hull lights ·
**8 Hydrofoil flagship** (gold trim, carbon wing sail, glow trail)

### Plough: the steam line
0 Tugboat (chunky hull, fat funnel, tyre fenders) · 1 Brass bell and whistle · 2 Funnel band in the goal colour · 3 Deck lamps ·
**4 Paddle steamer** (side paddle wheel, tall twin stacks) · 5 Smoke puffs from the stacks ·
**6 Icebreaker** (massive red-and-white reinforced bow, tall bridge) · 7 Ice-glow searchlights ·
**8 Polar flagship** (gold bow, aurora pennant)

Consistency flourish (from the goal's day streak, on top of any path):
- 7+ day streak: the pennant becomes a long two-tailed streamer.
- 30+ day streak: the streamer gets a gold edge.

### How unlocks are shown
- **Unlock moment:** when a habit tick crosses a tier, the ship sparkles, a banner reads
  "Boat upgrade · Radar mast", and the chime plays. A rehaul gets a bigger moment: the
  old ship fades out in a burst of spray and the new class sails in, and the banner
  reads "New ship · Destroyer".
- **Next tier:** the Shipyard pill in the HUD shows the tier and the next one
  ("Tier 2 · Signal lamps in 120 m"). The Shipyard dialog shows that anchor's path,
  with each rehaul marked as a new ship class.
- Changing a goal's anchor (in its settings) switches it to that anchor's path at the
  same tier, so nothing is lost.

## 2. Depth-graded sea life

The creatures in the water column are picked from a table by the goal's depth. Each
creature has a depth range with a peak, and its chance of appearing rises toward the
peak and fades out at the edges, so zones blend instead of switching abruptly. A
scene shows about 7 creatures, picked by weight without repeats, plus glow particles
whose count grows with depth.

| Creature | Lives from to (m) | Peak | Look |
|---|---|---|---|
| Reef fish (yellow, coral, blue) | 0 to 400 | 0 | Existing cute round fish |
| Clownfish | 0 to 250 | 50 | Orange with white bands |
| Sea turtle | 0 to 350 | 80 | Green shell, slow glide |
| Moon jellyfish | 50 to 1,500 | 400 | Existing jelly, pale |
| Hatchetfish | 200 to 1,500 | 600 | Thin silver body, glowing belly dots |
| Lanternfish | 250 to 2,500 | 900 | Small dark fish with rows of blue photophores |
| Glowing jellyfish | 400 to 4,000 | 1,500 | Translucent violet bell, glowing rim |
| Viperfish | 800 to 4,000 | 2,000 | Long dark body, needle teeth, glowing dots |
| Anglerfish | 1,000 to 8,000 | 2,500 | Round dark body, toothy grin, glowing lure that pulses |
| Vampire squid | 1,000 to 4,500 | 2,000 | Deep red cape between arms, blue glowing tips |
| Gulper eel | 1,500 to 10,000 | 3,500 | Long whip tail with a pink glowing tip, huge jaw |
| Dumbo octopus | 3,000 to 8,000 | 4,500 | Pale pink, ear fins that flap |
| Siphonophore | 2,000 to 7,000 | 4,000 | Long chain of glowing beads |
| Snailfish | 5,000 to 11,000 | 8,000 | Pale, soft, translucent tadpole shape |
| Giant isopod (on the floor) | 3,000 to 11,000 | 6,000 | Grey armoured crawler on the sand |

Deep creatures sit lower in the scene's water column and shallow ones higher, and
deep creatures glow (soft radial halos and pulsing lights) so they read in dark water.
They reuse the scene's existing swim, jelly-bob and twinkle animations and respect
reduced motion.

## 3. Where the code goes
- `frontend/src/lib/progression.js`: the six paths, `pathFor(style)`, `tierFor(depth)`, `nextTier(style, depth)`, streak flourish.
- `frontend/src/scene/ships.js`: the 18 ship classes and their fittings, drawn in the same metallic style.
- `frontend/src/scene/creatures.js`: creature drawings, the depth table and the weighted picker.
- `frontend/src/scene/scene.js`: `ship()` draws tier upgrades; `paintDepths()` uses the creature picker; new `upgradeBurst()` effect.
- `frontend/src/views/today.js`: Shipyard HUD pill, Shipyard dialog, upgrade banner.
- `frontend/src/styles/main.css`: lantern glow, searchlight sweep, lure pulse, Shipyard dialog.
- A dev-only way to preview any depth: open `/?depth=4500&streak=12#today` to see the current goal's boat and sea as if it were that deep.
