// the sound of the sea behind the app, and a chime when you hold a habit.
//
// three looping layers (gentle waves, light rain, a storm with thunder) play together and
// crossfade as the sea state changes: a calm harbour is soft lapping water, open water brings
// bigger waves and a little rain, a storm is heavy rain and thunder over the swell. browsers
// won't play sound until you've interacted with the page, so nothing starts before your first
// click, tap or key press. one switch in Settings turns all of it off.
//
// the recordings are CC0 (public domain) from OpenGameArt, see public/media/ambient/CREDITS.md
import { store } from './util.js';

const SRC = {
  waves: '/media/ambient/ambient-waves.mp3',
  rain: '/media/ambient/ambient-rain-light.mp3',
  storm: '/media/ambient/ambient-rain-storm.mp3',
};
// layer gains and how open the waves sound. the waves sit well under everything else and go
// through a low-pass, so they're a soft wash in the background rather than crashing surf:
// distant and muffled in the harbour, a little closer in a storm
const MIX = {
  calm: { waves: 0.26, rain: 0, storm: 0, bright: 650 },
  open: { waves: 0.36, rain: 0.3, storm: 0, bright: 1400 },
  storm: { waves: 0.34, rain: 0.15, storm: 0.85, bright: 2800 },
};
const FADE = 1.2; // seconds for each crossfade step (setTargetAtTime's time constant)

let ctx = null;
let master = null; // everything (mute lives here)
let ambientBus = null; // the sea, under its own volume
let fxBus = null; // the chime
let layers = null; // { waves: { gain, src }, ... }
let waveFilter = null;
let sea = 'calm';
let loading = null;

// the sea only plays inside the app: not on the sign-in screen, and it stops when you log out
let inApp = false;
export const soundOn = () => inApp && store.get('anchor.sound', true);
export function setSoundSession(on) {
  inApp = on;
  if (on) {
    // signing in was itself a click or key press, so the page is usually allowed to start audio now
    if (navigator.userActivation?.hasBeenActive ?? true) start();
    if (ctx && soundOn()) master.gain.setTargetAtTime(1, ctx.currentTime, 0.15);
    return;
  }
  if (ctx) {
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => !inApp && ctx.suspend(), 400);
  }
}
export const ambientVolume = () => store.get('anchor.ambientVol', 0.5);

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = soundOn() ? 1 : 0;
  master.connect(ctx.destination);
  ambientBus = ctx.createGain();
  ambientBus.gain.value = ambientVolume();
  ambientBus.connect(master);
  fxBus = ctx.createGain();
  fxBus.gain.value = 0.7;
  fxBus.connect(master);
  return ctx;
}

async function loadLayers() {
  if (loading) return loading;
  loading = (async () => {
    const buffers = await Promise.all(
      Object.entries(SRC).map(async ([k, url]) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return [k, await ctx.decodeAudioData(await res.arrayBuffer())];
      }),
    );
    waveFilter = ctx.createBiquadFilter();
    waveFilter.type = 'lowpass';
    waveFilter.Q.value = 0.4;
    waveFilter.frequency.value = MIX[sea].bright;
    waveFilter.connect(ambientBus);
    layers = {};
    for (const [k, buf] of buffers) {
      const gain = ctx.createGain();
      gain.gain.value = 0; // every layer fades in from silence
      gain.connect(k === 'waves' ? waveFilter : ambientBus);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gain);
      // start each loop somewhere different so the three never line up the same way twice
      src.start(0, Math.random() * buf.duration);
      layers[k] = { gain, src };
    }
    applyMix();
  })().catch((err) => {
    console.warn('Ambient sound unavailable', err);
    loading = null;
  });
  return loading;
}

function applyMix() {
  if (!layers) return;
  const m = MIX[sea] || MIX.calm;
  const t = ctx.currentTime;
  for (const k of Object.keys(layers)) layers[k].gain.gain.setTargetAtTime(m[k], t, FADE);
  waveFilter.frequency.setTargetAtTime(m.bright, t, FADE);
}

// the sea changed (from your habits, or a preview in Settings)
export function setAmbientSea(next) {
  sea = MIX[next] ? next : 'calm';
  applyMix();
}

export function setSoundOn(on) {
  store.set('anchor.sound', on);
  if (on) start(); // the switch itself is a click, so this is allowed to start the sound
  if (!ctx) return;
  master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.15);
  // fully off: stop the audio thread too once the fade is done
  if (!on) setTimeout(() => !soundOn() && ctx.suspend(), 600);
}

export function setAmbientVolume(v) {
  store.set('anchor.ambientVol', v);
  if (ambientBus) ambientBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1);
}

function start() {
  if (!soundOn() || !ensureContext()) return;
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
  loadLayers();
}

