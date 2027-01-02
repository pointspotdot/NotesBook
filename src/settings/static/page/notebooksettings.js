// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's Settings divider: the settings page's own screens, taken from page.html the first time, arranged by
// subject (settingsmap.js) with the entries on the left. Its first page says whether all is well, or what to do.

import { call } from './connection.js';
import { $, SCREENS, api, el, fmtTime, said, sayHtml, showToast, speak, versionCompare } from './core.js';
import { around, find } from './settingsfind.js';
import { openReview } from './structure.js';
import { ENTRIES, FOR_TODAY, INSIDE, OWN, PARTS, above, besideOf, entryOf, placeOf, placesToFind, tabsOf } from './settingsmap.js';

let box = null;
let router;
let general;
let guide;
let help;
let words;
let shownPlace = null;
let turn = 0;

/** The screens' part of the page, made once: it stays there, hidden, while another divider is open. */
export async function openScreens(paper, language) {
  if (box) return;
  const res = await call('/');
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? '');
  const html = new DOMParser().parseFromString(await res.text(), 'text/html');
  // Before the screens' modules: another language only comes with the page read again.
  if (language !== 'en') speak('pt-PT', await import('./settingswords.js'));
  sayHtml(html.body);
  const [r, g, h, p, { loadScreens, wireScreens }] = await Promise.all([import('./router.js'), import('./general.js'), import('./guide.js'), import('./help.js'), import('./screens.js')]);
  if (box) return;
  paper.replaceChildren(
    el('div', { class: 'side' }, el('input', { type: 'search', id: 'find-setting', autocomplete: 'off', on: { input: () => void drawFound(), keydown: findKeys } }), el('nav', { id: 'nav' })),
    el('div', { class: 'shown' }, el('section', { id: 'found', hidden: true }), el('a', { class: 'back', href: '#/settings' }), el('a', { class: 'up' }), el('nav', { class: 'subjects' }), el('nav', { class: 'beside' }),
      el('details', { class: 'about' }, el('summary'), html.querySelector('#guide')),
      OWN.map((id) => el('section', { id: `own-${id}`, hidden: true })), el('h1', { id: 'part-name' }),
      [...html.querySelectorAll('main > section')]),
    html.querySelector('#toasts'), ...html.querySelectorAll('dialog'),
  );
  box = paper;
  router = r;
  general = g;
  guide = h;
  help = p;
  wireScreens();
  loadScreens();
}

/** False when something isn't saved, and the person chose to stay with it. */
export const leaveScreen = async (next) => !box || router.leave(next);

const current = (a, on) => {
  a.classList.toggle('active', on);
  if (on) a.setAttribute('aria-current', 'page');
  else a.removeAttribute('aria-current');
};

