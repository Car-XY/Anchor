# Boat progression and deep-sea life

Goal: give people a reason to keep holding habits by making each goal's boat visibly
grow the longer it stays on course, and by filling deeper water with stranger, glowing life.

## 0. Miles and the voyage

Boats grow with a goal's **miles**. Depth (10 m per habit held) stays the plain record and
picks the water, the sea life and the crew ranking. The rules live in
`backend/anchor/services/voyage.py`; the server works them out and sends each goal a `voyage`.

- A held habit earns 10 miles, for the first 3 holds per goal per day.
- A week (Monday to Sunday) is **on course** when 70% of what was due is held, or all but one
  when only 2 or 3 were due. Weeks with under 4 active days aren't judged. An on-course week is
  worth at least 30 miles.
- Weeks on course add up and never reset. At 4 / 12 / 26 / 52 they pay 50 / 200 / 550 / 1,700
  miles and raise the multiplier to 1.1 / 1.25 / 1.5 / 2. After that every 13 weeks pay 500.
- A week **settles** 14 days after its Monday into `goal_weeks` and never changes again, so
  deleting or rescheduling a habit can't shrink the boat. It happens when the overview loads
  and before any change to a habit, a log or a goal's status.
- Goals from before miles existed get every past week worked out once, and `goals.start_miles`
  tops them up to at least their depth, so no boat drops a tier.
- `pauses` keeps the days a goal was paused, completed or archived. Those days are never due.

## 0b. The logbook

Photos, videos, documents and notes on a habit's day (`entries`, `api/entries.py`). Added from the
book next to a held habit on Today and Calendar, looked back on in Journal's Logbook tab.

- A file is worth 10 miles and a note 5, times the multiplier, for the best three a week under each
  goal, and only while the habit is held that day. The same file never pays twice.
- Deleting an entry removes the file, caption and note but keeps an empty row, so its miles stay.
  Deleting a habit keeps its entries. Deleting a goal or the account removes them with their files.
- Limits: photo 15 MB, video 100 MB, document 20 MB, 10 entries per habit a day, 5 GB a person.
- The browser shrinks photos to 2,048 px, which drops their location (`lib/media.js`). The server
  decides a file's type from its first bytes, and documents only ever download.
- Files live in a bucket when its variables are set, else in `backend/instance/uploads`
  (`services/storage.py`). On Railway without a bucket only notes work, because the disk is wiped
  on every deploy.
- An upload lands under `incoming/`, and `finish` checks it and moves it to its final key, because the
  upload link keeps working for a while. Files to delete are listed in `doomed_files` in the same
  commit as the delete, so a bucket that's down doesn't leave any behind.
- The companion never gets logbook text or files.

## 0c. Waypoints and finishing

- A waypoint is a checkpoint someone writes for a goal, up to eight. Reaching one pays 50 miles, or
  100 with a file on it that hasn't been used before. No multiplier. One is paid a week per goal, in
  the order they were reached, and only eight ever pay (`voyage.pay_waypoints`). The pay settles with
  its week (`goal_weeks.waypoint`), so marking it as not reached or deleting it later keeps the miles.
- Entries on a waypoint don't use up the week's three paid ones.
- The finish line (`goals.target_on`) is only a date to aim for. It shows on Goals and Calendar.
- Completing a goal after 12 weeks on course pays 250 miles and a laurel, once per goal and for good.
  Making it active again the same day hands it back, so Undo works.
- Then and now shows two photos from a goal's logbook on Goals, only once someone picks both.
- Downloading a goal's logbook builds the zip in the browser (`lib/zip.js`), so big files never pass
  through the server. Past 1.5 GB it comes as several zips.

## 0d. Mastery and earned anchors

Tiers change which ship a goal sails. Mastery changes how it looks, on any tier. Three tracks per goal
(`MASTERY` in `voyage.py` and `lib/progression.js`, drawn by `scene/mastery.js`):

| Track | Counts | 1 | 2 | 3 |
|---|---|---|---|---|
| Hull finish | weeks on course | 12, deep lacquer | 26, mother-of-pearl | 52, aurora shimmer |
| Wake | days with a logbook entry | 10, silver | 40, glowing | 120, star |
| Masthead | waypoints reached | 2, voyage pennant | 5, compass-rose flag | 8, St Elmo's fire |

- `goals.finish`, `wake` and `masthead` hold what was picked: NULL wears the best one earned, 0 none.
  A picked level stays on even if the count drops below it later.
- Deleted entries still count for their day, and paid waypoints still count once deleted.
- The finish is clipped to the hull in `K.side`, the masthead piece is `K.award`, and the wake
  is its own layer over the water. New ships get all three as long as they use those two.
- The goal itself flies no flag. One was tried at the masthead and then on its own staff on every ship, and looked out
  of place both ways, so the streak rewards moved to the anchor chain (`chainArt`).

Some anchors are earned (`LOCKED_ANCHORS` in `models.py`), kept in `anchor_unlocks` for good, and
usable on any goal. Each sails one of the six lines below (`SAILS_AS`):