// a short echo the chimes ring into
function makeEcho(delay = 0.16, fb = 0.28, level = 0.35) {
  const echo = ctx.createDelay();
  echo.delayTime.value = delay;
  const feedback = ctx.createGain();
  feedback.gain.value = fb;
  const out = ctx.createGain();
  out.gain.value = level;
  echo.connect(feedback).connect(echo);
  echo.connect(out).connect(fxBus);
  return echo;
}

// one bell strike: a sine fundamental with two quiet inharmonic partials, like a small bell
function bell(f, at, { len = 1.1, level = 0.22, echo } = {}) {
  for (const [mult, lvl] of [[1, level], [2.76, level * 0.2], [5.4, level * 0.07]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f * mult;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(lvl, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len / mult ** 0.5);
    o.connect(g);
    g.connect(fxBus);
    if (echo) g.connect(echo);
    o.start(at);
    o.stop(at + len + 0.05);
  }
}

function ready() {
  if (!soundOn() || !ensureContext()) return false;
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

// a held habit: a soft water-drop "plip", then two bell notes rising a fifth, with a little
// echo. warm sines only, so it sounds like a reward rather than an alert
export function playHeld() {
  if (!ready()) return;
  const t = ctx.currentTime + 0.02;
  const echo = makeEcho();
  const drop = ctx.createOscillator();
  const dropGain = ctx.createGain();
  drop.type = 'sine';
  drop.frequency.setValueAtTime(1100, t);
  drop.frequency.exponentialRampToValueAtTime(420, t + 0.09);
  dropGain.gain.setValueAtTime(0.0001, t);
  dropGain.gain.exponentialRampToValueAtTime(0.35, t + 0.008);
  dropGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  drop.connect(dropGain).connect(fxBus);
  drop.start(t);
  drop.stop(t + 0.16);
  [659.25, 987.77].forEach((f, i) => bell(f, t + 0.07 + i * 0.09, { len: 1.1 + i * 0.25, echo })); // E5, B5
}

// every habit under a goal held for the day: the anchor hits the sea floor with a deep, soft
// thud, then a bright arpeggio climbs up and settles into a ringing chord
export function playGoalComplete() {
  if (!ready()) return;
  const t = ctx.currentTime + 0.02;
  const echo = makeEcho(0.22, 0.36, 0.42);

  // the thud: a falling low sine and a puff of filtered noise (the sand)
  const boom = ctx.createOscillator();
  const boomGain = ctx.createGain();
  boom.type = 'sine';
  boom.frequency.setValueAtTime(130, t);
  boom.frequency.exponentialRampToValueAtTime(48, t + 0.35);
  boomGain.gain.setValueAtTime(0.0001, t);
  boomGain.gain.exponentialRampToValueAtTime(0.55, t + 0.012);
  boomGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  boom.connect(boomGain).connect(fxBus);
  boom.start(t);
  boom.stop(t + 0.65);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const sand = ctx.createBufferSource();
  sand.buffer = noise;
  const sandFilter = ctx.createBiquadFilter();
  sandFilter.type = 'lowpass';
  sandFilter.frequency.value = 700;
  const sandGain = ctx.createGain();
  sandGain.gain.value = 0.18;
  sand.connect(sandFilter).connect(sandGain).connect(fxBus);
  sand.start(t);

  // the climb: E major, up two octaves, then the top chord rings out together
  const climb = [329.63, 415.3, 493.88, 659.25, 830.61, 987.77]; // E4 G#4 B4 E5 G#5 B5
  climb.forEach((f, i) => bell(f, t + 0.22 + i * 0.085, { len: 0.9, level: 0.15, echo }));
  const top = t + 0.22 + climb.length * 0.085 + 0.05;
  [659.25, 987.77, 1318.51, 1661.22].forEach((f, i) => bell(f, top + i * 0.012, { len: 2.8, level: 0.13, echo })); // E5 B5 E6 G#6

  // a soft shimmer under the chord so it swells rather than just stops
  const pad = ctx.createGain();
  pad.gain.setValueAtTime(0.0001, top);
  pad.gain.exponentialRampToValueAtTime(0.06, top + 0.35);
  pad.gain.exponentialRampToValueAtTime(0.0001, top + 2.6);
  pad.connect(fxBus);
  pad.connect(echo);
  for (const [f, detune] of [[659.25, -6], [659.25, 6], [987.77, 0]]) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(pad);
    o.start(top);
    o.stop(top + 2.7);
  }
}

// browsers only allow audio after a gesture, so the first one starts the sea
export function initSound() {
  const kick = () => {
    start();
    if (ctx && ctx.state === 'running') {
      removeEventListener('pointerdown', kick, true);
      removeEventListener('keydown', kick, true);
    }
  };
  addEventListener('pointerdown', kick, true);
  addEventListener('keydown', kick, true);
  // quiet when the tab is in the background, back when you return
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (soundOn()) ctx.resume();
  });
}
