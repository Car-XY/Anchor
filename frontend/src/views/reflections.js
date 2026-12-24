import { api } from '../api.js';
import { $, esc, fmt } from '../lib/util.js';
import { setState, state } from '../state.js';
import { attempt, deferDelete, toast } from '../ui/feedback.js';

let root;
let editingId = null;
const filter = { q: '', month: '', tag: '' };
const MOODS = ['Rough', 'Low', 'Okay', 'Good', 'Great'];

export const reflections = {
  eyebrow: () => 'Journal',
  title: () => "Ship's log",
  sub: () => "Notes on how it's going and how you're feeling. Your companion reads these too.",

  mount(el) {
    root = el;
    editingId = null;
    root.innerHTML = `
      <div class="grid items-start gap-x-20 gap-y-12 min-[1101px]:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
        <form class="min-[1101px]:sticky min-[1101px]:top-8" novalidate>
          <div class="eyebrow mb-2">Write</div><h2 class="title-md mb-6" data-form-title>New entry</h2>
          <div class="field"><label for="rTitle">Title <span class="opt">(optional)</span></label><input class="input" type="text" id="rTitle" maxlength="160"></div>
          <div class="field"><label for="rDate">Date</label><input class="input" type="date" id="rDate" required></div>
          <div class="field"><label for="rBody">How did it go?</label><textarea class="input" id="rBody" required placeholder="What went well, what slipped, how you're feeling..."></textarea></div>
          <div class="field"><span class="lbl" id="moodLbl">Mood <span class="opt">(optional)</span></span>
            <div class="moods" role="radiogroup" aria-labelledby="moodLbl">
              ${MOODS.map((m, i) => `<input type="radio" name="mood" id="mood${i + 1}" value="${i + 1}"><label for="mood${i + 1}" title="${m}">${i + 1}</label>`).join('')}
            </div>
            <span class="hint">1 is rough, 5 is great. Click again to clear.</span></div>
          <div class="field"><label for="rTags">Tags <span class="opt">(optional, comma separated)</span></label><input class="input" type="text" id="rTags" maxlength="120" placeholder="sleep, work, family"></div>
          <p class="err" role="alert"></p>
          <div class="flex gap-2">
            <button class="btn btn-primary" type="submit" data-save>Save entry</button>
            <button class="btn" type="button" data-cancel hidden>Cancel</button>
          </div>
        </form>
        <div>
          <div class="j-filters" role="search">
            <label class="sr-only" for="jq">Search the journal</label><input class="input" type="search" id="jq" placeholder="Search entries">
            <label class="sr-only" for="jm">Month</label><select class="input" id="jm"></select>
            <div class="flex flex-wrap gap-1.5" data-tags></div>
          </div>
          <div data-entries></div>
        </div>
      </div>`;
    const form = $('form', root);
    $('#rDate', form).value = state.overview?.today ?? '';
    if (state.overview) $('#rDate', form).max = state.overview.today; // no entries for days that haven't happened
    form.addEventListener('submit', save);
    form.querySelector('[data-cancel]').addEventListener('click', resetForm);
    // clicking the picked mood again clears it
    form.querySelector('.moods').addEventListener('click', (e) => {
      const input = e.target.closest('label') && $(`#${e.target.closest('label').htmlFor}`, form);
      if (input?.checked) {
        e.preventDefault();
        input.checked = false;
      }
    });
    $('#jq', root).addEventListener('input', (e) => ((filter.q = e.target.value.trim().toLowerCase()), reflections.update()));
    $('#jm', root).addEventListener('change', (e) => ((filter.month = e.target.value), reflections.update()));
    $('[data-tags]', root).addEventListener('click', (e) => {
      const t = e.target.closest('[data-tag]');
      if (!t) return;
      filter.tag = filter.tag === t.dataset.tag ? '' : t.dataset.tag;
      reflections.update();
    });
    $('[data-entries]', root).addEventListener('click', (e) => {
      const more = e.target.closest('[data-more]');
      if (more) {
        const open = more.previousElementSibling.classList.toggle('open');
        more.textContent = open ? 'Show less' : 'Show more';
        more.setAttribute('aria-expanded', String(open));
        return;
      }
      const edit = e.target.closest('[data-edit]');
      if (edit) return startEdit(Number(edit.dataset.edit));
      const del = e.target.closest('[data-del]');
      if (del) return remove(Number(del.dataset.del));
      const tag = e.target.closest('[data-tag-pick]');
      if (tag) {
        filter.tag = tag.dataset.tagPick;
        reflections.update();
      }
    });
  },

  update() {
    const ov = state.overview;
    if (!root || !ov) return;
    if (!$('#rDate', root).value) $('#rDate', root).value = ov.today;
    $('#rDate', root).max = ov.today;
    // month picker and tag chips from what's in the journal
    const months = [...new Set(ov.reflections.map((r) => r.date.slice(0, 7)))];
    if (filter.month && !months.includes(filter.month)) filter.month = '';
    $('#jm', root).innerHTML = `<option value="">All months</option>${months.map((m) => `<option value="${m}"${m === filter.month ? ' selected' : ''}>${fmt(`${m}-01`, { month: 'long', year: 'numeric' })}</option>`).join('')}`;
    const tags = [...new Set(ov.reflections.flatMap((r) => r.tags ?? []))].sort();
    if (filter.tag && !tags.includes(filter.tag)) filter.tag = '';
    $('[data-tags]', root).innerHTML = tags.map((t) => `<button type="button" class="tag${t === filter.tag ? ' on' : ''}" data-tag="${esc(t)}" aria-pressed="${t === filter.tag}">#${esc(t)}</button>`).join('');
    $('.j-filters', root).hidden = ov.reflections.length < 2;

    const shown = ov.reflections.filter(
      (r) =>
        (!filter.month || r.date.startsWith(filter.month)) &&
        (!filter.tag || (r.tags ?? []).includes(filter.tag)) &&
        (!filter.q || `${r.title} ${r.content} ${(r.tags ?? []).join(' ')}`.toLowerCase().includes(filter.q)),
    );
    $('[data-entries]', root).innerHTML = !ov.reflections.length
      ? '<div class="empty" style="padding-top:0"><h3>Your log is empty</h3><p>A few lines each week about what held, what slipped and how you feel is plenty.</p></div>'
      : shown.length
        ? shown.map(entry).join('')
        : '<p class="muted">No entries match. Try another search or clear the filters.</p>';
  },
};