/** Shows a place of the settings: one of the notebook's own pages, a screen, or a part of one. */
export function showScreen(screen, sub, w) {
  const place = placeOf(screen, sub);
  words = w;
  stopFinding();
  $('#find-setting').placeholder = w.findSetting;
  $('#find-setting').setAttribute('aria-label', w.findSettingHelp);
  box.classList.toggle('in-help', screen === 'help');
  const own = OWN.includes(screen);
  const entry = entryOf(place);
  // A guide of the help goes back to its first page.
  const up = above(place) ?? (screen === 'help' && sub && sub !== 'questions' ? entry : null);
  $('#guide').hidden = true;
  router.show(own ? null : screen, sub);
  if (!SCREENS.includes(place)) void guide.showGuide(place);
  const about = box.querySelector('.about');
  if (shownPlace !== place) about.open = false;
  shownPlace = place;
  $('#nav').replaceChildren(...ENTRIES.map((e) => el('a', { href: `#/${e.at}`, 'data-entry': e.id, text: w.entries[e.id] })));
  $('#nav').setAttribute('aria-label', w.settings);
  for (const a of $('#nav').children) current(a, a.dataset.entry === entry.id);
  box.querySelector('.back').textContent = `← ${w.settings}`;
  const mark = about.firstChild;
  mark.title = w.about;
  mark.setAttribute('aria-label', w.about);
  const back = box.querySelector('.up');
  back.hidden = !up;
  if (up) {
    back.href = `#/${up.at}`;
    back.textContent = `← ${w.entries[up.id]}`;
  }
  const subjects = box.querySelector('.subjects');
  subjects.hidden = !entry.tabs;
  subjects.setAttribute('aria-label', w.entries[entry.id]);
  subjects.replaceChildren(...(entry.tabs ? tabsOf(entry).map((p) => el('a', { href: `#/${p}`, text: w.places[p] })) : []));
  for (const a of subjects.children) current(a, a.hash === `#/${INSIDE[place] ?? place}`);
  // What a tab holds besides its own screen: Google's accounts, calendars and tasks.
  const beside = box.querySelector('.beside');
  const together = besideOf(place);
  beside.hidden = !together.length;
  beside.setAttribute('aria-label', w.places[INSIDE[place] ?? place] ?? '');
  beside.replaceChildren(...together.map((p) => el('a', { href: `#/${p}`, text: p in INSIDE ? w.places[p] : w.inTab[p] })));
  for (const a of beside.children) current(a, a.hash === `#/${place}`);
  for (const id of OWN) $(`#own-${id}`).hidden = id !== screen;
  // A part of a screen: the rest of it is hidden (notebook.css), and it has its own name.
  box.dataset.part = PARTS[place] ?? '';
  $('#part-name').hidden = !(place in PARTS);
  $('#part-name').textContent = w.places[place] ?? '';
  if (PARTS[place] === 'review') openReview();
  else if (place in PARTS) general.openGroup(PARTS[place]);
  box.classList.toggle('index', screen === 'settings');
  const to = wanted;
  wanted = null;
  if (to?.place === place) reveal(to);
}

// --- Finding a setting ---------------------------------------------------------------------------------------

/** What the screens hold, by its name: the fields, the groups, and the person's own calendars, lists and habits. */
const FIELDS = {
  accounts: 'h2', calendars: 'summary strong, tbody input[type="text"]', tasks: 'summary strong, tbody tr', linear: '.field > label, #linear-notes strong', structure: 'summary strong, .field-label > label', habits: 'summary strong',
  apps: 'h2', notifications: 'summary strong, .kind-label, .group label:not(.kind-label, td label)', general: 'summary strong, .field-label > label, #general-move label',
};
/** What a field is called: its label, or the name written in it. */
function nameIn(node) {
  if (node.matches('input')) return node.value.trim();
  if (node.matches('tr')) return (node.querySelector('strong, input[type="text"]')?.value ?? node.cells[1]?.textContent ?? '').trim();
  return node.textContent.replace(/\s+/g, ' ').trim();
}
const pathTo = (place) => {
  const e = entryOf(place);
  const name = place in INSIDE ? `${words.places[INSIDE[place]]} › ${words.places[place]}` : words.places[place];
  return name && e.at !== place || e.tabs ? `${words.entries[e.id]} › ${name}` : words.entries[e.id];
};

const same = (a, b) => a.place === b.place && a.text === b.text && a.where === b.where;

/** All there is to find in the settings: the places, then what each one holds. */
function settingsItems() {
  const out = [];
  const add = (place, text, more = {}) => {
    const item = { place, text, where: pathTo(place), ...more };
    if (text.length > 2 && !out.some((x) => same(x, item))) out.push(item);
  };
  for (const x of placesToFind(words)) add(x.place, x.text, x);
  add('look', words.language, { hint: words.languageText });
  add('look', words.theme, { hint: Object.values(words.themes).join(', ') });
  add('look', words.opens.notesIn, { hint: Object.values(words.opens.notesIns).join(', ') });
  add('look', words.opens.openIn, { hint: Object.values(words.opens.openIns).join(', ') });
  add('look', words.homeAt.remember, { hint: words.homeAt.text });
  add('look', words.pages, { hint: words.pagesText });
  for (const node of document.querySelectorAll('#own-look .named > :first-child')) add('look', nameIn(node), { node, hint: node.nextSibling.textContent });
  for (const [screen, query] of Object.entries(FIELDS)) {
    for (const node of $(`#screen-${screen}`).querySelectorAll(query)) {
      const group = node.closest('[data-group]')?.dataset.group ?? (node.closest('#general-move') ? 'move' : '');
      const place = placeOf(screen, group);
      // Two groups may each have a "Folder".
      const inside = node.closest('summary') ? null : node.closest('details')?.querySelector('summary strong');
      add(place, nameIn(node), { node, where: inside ? `${pathTo(place)} › ${nameIn(inside)}` : pathTo(place), hint: node.parentElement.matches('.field-label') ? node.nextElementSibling?.textContent : '' });
    }
  }
  return out;
}

