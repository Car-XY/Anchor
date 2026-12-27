// fetch wrapper for the flask api, adds the csrf header on writes
import { softColour } from './anchors/anchors.js';
import { heldOn } from './lib/util.js';
import { state } from './state.js';
let csrf = '';

export class ApiError extends Error {
  constructor(message, status, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

// timeout: give up after this many ms, so a request that never answers can't hold up the ones behind it
async function request(method, path, data, { timeout, retried = false } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (timeout) opts.signal = AbortSignal.timeout(timeout);
  if (data !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(data);
  }
  if (method !== 'GET') opts.headers['X-CSRFToken'] = csrf;
  let res;
  let body;
  try {
    res = await fetch(`/api${path}`, opts);
    // an error page may not be json. a good answer that isn't was cut off on the way
    body = soften(await res.json().catch((err) => (res.ok ? Promise.reject(err) : {})));
  } catch (err) {
    if (err.name === 'TimeoutError') throw new ApiError('Anchor took too long to answer. Refresh to check whether that saved.', 0);
    throw new ApiError("Can't reach Anchor. Check your connection and try again.", 0);
  }
  if (body.csrf) csrf = body.csrf;
  if (res.headers.get('X-Anchor-Saved')) body.offline = true; // the service worker's saved copy
  if (!res.ok) {
    // the session changed in another tab (logged out, someone else logged in, account deleted):
    // check who is signed in now, then either retry once with the fresh token or go back to sign-in
    if (res.status === 400 && body.field === 'csrf' && !retried) {
      const now = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then((r) => r.json())
        .catch(() => null);
      if (now?.csrf) csrf = now.csrf;
      if (now && now.user && state.user && now.user.id === state.user.id) return request(method, path, data, { timeout, retried: true });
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

// get a token that matches the current cookie first: another tab may have changed it since this page loaded
async function signIn(path, data) {
  await request('GET', '/session');
  return request('POST', path, data);
}

// everything that answers with the whole overview goes one at a time. sent together, a slow answer could
// land after a newer one and put the old state back on screen (a tick would look like it undid itself)
let last = Promise.resolve();
let waiting = 0;
let leaving = false;
addEventListener('pagehide', () => (leaving = true), true); // no time to queue: the last deletes go straight out
addEventListener('pageshow', () => (leaving = false));
function inOrder(send) {
  const run = waiting && !leaving ? last.then(send) : send();
  waiting++;
  last = run.catch(() => {}).then(() => void waiting--);
  return run;
}
const ordered = (method, path, data) => inOrder(async () => withPending(await request(method, path, data, { timeout: 60000 })));

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const api = {
  session: () => request('GET', '/session'),
  login: (username, password) => signIn('/auth/login', { username, password, timezone: tz() }),
  register: (username, password, confirmation) =>
    signIn('/auth/register', { username, password, confirmation, timezone: tz() }),
  logout: () => inOrder(() => signIn('/auth/logout', {})), // after any ticks still saving, or they'd fail

  // a sample account to look around in. both answer with whoever is signed in afterwards
  openDemo: () => inOrder(() => signIn('/demo', { timezone: tz() })),
  leaveDemo: () => inOrder(async () => {
    await request('GET', '/session');
    return request('DELETE', '/demo');
  }),

  overview: () => ordered('GET', '/overview'),
  createGoal: (goal) => ordered('POST', '/goals', goal),
  updateGoal: (id, goal) => ordered('PATCH', `/goals/${id}`, goal),
  setMastery: (id, picks) => ordered('PUT', `/goals/${id}/mastery`, picks),
  deleteGoal: (id) => ordered('DELETE', `/goals/${id}`),
  createHabit: (habit) => ordered('POST', '/habits', habit),
  updateHabit: (id, habit) => ordered('PATCH', `/habits/${id}`, habit),
  deleteHabit: (id) => ordered('DELETE', `/habits/${id}`),
  setLog: (id, day, done) => saveLog(id, day, { done }),
  setAmount: (id, day, amount) => saveLog(id, day, { amount }),
  orderHabits: (ids) => ordered('POST', '/habits/order', { ids }),
  pauseGoals: (data) => ordered('POST', '/goals/pause', data),
  restoreGoal: (g) => ordered('PUT', `/goals/${g.id}/rest`, { status: g.status, completed_on: g.completed_on, pauses: g.pauses ?? [] }),
  orderGoals: (ids) => ordered('POST', '/goals/order', { ids }),
  addWaypoint: (goal, data) => ordered('POST', `/goals/${goal}/waypoints`, data),
  updateWaypoint: (id, data) => ordered('PATCH', `/waypoints/${id}`, data),
  deleteWaypoint: (id) => ordered('DELETE', `/waypoints/${id}`),
  setThenNow: (goal, pair) => ordered('PUT', `/goals/${goal}/then-now`, pair),
  setGoalStatus: (id, status) => ordered('PATCH', `/goals/${id}/status`, { status }),

  entries: (query) => request('GET', `/entries?${new URLSearchParams(Object.entries(query).filter(([, v]) => v))}`, undefined, { timeout: 30000 }),
  addNote: (note) => ordered('POST', '/entries/note', note),
  uploadEntry,
  editEntry: (id, text) => request('PATCH', `/entries/${id}`, { text }),
  deleteEntry: (id) => ordered('DELETE', `/entries/${id}`),

  createReflection: (r) => ordered('POST', '/reflections', r),
  updateReflection: (id, r) => ordered('PATCH', `/reflections/${id}`, r),
  deleteReflection: (id) => ordered('DELETE', `/reflections/${id}`),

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
  sendMessage: (content, tip) => request('POST', '/companion/messages', tip ? { content, tip } : { content }, { timeout: 90000 }),
  clearMessages: () => request('DELETE', '/companion/messages'),
};

// a logbook file, in three steps: ask where it goes, send it there, then have the server check it.
// the sending isn't queued with the overview calls, so ticking habits still works during a long upload.
// `ready.sent` remembers a file that got there, so trying again after a lost answer doesn't add it twice
async function uploadEntry(meta, ready, { signal, onProgress = () => {} } = {}) {
  if (!ready.sent) {
    const { id, upload } = await request('POST', '/entries/start', meta, { timeout: 30000 });
    try {
      await send(upload, ready.blob, signal, onProgress);
    } catch (err) {
      request('DELETE', `/entries/${id}`).catch(() => {}); // or the server clears it out later
      throw err;
    }
    ready.sent = { id, text: meta.text };
  }
  const { id, text } = ready.sent;
  let overview;
  try {
    overview = await ordered('POST', `/entries/${id}/finish`, { thumb: ready.thumb?.split(',')[1] ?? null });
  } catch (err) {
    if (err.status === 400 || err.status === 404) ready.sent = null; // it isn't there after all, so send it again
    throw err;
  }
  if (meta.text !== text) await request('PATCH', `/entries/${id}`, { text: meta.text }).catch(() => {}); // caption changed between tries
  return overview;
}

// fetch can't say how far an upload has got, so this is an XMLHttpRequest
function send({ method, url, fields }, blob, signal, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fail = (message) => () => reject(new ApiError(message, xhr.status));
    xhr.open(method, url);
    let data = blob;
    if (fields) {
      data = new FormData();
      Object.entries(fields).forEach(([k, v]) => data.append(k, v));
      data.append('file', blob); // the bucket wants the file last
    } else {
      xhr.setRequestHeader('X-CSRFToken', csrf);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    }
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : fail('The upload didn\u2019t go through. Try again.')());
    xhr.onerror = fail('The upload stopped. Check your connection and try again.');
    xhr.onabort = fail('Upload cancelled.');
    if (signal?.aborted) return xhr.onabort();
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(data);
  });
}

// offline ticks: if the network is down, keep the change in a small outbox and show it straight away,
// then replay the outbox once Anchor can be reached again. entries carry the user id, so on a shared
// device they wait for the person who made them
const OUTBOX = 'anchor.outbox';
const readBox = () => {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX)) || [];
  } catch {
    return [];
  }
};
const writeBox = (box) => localStorage.setItem(OUTBOX, JSON.stringify(box));
const isMine = (x) => x.user === undefined || x.user === state.user?.id; // older builds saved no user
const mine = () => readBox().filter(isMine);
const isFor = (id, day) => (x) => isMine(x) && x.id === id && x.day === day;
const forget = (id, day) => writeBox(readBox().filter((x) => !isFor(id, day)(x)));