function entry(r) {
  return `<article class="border-t border-line py-7 first:border-t-0 first:pt-0">
    <div class="flex items-start justify-between gap-3">
      <time class="eyebrow gold" datetime="${r.date}">${fmt(r.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</time>
      <div class="-mt-1.5 -mr-2 flex">
        <button class="icon-btn" data-edit="${r.id}" aria-label="Edit ${esc(r.title || 'entry')}" title="Edit"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>
        <button class="icon-btn" data-del="${r.id}" aria-label="Delete ${esc(r.title || 'entry')}" title="Delete"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13"/></svg></button>
      </div>
    </div>
    ${r.title ? `<h3 class="wrap-anywhere mt-2 mb-2 text-[24px]">${hl(r.title)}</h3>` : '<div class="mt-2"></div>'}
    ${(() => {
      // long entries fold to a few lines (a search keeps them open so the matches show)
      const long = !filter.q && (r.content.length > 700 || r.content.split('\n').length > 10);
      return `<p class="wrap-anywhere m-0 max-w-[68ch] whitespace-pre-wrap text-muted${long ? ' ref-fold' : ''}">${hl(r.content)}</p>${long ? `<button type="button" class="ref-more" data-more aria-expanded="false">Show more</button>` : ''}`;
    })()}
    ${r.mood || r.tags?.length ? `<div class="mt-3 flex flex-wrap items-center gap-2">${r.mood ? `<span class="mood-chip">Mood ${r.mood}/5 · ${MOODS[r.mood - 1]}</span>` : ''}${(r.tags ?? []).map((t) => `<button type="button" class="tag" data-tag-pick="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
  </article>`;
}

// escape, then highlight the search words
function hl(text) {
  const safe = esc(text);
  if (!filter.q) return safe;
  const q = esc(filter.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(q, 'gi'), (m) => `<mark>${m}</mark>`);
}

function resetForm() {
  editingId = null;
  const form = $('form', root);
  form.reset();
  $('#rDate', form).value = state.overview.today;
  form.querySelector('[data-form-title]').textContent = 'New entry';
  form.querySelector('[data-save]').textContent = 'Save entry';
  form.querySelector('[data-cancel]').hidden = true;
  form.querySelector('.err').textContent = '';
  form.querySelectorAll('input[name=mood]').forEach((i) => (i.checked = false));
}

function startEdit(id) {
  const r = state.overview.reflections.find((x) => x.id === id);
  if (!r) return;
  editingId = id;
  const form = $('form', root);
  $('#rTitle', form).value = r.title;
  $('#rDate', form).value = r.date;
  $('#rBody', form).value = r.content;
  form.querySelectorAll('input[name=mood]').forEach((i) => (i.checked = Number(i.value) === r.mood));
  $('#rTags', form).value = (r.tags ?? []).join(', ');
  form.querySelector('[data-form-title]').textContent = 'Edit entry';
  form.querySelector('[data-save]').textContent = 'Save changes';
  form.querySelector('[data-cancel]').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  $('#rTitle', form).focus();
}

async function save(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const err = form.querySelector('.err');
  const data = {
    title: $('#rTitle', form).value.trim(),
    date: $('#rDate', form).value,
    content: $('#rBody', form).value.trim(),
    mood: Number(form.querySelector('input[name=mood]:checked')?.value) || null,
    tags: $('#rTags', form).value,
  };
  if (!data.date) return ((err.textContent = 'Pick a date.'), $('#rDate', form).focus());
  if (data.date > state.overview.today) return ((err.textContent = "Journal entries are for days that have already happened."), $('#rDate', form).focus());
  if (!data.content) return ((err.textContent = 'Write a few words about how it went.'), $('#rBody', form).focus());
  const wasEditing = editingId;
  const ov = await attempt(() => (wasEditing ? api.updateReflection(wasEditing, data) : api.createReflection(data)), { errorEl: err });
  if (!ov) return;
  resetForm();
  setState({ overview: ov });
  toast(wasEditing ? 'Entry updated' : 'Entry saved to your journal', 'ok');
}

async function remove(id) {
  const r = state.overview.reflections.find((x) => x.id === id);
  if (!r) return;
  if (editingId === id) resetForm();
  const before = state.overview;
  deferDelete({
    message: 'Entry deleted',
    hide: () => setState({ overview: { ...before, reflections: before.reflections.filter((x) => x.id !== id) } }),
    commit: async () => setState({ overview: await api.deleteReflection(id) }),
    restore: async () => setState({ overview: await api.overview() }),
  });
}
