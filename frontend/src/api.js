// fetch wrapper for the flask api, adds the csrf header on writes
import { softColour } from './anchors/anchors.js';
let csrf = '';

export class ApiError extends Error {
  constructor(message, status, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

async function request(method, path, data, retried = false) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (data !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(data);
  }
  if (method !== 'GET') opts.headers['X-CSRFToken'] = csrf;
  let res;
  try {
    res = await fetch(`/api${path}`, opts);
  } catch {
    throw new ApiError("Can't reach Anchor. Check your connection and try again.", 0);
  }
  const body = soften(await res.json().catch(() => ({})));
  if (body.csrf) csrf = body.csrf;
  if (!res.ok) {
    // the session changed in another tab (logged out, someone else logged in, account deleted):
    // check who is signed in now, then either retry once with the fresh token or go back to sign-in
    if (res.status === 400 && body.field === 'csrf' && !retried) {
      const { state } = await import('./state.js');
      const now = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then((r) => r.json())
        .catch(() => null);
      if (now?.csrf) csrf = now.csrf;
      if (now && now.user && state.user && now.user.id === state.user.id) return request(method, path, data, true);
      if (now?.user) {
        location.reload(); // a different account signed in elsewhere: load that one rather than show stale data
        throw new ApiError('Switching to the account signed in on this device…', 401);
      }
      if (now) {
        window.dispatchEvent(new CustomEvent('anchor:signed-out'));
        throw new ApiError('You were signed out in another tab. Sign in again to carry on.', 401);
      }
    }
    if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new CustomEvent('anchor:signed-out'));
    throw new ApiError(body.error || `Something went wrong (${res.status}).`, res.status, body.field);
  }
  return body;
}

// swap any old neon goal colours for their muted versions wherever they appear in a response
function soften(v) {
  if (Array.isArray(v)) return v.map(soften);
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) v[k] = k === 'color' ? softColour(v[k]) : soften(v[k]);
  }
  return v;
}

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const api = {
  session: () => request('GET', '/session'),
  login: (username, password) => request('POST', '/auth/login', { username, password, timezone: tz() }),
  register: (username, password, confirmation) =>
    request('POST', '/auth/register', { username, password, confirmation, timezone: tz() }),
  logout: () => request('POST', '/auth/logout', {}),

  overview: () => request('GET', '/overview'),
  createGoal: (goal) => request('POST', '/goals', goal),
  updateGoal: (id, goal) => request('PATCH', `/goals/${id}`, goal),
  deleteGoal: (id) => request('DELETE', `/goals/${id}`),
  createHabit: (habit) => request('POST', '/habits', habit),
  updateHabit: (id, habit) => request('PATCH', `/habits/${id}`, habit),
  deleteHabit: (id) => request('DELETE', `/habits/${id}`),
  setLog: (id, day, done) => logOrQueue(id, day, { done }),
  setAmount: (id, day, amount) => request('PUT', `/habits/${id}/logs/${day}`, { amount }),
  orderHabits: (ids) => request('POST', '/habits/order', { ids }),
  orderGoals: (ids) => request('POST', '/goals/order', { ids }),
  setGoalStatus: (id, status) => request('PATCH', `/goals/${id}/status`, { status }),

  createReflection: (r) => request('POST', '/reflections', r),
  updateReflection: (id, r) => request('PATCH', `/reflections/${id}`, r),
  deleteReflection: (id) => request('DELETE', `/reflections/${id}`),

  updateAccount: (data) => request('PATCH', '/account', data),
  changePassword: (current, next, confirmation) => request('POST', '/account/password', { current, new: next, confirmation }),
  deleteAccount: (password) => request('DELETE', '/account', { password }),
  checkDeletePassword: (password) => request('DELETE', '/account', { password, check_only: true }),

  crew: () => request('GET', '/crew'),
  addCrewmate: (code) => request('POST', '/crew', { code }),
  removeCrewmate: (id) => request('DELETE', `/crew/${id}`),
  newCrewCode: () => request('POST', '/crew/code', {}),
  cheer: (id, kind) => request('POST', `/crew/${id}/cheer`, { kind }),

  companion: () => request('GET', '/companion'),
  nudge: () => request('GET', '/companion/nudge'),
  messages: () => request('GET', '/companion/messages'),
  sendMessage: (content, tip) => request('POST', '/companion/messages', tip ? { content, tip } : { content }),
  clearMessages: () => request('DELETE', '/companion/messages'),
};

// offline ticks: if the network is down, keep the tick in a small outbox and show it straight away,
// then replay the outbox once the browser is back online
const OUTBOX = 'anchor.outbox';
const readBox = () => {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX)) || [];
  } catch {
    return [];
  }
};
const writeBox = (box) => localStorage.setItem(OUTBOX, JSON.stringify(box));

async function logOrQueue(id, day, body) {
  try {
    return await request('PUT', `/habits/${id}/logs/${day}`, body);
  } catch (err) {
    if (err.status !== 0) throw err;
    const { state } = await import('./state.js');
    const box = readBox().filter((x) => !(x.id === id && x.day === day));
    box.push({ id, day, body });
    writeBox(box);
    return optimistic(state.overview, id, day, body.done);
  }
}

function optimistic(ov, id, day, done) {
  const next = structuredClone(ov);
  const h = next.habits.find((x) => x.id === id);
  if (h) {
    const set = new Set(h.done || []);
    if (done) set.add(day);
    else set.delete(day);
    h.done = [...set].sort();
    if (day === next.today) h.done_today = done;
  }
  next.offline = true;
  return next;
}

export function pendingTicks() {
  return readBox().length;
}

let flushing = false;
export async function flushOutbox() {
  if (flushing || !navigator.onLine) return null;
  const box = readBox();
  if (!box.length) return null;
  flushing = true;
  let ov = null;
  try {
    while (box.length) {
      const { id, day, body } = box[0];
      try {
        ov = await request('PUT', `/habits/${id}/logs/${day}`, body);
      } catch (err) {
        if (err.status === 0) break; // still offline, try again later
        // the habit was deleted or the day is out of range: drop it
      }
      box.shift();
      writeBox(box);
    }
  } finally {
    flushing = false;
  }
  return ov;
}
