// the boat grows as its goal's anchor goes deeper. everything here is worked out from the
// depth (10 m per habit held) and the goal's day streak, which the overview already sends,
// so there's nothing to store and every goal shows the tier it has already earned.
// see docs/progression-plan.md

// every goal's ship grows along a path picked by the anchor the goal was given. all six paths
// share the same depths. tiers 4 and 6 are whole-ship rehauls (a new ship class with a new
// hull and rig), tier 8 is the flagship's legendary finish, and the rest add fittings that
// carry over into the next class where they fit
export const TIER_AT = [0, 100, 300, 500, 1000, 2000, 4000, 6000, 10935];
export const REHAULS = [4, 6];
export const isRehaul = (t) => REHAULS.includes(t);
/** which of the path's three ship classes a tier sails in: 0 starter, 1 at 1,000 m, 2 the flagship at 4,000 m */
export const classAt = (t) => (t >= 6 ? 2 : t >= 4 ? 1 : 0);

const path = (key, name, blurb, list) => ({
  key, name, blurb,
  tiers: list.map(([name, desc], i) => ({ at: TIER_AT[i], name, desc, rehaul: isRehaul(i) })),
});

export const PATHS = {
  classic: path('classic', 'The sailing line', 'From a little steel sloop to a golden tall ship.', [
    ['Sloop', 'A steel sloop with canvas sails and trim in your goal colour.'],
    ['Brass fittings', 'Portholes, deck rails and the masthead cap turn polished brass.'],
    ['Signal flags', 'A line of bunting strung between the mastheads.'],
    ['Running lights', 'A masthead lantern and a stern lantern that glow after dark.'],
    ['Brigantine', 'A new ship: a longer hull, two masts and a stack of square sails on the foremast.'],
    ['Figurehead and bowsprit', 'A bowsprit with a flying jib, and a gold scroll at the bow.'],
    ['Tall clipper', 'A new ship: a sleek raked hull with three masts under a full spread of sail.'],
    ['Abyssal glow', 'A bioluminescent glow along the waterline and the edges of every sail.'],
    ['Golden clipper', 'Gold filigree on the hull, a gold star on the mainsail and a gold pennant.'],
  ]),
  navy: path('navy', 'The warship line', 'From a grey patrol boat to a dreadnought flagship.', [
    ['Patrol boat', 'A grey steel patrol boat with a small bow gun.'],
    ['Hull number', 'A painted hull number and a dazzle stripe in your goal colour.'],
    ['Radar mast', 'A radar bar and dome on the mast.'],
    ['Signal lamps', 'Signal lamps on the bridge wings that glow after dark.'],
    ['Destroyer', 'A new ship: a long low hull, turrets fore and aft and a raked funnel.'],
    ['Radar dish', 'A turning radar dish above the bridge.'],
    ['Battleship', 'A new ship: a stepped superstructure, twin funnels and three triple turrets.'],
    ['Searchlights', 'Searchlights that sweep the water from the superstructure.'],
    ['Dreadnought', 'Gold trim, an admiral\'s flag at the stern and a glowing bridge.'],
  ]),
  mushroom: path('mushroom', 'The explorer line', 'From a fishing trawler to a deep-sea mothership.', [
    ['Trawler', 'A high-bowed fishing trawler with a net boom.'],
    ['Brass portholes', 'The portholes and rails turn polished brass.'],
    ['Deck crane', 'A yellow deck crane at the stern.'],
    ['Floodlights', 'Work floodlights on the mast that light up after dark.'],
    ['Research vessel', 'A new ship: a survey mast with radomes, a lab deckhouse and an A-frame at the stern.'],
    ['Submersible', 'A little yellow submersible on deck and a sonar dome under the bow.'],
    ['Deep-sea mothership', 'A new ship: a tall white superstructure, a helideck and a crane for the submersible.'],
    ['Hull lights', 'Bioluminescent lights along the hull and the waterline.'],
    ['Bathyscaphe', 'A gold bathyscaphe on the crane and a gold star on the funnel.'],
  ]),
  grapnel: path('grapnel', 'The pirate line', 'From a patched sloop to a ghost galleon.', [
    ['Patched sloop', 'A wooden sloop with a patched sail.'],
    ['Jolly flag', 'A black flag with a skull and anchor at the stern.'],
    ['Swivel cannons', 'A pair of bronze swivel guns on the rails.'],
    ['Lanterns', 'Ship\'s lanterns at the masthead and the stern.'],
    ['Raider', 'A new ship: a brigantine with black sails, gun ports and a crow\'s nest.'],
    ['Serpent figurehead', 'A carved serpent coiled at the bow.'],
    ['Galleon', 'A new ship: a high stern castle with gallery windows, three masts and two gun decks.'],
    ['Ghost lanterns', 'Teal ghost-lanterns glowing along the rails.'],
    ['Ghost galleon', 'Spectral teal sails and glowing rigging.'],
  ]),
  danforth: path('danforth', 'The speed line', 'From a speedboat to a superyacht.', [
    ['Speedboat', 'A sleek fibreglass speedboat with a raked windscreen.'],
    ['Racing stripes', 'Racing stripes in your goal colour along the hull.'],
    ['Whip aerial', 'A tall whip aerial with a little flag.'],
    ['Navigation lights', 'Bow and stern navigation lights.'],
    ['Racing trimaran', 'A new ship: a main hull and outrigger with a tall rigid wing sail.'],
    ['Hydrofoils', 'Foils under the hull to fly over the water.'],
    ['Superyacht', 'A new ship: three tiered white decks with tinted glass and a radar arch.'],
    ['Underwater lights', 'Lights under the hull that glow in the water.'],
    ['Gold edition', 'Gold trim, a gold radar arch and a glowing wake.'],
  ]),
  plough: path('plough', 'The steam line', 'From a tugboat to a polar icebreaker.', [
    ['Tugboat', 'A chunky tug with a fat funnel and tyre fenders.'],
    ['Bell and whistle', 'A brass bell on the wheelhouse and a brass steam whistle.'],
    ['Funnel band', 'A band in your goal colour around the funnel.'],
    ['Deck lamps', 'Deck lamps that glow after dark.'],
    ['Paddle steamer', 'A new ship: a big side paddle wheel and two tall stacks.'],
    ['Steam', 'Puffs of steam from the stacks.'],
    ['Icebreaker', 'A new ship: a massive reinforced red bow and a tall bridge.'],
    ['Ice searchlights', 'Cold blue searchlights sweeping the water from the bridge.'],
    ['Polar flagship', 'A gold bow plate and an aurora pennant.'],
  ]),
};
/** the path for a goal's anchor style (anything unknown sails the classic line) */
export const pathFor = (style) => PATHS[style] ?? PATHS.classic;
/** the classic line, for anything that doesn't know the goal's anchor */
export const TIERS = PATHS.classic.tiers;