| Anchor | Earned by | Sails |
|---|---|---|
| Killick | 2 weeks on course in one goal | pirate line |
| Claw | 8 weeks | explorer line |
| Stockless | 12 weeks | warship line |
| Northill | 40 days with a logbook entry, over all goals | speed line |
| Trotman | 26 weeks | sailing line |
| North Star | 52 weeks. Always gold, behind a large star in the goal's colour | steam line |

The five after Killick are drawn as prizes, with gold fittings, engraving and a gem: a dragon's foot (Claw), a
chained crest (Stockless), wings (Northill), a ship's wheel (Trotman) and a compass star (North Star).

## 1. Ship paths, one per anchor

The anchor a goal is given when it's created (classic, navy, mushroom, grapnel, danforth,
plough) now also picks that goal's ship line. Each anchor has its own 9-tier path at the
same depths, so goals with different anchors grow into very different ships.

Three tiers in every path are **whole-ship rehauls** that replace the hull, deckhouse and
rig with a new silhouette (a new ship class), and the tiers between them add themed
fittings to the current ship:

| Tier | Miles | Kind |
|---|---|---|
| 0 | 0 | Starting ship (class 1) |
| 1 | 30 | Fitting |
| 2 | 120 | Fitting |
| 3 | 300 | Fitting |
| 4 | 800 | **Rehaul: class 2** |
| 5 | 2,000 | Fitting |
| 6 | 4,000 | **Rehaul: class 3, the flagship** |
| 7 | 6,000 | Fitting |
| 8 | 10,935 | **Legendary finish** of the flagship |

Fittings carry over into the new class where they fit (lanterns stay lanterns), and
each class has its own hawse pipe height, which the anchor chain hangs from.

### Classic: the sailing line
0 Sloop · 1 Brass fittings · 2 Signal flags · 3 Running lights ·
**4 Brigantine** (two masts, square sails on the foremast, longer hull) · 5 Figurehead and jib-boom ·
**6 Tall clipper** (three masts, sleek raked hull, full spread of sail) · 7 Abyssal glow on sail edges and waterline ·
**8 Golden clipper** (gilded hull, star mainsail)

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
0 Patched sloop (dark wood hull, patched sail) · 1 Skull and crossbones flag · 2 Swivel cannons · 3 Lanterns ·
**4 Brigantine raider** (black sails, gun ports, crow's nest) · 5 Carved serpent figurehead ·
**6 Galleon** (high stern castle with stern windows, three masts, two gun decks) · 7 Ghost-lantern glow ·
**8 Ghost galleon** (spectral teal sails and glowing rigging)

### Danforth: the speed line
0 Speedboat (sleek fibreglass hull, windscreen) · 1 Racing stripes in the goal colour · 2 Pennant aerial · 3 Navigation lights ·
**4 Racing trimaran** (main hull plus outriggers, tall wing sail) · 5 Hydrofoils ·
**6 Superyacht** (three tiered white decks, tinted glass) · 7 Underwater hull lights ·
**8 Gold edition** (gold trim, gold radar mast, glow trail)

### Plough: the steam line
0 Tugboat (chunky hull, fat funnel, tyre fenders) · 1 Brass bell and whistle · 2 Funnel band in the goal colour · 3 Deck lamps ·
**4 Paddle steamer** (side paddle wheel, tall twin stacks) · 5 Smoke puffs from the stacks ·
**6 Icebreaker** (massive red-and-white reinforced bow, tall bridge) · 7 Ice-glow searchlights ·
**8 Polar flagship** (gold bow, aurora funnel band)

Consistency flourish (from the goal's day streak, on top of any path):
- 7+ day streak: every third link of the anchor chain turns gold.
- 30+ day streak: the whole chain turns gold.

### How unlocks are shown
- **Unlock moment:** when a habit tick crosses a tier, the ship sparkles, a banner reads
  "Boat upgrade · Radar mast", and the chime plays. A rehaul gets a bigger moment: the
  old ship fades out in a burst of spray and the new class sails in, and the banner
  reads "New ship · Destroyer".
- **Next tier:** the Shipyard pill in the HUD shows the tier and the next one
  ("Tier 2 · Signal lamps in 120 miles"). The Shipyard dialog shows that anchor's path,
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
- `frontend/src/lib/progression.js`: the six paths, `pathFor(style)`, `tierFor(miles)`, `nextTier(style, miles)`, streak flourish.
- `frontend/src/scene/ships.js`: the 18 ship classes and their fittings, each drawn from the side view of a real vessel. Every
  hull outline is marked `data-part="hull"`, the waterline is
  y 214 (`WL`) and `hawseFor(style, tier)` gives the point the chain hangs from.
- `frontend/src/scene/creatures.js`: creature drawings, the depth table and the weighted picker.
- `frontend/src/scene/scene.js`: `ship()` draws tier upgrades; `paintDepths()` uses the creature picker; new `upgradeBurst()` effect.
- `frontend/src/views/today.js`: Shipyard HUD pill, Shipyard dialog, upgrade banner.
- `frontend/src/styles/main.css`: lantern glow, searchlight sweep, lure pulse, Shipyard dialog.
- A dev-only way to preview any depth: open `/?depth=4500&miles=6000&streak=12#today` to see the current goal's boat and sea as if it were that deep.