const putLog = (id, day, body) => request('PUT', `/habits/${id}/logs/${day}`, body, { timeout: 15000 });

// the outbox is only touched inside inOrder, so a replay and a new tick can't trip over each other
function saveLog(id, day, body) {
  return inOrder(async () => {
    try {
      const ov = await putLog(id, day, body);
      forget(id, day); // this is newer than anything still waiting for that day
      return withPending(ov);
    } catch (err) {
      if (err.status !== 0) throw err;
      forget(id, day);
      writeBox([...readBox(), { user: state.user?.id, id, day, body }]);
      dispatchEvent(new CustomEvent('anchor:queued'));
      return { ...withPending(state.overview), offline: true }; // offline: not the server's answer
    }
  });
}

// an overview with the waiting changes on top, whether it came from the server or the offline copy.
// today's counts and the depth follow; streaks and miles wait for the server
export function withPending(ov) {
  const box = mine();
  if (!box.length || !ov?.habits) return ov;
  const next = structuredClone(ov);
  for (const { id, day, body } of box) {
    const h = next.habits.find((x) => x.id === id);
    if (!h) continue;
    const amount = body.amount ?? (body.done ? h.target : 0);
    const held = body.amount === undefined ? body.done : amount >= h.target;
    const goal = next.goals.find((g) => g.id === h.goal_id);
    const before = heldOn(h, day);
    h.done = h.done.filter((d) => d !== day);
    if (held) h.done = [...h.done, day].sort();
    if (h.target) {
      h.amounts = { ...h.amounts, [day]: amount };
      if (!amount) delete h.amounts[day];
    }
    if (goal) goal.depth += Math.round((heldOn(h, day) - before) * (next.summary.metres_per_hold ?? 10));
    if (day === next.today) Object.assign(h, { done_today: held, amount_today: h.amounts?.[day] ?? null });
  }
  const count = (x, habits) => {
    x.done_today = habits.filter((h) => h.due_today && h.done_today).length;
    x.all_done = x.due_today > 0 && x.done_today === x.due_today;
  };
  next.goals.forEach((g) => count(g, next.habits.filter((h) => h.goal_id === g.id)));
  count(next.summary, next.habits);
  next.summary.goals_anchored = next.goals.filter((g) => g.all_done && g.status === 'active').length;
  return next;
}

export const pendingTicks = () => mine().length;
/** a demo's offline ticks go when it does */
export const dropPending = () => writeBox(readBox().filter((x) => !isMine(x)));

let flushing = false;
// sends what's waiting and returns how many the server took. show: gets the overview after each one,
// straight away, so it can't land on top of a newer tick's
export async function flushOutbox(show = () => {}) {
  if (flushing || !navigator.onLine || !pendingTicks()) return 0;
  flushing = true;
  let sent = 0;
  try {
    while (pendingTicks()) {
      await inOrder(async () => {
        const [entry] = mine();
        if (!entry) return;
        const { id, day, body } = entry;
        try {
          const ov = await putLog(id, day, body);
          sent++;
          forget(id, day);
          show(withPending(ov));
        } catch (err) {
          // only give up on it if the habit was deleted or the day is out of range
          if ((err.status !== 400 && err.status !== 404) || err.field === 'csrf') throw err;
          forget(id, day);
        }
      });
    }
  } catch {
    /* still offline, logged out, or the server is having trouble: keep the rest for later */
  } finally {
    flushing = false;
  }
  return sent;
}