/** index of the highest tier this depth has earned */
export function tierFor(depth = 0) {
  let t = 0;
  TIER_AT.forEach((at, i) => {
    if (depth >= at) t = i;
  });
  return t;
}

/** the next tier on this anchor's path, with how far there is to go, or null at the top */
export function nextTier(style, depth = 0) {
  const tiers = pathFor(style).tiers;
  const i = tierFor(depth);
  const next = tiers[i + 1];
  if (!next) return null;
  const from = tiers[i].at;
  return { index: i + 1, ...next, to_go: next.at - depth, progress: Math.max(0, Math.min(1, (depth - from) / (next.at - from))) };
}

/** the pennant's flourish from the goal's day streak: 0 plain, 1 streamer (7+), 2 gold-edged streamer (30+) */
export const flourishFor = (streak = 0) => (streak >= 30 ? 2 : streak >= 7 ? 1 : 0);
export const FLOURISHES = [
  { at: 7, name: 'Streamer pennant', desc: 'Hold every habit 7 days in a row and the pennant becomes a long two-tailed streamer.' },
  { at: 30, name: 'Gold-edged streamer', desc: 'Keep it going for 30 days and the streamer gets a gold edge.' },
];

// the real ocean zones, the same as the backend's (backend/anchor/services/metrics.py), only
// used to preview a depth on Today with ?depth=
const ZONES = [
  ['sunlight', 'Sunlight zone', 0],
  ['twilight', 'Twilight zone', 200],
  ['midnight', 'Midnight zone', 1000],
  ['abyss', 'Abyss', 4000],
  ['trenches', 'Trenches', 6000],
];
const CHALLENGER_DEEP = 10935;
export function zoneFor(depth) {
  let idx = 0;
  ZONES.forEach((z, i) => {
    if (depth >= z[2]) idx = i;
  });
  const [key, name, top] = ZONES[idx];
  const nxt = ZONES[idx + 1] ?? (depth < CHALLENGER_DEEP ? [null, 'Challenger Deep', CHALLENGER_DEEP] : null);
  return {
    key, name, index: idx,
    next: nxt?.[1] ?? null,
    next_at: nxt?.[2] ?? null,
    to_next: nxt ? nxt[2] - depth : null,
    progress: nxt ? Math.round(((depth - top) / (nxt[2] - top)) * 1e4) / 1e4 : 1,
  };
}
