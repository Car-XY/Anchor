# Anchor 2

Anchor 2 is the ULTIMATE rebuild of the Anchor's frontend and backend. The original CS50 app and writeup is available to find on my Github.

The concept: **anchored goals**. A goal is who you want to become ("Become a runner", "I am someone who moves every day"), and each goal gets its own anchor: you pick its design (classic, navy, mushroom, grapnel, Danforth or plough, with six more to earn) and colour when you create it. Habits hang off a goal. Every habit you hold drops that goal's anchor **10 m deeper**, down through the real ocean zones: sunlight, twilight, midnight, the abyss and the trenches, all the way to Challenger Deep.

On **Today** one anchor is on screen at a time, hanging from its ship. Log a habit and the anchor shakes, throws off bubbles and sparks, and lowers a step. Hold every habit under the goal and it drops to the sea floor, kicks up sand, and a light runs up the chain to the ship with the view following it. **Progress** shows every anchor at its depth in one ocean cross-section, plus the logbook. **Crew** is a leaderboard: friends add each other with a crew code and compare metres dropped this week or all time (only totals are shared, never habit names).

Each goal also has a **voyage**. Holding habits earns miles, a week with 70% of what was due held is a week *on course*, and miles turn the goal's boat into better ships. Photos, videos, documents and notes go in a **logbook** and add miles. You can set waypoints and a finish line, and long voyages earn mastery effects and new anchors. The rules are in [docs/progression-plan.md](docs/progression-plan.md).

Behind everything is a live WebGL ocean. The deeper your anchors have gone in total, the further the view sinks: the horizon climbs, the water darkens towards the abyss and marine snow starts drifting past. The **sea state follows your last 7 days**: 75% or more of due habits held is a calm harbour, 45–75% is open water, under 45% is a storm with rain and big swells. The sky follows your clock (dawn, daylight, dusk, night). On Today you can scroll or drag inside the ship view to look down the chain; the rail on its right shows the whole water column. Your **companion** (a seal, fish, shark, turtle or octopus) follows your cursor around the app, shares tips from your data every few minutes, and celebrates when an anchor drops. Click it to chat in a small window on any page (it swims over and sits on top of the window), or hit Reply on a tip to answer it. The same conversation continues in the full **Debrief** tab. Its mood follows the sea.

New here? **Look around a demo** on the sign-in page (or right after registering) opens a sample account that's four months in. Every visitor gets their own copy, kept apart from real accounts and deleted when they leave or after a day. `flask --app wsgi seed-demo` puts the same data in a login of its own (`demo` / `demo1234`) for development.

## Project layout

```
backend/
  wsgi.py                 entry point (gunicorn, flask CLI, Electron)
  anchor/
    app.py                app factory: extensions, error handlers, serves frontend/dist
    config.py             settings from environment variables (.env)
    models.py             SQLAlchemy models: User, Goal, Habit, HabitLog, Entry, Waypoint, GoalWeek and more
    schema.py             in-place upgrades for databases made before goals and crews
    repository.py         database reads → plain data for the services
    auth.py               session login/register/logout, login_required, CSRF token
    api/                  JSON API: goals, habits, logs, crew, reflections, account, companion
    services/
      voyage.py           miles, weeks on course, waypoints and mastery (pure Python)
      storage.py          logbook files, in a bucket or in backend/instance/uploads
      metrics.py          streaks, hold rates, depth + ocean zones, sea state, overview payload (pure Python)
      companion.py        companion persona, data context, local tips, OpenRouter client
      demo.py             the sample account: four months of goals, habits and journal
    cli.py                `import-legacy` and `seed-demo` commands
  tests/                  pytest: services and the full API on in-memory SQLite
frontend/
  index.html
  src/
    main.js               boot, router, theme, sea state
    api.js                fetch wrapper (sends the CSRF token)
    state.js              app state + subscribe
    ocean/ocean.js        WebGL ocean behind the app (no libraries): sea state, time of day, total depth
    anchors/anchors.js    the twelve anchor designs, glowing goal colours and rings
    scene/scene.js        the ship, anchor, camera and sea floor on Today (SVG, no libraries)
    scene/ships.js        every ship the goals sail, and scene/mastery.js the effects they wear
    companion/            animal SVGs and the cursor-following companion
    views/                today, goals, progress, crew, journal, debrief, settings, auth
    styles/main.css       Tailwind v4 + design tokens (Inter throughout)
vite.config.mjs            Vite builds frontend/ → frontend/dist
main.js                   Electron shell
```

## Logbook files

Locally, uploads go in `backend/instance/uploads`. A server that's wiped on every deploy, like Railway, needs an S3-compatible bucket. Without one, only notes can be added there.

1. In Railway, add a Bucket to the project, then add its variables to the Anchor service: `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION` and `ENDPOINT`.
2. Redeploy, then let the site upload to it. Run this once from `backend/` with those variables set (for example in `railway ssh`): `flask --app wsgi bucket-cors https://your-site.example`

## The AI companion

- Each request sends the model your goals (with their depth, zone and today's progress), your habits and which goal each belongs to, the last 14 days of logs for each one, your streaks and hold rates, today's status, the sea state and your 3 latest reflections (see `services/companion.py → build_context`).
- The persona is written as an experienced habit coach who listens like a counsellor: motivational interviewing, CBT, ACT and behaviour design. It doesn't present itself as a therapist. It tells people to get professional help when something is bigger than habits, and it points to 988 / 911 if someone mentions self-harm or danger.
- Floating tips come three at a time from one model call and are cached per user until the data changes, so they don't cost a call on every page load. The companion rotates through them every few minutes. Without a key, tips come from local rules that use the same data.
- Chat is limited to 40 per user.