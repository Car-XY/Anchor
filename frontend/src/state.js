// app state + a basic subscribe so views can re-render when it changes
import { store } from './lib/util.js';

const listeners = new Set();

export const state = {
  user: null,
  overview: null, // server-computed habits, streaks, reflections and sea state
  companion: { configured: false },
  // 'auto' | 'calm' | 'open' | 'storm'. a preview only lasts until you leave Settings or reload,
  // so trying out Storm never sticks (older builds saved it, so clear that too)
  seaPreview: 'auto',
  theme: store.get('anchor.theme', 'system'), // 'system' | 'light' | 'dark'
  goalId: store.get('anchor.goal', null), // the goal whose anchor is on screen on Today
  justLogged: null, // "habitId|date" of the last tick, for the fill-in animation
};

// deletes waiting on their Undo toast (ui/feedback.js). the server still has these items, so every
// overview goes through here or the next tick would bring them back
export const hiding = new Set();

let loadedOn = ''; // the calendar day the overview is from
/** midnight has passed since the overview was loaded, so its "today" is yesterday */
export const dayMoved = () => !!state.overview && loadedOn !== new Date().toDateString();

export function setState(patch) {
  if (patch.overview) for (const hide of hiding) patch = { ...patch, overview: hide(patch.overview) };
  Object.assign(state, patch);
  // a copy saved offline can be from an earlier day, so go by the date inside it
  if (patch.overview) loadedOn = (patch.overview.offline ? new Date(`${patch.overview.today}T12:00`) : new Date()).toDateString();
  if ('theme' in patch) store.set('anchor.theme', state.theme);
  if ('goalId' in patch) store.set('anchor.goal', state.goalId);
  listeners.forEach((fn) => fn(state, patch));
}

try {
  localStorage.removeItem('anchor.seaPreview');
} catch {
  /* storage blocked */
}

export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export const seaState = () =>
  state.seaPreview !== 'auto' ? state.seaPreview : state.overview?.summary.sea_state ?? 'calm';

// before there's a week of data to judge, the sea looks calm but doesn't claim to be
export const noSeaData = () => state.seaPreview === 'auto' && state.overview?.summary.hold_rate_7 == null;
export const seaLabel = () => (noSeaData() ? 'No data yet' : SEA[seaState()].name);

export const SEA = {
  calm: { name: 'Calm harbour', line: 'Steady hands. Keep the rhythm going.' },
  open: { name: 'Open water', line: 'A few habits are drifting. Pick one to bring back today.' },
  storm: { name: 'Storm', line: 'A rough week. Start with your smallest habit and build from there.' },
};

// the goal on screen, falling back to the first one if it was deleted
// goals still being worked on (active or paused). completed ones sit on the trophy shelf,
// archived ones are tucked away on Goals
export const liveGoals = () => (state.overview?.goals ?? []).filter((g) => !g.status || g.status === 'active' || g.status === 'paused');

export function currentGoal() {
  const goals = liveGoals();
  return goals.find((g) => g.id === state.goalId) ?? goals.find((g) => g.status !== 'paused') ?? goals[0] ?? null;
}

export const goalHabits = (goal) => (state.overview?.habits ?? []).filter((h) => h.goal_id === goal?.id);

export const metres = (m) => `${Number(m || 0).toLocaleString()} m`;
