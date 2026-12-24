# Anchor QA report, 12 Dec 2026

An independent tester (a fresh agent that had not seen the code before) ran the latest local build end to end in Chromium. It covered:

- **Sizes and themes:** 1440×900, 1024×768 and iPhone 13, in light and dark theme.
- **Times of day:** a faked clock at dawn, day, dusk and night.
- **Accounts:** a brand-new account, plus the seeded `demo` account with deep anchors.

The tester found **0 critical, 3 high, 14 medium, 19 low and 9 polish** issues. There were no JS errors and no 500s.

Every high and medium issue is fixed, and so are most low and polish ones. The **Status** column says what changed, or why an item was left.

**Checks after the fixes:**
- Backend tests: 63 pass, including 6 new ones in `backend/tests/test_qa_fixes.py`.
- `vite build`: clean.
- Every high item and most medium items were re-checked in the browser.

**Not tested (and still not tested):**
- Real audio output, beyond checking audio state.
- Frame rate on a real GPU.
- Notifications with permission granted.
- Offline mode and the service worker.
- Real AI chat (no key in the test setup).
- The Electron and production builds.

## High

| # | Issue | Status |
|---|---|---|
| H1 | Long habit or goal names with no spaces (URLs, `xxxx…`) ran off Today and widened Calendar to about 2,000 px. On phones the whole page zoomed out. | **Fixed.** Titles now wrap or get an ellipsis. The Calendar day panel's grid column is capped (`minmax(0,1fr)`). Re-checked: page width equals the viewport on Today, Calendar, Goals and Progress at 1440, and on Today and Calendar on iPhone. |
| H2 | The companion and its tip bubble sat on top of content on every page (goal menus, stat cards, crew remove buttons, calendar cells, journal trash icons). Also flagged in the last round. | **Fixed.** When it's parked, the companion checks four spots (bottom right, bottom left, middle right, middle left) and parks in the one covering the fewest buttons, text and cells. It checks again after scrolling and page changes. Clicking anywhere else puts a tip away. In "follow my cursor" mode it still trails the cursor, which is what that mode is for. |
| H3 | If the session changed in another tab (log out, another account, account deleted), every action in the first tab failed with "Your session expired. Refresh…". | **Fixed.** The backend tags CSRF failures. The app then checks who is signed in now: <br>• **Same account:** it retries once with the fresh token. <br>• **A different account:** it reloads. <br>• **Nobody:** it goes back to sign-in. <br>Re-checked: log out in tab B, tick in tab A, and A lands on sign-in. |

## Medium

| # | Issue | Status |
|---|---|---|
| M1 | The Today scene ignored dark theme: a bright day sky inside a black UI. Also flagged in the last round. | **Fixed.** In dark theme, dawn, day and dusk scenes are dimmed. Night is unchanged. |
| M2 | The AI fallback showed `.env` / `OPENROUTER_API_KEY` setup steps to end users. The mini chat said "Ask me anything", then "needs a key". Disabled prompt chips looked clickable. | **Fixed.** The copy is now for users ("Chat isn't switched on for this Anchor yet; tips keep working"), with a small note for whoever runs the server. There's no contradictory greeting, and disabled chips look disabled. |
| M3 | The companion sprite covered the "Pip" title in the mini chat. Also flagged in the last round. | **Fixed.** It measured the window while the window was still animating up. It now measures again once the window settles. |
| M4 | The Shipyard opened scrolled to the middle, with its title and ✕ out of view. | **Fixed.** It opens at the top, and only scrolls if the next tier is below the fold and the title can stay visible. |
| M5 | Progress drew every goal as the basic sloop. | **Fixed.** It now draws each goal's real ship line, tier and streak pennants. |
| M6 | At 1024 px the habit checklist was below the fold. Also flagged in the last round. | **Fixed.** From 1000 px, the scene and the habits sit side by side. Between 821 and 999 px the scene is shorter. |
| M7 | Delete account asked "Delete for good?" before it checked the password. | **Fixed.** The password is checked first (a new `check_only` option on `DELETE /api/account`). Re-checked: a wrong password shows the error with no confirm dialog. |
| M8 | Duplicate goal and habit names were accepted silently. | **Fixed.** A duplicate live goal name, or a duplicate habit name under the same goal, is refused with an inline message (case-insensitive). A starter habit typed twice is kept once. |
| M9 | On day one, the sea popover said "You held 100%… over the last 7 days". | **Fixed.** The overview has a new `sea_days` count. Copy now reads "over the one day you've tracked so far". The tip says "so far" instead of "this week". |
| M10 | Tips went stale after you acted ("Start with Morning run" after you held it), and "while the day's quiet" showed at 2:30 a.m. | **Fixed.** A tip that names a habit you've just held, or counts what's left, is hidden at once. The morning tip only shows from 5 a.m. to noon. |
| M11 | Dawn and dusk scenes were identical: the sun sat in the same spot, behind the hull. | **Fixed.** Dawn now rises on the left and dusk sets on the right, both clear of the hull. The light shafts follow the sun. |
| M12 | A cloud showed around the HUD tier pill, and at night it was a grey blob. | **Fixed.** Clouds drift in a band below the pills and behind the ship. Night clouds are fainter. |
| M13 | Dialogs stayed open over a different page after Back. | **Fixed.** Changing page closes open dialogs and menus. Re-checked: 0 open dialogs after Back. |
| M14 | The background ocean was the biggest frame cost (headless numbers). | **Improved.** If frames keep arriving late, the ocean drops to a lower render resolution (down to 40%). It was already capped at about 30 fps and half resolution. Not measured on a real GPU. |

