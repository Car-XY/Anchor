// how a goal's voyage reads in the app: its weeks on course, the ladder in the Shipyard, and the
// toasts when a week comes good or an anchor is earned. the numbers all come from the server
import { ANCHOR_STYLES } from '../anchors/anchors.js';
import { MASTERY, miles } from '../lib/progression.js';
import { esc, plural } from '../lib/util.js';
import { toast } from './feedback.js';

export const weeksText = (n) => `${plural(n, 'week')} on course`;
const count = (n) => String(Math.round(n * 10) / 10);
const times = (m) => `\u00d7${m}`;

/** this week in a few words: "3 held, 2 more by Sunday to stay on course" */
export function weekText(goal) {
  const w = goal?.voyage?.week;
  if (!w || goal.status !== 'active') return '';
  if (w.on_course) return 'On course this week';
  if (!w.due) return '';
  if (!w.judged) return 'Too short a week to count';
  return `${count(w.held)} held, ${Math.ceil(w.need - w.held)} more by Sunday to stay on course`;
}

/** the line on Goals: how far along the current leg this goal is */
export function voyageLine(goal) {
  const v = goal.voyage;
  if (!v) return '';
  const week = weekText(goal);
  return `<div class="voyage-line" style="--c:${goal.color}">
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><span><b>${miles(v.miles)}</b> · ${weeksText(v.weeks)}</span><span class="text-faint">${esc(week)}</span></div>
    <div class="bar mt-2" role="img" aria-label="${v.weeks} of ${v.leg.at} weeks to the next leg"><i style="width:${(v.leg.progress * 100).toFixed(1)}%"></i></div>
    <div class="mt-1.5 text-faint">${plural(v.leg.at - v.weeks, 'more week')} on course for +${miles(v.leg.bonus)}</div>
  </div>`;
}

const LEGS = [4, 12, 26, 52];

/** the Shipyard's section: this week, what a habit is worth now, and the legs of the voyage */
export function voyagePanel(goal) {
  const v = goal.voyage;
  if (!v) return '';
  const w = v.week;
  const grows = v.leg.multiplier > v.multiplier;
  // past the last leg the ladder moves on, and shows where the next bonus is
  const ladder = v.weeks < 52 ? LEGS : [...new Set([26, 52, v.leg.from, v.leg.at])];
  const stops = ladder.map((at, i) => {
    const done = v.weeks >= at;
    const from = ladder[i - 1] ?? 0;
    const along = Math.max(0, Math.min(1, (v.weeks - from) / (at - from)));
    return `<li class="${done ? 'done' : at === v.leg.at ? 'next' : ''}"><u aria-hidden="true"><s style="width:${(along * 100).toFixed(1)}%"></s></u><i aria-hidden="true"></i><b>${at}</b><span>weeks</span>${done ? '<span class="sr-only">, reached</span>' : ''}</li>`;
  }).join('');
  const state = goal.status === 'paused'
    ? 'Paused. The voyage waits, and no miles are lost.'
    : w.on_course
      ? `This week is on course, with ${count(w.held)} of ${w.due} held.`
      : w.judged
        ? `${count(w.held)} of ${w.due} held this week. Hold ${w.need} to stay on course.`
        : w.due
          ? 'This week is too short to count either way. Habits still earn miles.'
          : 'Nothing is due this week, so it doesn\u2019t count either way.';
  return `<section class="voyage" style="--c:${goal.color}">
    <h3>Voyage</h3>
    <div class="voyage-top">
      <div><b>${v.weeks}</b><span>weeks on course</span></div>
      <div><b>${times(v.multiplier)}</b><span>miles for every habit</span></div>
      <div><b>${w.miles.toLocaleString()}</b><span>miles this week</span></div>
    </div>
    <p>${state}</p>
    <ol class="voyage-legs">${stops}</ol>
    <p>${plural(v.leg.at - v.weeks, 'more week')} on course earns ${miles(v.leg.bonus)}${grows ? ` and makes every habit worth ${times(v.leg.multiplier)}` : ''}. A week off course never sets you back. Days from before the week you made this goal add metres, not miles.</p>
  </section>`;
}

/** after a tick: say so when it put the week on course or earned an anchor */
export function announceVoyage(before, after, goalId) {
  const find = (ov) => ov?.goals?.find((g) => g.id === goalId)?.voyage;
  const was = find(before);
  const now = find(after);
  if (was && now && now.weeks > was.weeks) {
    const paid = was.leg.at === now.weeks ? ` · leg finished, +${miles(was.leg.bonus)}` : '';
    toast(`On course this week. That makes ${plural(now.weeks, 'week')}${paid}`, 'ok');
  }
  announceEarned(before, after, goalId);
}

/** after anything that can earn one: a mastery level for this goal's boat, or a new anchor */
export function announceEarned(before, after, goalId) {
  const goal = (ov) => ov?.goals?.find((g) => g.id === goalId)?.mastery;
  const [was, now] = [goal(before), goal(after)];
  const news = []; // said together, so one tick can't stack up toasts
  if (was && now) {
    for (const { key, levels } of MASTERY) {
      if (now[key].earned > was[key].earned) {
        news.push(`Mastery earned: ${levels[now[key].earned - 1]}. ${now[key].worn === now[key].earned ? 'Your boat is wearing it' : 'Put it on in the Shipyard'}`);
      }
    }
  }
  for (const a of after?.anchors ?? []) {
    if (a.unlocked && before?.anchors?.some((b) => b.style === a.style && !b.unlocked)) {
      news.push(`New anchor earned: ${ANCHOR_STYLES[a.style] ?? a.style}. Choose it when you edit a goal`);
    }
  }
  if (news.length) toast(news.join('. '), 'ok');
}

/** " · +11 miles" for a hold's toast, or nothing when it earned none */
export function milesGained(before, after, goalId) {
  const at = (ov) => ov?.goals?.find((g) => g.id === goalId)?.voyage?.miles;
  const gain = (at(after) ?? 0) - (at(before) ?? 0);
  return at(before) != null && gain > 0 ? ` · +${miles(gain)}` : '';
}
