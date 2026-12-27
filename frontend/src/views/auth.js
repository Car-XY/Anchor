import { api } from '../api.js';
import { $, prefersReducedMotion, timeOfDay } from '../lib/util.js';
import { anchorSvg } from '../anchors/anchors.js';
import { createScene } from '../scene/scene.js';
import { busy } from '../ui/feedback.js';
import { openTour } from '../ui/help.js';

// a pretend goal for the welcome scene: anchor hanging at the bow, calm water
const DEMO = { id: -1, title: '', style: 'classic', color: '#D4B26A', due_today: 3, done_today: 0, all_done: false, zone: { index: 0 } };

// a neutral footer for a public release: what Anchor is, and where the code lives
const LINKS = [['Source on GitHub', 'https://github.com/Car-XY']];

export function renderAuth(root, { onSignedIn, mode = 'login' }) {
  root.innerHTML = `
    <div class="grid w-full max-w-[1080px] items-center gap-x-16 gap-y-10 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(320px,400px)]">
      <div class="scene-wrap" style="height:var(--auth-scene)"><svg class="scene" aria-hidden="true" data-scene></svg></div>
      <form novalidate>
        <div class="brand mb-8">Anchor</div>
        <h1 class="page-title" data-title></h1>
        <p class="mt-4 mb-9 text-muted" data-lede></p>
        <div class="field"><label for="u">Username</label><input class="input" type="text" id="u" autocomplete="username" required></div>
        <div class="field"><label for="p">Password</label><input class="input" type="password" id="p" required aria-describedby="pRule"><span class="hint" id="pRule" data-rule hidden>At least 8 characters.</span></div>
        <div class="field" data-confirm hidden><label for="p2">Confirm password</label><input class="input" type="password" id="p2" autocomplete="new-password"></div>
        <p class="err" role="alert"></p>
        <button class="btn btn-primary w-full py-3" type="submit" data-submit></button>
        <p class="mt-6 mb-0 text-sm text-muted"><span data-switch-text></span> <button type="button" class="linkish ml-1" data-switch></button></p>
        <div class="mt-8 border-t border-line pt-6">
          <button type="button" class="btn w-full py-3" data-open-demo>Look around a demo first</button>
          <p class="mt-3 mb-0 text-[13.5px] text-faint">See what Anchor looks like after four months. No account needed.</p>
        </div>
        <p class="mt-12 flex flex-wrap gap-5 eyebrow">
          <button type="button" class="eyebrow hover:text-ink" style="background:none;border:0;padding:0;cursor:pointer" data-about>How Anchor works</button>
          ${LINKS.map(([label, href]) => `<a class="hover:text-ink" href="${href}" target="_blank" rel="noopener">${label}</a>`).join('')}
        </p>
      </form>
    </div>`;

  const form = root.querySelector('form');
  const scene = createScene($('[data-scene]', root), { reducedMotion: prefersReducedMotion() });
  scene.setSky(timeOfDay());
  scene.setSea('calm');
  scene.update(DEMO);
  const err = form.querySelector('.err');

  function setMode(m) {
    mode = m;
    const reg = m === 'register';
    form.querySelector('[data-title]').textContent = reg ? 'Set sail' : 'Welcome back';
    form.querySelector('[data-lede]').textContent = reg
      ? 'Pick who you want to become, then drop an anchor a little deeper every day.'
      : 'Log in to see how deep your anchors have gone.';
    form.querySelector('[data-confirm]').hidden = !reg;
    form.querySelector('[data-rule]').hidden = !reg;
    form.querySelector('[data-submit]').textContent = reg ? 'Create account' : 'Log in';
    $('#p', form).autocomplete = reg ? 'new-password' : 'current-password';
    form.querySelector('[data-switch-text]').textContent = reg ? 'Already have an account?' : "Don't have an account?";
    form.querySelector('[data-switch]').textContent = reg ? 'Log in' : 'Register';
    err.textContent = '';
  }

  form.querySelector('[data-about]').addEventListener('click', () => openTour());
  form.querySelector('[data-switch]').addEventListener('click', () => {
    if (form.querySelector('[data-submit]').getAttribute('aria-busy') !== 'true') setMode(mode === 'login' ? 'register' : 'login');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = $('#u', form).value.trim();
    const p = $('#p', form).value;
    const p2 = $('#p2', form).value;
    // every problem at once, not one per try
    const problems = [];
    if (!u) problems.push(['u', 'Enter a username.']);
    else if (u.length > 64) problems.push(['u', 'Usernames can be up to 64 characters.']);
    else if (mode === 'register' && !/^[\p{L}\p{N}_.\-]+$/u.test(u)) problems.push(['u', 'Use letters, numbers, dots, dashes or underscores in your username (no spaces).']);
    if (!p) problems.push(['p', 'Enter a password.']);
    else if (mode === 'register' && p.length < 8) problems.push(['p', 'Use at least 8 characters for your password.']);
    if (mode === 'register' && p && p !== p2) problems.push(['p2', "The passwords don't match."]);
    if (problems.length) {
      err.innerHTML = problems.map(([, m]) => `<span class="block">${m}</span>`).join('');
      return $(`#${problems[0][0]}`, form).focus();
    }
    const free = busy(form.querySelector('[data-submit]'), mode === 'register' ? 'Creating your account…' : 'Logging in…');
    if (!free) return;
    err.textContent = '';
    try {
      const res = mode === 'register' ? await api.register(u, p, p2) : await api.login(u, p);
      $('#p', form).value = '';
      err.innerHTML = ''; // don't leave an old message behind in the (now hidden) form
      $('#p2', form).value = '';
      onSignedIn(res.user, mode);
    } catch (ex) {
      err.textContent = ex.message;
      if (ex.field) $(`#${{ username: 'u', password: 'p', confirmation: 'p2' }[ex.field]}`, form)?.focus();
    } finally {
      free();
    }
  });

  setMode(mode);
  $('#u', form).focus();
}
