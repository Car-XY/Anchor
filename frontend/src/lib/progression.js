// the boat grows with its goal's miles, which the server works out (backend/anchor/services/voyage.py):
// 10 for a habit held, more once the goal has spent weeks on course. depth is separate, it only
// picks the water and the sea life. see docs/progression-plan.md

// every goal's ship grows along a path picked by the anchor the goal was given. all six paths
// share the same distances. tiers 4 and 6 are whole-ship rehauls (a new ship class with a new
// hull and rig), tier 8 is the flagship's legendary finish, and the rest add fittings that
// carry over into the next class where they fit
export const TIER_AT = [0, 30, 120, 300, 800, 2000, 4000, 6000, 10935];
export const REHAULS = [4, 6];
export const isRehaul = (t) => REHAULS.includes(t);
/** which of the path's three ship classes a tier sails in: 0 starter, 1 at 800 miles, 2 the flagship at 4,000 */
export const classAt = (t) => (t >= 6 ? 2 : t >= 4 ? 1 : 0);

const path = (key, name, blurb, list) => ({
  key, name, blurb,
  tiers: list.map(([name, desc], i) => ({ at: TIER_AT[i], name, desc, rehaul: isRehaul(i) })),
});

export const PATHS = {
  classic: path('classic', 'The sailing line', 'From a little steel sloop to a golden tall ship.', [
    ['Sloop', 'A steel sloop with canvas sails and trim in your goal colour.'],
    ['Brass fittings', 'Portholes, deck rails and the masthead cap turn polished brass.'],
    ['Signal flags', 'A line of bunting strung from the masthead.'],
    ['Running lights', 'A masthead lantern and a stern lantern that glow after dark.'],
    ['Brigantine', 'A new ship: a longer hull, two masts and a stack of square sails on the foremast.'],
    ['Figurehead and jib-boom', 'A longer bowsprit with a flying jib, and a gold figurehead at the bow.'],
    ['Tall clipper', 'A new ship: a sleek raked hull with three masts under a full spread of sail.'],
    ['Abyssal glow', 'A bioluminescent glow along the waterline and the foot of the lower sails.'],
    ['Golden clipper', 'Gold filigree on the hull and a gold star on the mainsail.'],
  ]),
  navy: path('navy', 'The warship line', 'From a grey patrol boat to a dreadnought flagship.', [
    ['Patrol boat', 'A grey steel patrol boat with a small bow gun.'],
    ['Hull number', 'A painted hull number and a dazzle stripe in your goal colour.'],
    ['Radar mast', 'A radar bar and dome on the mast.'],
    ['Signal lamps', 'Signal lamps on the bridge wings that glow after dark.'],
    ['Destroyer', 'A new ship: a long low hull, turrets fore and aft and two raked funnels.'],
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
    ['Deep-sea mothership', 'A new ship: a tall white superstructure, a helideck and an A-frame for the submersible.'],
    ['Hull lights', 'Bioluminescent lights along the hull and the waterline.'],
    ['Bathyscaphe', 'A gold bathyscaphe on the A-frame and a gold star on the funnel.'],
  ]),
  grapnel: path('grapnel', 'The pirate line', 'From a patched sloop to a ghost galleon.', [
    ['Patched sloop', 'A wooden sloop with a patched sail.'],
    ['Jolly flag', 'A black flag with a skull and crossbones at the stern.'],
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
    ['Superyacht', 'A new ship: three tiered white decks with tinted glass and a radar mast.'],
    ['Underwater lights', 'Lights under the hull that glow in the water.'],
    ['Gold edition', 'Gold trim, a gold radar mast and a glowing wake.'],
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
    ['Polar flagship', 'A gold bow plate and an aurora band around the funnel.'],
  ]),
};
// anchors that are earned later sail one of the six lines above instead of having their own
const SAILS_AS = { killick: 'grapnel', claw: 'mushroom', stockless: 'navy', northill: 'danforth', trotman: 'classic', northstar: 'plough' };
/** the ship line an anchor sails: itself for the first six, a borrowed one for earned anchors */
export const lineOf = (style) => SAILS_AS[style] ?? style;
/** the path for a goal's anchor style (anything unknown sails the classic line) */
export const pathFor = (style) => PATHS[lineOf(style)] ?? PATHS.classic;
/** a goal's miles. an overview saved offline by an older version has none, so fall back to its depth */
export const milesOf = (goal) => goal?.voyage?.miles ?? goal?.depth ?? 0;
export const miles = (n) => `${Number(n || 0).toLocaleString()} ${n === 1 ? 'mile' : 'miles'}`;
/** the classic line, for anything that doesn't know the goal's anchor */
export const TIERS = PATHS.classic.tiers;

/** index of the highest tier this many miles has earned */
export function tierFor(sailed = 0) {
  let t = 0;
  TIER_AT.forEach((at, i) => {
    if (sailed >= at) t = i;
  });
  return t;
}

/** the next tier on this anchor's path, with how far there is to go, or null at the top */
export function nextTier(style, sailed = 0) {
  const tiers = pathFor(style).tiers;
  const i = tierFor(sailed);
  const next = tiers[i + 1];
  if (!next) return null;
  const from = tiers[i].at;
  return { index: i + 1, ...next, to_go: next.at - sailed, progress: Math.max(0, Math.min(1, (sailed - from) / (next.at - from))) };
}

/** the anchor chain's links from the goal's day streak: 0 steel, 1 every third one gold (7+), 2 all gold (30+) */
export const flourishFor = (streak = 0) => (streak >= 30 ? 2 : streak >= 7 ? 1 : 0);
export const FLOURISHES = [
  { at: 7, name: 'Gold links', desc: 'Hold every habit 7 days in a row and every third link of the anchor chain turns gold.' },
  { at: 30, name: 'Golden chain', desc: 'Keep it going for 30 days and the whole chain turns gold.' },
];

// mastery changes how the boat looks on any tier. the counts and what's worn come from the server
// (services/voyage.py), the drawings are in scene/mastery.js
export const MASTERY = [
  { key: 'finish', name: 'Hull finish', unit: 'week', of: 'on course', levels: ['Deep lacquer', 'Mother-of-pearl', 'Aurora shimmer'] },
  { key: 'wake', name: 'Wake', unit: 'day', of: 'with a logbook entry', levels: ['Silver wake', 'Glowing wake', 'Star wake'] },
  { key: 'masthead', name: 'Masthead', unit: 'waypoint', of: 'reached', levels: ['Voyage pennant', 'Compass-rose flag', 'St Elmo\u2019s fire'] },
];
/** what this goal's boat has on: { finish, wake, masthead }, each 0 to 3 */
export const wearOf = (goal) => Object.fromEntries(MASTERY.map(({ key }) => [key, goal?.mastery?.[key]?.worn ?? 0]));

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
