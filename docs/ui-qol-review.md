# UI and quality of life review, with redrawn ships

Done on 24 December 2026 on top of `ship-upgrade-paths`. Three independent reviewers looked at
the graphics, the interface and everyday use. A fourth, who had not seen the work before,
checked the finished ships.

## Ships

All 18 ships are redrawn from the side view of a real type of vessel. Tiers, depths and names of
upgrades work as before.

| Line | Tier 0 to 3 | Tier 4 and 5 | Tier 6 to 8 |
|---|---|---|---|
| Sailing (classic) | Cruising sloop | Brigantine | Three-masted clipper |
| Warship (navy) | Patrol boat | Fletcher type destroyer | Iowa type battleship |
| Explorer (mushroom) | Stern trawler | Research vessel like R/V Atlantis | Submersible mothership |
| Pirate (grapnel) | Jamaica sloop | Brigantine raider | Galleon with a lateen mizzen |
| Speed (danforth) | Outboard speedboat | Wing-sail trimaran, on foils from tier 5 | Superyacht |
| Steam (plough) | Harbour tug | Mississippi side-wheeler | Polar icebreaker |

References read: Wikipedia on the Iowa and Fletcher classes, galleons, icebreakers and Mississippi
steamboats, a museum page on clippers, and NOAA's page on R/V Atlantis. They cover layout and
type. Finer shapes come from general knowledge, not from measured plans.

Names used in the drawings, for later effects such as mastery:

- `data-part="hull"`: the hull outline of every ship
- `data-part="ball"`: the pennant at the masthead
- `WL` (y 214) in `ships.js`: the waterline
- `hawseFor(style, tier)`: the point the anchor chain hangs from

## Fixed

**Scene**
- The chain hangs from each ship's own hawse pipe, also while one goal's ship sails off for another.
- The depth and tier pills no longer cover the masts, on desktop or phone.
- Scrolling the scene is no longer pulled back by a running camera move.
- Rigging and aerials stay visible at night.

**Ticking habits**
- Fast ticks are sent in order, so a slow reply can't undo a newer one.
- Ticks made offline are kept through server errors and can't overwrite newer ones.
- Offline ticks update the goal's count and depth too.
- An app left open past midnight loads the new day before logging anything.
- Undo puts back a partial amount such as 15 of 20.

**Losing work**
- Changing a habit's dates so that logged days fall outside now asks first. It used to delete them.
- Journal drafts survive leaving the page, and a double click no longer saves twice.
- Escape on a half-filled form asks before throwing it away.

**Elsewhere**
- Pausing a goal freezes its streak.
- A failed first load shows a message with Try again.
- Form errors appear next to the save button.
- Colours, wrapping and labels were tidied on Progress, Calendar, Journal and Settings.

## Not fixed

On Today the ship is above
the view until every habit is held, so an upgrade is easy to miss.
Other known gaps:

- Goal colours sit next to brass and wood on some ships and can clash.
- Deep-sea creatures can drift close to the surface on very deep goals.
- The companion can cover the depth rail, or labels on Progress.
- The sun can pass behind long ships.
- Cartoon creatures and more realistic ships now differ in style.
- The mini chat stays open when you change page.
- Goal cards on phone, the 0 m anchor position and the weekly chart axis (L16, L17 and L18 in `qa-report.md`).
- Reordering habits by touch has not been checked on a real phone.
- Ticking offline after midnight is refused with a message until there is a connection.