let wanted = null;
/** Shows a field on its screen: its group opens, and it's marked for a moment. */
function reveal(item) {
  // The screen may have been drawn again since.
  const node = settingsItems().find((x) => same(x, item))?.node;
  if (!node) return;
  for (let d = node.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  for (const before of box.querySelectorAll('.here')) before.classList.remove('here');
  const row = node.closest('tr, .field, .kind-row, summary') ?? node;
  row.scrollIntoView({ block: 'center' });
  row.classList.add('here');
  setTimeout(() => row.classList.remove('here'), 2000);
  (node.control ?? row.querySelector('input, select') ?? row).focus?.({ preventScroll: true });
}

function goTo(item) {
  if (location.hash === `#/${item.place}`) {
    stopFinding();
    reveal(item);
  } else {
    wanted = item;
    location.hash = `#/${item.place}`;
  }
}

function stopFinding() {
  $('#find-setting').value = '';
  $('#found').hidden = true;
  box.classList.remove('finding');
}

function findKeys(e) {
  if (e.key === 'Escape') stopFinding();
  if (e.key === 'Enter') $('#found a')?.click();
  if (e.key === 'ArrowDown') $('#found a')?.focus();
}

/** What was found, in place of the screen while there's something in the box: settings first, then the help. */
async function drawFound() {
  const query = $('#find-setting').value.trim();
  if (!query) return stopFinding();
  const inHelp = (await help.helpSections()).map((s) => ({ ...s, text: s.heading ?? s.title, where: s.doc === 'questions' ? '' : s.title, hint: s.text, first: s.doc === 'questions' }));
  if (query !== $('#find-setting').value.trim()) return;
  const part = (name, items, open) => (items.length ? [el('h2', { text: name }), el('ul', { class: 'places' }, items.map((x) => el('li', {},
    el('a', { href: `#/${x.place ?? `help/${x.doc}`}`, on: { click: (e) => { e.preventDefault(); open(x); } } },
      el('strong', { text: x.text }), x.where ? el('span', { class: 'muted', text: x.where }) : null, x.hint ? el('span', { class: 'muted', text: around(x.hint, query) }) : null))))] : []);
  const settings = find(settingsItems(), query, 8);
  // The questions that match come before the longer guides.
  const guides = find(inHelp, query, 40).sort((a, b) => Number(b.first) - Number(a.first)).slice(0, 6);
  $('#found').replaceChildren(el('h1', { text: words.searchTitle }),
    ...(settings.length + guides.length ? [] : [el('p', { class: 'muted', text: words.foundNothing(query) })]),
    ...part(words.inSettings, settings, goTo), ...part(words.inHelp, guides, (s) => { stopFinding(); help.openSection(s); }));
  $('#found').hidden = false;
  box.classList.add('finding');
  box.scrollTo(0, 0);
}

/** Going to another divider: the log and the like stop being read. */
export const closeScreens = () => box && router.show(null);

/** What needs doing in the settings, from the service's notices: the habits' and the review's are on Today. */
export const toDo = (attention) => (attention ?? []).filter((a) => !FOR_TODAY.includes(a.kind));

/** The first page: all is well, or what needs the person, each with where it's solved. */
export async function showHome(w) {
  const mine = ++turn;
  const page = $('#own-settings');
  if (!page.firstChild) page.append(el('h1', { text: w.settings }), el('p', { class: 'muted', text: w.looking }));
  const [status, accounts, settings, phone] = await Promise.all(['/api/status', '/api/accounts', '/api/settings', '/api/phone'].map((at) => api('GET', at).then((r) => (r.status === 200 ? r.data : null))));
  if (mine !== turn) return;
  if (!status || !accounts || !settings) return page.replaceChildren(el('h1', { text: w.settings }), el('p', { class: 'notice', text: w.failed }));
  const todo = toDo(status.attention);
  // An account that isn't connected counts here even when its notice is turned off: without it nothing comes from Google.
  if (!todo.some((a) => a.kind === 'signIn')) {
    for (const a of accounts) if (a.state !== 'connected') todo.unshift({ kind: 'signIn', level: 'amber', text: w.notConnected(a.key), open: { screen: 'accounts' } });
  }
  const calendars = (settings.settings.accounts ?? []).some((a) => a.calendars?.length);
  // Google can stay out of it: only an account without its calendars is a step left.
  const begun = !accounts.length || calendars;
  const connected = accounts.filter((a) => a.state === 'connected').length;
  const facts = [
    status.lastRefresh ? w.updatedAt(fmtTime(status.lastRefresh)) : w.notUpdated,
    accounts.length ? w.accountsOn(connected, accounts.length) : null,
    phone?.status?.found && phone.status.lastSync ? w.phoneAt(fmtTime(phone.status.lastSync)) : null,
  ].filter(Boolean);
  const well = !todo.length && begun;
  page.replaceChildren(...[
    el('h1', { text: w.settings }),
    el('div', { class: `verdict${well ? ' well' : ''}` },
      el('p', { class: 'say', text: well ? `✓ ${w.allWell}` : !begun ? w.notBegun : w.needsYou(todo.length) }),
      el('p', { class: 'muted', text: facts.join(' · ') })),
    begun ? null : el('p', {}, el('a', { class: 'button main', href: '#/welcome', text: w.goOn })),
    accounts.length ? null : el('p', {}, w.noGoogle, ' ', el('a', { href: '#/accounts', text: w.connectGoogle })),
    todo.length ? el('ul', { class: 'to-solve' }, todo.map((a) => el('li', {},
      el('span', { class: `dot dot-${a.level}` }), el('span', { class: 'what', text: said(a.text) }),
      el('a', { class: 'button', href: `#/${a.open.screen ?? 'overview'}`, text: w.solve[a.kind] ?? w.solve.other })))) : null,
    versionLine(status, settings.settings.notifications?.updateChecks !== false, w),
    el('p', { class: 'more-ways' }, el('a', { href: '#/overview', text: w.places.overview }), el('a', { href: '#/welcome', text: w.places.welcome })),
  ].filter(Boolean));
}

/** The version on this PC, whether there's a newer one, and a button that asks now. */
function versionLine({ version, updates }, asks, w) {
  const v = w.version;
  const { latest } = updates ?? {};
  const newer = updates?.result === 'ok' && latest?.setupUrl && versionCompare(latest.version, version) > 0;
  const how = newer ? el('a', { href: '#/overview', text: v.newer(latest.version) })
    : el('span', { class: 'muted', text: !asks ? v.off : !updates ? v.never : updates.result === 'ok' ? v.latest(fmtTime(updates.checkedAt)) : said(updates.message) });
  const button = asks ? el('button', { type: 'button', class: 'secondary small', text: v.check, on: { click: async () => {
    button.disabled = true;
    button.textContent = v.checking;
    const r = await api('POST', '/api/updates/check').catch(() => null);
    if (r?.status === 200) return line.replaceWith(versionLine({ version, updates: r.data.updates }, asks, w));
    button.disabled = false;
    button.textContent = v.check;
    showToast(said(r?.data?.error) ?? w.failed, 'err');
  } } }) : null;
  const line = el('p', { class: 'its-version', role: 'status' }, el('strong', { text: `NotesBook ${version}` }), how, button);
  return line;
}

/** What is rarely needed, each with a line that says what it's for. */
export function showAdvanced(w) {
  const holds = entryOf('advanced').holds.filter((p) => p !== 'advanced');
  $('#own-advanced').replaceChildren(el('h1', { text: w.entries.advanced }), el('p', { class: 'muted', text: w.advancedText }),
    el('ul', { class: 'places' }, holds.map((p) => el('li', {}, el('a', { href: `#/${p}` }, el('strong', { text: w.places[p] }), el('span', { class: 'muted', text: w.placeTexts[p] }))))));
}