## Low

| # | Issue | Status |
|---|---|---|
| L1 | A crewmate with 0 anchors was "deepest in the Sunlight zone", and subtitles were cut off. | **Fixed.** It now says "No anchors yet", and subtitles wrap. |
| L2 | Tied crew scores got different ranks. | **Fixed.** Ties share a rank (1, 2, 2, 4), and rank 2 has its own colour. |
| L3 | Cheers from a removed crewmate stayed. | **Fixed.** Only cheers from current crew are shown. |
| L4 | A daily target of 2.5 was saved as 2 with no message. | **Fixed.** It's now refused with "needs to be a whole number". |
| L5 | Usernames could contain HTML, spaces and emoji. | **Fixed for new accounts.** Letters, numbers, `.`, `_` and `-` only, checked in the app and on the server. Existing usernames still work. |
| L6 | The Logbook had about 180 tab stops, and its `role=grid` had no rows. | **Fixed.** It has one tab stop, and the arrow keys plus Home and End move inside it. The role is now `group`. |
| L7 | In Calendar, only the 18 px circle toggled a habit. | **Fixed.** Clicking the name toggles it too. |
| L8 | In Calendar, PageUp/PageDown jumped to the 1st of the month. | **Fixed.** It keeps the same day, clamped to the month's length. |
| L9 | Very long journal entries were shown in full. | **Fixed.** They fold to 8 lines with Show more / Show less. A search keeps them open. |
| L10 | Ambient sound started on the login screen and kept playing after logout. | **Fixed.** Sound only plays while you're signed in, and stops on logout. |
| L11 | The welcome toast was hidden behind the first-run tour. | **Fixed.** It shows when the tour closes. |
| L12 | An old validation message stayed in the hidden register form. | **Fixed.** It's cleared on success. |
| L13 | Shipyard thumbnails for tiers 0–3 look alike at small size. | **Not changed.** This is an art call: the differences are small details. |
| L14 | The tier pill "Figurehead and bowsprit in 1,000 m" was ambiguous. | **Fixed.** It now reads "Next: …, N m deeper". |
| L15 | The phone settings gear showed on the Settings page itself. | **Fixed.** It's hidden there. |
| L16 | On mobile, Goals card meta wrapped to 3 lines. | **Not changed.** It's cosmetic and readable as is. |
| L17 | On Progress, a 0 m anchor was drawn a little below the surface. | **Not changed.** It's minor; the label says 0 m. |
| L18 | The weekly hold-rate chart has no axis labels. | **Not changed.** |
| L19 | The `?depth=` preview worked in production. | **Fixed.** It only works on the Vite dev server now. |

## Polish

| # | Issue | Status |
|---|---|---|
| P1 | The sea chip kept its focus ring after a click. | **Fixed.** The ring shows for keyboard focus only, and focus is cleared on page change. |
| P2 | The tick toast hard-coded "+10 m". | **Fixed.** It uses the server's metres per hold. |
| P3 | Kelp and the jellyfish overlap the depth rail. | **Not changed.** |
| P4 | The Polar flagship's gold bow looks pasted on. | **Not changed.** This is art. |
| P5 | Some tier-0 boats sit close to the rail. | **Not changed.** |
| P6 | On mobile, the HUD pills cover the sail. | **Not changed.** |
| P7 | Days with nothing held were tinted like logged days in Calendar. | **Fixed.** A 0% day has no tint. |
| P8 | The Calendar "Today" button had low contrast in dark mode. | **Fixed.** It now uses field colours and only fades a little when disabled. |
| P9 | The companion name was cut at 32 characters. | **Not changed.** The field's counter already warns before the limit. |

## Last round's issues (from `tester-report.md`)

All were fixed before this round, except the six marked "Also flagged in the last round" above. Those six are fixed now: H2, M1, M3, M6, L1 and P8.

## Files changed (left uncommitted)

**Backend:**
- `api/account.py`, `api/crew.py`, `api/goals.py`, `api/habits.py`
- `app.py`, `auth.py`
- `services/companion.py`, `services/metrics.py`
- new test file `tests/test_qa_fixes.py`

**Frontend:**
- `api.js`, `main.js`
- `companion/buddy.js`, `companion/minichat.js`
- `lib/sound.js`, `ocean/ocean.js`
- `scene/scene.js`, `scene/ships.js`
- `styles/main.css`, `styles/calendar.css`
- `ui/help.js`
- views: `auth`, `calendar`, `crew`, `debrief`, `progress`, `reflections`, `settings`, `today`
