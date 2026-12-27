// habit reminders: an OS notification (Windows, macOS, Android, and iOS once Anchor is added to the
// home screen) at each habit's reminder time if it isn't held yet. this runs while Anchor is open,
// in a tab, the installed app or the Electron window. reminders with the app fully closed would
// need web push from the server, which isn't set up yet
import { api } from '../api.js';
import { setState, state } from '../state.js';
import { iso, store } from './util.js';

const KEY = 'anchor.reminders';
let timer = 0;
let freshFor = ''; // the day the overview was last fetched for, so it's asked for once after midnight

export const notificationsSupported = () => 'Notification' in window;
export const remindersOn = () => notificationsSupported() && store.get(KEY, false) && Notification.permission === 'granted';

/** asks for permission the first time. resolves to whether reminders are now on */
export async function setReminders(on) {
  if (!on) {
    store.set(KEY, false);
    return false;
  }
  if (!notificationsSupported()) return false;
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  store.set(KEY, permission === 'granted');
  if (permission === 'granted') check();
  return permission === 'granted';
}

const pad = (n) => String(n).padStart(2, '0');

async function check() {
  if (!remindersOn() || !state.user || !state.overview) return;
  const now = new Date();
  // left open overnight: yesterday's ticks would make today's habits look done
  if (state.overview.today !== iso(now) && freshFor !== iso(now)) {
    freshFor = iso(now);
    try {
      setState({ overview: await api.overview() });
    } catch {
      return void (freshFor = ''); // offline: try again at the next check
    }
    if (!state.user) return;
  }
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const today = state.overview.today;
  const sentKey = `anchor.reminded.${state.user.id}`;
  const sent = store.get(sentKey, {});
  if (sent.day !== today) Object.assign(sent, { day: today, ids: [] });
  const due = state.overview.habits.filter(
    (h) => h.remind_at && h.remind_at <= hhmm && h.open_today && !h.done_today && !sent.ids.includes(h.id),
  );
  if (!due.length) return;
  // one notification for everything that's come due, so a busy morning isn't a stack of them
  const title = due.length === 1 ? `Time for ${due[0].title}` : `${due.length} habits are waiting`;
  const body =
    due.length === 1
      ? `${due[0].target ? `${due[0].amount_today ?? 0} of ${due[0].target}${due[0].unit ? ` ${due[0].unit}` : ''} so far. ` : ''}Hold it and your anchor drops 10 m.`
      : due.map((h) => h.title).join(', ');
  try {
    const n = new Notification(title, { body, tag: 'anchor-reminder', icon: '/icon-192.png' });
    n.onclick = () => {
      window.focus();
      location.hash = '#today';
      n.close();
    };
  } catch {
    // some browsers only allow notifications from a service worker
    navigator.serviceWorker?.ready.then((reg) => reg.showNotification(title, { body, tag: 'anchor-reminder', icon: '/icon-192.png' }));
  }
  sent.ids.push(...due.map((h) => h.id));
  store.set(sentKey, sent);
}

// a tap on a reminder shown by the service worker (public/sw.js)
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data === 'open-today') location.hash = '#today';
});

export function startReminders() {
  clearInterval(timer);
  timer = setInterval(check, 30 * 1000);
  check();
}

export function stopReminders() {
  clearInterval(timer);
}
