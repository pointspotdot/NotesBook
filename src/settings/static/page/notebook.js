// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook: the vault's folders as dividers, their notes, and the day. One page per hash route (#/today,
// #/in/<folder>, #/note/<note>, #/find/<words>, #/settings and the settings' screens: #/accounts, #/help/<guide>…). Everything from the vault goes in as text, never as HTML.

import { $, SCREENS, anyDirty, api, applyTheme, chooseTheme, confirmDialog, el, showToast, state, toTop } from './core.js';
import { closeScreens, leaveScreen, openScreens, showAdvanced, showHome, showScreen, toDo } from './notebooksettings.js';
import { OWN, withOwn } from './settingsmap.js';
import { showObsidian } from './connectobsidian.js';
import { showTemplates } from './templatespage.js';
import { showTrash } from './trashpage.js';
import { NoteBox, signBefore } from './noteeditor.js';
import { agendaIn, besides, dayParts } from './dayparts.js';
import { LiveNote, edits, noteParts } from './noteediting.js';
import { asksOf, left } from './notefilters.js';
import { fieldSaid, isFieldName, noteFields, offersIn, withField, withNewField, withShape } from './notefields.js';
import { recipeFacts, recipeIn, scaled, servesOf } from './recipes.js';
import { aboveWeek, weekParts } from './week.js';
import { WORDS } from './notebookwords.js';

const SHOWN = 12;
/** Of each part of an area. */
const FEW = 6;
const page = $('#page');
const screens = $('#screens');
const find = $('#find');
let book = null;
let w = WORDS.en;
let more = false;
let live = null;
let attention = false;
/** Which page is being shown: an answer that comes for an older one is dropped. */
let turn = 0;
let shownHash = '';
/** Where a book was opened from: its way back. */
let beforeBook = '';
/** The note that was opened from Home or from the Inbox, which goes back there. */
let fromHome = '';
let cameFrom = '';
let todayTimer;
/** Keeps the screen on while a recipe is being cooked. */
let awake = null;
/** The part of a note that says where its project was left off. */
const LEFT_OFF = /^#{1,6} +(?:where i left off|onde parei|onde fiquei)[ \t]*\n(?:(?!#{1,6} ).*\n?)*/im;

async function ask(url, sent) {
  const res = await fetch(url, sent && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent) });
  const got = await res.json().catch(() => ({ error: w.expired }));
  if (!res.ok) throw new Error(w[got.error] ?? got.error);
  return got;
}

const locale = () => (book?.language === 'pt' ? 'pt-PT' : 'en-GB');
/** YYYY-MM-DD as a local date: a plain date would be read as UTC. */
const localDay = (date) => new Date(`${date}T12:00:00`);
/** The year only when it's another one and not near: in December, "5 Jan" is the one coming. */
const shortDay = (d) => d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() || Math.abs(d - Date.now()) < 183 * 86_400_000 ? {} : { year: 'numeric' }) });
function when(iso) {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(iso).setHours(12, 0, 0, 0)) / 86_400_000);
  return days === 0 || days === 1 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-days, 'day') : shortDay(d);
}

/** The files the phone app writes over can't be edited, so they don't open: their links go nowhere. */
const closed = (note) => (book?.closed ?? []).some((p) => new RegExp(p, 'i').test(note.normalize('NFC')));
const to = {
  folder: (folder) => `#/in/${encodeURIComponent(folder)}`,
  note: (note) => (closed(note) ? null : `#/note/${encodeURIComponent(note)}`),
  cook: (note) => `#/cook/${encodeURIComponent(note)}`,
  book: (book, at = '') => `#/book/${encodeURIComponent(book)}${at ? `/${encodeURIComponent(at)}` : ''}`,
};
const topOf = (note) => (note.includes('/') ? note.split('/')[0] : '');
/** One of the vault's folders, or Home and Today ('/home', '/today'), which are at the side with them. */
const divider = (folder) => [...book.dividers, ...book.own].find((d) => d.folder === folder);
const nameOf = (d) => (d.own ? w[d.own] : d.folder === '' ? w.loose : d.name);
/** A divider's colour, the same one everywhere. */
const colourClass = (n) => (n ? `c${n}` : 'grey');
/** The one Home and Today come with. */
const OWN_COLOURS = { home: 'at-home', today: 'c0' };
const colour = (folder) => {
  const d = divider(folder);
  return d?.own && d.colour === null ? OWN_COLOURS[d.own] : colourClass(d?.colour);
};
const OWN_ICONS = { home: '🏠', today: '📖' };
/** Where NotesBook opens: Today; with it turned off, Home. */
const firstPage = () => (divider('/today').hidden && !divider('/home').hidden ? '#/home' : '#/today');
const obsidian = (note) => `obsidian://open?vault=${encodeURIComponent(book.vaultName)}&file=${encodeURIComponent(note.replace(/\.md$/i, ''))}`;
/** The note an obsidian:// link opens. */
const noteOf = (uri) => `${new URL(uri).searchParams.get('file')}.md`;

const inObsidian = () => book.notesIn === 'obsidian';
function tabs(on) {
  const tab = (cls, icon, label, attrs) => el(attrs.href ? 'a' : 'button', { class: `tab ${cls}`, ...(attrs.href ? {} : { type: 'button' }), ...attrs },
    icon ? el('span', { class: 'icon', 'aria-hidden': 'true', text: icon }) : null, el('span', { class: 'label', text: label }));
  const isOn = (d) => on === (d.own ?? `in:${d.folder}`);
  const folder = (d) => tab(colour(d.folder), d.own ? OWN_ICONS[d.own] : d.icon, nameOf(d), { href: d.own ? `#/${d.own}` : to.folder(d.folder), 'aria-current': isOn(d) ? 'page' : null });
  const shown = withOwn(book.dividers, book.own).filter((d) => !d.hidden);
  const behind = shown.filter((d) => d.more);
  // With nothing waiting, the Inbox is out of the way, with the folders behind "More".
  const tucked = Boolean(book.inbox) && !book.waiting;
  // The Settings are always behind "More", which is open while one of its pages is.
  const inside = behind.some(isOn) || (tucked && on === 'inbox') || on === 'settings' || on === 'trash';
  const open = more || inside;
  const settings = tab('settings', '⚙️', w.settings, { href: '#/settings', 'aria-current': on === 'settings' ? 'page' : null });
  const all = tab('more', '⋯', open ? w.less : w.more, { 'aria-expanded': String(open), on: { click: () => {
    more = !open;
    tabs(more || !inside ? on : '');
  } } });
  if (attention) (open || inObsidian() ? settings : all).append(el('span', { class: 'dot', role: 'img', 'aria-label': w.attention }));
  const inbox = tab('inbox', '📥', w.inbox, { href: '#/inbox', 'aria-current': on === 'inbox' ? 'page' : null });
  if (book.waiting) inbox.append(el('span', { class: 'how-many-wait', text: String(book.waiting) }));
  const low = [
    ...(open ? behind.map(folder) : []),
    book.waiting || (tucked && open) ? inbox : null,
    open ? tab('settings', '🗑️', w.places.trash, { href: '#/trash', 'aria-current': on === 'trash' ? 'page' : null }) : null,
    open ? settings : null,
    all,
  ].filter(Boolean);
  low[0].classList.add('low');
  $('#dividers').setAttribute('aria-label', w.dividers);
  // The notes are read and written in Obsidian: only the Settings are here.
  if (inObsidian()) return $('#dividers').replaceChildren(settings);
  $('#dividers').replaceChildren(...shown.filter((d) => !d.more).map(folder), ...low);
}

/** Puts a page in place: its colour, its divider, its content. */
function turnTo(on, cls, ...content) {
  screens.hidden = true;
  page.hidden = false;
  page.className = `paper ${cls}`;
  page.replaceChildren(...content.flat().filter(Boolean));
  tabs(on);
  // Every page with covers or cards can be a list too, and stays as it was left.
  const top = on.startsWith('in:') && page.querySelector('.shelf, .projects, .person-cards, .made, .sheets, .cards-here') && !page.querySelector('.show-as') && page.querySelector('.top > h1');
  if (top) top.parentNode.after(el('div', { class: 'view-as' }, cardsOrList(on.slice(3), page)));
}

/** The two icons: as cards or as a list. `chosen` is told which; `now()` says how it is. */
function chooseAs(now, chosen, ways = ['cards', 'list']) {
  const names = { cards: w.cards, list: w.kinds.list, groups: w.groups, columns: w.columns };
  const draw = () => {
    for (const b of choose.children) b.setAttribute('aria-pressed', String(b.value === now()));
  };
  const choose = el('div', { class: 'choices show-as', role: 'group', 'aria-label': w.showAs }, ways.map((as) =>
    el('button', { type: 'button', class: 'button', value: as, title: names[as], 'aria-label': names[as], on: { click: () => {
      chosen(as);
      draw();
    } } })));
  draw();
  return choose;
}
/** For a page, or a part of one, whose covers and cards the style turns into lines. */
function cardsOrList(name, box) {
  const now = () => (book.lists.includes(name) ? 'list' : 'cards');
  const draw = () => box.classList.toggle('as-list', now() === 'list');
  draw();
  return chooseAs(now, (going) => {
    book.lists = [...book.lists.filter((p) => p !== name), ...(going === 'list' ? [name] : [])];
    draw();
    // When it can't be kept, it's still as chosen until the window closes.
    ask('/api/notebook/going', { page: name, going }).catch(() => {});
  });
}
const failed = (e) => {
  console.error(e); // a mistake in the page says the same as no answer: this tells them apart
  return el('p', { class: 'soft', text: e instanceof TypeError ? w.failed : e.message });
};

const row = (n, extra = {}) => el('li', {}, el('a', { class: 'row', href: to.note(n.note) },
  extra.before ?? null,
  extra.swatch ? el('span', { class: `swatch ${colour(n.folder)}` }) : null,
  el('span', { class: 'name' }, n.name, n.around ? el('span', { class: 'around', text: `…${n.around}…` }) : extra.under ? el('span', { class: 'around', text: extra.under }) : null),
  el('span', { class: 'when', text: extra.when ?? when(n.changed) })));

/** Keeps an image next to a note, and gives what its link says. */
async function keepImage(note, file) {
  if (!/^image\//.test(file.type)) throw new Error(w.onlyImages);
  if (file.size > 50_000_000) throw new Error(w.imageTooBig);
  // What is pasted has no name of its own.
  const name = file.name === 'image.png' ? '' : file.name;
  const res = await fetch(`/api/notebook/add-image?note=${encodeURIComponent(note)}&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
  const got = await res.json().catch(() => ({ error: w.expired }));
  if (!res.ok) throw new Error(w[got.error] ?? got.error);
  return got.image;
}

/** The images shown in a text; what sounds or moves, which Obsidian plays there; and what has a file's ending. */
const DRAWN = /^image\/(png|jpeg|gif|webp|avif)$/;
const PLAYS = /\.(mp3|m4a|wav|ogg|oga|opus|flac|mp4|m4v|mov|mkv|webm|3gp)$/i;
const FILE = /\.(?=\w*[a-z])[a-z\d]{2,12}$/i;

/** Keeps any file next to a note, and gives its link: an image is shown in the text, another is a name to click. */
async function keepFile(note, file) {
  if (DRAWN.test(file.type)) return `![[${await keepImage(note, file)}]]`;
  if (file.size > 300_000_000) throw new Error(w.fileTooBig);
  const res = await fetch(`/api/notebook/add-file?note=${encodeURIComponent(note)}&name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  const got = await res.json().catch(() => ({ error: w.expired }));
  if (!res.ok) throw new Error(w[got.error] ?? got.error);
  return `${PLAYS.test(got.file) ? '!' : ''}[[${got.file}]]`;
}

/** Where a note is written. A link in it opens its note here, and a web address in the browser. `mine` is null for a note that stays when the page turns. */
const writing = (label, note, says, mine) => new NoteBox({ label, task: w.toDo, mark: w.marked, pictures: {
  from: note, none: (name) => w.noImage(name), src: (name) => `/api/notebook/note-image?note=${encodeURIComponent(note)}&name=${encodeURIComponent(name)}`,
}, keep: async (file, first) => {
  // One that couldn't be kept is still said while the others go in.
  if (first) says.textContent = '';
  try {
    return await keepFile(note, file);
  } catch (e) {
    says.textContent = [says.textContent, `${file.name}: ${e instanceof TypeError ? w.failed : e.message}`].filter(Boolean).join(' ');
    says.scrollIntoView({ block: 'nearest' });
    return null;
  }
}, open: async (link) => {
  says.textContent = '';
  if (link.url) return void window.open(link.url, '_blank', 'noopener');
  try {
    const pdf = /^(.*\.pdf)(?:#(.*))?$/i.exec(link.note);
    if (pdf) {
      const { book: there } = await ask(`/api/notebook/find-book?name=${encodeURIComponent(pdf[1])}`);
      if (mine !== null && mine !== turn) return;
      const at = /page=(\d+)/.exec(pdf[2] ?? '')?.[1];
      if (there && roomBeside.matches) openBeside(there, at, topOf(note));
      else if (there) location.hash = to.book(there, at);
      else says.textContent = w.noBook(pdf[1]);
      return;
    }
    const [found] = await ask('/api/notebook/links', { note, text: `[[${link.note}]]` });
    if (mine !== null && mine !== turn) return;
    if (found?.locked) el('a', { href: obsidian(found.file) }).click();
    else if (found && closed(found.note)) says.textContent = w.phoneOwn;
    else if (found) location.hash = to.note(found.note);
    else if (FILE.test(link.note.replace(/#.*$/, ''))) {
      const { opens } = await ask('/api/notebook/open-file', { note, name: link.note });
      if (!opens && (mine === null || mine === turn)) says.textContent = w.inItsFolder;
    } else says.textContent = w.noNote(link.note);
  } catch (e) {
    says.textContent = e instanceof TypeError ? w.failed : e.message;
  }
} });

/** Asks for files from the computer, for a text: images only, or any. */
function askFiles(body, accept) {
  const file = el('input', { type: 'file', ...(accept ? { accept } : {}), multiple: true, on: { change: () => body.files([...file.files]) } });
  file.click();
}

const askImages = (body) => askFiles(body, 'image/png,image/jpeg,image/gif,image/webp,image/avif');

/** Writes the time where the cursor is; Ctrl+; does it too. */
const addTime = async (body, note) => body.write((await ask(`/api/notebook/stamp?note=${encodeURIComponent(note)}`)).text);
/** An editor whose Ctrl+; writes the time. */
function timed(body, note, says) {
  body.addEventListener('stamp', (e) => {
    e.preventDefault();
    addTime(body, note).catch((err) => { says.textContent = err instanceof TypeError ? w.failed : err.message; });
  });
  return body;
}

/** A button with a list under it: `items()` gives [{ text, run, href, deep, on }] each time it opens. */
function dropDown(name, attrs, items) {
  const list = el('ul', { class: 'drop', hidden: true });
  const close = (back) => {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (back) button.focus({ preventScroll: true });
  };
  const button = el('button', { type: 'button', class: 'button small', text: name, 'aria-expanded': 'false', ...attrs, on: { click: () => {
    if (!list.hidden) return close();
    list.replaceChildren(...items().map((x) => el('li', {}, x.says ? el('p', { text: x.says }) : x.href ? el('a', { href: x.href, text: x.text }) : el('button', { type: 'button', text: x.text, class: x.deep ? `deep${Math.min(x.deep, 4)}` : null, ...(x.on === undefined ? {} : { 'aria-pressed': String(x.on) }), on: { click: () => {
      close(true);
      x.run();
    } } }))));
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    list.querySelector('a, button')?.focus({ preventScroll: true });
  } } });
  const dom = el('div', { class: 'dropping', on: {
    focusout: (e) => !list.hidden && e.relatedTarget && !dom.contains(e.relatedTarget) && close(),
    keydown: (e) => {
      if (list.hidden) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        return close(true);
      }
      const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!way) return;
      e.preventDefault();
      const all = [...list.querySelectorAll('a, button')];
      all[(all.indexOf(document.activeElement) + way + all.length) % all.length].focus();
    },
  } }, button, list);
  dom.close = close;
  return dom;
}
addEventListener('pointerdown', (e) => {
  for (const d of document.querySelectorAll('.dropping')) if (!d.contains(e.target)) d.close();
});

/** The year each heatmap shows, by its property: drawing it again doesn't take it back. */
const heatYears = new Map();
/** A heatmap: a square for each day of a year, stronger the more there was, which opens its day. */
function heatmap(heat) {
  const thisYear = Number(heat.today.slice(0, 4));
  const firstYear = Math.min(thisYear, Number(heat.days[0]?.date.slice(0, 4) ?? thisYear));
  const number = (n) => n.toLocaleString(locale(), { maximumFractionDigits: 1 });
  const said = (d) => `${localDay(d.date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })} · ${d.value === undefined ? w.nothingThere : d.value === true ? `✓ ${heat.name}` : typeof d.value === 'number' ? `${heat.name}: ${number(d.value)}` : d.value}`;
  const byDate = new Map(heat.days.map((d) => [d.date, d]));
  const title = el('strong', { 'aria-live': 'polite' });
  const count = el('span', { class: 'soft' });
  const says = el('div', { class: 'heat-says soft', 'aria-hidden': 'true' });
  const room = el('div', { class: 'heat-room' });
  const draw = (year) => {
    heatYears.set(heat.property, year);
    title.textContent = String(year);
    before.disabled = year <= firstYear;
    after.disabled = year >= thisYear;
    const done = heat.days.filter((d) => d.done && d.date.startsWith(`${year}-`)).length;
    count.textContent = [w.daysCounted(done), year === thisYear && heat.streak > 0 && `🔥 ${heat.streak}`].filter(Boolean).join(' · ');
    count.title = year === thisYear && heat.streak > 0 ? w.inARow(heat.streak, heat.weeks) : '';
    // A column for each week, from Monday; the first and the last are cut by the year.
    const lead = (new Date(year, 0, 1).getDay() + 6) % 7;
    const grid = el('div', { class: 'heat-grid', role: 'group', 'aria-label': `${heat.name} ${year}` });
    const column = (n) => Math.floor((n + lead) / 7) + 1;
    for (let m = 0; m < 12; m++) {
      const at = Math.round((new Date(year, m, 1, 12) - new Date(year, 0, 1, 12)) / 86_400_000);
      const name = el('span', { class: 'heat-month soft', text: new Date(year, m, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', '') });
      name.style.setProperty('grid-column', `${column(at + 6)} / span 4`);
      grid.append(name);
    }
    let last = null;
    for (let n = 0; ; n++) {
      const day = new Date(year, 0, 1 + n, 12);
      if (day.getFullYear() !== year) break;
      const date = dayOf(day);
      const d = byDate.get(date);
      const cell = d ? el('a', { class: `heat-day s${d.shade}`, href: to.note(d.note), tabindex: '-1', 'aria-label': said(d), 'data-date': date }) : el('span', { class: `heat-day${date > heat.today ? ' to-come' : ''}` });
      if (date === heat.today) cell.classList.add('is-today');
      cell.style.setProperty('grid-area', `${((n + lead) % 7) + 2} / ${column(n)}`);
      if (d) last = cell;
      grid.append(cell);
    }
    // One stop for Tab; the arrows go from day to day, and from week to week.
    last?.setAttribute('tabindex', '0');
    grid.addEventListener('keydown', (e) => {
      const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
      const from = e.target.dataset?.date;
      if (!by || !from) return;
      e.preventDefault();
      const all = [...grid.querySelectorAll('a')];
      const goal = localDay(from);
      goal.setDate(goal.getDate() + by);
      const next = by > 0 ? all.find((a) => a.dataset.date >= dayOf(goal)) : all.findLast((a) => a.dataset.date <= dayOf(goal));
      if (!next) return;
      e.target.setAttribute('tabindex', '-1');
      next.setAttribute('tabindex', '0');
      next.focus();
    });
    const tell = (e) => { says.textContent = e.target.ariaLabel && e.target.dataset?.date ? e.target.ariaLabel : ''; };
    for (const type of ['pointerover', 'focusin']) grid.addEventListener(type, tell);
    for (const type of ['pointerleave', 'focusout']) grid.addEventListener(type, () => { says.textContent = ''; });
    room.replaceChildren(grid);
    // Where there's no room for the whole year, the latest days are the ones in sight.
    requestAnimationFrame(() => {
      const end = grid.querySelector('.is-today') ?? last;
      if (end) room.scrollLeft = end.offsetLeft - room.clientWidth + 40;
    });
  };
  const arrow = (text, label, by) => el('button', { type: 'button', class: 'plain heat-arrow', 'aria-label': label, title: label, text, on: { click: () => draw(heatYears.get(heat.property) + by) } });
  const before = arrow('‹', w.yearBefore, -1);
  const after = arrow('›', w.yearAfter, 1);
  const box = (shade, text) => el('span', { class: 'heat-key' }, el('span', { class: `heat-day s${shade}` }), text);
  const key = heat.marks ? [box(1, `< ${number(heat.marks[0])}`), ...heat.marks.map((m, i) => box(1 + Math.round((3 * (i + 1)) / heat.marks.length), `${number(m)}+`))]
    : heat.amount ? [el('span', { class: 'heat-key' }, w.less, [1, 2, 3, 4].map((s) => el('span', { class: `heat-day s${s}` })), w.more2)] : [];
  draw(Math.min(thisYear, Math.max(firstYear, heatYears.get(heat.property) ?? thisYear)));
  return el('div', { class: 'heatmap' }, el('div', { class: 'heat-top' }, before, title, after, count), room, el('div', { class: 'heat-foot soft' }, says, el('div', { class: 'heat-keys' }, key)));
}

/** A list of titles, in place of its code in the media hub: a table, in parts when it's by type. */
function titlesDrawn({ columns, groups }) {
  if (!groups.length) return el('span', { class: 'worked-days' }, el('span', { class: 'soft', text: w.emptyList }));
  const part = (p) => {
    const text = p.date ? shortDay(localDay(p.date)) : p.text;
    return p.note ? el('a', { href: to.note(p.note), text }) : p.url ? el('a', { href: p.url, target: '_blank', rel: 'noreferrer', text }) : text;
  };
  return el('div', { class: 'wide-table titles' }, el('table', { class: 'plain-table' },
    el('thead', {}, el('tr', {}, columns.map((c) => el('th', { scope: 'col', text: c })))),
    groups.map((g) => el('tbody', {}, g.name ? el('tr', {}, el('th', { scope: 'rowgroup', colspan: columns.length, text: g.name })) : null,
      g.rows.map((r) => el('tr', {}, r.map((parts) => el('td', {}, parts.flatMap((p, i) => [i ? ', ' : '', part(p)])))))))));
}

/** The days of a list, in place of its code in a note: a label for each, by month, with who was there. */
function daysDrawn(list) {
  if (list.heat) return heatmap(list.heat);
  if (list.table) return titlesDrawn(list.table);
  if (!list.days.length) return el('span', { class: 'worked-days' }, el('span', { class: 'soft', text: w.noDaysYet }));
  const months = Map.groupBy(list.days, (d) => d.date.slice(0, 7));
  return el('span', { class: 'worked-days' }, [...months.values()].map((days) => el('span', { class: 'worked-month' },
    el('span', { class: 'soft', text: localDay(days[0].date).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) }),
    el('span', { class: 'worked-each' }, days.map((d) => {
      const day = localDay(d.date);
      return el('span', {},
        el('a', { class: 'worked-day', href: to.note(d.note), title: day.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), text: day.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) }),
        d.with.length ? el('span', { class: 'soft worked-with', title: list.withWhom }, d.with.flatMap((p, i) => [i ? ', ' : '', el('a', { href: to.note(p.note), text: p.name })])) : null);
    })))));
}

// A file let go outside the text would open in place of the notebook.
for (const type of ['dragover', 'drop']) addEventListener(type, (e) => {
  if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files') || e.target.closest?.('input[type="file"]')) return;
  e.preventDefault();
  if (!e.target.closest?.('.write')) e.dataTransfer.dropEffect = 'none';
});

// --- Pages -------------------------------------------------------------------------------------------------

/** A divider's title, with a button that asks for a new note's name. */
function folderTop(folder, ...tools) {
  const typed = divider(folder).kind === 'projects' && !book.readOnly ? typePick(folder) : null;
  const titled = divider(folder).kind === 'shelf' && !book.readOnly ? titlePick() : null;
  const says = el('p', { class: 'status bad', role: 'status' });
  const name = el('input', { type: 'text', 'aria-label': w.noteName, placeholder: w.noteName, maxlength: 80 });
  const form = el('form', { class: 'inline', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    try {
      location.hash = to.note((await ask('/api/notebook/new', { folder, title: name.value, ...(typed?.value ? { type: typed.value } : {}), ...(titled && titled.value !== PLAIN ? { kind: titled.value } : {}) })).note);
    } catch (err) {
      says.textContent = err.message;
    }
  } } }, name, typed, titled, el('button', { class: 'button main', text: w.create }));
  const start = el('button', { type: 'button', class: 'button main', text: w.newNote, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    start.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) name.focus();
  } } });
  return [el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), ...tools, book.readOnly ? null : start), ...(book.readOnly ? [] : [form]), says];
}

/** On a shelf, a new note that isn't a title: its hub, or a list. */
const PLAIN = 'note';
/** What a new title on a shelf is: it has to be said, as only a note with a type is among the covers. */
const titlePick = () => el('select', { 'aria-label': w.titleKind, required: true }, el('option', { value: '', text: w.titleKind }),
  Object.entries(w.oneMedia).map(([k, text]) => el('option', { value: k, text: `${ICONS[k]} ${text}` })), el('option', { value: PLAIN, text: w.justNote }));

/** The kinds a new project can be, and the way to one more. */
function typePick(folder) {
  const pick = el('select', { 'aria-label': w.projectType });
  let shapes = [];
  let was = '';
  const draw = (types, now = '') => {
    pick.replaceChildren(el('option', { value: '', text: w.noType }), ...types.map((t) => el('option', { value: t.name, text: t.name })), el('option', { value: '+', 'data-add': 'yes', text: w.addTypeHere }));
    pick.value = was = now;
  };
  const read = async (now) => {
    const got = await ask(`/api/notebook/project-types?folder=${encodeURIComponent(folder)}`);
    shapes = got.shapes;
    draw(got.types, now);
  };
  draw([]);
  void read('').catch(() => {});
  pick.addEventListener('change', async () => {
    if (!pick.selectedOptions[0]?.dataset.add) return void (was = pick.value);
    pick.value = was;
    if (!shapes.length) await read(was).catch(() => {});
    typeDialog(folder, shapes, (type) => read(type.name).then(() => pick.focus()));
  });
  return pick;
}

/** Asks for another kind of project: its name, and what its notes are like. `done(type)` when it's made. */
function typeDialog(folder, shapes, done) {
  const says = el('p', { class: 'status bad', role: 'alert' });
  const name = el('input', { type: 'text', maxlength: 40, autocomplete: 'off', required: true });
  const has = el('div', { class: 'shape', 'aria-live': 'polite' });
  let shape = null;
  // The name follows the shape until another is written.
  let own = false;
  name.addEventListener('input', () => { own = Boolean(name.value); });
  const chips = (label, all) => (all.length ? [el('p', { class: 'soft small', text: label }), el('ul', { class: 'chips' }, all.map((x) => el('li', { text: x })))] : []);
  const picks = shapes.map((s) => el('button', { type: 'button', class: 'button small', 'aria-pressed': 'false', text: s.name, on: { click: () => choose(s) } }));
  const choose = (s) => {
    shape = s;
    for (const [i, b] of picks.entries()) b.setAttribute('aria-pressed', String(shapes[i] === s));
    if (!own) name.value = s.id === 'simple' ? '' : s.name;
    has.replaceChildren(...chips(w.shapeFields, s.fields), ...chips(w.leftOff, s.leftOff), ...chips(w.shapeParts, s.parts));
  };
  const go = el('button', { class: 'button main', text: w.addDivider });
  const submit = async (e) => {
    e.preventDefault();
    if (go.disabled || !shape) return;
    go.disabled = true;
    try {
      const made = await ask('/api/notebook/add-project-type', { folder, name: name.value, shape: shape.id });
      box.close();
      await done(made);
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
      go.disabled = false;
    }
  };
  const box = el('dialog', { class: 'sure place-note add-type', 'aria-label': w.addType, on: { close: () => box.remove() } }, el('h2', { text: w.addType }),
    el('form', { on: { submit } }, el('label', {}, w.typeName, name),
      el('p', { class: 'soft', id: 'shapes-said', text: w.shapeOf }), el('div', { class: 'choices', role: 'group', 'aria-labelledby': 'shapes-said' }, picks), has,
      el('p', { class: 'soft', text: w.typeText }), says, el('div', { class: 'choices' }, go, el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } }))));
  page.append(box); // where the notebook's own look is
  if (shapes.length) choose(shapes[0]);
  box.showModal();
  name.select();
}

/** What a section's notes can be found by; a list is never kept from showing by it. */
const filtersOf = (folder) => ask(`/api/notebook/filters?folder=${encodeURIComponent(folder)}`).catch(() => ({ fields: [], values: {}, chosen: { by: {}, sort: '' } }));
/** How many of them are in sight; the others wait behind a button. */
const FILTERS = 3;

/**
 * Above a list: its fields to choose by, and the order. `changed()` when another was chosen; `see(notes)` gives the ones
 * left. What is chosen stays for the next time. `find`: a field to look for words with, on the same line.
 */
function filterBar(folder, { fields, values, chosen, base, takesBase }, changed, usual = w.latest, find = null) {
  const now = { by: { ...chosen.by }, sort: chosen.sort };
  const asked = fields.filter((f) => asksOf(f).length);
  const ordered = fields.filter((f) => f.kind === 'stars' || f.kind === 'date');
  const said = (f, v) => (f.kind === 'stars' ? w.starsUp(Number(v)) : f.kind === 'check' ? `${titled(f)}: ${v === 'true' ? w.yes : w.no}` : v);
  const named = (f) => fieldSaid(f.name, w);
  const titled = (f) => named(f).replace(/^./u, (c) => c.toUpperCase());
  const valid = (f) => asksOf(f).includes(now.by[f.name]);
  const choose = () => {
    draw();
    changed();
    ask('/api/notebook/filters', { folder, ...now }).catch(() => {});
  };
  const picks = asked.map((f) => el('select', { 'aria-label': named(f), value: '', on: { change: (e) => {
    if (e.target.value) now.by[f.name] = e.target.value;
    else delete now.by[f.name];
    choose();
  } } }, el('option', { value: '', text: `${titled(f)}: ${w.anyOf}` }), asksOf(f).map((v) => el('option', { value: v, text: said(f, v) }))));
  const sort = el('select', { 'aria-label': w.order, on: { change: () => {
    now.sort = sort.value;
    choose();
  } } }, [['', usual], ['name', w.byName], ...ordered.map((f) => [`by:${f.name}`, w.orderBy(named(f), f.kind)])].map(([v, text]) => el('option', { value: v, text: `${w.order}: ${text}` })));
  const rest = picks.slice(FILTERS);
  const more = el('button', { type: 'button', class: 'plain', text: w.moreFilters, hidden: !rest.length || asked.slice(FILTERS).some(valid), on: { click: () => {
    more.hidden = true;
    for (const p of rest) p.hidden = false;
    rest[0].focus();
  } } });
  const clear = el('button', { type: 'button', class: 'plain', text: w.clearFilters, on: { click: () => {
    now.by = {};
    choose();
    (picks[0] ?? sort).focus();
  } } });
  const count = el('p', { class: 'soft count', role: 'status' });
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const inObs = () => (base ? el('a', { class: 'plain', href: obsidian(base), text: w.openBase }) : el('button', { type: 'button', class: 'plain', text: w.makeBase, title: w.baseText, on: { click: async (e) => {
    e.target.disabled = true;
    try {
      base = (await ask('/api/notebook/base', { folder })).base;
      const link = inObs();
      own.replaceWith(link);
      own = link;
      link.focus();
      count.textContent = w.baseMade(base.split('/').at(-1));
    } catch (err) {
      wrong.textContent = err instanceof TypeError ? w.failed : err.message;
      e.target.disabled = false;
    }
  } } }));
  let own = takesBase && (base || !book.readOnly) ? inObs() : null;
  const draw = () => {
    for (const [i, f] of asked.entries()) {
      picks[i].value = valid(f) ? now.by[f.name] : '';
      picks[i].classList.toggle('on', valid(f));
    }
    sort.value = now.sort;
    if (sort.selectedIndex < 0) sort.value = '';
    clear.hidden = !asked.some(valid);
  };
  for (const p of rest) p.hidden = !more.hidden;
  draw();
  return {
    dom: find ? el('div', { class: 'filters' }, el('div', { class: 'one-line' }, find, picks, sort), clear, count, wrong)
      : fields.length ? el('div', { class: 'filters' }, picks, more, clear, sort, own, count, wrong) : null,
    on: () => asked.some(valid),
    see: (notes) => left(notes, { fields, values }, now),
    count: (n, looking = asked.some(valid)) => { count.textContent = looking ? w.notesLeft(n) : ''; },
  };
}
/** The chapters with only the notes left. */
const chaptersLeft = (list, bar) => {
  const some = list.map((ch) => ({ ...ch, notes: bar.see(ch.notes) })).filter((ch) => ch.notes.length);
  bar.count(some.reduce((n, ch) => n + ch.notes.length, 0));
  return some;
};

function chapter(ch) {
  const ul = el('ul', { class: 'list' }, ch.notes.slice(0, SHOWN).map((n) => row(n)));
  const all = ch.notes.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(ch.notes.length), on: { click: () => {
    ul.replaceChildren(...ch.notes.map((n) => row(n)));
    all.remove();
  } } }) : null;
  return el('section', {}, ch.name ? el('h2', { text: ch.name }) : el('div', { class: 'inline' }), ul, all);
}

async function showFolder(folder, mine) {
  const kind = divider(folder)?.kind;
  if (kind === 'calendar') return showCalendar(folder, mine);
  if (kind === 'shelf') return showShelf(folder, mine);
  if (kind === 'projects') return showProjects(folder, mine);
  if (kind === 'issues') return showIssues(folder, mine);
  if (kind === 'sheets') return showSheets(folder, mine);
  if (kind === 'tasks') return showTasks(folder, mine);
  if (kind === 'area') return showArea(folder, mine);
  if (kind === 'systems') return showSystems(folder, mine);
  if (kind === 'crafts') return showCrafts(folder, mine);
  if (kind === 'health') return showHealth(folder, mine);
  if (kind === 'people') return showPeople(folder, mine);
  if (kind === 'spirit') return showSpirit(folder, mine);
  if (kind === 'misc') return showMisc(folder, mine);
  if (kind === 'recipes') return showRecipes(folder, mine);
  const [list, got] = await Promise.all([ask(`/api/notebook/divider?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const body = el('div', {});
  const draw = () => body.replaceChildren(...chaptersLeft(list, bar).map(chapter));
  const bar = filterBar(folder, got, draw);
  draw();
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), bar.dom, list.length ? body : el('p', { class: 'soft', text: w.empty }));
}

/** The month each calendar was left on: coming back from a note finds it again. */
const months = new Map();
const two = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

async function showCalendar(folder, mine) {
  const thisMonth = dayOf(new Date()).slice(0, 7);
  const title = el('h2', { 'aria-live': 'polite' });
  const grid = el('div', {});
  const under = el('div', {});
  const rest = el('div', {});
  let asked = 0;
  const show = async (month) => {
    const now = ++asked;
    const m = await ask(`/api/notebook/month?folder=${encodeURIComponent(folder)}&month=${month}`);
    if (mine !== turn || now !== asked) return false;
    months.set(folder, month);
    title.textContent = localDay(`${month}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
    back.disabled = month === thisMonth;
    grid.replaceChildren(monthGrid(month, m.days, (date) => under.replaceChildren(emptyDay(date))));
    under.replaceChildren();
    // Said again as a list, for a window too narrow for words in the days (notebook.css shows one or the other).
    const notes = m.days.flatMap((d) => [...(d.note ? [{ note: d.note, name: longDay(d.date), around: '', when: d.text }] : []), ...d.others.map((o) => ({ ...o, when: shortDay(localDay(d.date)) }))]);
    rest.replaceChildren(el('ul', { class: 'list days' }, notes.map((n) => row(n, { when: n.when ?? '' }))),
      ...(m.undated.length ? [el('h2', { text: w.otherNotes }), ...m.undated.map(chapter)] : []));
    return true;
  };
  const go = (by) => () => {
    const [y, mo] = months.get(folder).split('-').map(Number);
    show(dayOf(new Date(y, mo - 1 + by, 1)).slice(0, 7)).catch((e) => under.replaceChildren(failed(e)));
  };
  const arrow = (text, label, by) => el('button', { type: 'button', class: 'button arrow', 'aria-label': label, title: label, text, on: { click: go(by) } });
  const back = el('button', { type: 'button', class: 'button', text: w.thisMonth, on: { click: () => show(thisMonth).catch((e) => under.replaceChildren(failed(e))) } });
  if (!(await show(months.get(folder) ?? thisMonth))) return;
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), topOf(book.today) === folder ? habitsLink('p') : null, el('div', { class: 'month' }, arrow('‹', w.monthBefore, -1), title, arrow('›', w.monthAfter, 1), back), grid, under, rest);
}

const longDay = (date) => localDay(date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(date.startsWith(dayOf(new Date()).slice(0, 4)) ? {} : { year: 'numeric' }) }).replace(/^./, (c) => c.toUpperCase());

/** A month, Monday first. A day with a note opens it; one without says so, and offers to make it. */
function monthGrid(month, days, pickEmpty) {
  const [y, m] = month.split('-').map(Number);
  const known = new Map(days.map((d) => [d.date, d]));
  const today = dayOf(new Date());
  // 1 January 2024 was a Monday.
  const heads = [1, 2, 3, 4, 5, 6, 7].map((d) => new Date(2024, 0, d));
  const cell = (n) => {
    const d = new Date(y, m - 1, n);
    if (d.getMonth() !== m - 1) return el('td', { class: 'out' });
    const date = dayOf(d);
    const { note, text, said = text, others = [] } = known.get(date) ?? {};
    const inside = [el('span', { class: 'number', text: String(n) }), text ? el('span', { class: 'words', text }) : null];
    const label = `${longDay(date)}${said ? `: ${said}` : ''}`;
    return el('td', { class: [note ? 'has' : '', others.length ? 'more-notes' : '', date === today ? 'today' : ''].join(' ').trim(), 'aria-current': date === today ? 'date' : null },
      note ? el('a', { class: 'day', href: to.note(note), 'aria-label': label, title: said || null }, inside)
        : el('button', { type: 'button', class: 'day', 'aria-label': `${label}, ${w.noNoteYet}`, on: { click: () => pickEmpty(date) } }, inside),
      others.map((o) => el('a', { class: 'other', href: to.note(o.note), text: o.name.replace(date, '').replace(/^[\s._-]+|[\s._-]+$/g, '') || o.name, title: o.name })));
  };
  const first = 2 - (new Date(y, m - 1, 1).getDay() || 7);
  const weeks = [];
  for (let n = first; new Date(y, m - 1, Math.max(n, 1)).getMonth() === m - 1; n += 7) weeks.push(el('tr', {}, [0, 1, 2, 3, 4, 5, 6].map((i) => cell(n + i))));
  return el('table', { class: 'calendar' },
    el('thead', {}, el('tr', {}, heads.map((d) => el('th', { scope: 'col', abbr: d.toLocaleDateString(locale(), { weekday: 'long' }), text: d.toLocaleDateString(locale(), { weekday: 'long' }).slice(0, 3) })))),
    el('tbody', {}, weeks));
}

function emptyDay(date) {
  const says = el('span', { class: 'status bad', role: 'status' });
  return el('div', { class: 'empty-day' }, el('span', { role: 'status', text: `${longDay(date)}: ${w.noNoteYet}.` }),
    book.readOnly ? null : el('button', { type: 'button', class: 'button', text: w.makeDay, on: { click: async () => {
      try {
        location.hash = to.note((await ask('/api/notebook/day', { date })).note);
      } catch (e) {
        says.textContent = e instanceof TypeError ? w.failed : e.message;
      }
    } } }), says);
}

const ICONS = { book: '📖', film: '🎬', series: '📺', game: '🎮', ttrpg: '🎲', liveplay: '🎭', music: '🎵', podcast: '🎙️', artist: '🎤', project: '🧶', other: '✨' };
/** The sign of a title or, for a project, of the section it's in. */
const iconOf = (i) => (i.kind === 'project' && i.note && divider(topOf(i.note))?.icon) || ICONS[i.kind];
const ON_SHELF = 24;
/** The tab each shelf was left on: a kind, or none for what was used lately. */
const shown = new Map();
/** A word to look for, whatever its accents and capitals. */
const plainly = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The day a title was last used, in the last week. */
function usedOn(i) {
  const [y, m, d] = i.used.split('-').map(Number);
  const now = new Date();
  const ago = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 86_400_000);
  const done = i.shelf === 'done' && i.day === i.used;
  // A long day's name doesn't fit beside "Finished" under a cover.
  const day = ago === 0 ? w.today : ago === 1 ? w.yesterday : new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: done ? 'short' : 'long' });
  return done ? w.finishedThen(day) : day.replace(/^./u, (c) => c.toUpperCase());
}

/** The names of a page's tabs on a line. `all`: each one's key and name; `panel`: what they show; `go`: called with the one chosen. */
function tabLine(says, panel, all, go) {
  const tab = ([key, text]) => el('button', { type: 'button', role: 'tab', id: `${panel.id}-${key || 'first'}`, 'aria-controls': panel.id, 'data-key': key, text, on: { click: () => go(key) } });
  const dom = el('div', { class: 'title-tabs', role: 'tablist', 'aria-label': says, hidden: !all.length, on: { keydown: (e) => {
    const list = [...dom.children];
    const at = list.indexOf(e.target);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const next = list[(to + list.length) % list.length];
    go(next.dataset.key);
    next.focus();
  } } }, all.map(tab));
  const show = (key) => {
    for (const b of dom.children) {
      const on = b.dataset.key === key;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) panel.setAttribute('aria-labelledby', b.id);
    }
  };
  return { dom, show };
}

async function showShelf(folder, mine) {
  const [s, got] = await Promise.all([ask(`/api/notebook/shelf?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const all = s.shelves.flatMap(({ shelf, items }) => items.map((i) => ({ ...i, shelf })));
  const kinds = Object.keys(ICONS).filter((k) => all.some((i) => i.kind === k));
  if (!kinds.includes(shown.get(folder))) shown.delete(folder);
  const body = el('div', { id: 'titles', role: 'tabpanel', class: all.length ? 'cards-here' : null });
  const find = el('input', { type: 'search', maxlength: 100, autocomplete: 'off', on: { input: () => draw() } });
  const covers = (some, says) => {
    const ul = el('ul', { class: 'shelf' }, some.slice(0, ON_SHELF).map((i) => onShelf(i, i.shelf, says)));
    const rest = some.length > ON_SHELF ? el('button', { type: 'button', class: 'plain', text: w.showAll(some.length), on: { click: () => {
      ul.append(...some.slice(ON_SHELF).map((i) => onShelf(i, i.shelf, says)));
      rest.remove();
      ul.children[ON_SHELF].querySelector('a').focus();
    } } }) : null;
    return [ul, rest];
  };
  const many = (n) => el('span', { class: 'soft', text: ` ${n}` });
  const part = (name, some, says) => (some.length ? [el('section', {}, el('h2', {}, name, many(some.length)), covers(some, says))] : []);
  const draw = () => {
    const only = shown.get(folder);
    const words = plainly(find.value).split(/\s+/).filter(Boolean);
    const looking = words.length > 0 || bar.on();
    const fits = (i) => words.every((x) => plainly(`${i.name} ${i.creator ?? ''}`).includes(x));
    let count = 0;
    const left = (some) => {
      const its = bar.see(some.filter(fits));
      count += its.length;
      return its;
    };
    let parts;
    if (only) {
      // By how it stands: only what there is. What is looked for shows, also in a folded part.
      parts = s.shelves.flatMap(({ shelf }) => {
        const some = left(all.filter((i) => i.kind === only && i.shelf === shelf));
        if (looking || !some.length) return part(w.shelves[shelf], some);
        return [folding(`shelf:${only}:${shelf}`, [w.shelves[shelf], many(some.length)], 0, covers(some)).box];
      });
    } else if (looking) {
      parts = kinds.flatMap((k) => part(`${ICONS[k]} ${w.media[k]}`, left(all.filter((i) => i.kind === k))));
    } else {
      const lately = left(all.filter((i) => i.used).sort((a, b) => b.used.localeCompare(a.used) || a.name.localeCompare(b.name)));
      parts = lately.length ? part(w.lastDays, lately, usedOn) : [el('p', { class: 'soft', text: w.noneRecent })];
    }
    body.replaceChildren(...parts);
    bar.count(count, looking);
    find.placeholder = only ? w.findIn(w.media[only]) : w.findTitles;
    find.setAttribute('aria-label', find.placeholder);
    tabs.show(only ?? '');
  };
  const tabs = tabLine(w.whichKind, body, kinds.length ? [['', `🕒 ${w.recent}`], ...kinds.map((k) => [k, `${ICONS[k]} ${w.media[k]}`])] : [], (kind) => {
    if (kind) shown.set(folder, kind);
    else shown.delete(folder);
    draw();
  });
  const bar = filterBar(folder, got, () => draw(), w.usualOrder, kinds.length ? find : null);
  if (kinds.length) draw();
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), tabs.dom, bar.dom, body,
    kinds.length ? null : el('p', { class: 'soft', text: w.emptyShelf }),
    s.others.length ? [el('h2', { text: w.otherNotes }), ...s.others.map(chapter)] : null);
}

/** A note's picture; with none, or when it can't be had (no internet), what `instead` gives. */
function picture(cover, cls, instead) {
  if (!cover) return instead();
  const none = () => img.replaceWith(instead());
  const img = el('img', { class: cls, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', src: cover.url ?? `/api/notebook/image?image=${encodeURIComponent(cover.image)}`, on: { error: none, load: () => img.naturalWidth < 10 && none() } });
  return img;
}

/** `says`: what is said below it, in place of its stars, its day or whose it is. */
function onShelf(i, shelf, says) {
  const drawn = () => el('span', { class: 'cover drawn', 'aria-hidden': 'true' }, el('span', { text: i.name }), el('span', { class: 'icon', text: iconOf(i) }));
  const cover = picture(i.cover, 'cover', drawn);
  const day = says ? says(i) : i.day && (shelf === 'now' ? w.since(shortDay(localDay(i.day))) : shelf === 'done' || shelf === 'dropped' ? shortDay(localDay(i.day)) : '');
  // An album's name is without its artist: always said, on a line of its own.
  const whose = i.kind === 'music' && i.creator && ((i.rating && !says) || day) ? el('span', { class: 'whose', text: i.creator }) : null;
  return el('li', {}, el('a', { href: to.note(i.note), class: whose ? 'album' : null, title: [i.name, i.creator].filter(Boolean).join(', ') },
    el('span', { class: 'stand' }, cover),
    el('span', { class: 'title', text: i.name }),
    el('span', { class: 'soft by' }, whose,
      i.rating && !says ? el('span', { text: '★'.repeat(i.rating), 'aria-label': w.stars(i.rating), role: 'img' }) : day || i.creator || '')));
}

async function showProjects(folder, mine) {
  const body = el('div', {});
  const draw = async () => {
    const p = await ask(`/api/notebook/projects?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return false;
    body.replaceChildren(...boardLink(folder, p), ...p.groups.map((g) => {
      const ul = el('ul', { class: 'projects' }, g.items.slice(0, SHOWN).map((i) => project(i, g.state, change)));
      const all = g.items.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(g.items.length), on: { click: () => {
        ul.append(...g.items.slice(SHOWN).map((i) => project(i, g.state, change)));
        all.remove();
        ul.children[SHOWN].querySelector('a').focus();
      } } }) : null;
      return el('section', {}, el('h2', {}, g.state === 'other' ? g.status : w.states[g.state], el('span', { class: 'soft', text: ` ${g.items.length}` })), ul, all);
    }), ...(p.groups.length ? [] : [el('p', { class: 'soft', text: w.emptyProjects })]),
    ...(p.others.length ? [el('h2', { text: w.otherNotes }), ...p.others.map(chapter)] : []));
    return true;
  };
  /** Changes a project's note and shows it where it is now. */
  const change = async (url, note, sent) => {
    await ask(url, { note, ...sent });
    if (await draw()) [...body.querySelectorAll('.project')].find((x) => x.dataset.note === note)?.querySelector('a').focus();
  };
  if (await draw()) turnTo(`in:${folder}`, colour(folder), folderTop(folder), body);
}

/** The way to the projects' board in Obsidian, or to make it. */
/** Under an issue's note: a comment to send, in place of the part of the note that is for writing one in Obsidian. */
const NEW_COMMENT = 'linear-new';
function issueComment(note) {
  const says = el('p', { class: 'status', role: 'status' });
  const words = el('textarea', { rows: 3, 'aria-label': w.newComment, placeholder: w.newComment });
  const send = el('button', { class: 'button main', text: w.sendComment });
  let last = { said: '', id: '' };
  const dom = el('form', { class: 'inline adding issue-comment', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    const text = words.value.trim();
    if (send.disabled || !text) return void words.focus();
    send.disabled = true;
    says.className = 'status';
    says.textContent = '';
    // Sent again after an error, it's the same comment.
    if (last.said !== text) last = { said: text, id: crypto.randomUUID() };
    try {
      await ask('/api/notebook/linear-comment', { note, text, id: last.id });
      last = { said: '', id: '' };
      words.value = '';
      says.textContent = w.commentSent;
    } catch (err) {
      says.className = 'status bad';
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    send.disabled = false;
  } } }, words, send, says);
  return { dom, show: (text) => { dom.hidden = book.readOnly || !book.linear || !text.includes(`%% vault-sync:start linear-comments %%`); } };
}

/** The button and the fields of a new issue, on the issues' page. */
function issueForm(done) {
  const make = newIssue();
  const to = issueChoices();
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const title = el('input', { type: 'text', maxlength: 500, 'aria-label': w.whatIssue, placeholder: w.whatIssue, autocomplete: 'off' });
  const due = el('input', { type: 'date', 'aria-label': w.dueOn });
  const add = el('button', { class: 'button main', text: w.addIt });
  const say = (e) => { wrong.textContent = e instanceof TypeError ? w.failed : e.message; };
  const box = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (add.disabled) return;
    if (due.validity.badInput) return void due.reportValidity();
    add.disabled = true;
    wrong.textContent = '';
    try {
      await to.read();
      const made = await make({ title: title.value, due: due.value, ...to.chosen() });
      title.value = due.value = '';
      void done(made);
    } catch (err) {
      say(err);
    }
    add.disabled = false;
    title.focus();
  } } }, title, to.box, due, add, wrong);
  const start = el('button', { type: 'button', class: 'button main', text: w.newIssue, 'aria-expanded': 'false', on: { click: () => {
    box.hidden = !box.hidden;
    start.setAttribute('aria-expanded', String(!box.hidden));
    if (box.hidden) return;
    title.focus();
    to.read().catch(say);
  } } });
  return { start, box };
}

/**
 * Linear's issues, from their notes: in groups by state, in one list, or in columns to drag them between. A state changed
 * here is written in the issue's note, and goes to Linear from there.
 */
async function showIssues(folder, mine) {
  const body = el('div', {});
  const says = el('p', { class: 'status', role: 'status' });
  const now = () => (book.columns.includes(folder) ? 'columns' : book.lists.includes(folder) ? 'list' : 'groups');
  let p = null;
  let moving = false;
  /** `what`: its state, its day (due) or its priority. */
  const move = async (i, value, what = 'state', from = '.state') => {
    if (moving || (i[what] ?? '') === value) return;
    moving = true;
    says.className = 'status';
    says.textContent = '';
    const was = i[what];
    i[what] = value;
    draw();
    try {
      await ask('/api/notebook/issue-change', { note: i.note, what, value });
      says.textContent = w.issueMoved(i.issue, what === 'due' ? value ? longDay(value) : w.noDate : what === 'priority' ? w.priorities[value] : value);
    } catch (e) {
      i[what] = was;
      says.className = 'status bad';
      says.textContent = e instanceof TypeError ? w.failed : e.message;
      draw();
    }
    moving = false;
    [...body.querySelectorAll('[data-note]')].find((x) => x.dataset.note === i.note)?.querySelector(now() === 'columns' && what === 'state' ? '.title' : from)?.focus({ preventScroll: true });
  };
  /** Its day and its priority, under its words. */
  const more = (i) => {
    if (i.closed || book.readOnly) return i.due && !i.closed ? dayTag(i.due, daysTo(i.due) < 0) : null;
    return el('div', { class: 'more' }, priorityPick(i.title, i.priority ?? '', (v) => void move(i, v, 'priority', '.priority')), dayPick(i.title, i.due ?? '', (v) => void move(i, v, 'due', '.its-day')));
  };
  const issue = (i, as) => {
    // In columns, the column is its state: it's dragged to another.
    const pick = as === 'columns' ? null : el('select', { class: 'state', 'aria-label': w.statusOf(i.title), disabled: book.readOnly, on: { change: () => void move(i, pick.value) } },
      [...new Set([...i.states, i.state])].map((s) => el('option', { value: s, text: s })));
    if (pick) pick.value = i.state;
    const item = el('li', { class: 'issue', 'data-note': i.note, draggable: as === 'columns' && !book.readOnly ? 'true' : null },
      el('div', { class: 'what' }, el('a', { class: 'title', href: to.note(i.note), draggable: 'false', text: i.title }),
        el('span', { class: 'soft small', text: [i.issue, i.assignee].filter(Boolean).join(' · ') }), more(i)),
      pick, itsLink({ url: i.url, title: `${i.issue} ${i.title}` }));
    item.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', i.issue);
      e.dataTransfer.effectAllowed = 'move';
      dragged = i;
      item.classList.add('dragged');
    });
    item.addEventListener('dragend', () => {
      dragged = null;
      item.classList.remove('dragged');
    });
    return item;
  };
  let dragged = null;
  const inState = (state) => p.items.filter((i) => i.state === state);
  const heading = (state) => el('h2', {}, state || w.noStatus, el('span', { class: 'soft', text: ` ${inState(state).length}` }));
  const column = (state) => {
    const box = el('section', { class: 'column', 'aria-label': state || w.noStatus }, heading(state), el('ul', { class: 'issues' }, inState(state).map((i) => issue(i, 'columns'))));
    // Only where its team has that state.
    const takes = () => dragged && dragged.states.includes(state);
    box.addEventListener('dragover', (e) => {
      if (!takes()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      box.classList.add('over');
    });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('over'); });
    box.addEventListener('drop', (e) => {
      if (!takes()) return;
      e.preventDefault();
      void move(dragged, state);
    });
    return box;
  };
  const draw = () => {
    const as = now();
    const left = body.querySelector('.columns')?.scrollLeft ?? 0;
    const states = [...new Set([...p.columns, ...p.items.map((i) => i.state)])];
    const all = as === 'columns' ? [el('div', { class: 'columns', tabindex: '0', role: 'group', 'aria-label': w.columns }, states.map(column))]
      : as === 'list' ? [el('ul', { class: 'issues' }, p.items.map((i) => issue(i, as)))]
      : states.filter((s) => inState(s).length).map((s) => el('section', {}, heading(s), el('ul', { class: 'issues' }, inState(s).map((i) => issue(i, as)))));
    body.replaceChildren(...boardLink(folder, { board: p.board, groups: [] }), ...(p.items.length ? all : [el('p', { class: 'soft', text: w.noIssues })]),
      ...(p.others.length ? [el('h2', { text: w.otherNotes }), ...p.others.map(chapter)] : []));
    const columns = body.querySelector('.columns');
    if (columns) columns.scrollLeft = left;
  };
  const load = async () => { p = await ask(`/api/notebook/issues?folder=${encodeURIComponent(folder)}`); };
  await load();
  if (mine !== turn) return;
  const form = book.readOnly || !book.linear ? null : issueForm(async (made) => {
    says.className = 'status';
    says.textContent = w.issueMade(made.issue);
    // Its note comes with the refresh that has just begun.
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      if (mine !== turn || moving) return;
      await load().catch(() => {});
      if (p.items.some((x) => x.issue === made.issue)) break;
    }
    if (mine === turn && !moving) draw();
  });
  const as = chooseAs(now, (going) => {
    book.lists = [...book.lists.filter((x) => x !== folder), ...(going === 'list' ? [folder] : [])];
    book.columns = [...book.columns.filter((x) => x !== folder), ...(going === 'columns' ? [folder] : [])];
    draw();
    ask('/api/notebook/going', { page: folder, going: going === 'groups' ? 'cards' : going }).catch(() => {});
  }, ['groups', 'list', 'columns']);
  draw();
  turnTo(`in:${folder}`, colour(folder), form ? [el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), form.start), form.box] : folderTop(folder), el('div', { class: 'view-as' }, as), says, body);
}
function boardLink(folder, p) {
  if (!p.board && (book.readOnly || !p.groups.length)) return [];
  const says = el('span', { class: 'soft', role: 'status' });
  const open = (board) => el('a', { class: 'plain', href: obsidian(board), text: w.openBoard });
  const make = () => el('button', { type: 'button', class: 'plain', text: w.makeBoard, title: w.boardText, on: { click: async (e) => {
    e.target.disabled = true;
    try {
      const { base } = await ask('/api/notebook/base', { folder });
      const link = open(base);
      e.target.replaceWith(link);
      link.focus();
      says.textContent = w.boardMade(base.split('/').at(-1));
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
      e.target.disabled = false;
    }
  } } });
  return [el('p', { class: 'board' }, p.board ? open(p.board) : make(), ' ', says)];
}

/** The status of a project, to change it. */
function statePick(p, state, change, wrong) {
  const pick = el('select', { 'aria-label': w.statusOf(p.name), on: { change: () => change(pick.value).catch((e) => { pick.value = state; wrong(e); }) } },
    state === 'other' ? el('option', { value: 'other', text: p.status, disabled: true }) : state === 'none' ? el('option', { value: 'none', text: w.noStatus, disabled: true }) : null,
    ['now', 'paused', 'finished'].map((s) => el('option', { value: s, text: w.states[s] })));
  pick.value = state;
  pick.disabled = book.readOnly;
  return pick;
}

function project(p, state, change, ...extra) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const wrong = (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; };
  const pick = statePick(p, state, (to) => change(extra.length ? '/api/notebook/game' : '/api/notebook/project', p.note, { state: to }), wrong);
  const said = el('input', { type: 'text', maxlength: 500, 'aria-label': w.whatDone, placeholder: w.whatDone });
  const save = el('button', { class: 'button main', text: w.addIt });
  const form = el('form', { class: 'inline', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    await change('/api/notebook/update', p.note, { text: said.value }).catch(wrong);
    save.disabled = false;
  } } }, said, save);
  const add = el('button', { type: 'button', class: 'plain', text: w.addUpdate, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    add.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) said.focus();
  } } });
  const day = (d) => shortDay(localDay(d));
  const under = [p.category, state === 'finished' ? p.finished && day(p.finished) : p.started && w.since(day(p.started))].filter(Boolean).join(' · ');
  const part = (name, ...what) => el('div', { class: 'part' }, el('span', { class: 'soft small' }, name), ...what);
  return el('li', { class: `project ${state === 'other' ? '' : state}`, 'data-note': p.note },
    el('a', { class: 'title', href: to.note(p.note), text: p.name }),
    under ? el('span', { class: 'soft small', text: under }) : null,
    p.still ? el('span', { class: 'still', text: w.still(p.still) }) : null,
    state === 'finished' ? null : [
      p.leftOff.length ? part(w.leftOff, p.leftOff.map((l) => el('span', { text: l }))) : null,
      p.update ? part(`${w.lastUpdate} · ${day(p.update.date)}`, el('span', { text: p.update.text })) : null,
      p.tasks ? part(w.tasksDone(p.tasks.done, p.tasks.all), el('progress', { value: p.tasks.done, max: p.tasks.all, 'aria-hidden': 'true' }), p.tasks.next ? el('span', { text: w.nextTask(p.tasks.next) }) : null) : null,
      p.linear ? part(el('a', { href: p.linear.url, target: '_blank', rel: 'noopener noreferrer', text: `Linear · ${w.openIssues(p.linear.open, p.linear.more)} ↗` }),
        ...p.linear.issues.slice(0, 3).map((i) => el('span', {}, el('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer', text: i.id }), ` ${i.title}`, i.says ? el('span', { class: 'soft', text: ` · ${i.says}` }) : null))) : null,
    ].filter(Boolean), extra,
    book.linear && !p.linear && !extra.length && state !== 'finished' && !book.readOnly ? linearPick(w.toLinear, p.name, async () => (await ask('/api/notebook/linear-projects')).projects,
      (l) => ask('/api/notebook/linear-project', { note: p.note, url: l.url }), w.linkedTo) : null,
    el('div', { class: 'foot' }, pick, state === 'finished' || book.readOnly ? null : add), form, says);
}

async function showSheets(folder, mine) {
  const [list, got] = await Promise.all([ask(`/api/notebook/sheets?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const body = el('div', { class: 'cards-here' });
  const draw = () => body.replaceChildren(...chaptersLeft(list, bar).map((ch) => {
    const ul = el('ul', { class: 'sheets' }, ch.notes.slice(0, ON_SHELF).map(sheet));
    const all = ch.notes.length > ON_SHELF ? el('button', { type: 'button', class: 'plain', text: w.showAll(ch.notes.length), on: { click: () => {
      ul.append(...ch.notes.slice(ON_SHELF).map(sheet));
      all.remove();
      ul.children[ON_SHELF].querySelector('a').focus();
    } } }) : null;
    return el('section', {}, ch.name ? el('h2', { text: ch.name }) : null, ul, all);
  }));
  const bar = filterBar(folder, got, draw);
  draw();
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), bar.dom, list.length ? body : el('p', { class: 'soft', text: w.empty }));
}

/** The recipes, by their status, and a new one from a link or by its name. */
async function showRecipes(folder, mine) {
  const [{ groups }, got] = await Promise.all([ask(`/api/notebook/recipes?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const says = el('p', { class: 'status', role: 'status' });
  const said = el('input', { type: 'text', 'aria-label': w.recipeSaid, placeholder: w.recipeSaid, maxlength: 2000 });
  const go = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    if (!said.value.trim()) return said.focus();
    go.disabled = said.disabled = true;
    says.className = 'status';
    says.textContent = /[./]/.test(said.value) ? w.readingRecipe : '';
    try {
      const made = await ask('/api/notebook/add-recipe', { folder, said: said.value });
      if (mine !== turn) return;
      if (made.read !== false && !made.there) return void (location.hash = to.note(made.note));
      const name = made.note.split('/').at(-1).replace(/\.md$/i, '');
      says.replaceChildren(made.there ? w.recipeThere : w.recipeNotRead, ' ', el('a', { href: to.note(made.note), text: name }));
      said.value = '';
    } catch (err) {
      says.className = 'status bad';
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    go.disabled = said.disabled = false;
    said.focus();
  } } }, said, go);
  const start = el('button', { type: 'button', class: 'button main', text: w.newRecipe, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    start.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) said.focus();
  } } });
  const body = el('div', { class: 'cards-here' });
  const draw = () => {
    const some = groups.map((g) => ({ ...g, items: bar.see(g.items) })).filter((g) => g.items.length);
    bar.count(some.reduce((n, g) => n + g.items.length, 0));
    body.replaceChildren(...some.map((g) => {
      const ul = el('ul', { class: 'cards made recipes' }, g.items.slice(0, ON_SHELF).map(recipeCard));
      const all = g.items.length > ON_SHELF ? el('button', { type: 'button', class: 'plain', text: w.showAll(g.items.length), on: { click: () => {
        ul.append(...g.items.slice(ON_SHELF).map(recipeCard));
        all.remove();
        ul.children[ON_SHELF].querySelector('a').focus();
      } } }) : null;
      return el('section', {}, g.name || some.length > 1 ? el('h2', { class: 'its-status' }, g.name || w.noStatus, el('span', { class: 'soft', text: ` ${g.items.length}` })) : null, ul, all);
    }));
  };
  const bar = filterBar(folder, got, draw);
  draw();
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), book.readOnly ? null : start), book.readOnly ? null : [form, says],
    bar.dom, groups.length ? body : el('p', { class: 'soft', text: w.emptyRecipes }));
}

function recipeCard(r) {
  const under = [r.dish, r.time].filter(Boolean).join(' · ');
  return el('li', {}, el('a', { href: to.note(r.note) },
    el('span', { class: 'photo' }, picture(r.cover, '', () => el('span', { class: 'thumb', 'aria-hidden': 'true', text: divider(topOf(r.note))?.icon || '🍲' }))),
    el('span', { class: 'title', text: r.name }),
    under ? el('span', { class: 'soft small by', text: under }) : null,
    r.rating ? el('span', { class: 'soft by', text: '★'.repeat(r.rating), role: 'img', 'aria-label': w.stars(r.rating) }) : null));
}

/** The address of a recipe's picture: one on the web, or an image of the vault. */
const recipePicture = (note, cover) => (!cover ? null : /^https:\/\//i.test(cover) ? { url: cover }
  : { url: `/api/notebook/note-image?note=${encodeURIComponent(note)}&name=${encodeURIComponent(cover.replace(/^!?\[\[([^\]|#]+).*$/, '$1').trim())}` });
/** Where a recipe is from, as a link when it's an address. */
const recipeSource = (source) => {
  const url = /https?:\/\/[^\s<>")\]]+/i.exec(source ?? '')?.[0];
  return url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: new URL(url).hostname.replace(/^www\./, '') }) : null;
};

/** Above a recipe's note: its picture, and the way to cook it. */
function recipeTop(note) {
  const dom = el('section', { class: 'sheet-top recipe-top', hidden: true });
  let was;
  const show = (text) => {
    const { cover, source } = recipeFacts(text);
    const its = recipeIn(text);
    const cooks = its.ingredients.some((i) => i.text) || its.steps.some((s) => s.text);
    const now = JSON.stringify([cover, source, cooks]);
    if (was === now) return;
    was = now;
    const pic = recipePicture(note, cover);
    const from = recipeSource(source);
    dom.hidden = !pic && !cooks && !from;
    dom.replaceChildren(...[
      pic ? el('span', { class: 'photo' }, picture(pic, '', () => '')) : null,
      el('div', { class: 'inside' }, cooks ? el('div', { class: 'inline' }, el('a', { class: 'button main', href: to.cook(note), text: w.cook }), el('span', { class: 'soft', text: w.cookText })) : null,
        from ? el('p', { class: 'soft' }, `${w.recipeFrom} `, from) : null),
    ].filter(Boolean));
  };
  return { dom, show };
}

/** A recipe to cook from: large letters, for as many as are eating, and what is missing for the shopping. The note stays as it is. */
async function showCook(note, mine) {
  const [{ text }, shops] = await Promise.all([ask(`/api/notebook/note?note=${encodeURIComponent(note)}`), ask('/api/notebook/shopping').catch(() => ({ lists: [], last: '' }))]);
  if (text === null) throw new Error(w.notThere);
  if (mine !== turn) return;
  const facts = recipeFacts(text);
  const its = recipeIn(text);
  const usual = servesOf(facts.serves);
  const comma = book.language === 'pt';
  let times = 1;
  // As it is ticked in the note, to begin with. Nothing of this page is kept.
  const has = its.ingredients.map((i) => Boolean(i.done));
  const says = el('p', { class: 'status', role: 'status' });
  const lines = its.ingredients.map((i, at) => {
    if (i.head) return { dom: el('li', {}, el('h3', { text: i.head })) };
    const said = el('span');
    const box = el('input', { type: 'checkbox', checked: has[at], on: { change: () => {
      has[at] = box.checked;
      count();
    } } });
    return { said, text: i.text, dom: el('li', {}, el('label', {}, box, said)) };
  });
  const missing = () => lines.flatMap((l, at) => (l.text && !has[at] ? [scaled(l.text, times, comma)] : []));
  const send = el('button', { type: 'button', class: 'button', on: { click: async () => {
    send.disabled = true;
    says.className = 'status';
    try {
      const { added, there } = await ask('/api/notebook/shop', { list: pick.value, items: missing() });
      says.textContent = w.shopped(added, there, pick.selectedOptions[0].text);
    } catch (e) {
      says.className = 'status bad';
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
    count();
  } } });
  const pick = el('select', { 'aria-label': w.whichShopping, hidden: shops.lists.length < 2 }, shops.lists.map((l) => el('option', { value: l.key, text: l.name })));
  pick.value = shops.last;
  const count = () => {
    const n = missing().length;
    send.textContent = w.sendMissing(n);
    send.disabled = !n;
  };
  const draw = () => {
    for (const l of lines) if (l.said) l.said.textContent = scaled(l.text, times, comma);
    changed.hidden = times === 1;
    count();
  };
  const changed = el('p', { class: 'soft small', text: w.amountsOnly, hidden: true });
  const many = usual
    ? el('input', { type: 'number', class: 'number', min: 1, max: 500, value: usual, 'aria-label': w.servesHow, on: { input: () => {
      const n = Number(many.value);
      if (!(n > 0 && n <= 500)) return;
      times = n / usual;
      draw();
    } } })
    : el('select', { 'aria-label': w.howMuch, on: { change: () => {
      times = Number(many.value);
      draw();
    } } }, [['0.5', '½ ×'], ['1', '1 ×'], ['2', '2 ×'], ['3', '3 ×'], ['4', '4 ×']].map(([value, t]) => el('option', { value, text: t })));
  if (!usual) many.value = '1';
  const by = (n) => {
    many.value = String(Math.min(500, Math.max(1, (Math.round(Number(many.value)) || usual) + n)));
    many.dispatchEvent(new Event('input'));
  };
  const serves = el('div', { class: 'count' }, el('span', { class: 'soft', text: usual ? w.servesHow : w.howMuch }),
    usual ? el('button', { type: 'button', class: 'button', text: '−', 'aria-label': w.fewer, on: { click: () => by(-1) } }) : null, many,
    usual ? el('button', { type: 'button', class: 'button', text: '+', 'aria-label': w.moreOf, on: { click: () => by(1) } }) : null);
  let n = 0;
  const steps = its.steps.map((s) => {
    if (s.head) {
      n = 0;
      return el('li', {}, el('h3', { text: s.head }));
    }
    const line = el('button', { type: 'button', class: 'step', 'aria-pressed': 'false', on: { click: () => line.setAttribute('aria-pressed', String(line.getAttribute('aria-pressed') !== 'true')) } },
      el('span', { class: 'n', text: String(++n) }), el('span', { text: s.text }));
    return el('li', {}, line);
  });
  draw();
  const d = divider(topOf(note));
  turnTo(d ? `in:${d.folder}` : '', `cook ${d ? colour(d.folder) : colour('/today')}`,
    el('div', { class: 'top' }, el('a', { class: 'plain', href: to.note(note), text: `← ${w.toRecipe}` })),
    el('h1', { text: note.split('/').at(-1).replace(/\.md$/i, '') }),
    facts.time ? el('p', { class: 'soft', text: `${w.takes} ${facts.time}` }) : null,
    el('div', { class: 'cooking' },
      lines.length ? el('section', { class: 'its-ingredients' }, el('h2', { text: w.ingredients }), serves, changed, el('p', { class: 'soft', text: w.tickHave }), el('ul', {}, lines.map((l) => l.dom)),
        book.readOnly ? null : shops.lists.length ? el('div', { class: 'inline shopping' }, send, pick) : el('p', { class: 'soft small', text: w.noShopping }), says) : null,
      steps.length ? el('section', { class: 'its-steps' }, el('h2', { text: w.steps }), el('ol', {}, steps)) : null),
    lines.length || steps.length ? null : el('p', { class: 'soft', text: w.nothingToCook }));
  awake = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
  if (mine !== turn) void awake?.release().catch(() => {});
}

/** An association, a job: what's coming, its projects and roles, what happened and what was written. */
async function showArea(folder, mine) {
  const body = el('div', {});
  const filed = el('p', { class: 'soft just-filed', role: 'status', tabindex: -1 });
  const draw = async () => {
    const p = await ask(`/api/notebook/area?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return false;
    const alone = p.areas.length === 1;
    const tasks = p.tasks.map((t) => el('a', { href: tasksPage() ? to.folder(tasksPage().folder) : '#/today', text: `${p.tasks.length > 1 || !alone ? `${t.name}: ` : `${w.tasks}: `}${w.toDoCount(t.open)}`, on: { click: () => { onlyList = t.list; } } }));
    const withCards = p.areas.find((a) => a.projects.length);
    body.replaceChildren(...[
      alone ? null : el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), tasks.length ? el('p', { class: 'at-a-glance' }, tasks) : null),
      ...p.areas.map((a) => area(folder, a, alone ? tasks : null, a === withCards && cardsOrList(folder, body), async (notes, place) => {
        let last;
        try {
          for (const note of notes) last = await ask('/api/notebook/sort', { divider: folder, area: a.folder, note: note.note, to: place.folder });
        } catch (e) {
          // Those that went are there: the page says what is left.
          if (last) await draw();
          throw e;
        }
        filed.replaceChildren(...(notes.length > 1 ? [w.filedAll(notes.length, place.name)] : [`${w.filed(place.name)} `, el('a', { href: to.note(last.note), text: notes[0].name })]));
        await draw();
        // Once the window has closed, which gives the focus back to what is not there any more.
        return () => (filed.querySelector('a') ?? filed).focus();
      }, async (role, note) => {
        await draw();
        filed.replaceChildren(`${w.taskAdded} `, el('a', { href: to.note(note), text: role }));
        filed.querySelector('a').focus();
      })),
      ...(p.others.length ? [p.areas.length ? el('h2', { text: w.otherNotes }) : null, ...p.others.map(chapter)] : []),
      p.areas.length || p.others.length ? null : el('p', { class: 'soft', text: w.empty }),
    ].filter(Boolean));
    return p;
  };
  const p = await draw();
  if (!p) return;
  turnTo(`in:${folder}`, colour(folder), p.areas.length ? null : folderTop(folder), filed, body);
}
const tasksPage = () => book.dividers.find((d) => d.kind === 'tasks');

/** The days shown before the rest is asked for. */
const DAYS_AHEAD = 3;
/** The notes named on a project or a role before the rest is asked for. */
const NAMED = 4;
const WENT_BY = { events: '📅', meetings: '💬', writing: '✍️', ideas: '💡' };

/** Asks where notes go, or only whether they do when the place is known. */
function fileDialog(title, notes, places, sort, first) {
  const says = el('p', { class: 'status bad', role: 'alert' });
  const where = places.length > 1 ? el('select', {}, places.map((p, i) => el('option', { value: i, text: p.name, selected: p.folder === first }))) : null;
  const go = el('button', { class: 'button main', text: notes.length > 1 ? w.fileAll(notes.length, places[0].name) : w.fileIt });
  const cancel = el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } });
  const submit = async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = cancel.disabled = true;
    try {
      const found = await sort(notes, places[where?.value ?? 0]);
      box.close();
      found();
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
      go.disabled = cancel.disabled = false;
    }
  };
  const box = el('dialog', { class: 'sure place-note', 'aria-label': title, on: { cancel: (e) => go.disabled && e.preventDefault(), close: () => box.remove() } },
    el('h2', { text: title }), el('form', { on: { submit } },
      where ? el('label', {}, w.fileWhere, where) : [el('p', { text: w.fileAllText(places[0].name) }), el('ul', { class: 'to-file' }, notes.map((n) => el('li', { text: n.date ? `${shortDay(localDay(n.date))} · ${n.name}` : n.name })))],
      says, el('div', { class: 'choices' }, go, cancel)));
  page.append(box); // where the notebook's own look is
  box.showModal();
}

function area(folder, a, tasks, asCards, sort, added) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const waiting = new Set(a.inbox.map((n) => n.note));
  const files = !book.readOnly && a.places.length > 0;
  const fileOne = (n, small) => el('button', { type: 'button', class: small ? 'plain to-place' : 'button', text: w.fileIn, 'aria-label': w.file(n.name), on: { click: () => fileDialog(w.file(n.name), [n], a.places, sort, n.date && a.eventsIn) } });
  /** Notes as small links, the first few and the rest when asked for. */
  const named = (list) => {
    const link = (n) => el('a', { href: to.note(n.note), text: n.name });
    const box = el('div', { class: 'named' }, list.slice(0, NAMED).map(link));
    if (list.length > NAMED) {
      const all = el('button', { type: 'button', class: 'plain', text: w.moreNotes(list.length - NAMED), on: { click: () => {
        all.replaceWith(...list.slice(NAMED).map(link));
        box.children[NAMED].focus();
      } } });
      box.append(all);
    }
    return list.length ? box : null;
  };

  // What's coming, once each, by day.
  const days = Map.groupBy(a.coming, (n) => n.date);
  const today = dayOf(new Date());
  const oneDay = ([date, list]) => {
    const d = localDay(date);
    const part = (o) => d.toLocaleDateString(locale(), o).replace('.', '');
    return el('li', {},
      el('div', { class: `date${date === today ? ' now' : ''}`, role: 'img', 'aria-label': d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }) }, el('span', { text: date === today ? w.today.toLowerCase() : part({ weekday: 'short' }).slice(0, 3) }), el('strong', { text: d.getDate() }), el('span', { text: part({ month: 'short' }) })),
      el('ul', {}, list.map((n) => el('li', { class: n.cancelled ? 'cancelled' : '' },
        n.time ? el('span', { class: 'soft time', text: n.time }) : null,
        el('span', { class: 'what' }, el('a', { href: to.note(n.note), text: n.name }), [n.cancelled && w.cancelled, n.place].some(Boolean) ? el('span', { class: 'soft small', text: [n.cancelled && w.cancelled, n.place].filter(Boolean).join(' · ') }) : null),
        files && waiting.has(n.note) ? fileOne(n, true) : null))));
  };
  const all = [...days];
  const ahead = el('ul', { class: 'ahead' }, all.slice(0, DAYS_AHEAD).map(oneDay));
  const rest = all.slice(DAYS_AHEAD);
  const further = rest.length ? el('button', { type: 'button', class: 'plain', text: w.moreComing(rest.flatMap(([, l]) => l).length), on: { click: () => {
    ahead.append(...rest.map(oneDay));
    further.remove();
    ahead.children[DAYS_AHEAD].querySelector('a').focus();
  } } }) : null;
  const toEvents = a.coming.filter((n) => waiting.has(n.note));
  const events = a.places.find((p) => p.folder === a.eventsIn);
  const fileAll = files && events && toEvents.length > 1 ? el('button', { type: 'button', class: 'button', text: w.fileAll(toEvents.length, events.name), on: { click: () => fileDialog(w.fileAll(toEvents.length, events.name), toEvents, [events], sort) } }) : null;

  // Only what isn't said above already.
  const left = a.inbox.filter((n) => !a.coming.some((x) => x.note === n.note));
  const inbox = left.length ? el('section', {}, el('h2', {}, w.inbox, el('span', { class: 'soft', text: ` ${left.length}` })), el('ul', { class: 'list' }, left.map((n) =>
    el('li', {}, el('div', { class: 'row' }, el('div', { class: 'name' }, el('a', { href: to.note(n.note), text: n.name }), n.date ? el('span', { class: 'around', text: shortDay(localDay(n.date)) }) : null), files ? fileOne(n) : null))))) : null;

  const title = (c) => (c.note ? el('a', { class: 'title', href: to.note(c.note), text: c.name }) : el('span', { class: 'title', text: c.name }));
  const projects = a.projects.length ? el('section', {}, el('div', { class: 'top' }, el('h2', { text: w.kinds.projects }), asCards || null), el('ul', { class: 'projects' }, a.projects.map((c) => el('li', { class: 'project' },
    title(c), c.says ? el('span', { class: 'serif', text: c.says }) : null, named(c.notes),
    el('div', { class: 'foot soft small' }, el('span', { text: c.changed ? w.changed(when(c.changed)) : w.empty })))))) : null;
  const roles = a.roles.length ? el('section', {}, el('h2', { text: w.roles }), el('ul', { class: 'roles' }, a.roles.map((c) => {
    const [plus, adds] = book.readOnly ? [] : roleAdder(folder, a.folder, c, added);
    return el('li', {},
      el('div', {}, title(c), c.says ? el('span', { class: 'soft small', text: c.says }) : null, c.toDo ? el('span', { class: 'soft small to-do', text: w.toDoCount(c.toDo) }) : null),
      named(c.notes) ?? el('span'), plus, adds);
  }))) : null;

  // What went by and what was written, together, the last one first.
  const kinds = Object.keys(WENT_BY).filter((k) => a[k].length);
  const names = { events: w.pastEvents, meetings: w.meetings, writing: w.writing, ideas: w.ideas };
  const at = (n) => n.date ?? dayOf(new Date(n.changed));
  const went = kinds.flatMap((kind) => a[kind].map((n) => ({ ...n, kind }))).sort((x, y) => at(y).localeCompare(at(x)));
  const past = el('div', {});
  let only = '';
  const drawPast = () => {
    const list = went.filter((n) => !only || n.kind === only);
    const line = (n) => row(n, { before: el('span', { class: 'kind', role: 'img', 'aria-label': names[n.kind], text: WENT_BY[n.kind] }), when: n.date ? shortDay(localDay(n.date)) : when(n.changed), under: [n.cancelled && w.cancelled, n.says].filter(Boolean).join(' · ') });
    const ul = el('ul', { class: 'list went-by' }, list.slice(0, FEW).map(line));
    const more = list.length > FEW ? el('button', { type: 'button', class: 'plain', text: w.showAll(list.length), on: { click: () => {
      ul.append(...list.slice(FEW).map(line));
      more.remove();
      ul.children[FEW].querySelector('a').focus();
    } } }) : null;
    past.replaceChildren(...[ul, more].filter(Boolean));
  };
  drawPast();
  const pick = kinds.length > 1 ? el('div', { class: 'choices of-lists', role: 'group', 'aria-label': w.wentBy }, ['', ...kinds].map((k) =>
    el('button', { type: 'button', class: 'button', value: k, 'aria-pressed': String(!k), on: { click: () => {
      only = k;
      for (const b of pick.children) b.setAttribute('aria-pressed', String(b.value === k));
      drawPast();
    } } }, el('span', { text: k ? names[k] : w.allOfThem }), el('span', { class: 'soft', text: k ? a[k].length : went.length })))) : null;

  // One button to make any of them.
  const kind = el('select', { 'aria-label': w.whatKind, hidden: a.makes.length < 2, on: { change: () => fits() } }, a.makes.map((k) => el('option', { value: k, text: w.makes[k] })));
  const name = el('input', { type: 'text', maxlength: 80, 'aria-label': w.noteName, placeholder: w.noteName, autocomplete: 'off' });
  const day = el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay });
  const fits = () => { day.hidden = kind.value !== 'events' && kind.value !== 'meetings'; };
  fits();
  const save = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, 'aria-label': w.newOne, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      location.hash = to.note((await ask('/api/notebook/add-note', { divider: folder, area: a.folder, kind: kind.value, title: name.value, date: day.value })).note);
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, kind, name, day, save);
  const make = book.readOnly || !a.makes.length ? null : el('button', { type: 'button', class: 'button', text: `+ ${a.makes.length > 1 ? w.newOne : w.makes[a.makes[0]]}`, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    make.setAttribute('aria-expanded', String(!form.hidden));
    says.textContent = '';
    if (!form.hidden) name.focus();
  } } });

  const glance = [a.coming.length ? el('span', { text: w.comingCount(a.coming.length) }) : null, ...(tasks ?? [])].filter(Boolean);
  const own = [...(a.main ? [{ note: a.main, name: w.aboutIt }] : []), ...a.notes];
  return el('section', { class: 'area' },
    el('div', { class: 'top' }, el('div', {}, el(tasks ? 'h1' : 'h2', { class: 'its-name', text: a.name || nameOf(divider(folder)) }), glance.length ? el('p', { class: 'at-a-glance soft' }, glance) : null), make),
    form, says, named(own),
    el('section', {}, el('div', { class: 'top' }, el('h2', { text: w.coming }), fileAll), a.coming.length ? [ahead, further] : el('p', { class: 'soft', text: w.noneComing })),
    inbox, projects, roles,
    went.length ? el('section', {}, el('h2', { text: w.wentBy }), pick, past) : null);
}

/** The button of a role and what it opens: a note for its folder, or a task for its own note. */
function roleAdder(divider, area, role, added) {
  const says = el('p', { class: 'soft', role: 'status' });
  const kind = el('select', { 'aria-label': w.whatKind, hidden: !role.folder, on: { change: () => fits() } }, ['note', 'task'].map((k) => el('option', { value: k, text: w.roleMakes[k] })));
  if (!role.folder) kind.value = 'task';
  const name = el('input', { type: 'text', maxlength: 300, autocomplete: 'off' });
  const fits = () => {
    const ask = kind.value === 'task' ? w.whatToDo : w.noteName;
    says.textContent = '';
    name.placeholder = ask;
    name.setAttribute('aria-label', ask);
  };
  fits();
  const save = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, 'aria-label': w.newIn(role.name), on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      const { note } = await ask('/api/notebook/add-to-role', { divider, area, role: role.folder ?? role.note, kind: kind.value, title: name.value });
      if (kind.value === 'note') location.hash = to.note(note);
      else await added(role.name, note);
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, kind, name, save, says);
  const plus = el('button', { type: 'button', class: 'button plus', text: '+', title: w.newIn(role.name), 'aria-label': w.newIn(role.name), 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    plus.setAttribute('aria-expanded', String(!form.hidden));
    says.textContent = '';
    if (!form.hidden) name.focus();
  } } });
  return [plus, form];
}

/** What a button opens: a name, a day when it has one, and Create. One at a time. */
function maker(makes, says) {
  let on = null;
  const title = el('input', { type: 'text', maxlength: 80, 'aria-label': w.noteName, placeholder: w.noteName, autocomplete: 'off' });
  const day = el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay });
  const save = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      location.hash = to.note((await ask('/api/notebook/add-play', { ...on.sent, title: title.value, date: on.day === undefined ? '' : day.value })).note);
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, title, day, save);
  const buttons = makes.map((m) => {
    const b = el('button', { type: 'button', class: 'button small', text: `+ ${m.name}`, 'aria-label': m.label ?? null, 'aria-expanded': 'false', on: { click: () => {
      on = on === m ? null : m;
      for (const x of buttons) x.setAttribute('aria-expanded', String(x === b && on === m));
      form.hidden = !on;
      day.hidden = m.day === undefined;
      day.value = m.day ?? '';
      title.value = m.title ?? '';
      says.textContent = '';
      if (on) title.focus();
    } } });
    return b;
  });
  return { buttons, form };
}
const folded = (name, list, inside = (n) => row(n)) => (list.length ? el('details', { class: 'fold' }, el('summary', { text: `${name} ${list.length}` }), el('ul', { class: 'list' }, list.map(inside))) : null);
const datedRow = (n) => row(n, { when: n.date ? shortDay(localDay(n.date)) : when(n.changed), under: [n.cancelled && w.cancelled, n.time, n.place].filter(Boolean).join(' · ') });

/** Tabletop games, a part for each system, the last used first. */
async function showSystems(folder, mine) {
  const body = el('div', {});
  const says = el('p', { class: 'status bad', role: 'status' });
  const filed = el('p', { class: 'soft', role: 'status' });
  const today = dayOf(new Date());
  let ideas = false;
  const draw = async () => {
    const p = await ask(`/api/notebook/systems?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return false;
    ideas = p.ideas;
    body.replaceChildren(...[
      p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
      el('section', {}, el('h2', { text: w.coming }), p.coming.length ? el('ul', { class: 'list' }, p.coming.map(datedRow)) : el('p', { class: 'soft', text: w.noGames })),
      p.toFile.length ? el('section', {}, el('h2', { text: w.toFile }), el('ul', { class: 'list' }, p.toFile.map((n) => {
        const pick = el('select', { 'aria-label': w.file(n.name), on: { change: async () => {
          const s = p.systems.find((x) => x.folder === pick.value);
          pick.disabled = true;
          try {
            const { note } = await ask('/api/notebook/sort-play', { divider: folder, note: n.note, to: s.folder });
            filed.replaceChildren(`${w.filed(s.name)} `, el('a', { href: to.note(note), text: n.name }));
            await draw();
            filed.querySelector('a').focus();
          } catch (e) {
            says.textContent = e instanceof TypeError ? w.failed : e.message;
            pick.value = '';
            pick.disabled = false;
          }
        } } }, el('option', { value: '', text: w.fileIn }), p.systems.map((s) => el('option', { value: s.folder, text: s.name })));
        return el('li', {}, el('div', { class: 'row' }, el('div', { class: 'name' }, el('a', { href: to.note(n.note), text: n.name }), el('span', { class: 'around', text: shortDay(localDay(n.date)) })), book.readOnly ? null : pick));
      }))) : null,
      ...p.systems.map((s) => system(folder, s, today, change)),
      ...(p.others.length ? p.others.map(chapter) : []),
    ].filter(Boolean));
    return true;
  };
  const change = async (url, note, sent) => {
    await ask(url, { note, ...sent });
    if (await draw()) [...body.querySelectorAll('.project')].find((x) => x.dataset.note === note)?.querySelector('a').focus();
  };
  if (!(await draw())) return;
  const make = maker(ideas && !book.readOnly ? [{ name: w.makes.ideas, sent: { divider: folder, kind: 'idea' } }] : [], says);
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), make.buttons), make.form, says, filed, body);
}

/** A box to choose an oracle from: a simple one made here, what the vault has, or none. `ready` fills it, once. */
function oraclePick(folder, system) {
  const pick = el('select', { 'aria-label': w.oracle });
  let asked = null;
  const ready = () => (asked ??= ask(`/api/notebook/oracles?folder=${encodeURIComponent(folder)}&system=${encodeURIComponent(system)}`).then((o) => {
    const group = (label, list) => (list.length ? el('optgroup', { label }, list.map((x) => el('option', { value: x.at, text: x.name }))) : null);
    pick.replaceChildren(...[o.simple ? el('option', { value: 'new', text: w.simpleOracle }) : null, group(w.notesHere, o.notes), group('PDFs', o.pdfs), el('option', { value: 'none', text: w.noOracle })].filter(Boolean));
    pick.selectedIndex = 0;
  }).catch((e) => {
    asked = null;
    throw e;
  }));
  return { pick, ready };
}

/** The button that makes a game, and its form. */
function gameMaker(folder, s, says) {
  const wrong = (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; };
  const title = el('input', { type: 'text', maxlength: 80, 'aria-label': w.gameName, placeholder: w.gameName, autocomplete: 'off' });
  const play = el('select', { 'aria-label': w.howPlayed, on: { change: () => (oracle.hidden = play.value !== 'solo') } }, ['solo', 'campaign'].map((x) => el('option', { value: x, text: w.plays[x] })));
  const { pick, ready } = oraclePick(folder, s.folder);
  const oracle = el('label', { class: 'small' }, w.oracle, pick);
  const save = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    says.textContent = '';
    try {
      location.hash = to.note((await ask('/api/notebook/add-game', { divider: folder, system: s.folder, title: title.value, play: play.value, oracle: pick.value })).note);
    } catch (err) {
      wrong(err);
    }
    save.disabled = false;
  } } }, title, play, oracle, save);
  const button = el('button', { type: 'button', class: 'button small', text: `+ ${w.game}`, 'aria-label': `${w.game}: ${s.name}`, 'aria-expanded': 'false', on: { click: async () => {
    form.hidden = !form.hidden;
    button.setAttribute('aria-expanded', String(!form.hidden));
    says.textContent = '';
    if (form.hidden) return;
    title.focus();
    await ready().catch(wrong);
  } } });
  return { button, form };
}

/** Opens an oracle beside the page or, in a narrow window, on its own. */
function showOracle(oracle, folder) {
  if (roomBeside.matches) openBeside(oracle.note ?? oracle.book, undefined, folder);
  else location.hash = oracle.note ? to.note(oracle.note) : to.book(oracle.book);
}

/** A game's oracle: a button that opens it or, for one played alone without any, one to choose it. */
function gameOracle(folder, s, g, change) {
  if (!g.oracle || (g.oracle === 'ask' && book.readOnly)) return '';
  if (g.oracle !== 'ask') {
    return el('div', { class: 'oracle' }, el('button', { type: 'button', class: 'plain', text: w.openOracle, on: { click: () => showOracle(g.oracle, folder) } }));
  }
  const says = el('p', { class: 'status bad', role: 'status' });
  const { pick, ready } = oraclePick(folder, s.folder);
  const wrong = (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; };
  const use = el('button', { type: 'button', class: 'button main', text: w.useIt, on: { click: async () => {
    if (!pick.value) return;
    use.disabled = true;
    await change('/api/notebook/oracle', g.note, { divider: folder, system: s.folder, game: g.folder, oracle: pick.value }).catch(wrong);
    use.disabled = false;
  } } });
  const line = el('div', { class: 'inline', hidden: true }, pick, use);
  const add = el('button', { type: 'button', class: 'plain', text: `+ ${w.oracle}`, 'aria-expanded': 'false', on: { click: async () => {
    line.hidden = !line.hidden;
    add.setAttribute('aria-expanded', String(!line.hidden));
    if (!line.hidden) await ready().then(() => pick.focus(), wrong);
  } } });
  return el('div', { class: 'oracle' }, add, line, says);
}

function system(folder, s, today, change) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const sent = { divider: folder, system: s.folder };
  const make = maker(book.readOnly ? [] : [
    ...s.games.map((g) => ({ name: s.games.length > 1 ? `${w.makes.session}: ${g.name}` : w.makes.session, label: `${w.makes.session}: ${g.name}`, title: g.next.title, day: g.next.dated ? today : undefined, sent: { ...sent, game: g.folder, kind: 'session' } })),
    ...(s.games.length === 1 && s.games[0].makesCharacter ? [{ name: w.makes.character, label: `${w.makes.character}: ${s.games[0].name}`, sent: { ...sent, game: s.games[0].folder, kind: 'character' } }]
      : s.makesCharacter ? [{ name: w.makes.character, label: `${w.makes.character}: ${s.name}`, sent: { ...sent, kind: 'character' } }] : []),
    { name: 'One-shot', label: `One-shot: ${s.name}`, day: '', sent: { ...sent, kind: 'oneshot' } },
  ], says);
  const alone = s.games.length === 1 && s.games[0].note === s.note;
  const game = book.readOnly || alone ? null : gameMaker(folder, s, says);
  const books = el('ul', { class: 'list' });
  const show = (all) => books.replaceChildren(...s.books.slice(0, all ? undefined : 3).map((b) => el('li', {}, el('a', { class: 'row', href: to.book(b.book) }, el('span', { class: 'name', text: b.name })))));
  show(false);
  const rest = s.books.length > 3 ? el('button', { type: 'button', class: 'plain', text: w.allBooks(s.books.length), on: { click: () => {
    show(true);
    rest.remove();
    books.children[3].querySelector('a').focus();
  } } }) : null;
  const more = [
    folded('One-shots', s.oneShots, datedRow), folded(w.characters, s.characters),
    folded('Liveplays', s.liveplays, (n) => row(n, { under: n.status })),
    folded(w.otherNotes, s.notes), folded(w.forGm, s.gm),
  ].filter(Boolean);
  return el('section', { class: 'system' },
    el('div', { class: 'top' }, el('h2', {}, alone ? s.name : el('a', { href: to.note(s.note), text: s.name }), el('span', { class: 'soft small', text: ` ${w.lastUsed(when(`${s.used}T12:00:00`))}` })), el('div', { class: 'makes' }, make.buttons, game?.button)),
    make.form, game?.form, says,
    s.games.length ? el('ul', { class: 'projects' }, s.games.map((g) => project(g, g.state, change,
      g.leftOff.length || g.state === 'finished' ? '' : el('span', { class: 'soft small', text: w.notLeft }),
      folded(w.sessions, g.sessions, datedRow) ?? '', folded(w.characters, g.characters) ?? '', folded(w.otherNotes, g.notes) ?? '', folded(w.forGm, g.gm) ?? '', gameOracle(folder, s, g, change)))) : null,
    s.books.length || more.length ? el('div', { class: 'pair' }, s.books.length ? el('section', {}, el('h3', { text: w.books }), books, rest) : null, more.length ? el('div', {}, more) : null) : null);
}

// --- Things made by hand -------------------------------------------------------------------------------------

/**
 * The row a project is on and what to remember, as its note says: `now` is { row, remember }. Each click counts, even
 * before the last one was written. `saved` is awaited after each change, for a note on the page to show it.
 */
function leftOff(note, now, saved = async () => {}) {
  const says = el('p', { class: 'status bad', role: 'status' });
  let waiting = 0;
  let before = Promise.resolve();
  const set = (next) => {
    now = next;
    if (document.activeElement !== row) row.value = now.row ?? '';
    if (document.activeElement !== remember) remember.value = now.remember;
    count.hidden = now.row === null;
  };
  const send = (sent) => {
    waiting++;
    says.textContent = '';
    before = before.then(async () => {
      try {
        const { craft } = await ask('/api/notebook/left-off', { note, ...sent });
        waiting--;
        if (!waiting && craft) set(craft);
        await saved();
      } catch (e) {
        waiting--;
        set(now);
        says.textContent = e instanceof TypeError ? w.failed : e.message;
      }
    });
    return before;
  };
  const step = (by) => {
    // Shown at once, as the note will say it.
    const n = /\d+/.exec(row.value);
    const next = String(Math.max(0, Number(n?.[0] ?? 0) + by));
    row.value = n ? row.value.slice(0, n.index) + next + row.value.slice(n.index + n[0].length) : next;
    void send({ by });
  };
  const off = book.readOnly;
  const field = (name, key, attrs) => {
    const input = el('input', { type: 'text', 'aria-label': name, disabled: off, ...attrs, on: {
      change: () => input.value.trim() !== (now[key] ?? '') && send({ [key]: input.value }),
      keydown: (e) => e.key === 'Enter' && input.blur(),
    } });
    return input;
  };
  const row = field(w.row, 'row', { maxlength: 60, class: 'number' });
  const remember = field(w.remember, 'remember', { maxlength: 300, placeholder: w.rememberWhat });
  const button = (by, text, label) => el('button', { type: 'button', class: 'button', text, 'aria-label': label, disabled: off, on: { click: () => step(by) } });
  const count = el('div', { class: 'count' }, el('span', { class: 'soft small', text: w.row }), button(-1, '−', w.rowBack), row, button(1, '+', w.rowOn));
  set(now);
  const rest = [el('label', { class: 'remember' }, el('span', { class: 'soft small', text: w.remember }), remember), says];
  return { count, rest, dom: () => el('div', { class: 'left-off' }, count, rest), set };
}

/** Opens what a project follows: a web page in the browser, a note or a PDF beside the page. */
function openPattern(pattern, folder) {
  if (pattern.url) return void window.open(pattern.url, '_blank', 'noopener');
  if (roomBeside.matches) openBeside(pattern.note ?? pattern.book, undefined, folder);
  else location.hash = pattern.note ? to.note(pattern.note) : to.book(pattern.book);
}
const patternButton = (pattern, folder, cls) => (!pattern ? null : pattern.text !== undefined ? el('span', { class: 'soft small', text: pattern.text })
  : el('button', { type: 'button', class: cls, text: w.openPattern, title: pattern.name ?? pattern.url, on: { click: () => openPattern(pattern, folder) } }));

/** At the top of a project's own note: the row, which stays in sight with the title (`count`), and what the project is (`dom`). */
function noteCraft(note, mine, saved, found) {
  const count = el('div', { class: 'left-off', hidden: true });
  const dom = el('section', { class: 'sheet-top', hidden: true });
  let part = null;
  let was = '';
  async function refresh() {
    const { craft } = await ask(`/api/notebook/craft?note=${encodeURIComponent(note)}`).catch(() => ({}));
    if (mine !== turn || craft === undefined) return;
    dom.hidden = count.hidden = !craft;
    found(Boolean(craft));
    if (!craft) return void (was = '');
    const { row, remember, ...is } = craft;
    const now = JSON.stringify(is);
    if (part) part.set(craft);
    if (part && was === now) return;
    was = now;
    if (!part) {
      part = leftOff(note, craft, saved);
      count.append(part.count);
    }
    const says = el('p', { class: 'status bad', role: 'status' });
    const change = async (url, sent) => {
      await ask(url, { note, ...sent });
      await saved();
      await refresh();
    };
    const about = aboutCraft(is);
    dom.replaceChildren(...[
      is.cover ? el('span', { class: 'photo' }, picture(is.cover, '', () => '')) : null,
      el('div', { class: 'inside' },
        about ? el('p', { class: 'soft', text: about }) : null,
        el('div', { class: 'left-off' }, part.rest),
        el('div', { class: 'inline' }, statePick(is, is.state, (state) => change('/api/notebook/project', { state }), (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; }),
          patternButton(is.pattern, topOf(note), 'button main'), photoButton(note, (image) => change('/api/notebook/photo', { image }), says)),
        says),
    ].filter(Boolean));
  }
  return { count, dom, refresh };
}

/** What a project is, in a line. */
const aboutCraft = (p) => [p.craft, p.tools, p.materials, p.forWhom && w.forWhom(p.forWhom), p.finished ? w.finishedOn(shortDay(localDay(p.finished))) : p.started && w.since(shortDay(localDay(p.started))), p.days > 1 && w.daysOn(p.days)].filter(Boolean).join(' · ');

/** The button that keeps a photo of a project; `put(image)` writes it in its note. */
function photoButton(note, put, says) {
  if (book.readOnly) return null;
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/avif', hidden: true, on: { change: async () => {
    const [photo] = file.files;
    file.value = '';
    if (!photo) return;
    says.textContent = '';
    try {
      await put(await keepImage(note, photo));
    } catch (e) {
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  } } });
  return [file, el('button', { type: 'button', class: 'button small', text: w.addPhoto, on: { click: () => file.click() } })];
}

/** A project on the go: its photo, the row it's on, and its pattern at hand. */
function craftCard(p, folder, change) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const wrong = (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; };
  const none = () => el('span', { class: 'photo none', 'aria-hidden': 'true', text: '🧶' });
  const day = (d) => shortDay(localDay(d));
  const about = aboutCraft(p);
  return el('li', { class: 'project craft', 'data-note': p.note },
    el('a', { class: 'photo', href: to.note(p.note), tabindex: -1, 'aria-hidden': 'true' }, picture(p.cover, '', none)),
    el('div', { class: 'inside' },
      el('a', { class: 'title', href: to.note(p.note), text: p.name }),
      about ? el('span', { class: 'soft small', text: about }) : null,
      p.still ? el('span', { class: 'still', text: w.still(p.still) }) : null,
      leftOff(p.note, p).dom(),
      p.leftOff.length ? el('div', { class: 'part' }, p.leftOff.map((l) => el('span', { text: l }))) : null,
      p.update ? el('div', { class: 'part' }, el('span', { class: 'soft small', text: `${w.lastUpdate} · ${day(p.update.date)}` }), el('span', { text: p.update.text })) : null,
      el('div', { class: 'foot' }, statePick(p, p.state, (state) => change('/api/notebook/project', p.note, { state }), wrong),
        el('span', { class: 'inline' }, patternButton(p.pattern, folder, 'button small'), photoButton(p.note, (image) => change('/api/notebook/photo', p.note, { image }), says))),
      says));
}

/** The buttons that make a project, a pattern or an idea, and their form. `start(pattern)` opens the project's for a pattern. */
function craftMaker(folder, p, says) {
  let on = null;
  const known = [...new Set([...p.crafts, ...w.someCrafts])];
  const list = el('datalist', { id: 'crafts-known' }, known.map((c) => el('option', { value: c })));
  const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 80, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
  const title = input(w.noteName);
  const craft = input(w.whichCraft, { list: 'crafts-known' });
  const whom = input(w.forWho);
  const url = input(w.patternUrl, { maxlength: 300 });
  const pattern = el('select', { 'aria-label': w.pattern, on: { change: () => {
    url.hidden = pattern.value !== 'url';
    const chosen = p.patterns.find((x) => x.at === pattern.value);
    if (chosen?.craft && !craft.value) craft.value = chosen.craft;
    if (!url.hidden) url.focus();
  } } }, el('option', { value: '', text: w.noPattern }), el('option', { value: 'url', text: w.fromWeb }), p.patterns.length ? el('optgroup', { label: w.patterns }, p.patterns.map((x) => el('option', { value: x.at, text: x.name }))) : null);
  const save = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    says.textContent = '';
    const web = !url.hidden;
    try {
      location.hash = to.note((await ask('/api/notebook/add-craft', { divider: folder, kind: on, title: title.value, ...(on === 'idea' ? {} : { craft: craft.value, url: web ? url.value : '' }), ...(on === 'project' ? { for: whom.value, pattern: web ? '' : pattern.value } : {}) })).note);
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, title, craft, whom, pattern, url, save, list);
  const show = (kind) => {
    on = kind;
    for (const [k, b] of buttons) b.setAttribute('aria-expanded', String(k === on));
    form.hidden = !on;
    craft.hidden = on === 'idea';
    whom.hidden = pattern.hidden = on !== 'project';
    url.hidden = on !== 'pattern' && !(on === 'project' && pattern.value === 'url');
    says.textContent = '';
    if (on) title.focus();
  };
  const buttons = new Map((book.readOnly ? [] : p.makes).map((k) => [k, el('button', { type: 'button', class: 'button small', text: `+ ${w.craftKinds[k]}`, 'aria-expanded': 'false', on: { click: () => show(on === k ? null : k) } })]));
  const start = buttons.has('project') ? (x) => {
    pattern.value = x.at;
    craft.value = x.craft;
    title.value = x.name;
    show('project');
    form.scrollIntoView({ block: 'center' });
    title.select();
  } : null;
  return { buttons: [...buttons.values()], form, start };
}

/** Crafts: what is on the go, with the row it's on, what is waiting, what is finished, and what to start from. */
async function showCrafts(folder, mine) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const body = el('div', {});
  const change = async (url, note, sent) => {
    await ask(url, { note, ...sent });
    if (await draw()) [...body.querySelectorAll('[data-note]')].find((x) => x.dataset.note === note)?.querySelector('a:not([tabindex])').focus();
  };
  let make = null;
  const draw = async () => {
    const p = await ask(`/api/notebook/crafts?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return false;
    make ??= craftMaker(folder, p, says);
    const by = (...states) => p.projects.filter((x) => states.includes(x.state));
    const [now, waiting, finished] = [by('now'), by('other', 'paused'), by('finished')];
    const part = (name, all, inside) => (all.length ? el('section', {}, el('h2', {}, name, el('span', { class: 'soft', text: ` ${all.length}` })), inside) : null);
    const gallery = el('ul', { class: 'cards made' });
    const done = (x) => el('li', { 'data-note': x.note }, el('a', { href: to.note(x.note) },
      el('span', { class: 'photo' }, picture(x.cover, '', () => el('span', { class: 'thumb', 'aria-hidden': 'true', text: '🧶' }))),
      el('span', { class: 'title', text: x.name }), el('span', { class: 'soft by', text: [x.finished && shortDay(localDay(x.finished)), x.craft].filter(Boolean).join(' · ') })),
      statePick(x, x.state, (state) => change('/api/notebook/project', x.note, { state }), (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; }));
    gallery.append(...finished.slice(0, SHOWN).map(done));
    const all = finished.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(finished.length), on: { click: () => {
      gallery.append(...finished.slice(SHOWN).map(done));
      all.remove();
      gallery.children[SHOWN].querySelector('a').focus();
    } } }) : null;
    body.replaceChildren(...[
      p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
      part(w.states.now, now, el('ul', { class: 'projects crafts' }, now.map((x) => craftCard(x, folder, change)))) ?? el('p', { class: 'soft', text: w.noProjectsOn }),
      part(w.waitingOnes, waiting, el('ul', { class: 'projects' }, waiting.map((x) => project(x, x.state, change)))),
      part(w.states.finished, finished, [gallery, all]),
      p.patterns.length || p.materials.length ? el('div', { class: 'pair' },
        part(w.patterns, p.patterns, el('ul', { class: 'list' }, p.patterns.map((x) => el('li', {}, el('div', { class: 'row' },
          el('div', { class: 'name' }, el('a', { href: /\.pdf$/i.test(x.at) ? to.book(x.at) : to.note(x.at), text: x.name }), el('span', { class: 'around', text: [x.craft, x.difficulty, x.designer].filter(Boolean).join(' · ') })),
          make.start ? el('button', { type: 'button', class: 'plain small', text: w.startIt, 'aria-label': `${w.startIt}: ${x.name}`, on: { click: () => make.start(x) } }) : null))))),
        part(w.materials, p.materials, el('ul', { class: 'list' }, p.materials.map((n) => row(n))))) : null,
      part(w.ideas, p.ideas, el('ul', { class: 'sheets' }, p.ideas.slice(0, SHOWN).map(sheet))),
      ...p.others.map(chapter),
    ].flat().filter(Boolean));
    return true;
  };
  if (!(await draw())) return;
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), el('div', { class: 'makes' }, make.buttons)), make.form, says, body);
}

/** What is typed straight into a note, a field at a time: kept when it's left, and before the page is. */
function keepsTyped(says) {
  let saves = Promise.resolve();
  let wrong = null;
  let told = false;
  /** `save` is given the new text and the one before; `long` for one with lines. */
  const field = (label, value, save, long = false) => {
    if (book.readOnly) return value ? el('p', { class: 'typed-here', text: value }) : null;
    const box = el(long ? 'textarea' : 'input', { ...(long ? { rows: 1 } : { type: 'text', autocomplete: 'off', maxlength: 200 }), class: 'typed-here', 'aria-label': label, placeholder: long ? label : null });
    box.value = value;
    let was = value;
    box.addEventListener('change', () => {
      saves = saves.then(async () => {
        const next = box.value.trim();
        if (next === was) {
          if (wrong === box) wrong = null;
          return;
        }
        try {
          await save(next, was);
          was = next;
          if (wrong === box) wrong = null;
          says.className = 'status';
          says.textContent = w.savedIt;
        } catch (e) {
          wrong = box;
          told = false;
          says.className = 'status bad';
          says.textContent = e instanceof TypeError ? w.failed : e.message;
          box.after(says);
        }
      });
    });
    return box;
  };
  /** False once for what couldn't be saved: the reason is next to it, and the text can still be copied. */
  const settle = async () => {
    if (document.activeElement?.matches('.typed-here')) document.activeElement.blur();
    await saves;
    if (!wrong?.isConnected || told) return true;
    told = true;
    wrong.scrollIntoView({ block: 'center' });
    return false;
  };
  return { field, settle, live: { leave: settle, close() {}, get stuck() { return Boolean(wrong?.isConnected); } } };
}

const hours = (n) => `${n.toLocaleString(locale(), { maximumFractionDigits: 1 })} h`;
const lasting = (minutes) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');

/** Seven days as bars, with the habit's own marks as lines. A day with nothing recorded is empty, not zero. */
function weekBars(name, week, valueOf, says, marks, extra = () => []) {
  const values = week.map(valueOf);
  const known = values.filter((v) => v !== undefined);
  const most = Math.max(1, ...known, ...marks.map((m) => m.at)) * 1.08;
  const lines = marks.map((m) => {
    const line = el('span', { class: 'bar-mark' }, el('span', { text: `${m.name} ${says(m.at)}` }));
    line.style.setProperty('--at', m.at / most);
    return line;
  });
  const today = dayOf(new Date());
  const bars = week.map((d, i) => {
    const date = localDay(d.date);
    const more = extra(d);
    const said = [longDay(d.date), values[i] === undefined ? w.notRecorded : says(values[i]), ...more].join(' · ');
    const bar = el('span', { class: 'bar-fill' });
    if (values[i] !== undefined) bar.style.setProperty('--at', values[i] / most);
    return el('li', { class: d.date === today ? 'bar-now' : '' }, el(d.note ? 'a' : 'span', { ...(d.note ? { href: to.note(d.note) } : { tabindex: 0, role: 'img' }), class: 'bar-day', 'aria-label': said, title: said },
      el('span', { class: 'bar-room' }, values[i] === undefined ? null : bar, el('span', { class: 'bar-value', text: values[i] === undefined ? '–' : says(values[i]).replace(/ h$/, '') })),
      el('span', { text: date.toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 3) }), el('span', { class: 'bar-did', 'aria-hidden': 'true', text: '●'.repeat(Math.min(more.length, 4)) })));
  });
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return el('section', { class: 'bar-chart' }, el('h3', { text: name }),
    el('p', { class: 'soft small', text: known.length ? w.meanOf(says(mean), known.length, week.length) : w.noneRecorded }),
    el('div', { class: 'bar-plot' }, ...lines, el('ul', {}, bars)));
}

async function showHealth(folder, mine) {
  const thisMonth = dayOf(new Date()).slice(0, 7);
  const [p, today] = await Promise.all([ask(`/api/notebook/health?folder=${encodeURIComponent(folder)}&month=${months.get(folder) ?? thisMonth}`), ask('/api/today').catch(() => null)]);
  if (mine !== turn) return;
  const says = el('p', { class: 'status', role: 'status' });
  const typed = keepsTyped(says);
  const steps = (n) => Math.round(n).toLocaleString(locale(), { useGrouping: true });

  // The habits about health, as on Today.
  const chips = el('ul', { class: 'chips', 'aria-label': w.habits });
  const chipsSay = el('p', { class: 'status bad', role: 'status' });
  const fillChips = (d) => chips.replaceChildren(...d.habits.filter((h) => p.habits.includes(h.property) && h.input !== 'text').map((h) => habit(h, async (_, sent) => {
    try {
      await ask('/api/notebook/habit', { date: d.date, ...sent });
      const next = await ask('/api/today');
      if (mine !== turn) return;
      chipsSay.textContent = '';
      fillChips(next);
      chips.querySelector(`[data-key="habit ${sent.property}"]`)?.focus();
    } catch (e) {
      chipsSay.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  })));
  if (today) fillChips(today);

  const week = el('section', {}, el('h2', { text: w.lastWeek }), chips.children.length ? chips : null, chipsSay,
    el('div', { class: 'pair' }, weekBars(w.stepsName, p.week, (d) => d.steps, steps, p.marks.steps, (d) => d.workouts), weekBars(w.sleepName, p.week, (d) => d.sleep, hours, p.marks.sleep)),
    p.week.some((d) => d.workouts.length) ? el('p', { class: 'soft small', text: `● ${w.aWorkout}` }) : null);

  const energy = (x) => {
    const buttons = [1, 2, 3, 4, 5].map((n) => el('button', { type: 'button', 'aria-label': `${w.energy} ${n}/5`, text: String(n), on: { click: async () => {
      const next = x.energy === n ? 0 : n;
      try {
        await ask('/api/notebook/training', { date: x.date, n: x.n ?? 0, energy: next });
        x.energy = next;
        x.n ??= 0;
        press();
        if (says.previousElementSibling === group) says.textContent = '';
      } catch (e) {
        says.className = 'status bad';
        says.textContent = e instanceof TypeError ? w.failed : e.message;
        group.after(says);
      }
    } } }));
    const press = () => buttons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(x.energy === i + 1));
      b.classList.toggle('up-to', i < (x.energy ?? 0));
    });
    press();
    const group = el('div', { class: 'energy', role: 'group', 'aria-label': w.energy }, el('span', { class: 'soft small', text: w.energy }), buttons);
    return group;
  };
  // What the phone recorded and a workout of the plan, as one entry of the log.
  const joins = (x) => {
    const names = (p.routine?.plan ?? []).map((y) => y.name);
    // A workout of the plan written by itself, on a day the phone recorded too.
    const own = x.beside && names.find((y) => y.toLowerCase() === x.title.toLowerCase());
    if (book.readOnly || !(own || (x.record && (names.length || x.plan)))) return null;
    const says = el('span', { class: 'status bad', role: 'alert' });
    const join = async (name, on) => {
      on.disabled = true;
      says.textContent = '';
      try {
        await ask('/api/notebook/plan-join', { divider: folder, date: x.date, n: x.n ?? 0, name, was: x.words });
        await again();
      } catch (e) {
        on.disabled = false;
        if (!own) on.value = x.plan ?? '';
        says.textContent = e instanceof TypeError ? w.failed : e.message;
      }
    };
    if (own) return el('div', { class: 'plan-join' }, el('button', { type: 'button', class: 'button small', text: w.joinRecord(x.beside), on: { click: (e) => void join(own, e.target) } }), says);
    const pick = el('select', { 'aria-label': w.joinedTo, on: { change: () => void join(pick.value, pick) } },
      el('option', { value: '', text: x.plan ? w.notJoined : w.joinPlan }), [...new Set([...(x.plan ? [x.plan] : []), ...names])].map((y) => el('option', { value: y, text: y })));
    pick.value = x.plan ?? '';
    return el('div', { class: 'plan-join' }, pick, says);
  };
  const workout = (m) => (x) => el('li', { class: 'workout' },
    el('div', { class: 'workout-top' }, el('span', { class: 'soft', text: localDay(x.date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }) }), el('strong', { text: x.title || w.aWorkout }),
      !m.log ? null : book.readOnly ? (x.energy ? el('span', { class: 'soft', text: `${w.energy} ${x.energy}/5` }) : null) : energy(x)),
    m.log ? joins(x) : null,
    m.log ? typed.field(w.howItWent, x.words, async (words, was) => {
      await ask('/api/notebook/training', { date: x.date, n: x.n ?? 0, words, was });
      x.n ??= 0;
      x.words = words;
    }, true) : null);

  // The month, with its workouts and what its own note asks for.
  const title = el('h2', { 'aria-live': 'polite' });
  const grid = el('div', {});
  const under = el('div', {});
  const did = el('div', {});
  const written = el('div', {});
  const monthName = (m) => localDay(`${m}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
  const drawMonth = (m) => {
    months.set(folder, m.month);
    title.textContent = monthName(m.month);
    back.disabled = after.disabled = m.month === thisMonth;
    under.replaceChildren();
    const sum = (x) => [w.workoutsCount(x.sessions), x.minutes && lasting(x.minutes)].filter(Boolean).join(' · ');
    grid.replaceChildren(el('p', {}, el('strong', { text: sum(m) }), el('span', { class: 'soft', text: ` — ${monthName(m.before.month)}: ${sum(m.before)}` })),
      monthGrid(m.month, m.days.map((d) => ({ date: d.date, note: d.note, text: [d.period && '🩸', d.workouts.length && `🏋️ ${d.workouts.length}`, d.steps !== undefined && `👣 ${steps(d.steps)}`, d.sleep !== undefined && `😴 ${hours(d.sleep)}`].filter(Boolean).join('\n'),
        said: [d.period && w.period, ...d.workouts, d.steps !== undefined && `${w.stepsName} ${steps(d.steps)}`, d.sleep !== undefined && `${w.sleepName} ${hours(d.sleep)}`].filter(Boolean).join(', ') })), (date) => under.replaceChildren(emptyDay(date))),
      el('p', { class: 'soft small', text: [`🏋️ ${w.workouts}`, `👣 ${w.stepsName}`, `😴 ${w.sleepName}`, m.days.some((d) => d.period) && `🩸 ${w.period}`].filter(Boolean).join(' · ') }));
    const list = el('ul', { class: 'workouts' }, m.workouts.slice(0, 5).map(workout(m)));
    const all = m.workouts.length > 5 ? el('button', { type: 'button', class: 'plain', text: w.wholeMonth, on: { click: () => {
      list.append(...m.workouts.slice(5).map(workout(m)));
      all.remove();
    } } }) : null;
    did.replaceChildren(...[el('h2', {}, w.workouts, m.log ? el('a', { class: 'small open-note', href: to.note(m.log), text: w.openNote }) : null), m.workouts.length ? list : el('p', { class: 'soft', text: w.noWorkouts }), all].filter(Boolean));
    const own = m.own;
    const fill = (sent) => (value, was) => ask('/api/notebook/month-note', { note: own.note, ...sent, value, was });
    written.replaceChildren(...(own ? [el('h2', {}, w.monthNotes(monthName(m.month)), el('a', { class: 'small open-note', href: to.note(own.note), text: w.openNote })),
      el('div', { class: 'measures' }, own.fields.map((f) => el('label', {}, el('span', { text: f.name }), typed.field(f.name, f.value, fill({ field: f.name }))))),
      own.felt === null ? null : el('label', { class: 'felt' }, el('span', { text: w.howFelt }), typed.field(w.howFelt, own.felt, fill({}), true))].filter(Boolean) : []));
  };
  let asked = 0;
  const go = async (month) => {
    const now = ++asked;
    try {
      if (!(await typed.settle())) return;
      const m = await ask(`/api/notebook/health-month?month=${month}`);
      if (mine === turn && now === asked) drawMonth(m);
    } catch (e) {
      under.replaceChildren(failed(e));
    }
  };
  const by = (n) => () => {
    const [y, mo] = months.get(folder).split('-').map(Number);
    void go(dayOf(new Date(y, mo - 1 + n, 1)).slice(0, 7));
  };
  const arrow = (text, label, n) => el('button', { type: 'button', class: 'button arrow', 'aria-label': label, title: label, text, on: { click: by(n) } });
  const after = arrow('›', w.monthAfter, 1);
  const back = el('button', { type: 'button', class: 'button', text: w.thisMonth, on: { click: () => void go(thisMonth) } });
  drawMonth(p.month);

  const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 100, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
  const day = (value) => el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay, value });

  const med = p.medication;
  const what = el('select', { 'aria-label': w.whatChanged }, Object.entries(w.medChanges).map(([value, text]) => el('option', { value, text })));
  const [medName, medMore, medDay] = [input(w.medication), input(w.medMore, { maxlength: 200 }), day(dayOf(new Date()))];
  const changed = asking(w.addChange, async () => {
    await ask('/api/notebook/medication', { note: med.note, what: what.value, name: medName.value, more: medMore.value, date: medDay.value });
    // What is being written elsewhere on the page is kept before it's drawn again.
    if (await typed.settle()) await route(true);
  }, what, medName, medMore, medDay);
  const table = (t) => el('div', { class: 'wide-table' }, el('table', { class: 'plain-table' }, el('thead', {}, el('tr', {}, t.head.map((h) => el('th', { scope: 'col', text: h })))), el('tbody', {}, t.rows.map((r) => el('tr', {}, t.head.map((_, i) => el('td', { text: r[i] ?? '' })))))));
  const part = (name, note, ...inside) => el('section', {}, el('h2', {}, name, note ? el('a', { class: 'small open-note', href: to.note(note), text: w.openNote }) : null), ...inside);
  const nothing = () => el('p', { class: 'soft', text: w.emptySheet });

  const [visit, visitDay, specialty] = [input(w.whoWith, { maxlength: 80 }), day(''), input(w.specialty)];
  const { coming, past, calendar } = p.appointments;
  const hour = el('input', { type: 'time', 'aria-label': w.atHour, title: w.atHour, on: { input: () => { long.hidden = !hour.value; } } });
  const long = el('select', { 'aria-label': w.howLong, title: w.howLong, hidden: true }, [15, 30, 45, 60, 90, 120, 180].map((n) => el('option', { value: n, text: w.minutesLong(n) })));
  long.value = 60;
  const place = input(w.atPlace, { maxlength: 200 });
  const goes = calendar ? el('input', { type: 'checkbox', checked: true }) : null;
  const visiting = asking(w.addAppointment, async () => {
    location.hash = to.note((await ask('/api/notebook/add-appointment', { divider: folder, title: visit.value, date: visitDay.value, time: hour.value, minutes: Number(long.value), place: place.value, specialty: specialty.value, ...(goes ? { calendar: goes.checked } : {}) })).note);
  }, visit, visitDay, hour, long, place, specialty, goes ? el('label', { class: 'goes' }, goes, w.inCalendar(calendar)) : null);
  const appointment = (says2, key) => (a) => el('li', {}, el('a', { class: 'row', href: to.note(a.note) }, el('span', { class: 'name' }, a.name, a.specialty || a.time || a.place || a.cancelled ? el('span', { class: 'around', text: [a.cancelled ? w.wasCancelled : '', a.time, a.place, a.specialty].filter(Boolean).join(' · ') }) : null), el('span', { class: 'when', text: a.date ? shortDay(localDay(a.date)) : '' })),
    a[key].length ? el('div', { class: 'asks' }, el('span', { class: 'soft small', text: says2 }), el('ul', {}, a[key].map((x) => el('li', { text: x })))) : null);

  // What the page changes is read again, with what is being typed elsewhere on it kept.
  const again = async () => { if (await typed.settle()) await route(true); };
  const shortWeekday = (d) => localDay(d).toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 3);
  const lastDays = p.week.map((d) => d.date);
  const task = el('select', { 'aria-label': w.whichTask });
  const following = asking(w.followTask, async () => {
    await ask('/api/notebook/follow', { title: task.value });
    await again();
  }, task);
  following.button?.addEventListener('click', async () => {
    if (following.form.hidden || task.options.length) return;
    try {
      const all = await ask('/api/notebook/follow');
      const group = (label, repeats) => { const its = all.filter((t) => t.repeats === repeats); return its.length ? el('optgroup', { label }, its.map((t) => el('option', { value: t.title, text: t.title }))) : null; };
      task.append(...[el('option', { value: '', text: all.length ? w.whichTask : w.noTaskToFollow }), group(w.repeating, true), group(w.onlyOnce, false)].filter(Boolean));
      task.focus();
    } catch (err) {
      following.wrong.textContent = err instanceof TypeError ? w.failed : err.message;
    }
  });
  const unfollow = (t) => el('button', { type: 'button', class: 'take-out', 'aria-label': w.unfollow(t.name), title: w.unfollow(t.name), text: '×', on: { click: async (e) => {
    e.currentTarget.disabled = true;
    try { await ask('/api/notebook/follow', { title: t.name, off: true }); await again(); } catch (err) { following.wrong.textContent = err instanceof TypeError ? w.failed : err.message; }
  } } });
  const ticked = !p.ticks.length && book.readOnly ? null : el('section', {}, el('h2', { text: w.theHabits }),
    p.ticks.length ? el('ul', { class: 'seven-days' }, p.ticks.map((t) => el('li', {},
      el('span', { class: 'seven-name' }, el('strong', { text: t.name }), el('span', { class: 'soft small', text: `${w.ofSeven(t.days.filter(Boolean).length)} · ${w.thisMonthToo(t.month)}` })),
      el('span', { class: 'seven', role: 'img', 'aria-label': lastDays.map((d, i) => `${longDay(d)}: ${t.days[i] === null ? w.notRecorded : t.days[i] ? w.done : w.notYet}`).join(', ') },
        t.days.map((x, i) => el('span', { class: x ? 'yes' : x === null ? 'none' : '', title: longDay(lastDays[i]), text: shortWeekday(lastDays[i]).slice(0, 1).toUpperCase() }))),
      t.task && !book.readOnly ? unfollow(t) : null))) : null,
    following.button, following.form, following.wrong,
    book.readOnly ? null : el('p', { class: 'small' }, el('a', { href: '#/habits', text: w.linkHabit })));

  const c = p.course;
  const [first, last] = [day(dayOf(new Date())), day(dayOf(new Date()))];
  for (const [input_, name] of [[first, w.firstDay], [last, w.lastDay]]) { input_.max = dayOf(new Date()); input_.title = name; input_.setAttribute('aria-label', name); }
  first.addEventListener('change', () => { if (last.value < first.value) last.value = first.value; });
  const had = el('select', { 'aria-label': w.period }, el('option', { value: '', text: w.hadIt }), el('option', { value: 'off', text: w.notIt }));
  const period = asking(w.addPeriod, async () => {
    await ask('/api/notebook/period', { from: first.value, to: last.value, ...(had.value ? { off: true } : {}) });
    await again();
  }, had, el('label', { class: 'dated' }, el('span', { text: w.firstDay }), first), el('label', { class: 'dated' }, el('span', { text: w.lastDay }), last));
  period.form.classList.add('period-form');
  const span = (x) => (x.start === x.end ? shortDay(localDay(x.start)) : `${shortDay(localDay(x.start))} – ${shortDay(localDay(x.end))}`);
  const lateDays = c?.next && c.next < dayOf(new Date()) ? Math.round((localDay(dayOf(new Date())) - localDay(c.next)) / 86_400_000) : 0;
  const bar = () => {
    const of = Math.max(c.length, c.day);
    return el('div', { class: 'cycle-bar', role: 'img', 'aria-label': w.cycleBar(c.day, c.length, c.bleeding) }, Array.from({ length: of }, (_, i) => el('span', { class: [i < c.bleeding ? 'on' : '', i + 1 === c.day ? 'now' : ''].join(' ').trim() })));
  };
  const went = (name, x) => {
    const said = [x?.sleep !== undefined && w.sleepIs(hours(x.sleep)), x?.energy !== undefined && w.energyIs(x.energy.toLocaleString(locale()))].filter(Boolean).join(' · ');
    return said ? el('li', {}, el('span', { text: name }), el('span', { class: 'soft', text: said })) : null;
  };
  const both = c ? [went(w.duringIt, c.during), went(w.otherDays, c.others)] : [];
  // Not everyone has one: it goes from everywhere, and nothing written is lost.
  const hiding = (hidden, label, name) => el('button', { type: 'button', class: `plain small${hidden ? ' open-note' : ''}`, 'aria-label': name, text: label, on: { click: async (e) => {
    e.target.disabled = true;
    try {
      await ask('/api/notebook/cycle', { hidden });
      if (!hidden) return void await again();
      const back = hiding(false, w.showAgain, w.showAgain);
      cycle.replaceChildren(el('h2', { text: w.cycle }), el('p', { class: 'soft', role: 'status', text: w.cycleHidden }), back);
      back.focus();
    } catch (err) {
      e.target.disabled = false;
      period.wrong.textContent = err instanceof TypeError ? w.failed : err.message;
      if (!period.wrong.isConnected) cycle.append(period.wrong);
    }
  } } });
  const cycle = c ? el('section', {}, el('h2', {}, w.cycle, book.readOnly ? null : hiding(true, w.hideIt, w.hideCycle)),
    c.day ? el('p', { class: 'cycle-now' }, el('strong', { text: c.periodDay ? w.periodDay(c.periodDay) : w.cycleDay(c.day) }), c.next ? el('span', { class: 'soft', text: ` · ${w.nextOne(shortDay(localDay(c.next)))}${lateDays ? ` (${w.lateBy(lateDays)})` : ''}` }) : null) : null,
    c.day && c.length ? bar() : null,
    c.periods.length ? el('p', { class: 'soft small', text: `${w.lastOnes}: ${[...c.periods.map(span), ...(c.length ? [w.cyclesOf(c.length)] : [])].join(' · ')}` }) : el('p', { class: 'soft', text: w.noPeriods }),
    c.phoneHasNone ? el('p', { class: 'soft small', text: w.phoneHasNone }) : null,
    c.length ? null : el('p', { class: 'soft small', text: w.needTwo }),
    // Only with both to look at: one alone says nothing.
    both.every(Boolean) ? el('ul', { class: 'went' }, both) : null,
    c.property ? [period.button, period.form, period.wrong] : book.readOnly ? null : el('p', { class: 'small' }, `${w.chooseProperty} `, el('a', { href: '#/structure', text: w.toCycle }))) : null;

  // The plan: a workout a line, today's open.
  const plan = p.routine?.plan ?? [];
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, long: new Date(2024, 0, d || 7).toLocaleDateString(locale(), { weekday: 'long' }) }));
  const workoutForm = (label, x, at) => {
    const name = input(w.workoutName, { maxlength: 80, value: x?.name ?? '' });
    const boxes = weekdays.map(({ d, long }) => el('label', { class: 'day-box' }, el('input', { type: 'checkbox', value: String(d), checked: Boolean(x?.days.includes(d)) }), el('span', { text: long.slice(0, 3), title: long })));
    const exercises = el('textarea', { rows: 5, maxlength: 5000, 'aria-label': w.exercisesHint, placeholder: w.exercisesHint, value: x?.exercises.join('\n') ?? '' });
    const made = asking(label, async () => {
      await ask('/api/notebook/plan', { divider: folder, ...(x ? { at, was: x.name } : {}), name: name.value, days: boxes.map((b) => b.querySelector('input')).filter((b) => b.checked).map((b) => Number(b.value)), exercises: exercises.value });
      await again();
    }, name, el('fieldset', { class: 'day-boxes' }, el('legend', { class: 'soft small', text: w.planDays }), boxes), exercises,
    x ? el('button', { type: 'button', class: 'button', text: w.takeOut, on: { click: async () => {
      try {
        await ask('/api/notebook/plan', { divider: folder, at, was: x.name, remove: true });
        await again();
      } catch (e) { made.wrong.textContent = e instanceof TypeError ? w.failed : e.message; }
    } } }) : '');
    made.form.classList.add('workout-form');
    return made;
  };
  const planned = (x, at) => {
    const now = x.days.includes(new Date().getDay()) && !x.done;
    const change = workoutForm(w.changeWorkout, x, at);
    change.button?.classList.remove('adds');
    const did = book.readOnly || x.done?.date === dayOf(new Date()) ? null : el('button', { type: 'button', class: `button small${now ? ' main' : ''}`, text: w.didIt, on: { click: async (e) => {
      e.target.disabled = true;
      try {
        await ask('/api/notebook/plan-done', { divider: folder, name: x.name, date: dayOf(new Date()) });
        await again();
      } catch (err) {
        e.target.disabled = false;
        change.wrong.textContent = err instanceof TypeError ? w.failed : err.message;
      }
    } } });
    const names = x.days.map((d) => weekdays.find((y) => y.d === d).long).map((l) => l.replace(/-feira$/, '')).join(', ');
    return el('li', { class: x.done ? 'done' : '' }, el('details', { open: now },
      el('summary', {}, el('span', { class: 'plan-sign', 'aria-hidden': 'true', text: x.done ? '✓' : '○' }), el('span', { class: 'plan-name' }, el('strong', { text: x.name }), el('span', { class: 'soft small', text: (names || w.anyDay).replace(/^./, (l) => l.toUpperCase()) })),
        x.done ? el('span', { class: 'soft small', text: [w.doneOn(localDay(x.done.date).toLocaleDateString(locale(), { weekday: 'long' }).replace(/-feira$/, '')), x.done.energy && `${w.energy.toLowerCase()} ${x.done.energy}/5`].filter(Boolean).join(' · ') }) : null),
      x.exercises.length ? el('ul', { class: 'said-lines' }, x.exercises.map((e) => el('li', { text: e }))) : el('p', { class: 'soft', text: w.noExercises }),
      el('div', { class: 'plan-does' }, did, change.button), change.form, change.wrong));
  };
  const adding = workoutForm(w.addWorkout);
  // A plan in blocks: the next one starts after saying what happens to this one.
  const starting = () => {
    const next = p.routine?.next;
    if (!next || book.readOnly) return null;
    const wrong = el('p', { class: 'status bad', role: 'status' });
    const show = (on) => { sure.hidden = !on; button.setAttribute('aria-expanded', String(on)); };
    const button = el('button', { type: 'button', class: 'button small', text: w.nextBlock, 'aria-expanded': 'false', on: { click: () => show(sure.hidden) } });
    const sure = el('div', { class: 'next-block', hidden: true }, el('p', { text: w.nextBlockSays(next) }), el('div', { class: 'plan-does' },
      el('button', { type: 'button', class: 'button small main', text: w.startBlock, on: { click: async (e) => {
        e.target.disabled = true;
        try {
          await ask('/api/notebook/plan-next', { divider: folder, next });
          await again();
        } catch (err) {
          e.target.disabled = false;
          wrong.textContent = err instanceof TypeError ? w.failed : err.message;
        }
      } } }), el('button', { type: 'button', class: 'button small', text: w.notNowBlock, on: { click: () => { show(false); button.focus(); } } })));
    return el('div', { class: 'starts-block' }, button, sure, wrong);
  };
  const routine = plan.length ? el('section', {}, el('h2', {}, w.plan, el('a', { class: 'small open-note', href: to.note(p.routine.note), text: w.openNote })),
    el('p', { class: 'soft small', text: [p.routine.block, w.planDone(plan.filter((x) => x.done).length, plan.length)].filter(Boolean).join(' · ') }), el('ul', { class: 'plan' }, plan.map(planned)), adding.button, adding.form, adding.wrong, starting())
    : p.routine || !book.readOnly ? part(w.plan, p.routine?.note, p.routine?.words.length ? el('ul', { class: 'said-lines' }, p.routine.words.map((x) => el('li', { text: x }))) : null, adding.button, adding.form, adding.wrong, starting()) : null;

  const phone = folded(w.phoneFiles, p.phone);
  phone?.querySelector('summary').after(el('p', { class: 'soft small', text: w.phoneOnly }));
  turnTo(`in:${folder}`, colour(folder), folderTop(folder),
    p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
    week,
    el('div', { class: 'pair' }, ticked, cycle),
    el('div', { class: 'month' }, arrow('‹', w.monthBefore, -1), title, after, back), el('div', { class: 'health-month' }, grid), under,
    el('div', { class: 'pair beside-workouts' }, did, el('div', {},
      routine,
      p.goals ? part(w.goals, p.goals.note, p.goals.table ? table(p.goals.table) : nothing()) : null)),
    written,
    el('div', { class: 'pair' },
      med ? el('section', {}, el('h2', {}, w.medication, el('a', { class: 'small open-note', href: to.note(med.note), text: w.openNote })), med.now ? table(med.now) : nothing(),
        med.changes.length ? el('ul', { class: 'said-lines' }, med.changes.map((x) => el('li', {}, el('span', { class: 'soft', text: `${shortDay(localDay(x.date))} · ` }), x.text))) : null, changed.button, changed.form, changed.wrong) : null,
      el('section', {}, el('h2', { text: w.appointments }), coming.length ? el('ul', { class: 'list' }, coming.map(appointment(w.toAsk, 'questions'))) : el('p', { class: 'soft', text: w.noAppointments }),
        visiting.button, visiting.form, visiting.wrong, folded(w.pastOnes, past, appointment(w.nextSteps, 'next')))),
    p.others.length ? [el('h2', { text: w.otherNotes }), el('ul', { class: 'list' }, p.others.map((n) => row(n)))] : null,
    folded(w.monthFiles, p.months), phone);
  live = typed.live;
}

/** A button that opens a small form; `send` does what it's for. */
function asking(label, send, ...fields) {
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const save = el('button', { class: 'button main', text: w.save });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    wrong.textContent = '';
    try {
      await send();
    } catch (err) {
      wrong.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, fields, save);
  const button = book.readOnly ? null : el('button', { type: 'button', class: 'button small adds', text: label, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    button.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) form.querySelector('input:not([type="date"]), select').focus();
  } } });
  return { button, form, wrong };
}

/**
 * A folder things are drawn from: the day's, as on Today, and on how many days each one came up. `all`: the page's decks;
 * those kept in the same habit share its field, which is in the first one.
 */
function deckPart(d, all, today, choices, changed) {
  const its = new Map(d.all.map((x) => [x.note, x]));
  const sharing = d.habit ? all.filter((x) => x.habit === d.habit) : [];
  const h = sharing[0]?.folder === d.folder ? today?.habits.find((x) => x.property === d.habit && x.input === 'text') : null;
  // The names come from these folders; linked as Today does, for those it knows.
  const linked = new Map((choices[d.habit] ?? []).map((k) => [k.note, k]));
  const known = sharing.length === 1 && linked.size && d.all.every((x) => linked.has(x.note)) ? choices[d.habit]
    : sharing.flatMap((s) => s.all.map((x) => linked.get(x.note) ?? { name: x.name, note: x.note, mark: x.sign || undefined, cover: x.cover, link: `[[${x.name}]]` }));
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const card = !h || (book.readOnly && !h.typed) ? null : habitField(h, async (_, sent) => {
    try {
      await ask('/api/notebook/habit', { date: today.date, ...sent, value: known.find((k) => k.name.toLowerCase() === sent.value.trim().toLowerCase())?.link ?? sent.value });
      wrong.textContent = '';
      await changed();
    } catch (e) {
      wrong.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  }, { [d.habit]: known });
  const lately = d.drawn.filter((x) => !(h && x.date === today.date)).slice(0, 7);
  const groups = Map.groupBy(d.all, (x) => (x.suit ? w.suits[x.suit] : x.group && d.kind === 'runes' ? w.aett(x.group) : x.group));
  const name = el('input', { type: 'text', maxlength: 80, 'aria-label': w.noteName, placeholder: w.noteName, autocomplete: 'off' });
  // With all of them there already, there is nothing to add.
  const whole = d.all.length >= ({ runes: 24, tarot: 78 }[d.kind] ?? Infinity);
  const adding = whole ? null : asking(w.addDrawn[d.kind], async () => {
    location.hash = to.note((await ask('/api/notebook/add-drawn', { divider: d.folder.split('/')[0], deck: d.folder, title: name.value })).note);
  }, name);
  // A sign, or its picture, or its first letter.
  const face = (x) => picture(x.sign ? null : x.cover, 'card-face', () => el('span', { class: 'rune-sign', text: x.sign || x.name.replace(/^\d+\W+/, '')[0] || x.name[0] }));
  return [
    card, wrong,
    d.habit || book.readOnly ? null : el('p', { class: 'soft small' }, `${w.keepDrawn(d.name)} `, el('a', { href: '#/habits', text: w.toHabits })),
    lately.length ? el('p', { class: 'runes-lately' }, el('span', { class: 'soft small', text: w.runesLately }), lately.map((x) => el('a', { href: to.note(x.day), 'aria-label': `${shortDay(localDay(x.date))}: ${its.get(x.note).name}` },
      el('span', { class: 'soft small', text: shortDay(localDay(x.date)) }), ` ${[its.get(x.note).sign, its.get(x.note).name].filter(Boolean).join(' ')}`))) : null,
    ...[...groups].flatMap(([group, those]) => [group ? el('h3', { class: 'aett soft small', text: group }) : null, el('ul', { class: 'rune-grid' }, those.map((x) => el('li', {}, el('a', { href: to.note(x.note), 'aria-label': x.days ? `${x.name}, ${w.cameUp(x.days)}` : x.name, title: x.days ? w.cameUp(x.days) : null },
      face(x), el('span', { class: 'rune-name', text: x.name }), x.days ? el('span', { class: 'rune-days', text: `×${x.days}` }) : null))))]),
    d.all.some((x) => x.days) ? el('p', { class: 'soft small', text: w.runeCount }) : null,
    d.all.length ? null : el('p', { class: 'soft', text: w.noneToDraw[d.kind] }),
    ...(adding ? [adding.button, adding.form, adding.wrong] : []),
  ].filter(Boolean);
}

/** What is drawn, the wheel of the year, practices and study. */
async function showSpirit(folder, mine) {
  const read = () => Promise.all([ask(`/api/notebook/spirit?folder=${encodeURIComponent(folder)}`), ask('/api/today').catch(() => null), ask('/api/notebook/choices').catch(() => ({}))]);
  const first = await read();
  if (mine !== turn) return;
  const [p] = first;
  const says = el('p', { class: 'status', role: 'status' });
  const typed = keepsTyped(says);
  const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 200, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
  const others = (name, ...inside) => el('section', {}, el('h2', { text: name }), ...inside);

  const drawnFrom = p.decks.map(() => el('section', {}));
  const drawDecks = ([{ decks }, today, choices]) => decks.forEach((d, i) => drawnFrom[i]?.replaceChildren(...deckPart(d, decks, today, choices, async () => {
    const next = await read();
    if (mine === turn) drawDecks(next);
  })));
  drawDecks(first);

  const again = async () => {
    if (await typed.settle()) await route(true);
  };
  const [date, moon, kind, title] = [el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay, value: dayOf(new Date()), required: true }),
    el('select', { 'aria-label': w.moonPhase, title: w.moonPhase }, p.moon.names.map((n) => el('option', { value: n, text: `🌙 ${n}` }))), input(w.practiceKind, { maxlength: 60 }), input(w.practiceName, { maxlength: 80 })];
  const what = input(w.practiceAbout, { maxlength: 1000, class: 'what-it-is' });
  moon.selectedIndex = p.moon.today;
  date.addEventListener('change', async () => {
    const on = date.value;
    const said = on && await ask(`/api/notebook/moon?date=${on}`).catch(() => null);
    if (said && date.value === on) moon.selectedIndex = said.phase;
  });
  const practice = asking(w.addPractice, async () => {
    location.hash = to.note((await ask('/api/notebook/add-practice', { divider: folder, title: title.value, date: date.value, type: kind.value, moon: moon.value, about: what.value })).note);
  }, title, date, kind, moon, what);

  // The sabbat most likely being written about: the one that has just been, or is about to be.
  const near = p.wheel?.length ? p.wheel.reduce((a, b) => (nearness(b) < nearness(a) ? b : a)) : null;
  const which = el('select', { 'aria-label': w.whichSabbat }, (p.wheel ?? []).map((s) => el('option', { value: s.note, text: s.name, selected: s === near })));
  const year = input(w.itsYear, { inputmode: 'numeric', maxlength: 4, value: String(near?.year ?? ''), class: 'its-year' });
  which.addEventListener('change', () => { year.value = String(p.wheel.find((s) => s.note === which.value).year); });
  const [did, how] = [input(w.whatDid), el('textarea', { rows: 2, 'aria-label': w.howItWent, placeholder: w.howItWent, maxlength: 5000 })];
  const celebrated = asking(w.addCelebration, async () => {
    await ask('/api/notebook/celebration', { note: which.value, year: year.value, did: did.value, how: how.value });
    await again();
  }, which, year, did, how);

  const sheetName = input(w.noteName, { maxlength: 80 });
  const studied = asking(w.addStudy, async () => { location.hash = to.note((await ask('/api/notebook/add-study', { divider: folder, title: sheetName.value })).note); }, sheetName);
  const few = (all, how2, cls = 'list') => {
    const list = el('ul', { class: cls }, all.slice(0, SHOWN).map(how2));
    const more = all.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(all.length), on: { click: () => {
      list.append(...all.slice(SHOWN).map(how2));
      more.remove();
    } } }) : null;
    return all.length ? [list, more] : [];
  };
  // Which day it is, how far away the next one is, and what is celebrated; the whole line opens its note.
  const day = (s) => (s.next ? `${s.around ? `${w.around} ` : ''}${localDay(s.next).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}` : s.when);
  const told = (n, says, about, last, next) => el('li', { class: next ? 'next' : null }, el('div', { class: 'each-top' }, el('a', { class: 'title', href: to.note(n.note), text: n.name }), el(next ? 'strong' : 'span', { class: next ? 'small' : 'soft small', text: says })),
    about ? el('p', { text: about }) : null, last ? el('span', { class: 'soft small', text: last }) : null);
  const offered = (p.wheel ?? []).filter((s) => s.offered);
  const failed = el('p', { class: 'status bad', role: 'status' });
  const keepAbout = offered.length && !book.readOnly ? el('div', { class: 'keep-about' }, el('button', { type: 'button', class: 'button small', text: w.keepAbout(offered.length), on: { click: async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    failed.textContent = '';
    try {
      for (const s of offered) await ask('/api/notebook/explain', { note: s.note });
      await again();
    } catch (err) {
      failed.textContent = err instanceof TypeError ? w.failed : err.message;
      button.disabled = false;
    }
  } } }), el('p', { class: 'soft small', text: w.keepAboutWhy }), failed) : null;

  const parts = [
    ...p.decks.map((d, i) => [d.folder, d.kind === 'runes' ? w.runes : d.name, drawnFrom[i]]),
    p.wheel && ['wheel', w.celebrations, el('section', {}, el('ol', { class: 'each-one' }, p.wheel.map((s, i) => (i === 0 && s.next ? told(s, `${w.nextUp} · ${day(s)} · ${w.toGo(daysTo(s.next))}`, s.about, s.last, true) : told(s, day(s), s.about, s.last)))),
      p.wheel.length ? [celebrated.button, celebrated.form, celebrated.wrong] : null, keepAbout)],
    p.practices && ['practices', w.practices, el('section', {}, ...few(p.practices, (n) => told({ ...n, name: n.name.replace(/^\d{4}-\d{2}-\d{2}\s*/, '') || n.name }, [n.date ? shortDay(localDay(n.date)) : when(n.changed), n.type, n.moon && `🌙 ${n.moon}`].filter(Boolean).join(' · '), n.about), 'each-one'), practice.button, practice.form, practice.wrong)],
    (p.study || p.studying) && ['study', w.study, el('section', {}, p.studying && (p.studying.text || !book.readOnly) ? el('label', { class: 'studying' }, el('span', { class: 'soft', text: w.studying }), typed.field(w.studying, p.studying.text, async (value, was) => {
      await ask('/api/notebook/studying', { note: p.studying.note, value, was });
    })) : null, says, ...few(p.study ?? [], (n) => row(n)), p.study ? [studied.button, studied.form, studied.wrong] : null)],
  ].filter(Boolean);
  // All of them are on the page, one showing: what is being typed in one stays while another is looked at.
  const body = el('div', { id: 'parts', role: 'tabpanel' }, parts.map(([, , dom]) => dom));
  const go = (key) => {
    shown.set(folder, key);
    parts.forEach(([k, , dom]) => { dom.hidden = k !== key; });
    tabs.show(key);
  };
  const tabs = tabLine(w.whichPart, body, parts, go);
  if (parts.length) go(parts.some(([k]) => k === shown.get(folder)) ? shown.get(folder) : parts[0][0]);
  turnTo(`in:${folder}`, colour(folder), folderTop(folder),
    p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
    tabs.dom, body,
    p.others.length ? others(w.otherNotes, el('ul', { class: 'list' }, p.others.map((n) => row(n)))) : null);
  live = typed.live;
}
const nearness = (s) => (s.next ? Math.min(daysTo(s.next), 365 - daysTo(s.next)) : 999);

/** In a rune's note: the days it was drawn. */
function runeDays(note, mine) {
  const dom = el('div', {});
  const show = async () => {
    const days = await ask(`/api/notebook/drawn?note=${encodeURIComponent(note)}`).catch(() => null);
    if (!days || mine !== turn) return;
    dom.replaceChildren(el('h2', {}, w.daysDrawn, days.length ? el('span', { class: 'soft', text: ` ${days.length}` }) : null), days.length ? daysDrawn({ days: days.map((d) => ({ ...d, with: [] })) }) : el('p', { class: 'soft', text: w.notDrawn }));
  };
  void show();
  return dom;
}

/** The notes that link to this one, each with the words around its link: a few, and the rest when asked. */
function linksHere(note, mine) {
  const dom = el('section', { hidden: true });
  const show = async () => {
    const all = (await ask(`/api/notebook/links-here?note=${encodeURIComponent(note)}`).catch(() => [])).filter((n) => !closed(n.note));
    if (!all.length || mine !== turn) return;
    const line = (n) => row(n, { swatch: true, under: n.says });
    const ul = el('ul', { class: 'list' }, all.slice(0, SHOWN).map(line));
    const rest = all.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(all.length), on: { click: () => {
      ul.append(...all.slice(SHOWN).map(line));
      rest.remove();
      ul.children[SHOWN].querySelector('a').focus();
    } } }) : null;
    dom.replaceChildren(...[el('h2', {}, w.linksHere, el('span', { class: 'soft', text: ` ${all.length}` })), ul, rest].filter(Boolean));
    dom.hidden = false;
  };
  void show();
  return dom;
}

const LOOK_FROM = 12;
/** Short notes to look things up in: what each one says, by name; an encrypted one is a lock that opens Obsidian. */
async function showMisc(folder, mine) {
  const read = (q = '') => ask(`/api/notebook/misc?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(q)}`);
  const p = await read();
  if (mine !== turn) return;
  const all = el('div', {});
  const draw = ({ groups }, q) => {
    const shown = groups.filter((g) => g.notes.length || g.locked.length);
    all.replaceChildren(...(shown.length ? shown.map((g) => el('section', {}, g.name ? el('h2', { text: g.name }) : null, el('ul', { class: 'sheets' }, g.notes.map((n) => sheet(n, false)), g.locked.map(lockedSheet)))) : [el('p', { class: 'soft', role: 'status', text: q ? w.none(q) : w.empty })]));
  };
  draw(p, '');
  let asked = 0;
  const look = p.all <= LOOK_FROM ? null : el('input', { type: 'text', role: 'searchbox', class: 'look-here', 'aria-label': w.lookHere, placeholder: w.lookHere, autocomplete: 'off', on: { input: async () => {
    const now = ++asked;
    const q = look.value.trim();
    await new Promise((done) => setTimeout(done, 150));
    if (now !== asked) return;
    const found = await read(q).catch(() => null);
    if (found && now === asked && mine === turn) draw(found, q);
  } } });
  let told = false;
  const title = el('input', { type: 'text', 'aria-label': w.noteName, placeholder: w.noteName, maxlength: 80, autocomplete: 'off' });
  const where = p.groups.length < 2 ? null : el('select', { 'aria-label': w.whichFolder }, p.groups.map((g) => el('option', { value: g.folder, text: g.name || nameOf(divider(folder)) })));
  const text = el('textarea', { rows: 3, 'aria-label': w.text, placeholder: w.whatToKeep, maxlength: 20000, on: { input: () => { told = false; } } });
  const adding = asking(w.addNote, async () => {
    await ask('/api/notebook/add-misc', { divider: folder, folder: where?.value ?? folder, title: title.value, text: text.value });
    title.value = text.value = '';
    adding.button.click();
    adding.button.focus();
    if (look) look.value = '';
    asked++;
    const next = await read();
    if (mine === turn) draw(next, '');
  }, title, where, text);
  if (adding.button) adding.button.className = 'button main';
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), adding.button), adding.form, adding.wrong,
    p.guides.length ? el('p', { class: 'about' }, p.guides.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null, look, all);
  // What was typed and not saved isn't lost by turning the page without a word.
  live = { leave: async () => {
    if (adding.form.hidden || told || !text.value.trim()) return true;
    told = true;
    adding.wrong.textContent = w.notKept;
    text.focus();
    return false;
  }, close() {}, get stuck() { return Boolean(!adding.form.hidden && text.isConnected && text.value.trim()); } };
}
const lockedSheet = (l) => el('li', { class: 'sheet locked-sheet' }, el('a', { class: 'title', href: obsidian(l.file), text: l.name }), el('div', { class: 'says' }, el('p', { class: 'soft', text: `🔒 ${w.lockedNote}` })), el('span', { class: 'soft small', text: w.openObsidian }));

/** "17 November", with the year when it's said. */
function birthdayText(p) {
  if (!p.next) return p.birthday;
  const year = /\d{4}/.exec(p.birthday)?.[0];
  return localDay(year ? `${year}${p.next.date.slice(4)}` : p.next.date).toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
}
const daysTo = (date) => Math.round((localDay(date) - localDay(dayOf(new Date()))) / 86_400_000);
const inDays = (date) => (daysTo(date) < 14 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(daysTo(date), 'day') : shortDay(localDay(date)));

/** The birthday and how you met, to fill in or to change; `extra` goes before them. */
function personForm(label, send, value = {}, ...extra) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const field = (name, said, most) => el('input', { type: 'text', 'aria-label': name, placeholder: name, value: said ?? '', maxlength: most, autocomplete: 'off' });
  const birthday = field(w.birthdayField, value.birthday, 40);
  const met = field(w.howMet, value.met, 200);
  const save = el('button', { class: 'button main', text: label });
  const form = el('form', { class: 'inline adding person-form', on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    says.textContent = '';
    try {
      await send({ birthday: birthday.value, met: met.value });
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, extra, birthday, met, save, says);
  return form;
}

async function showPeople(folder, mine) {
  const body = el('div', {});
  const name = el('input', { type: 'text', 'aria-label': w.personName, placeholder: w.personName, maxlength: 80, autocomplete: 'off' });
  const adding = personForm(w.create, async (sent) => { location.hash = to.note((await ask('/api/notebook/add-person', { name: name.value, ...sent })).note); }, {}, name);
  adding.hidden = true;
  const add = book.readOnly ? null : el('button', { type: 'button', class: 'button main', text: w.addPerson, 'aria-expanded': 'false', on: { click: () => {
    adding.hidden = !adding.hidden;
    add.setAttribute('aria-expanded', String(!adding.hidden));
    if (!adding.hidden) name.focus();
  } } });
  const draw = async () => {
    const { people, notes } = await ask('/api/notebook/people');
    if (mine !== turn) return false;
    const soon = people.filter((p) => p.next).sort((a, b) => a.next.date.localeCompare(b.next.date)).slice(0, 5);
    const card = (p) => {
      const li = el('li', { class: 'person-card', 'data-note': p.note });
      const edit = book.readOnly ? null : el('button', { type: 'button', class: 'plain', text: w.changeIt, 'aria-label': `${w.changeIt}: ${p.name}`, on: { click: () => {
        const form = personForm(w.save, async (sent) => {
          await ask('/api/notebook/person', { note: p.note, ...sent });
          if (await draw()) [...body.querySelectorAll('[data-note]')].find((x) => x.dataset.note === p.note)?.querySelector('.plain').focus();
        }, p);
        form.append(el('button', { type: 'button', class: 'plain', text: w.cancel, on: { click: () => {
          form.replaceWith(facts);
          edit.hidden = false;
          edit.focus();
        } } }));
        facts.replaceWith(form);
        edit.hidden = true;
        form.querySelector('input').focus();
      } } });
      const facts = el('div', { class: 'person-facts' },
        p.birthday ? el('p', { text: `🎂 ${birthdayText(p)}` }) : null, p.met ? el('p', { text: p.met }) : null,
        p.last ? el('p', { class: 'soft' }, `${w.lastTogether} `, el('a', { href: to.note(p.last.note), text: shortDay(localDay(p.last.date)) })) : null,
        p.remember.length ? el('p', { class: 'soft person-says', text: p.remember.join(' · ') }) : null);
      li.append(...[el('span', { class: 'person-face' }, picture(p.cover, '', () => el('span', { 'aria-hidden': 'true', text: Array.from(p.name)[0].toUpperCase() }))),
        el('div', { class: 'person-body' }, el('a', { class: 'title', href: to.note(p.note), text: p.name }), facts), edit].filter(Boolean));
      return li;
    };
    body.replaceChildren(...[
      notes.length ? el('p', { class: 'about' }, notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
      soon.length ? el('section', {}, el('h2', { text: w.birthdays }), el('ul', { class: 'next-birthdays' }, soon.map((p) => el('li', {}, el('a', { href: to.note(p.note), text: p.name }), el('span', { class: 'soft', text: ` · ${inDays(p.next.date)}${p.next.turns ? ` · ${w.turns(p.next.turns)}` : ''}` }))))) : null,
      people.length ? el('ul', { class: 'person-cards' }, people.map(card)) : el('p', { class: 'soft', text: w.noPeople }),
    ].filter(Boolean));
    return true;
  };
  if (!(await draw())) return;
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), add), adding, body);
}

/** Who was there today: the day's names, and a line to add one. */
function withPart(date, mine, other = false) {
  const box = el('section', { hidden: true });
  const says = el('p', { class: 'soft', role: 'status' });
  const here = el('ul', { class: 'chips with-today', 'aria-label': w.withWhom });
  const planned = el('p', { class: 'soft small planned', hidden: true });
  const names = el('datalist', { id: 'people-names' });
  const name = el('input', { type: 'text', 'aria-label': w.personName, placeholder: w.personName, list: 'people-names', maxlength: 80, autocomplete: 'off' });
  let shown = '';
  const show = async () => {
    const d = await ask(`/api/notebook/with?date=${other ? date : ''}`).catch(() => null);
    if (!d || mine !== turn) return;
    box.hidden = !d.there || (book.readOnly && !d.today.length);
    makes = d.makes;
    if (shown === (shown = JSON.stringify(d))) return;
    const inDay = new Set(d.today.map((x) => x.name.toLowerCase()));
    names.replaceChildren(...d.known.filter((n) => !inDay.has(n.toLowerCase())).map((n) => el('option', { value: n })));
    here.hidden = !d.today.length;
    planned.hidden = book.readOnly || !d.planned?.length;
    planned.replaceChildren(`${w.fromEvents} `, ...(d.planned ?? []).flatMap((n, i) => [i ? ', ' : '', el('button', { type: 'button', class: 'plain', text: `+ ${n}`, on: { click: () => void send('with', { name: n, how: 'name' }) } })]));
    here.replaceChildren(...d.today.map((x) => el('li', {}, x.note ? el('a', { href: to.note(x.note), text: x.name }) : x.name,
      book.readOnly ? null : el('button', { type: 'button', class: 'take-out', 'aria-label': w.takeOutOfDay(x.name), title: w.takeOutOfDay(x.name), text: '×', on: { click: () => void send('without', { name: x.name }) } }))));
  };
  let makes = false;
  let sending = false;
  const send = async (what, sent) => {
    if (sending) return;
    sending = true;
    try {
      const { unknown } = await ask(`/api/notebook/${what}`, { date, other, ...sent });
      says.className = 'soft';
      if (unknown) {
        const as = (text, how) => el('button', { type: 'button', class: 'button small', text, on: { click: () => void send('with', { ...sent, how }) } });
        says.replaceChildren(el('span', { text: `${w.noPerson(sent.name.trim())} ` }), el('span', { class: 'choices' }, makes ? as(w.makePerson, 'make') : null, as(w.onlyName, 'name')));
      } else {
        says.replaceChildren();
        if (what === 'with') name.value = '';
        await show();
        void live?.sync();
        name.focus();
      }
    } catch (e) {
      says.className = 'status bad';
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
    sending = false;
  };
  box.append(...[el('h2', { text: w.withWhom }), here, planned, book.readOnly ? null : el('form', { class: 'inline', on: { submit: (e) => {
    e.preventDefault();
    void send('with', { name: name.value });
  } } }, name, names, el('button', { class: 'button', text: w.add })), says].filter(Boolean));
  void show();
  return { box, show };
}

/** A task on the page of someone it's with: ticked there, it stays until the page is opened again. */
function taskWith(t, note) {
  const about = taskWords({ ...t, with: t.with && { who: t.with.who.filter((x) => x.note !== note) } }, t.listName, t.list, t.repeats);
  const day = t.due ? dayTag(t.due, t.due < dayOf(new Date())) : null;
  if (!t.id || book.readOnly) return el('div', { class: 'one task' }, el('div', { class: 'line' }, taskMark(t), about), day);
  const says = el('p', { class: 'status bad', role: 'status' });
  const box = el('input', { type: 'checkbox', on: { change: async () => {
    box.disabled = true;
    try {
      await ask(`/api/notebook/${t.list ? 'tick' : 'task'}`, { date: dayOf(new Date()), list: t.list, id: t.id, title: t.title, checked: box.checked });
      line.classList.toggle('ticked', box.checked);
      says.textContent = '';
    } catch (e) {
      box.checked = !box.checked;
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
    box.disabled = false;
  } } });
  const line = el('label', { class: 'line can' }, box, about);
  return el('div', { class: 'one task' }, line, day, says);
}

/** Under a person's note: the birthday, the days together and the notes that speak of them. */
function aboutPerson(note, mine) {
  const facts = el('p', { class: 'soft person-line', hidden: true });
  const dom = el('div', {});
  let shown = '';
  const refresh = async () => {
    const p = await ask(`/api/notebook/person?note=${encodeURIComponent(note)}`).catch(() => undefined);
    if (p === undefined || mine !== turn || shown === (shown = JSON.stringify(p))) return;
    const said = p && [p.person.birthday && `🎂 ${birthdayText(p.person)}`, p.person.next?.turns && w.turnsOn(p.person.next.turns, inDays(p.person.next.date)), p.person.met].filter(Boolean).join(' · ');
    facts.hidden = !said;
    facts.textContent = said || '';
    dom.replaceChildren(...(p ? [
      p.tasks ? el('section', {}, el('h2', {}, w.toDoWith), p.tasks.map((t) => taskWith(t, note))) : null,
      p.events ? el('section', {}, el('h2', {}, w.nextWith), p.events.map((e) => el('div', { class: 'line event' }, el('span', { class: 'time', text: [e.date === dayOf(new Date()) ? w.today : shortDay(localDay(e.date)), e.start].filter(Boolean).join(' ') }),
        el('span', { class: 'what' }, el('span', { text: e.title.trim() || w.noTitle }), e.others.length ? el('span', { class: 'soft small of-whom', text: w.andWith(e.others.join(', ')) }) : null)))) : null,
      p.days.length ? el('section', {}, el('h2', {}, w.daysTogether, el('span', { class: 'soft', text: ` ${p.days.length}` })), daysDrawn({ days: p.days.map((d) => ({ ...d, with: [] })) })) : null,
      p.mentions.length ? el('section', {}, el('h2', { text: w.speaksOf }), el('ul', { class: 'list' }, p.mentions.map((n) => row(n, { swatch: true })))) : null,
    ].filter(Boolean) : []));
  };
  return { facts, dom, refresh };
}

const reader = (file, at) => el('iframe', { title: file.split('/').at(-1).replace(/\.pdf$/i, ''), src: `/api/notebook/book?book=${encodeURIComponent(file)}#${at ? `page=${at}&` : ''}view=FitH` });

// --- A book beside the notes ---------------------------------------------------------------------------------
// It stays open while going from note to note of its divider, until it's closed.

const beside = $('#beside');
const between = $('#between');
/** In a narrow window a book takes the whole page. */
const roomBeside = matchMedia('(min-width: 1001px)');
/** What is open there: a PDF and a note, one of each at most, so that a game's rules and its oracle are both at hand. */
const held = { book: null, note: null };
/** The one of them in sight: { file, at, folder, title, dom }, `folder` being the divider it's kept with. */
let kept = null;

/** A note to read beside another one: written on its own page. */
function leaf(note) {
  const title = note.split('/').at(-1).replace(/\.md$/i, '');
  const says = el('p', { class: 'status bad', role: 'status' });
  const box = writing(title, note, says, null);
  box.tidy({ title });
  box.readOnly = true;
  const refresh = async () => {
    try {
      const { text } = await ask(`/api/notebook/note?note=${encodeURIComponent(note)}`);
      if (text === null) throw new Error(w.notThere);
      says.textContent = '';
      box.replace(edits(box.value, noteParts(text).body));
    } catch (e) {
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  };
  return { file: note, title, refresh, dom: el('div', { class: 'leaf', tabindex: 0, 'aria-label': title, role: 'region' }, says, box.dom), close: () => box.destroy() };
}

/** Opens a PDF or a note beside the page. Without `at`, a PDF open already stays where it is. */
function openBeside(file, at, folder) {
  const kind = /\.pdf$/i.test(file) ? 'book' : 'note';
  if (held[kind]?.file !== file || (at !== undefined && held[kind].at !== at)) {
    letGo(kind);
    const frame = kind === 'book' ? reader(file, at) : null;
    held[kind] = frame ? { file, at, title: frame.title, dom: frame } : leaf(file);
    beside.append(held[kind].dom);
  }
  held[kind].folder = folder;
  kept = held[kind];
  placeBeside();
}

function letGo(kind) {
  held[kind]?.close?.();
  held[kind]?.dom.remove();
  held[kind] = null;
}

/** Shows it on the pages of its divider, and only there; hidden, a PDF keeps the page it was on. */
function placeBeside() {
  const [, kind, ...rest] = shownHash.split('/');
  const what = decodeURIComponent(rest.join('/'));
  // A note isn't shown beside itself.
  const here = Object.values(held).filter((x) => x && ((kind === 'in' && what === x.folder) || (kind === 'note' && topOf(what) === x.folder && what !== x.file)));
  if (!here.includes(kept)) kept = here[0] ?? kept;
  const on = here.length > 0 && roomBeside.matches;
  beside.hidden = between.hidden = !on;
  if (!on) return;
  beside.className = `paper ${divider(kept.folder) ? colour(kept.folder) : colour('/today')}`;
  beside.setAttribute('aria-label', kept.title);
  for (const x of Object.values(held)) if (x) x.dom.hidden = x !== kept;
  beside.querySelector('.bar')?.remove();
  beside.prepend(el('div', { class: 'bar' },
    here.length > 1 ? el('span', { class: 'both' }, here.map((x) => el('button', { type: 'button', text: x.title, title: x.title, 'aria-pressed': String(x === kept), on: { click: () => {
      kept = x;
      placeBeside();
      beside.querySelector('[aria-pressed="true"]').focus();
    } } }))) : el('strong', { text: kept.title }),
    el('span', { class: 'sides', role: 'group', 'aria-label': w.sideOfNote }, SIDES.map((s) => el('button', { type: 'button', class: s, title: w.sides[s], 'aria-label': w.sides[s], 'aria-pressed': String(s === side), on: { click: () => {
      toSide(s);
      for (const b of beside.querySelectorAll('.sides button')) b.setAttribute('aria-pressed', String(b.classList.contains(s)));
    } } }))),
    el('a', { href: kept === held.book ? to.book(kept.file, kept.at) : to.note(kept.file), text: w.wholePage }),
    el('button', { type: 'button', text: w.closeBook, on: { click: () => {
      letGo(kept === held.book ? 'book' : 'note');
      kept = null;
      placeBeside();
      page.focus({ preventScroll: true });
    } } })));
  void kept.refresh?.();
}
roomBeside.addEventListener('change', placeBeside);

/** Where it opens, seen from the note. Only the layout changes: a PDF moved in the page would be read again from its start. */
const SIDES = ['left', 'right', 'top', 'bottom'];
let side = 'right';
function toSide(to) {
  side = SIDES.includes(to) ? to : 'right';
  beside.parentElement.dataset.side = side;
  between.setAttribute('aria-orientation', upright() ? 'vertical' : 'horizontal');
  localStorage.setItem('bookSide', side);
}
/** Whether the two are side by side, with the line between them upright. */
const upright = () => side === 'left' || side === 'right';
toSide(localStorage.getItem('bookSide'));

/** The book's part of the room, in %. */
function share(percent) {
  const n = Math.round(Math.min(75, Math.max(25, percent)));
  beside.parentElement.style.setProperty('--share', n / 100);
  between.setAttribute('aria-valuenow', n);
  localStorage.setItem('bookShare', n);
}
share(Number(localStorage.getItem('bookShare')) || 50);
between.addEventListener('pointerdown', (e) => {
  between.setPointerCapture(e.pointerId);
  document.body.classList.add('moving');
});
between.addEventListener('pointermove', (e) => {
  if (!between.hasPointerCapture(e.pointerId)) return;
  const [a, b] = [beside.getBoundingClientRect(), $('main').getBoundingClientRect()];
  const [from, to, at] = upright() ? [Math.min(a.left, b.left), Math.max(a.right, b.right), e.clientX] : [Math.min(a.top, b.top), Math.max(a.bottom, b.bottom), e.clientY];
  const before = ((at - from) / (to - from)) * 100;
  share(side === 'left' || side === 'top' ? before : 100 - before);
});
between.addEventListener('lostpointercapture', () => document.body.classList.remove('moving'));
between.addEventListener('keydown', (e) => {
  const way = (upright() ? { ArrowLeft: -5, ArrowRight: 5 } : { ArrowUp: -5, ArrowDown: 5 })[e.key];
  if (!way) return;
  e.preventDefault();
  share(Number(between.getAttribute('aria-valuenow')) + (side === 'left' || side === 'top' ? way : -way));
});

/** A PDF of the vault, in the browser's own reader. */
function showBook(what) {
  // The path comes whole or with its page after it.
  const at = /^(.*\.pdf)(?:\/(\d+))?$/i.exec(what);
  if (!at) throw new Error(w.notThere);
  const folder = topOf(at[1]);
  const d = divider(folder);
  const from = beforeBook.startsWith('#/note/') ? beforeBook : d ? to.folder(folder) : '#/today';
  const name = from.startsWith('#/note/') ? decodeURIComponent(from.slice(7)).split('/').at(-1).replace(/\.md$/i, '') : d ? nameOf(d) : w.today;
  turnTo(d ? `in:${folder}` : 'today', `book ${d ? colour(folder) : colour('/today')}`,
    el('div', { class: 'top' }, el('a', { class: 'plain', href: from, text: `← ${name}` }), el('span', { class: 'inline' },
      d && roomBeside.matches ? el('button', { class: 'button small', type: 'button', text: w.besideNotes, on: { click: () => {
        openBeside(at[1], at[2], folder);
        location.hash = from;
      } } }) : null,
      el('a', { class: 'button small', href: obsidian(at[1]), text: w.openObsidian }))),
    reader(at[1], at[2]));
}

const SIGNS = { item: '• ', todo: '☐ ', done: '☑ ' };
/** A note as a sheet: its name is the link, and the whole sheet can be clicked. */
const sheet = (n, dated = true) => el('li', { class: 'sheet' },
  el('a', { class: 'title', href: to.note(n.note), text: n.name }),
  el('div', { class: 'says' }, n.lines.length ? n.lines.map((l) => el('p', { class: l.as ?? null, text: `${SIGNS[l.as] ?? ''}${l.text}` })) : el('p', { class: 'soft', text: w.emptySheet }), n.cut && !n.lines.at(-1).text.endsWith('…') ? el('p', { class: 'soft', text: '…' }) : null),
  dated ? el('span', { class: 'soft small', text: when(n.changed) }) : null);

/**
 * A note's PDF and the page the reading is on: a button that opens it beside the note, or a small one to give it a PDF.
 * `refresh` reads them again; `saved` is awaited after each change, for the note on the page to show it.
 */
function reading(note, mine, saved) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const line = el('div', { class: 'line' });
  const choose = el('section', { class: 'choose', hidden: true });
  const dom = el('div', { class: 'reading' }, line, choose, says);
  const here = `note=${encodeURIComponent(note)}`;
  let now = null;
  const open = () => {
    if (!roomBeside.matches) return void (location.hash = to.book(now.book, now.page ?? ''));
    // Already open, it stays on the page it's on.
    openBeside(now.book, held.book?.file !== now.book && now.page ? String(now.page) : undefined, topOf(note));
  };
  const doing = async (work) => {
    says.textContent = '';
    try {
      await work();
      if (mine !== turn) return false;
      await saved();
      await refresh();
      return true;
    } catch (e) {
      if (mine === turn) says.textContent = e instanceof TypeError ? w.failed : e.message;
      return false;
    }
  };
  const close = () => {
    choose.hidden = true;
    choose.replaceChildren();
  };
  const given = async (work) => {
    if (!(await doing(work))) return;
    close();
    if (now.book) open();
    line.querySelector('button')?.focus();
  };
  const ownPdf = async (file) => {
    if (!file) return;
    if (file.size > 300_000_000) return void (says.textContent = w.pdfTooBig);
    await given(async () => {
      says.textContent = w.copying;
      const res = await fetch(`/api/notebook/attach?${here}&name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file });
      const got = await res.json().catch(() => ({ error: w.expired }));
      if (!res.ok) throw new Error(w[got.error] ?? got.error);
      says.textContent = '';
    });
  };
  const chooser = async () => {
    if (!choose.hidden) return close();
    says.textContent = '';
    try {
      const all = await ask(`/api/notebook/pdfs?${here}`);
      if (mine !== turn) return;
      const list = el('ul', { class: 'list' });
      const words = el('input', { type: 'text', 'aria-label': w.findPdf, placeholder: w.findPdf });
      const show = () => {
        const wanted = plainly(words.value).split(/\s+/).filter(Boolean);
        const hits = all.filter((b) => wanted.every((x) => plainly(`${b.folder} ${b.name}`).includes(x)));
        list.replaceChildren(...hits.slice(0, 6).map((b) => el('li', {}, el('button', { class: 'row', type: 'button', on: { click: () => given(() => ask('/api/notebook/source', { note, book: b.book })) } },
          el('span', { class: 'name' }, b.name, el('span', { class: 'around', text: b.folder }))))), ...(hits.length > 6 ? [el('li', { class: 'soft small', text: w.morePdfs(hits.length - 6) })] : []), ...(hits.length ? [] : [el('li', { class: 'soft small', text: w.noPdfs })]));
      };
      words.addEventListener('input', show);
      const file = el('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true, on: { change: () => ownPdf(file.files[0]) } });
      show();
      choose.replaceChildren(...(all.length ? [words, list] : []), el('div', { class: 'choices' }, file,
        el('button', { class: 'button small', type: 'button', text: w.fromPc, on: { click: () => file.click() } }),
        now.book || now.lost ? el('button', { class: 'button small', type: 'button', text: w.withoutPdf, on: { click: () => given(() => ask('/api/notebook/source', { note, book: null })) } }) : null,
        el('button', { class: 'plain', type: 'button', text: w.cancel, on: { click: close } })));
      choose.hidden = false;
      (all.length ? words : choose.querySelector('button')).focus();
    } catch (e) {
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  };
  async function refresh() {
    const got = await ask(`/api/notebook/reading?${here}`).catch(() => null);
    if (mine !== turn || !got || JSON.stringify(got) === JSON.stringify(now)) return;
    now = got;
    // Not while a page is being typed.
    if (line.contains(document.activeElement) && document.activeElement.matches('input')) document.activeElement.blur();
    const page = el('input', { type: 'text', inputmode: 'numeric', maxlength: 5, value: now.page ?? '', 'aria-label': w.pageNow, disabled: book.readOnly, on: {
      change: () => doing(() => ask('/api/notebook/page', { note, page: page.value.trim() })),
      keydown: (e) => e.key === 'Enter' && page.blur(),
    } });
    line.replaceChildren(...[
      now.book ? el('button', { class: 'button main', type: 'button', text: w.openBook, title: now.book, on: { click: open } }) : null,
      now.lost ? el('span', { class: 'soft small', text: w.noBook(now.lost) }) : null,
      now.reads ? el('label', { class: 'small' }, w.onPage, page, now.pages ? w.ofPages(now.pages, now.page && now.page <= now.pages ? Math.round((now.page / now.pages) * 100) : null) : null) : null,
    ].filter(Boolean));
  }
  return { dom, refresh, more: () => (book.readOnly || !now ? [] : [{ text: now.book || now.lost ? w.changePdf : w.addPdf, run: chooser }]) };
}

/** The oracle of a note's game: a button that opens it beside the note and, in the game's own note or while there is none, one to choose it. */
function noteOracle(note, mine, saved) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const line = el('div', { class: 'line' });
  const choose = el('div', { class: 'inline', hidden: true });
  let now = null;
  let more = [];
  const wrong = (e) => { if (mine === turn) says.textContent = e instanceof TypeError ? w.failed : e.message; };
  async function refresh() {
    const got = await ask(`/api/notebook/note-oracle?note=${encodeURIComponent(note)}`).catch(() => null);
    if (mine !== turn || !got || JSON.stringify(got) === JSON.stringify(now)) return;
    now = got;
    choose.hidden = true;
    const { oracle, game } = now;
    const there = oracle && oracle !== 'ask';
    const change = !book.readOnly && game && (oracle === 'ask' || (there && game.own));
    more = change ? [{ text: there ? w.changeOracle : `+ ${w.oracle}`, run: async () => {
      choose.hidden = !choose.hidden;
      says.textContent = '';
      if (choose.hidden) return;
      const { pick, ready } = oraclePick(game.divider, game.system);
      const use = el('button', { type: 'button', class: 'button main', text: w.useIt, on: { click: async () => {
        if (!pick.value) return;
        use.disabled = true;
        try {
          await ask('/api/notebook/oracle', { ...game, oracle: pick.value });
          if (mine !== turn) return;
          await saved();
          await refresh();
          choose.hidden = true;
          if (now.oracle && now.oracle !== 'ask') showOracle(now.oracle, topOf(note));
          line.querySelector('button')?.focus();
        } catch (e) {
          wrong(e);
        }
        use.disabled = false;
      } } });
      choose.replaceChildren(pick, use);
      await ready().then(() => pick.focus(), wrong);
    } }] : [];
    line.replaceChildren(...(there ? [el('button', { type: 'button', class: 'button main', text: w.openOracle, on: { click: () => showOracle(oracle, topOf(note)) } })] : []));
  }
  return { dom: el('div', { class: 'reading' }, line, choose, says), refresh, more: () => more };
}

/** From a note to its divider's page, or to Today. */
const isTemplate = (note) => Boolean(book.templatesFolder) && note.normalize('NFC').startsWith(`${book.templatesFolder.normalize('NFC')}/`);
const inInbox = (note) => Boolean(book.inbox) && !divider(topOf(note)) && note.normalize('NFC').startsWith(`${book.inbox.normalize('NFC')}/`);
function wayBack(note) {
  if (fromHome && fromHome === shownHash) return el('a', { class: 'plain', href: `#/${cameFrom}`, text: `← ${cameFrom === 'inbox' ? w.inbox : w.home}` });
  if (inInbox(note)) return el('a', { class: 'plain', href: '#/inbox', text: `← ${w.inbox}` });
  if (isTemplate(note)) return el('a', { class: 'plain', href: '#/templates', text: `← ${w.places.templates}` });
  const d = divider(topOf(note));
  return el('a', { class: 'plain', href: d ? to.folder(d.folder) : '#/today', text: `← ${d ? nameOf(d) : w.today}` });
}

/** What was just done, at the foot of the page (Settings has its own way). It goes by itself, or with `stay` on another page. */
function sayHere(text, stay = false, undo = null) {
  page.querySelector('.said-here')?.remove();
  const said = el('div', { class: 'said-here', role: 'status' }, el('span', { text }),
    undo && el('button', { type: 'button', class: 'button small', text: w.undo, on: { click: () => { said.remove(); void undo(); } } }));
  page.append(said);
  if (!stay) setTimeout(() => said.remove(), Math.max(undo ? 15_000 : 5000, text.length * 70));
}

/** Another name or place for the open note, at the end of its menu. */
function placeItems(note, place, back) {
  if (place.stays) return [{ says: w.noteStays }];
  const name = note.split('/').at(-1).replace(/\.md$/i, '');
  const was = place.from?.split('/').slice(0, -1);
  const where = was?.length ? was.map((f, i) => (i || !divider(f) ? f : nameOf(divider(f)))).join(' / ') : w.loose;
  return [
    { text: w.renameNote, run: () => {
      const input = el('input', { type: 'text', name: 'name', value: name, maxlength: 120, required: true, autocomplete: 'off' });
      const now = () => input.value.trim();
      placeDialog({ title: w.renameNote, text: w.renameNoteText, fields: [el('label', {}, w.newName, input)], ok: w.save,
        send: () => (now() === name ? null : ['rename-note', { note, name: now() }]), then: to.note, done: () => w.noteRenamed(now()) });
      input.select();
    } },
    { text: w.moveNote, run: () => void moveDialog(note, name).catch((err) => sayHere(err instanceof TypeError ? w.failed : err.message, true)) },
    ...(!place.archived ? [{ text: w.archiveNote, run: () => placeDialog({ title: w.archiveNoteAsk(name), text: w.archiveNoteText, ok: w.archiveNote,
      send: () => ['archive-note', { note }], then: () => back.hash, done: () => w.noteArchived(name) }) }] : []),
    ...(place.from ? [{ text: w.noteBack, run: () => placeDialog({ title: w.noteBackAsk(name), text: w.noteBackText(where), ok: w.noteBack,
      send: () => ['back-note', { note }], then: to.note, done: () => w.noteIsBack(name) }) }] : []),
    { text: w.deleteNote, run: () => void deleteDialog(note, name, back).catch((err) => sayHere(err instanceof TypeError ? w.failed : err.message, true)) },
  ];
}

/** To the vault's trash, with a way back for a moment. */
async function deleteDialog(note, name, back) {
  const { count } = await ask(`/api/notebook/links-to?note=${encodeURIComponent(note)}`);
  const undo = ({ trash }) => async () => {
    try {
      await ask('/api/notebook/undo-delete', { note, trash });
      history.pushState(null, '', to.note(note));
      await route(true);
      sayHere(w.noteIsBack(name));
    } catch (err) {
      sayHere(err instanceof TypeError ? w.failed : err.message, true);
    }
  };
  placeDialog({ title: w.deleteNoteAsk(name), text: [w.deleteNoteText, count ? w.deleteNoteLinks(count) : ''].filter(Boolean).join(' '), ok: w.deleteNote, doing: w.deletingNote,
    send: () => ['delete-note', { note }], then: () => back.hash, done: () => w.noteDeleted(name), undo });
}

async function moveDialog(note, name) {
  const all = await ask('/api/notebook/note-folders');
  const now = note.split('/').slice(0, -1).join('/');
  const inside = el('select', { name: 'inside' });
  const folders = el('label', {}, w.noteFolder, inside);
  const top = el('select', { name: 'divider', on: { change: () => show() } }, all.map((d) => el('option', { value: d.folder, text: [d.icon, d.name].filter(Boolean).join(' ') })));
  const show = () => {
    const its = all.find((d) => d.folder === top.value)?.inside ?? [];
    folders.hidden = !its.length;
    inside.replaceChildren(el('option', { value: top.value, text: w.noFolder }), ...its.map((f) => el('option', { value: f.folder, text: `${'\u2003'.repeat(f.deep)}${f.name}` })));
  };
  if (all.some((d) => d.folder === topOf(note))) top.value = topOf(note);
  show();
  if ([...inside.options].some((o) => o.value === now)) inside.value = now;
  placeDialog({ title: w.moveNoteTitle(name), text: w.moveNoteText, fields: [el('label', {}, w.noteDivider, top), folders], ok: w.moveNoteOk,
    send: () => (inside.value === now ? null : ['move-note', { note, folder: inside.value }]), then: to.note, done: () => w.noteMoved(name) });
}

/** Asks, and does it with the note saved and still. Whatever goes wrong is said here, and the note goes on as it was. */
function placeDialog({ title, text, fields = [], ok, doing = w.changingNote, send, then, done, undo }) {
  const says = el('p', { class: 'status', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } });
  const go = el('button', { type: 'submit', class: 'button main', text: ok });
  let busy = false;
  const still = (is) => { busy = go.disabled = cancel.disabled = is; };
  const submit = async (e) => {
    e.preventDefault();
    const what = send();
    if (busy) return;
    if (!what) return box.close();
    const open = live;
    still(true);
    says.classList.remove('bad');
    says.textContent = doing;
    try {
      // What can't be saved is asked about in the note itself.
      if (!(await open.saveAll())) return box.close();
      open.held = true;
      await open.running?.catch(() => {});
      const got = await ask(`/api/notebook/${what[0]}`, what[1]);
      const said = done();
      open.close();
      if (live === open) live = null;
      box.close();
      history.replaceState(null, '', then(got.note));
      await route(true);
      sayHere(got.left?.length ? `${said} ${w.noteLinksLeft(got.left)}` : said, got.left?.length > 0, undo?.(got));
    } catch (err) {
      open.held = false;
      still(false);
      says.classList.add('bad');
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
  };
  const box = el('dialog', { class: 'sure place-note', 'aria-label': title, on: { cancel: (e) => busy && e.preventDefault(), close: () => box.remove() } },
    el('h2', { text: title }), el('form', { on: { submit } }, fields, el('p', { class: 'soft', text }), says, el('div', { class: 'choices' }, go, cancel)));
  page.append(box); // where the notebook's own look is
  box.showModal();
}

/** What a craft project's card says of its note's properties. */
const CRAFT_SAYS = ['status', 'craft', 'tools', 'materials', 'for', 'started', 'finished', 'pattern'];

/** Asks for one more field: one its kind of note has, or another. `add(name, value)` is false when the note can't take it. */
function newField(offers, add) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const name = el('input', { type: 'text', maxlength: 40, autocomplete: 'off' });
  const kind = el('select', {}, ['text', 'number', 'date', 'check'].map((k) => el('option', { value: k, text: w.fieldKinds[k] })));
  const put = (what, value) => {
    if (add(what, value)) box.close();
    else says.textContent = w.fieldThere;
  };
  const submit = (e) => {
    e.preventDefault();
    const what = name.value.replace(/\s+/g, ' ').trim();
    if (!isFieldName(what)) return void (says.textContent = w.fieldNameIs);
    put(what, kind.value === 'check' ? 'false' : kind.value === 'date' ? dayOf(new Date()) : '');
  };
  const box = el('dialog', { class: 'sure place-note', 'aria-label': w.newField, on: { close: () => box.remove() } }, el('h2', { text: w.newField }),
    offers.length ? el('div', { class: 'choices offers' }, offers.map((o) => el('button', { type: 'button', class: 'button small', text: `${o.kind === 'stars' ? '★ ' : ''}${fieldSaid(o.name, w)}`, on: { click: () => put(o.name, o.kind === 'check' ? 'false' : '') } }))) : null,
    el('form', { on: { submit } }, el('label', {}, offers.length ? w.otherField : w.fieldName, name), el('label', {}, w.fieldKind, kind), says,
      el('div', { class: 'choices' }, el('button', { class: 'button main', text: w.addDivider }), el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } }))));
  page.append(box); // where the notebook's own look is
  box.showModal();
  if (!offers.length) name.focus();
}

/** The day's note shown as any other, with all that is in it. */
let wholeDay = '';

async function showNote(note, mine) {
  if (closed(note)) throw new Error(w.phoneOwn);
  const daysIn = () => ask(`/api/notebook/days?note=${encodeURIComponent(note)}`).catch(() => []);
  const [{ text, place }, found] = await Promise.all([ask(`/api/notebook/note?place&note=${encodeURIComponent(note)}`), daysIn()]);
  if (text === null) throw new Error(w.notThere);
  if (mine !== turn) return;
  if (place.date && wholeDay !== note) return showToday(mine, { note, date: place.date, place });
  if (place.week && wholeDay !== note) return showWeek(note, mine, text, place);
  const folder = topOf(note);
  const d = divider(folder);
  const title = note.split('/').at(-1).replace(/\.md$/i, '');
  const sign = signBefore(/^(?:---\r?\n[^]*?\n---\r?\n)?\s*# (.*)/.exec(text)?.[1] ?? '', title);
  const back = wayBack(note);
  const yaml = el('textarea', { class: 'properties', 'aria-label': w.properties, spellcheck: 'false', rows: 2 });
  const details = el('section', { class: 'details', hidden: true }, el('span', { class: 'soft small', text: w.properties }), yaml);
  const written = (next) => {
    yaml.value = next;
    yaml.dispatchEvent(new Event('input', { bubbles: true }));
    yaml.dispatchEvent(new Event('change', { bubbles: true }));
  };
  // A tasks list's own properties are its list's, a day's are its habits, and a template's would be filled in for every note.
  const fields = d && d.kind !== 'tasks' && !place.day ? noteFields({ words: () => w, readOnly: book.readOnly, set: (name, value) => {
    written(withField(yaml.value, name, value));
    if (name === 'category' && fields.known.types) offerShape(value);
  }, add: () => addField(), addType: async () => {
    const { shapes } = await ask(`/api/notebook/project-types?folder=${encodeURIComponent(folder)}`).catch(() => ({ shapes: [] }));
    if (mine !== turn || !shapes.length) return;
    typeDialog(folder, shapes, async (type) => {
      const known = await ask(`/api/notebook/fields?note=${encodeURIComponent(note)}`).catch(() => null);
      if (mine !== turn) return;
      if (known) fields.known = known;
      written(withField(yaml.value, 'category', type.name));
      fields.show(yaml.value, live.body.value);
      offerShape(type.name);
      fields.focus('category');
    });
  } }) : null;
  const joins = el('div', { class: 'joins', hidden: true });
  /** After another kind is chosen: what its notes have and this one hasn't, to put in when asked. */
  const offerShape = (type) => {
    const its = fields.known.types.find((x) => x.name === type)?.text;
    const adds = its ? withShape(yaml.value, body.value, its).adds : [];
    joins.hidden = !adds.length;
    if (!adds.length) return;
    joins.replaceChildren(el('p', { text: w.shapeHas(type, adds.map((a) => (w.projectFields[a] ?? a).toLowerCase() === a.toLowerCase() ? a : w.projectFields[a])) }), el('div', { class: 'choices' },
      el('button', { type: 'button', class: 'button small', text: w.joinShape, on: { click: () => {
        const next = withShape(yaml.value, body.value, its);
        live.write(next.yaml, next.body);
        joins.hidden = true;
        fields.show(next.yaml, next.body);
        fields.focus('category');
        void live.sync().then(async () => {
          const now = await daysIn();
          if (mine !== turn) return;
          days = now;
          tidy();
          await helps();
        });
      } } }),
      el('button', { type: 'button', class: 'plain', text: w.notNow, on: { click: () => {
        joins.hidden = true;
        fields.focus('category');
      } } })));
  };
  const addField = () => {
    const { yaml: now, body: text } = live.parts;
    newField(offersIn(now === null ? null : yaml.value, text, fields.known), (name, value) => {
      const next = live.begin() ? withNewField(yaml.value, name, value) : null;
      if (next === null) return false;
      written(next);
      fields.show(next, text);
      fields.focus(name);
      return true;
    });
  };
  let typeFor;
  const know = async () => {
    const type = /^(?:type|tipo|category):.*$/m.exec(yaml.value)?.[0] ?? '';
    if (!fields || typeFor === type) return;
    typeFor = type;
    const known = await ask(`/api/notebook/fields?note=${encodeURIComponent(note)}`).catch(() => null);
    if (mine !== turn || !known) return;
    fields.known = known;
    fields.again();
  };
  const status = el('span', { class: 'status', role: 'status' });
  const says = el('p', { class: 'status bad', role: 'status' });
  const body = timed(writing(w.text, note, says, mine), note, says);
  const question = el('section', { class: 'ask', hidden: true });
  const links = el('div', {});
  const pdf = reading(note, mine, () => live?.sync());
  const oracle = noteOracle(note, mine, () => live?.sync());
  // What the page shows by itself isn't said again in the text, until everything is asked for.
  let everything = Boolean(place.date || place.week);
  let days = found;
  let leftOffAbove = false;
  let tidyFor;
  const tidy = () => {
    const now = JSON.stringify([everything, leftOffAbove, days]);
    if (tidyFor === now) return;
    tidyFor = now;
    body.tidy(everything ? null : { title, leftOff: leftOffAbove, days, draw: daysDrawn, part: book.linear && !book.readOnly ? NEW_COMMENT : '' });
  };
  const craft = noteCraft(note, mine, () => live?.sync(), (is) => {
    leftOffAbove = is;
    tidy();
    if (!fields) return;
    fields.said = is ? CRAFT_SAYS : [];
    fields.again();
  });
  const person = aboutPerson(note, mine);
  const recipe = d?.kind === 'recipes' ? recipeTop(note) : null;
  const comment = issueComment(note);
  const helps = () => Promise.all([pdf.refresh(), oracle.refresh(), craft.refresh(), person.refresh(), know()]);
  let readFor;
  let daysFor = null;
  let linkedFor = '';
  const findLinks = async (whole) => {
    const key = (whole.match(/\[\[[^\]]+/g) ?? []).join();
    if (key === linkedFor) return;
    linkedFor = key;
    const found = key ? await ask('/api/notebook/links', { note, text: whole }).catch(() => []) : [];
    const open = found.filter((l) => l.locked || !closed(l.note));
    if (mine === turn && linkedFor === key) links.replaceChildren(...(open.length ? [el('h2', { text: w.linked }), el('div', { class: 'links' }, open.map((l) => (l.locked ? el('a', { class: colour(topOf(l.file)), href: obsidian(l.file), title: `${w.lockedNote} ${w.openObsidian}`, text: /^[🔒🔐]/u.test(l.name) ? l.name : `🔒 ${l.name}` }) : el('a', { class: colour(l.folder), href: to.note(l.note), text: l.name }))))] : []));
  };
  const contents = dropDown(w.contents, {}, () => {
    const all = body.headings();
    const top = Math.min(...all.map((h) => h.level));
    return all.map((h) => ({ text: h.text, deep: h.level - top, run: () => body.goTo(h.at) }));
  });
  const more = dropDown('⋯', { 'aria-label': w.moreHere, title: w.moreHere }, () => [
    ...pdf.more(), ...oracle.more(), ...(book.readOnly || !fields ? [] : [{ text: w.addField, run: addField }]), ...(book.readOnly ? [] : [{ text: w.addImage, run: () => askImages(body) }, { text: w.addFile, run: () => askFiles(body) }, { text: w.addTime, run: () => body.dispatchEvent(new Event('stamp', { cancelable: true })) }]),
    ...(live?.parts.yaml === null ? [] : [{ text: w.properties, on: !details.hidden, run: () => {
      details.hidden = !details.hidden;
      if (details.hidden) return;
      page.scrollTo(0, 0);
      yaml.focus({ preventScroll: true });
    } }]),
    { text: w.showEverything, on: everything, run: () => {
      if (place.date || place.week) {
        wholeDay = '';
        return void route(true);
      }
      everything = !everything;
      tidy();
    } },
    { text: w.openObsidian, href: obsidian(note) },
    ...(book.readOnly ? [] : placeItems(note, place, back)),
  ]);
  tidy();
  turnTo(d ? `in:${folder}` : isTemplate(note) ? 'settings' : inInbox(note) ? 'inbox' : 'today', `note ${d ? colour(folder) : inInbox(note) ? 'inbox' : colour('/today')}`,
    el('div', { class: 'head' }, el('div', { class: 'top' }, back, status, el('div', { class: 'tools' }, contents, more)),
      el('div', { class: 'named' }, el('h1', { text: [sign, title].filter(Boolean).join(' ') }), craft.count)), question, craft.dom, recipe?.dom, person.facts, el('div', { class: 'helps' }, pdf.dom, oracle.dom), details, fields?.dom, joins, body.dom, says, comment.dom, person.dom, runeDays(note, mine), links, isTemplate(note) ? null : linksHere(note, mine));
  live = new LiveNote({ note, text, split: noteParts, body, yaml, status, ask: question, words: () => w, readOnly: book.readOnly, gone: () => (location.hash = back.hash),
    changed: (whole, parts) => {
      if (parts.yaml === null) details.hidden = true;
      fields?.show(parts.yaml, parts.body);
      recipe?.show(whole);
      comment.show(whole);
      contents.hidden = body.headings().length < 2;
      void findLinks(whole);
      const says = `${parts.yaml}\n${LEFT_OFF.exec(parts.body)?.[0] ?? ''}\n${/!\[.*/.exec(parts.body)?.[0] ?? ''}`;
      if (readFor !== says) void helps();
      readFor = says;
      const lists = (parts.body.match(/^```(?:dataview|heatmap-tracker)[^]*?^```/gm) ?? []).join();
      if (daysFor !== null && daysFor !== lists) void daysIn().then((now) => {
        if (mine !== turn) return;
        days = now;
        tidy();
      });
      daysFor = lists;
    } });
  body.addEventListener('change', () => {
    void findLinks(live?.text() ?? '');
    contents.hidden = body.headings().length < 2;
  });
  yaml.addEventListener('change', () => void live?.sync().then(helps));
}

/** A habit's week: a mark for each day, as high as its number when it has one. */
function weekMarks(strip) {
  return el('span', { class: 'week-marks', 'aria-hidden': 'true' }, [...strip].map((s) => {
    const high = '▁▂▃▄▅▆▇█'.indexOf(s);
    const mark = el('span', { class: high >= 0 ? 'bar' : s === '✓' ? 'yes' : s === '-' ? 'rest' : '' });
    if (high >= 0) mark.style.height = `${Math.round(((high + 1) / 8) * 16)}px`;
    return mark;
  }));
}
/** A line's words, with its links. */
const linkedWords = (says) => says.map((p) => (p.note && to.note(`${p.note}.md`) ? el('a', { href: to.note(`${p.note}.md`), text: p.text }) : p.text));
const weekDates = (p) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).formatRange(localDay(p.from), localDay(p.to));

/** What the week's review says. `again` reads it again after a change, and `wrong` says what couldn't be done. */
function weekDrawn(p, note, again, wrong) {
  const today = dayOf(new Date());
  const part = (name, ...inside) => el('section', {}, el('h2', {}, name), ...inside);
  const day = (d) => {
    const marks = [d.events && `📅 ${d.events}`, d.tasks && `✅ ${d.tasks}`, d.making && '🧶'].filter(Boolean);
    const inside = [el('strong', { text: localDay(d.date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' }) }), el('span', { class: 'says', text: d.words ?? '' }), el('span', { class: 'soft small', text: marks.join('  ') })];
    const href = d.date === today ? '#/today' : d.note && to.note(`${d.note}.md`);
    return el('li', { 'aria-current': d.date === today ? 'date' : null }, href ? el('a', { href, 'aria-label': [longDay(d.date), d.words].filter(Boolean).join(': ') }, inside) : el('div', { class: 'soft' }, inside));
  };

  const late = (t) => {
    const about = taskWords(t, t.listName, t.list, t.repeats);
    const row = (...inside) => el('div', { class: 'one task' }, inside, dayTag(t.due, true));
    if (!t.id || book.readOnly) return row(el('div', { class: 'line' }, taskMark(t), about), itsPage(t));
    const box = el('input', { type: 'checkbox', on: { change: async () => {
      box.disabled = true;
      try {
        await ask(`/api/notebook/${t.list ? 'tick' : 'task'}`, { date: p.now.date, list: t.list, id: t.id, title: t.title, checked: box.checked });
        line.classList.toggle('ticked', box.checked);
        wrong(null);
      } catch (e) {
        box.checked = !box.checked;
        wrong(e);
      }
      box.disabled = false;
    } } });
    const line = el('label', { class: 'line can' }, box, about);
    return row(line, itsPage(t), t.list && !t.from ? pencil({ ...t, title: t.raw ?? t.title }, t.title, again) : null, t.repeats || t.url ? null : bin(t, () => again()));
  };
  const clear = () => {
    const [notes, tasks] = p.now ? [p.now.notes, p.now.overdue] : [p.inboxes.reduce((n, i) => n + i.count, 0), p.overdue];
    const said = `${w.weekToClear}${notes + tasks.length ? ` · ${notes + tasks.length}` : ''}`;
    return part(said, notes ? el('div', { class: 'one task' }, el('div', { class: 'line' }, el('span', { 'aria-hidden': 'true', text: '📥' }), el('span', { class: 'what', text: w.inboxWaits(notes) })), p.now ? el('a', { class: 'button', href: '#/inbox', text: w.inboxFile }) : null) : null,
      ...tasks.map((t) => (p.now ? late(t) : el('div', { class: 'one task' }, el('div', { class: 'line' }, el('span', { 'aria-hidden': 'true', text: '⏰' }), taskWords(t, t.list)), el('span', { class: 'day-tag', text: t.due })))),
      p.unread && !p.now ? el('p', { class: 'soft', text: p.unread }) : null, notes + tasks.length || p.unread ? null : el('p', { class: 'soft', text: w.weekAllClear }));
  };

  const project = (x) => {
    const text = el('input', { type: 'text', maxlength: 500, 'aria-label': `${w.weekUpdate}: ${x.name}`, placeholder: w.weekUpdate, autocomplete: 'off' });
    const act = async (action, from) => {
      if (from.disabled) return;
      from.disabled = true;
      try {
        await ask('/api/notebook/week-project', { note, project: x.note, action, ...(action === 'update' ? { text: text.value } : {}) });
        wrong(null);
        await again();
      } catch (e) {
        wrong(e);
        from.disabled = false;
      }
    };
    const button = (name, action) => el('button', { type: 'button', class: 'button', text: name, 'aria-label': `${name}: ${x.name}`, on: { click: (e) => void act(action, e.currentTarget) } });
    const save = el('button', { class: 'button', text: w.save, 'aria-label': `${w.save}: ${x.name}` });
    const does = x.did ? el('p', { class: 'soft did', text: `✓ ${x.did}` }) : x.asked ? el('p', { class: 'soft did', text: w.weekAsked }) : book.readOnly ? null
      : [el('form', { class: 'inline', on: { submit: (e) => { e.preventDefault(); void act('update', save); } } }, text, save), el('div', { class: 'inline' }, button(w.weekPause, 'pause'), button(w.weekFinish, 'finish'))];
    return el('li', {}, el('div', { class: 'named-project' }, el('a', { class: 'title', href: to.note(`${x.note}.md`), text: x.name }), el('span', { class: 'soft small', text: x.says })),
      x.about.map((a) => el('p', { class: 'small' }, el('span', { class: 'soft', text: `${a.name}: ` }), a.text)), does);
  };
  const habits = p.habits.length ? part(w.habits, el('ul', { class: 'week-habits' }, p.habits.map((h) => el('li', {}, el('span', { class: 'name', text: h.name }), weekMarks(h.strip),
    el('strong', { text: w.weekOf(h.done, h.of) }), h.more ? el('span', { class: 'soft small', text: h.more }) : null)))) : null;
  const cards = p.cards.length ? part(w.weekCards, el('ul', { class: 'week-cards' }, p.cards.map((x) => {
    const sign = () => el('span', { 'aria-hidden': 'true', text: ICONS[x.made ? 'project' : x.kind] ?? '🎬' });
    const inside = [el('span', { class: 'photo' }, x.picture ? picture(x.picture, '', sign) : sign()), el('span', { class: 'about' }, el('strong', { text: x.name }), el('span', { class: 'soft small', text: x.says }))];
    return el('li', {}, x.note && to.note(x.note) ? el('a', { href: to.note(x.note) }, inside) : el('div', {}, inside));
  }))) : null;
  return [
    p.days.length ? part(w.weekDays, p.numbers.length ? el('p', { class: 'soft', text: p.numbers.join('  ·  ') }) : null, el('ul', { class: 'week-days' }, p.days.map(day))) : null,
    p.issues.length ? part(`${w.weekIssues} · ${p.issues.length}`, p.issues.map((i) => el('div', { class: 'one task' }, el('div', { class: 'line' }, el('span', { 'aria-hidden': 'true', text: '☑️' }), el('span', { class: 'what' }, i.title, el('span', { class: 'soft small', text: ` ${i.issue}` }))), el('span', { class: 'day-tag', text: i.day }), itsLink({ url: i.url, title: `${i.issue} ${i.title}` })))) : null,
    p.clears ? clear() : null,
    p.stalled.length ? part(`${w.weekStalled} · ${p.stalled.length}`, el('ul', { class: 'week-projects' }, p.stalled.map(project))) : null,
    habits || cards ? el('div', { class: habits && cards ? 'two' : '' }, habits, cards) : null,
    p.next ? part(w.weekNext, p.next.length ? el('ul', { class: 'week-next' }, p.next.map((x) => el('li', {}, el('strong', { text: x.day ?? '' }), el('span', {}, linkedWords(x.says))))) : el('p', { class: 'soft', text: w.weekNoneNext })) : null,
  ].filter(Boolean);
}

/** A week's review: what NotesBook gathered in it as a page, and the person's own text below, to write in. */
async function showWeek(note, mine, text, place) {
  const read = () => ask(`/api/notebook/week?note=${encodeURIComponent(note)}`);
  const p = await read();
  if (mine !== turn) return;
  const folder = topOf(note);
  const back = wayBack(note);
  const says = el('p', { class: 'status bad', role: 'status' });
  const status = el('span', { class: 'status', role: 'status' });
  const question = el('section', { class: 'ask', hidden: true });
  const body = timed(writing(w.weekOwn, note, says, mine), note, says);
  const wrong = (e) => { says.textContent = !e ? '' : e instanceof TypeError ? w.failed : e.message; };
  const top = el('div', { class: 'week' });
  const again = async () => {
    await live?.sync();
    const next = await read().catch(() => null);
    // Not while something is being written in it.
    if (next && mine === turn && ![...top.querySelectorAll('input[type="text"]')].some((i) => i.value && !i.closest('li').querySelector('button:disabled'))) top.replaceChildren(...weekDrawn(next, note, again, wrong));
  };
  top.replaceChildren(...weekDrawn(p, note, again, wrong));
  const showAll = () => {
    wholeDay = note;
    void route(true);
  };
  const more = dropDown('⋯', { 'aria-label': w.moreHere, title: w.moreHere }, () => [
    ...(book.readOnly ? [] : [{ text: w.addImage, run: () => askImages(body) }, { text: w.addFile, run: () => askFiles(body) }]), { text: w.showEverything, run: showAll }, { text: w.openObsidian, href: obsidian(note) }, { text: w.weekSettings, href: '#/structure/review' },
    ...(book.readOnly ? [] : placeItems(note, place, back))]);
  const arrow = (its, sign, name) => (its ? el('a', { class: 'plain heat-arrow', href: to.note(its), 'aria-label': name, title: name, text: sign }) : el('span', { class: 'heat-arrow' }));
  const rest = el('p', { class: 'soft', hidden: true }, `${w.weekAbove} `, el('button', { type: 'button', class: 'plain', text: w.showEverything, on: { click: showAll } }));
  turnTo(divider(folder) ? `in:${folder}` : 'today', `note ${divider(folder) ? colour(folder) : colour('/today')}`,
    el('div', { class: 'head' }, el('div', { class: 'top' }, back, el('div', { class: 'tools' }, more)),
      el('div', { class: 'named week-named' }, arrow(p.before, '‹', w.weekBefore), el('div', {}, el('h1', { text: w.weekNumber(p.n) }), el('span', { class: 'soft', text: weekDates(p) })), arrow(p.after, '›', w.weekAfter))), question, rest, says, top,
    el('div', { class: 'top day-top' }, el('h2', { text: w.weekOwn }), status), el('div', { class: 'day-text' }, body.dom));
  let kept = '';
  live = new LiveNote({ note, text, split: weekParts, body, status, ask: question, words: () => w, readOnly: book.readOnly, gone: () => (location.hash = back.hash),
    changed: (whole, parts) => {
      rest.hidden = !aboveWeek(whole);
      if (kept && kept !== parts.before) void again();
      kept = parts.before;
    } });
}

async function showFound(query, mine) {
  const list = await ask(`/api/notebook/search?q=${encodeURIComponent(query)}`);
  if (mine !== turn) return;
  turnTo('find', 'settings', el('h1', { text: w.searchTitle }),
    el('p', { class: 'soft', role: 'status', text: !list.length ? w.none(query) : list.length >= 60 ? w.foundMany(list.length) : w.found(list.length) }),
    el('ul', { class: 'list' }, list.map((n) => row(n, { swatch: true }))));
}

/**
 * Who a task or an event is with, chosen from a small icon at its line's end. `it`: what the service finds it by;
 * `done` when it's closed and something changed.
 */
const whoWith = (it, title, now, repeats, done) => {
  const button = el('button', { type: 'button', class: 'pencil who', title: w.withWhom, 'aria-label': `${w.withWhom}: ${title}`, 'aria-haspopup': 'dialog', 'data-key': `who ${it.id ?? it.event}`, on: { click: async () => {
    let its = now;
    let changed = false;
    let busy = false;
    const names = el('datalist', { id: 'who-names' });
    const name = el('input', { type: 'text', 'aria-label': w.personName, placeholder: w.personName, list: 'who-names', maxlength: 80, autocomplete: 'off' });
    const here = el('ul', { 'aria-label': w.withWhom });
    const says = el('p', { class: 'soft small', role: 'status' });
    const once = el('input', { type: 'checkbox', on: { change: () => void send({ once: once.checked }) } });
    let known = { known: [], makes: false };
    const draw = () => {
      const all = its?.who ?? [];
      here.hidden = !all.length;
      here.replaceChildren(...all.map((x) => el('li', {}, x.name, el('button', { type: 'button', class: 'take-out', 'aria-label': w.takeOutOne(x.name), title: w.takeOutOne(x.name), text: '×', on: { click: () => void send({ remove: x.link }) } }))));
      names.replaceChildren(...known.known.filter((n) => !all.some((x) => x.name.toLowerCase() === n.toLowerCase())).map((n) => el('option', { value: n })));
      once.checked = its?.once === true;
    };
    const send = async (sent) => {
      if (busy) return;
      busy = true;
      try {
        const got = await ask('/api/notebook/who', { ...it, ...sent });
        if (got.unknown) {
          const as = (text, how) => el('button', { type: 'button', class: 'plain', text, on: { click: () => void send({ ...sent, how }) } });
          says.replaceChildren(`${w.noPerson(sent.name.trim())} `, ...[known.makes ? as(w.makePerson, 'make') : null, ' ', as(w.onlyName, 'name')].filter(Boolean));
        } else {
          its = got.with;
          changed = true;
          if (sent.name) name.value = '';
          says.replaceChildren();
          draw();
          name.focus();
        }
      } catch (e) {
        says.textContent = e instanceof TypeError ? w.failed : e.message;
        draw();
      }
      busy = false;
    };
    const box = el('div', { class: 'who-box', popover: 'auto', role: 'dialog', 'aria-label': `${w.withWhom}: ${title}`, on: { toggle: async (e) => {
      if (e.newState !== 'closed') return;
      box.remove();
      if (changed) await done();
      page.querySelector(`[data-key="${CSS.escape(button.dataset.key)}"]`)?.focus();
    } } }, here, el('form', { on: { submit: (e) => {
      e.preventDefault();
      if (name.value.trim()) void send({ name: name.value });
    } } }, name, names), repeats ? el('label', { class: 'soft small' }, once, w.onlyThisTime) : null, says);
    draw();
    page.append(box);
    box.showPopover();
    const at = button.getBoundingClientRect();
    const high = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(at.right - box.offsetWidth, innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${at.bottom + high + 8 > innerHeight && at.top > high ? at.top - high : at.bottom - 6}px`;
    name.focus();
    known = await ask('/api/notebook/with').catch(() => known);
    draw();
  } } });
  return button;
};
/** The names of who a line is with, each a link to their note. */
const whoNames = (its) => (its?.who ?? []).flatMap((x, i) => [i ? ', ' : '', x.note ? el('a', { href: to.note(x.note), text: x.name }) : x.name]).filter(Boolean);

function agenda(g, date, again, other = false) {
  if (!book.google) return el('p', { class: 'soft' }, w.noGoogle, ' ', el('a', { href: '#/accounts', text: w.connectGoogle }));
  if (!g) return el('p', { class: 'soft', text: book.apart ? w.notWrittenYet : w.notRead });
  if (!g.events.length) return el('p', { class: 'soft', text: w.noEvents });
  return g.events.map((e) => {
    const from = e.since ? w.since(shortDay(localDay(e.since))) : e.start;
    const time = e.state === 'allDay' ? w.allDay : e.end ? `${from}–${e.end}` : from;
    const title = e.title.trim() || w.noTitle;
    return el('div', { class: `line event ${e.state}` }, el('span', { class: 'time', text: time }),
      el('span', { class: 'what' }, e.uri ? el('a', { href: to.note(noteOf(e.uri)), text: title }) : el('span', { text: title }), e.with?.who.length ? el('span', { class: 'soft small of-whom' }, whoNames(e.with)) : null),
      e.key && !book.readOnly ? whoWith({ date, other, event: e.key }, title, e.with, e.repeats, again) : null);
  });
}

/** Whether anything fills the day's agenda: Google, or Linear's issues. */
const plans = () => book.google || book.linear;
/** A list from Linear to choose one of, read when it's opened: a button until then. */
function linearPick(name, about, read, choose, done) {
  const says = el('span', { class: 'soft small', role: 'status' });
  const wrong = (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; };
  const button = el('button', { type: 'button', class: 'plain small', text: name, 'aria-label': `${name}: ${about}`, on: { click: async () => {
    button.disabled = true;
    says.textContent = '';
    try {
      const all = await read();
      const back = () => {
        pick.replaceWith(button);
        button.focus();
      };
      const pick = el('select', { 'aria-label': `${name}: ${about}`, on: { change: async () => {
        pick.disabled = true;
        try {
          const it = all[pick.value];
          await choose(it);
          pick.remove();
          says.textContent = done(it.name);
        } catch (e) {
          back();
          wrong(e);
        }
      }, keydown: (e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        back();
      } } }, el('option', { value: '', disabled: true, selected: true, text: all.length ? `${name}…` : w.noneInLinear }), all.map((x, i) => el('option', { value: String(i), text: x.name })));
      button.replaceWith(pick);
      pick.focus();
    } catch (e) {
      wrong(e);
    }
    button.disabled = false;
  } } });
  return el('span', { class: 'linear-pick' }, button, says);
}
/** Where a new issue goes: the team, when there is more than one, and the person, you unless another is chosen. */
function issueChoices() {
  const box = el('span', { class: 'issue-choices' });
  let read = null;
  let team = null;
  let person = null;
  return {
    box,
    read: () => (read ??= ask('/api/notebook/linear-teams').then(({ me, teams }) => {
      if (!teams.length) throw new Error(w.noTeams);
      person = el('select', { 'aria-label': w.giveTo });
      team = el('select', { 'aria-label': w.team, hidden: teams.length === 1, on: { change: () => people() } }, teams.map((t) => el('option', { value: t.id, text: t.name })));
      const people = () => {
        const all = teams.find((t) => t.id === team.value).people;
        person.replaceChildren(el('option', { value: me, text: w.toMe }), ...all.filter((x) => x.id !== me).map((x) => el('option', { value: x.id, text: x.name })));
      };
      people();
      box.replaceChildren(team, person);
    }).catch((e) => {
      read = null;
      throw e;
    })),
    chosen: () => ({ team: team.value, person: person.value }),
  };
}
/** Makes an issue. The same words sent again after an error keep their ID, so that there's only one. */
const newIssue = () => {
  let last = { said: '', id: '' };
  return async (it) => {
    const said = JSON.stringify(it);
    if (last.said !== said) last = { said, id: crypto.randomUUID() };
    const made = await ask('/api/notebook/linear-create', { ...it, id: last.id });
    last = { said: '', id: '' };
    return made;
  };
};

const moveIt = (t) => linearPick(w.changeState, t.title, async () => (await ask(`/api/notebook/linear-states?id=${encodeURIComponent(t.id)}`)).states,
  (s) => ask('/api/notebook/linear-state', { id: t.id, state: s.id }), w.movedTo);
const giveIt = (t) => linearPick(w.giveTo, t.title, async () => (await ask(`/api/notebook/linear-people?id=${encodeURIComponent(t.id)}`)).people,
  (p) => ask('/api/notebook/linear-assign', { id: t.id, person: p.id }), w.givenTo);

/** Linear's priorities, with none first. */
const priorityPick = (title, now, chosen) => {
  const pick = el('select', { class: `priority${now ? '' : ' none'}`, 'aria-label': `${w.priority}: ${title}`, on: { change: () => chosen(pick.value) } },
    now === null ? el('option', { value: '-', disabled: true, text: `${w.priority}…` }) : null, Object.entries(w.priorities).map(([v, text]) => el('option', { value: v, text })));
  pick.value = now ?? '-';
  return pick;
};
/** The day as a button, and a field once it's pressed; leaving the field, or Enter, keeps what it says. */
const dayPick = (title, now, chosen) => {
  const name = `${w.issueDay}: ${title}`;
  const button = el('button', { type: 'button', class: `plain its-day${now && daysTo(now) < 0 ? ' late' : ''}`, 'aria-label': now ? `${name}, ${longDay(now)}` : name, text: now ? shortDay(localDay(now)) : w.issueDay, on: { click: () => {
    const field = el('input', { type: 'date', value: now ?? '', 'aria-label': name });
    let left = false;
    const close = (keep) => {
      if (left) return;
      // Half a date is neither a day nor none.
      const value = keep && !field.validity.badInput ? field.value : now ?? '';
      left = true;
      field.replaceWith(button);
      if (value !== (now ?? '')) chosen(value);
      else button.focus();
    };
    field.addEventListener('blur', () => close(true));
    field.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close(e.key === 'Enter');
    });
    button.replaceWith(field);
    field.focus();
  } } });
  return button;
};
/** The day and the priority of an issue in the tasks, which don't say which it has. */
const dayAndPriority = (t) => {
  const says = el('span', { class: 'soft small', role: 'status' });
  const box = el('span', { class: 'linear-pick' });
  const send = async (what, value, said) => {
    says.textContent = '';
    try {
      await ask('/api/notebook/linear-change', { id: t.id, what, value });
      says.textContent = said;
    } catch (e) {
      says.textContent = e instanceof TypeError ? w.failed : e.message;
      draw();
    }
  };
  const draw = () => box.replaceChildren(priorityPick(t.title, null, (v) => void send('priority', v, `${w.priority}: ${w.priorities[v]}.`)),
    dayPick(t.title, null, (v) => void send('due', v, `${w.issueDay}: ${longDay(v)}.`)),
    el('button', { type: 'button', class: 'plain', text: w.noDate, 'aria-label': `${w.noDate}: ${t.title}`, on: { click: () => void send('due', '', `${w.noDate}.`) } }), says);
  draw();
  return box;
};
/** What can be changed of an issue in the tasks, behind one button. */
const changeIssue = (t) => {
  const box = el('span', { class: 'changes', hidden: true });
  const button = el('button', { type: 'button', class: 'plain', text: w.changeIt, 'aria-label': `${w.changeIt}: ${t.title}`, 'aria-expanded': 'false', on: { click: () => {
    if (!box.firstChild) box.append(moveIt(t), giveIt(t), dayAndPriority(t));
    box.hidden = !box.hidden;
    button.setAttribute('aria-expanded', String(!box.hidden));
  } } });
  return [button, box];
};

/** A Linear issue's own page, and the way to give it to someone: beside its line, so that a click there doesn't tick it. */
const itsPage = (t) => {
  if (!t.url) return null;
  const [button, box] = t.id && !t.checked && !book.readOnly && book.linear ? changeIssue(t) : [];
  return el('span', { class: 'in-linear' }, button, itsLink(t), box);
};
const itsLink = (t) => (t.url ? el('a', { class: 'its-page', href: t.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': w.inLinear(t.title), title: w.inLinear(t.title), text: '↗' }) : null);

/** A task's title. One that is only emojis isn't crossed out when done, which would hide it: it fades. */
const titled = (title) => el('span', { class: /\p{L}|\p{N}/u.test(title) ? '' : 'signs', text: title });

/** A list's colour is its place among the synced ones: the same on every page, and on the phone. */
const listDot = (key) => {
  const at = (book.taskLists ?? []).indexOf(key);
  return el('span', { class: `list-dot${at < 0 ? '' : ` l${at % 8}`}`, 'aria-hidden': 'true' });
};
/** What a task says, and its list below. `more`: said after the list. */
const taskWords = (t, list, key, repeats, more = []) => el('span', { class: 'what' }, titled(t.title),
  el('span', { class: 'soft small of-list' }, listDot(key), list, repeats && el('span', { class: 'repeats', role: 'img', 'aria-label': w.repeats, title: w.taskRepeats, text: '↻' }), t.with?.who.length ? el('span', { class: 'of-whom' }, '· ', whoNames(t.with)) : null, ...more));
const taskMark = (t) => el('span', { class: 'mark', role: 'img', 'aria-label': t.checked ? w.done : w.toDo, text: t.checked ? '✓' : '○' });
/** A task's day, said as near as it is. */
const dayTag = (date, late) => {
  const n = daysTo(date);
  const said = late && n > -31 || n === 1 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(n, 'day')
    : n > 1 && n < 14 ? localDay(date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }) : shortDay(localDay(date));
  return el('span', { class: `day-tag${late ? ' late' : ''}`, title: longDay(date), text: said });
};
/** The days a task is most often given: [name, YYYY-MM-DD]. Next week is its Monday. */
const nearDays = () => {
  const on = (n) => dayOf(new Date(new Date().setHours(12, 0, 0, 0) + n * 86_400_000));
  return [[w.today, on(0)], [w.tomorrow, on(1)], [w.nextWeek, on((8 - new Date().getDay()) % 7 || 7)], [w.noDate, '']];
};

/** The pencil of a task still to do, in its list's note. `was`: { id, list, title, due, repeats } there; `done` gets the lists' page as it is then. */
const pencil = (was, name, done) => {
  const button = el('button', { type: 'button', class: 'pencil', title: w.changeIt, 'aria-label': `${w.changeIt}: ${name}`, 'data-key': `pencil ${was.id}`, on: { click: () => {
    if (was.repeats) return sayHere(w.taskRepeats);
    const title = el('input', { type: 'text', maxlength: 500, value: was.title, autocomplete: 'off' });
    const due = el('input', { type: 'date', value: was.due ?? '', on: { input: () => near() } });
    const quick = el('div', { class: 'choices near-days', role: 'group', 'aria-label': w.dueOn }, nearDays().map(([text, date]) => el('button', { type: 'button', class: 'button small', value: date, text, title: date ? longDay(date) : null, on: { click: () => {
      due.value = date;
      near();
    } } })));
    const near = () => {
      for (const b of quick.children) b.setAttribute('aria-pressed', String(!due.validity.badInput && b.value === due.value));
    };
    near();
    const says = el('p', { class: 'status bad', role: 'status' });
    const save = el('button', { class: 'button main', text: w.save });
    const cancel = el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } });
    const submit = async (e) => {
      e.preventDefault();
      if (save.disabled) return;
      // A day half written isn't one taken out.
      if (due.validity.badInput) return void due.reportValidity();
      save.disabled = cancel.disabled = true;
      try {
        const page = await ask('/api/notebook/change-task', { list: was.list, id: was.id, was: { title: was.title, due: was.due ?? '' }, title: title.value, due: due.value });
        box.close();
        await done(page, button);
      } catch (err) {
        says.textContent = err instanceof TypeError ? w.failed : err.message;
      }
      save.disabled = cancel.disabled = false;
    };
    const box = el('dialog', { class: 'sure place-note', 'aria-label': w.changeTask, on: { cancel: (e) => save.disabled && e.preventDefault(), close: () => box.remove() } },
      el('h2', { text: w.changeTask }), el('form', { on: { submit } }, el('label', {}, w.taskWords, title), quick, el('label', {}, w.otherDay, due), says, el('div', { class: 'choices' }, save, cancel)));
    page.append(box); // where the notebook's own look is
    box.showModal();
    title.focus();
  } } });
  return button;
};

/** The bin of a Google task: asks first, then the refresh deletes it there. Not for one that repeats, nor for Linear's. `t`: { id, list, title }, without a list as the day has it. */
const bin = (t, done) => {
  const button = el('button', { type: 'button', class: 'pencil bin', title: w.inboxDelete, 'aria-label': `${w.inboxDelete}: ${t.title}`, on: { click: async () => {
    if (!(await sureTo(w.deleteTask, [t.title, w.deleteTaskText], w.inboxDelete))) return button.focus();
    button.disabled = true;
    try {
      const now = await ask('/api/notebook/delete-task', { list: t.list, id: t.id, title: t.said ?? t.title });
      await done(now);
      sayHere(w.taskDeleted(t.title));
    } catch (e) {
      sayHere(e instanceof TypeError ? w.failed : e.message);
      button.disabled = false;
    }
  } } });
  return button;
};

/** Which list the tasks page was left on, and the list and the day of what is added. */
let onlyList = '';
let addsTo = '';
let addsOn = 0;

/** Every synced list together, by when it's due. What is ticked goes to the end of its part, and stays in it until the page is opened again. */
async function showTasks(folder, mine) {
  const [first, notes] = await Promise.all([ask('/api/notebook/tasks'), ask(`/api/notebook/divider?folder=${encodeURIComponent(folder)}`)]);
  if (mine !== turn) return;
  let p = first;
  const names = new Map(p.lists.map((l) => [l.key, l.name]));
  if (!names.has(onlyList)) onlyList = '';
  if (!names.has(addsTo)) addsTo = p.lists[0]?.key ?? '';
  const says = el('p', { class: 'status bad', role: 'status' });
  const wrong = (e) => { says.textContent = e instanceof TypeError ? w.failed : e.message; };
  const body = el('div', {});
  const line = (t, dated) => {
    const day = (d) => shortDay(localDay(d));
    const what = taskWords(t, names.get(t.list) ?? t.listName, t.list, t.repeats, [!t.id && ` · ${w.notSent}`]);
    let top;
    if (!t.id || book.readOnly) {
      top = el('div', { class: `line${t.checked ? ' ticked' : ''}` }, taskMark(t), what);
    } else {
      const box = el('input', { type: 'checkbox', on: { change: async () => {
        const checked = box.checked;
        box.disabled = true;
        try {
          // One from a list without a note is only in the day.
          await ask(`/api/notebook/${t.list ? 'tick' : 'task'}`, { date: p.date, list: t.list, id: t.id, title: t.title, checked });
          t.checked = checked;
          says.textContent = '';
          count();
          top.closest('ul').sorts?.();
        } catch (e) {
          box.checked = t.checked;
          wrong(e);
        }
        box.disabled = false;
        box.focus();
        top.classList.toggle('ticked', t.checked);
      } } });
      box.checked = t.checked;
      top = el('label', { class: `line can${t.checked ? ' ticked' : ''}` }, box, what);
    }
    const opens = (name, inside) => {
      inside.hidden = true;
      const button = el('button', { type: 'button', class: 'plain', text: name, 'aria-label': `${name}: ${t.title}`, 'aria-expanded': 'false', on: { click: () => {
        inside.hidden = !inside.hidden;
        button.setAttribute('aria-expanded', String(!inside.hidden));
      } } });
      return [button, inside];
    };
    const more = [
      t.older && opens(w.older(t.older.length), el('p', { class: 'extra soft', text: w.olderOf(t.older.map(day).join(' · ')) })),
      t.details && opens(w.details, el('p', { class: 'extra' }, t.details.split(/(https?:\/\/[^\s<>"]+)/).map((x, i) => (i % 2 ? el('a', { href: x, target: '_blank', rel: 'noopener noreferrer', text: x }) : x)))),
    ].filter(Boolean);
    return el('li', {}, el('div', { class: 'one task' }, top, itsPage(t), t.from ? el('a', { class: 'small', href: to.note(t.from.note), text: t.from.name }) : null, more.map((m) => m[0]),
      t.id && !t.from && !t.url && !t.checked && !book.readOnly ? whoWith({ date: p.date, id: t.id, title: t.title }, t.title, t.with, t.repeats, async () => { p = await ask('/api/notebook/tasks'); says.textContent = ''; draw(); }) : null,
      t.id && t.list && !t.from && !t.checked && !book.readOnly ? pencil({ ...t, title: t.raw ?? t.title }, t.title, (now) => { p = now; says.textContent = ''; draw(); body.querySelector(`[data-key="pencil ${t.id}"]`)?.focus(); }) : null,
      t.id && !t.repeats && !t.url && !book.readOnly ? bin(t, (now) => { p = now; says.textContent = ''; draw(); }) : null, dated && t.due ? dayTag(t.due, dated === 'late') : null), more.map((m) => m[1]));
  };
  const group = (at) => {
    const all = p[at].filter((t) => !onlyList || t.list === onlyList);
    if (!all.length) return null;
    const ul = el('ul', { class: 'tasks' }, all.map((t) => line(t, at === 'overdue' ? 'late' : at !== 'today')));
    if (at !== 'old' && at !== 'done') {
      const rows = [...ul.children];
      // The ones done last, and the others as they were.
      ul.sorts = () => ul.append(...[false, true].flatMap((done) => rows.filter((_, i) => all[i].checked === done)));
      const n = el('span', { class: 'soft how-done' });
      counts.push(() => {
        const done = all.filter((t) => t.checked).length;
        n.textContent = at === 'today' && done ? ` ${w.doneOf(done, all.length)}` : ` ${all.length - done || ''}`;
      });
      return el('section', {}, el('h2', {}, w.when[at], n), ul);
    }
    return el('details', { class: 'fold' }, el('summary', {}, w.when[at], el('span', { class: 'soft', text: ` ${all.length}` })), at === 'old' ? el('p', { class: 'soft small', text: w.oldText }) : null, ul);
  };
  let counts = [];
  /** The numbers beside the names: what is still to do. */
  const count = () => {
    for (const c of counts) c();
    const open = ['overdue', 'today', 'next', 'noDate'].flatMap((at) => p[at]).filter((t) => !t.checked);
    for (const b of only.children) b.lastChild.textContent = open.filter((t) => !b.value || t.list === b.value).length || '';
  };
  const draw = () => {
    counts = [];
    const groups = ['overdue', 'today', 'next', 'noDate', 'old', 'done'].map(group).filter(Boolean);
    body.replaceChildren(...(groups.length ? groups : [el('p', { class: 'soft', text: w.noTasksHere })]));
    for (const b of only.children) b.setAttribute('aria-pressed', String(b.value === onlyList));
    count();
  };
  const options = (on) => p.lists.map((l) => el('option', { value: l.key, selected: l.key === on, text: l.name }));
  const only = el('div', { class: 'choices of-lists', role: 'group', 'aria-label': w.whichList }, [{ key: '', name: w.allLists }, ...p.lists].map((l) => el('button', { type: 'button', class: 'button small', value: l.key, on: { click: () => {
    onlyList = l.key;
    if (onlyList) list.value = addsTo = onlyList;
    draw();
  } } }, l.key ? listDot(l.key) : null, l.name, el('span', { class: 'soft' }))));
  const make = newIssue();
  const to = issueChoices();
  to.box.hidden = true;
  const LINEAR = 'linear:';
  const list = el('select', { 'aria-label': w.toList, on: { change: () => {
    to.box.hidden = list.value !== LINEAR;
    if (to.box.hidden) addsTo = list.value;
    else to.read().catch(wrong);
  } } }, options(addsTo), book.linear ? el('option', { value: LINEAR, text: 'Linear' }) : null);
  const title = el('input', { type: 'text', maxlength: 500, 'aria-label': w.newTask, placeholder: w.newTask, autocomplete: 'off' });
  const due = el('input', { type: 'date', 'aria-label': w.otherDay, hidden: true });
  const days = el('select', { 'aria-label': w.dueOn, on: { change: () => {
    due.hidden = days.value !== 'other';
    if (!due.hidden) return due.focus();
    addsOn = days.selectedIndex;
  } } }, nearDays().map(([text], i) => el('option', { value: String(i), text })), el('option', { value: 'other', text: w.otherDay }));
  days.selectedIndex = addsOn;
  const add = el('button', { class: 'button main', text: w.addIt });
  const form = el('form', { class: 'inline adding', on: { submit: async (e) => {
    e.preventDefault();
    if (add.disabled) return;
    // Another day chosen and not written, or half written, isn't no day.
    if (!due.hidden && !due.value) {
      due.setCustomValidity(due.validity.badInput ? '' : w.chooseDay);
      due.reportValidity();
      due.setCustomValidity('');
      return;
    }
    add.disabled = true;
    try {
      const day = due.hidden ? nearDays()[days.value][1] : due.value;
      if (list.value === LINEAR) {
        await to.read();
        const made = await make({ title: title.value, due: day, ...to.chosen() });
        title.value = due.value = '';
        due.hidden = true;
        days.selectedIndex = addsOn;
        says.textContent = w.issueMade(made.issue);
        add.disabled = false;
        return void title.focus();
      }
      p = await ask('/api/notebook/add-task', { list: list.value, title: title.value, due: day });
      if (onlyList && onlyList !== list.value) onlyList = '';
      title.value = due.value = says.textContent = '';
      due.hidden = true;
      days.selectedIndex = addsOn;
      draw();
    } catch (err) {
      wrong(err);
    }
    add.disabled = false;
    title.focus();
  } } }, title, list, to.box, days, due, add);
  form.classList.add('new-task');
  draw();
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) })), p.lists.length > 1 ? only : null,
    book.readOnly || !p.lists.length ? null : form, says, body,
    notes.length ? el('details', { class: 'fold' }, el('summary', { text: w.listNotes }), notes.map(chapter)) : null);
}

function tasks(g, change, again, past = false) {
  if (!plans()) return el('p', { class: 'soft', text: w.noGoogleTasks });
  if (!g) return el('p', { class: 'soft', text: book.apart ? w.notWrittenYet : w.notRead });
  const one = (late) => (t) => {
    const about = taskWords(t, t.list, t.key, t.recurring);
    const row = (...inside) => el('div', { class: 'one task' }, inside, late ? past ? el('span', { class: 'day-tag', text: shortDay(localDay(t.due)) }) : dayTag(t.due, true) : null);
    if (!t.id || book.readOnly) return row(el('div', { class: `line${t.checked ? ' ticked' : ''}` }, taskMark(t), about), itsPage(t));
    const box = el('input', { type: 'checkbox', 'data-key': `task ${t.id}`, on: { change: () => change('task', { id: t.id, title: t.said ?? t.title, checked: box.checked }, box) } });
    box.checked = t.checked;
    const line = el('label', { class: `line can${t.checked ? ' ticked' : ''}` }, box, about);
    return row(line, itsPage(t), past || t.url || t.checked ? null : whoWith({ date: g.date, id: t.id, title: t.said ?? t.title }, t.title, t.with, t.recurring || t.pen?.repeats, () => again()), t.pen ? pencil({ ...t.pen, id: t.id }, t.title, (_, from) => again(from)) : null,
      past || t.recurring || t.pen?.repeats || t.url ? null : bin({ id: t.id, title: t.title, said: t.said }, () => again()));
  };
  if (!g.overdue.length && !g.dueToday.length) return el('p', { class: 'soft', text: w.noTasks });
  const head = (text, more = '') => el('p', { class: 'small task-head' }, el('strong', { text }), more && el('span', { class: 'soft', text: ` ${more}` }));
  const done = g.dueToday.filter((t) => t.checked).length;
  return [
    ...(g.overdue.length ? [head(w.overdue), ...g.overdue.map(one(true))] : []),
    ...(g.dueToday.length ? [g.overdue.length || done ? head(past ? w.dueThen : w.dueToday, done ? w.doneOf(done, g.dueToday.length) : '') : null, ...g.dueToday.map(one(false))] : []),
  ];
}
/** A number of the notes' as the language writes it: 0,9 in Portuguese. */
const decimal = (n) => (locale().startsWith('pt') && /^-?\d+\.\d+$/.test(String(n)) ? String(n).replace('.', ',') : String(n ?? ''));

/** A habit: a tick is a click, a number opens a field; one filled in by itself only shows. */
function habit(h, change) {
  const [mark, says] = h.done ? ['✓', w.done] : h.rest ? ['💤', w.rest] : ['○', w.notYet];
  const value = h.input === 'text' ? linkName(h.typed) : decimal(h.value);
  const inside = () => [el('span', { role: 'img', 'aria-label': says, text: mark }), h.name,
    value ? el('span', { class: 'soft', text: `${value}${h.target === undefined ? '' : ` / ${decimal(h.target)}`}` }) : null,
    h.streak > 0 ? el('span', { class: 'soft', title: w.inARow(h.streak, h.weeks), text: `🔥 ${h.streak}` }) : null];
  const item = el('li', { class: h.done ? 'done' : '' });
  if (!h.input || book.readOnly) {
    item.append(...inside().filter(Boolean));
    return item;
  }
  const key = { type: 'button', 'data-key': `habit ${h.property}` };
  if (h.input === 'checkbox') {
    const button = el('button', { ...key, 'aria-pressed': String(h.ticked), on: { click: () => change('habit', { property: h.property, value: String(!h.ticked) }, button) } }, inside());
    item.append(button);
    return item;
  }
  const button = el('button', { ...key, title: w.fillIn, on: { click: () => {
    const field = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': h.name, value: h.input === 'text' ? h.typed : decimal(h.typed), autocomplete: 'off' });
    const close = () => {
      item.replaceChildren(button);
      button.focus();
    };
    item.replaceChildren(el('form', { on: { submit: (e) => {
      e.preventDefault();
      void change('habit', { property: h.property, value: field.value }, field);
    }, keydown: (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    } } }, h.name, field, el('button', { text: w.save }), el('button', { type: 'button', text: w.cancel, on: { click: close } })));
    field.focus();
    field.select();
  } } }, inside());
  item.append(button);
  return item;
}
/** "[[Runes/Algiz|the elk]]" as its note's name; anything else as it is. */
const linkName = (text = '') => /^\[\[([^|\]#]+)[^\]]*\]\]$/.exec(text)?.[1].split('/').at(-1) ?? text;
/**
 * A habit that is a text. Empty, a field with the notes it usually links to suggested: Enter or leaving it saves. Filled
 * in, a card with what the note says of itself, as at the top of the day's note in Obsidian.
 */
function habitField(h, change, choices) {
  const typed = linkName(h.typed);
  const known = choices[h.property] ?? [];
  const streak = () => (h.streak > 0 ? el('span', { class: 'soft', title: w.inARow(h.streak, h.weeks), text: `🔥 ${h.streak}` }) : null);
  const key = `habit ${h.property}`;
  const form = (close) => {
    const list = `choices-${h.property}`;
    const field = el('input', { type: 'text', 'aria-label': h.name, 'data-key': key, value: typed, list: known.length ? list : null, autocomplete: 'off', on: { input: () => {
      save.hidden = !close && !field.value.trim();
    } } });
    const save = el('button', { class: 'button', text: w.save, hidden: !close });
    field.defaultSaid = typed;
    field.addEventListener('change', () => field.value.trim() !== typed && change('habit', { property: h.property, value: field.value }, field));
    return el('form', { class: `said${close ? ' open' : ''}`, on: { submit: (e) => {
      e.preventDefault();
      // Enter and the button have the field say it changed already, or nothing did.
      if (field.value.trim() === typed) close?.();
    }, keydown: (e) => {
      if (e.key !== 'Escape' || !close) return;
      e.stopPropagation();
      field.value = typed;
      close();
    } } }, el('span', { class: 'name', text: h.name }), field, known.length ? el('datalist', { id: list }, known.map((k) => el('option', { value: k.name, label: k.mark ?? null }))) : null, save,
    close ? el('button', { type: 'button', class: 'plain', text: w.cancel, on: { click: () => {
      field.value = typed;
      close();
    } } }) : null, streak());
  };
  if (!typed) return form(null);
  const its = known.find((k) => k.name === typed);
  const note = h.card ? noteOf(h.card.uri) : its?.note;
  // The note's title nearly always starts with its sign, which has a place of its own here.
  const title = h.card?.title ?? typed;
  const mark = its?.mark;
  const name = mark && title.startsWith(mark) ? title.slice(mark.length).trim() || title : title;
  const again = el('button', { type: 'button', class: 'plain', 'data-key': key, text: w.changeIt, 'aria-label': `${w.changeIt}: ${h.name}`, on: { click: () => {
    const open = form(() => {
      open.replaceWith(card);
      again.focus();
    });
    card.replaceWith(open);
    open.querySelector('input').focus();
    open.querySelector('input').select();
  } } });
  const card = el('section', { class: `told ${note ? colour(note.split('/')[0]) : 'grey'}`, 'aria-label': h.name },
    mark ? el('span', { class: 'sign', 'aria-hidden': 'true', text: mark }) : picture(its?.cover, 'card-face', () => ''),
    el('div', { class: 'says' }, el('div', { class: 'soft small' }, h.name, streak()),
      note ? el('a', { class: 'title', href: to.note(note), text: name }) : el('span', { class: 'title', text: name }), h.card?.summary ? el('p', { text: h.card.summary }) : null),
    book.readOnly ? null : again);
  return card;
}
/** The way to the note with the habits' heatmaps, when there is one. */
const habitsLink = (tag) => (book.habits ? el(tag, { class: 'to-habits' }, el('a', { href: to.note(book.habits), text: `📊 ${w.allHabits}` })) : null);
/** A part of a page whose title folds it, and stays so; folded, it says how many are `left`. */
function folding(part, name, left, inside, beside = null, heading = 'h2') {
  const count = el('span', { class: 'how-many' });
  const body = el('div', { id: `part-${part}` }, inside);
  const button = el('button', { type: 'button', 'data-key': `fold ${part}`, 'aria-controls': body.id, on: { click: () => {
    const folded = !book.folded.includes(part);
    book.folded = [...book.folded.filter((p) => p !== part), ...(folded ? [part] : [])];
    draw();
    // When it can't be kept, it's still as chosen until the window closes.
    ask('/api/notebook/folded', { part, folded }).catch(() => {});
  } } }, el('span', { class: 'fold-mark', 'aria-hidden': 'true' }), name, count);
  const draw = (now = left) => {
    left = now;
    const folded = book.folded.includes(part);
    button.setAttribute('aria-expanded', String(!folded));
    count.textContent = folded && left ? left : '';
    body.hidden = folded;
    if (beside) beside.hidden = folded;
  };
  draw();
  return { box: el('section', { class: 'folding' }, el('div', { class: 'top' }, el(heading, {}, button), beside), body), draw };
}
/** A day off for every habit, an illness or a trip: a streak isn't broken by it. */
function restDay(d, change) {
  if (d.rest === undefined || (book.readOnly && !d.rest)) return null;
  const inside = [el('span', { 'aria-hidden': 'true', text: d.rest ? '💤' : '○' }), w.rest];
  if (book.readOnly) return el('li', { class: 'rest-day' }, inside);
  const button = el('button', { type: 'button', 'data-key': 'rest', title: w.restSays, 'aria-pressed': String(d.rest), on: { click: () => change('rest', { rest: !d.rest }, button) } }, inside);
  return el('li', { class: d.rest ? 'rest-day on' : 'rest-day' }, button);
}
function dayTop(d, change, choices) {
  const fields = d.habits.filter((h) => h.input === 'text' && (h.typed || !book.readOnly));
  const chips = d.habits.filter((h) => !fields.includes(h));
  return [
    chips.length ? el('ul', { class: 'chips', 'aria-label': w.habits }, chips.map((h) => habit(h, change)), restDay(d, change), habitsLink('li')) : restDay(d, change) && el('ul', { class: 'chips', 'aria-label': w.habits }, restDay(d, change)),
    ...fields.map((h) => habitField(h, change, choices)),
  ].filter(Boolean);
}
/** The day's events and tasks, side by side. */
function dayPlans(d, change, again, past = false) {
  // Only today's agenda is written: another day without one has none coming.
  if (past && !(plans() && d.google)) return [];
  const g = plans() ? d.google : null;
  const open = g ? [...g.overdue, ...g.dueToday].filter((t) => !t.checked).length : 0;
  return [
    d.google?.says ? el('p', { class: 'soft', text: d.google.says }) : null,
    d.google?.missing.length ? el('p', { class: 'soft' }, `${w.missing(d.google.missing.join(', '))} `, el('a', { href: '#/accounts', text: w.accounts })) : null,
    el('div', { class: 'two' }, folding('agenda', w.agenda, g && !past ? g.events.filter((e) => e.state !== 'over').length : 0, past && !g.events.length ? el('p', { class: 'soft', text: w.noEventsThen }) : agenda(d.google, d.date, again, past)).box, folding('tasks', w.tasks, open, past && !g.overdue.length && !g.dueToday.length ? el('p', { class: 'soft', text: w.noTasksThen }) : tasks(d.google && { ...d.google, date: d.date }, change, again, past)).box),
  ].filter(Boolean);
}

/** The day's titles, as cards with their covers or as a list: { choose, body, draw }. */
function titlesAs() {
  let titles = [];
  // An artist's note has no status, and a project worked on today is being made whatever its note says.
  const how = (m) => m.status || w.doing[m.kind] || '';
  const image = (m) => picture(m.cover, 'thumb', () => el('span', { class: 'thumb', 'aria-hidden': 'true', text: iconOf(m) }));
  const stars = (m) => m.rating && el('span', { class: 'soft by', role: 'img', 'aria-label': w.stars(m.rating), text: '★'.repeat(m.rating) });
  const inside = (m) => [el('span', { class: 'photo' }, image(m)), el('span', { class: 'title', text: m.name }), m.creator ? el('span', { class: 'soft', text: m.creator }) : null, how(m) ? el('span', { class: 'soft', text: how(m) }) : null, stars(m) || null];
  const card = (m) => el('li', {}, m.note ? el('a', { href: to.note(m.note) }, inside(m)) : el('div', {}, inside(m)));
  const line = (m) => (m.note ? row(m, { when: how(m), under: [m.creator, m.rating && '★'.repeat(m.rating)].filter(Boolean).join(' · '), before: image(m) })
    : el('li', {}, el('div', { class: 'row' }, image(m), el('span', { class: 'name', text: m.name }))));
  const body = el('div', {});
  const draw = (all = titles) => {
    titles = all;
    choose.hidden = !all.length;
    body.replaceChildren(...(!all.length ? [] : [book.going === 'list' ? el('ul', { class: 'list' }, all.map(line)) : el('ul', { class: 'cards' }, all.map(card))]));
  };
  const choose = chooseAs(() => book.going, (going) => {
    book.going = going;
    draw();
    // When it can't be kept, it's still as chosen until the window closes.
    ask('/api/notebook/going', { going }).catch(() => {});
  });
  return { choose, body, draw };
}

/** A line to write something down in the inbox. `added` is told when it's there. */
function writeDown(says, added) {
  const text = el('input', { type: 'text', 'aria-label': w.inboxHint, placeholder: w.inboxHint });
  return el('form', { class: 'inline', on: { submit: async (e) => {
    e.preventDefault();
    const sent = text.value;
    try {
      await ask('/api/notebook/inbox', { text: sent });
      says.textContent = '';
      if (text.value === sent) text.value = '';
      await added();
    } catch (err) {
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
  } } }, text, el('button', { class: 'button', text: w.add }));
}

/** On Today: something to write down, and the way to all that waits. */
function inboxPart(mine) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const wait = el('p', { role: 'status' });
  const show = () => wait.replaceChildren(el('a', { href: '#/inbox', text: `${book.waiting ? w.inboxWaits(book.waiting) : w.inboxEmpty} →` }));
  show();
  return el('section', {}, el('h2', { text: w.inbox }), book.readOnly ? null : writeDown(says, () => {
    book.waiting++;
    if (mine !== turn) return;
    show();
    tabs('today');
  }), says, wait);
}

/** What waits to be filed, in the vault's inbox and in each area's: every note goes to its place, or to the trash. */
async function showInbox(mine) {
  let p = await ask('/api/notebook/inboxes');
  if (mine !== turn) return;
  const says = el('p', { class: 'status bad', role: 'status' });
  const filed = el('p', { class: 'soft just-filed', role: 'status', tabindex: -1 });
  const body = el('div', {});
  const again = async () => {
    const next = await ask('/api/notebook/inboxes');
    if (mine !== turn) return;
    p = next;
    draw();
    tabs('inbox');
  };
  const doing = async (work) => {
    says.textContent = '';
    try {
      await work();
      if (mine === turn) await again();
    } catch (e) {
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  };
  const went = (place, note, name) => {
    filed.replaceChildren(`${w.filed(place)} `, el('a', { href: to.note(note), text: name }));
  };
  const drop = (n) => doing(async () => {
    const { count } = await ask(`/api/notebook/links-to?note=${encodeURIComponent(n.note)}`);
    if (count && !(await sureTo(w.deleteNoteAsk(n.name), [`${w.deleteNoteText} ${w.deleteNoteLinks(count)}`], w.inboxDelete))) return;
    const { trash } = await ask('/api/notebook/delete-note', { note: n.note });
    filed.replaceChildren();
    sayHere(w.noteDeleted(n.name), false, () => doing(async () => {
      await ask('/api/notebook/undo-delete', { note: n.note, trash });
      sayHere(w.noteIsBack(n.name));
    }));
  });
  const line = (n, file, places = null) => el('li', {}, el('div', { class: 'row' },
    el('div', { class: 'name' }, el('a', { href: to.note(n.note), text: n.name }), n.date ? el('span', { class: 'around', text: shortDay(localDay(n.date)) }) : null),
    book.readOnly ? null : el('div', { class: 'inline tidy' }, file, el('button', { type: 'button', class: 'button', text: w.inboxDelete, 'aria-label': `${w.inboxDelete}: ${n.name}`, on: { click: () => void drop(n) } }))), places);
  const own = (n) => {
    const places = el('div', { class: 'links', role: 'group', 'aria-label': w.file(n.name), hidden: true }, book.dividers.filter((d) => d.folder && !d.hidden).map((d) =>
      el('button', { type: 'button', class: colour(d.folder), text: nameOf(d), on: { click: () => void doing(async () => {
        const { note } = await ask('/api/notebook/file', { note: n.note, folder: d.folder });
        went(nameOf(d), note, n.name);
      }) } })));
    const where = el('button', { type: 'button', class: 'button', text: w.inboxFile, 'aria-label': `${w.fileIn} ${n.name}`, 'aria-expanded': 'false', on: { click: () => {
      places.hidden = !places.hidden;
      where.setAttribute('aria-expanded', String(!places.hidden));
      if (!places.hidden) places.querySelector('button')?.focus();
    } } });
    return line(n, where, places);
  };
  /** One of an area goes to a folder of it. */
  const ofArea = (a) => (n) => line(n, a.places.length ? el('button', { type: 'button', class: 'button', text: w.inboxFile, 'aria-label': `${w.fileIn} ${n.name}`, on: { click: () => fileDialog(w.file(n.name), [n], a.places, async (_, place) => {
    const { note } = await ask('/api/notebook/sort', { divider: a.divider, area: a.area, note: n.note, to: place.folder });
    went(place.name, note, n.name);
    await again();
    return () => filed.querySelector('a')?.focus();
  }, a.eventsIn) } }) : null);
  const draw = () => {
    book.waiting = (p.own?.length ?? 0) + p.areas.reduce((n, a) => n + a.notes.length, 0);
    const part = (name, notes, one) => el('section', {}, name ? el('h2', {}, name, el('span', { class: 'soft', text: ` ${notes.length}` })) : null, el('ul', { class: 'list' }, notes.map(one)));
    const areas = p.areas.map((a) => part([nameOf(divider(a.divider)), a.name].filter(Boolean).join(' / '), a.notes, ofArea(a)));
    body.replaceChildren(...(p.own?.length ? [part(areas.length ? w.inboxOwn : '', p.own, own)] : []), ...areas, ...(book.waiting ? [] : [el('p', { class: 'soft', text: w.inboxEmpty })]));
  };
  draw();
  turnTo('inbox', 'inbox', el('div', { class: 'top' }, el('h1', { text: w.inbox })), book.readOnly || !p.own ? null : writeDown(says, again), says, filed, body);
}

/** What was watched, read, played or listened to today, or on another `date`: what the day's note has, and a line to add to it. */
function mediaPart(mine, date = '') {
  const has = titlesAs();
  let shown = '';
  const says = el('p', { class: 'soft', role: 'status' });
  const inside = el('div', {});
  const part = folding('media', w.dayMedia, 0, inside, has.choose);
  let known = [];
  const show = async () => {
    const all = await ask(`/api/notebook/media?date=${date}`).catch(() => null);
    if (!all || mine !== turn) return;
    known = all.known;
    // Only where there are games to have been played.
    if (all.systems.length && plays[0].parentNode !== kind) kind.querySelector('[value="ttrpg"]').after(...plays);
    if (all.systems.length !== system.length - 1) system.replaceChildren(el('option', { value: '', text: w.whichSystem }), ...all.systems.map((s) => el('option', { value: s, text: s })));
    const names = [...new Set(known.map((k) => k.name))];
    if (names.length !== titles.children.length) titles.replaceChildren(...names.map((name) => el('option', { value: name })));
    // Drawn again only when something changed, so that the covers don't blink.
    if (shown !== (shown = JSON.stringify(all.today))) has.draw(all.today);
    part.draw(all.today.length);
  };
  const titles = el('datalist', { id: 'media-titles' });
  const kind = el('select', { 'aria-label': w.whichKind, on: { change: () => fits(true) } }, Object.entries(w.did).map(([k, text]) => el('option', { value: k, text })));
  const plays = Object.entries(w.didPlay).map(([k, text]) => el('option', { value: k, text }));
  const isPlay = () => Object.hasOwn(w.didPlay, kind.value);
  const system = el('select', { 'aria-label': w.whichSystem }, el('option', { value: '', text: w.whichSystem }));
  const title = el('input', { type: 'text', 'aria-label': w.mediaTitle, placeholder: w.mediaTitle, list: 'media-titles', autocomplete: 'off', on: { input: () => {
    const same = known.filter((k) => k.name.toLowerCase() === title.value.trim().toLowerCase());
    if (same.length !== 1) return;
    if (same[0].kind === 'liveplay') system.value = same[0].system ?? '';
    if (same[0].kind === (isPlay() ? 'liveplay' : kind.value) || !(w.did[same[0].kind] ?? w.didPlay[same[0].kind])) return;
    kind.value = same[0].kind;
    fits(true);
  } } });
  const finished = el('input', { type: 'checkbox', on: { change: () => fits() } });
  const stars = el('select', { 'aria-label': w.rating }, el('option', { value: '', text: w.noStars }), [5, 4, 3, 2, 1].map((n) => el('option', { value: n, text: '★'.repeat(n) })));
  const ended = el('label', { class: 'tick' }, finished, w.finished);
  /** An album is heard in a day, an artist is never finished, and a project's end is said in its note: nothing to tick. A film is nearly always seen whole. */
  const fits = (chosen) => {
    if (chosen) finished.checked = kind.value === 'film';
    system.hidden = !isPlay();
    ended.hidden = ['music', 'artist', 'project'].includes(kind.value);
    stars.hidden = kind.value !== 'music' && (ended.hidden || !finished.checked);
  };
  const add = el('button', { class: 'button', text: w.add });
  const form = el('form', { class: 'inline', on: { submit: async (e) => {
    e.preventDefault();
    add.disabled = true;
    try {
      const { note, made } = await ask('/api/notebook/media', { date, kind: kind.value, title: title.value, finished: finished.checked && !ended.hidden, rating: stars.hidden ? '' : stars.value, ...(isPlay() ? { system: system.value } : {}) });
      says.className = 'soft';
      says.replaceChildren(!made ? w.mediaThere : isPlay() ? w.playMade : w.mediaMade, ' ', el('a', { href: to.note(note), text: note.split('/').at(-1).replace(/\.md$/i, '') }));
      title.value = stars.value = system.value = '';
      await show();
    } catch (err) {
      says.className = 'status bad';
      says.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    add.disabled = false;
  } } }, kind, title, titles, system, ended, stars, add);
  fits(true);
  has.draw();
  void show();
  inside.append(...(book.readOnly ? [] : [form]), says, has.body);
  return { box: part.box, show };
}

/** Today; or `other`, a day's note opened as one: { note, date, place }. */
async function showToday(mine, other = null) {
  const address = `/api/today${other ? `?date=${other.date}` : ''}`;
  // The notebook's own answer has the day's note: after midnight it is another one.
  const [d, now, choices] = await Promise.all([ask(address), ask('/api/notebook'), ask('/api/notebook/choices')]);
  book = now;
  const note = other?.note ?? book.today;
  const past = other !== null && other.date !== dayOf(new Date());
  const { text } = await ask(`/api/notebook/note?note=${encodeURIComponent(note)}`);
  if (other && text === null) throw new Error(w.notThere);
  if (mine !== turn) return;
  let changing = 0;
  let before = Promise.resolve();
  const topSays = el('p', { class: 'status bad', role: 'status' });
  /** One change after the other: a tick or a value goes to the day's note, and the day is read again from it. */
  const change = (what, sent, from) => {
    changing++;
    before = before.then(async () => {
      try {
        await ask(`/api/notebook/${what}`, { date: d.date, other: other !== null, ...sent });
        topSays.textContent = '';
        await again(from);
      } catch (e) {
        if (from.type === 'checkbox') from.checked = !from.checked;
        topSays.textContent = e instanceof TypeError ? w.failed : e.message;
      }
      changing--;
    });
    return before;
  };
  const top = el('div', {}, dayTop(d, change, choices));
  const planned = el('div', {}, dayPlans(d, change, (from) => again(from), past));
  // Leaving a field saves it: the day isn't drawn again under a click that is still being made.
  let held = false;
  for (const part of [top, planned]) {
    part.addEventListener('pointerdown', () => {
      held = true;
      addEventListener('pointerup', () => setTimeout(() => { held = false; }, 50), { once: true });
    });
  }
  const says = el('p', { class: 'status bad', role: 'status' });
  const body = timed(writing(w.dayText, note, says, mine), note, says);
  const status = el('span', { class: 'status', role: 'status' });
  const question = el('section', { class: 'ask', hidden: true });
  const media = text === null ? null : mediaPart(mine, other?.date);
  const people = text === null ? null : withPart(d.date, mine, other !== null);
  const folder = topOf(note);
  const back = other && wayBack(note);
  const showAll = () => {
    wholeDay = note;
    void route(true);
  };
  const more = other && dropDown('⋯', { 'aria-label': w.moreHere, title: w.moreHere }, () => [
    ...(book.readOnly ? [] : [{ text: w.addFile, run: () => askFiles(body) }]), { text: w.showEverything, run: showAll }, { text: w.openObsidian, href: obsidian(note) },
    ...(book.readOnly ? [] : placeItems(note, other.place, back))]);
  const rest = el('p', { class: 'soft', hidden: true }, `${w.moreInDay} `, el('button', { type: 'button', class: 'plain', text: w.showEverything, on: { click: showAll } }));
  const links = el('div', {});
  // The days beside it, its week and its month: the card at the top of the note links them.
  const near = other && /^%% vault-sync:start day %%[^]*?^(.*\[\[.*)$[^]*?^%% vault-sync:end day %%/m.exec(text)?.[1];
  if (near) void ask('/api/notebook/links', { note, text: near }).then((found) => {
    const open = found.filter((l) => !l.locked && !closed(l.note));
    if (open.length) links.replaceChildren(el('h2', { text: w.linked }), el('div', { class: 'links' }, open.map((l) => el('a', { class: colour(topOf(l.note)), href: to.note(l.note), text: l.name }))));
  }, () => {});
  const name = other ? longDay(d.date) : localDay(d.date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase());
  turnTo(other ? `in:${folder}` : 'today', other ? `note ${colour(folder)}` : colour('/today'),
    other ? el('div', { class: 'head' }, el('div', { class: 'top' }, back, el('div', { class: 'tools' }, more)), el('div', { class: 'named' }, el('h1', { text: name }))) : el('h1', { text: name }), top, topSays,
    el('div', { class: 'top day-top' }, el('h2', { text: w.theDay }), text === null ? null : el('span', { class: 'inline' }, ...(book.readOnly ? [] : [el('button', { type: 'button', class: 'plain small', text: w.addTime, title: 'Ctrl+;', on: { click: () => body.dispatchEvent(new Event('stamp', { cancelable: true })) } }),
      el('button', { type: 'button', class: 'plain small', text: w.addImage, on: { click: () => askImages(body) } })]), status)), question,
    text === null ? el('p', { class: 'soft', text: w.noDay }) : el('div', { class: 'day-text' }, body.dom), says, rest, planned, people?.box, media?.box, other || !(book.inbox || book.waiting) ? null : inboxPart(mine), links);
  /** `from`: what was just changed here; none for the look every minute. */
  const again = async (from = null) => {
    const next = await ask(address).catch(() => null);
    if (!next || mine !== turn) return;
    if (next.date !== d.date || (text === null && next.note)) return void route(true);
    for (let i = 0; held && i < 40; i++) await new Promise((done) => setTimeout(done, 50));
    const on = document.activeElement;
    const typing = [...top.querySelectorAll('.chips form, form.open')].some((f) => !f.contains(from)) || (on !== from && top.contains(on) && on.matches('.said input') && on.value !== on.defaultSaid);
    // Not while a value is being typed or saved, unless it's what was saved; and the keyboard stays where it was.
    if (!typing && (from || !changing)) {
      const key = (top.contains(on) || planned.contains(on)) && (on.dataset.key ?? `habit ${next.habits.find((h) => h.name === on.ariaLabel)?.property}`);
      top.replaceChildren(...dayTop(next, change, choices));
      planned.replaceChildren(...dayPlans(next, change, again, past));
      if (key) [top, planned].flatMap((part) => [...part.querySelectorAll('[data-key]')]).find((x) => x.dataset.key === key)?.focus();
    }
    void media?.show();
    void people?.show();
  };
  todayTimer = setInterval(() => document.hidden || void again(), 60_000);
  if (text === null) return;
  let kept = '';
  live = new LiveNote({ note, text, split: dayParts, body, status, ask: question, words: () => w, readOnly: book.readOnly, gone: () => (other ? (location.hash = back.hash) : route(true)),
    changed: (whole, parts) => {
      rest.hidden = !other || !(besides(whole) || (past && !(plans() && d.google) && agendaIn(whole)));
      // A habit or a task changed in the note: shown without waiting for the minute.
      const now = parts.before + (parts.after ?? '');
      if (kept && kept !== now) void again();
      kept = now;
    } });
}

/** The dividers as they are now, after a change that can bring one out from behind More, or send it there. */
async function dividersAgain() {
  const { dividers, own } = await ask('/api/notebook');
  const again = (all) => all.map((now) => Object.assign(divider(now.folder) ?? {}, now));
  [book.dividers, book.own] = [again(dividers), again(own)];
  if (!screens.hidden) tabs('settings');
}

/** What moves a divider's row: drawn up and down, or with the arrow keys. The others go around it, so it's never let go. */
function gripOf(d, row, moved) {
  const by = (up) => {
    const other = up ? row.previousElementSibling : row.nextElementSibling;
    return other?.dataset.moves ? other : null;
  };
  const step = (up) => {
    const other = by(up);
    if (other) row[up ? 'after' : 'before'](other);
    return Boolean(other);
  };
  const middle = (x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; };
  let was = null;
  const order = () => [...row.parentNode.querySelectorAll('[data-moves]')].map((x) => x.dataset.moves).join('\n');
  const end = () => {
    if (was === null) return;
    row.classList.remove('moving');
    if (order() !== was) moved();
    was = null;
  };
  return el('button', { type: 'button', class: 'grip', title: w.moveHow, 'aria-label': w.moveDivider(nameOf(d)), on: {
    pointerdown: (e) => {
      if (e.button) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      was = order();
      row.classList.add('moving');
    },
    pointermove: (e) => {
      if (was === null) return;
      // Near the edge, the page goes along.
      const box = screens.getBoundingClientRect();
      if (e.clientY < box.top + 50) screens.scrollBy(0, -12);
      else if (e.clientY > box.bottom - 50) screens.scrollBy(0, 12);
      while (by(true) && e.clientY < middle(by(true))) step(true);
      while (by(false) && e.clientY > middle(by(false))) step(false);
    },
    pointerup: end, pointercancel: end,
    keydown: (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      if (step(e.key === 'ArrowUp')) { moved(); row.scrollIntoView({ block: 'nearest' }); }
    },
  } }, el('span', { 'aria-hidden': 'true', text: '⠿' }));
}

/** The order the rows have now, kept one change after the other. */
let ordering = Promise.resolve();
function keepOrder(list) {
  const folders = [...list.querySelectorAll('[data-moves]')].map((x) => x.dataset.moves);
  ordering = ordering.then(async () => {
    try {
      await ask('/api/notebook/order', { folders });
      await dividersAgain();
      await placesAgain();
    } catch (err) {
      showToast(err instanceof TypeError ? w.failed : err.message, 'err');
    }
  });
}

/** Under the dividers: their order and their colours, for Obsidian too. */
let placesAgain = async () => {};
function placesBox(first) {
  const box = el('div', { class: 'its-places' });
  const draw = (p) => {
    const says = el('p', { class: 'muted', role: 'status', text: p.colours === 'waiting' ? w.coloursWait : w.coloursText });
    const colours = el('input', { type: 'checkbox', checked: p.colours !== 'off', on: { change: async () => {
      colours.disabled = true;
      try {
        draw({ ...p, ...(await ask('/api/notebook/obsidian-colours', { on: colours.checked })) });
      } catch (err) {
        colours.checked = !colours.checked;
        colours.disabled = false;
        showToast(err instanceof TypeError ? w.failed : err.message, 'err');
      }
    } } });
    box.replaceChildren(...[
      p.ordered ? el('p', { class: 'muted', text: p.renames.length ? w.orderHere : w.orderSame }) : null,
      p.ordered ? el('div', { class: 'actions' },
        p.renames.length ? el('button', { type: 'button', class: 'secondary', text: w.orderThere, on: { click: async () => {
          const names = el('ul', {}, p.renames.map((m) => el('li', { text: `${m.from} → ${m.to}` })));
          if (await confirmDialog(w.orderAsk, [w.orderAskText, names, w.orderAskAfter], w.orderDo)) await changeDividers([['number-divider', {}]], box, w.orderDone);
        } } }) : null,
        el('button', { type: 'button', class: 'plain small', text: w.orderByNames, on: { click: async () => {
          try {
            await ask('/api/notebook/order', { folders: null });
            location.reload();
          } catch (err) { showToast(err instanceof TypeError ? w.failed : err.message, 'err'); }
        } } })) : null,
      p.colours ? el('label', { class: 'switch' }, colours, w.coloursThere) : null, p.colours ? says : null,
    ].filter(Boolean));
  };
  draw(first);
  placesAgain = async () => { if (box.isConnected) draw(await ask('/api/notebook/places')); };
  return box;
}

/** The colours to choose from, under the divider's row. */
function colourPick(d, row, button) {
  const pick = el('div', { class: 'colours', role: 'group', 'aria-label': w.colourOf(nameOf(d)) }, [...(d.own ? [null] : []), ...[...w.colourNames.keys()].sort((a, b) => (a || 99) - (b || 99))].map((n) =>
    el('button', { type: 'button', class: n === null ? OWN_COLOURS[d.own] : colourClass(n), title: n === null ? w.usualColour : w.colourNames[n], 'aria-label': n === null ? w.usualColour : w.colourNames[n], 'aria-pressed': String(d.colour === n), on: { click: async () => {
      try {
        await ask('/api/notebook/colour', { folder: d.folder, colour: n });
        await dividersAgain();
        button.className = `swatch ${colour(d.folder)}`;
        for (const b of pick.children) b.setAttribute('aria-pressed', String(b.className === colour(d.folder)));
      } catch (err) { showToast(err instanceof TypeError ? w.failed : err.message, 'err'); }
    } } })));
  row.append(pick);
}

/** A divider in the settings: its place, its colour, whether it shows, and the page it opens on. Home and Today have the first three, and the loose notes only whether they show. */
function dividerRow(d, choices) {
  const says = el('span', { class: 'muted' });
  const tell = () => { says.textContent = d.own ? (d.hidden ? w.ownHidden : w.ownTexts)[d.own] : d.hidden ? w.hiddenText : d.folder ? w.kindTexts[d.kind] : w.looseText; };
  const saved = async (box, change, back) => {
    box.disabled = true;
    try {
      await change();
    } catch (err) {
      back();
      showToast(err instanceof TypeError ? w.failed : err.message, 'err');
    }
    box.disabled = false;
    tell();
  };
  const kind = d.folder && !d.own ? el('select', { 'aria-label': w.pageOf(nameOf(d)), hidden: d.hidden, on: { change: () => saved(kind, async () => {
    await ask('/api/notebook/kind', { folder: d.folder, kind: kind.value });
    d.kind = kind.value;
    // The form follows the page; and it shows when the page counts on folders and there are none.
    if (openForm && (row.querySelector('form') || (choices.folders[d.kind] && choices.bare.includes(d.folder)))) openForm();
  }, () => { kind.value = d.kind; }) } }, Object.entries(w.kinds).filter(([v]) => (v !== 'tasks' || d.tasks) && (v !== 'issues' || d.issues)).map(([v, text]) => el('option', { value: v, selected: v === d.kind, text }))) : null;
  let openForm = null;
  const row = el('div', { class: `kind-row${d.hidden ? ' off' : ''}` });
  const show = el('input', { type: 'checkbox', checked: !d.hidden, on: { change: () => saved(show, async () => {
    await ask('/api/notebook/show', { folder: d.folder, shown: show.checked });
    d.hidden = !show.checked;
    row.classList.toggle('off', d.hidden);
    if (kind) kind.hidden = d.hidden;
    await dividersAgain();
  }, () => { show.checked = !d.hidden; }) } });
  tell();
  const changes = d.folder && choices;
  // The Archive is always behind More.
  if (changes && !d.archive) row.dataset.moves = d.folder;
  const swatch = changes ? el('button', { type: 'button', class: `swatch ${colour(d.folder)}`, title: w.colourOf(nameOf(d)), 'aria-label': w.colourOf(nameOf(d)), 'aria-expanded': 'false', on: { click: () => {
    const open = row.querySelector('.colours');
    if (open) open.remove();
    else colourPick(d, row, swatch);
    swatch.setAttribute('aria-expanded', String(!open));
  } } }) : el('span', { class: `swatch ${colour(d.folder)}` });
  const line = el('div', { class: 'kind-line' }, !choices ? null : changes && !d.archive ? gripOf(d, row, () => keepOrder(row.parentNode)) : el('span', { class: 'grip' }), swatch,
    el('label', { class: 'switch' }, show, el('span', { class: 'named' }, el('span', { text: nameOf(d) }), says)), ...(kind ? [kind] : []));
  row.append(line);
  if (d.folder && !d.own && choices) {
    const edit = el('button', { type: 'button', class: 'plain small', text: w.changeIt, 'aria-label': w.changeDivider(nameOf(d)), 'aria-expanded': 'false', on: { click: () => {
      if (row.querySelector('form')) return close();
      openForm();
      row.querySelector('form').elements.name.focus();
    } } });
    openForm = () => {
      row.querySelector('form')?.remove();
      row.append(changeForm(d, choices, close));
      edit.setAttribute('aria-expanded', 'true');
    };
    const close = () => { row.querySelector('form')?.remove(); edit.setAttribute('aria-expanded', 'false'); edit.focus(); };
    line.append(edit);
  }
  return row;
}

/** Changes to a divider, one after the other. The page starts again after them: the settings and the notes can have other paths. */
async function changeDividers(steps, box, done) {
  const controls = [...box.querySelectorAll('button, input, select')];
  for (const x of controls) x.disabled = true;
  const wait = el('p', { class: 'muted', role: 'status', text: w.changingFolders });
  box.append(wait);
  try {
    let left = [];
    for (const [what, sent] of steps) left = (await ask(`/api/notebook/${what}`, sent)).left ?? left;
    sessionStorage.setItem('said', JSON.stringify({ text: done, left }));
    location.reload();
  } catch (err) {
    wait.remove();
    for (const x of controls) x.disabled = false;
    showToast(err instanceof TypeError ? w.failed : err.message, 'err');
  }
}

/** NotesBook's own templates, and the page each one is for. */
const OWN_TEMPLATES = { project: 'projects', recipe: 'recipes' };
/** The template of the new notes. `value()`: what was chosen; undefined on a page that has its own for each kind of note. */
function templatePick(choices, kind, chosen) {
  const gone = chosen && !OWN_TEMPLATES[chosen] && !choices.templates.some((t) => t.template === chosen);
  const pick = el('select', { name: 'template' },
    el('option', { value: '', text: w.blankNote }), el('option', { value: 'project', text: w.simpleProject }), el('option', { value: 'recipe', text: w.simpleRecipe }), choices.templates.map((t) => el('option', { value: t.template, text: t.name })),
    gone ? el('option', { value: chosen, text: w.templateGone, disabled: true }) : null);
  pick.value = chosen;
  const box = el('label', {}, w.newNotesFrom, pick);
  let touched = Boolean(chosen);
  pick.addEventListener('change', () => { touched = true; });
  const own = el('p', { class: 'muted', text: w.ownTemplates });
  const forKind = (k) => {
    box.hidden = !choices.withTemplate.includes(k);
    own.hidden = !box.hidden;
    // A project needs a status to show among the projects, and a recipe its two parts.
    if (!touched) pick.value = Object.keys(OWN_TEMPLATES).find((t) => OWN_TEMPLATES[t] === k) ?? '';
  };
  if (kind) { box.hidden = !choices.withTemplate.includes(kind); own.hidden = !box.hidden; }
  return { nodes: [box, own], forKind, value: () => (box.hidden ? undefined : pick.value) };
}

/** The folders a page counts on, to make in the divider. */
function folderPick(choices, ticked) {
  const box = el('fieldset', { class: 'its-folders' });
  const forKind = (k) => {
    const names = choices.folders[k] ?? [];
    box.hidden = !names.length;
    box.replaceChildren(el('legend', { text: w.itsFolders }), ...names.map((n) => el('label', { class: 'switch' }, el('input', { type: 'checkbox', value: n, checked: ticked && !choices.asked[k].includes(n) }), n)));
  };
  return { box, forKind, value: () => [...box.querySelectorAll('input:checked')].map((x) => x.value) };
}

/** The form of a divider, new or not. `send`: the requests that do what was chosen; none, when nothing changed. */
function dividerForm({ name = '', icon = '', text, ok, close, send }, inside, ...more) {
  const form = el('form', { class: 'divider-form', on: {
    submit: (e) => {
      e.preventDefault();
      const said = { name: form.elements.name.value.trim(), icon: form.elements.icon.value.trim() };
      if (!said.name) return form.elements.name.focus();
      const { steps, done } = send(said);
      if (!steps.length) return close();
      void changeDividers(steps, form, done);
    },
    keydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } },
  } },
  el('div', { class: 'fields' },
    el('label', { class: 'emoji' }, w.dividerIcon, el('input', { name: 'icon', value: icon, maxlength: 16, autocomplete: 'off' })),
    el('label', {}, w.dividerName, el('input', { name: 'name', value: name, maxlength: 60, required: true, autocomplete: 'off' }))),
  el('p', { class: 'muted', text }), ...inside,
  el('div', { class: 'actions' }, el('button', { type: 'submit', text: ok }), el('button', { type: 'button', class: 'secondary', text: w.cancel, on: { click: close } })), ...more);
  return form;
}

function newDividerForm(choices, close) {
  const template = templatePick(choices, '', '');
  const folders = folderPick(choices, true);
  const about = el('p', { class: 'muted' });
  const kind = el('select', { name: 'kind', on: { change: () => show() } }, choices.kinds.map((k) => el('option', { value: k, text: w.kinds[k] })));
  const show = () => {
    about.textContent = w.kindTexts[kind.value];
    folders.forKind(kind.value);
    template.forKind(kind.value);
  };
  show();
  return dividerForm({ text: w.newDividerText, ok: w.addDivider, close,
    send: (said) => ({ steps: [['add-divider', { ...said, kind: kind.value, folders: folders.value(), template: template.value() }]], done: w.dividerAdded(said.name) }) },
  [el('label', {}, w.itsPage, kind), about, folders.box, ...template.nodes]);
}

function changeForm(d, choices, close) {
  const template = templatePick(choices, d.kind, d.template);
  const folders = folderPick(choices, false);
  // Only where there are none yet: any others are the person's own way of keeping them.
  folders.forKind(choices.bare.includes(d.folder) ? d.kind : '');
  const form = dividerForm({ name: d.name, icon: d.icon, text: w.renameText, ok: w.save, close, send: (said) => {
    const steps = [];
    if (template.value() !== undefined && template.value() !== d.template) steps.push(['template', { folder: d.folder, template: template.value() }]);
    if (folders.value().length) steps.push(['divider-folders', { folder: d.folder, kind: d.kind, folders: folders.value() }]);
    const renamed = said.name !== d.name || said.icon !== d.icon;
    if (renamed) steps.push(['rename-divider', { folder: d.folder, ...said }]);
    return { steps, done: renamed ? w.dividerRenamed(said.name) : w.dividerSaved(said.name) };
  } }, [folders.box, ...(d.archive ? [] : template.nodes)],
  d.used || d.archive ? el('p', { class: 'muted', text: d.archive ? w.archiveStays : w.usedText })
    : el('button', { type: 'button', class: 'danger', text: w.removeDivider, on: { click: () => removeDivider(d, form) } }));
  return form;
}

async function removeDivider(d, form) {
  if (await confirmDialog(w.removeAsk(nameOf(d)), w.removeText, w.removeDivider)) await changeDividers([['archive-divider', { folder: d.folder }]], form, w.dividerRemoved(nameOf(d)));
}

/** Under the dividers: a new one, and the ones in the Archive, to have back. */
function moreDividers(old, choices) {
  const box = el('div', { class: 'more-dividers' });
  const add = el('button', { type: 'button', class: 'secondary', text: w.newDivider, on: { click: () => {
    const close = () => { form.replaceWith(add); add.focus(); };
    const form = newDividerForm(choices, close);
    add.replaceWith(form);
    form.elements.name.focus();
  } } });
  box.append(add);
  if (old.length) box.append(el('details', { class: 'removed' }, el('summary', { text: w.inArchive(old.length) }), el('p', { class: 'muted', text: w.inArchiveText }), old.map((d) => {
    const row = el('div', { class: 'kind-row' });
    row.append(el('div', { class: 'kind-line' }, el('span', { class: 'named', text: [d.icon, d.name].filter(Boolean).join(' ') }),
      el('button', { type: 'button', class: 'plain small', text: w.backAsDivider, 'aria-label': `${w.backAsDivider}: ${d.name}`, on: { click: () => void changeDividers([['restore-divider', { folder: d.folder }]], row, w.dividerBack(d.name)) } })));
    return row;
  })));
  return box;
}

/** What was done before the page started again. */
function sayAfter() {
  const said = JSON.parse(sessionStorage.getItem('said') ?? 'null');
  sessionStorage.removeItem('said');
  if (said) showToast(said.left.length ? `${said.text} ${w.linksLeft(said.left)}` : said.text, 'ok', { stay: said.left.length > 0 });
}

// --- Home ----------------------------------------------------------------------------------------------------

const DAY_SIGNS = { wrote: '✏️', reading: '📖', watching: '🎬', playing: '🎮', listening: '🎵', making: '🧶', with: '👥' };
/** How many covers Home shows before it's asked for them all. */
const GOING_SHOWN = 7;
/** The month Home was left on. */
let homeAt = '';

/** Everything at a glance (notebookHome.ts). It names no event or task: it may be shown to others. */
async function showGlance(mine) {
  const [h, d, now] = await Promise.all([ask('/api/notebook/home'), ask('/api/today').catch(() => null), ask('/api/notebook')]);
  if (mine !== turn) return;
  book = now;
  const own = h.days.find((x) => x.date === h.today);
  const clock = new Date().toTimeString().slice(0, 5);
  const g = plans() ? d?.google : null;
  const next = g?.events.filter((e) => e.state !== 'over' && e.start > clock).map((e) => e.start).sort()[0];
  const says = own ? [own.of && ['✅', w.habitsDone(own.done, own.of)], g && ['🗓️', next ? w.nextAt(next) : w.noMore],
    g && ['📋', w.tasksLeft([...g.overdue, ...g.dueToday].filter((t) => !t.checked).length)]].filter(Boolean) : [['', w.noDay]];
  // What is counted stands out: "2 of 4", "21:00".
  const numbers = (text) => text.split(/(\d[\d:]*(?: (?:of|de) \d+)?)/).map((x, i) => (i % 2 ? el('strong', { text: x }) : x));
  const covers = el('ul', { class: 'shelf' }, h.going.slice(0, GOING_SHOWN).map((i) => onShelf(i, 'now')));
  const all = h.going.length > GOING_SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(h.going.length), on: { click: () => {
    covers.append(...h.going.slice(GOING_SHOWN).map((i) => onShelf(i, 'now')));
    all.remove();
    covers.children[GOING_SHOWN].querySelector('a').focus();
  } } }) : null;
  const inside = el('div', {}, h.going.length ? [covers, all] : el('p', { class: 'soft', text: w.nothingOn }));
  const apps = h.apps.length ? el('div', { class: 'my-apps' }, el('ul', { 'aria-label': w.myApps },
    h.apps.map((a) => el('li', {}, el('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer', title: a.url }, a.image ? el('img', { alt: '', src: `/api/notebook/image?image=${encodeURIComponent(a.image)}`, on: { error: (e) => e.target.replaceWith(el('span', { 'aria-hidden': 'true', text: a.icon })) } }) : el('span', { 'aria-hidden': 'true', text: a.icon }), ` ${a.name} ↗`))))) : null;
  const going = folding('home-now', w.goingOn, h.going.length, inside, h.going.length ? cardsOrList('home-now', inside) : null).box;
  const run = (r) => el('li', {}, el('span', { text: r.name }), el('span', { class: 'run' }, r.current ? `🔥 ${w.runOf(r.current, r.weeks)}` : el('span', { class: 'soft', text: w.noStreak }),
    r.best > r.current ? el('span', { class: 'soft', text: w.bestRun(w.runOf(r.best, r.weeks)) }) : null));
  turnTo('home', colour('/home'), el('h1', { text: longDay(h.today) }),
    el('a', { class: 'glance', href: '#/today' }, says.map(([icon, text]) => el('span', {}, icon && el('span', { 'aria-hidden': 'true', text: `${icon} ` }), numbers(text))), el('span', { class: 'glance-go', text: `${w.openToday} →` })),
    h.week ? el('a', { class: `week-line${h.week.ready ? ' ready' : ''}`, href: to.note(h.week.note) }, el('span', { 'aria-hidden': 'true', text: '🗓️' }),
      h.week.ready ? el('span', { class: 'about' }, el('strong', { text: w.weekReady }), el('span', { class: 'soft small', text: [w.weekNumber(h.week.n), h.week.left ? w.weekLeft(h.week.left) : ''].filter(Boolean).join(' · ') }))
        : el('span', { class: 'about' }, el('strong', { text: w.weekNumber(h.week.n) }), el('span', { class: 'soft small', text: weekDates(h.week) })), el('span', { class: 'glance-go', 'aria-hidden': 'true', text: '→' })) : null,
    going,
    // Outside the part above, so that it stays when that is folded.
    apps,
    el('div', { class: 'two glances' }, folding('home-month', w.theMonth, 0, glanceMonth(h, mine)).box,
      el('div', {}, h.records.length ? folding('home-streaks', w.streaks, h.records.filter((r) => r.current).length, el('ul', { class: 'runs' }, h.records.map(run))).box : null,
        folding('home-before', w.thisDay, h.before.length, h.before.length
          ? el('ul', { class: 'years' }, h.before.map((b) => el('li', {}, el('a', { href: to.note(b.note) }, el('strong', { text: b.date.slice(0, 4) }), el('span', { text: b.text })))))
          : el('p', { class: 'soft', text: w.noneBefore })).box)));
}

/** The month: a sign for each thing a day has, and a line as long as the share of its habits done. */
function glanceMonth(h, mine) {
  const title = el('strong', { 'aria-live': 'polite' });
  const room = el('div', {});
  const says = el('p', { class: 'status bad', role: 'status' });
  let asked = 0;
  let month = '';
  const bar = (share) => {
    const done = el('span', {});
    done.style.width = `${Math.round(100 * share)}%`;
    return el('span', { class: 'glance-bar' }, done);
  };
  const cell = (day, known) => {
    const date = dayOf(day);
    if (!date.startsWith(month)) return el('td', {});
    const it = known.get(date);
    const isToday = date === h.today;
    const inside = [el('span', { class: 'glance-number', text: String(day.getDate()) }), el('span', { class: 'glance-signs' }, (it?.signs ?? []).map((s) => el('span', { text: DAY_SIGNS[s] }))), it?.of ? bar(it.done / it.of) : null];
    const label = [longDay(date), ...(it ? [...it.signs.map((s) => w.signs[s]), it.of ? w.habitsDone(it.done, it.of) : ''] : [w.noNoteYet])].filter(Boolean).join(', ');
    return el('td', { 'aria-current': isToday ? 'date' : null }, it || isToday ? el('a', { href: isToday ? '#/today' : to.note(it.note), 'aria-label': label, title: label }, inside) : el('div', {}, inside));
  };
  const draw = (m) => {
    month = m.month;
    title.textContent = localDay(`${month}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
    after.disabled = month >= h.today.slice(0, 7);
    const known = new Map(m.days.map((x) => [x.date, x]));
    const [y, mo] = month.split('-').map(Number);
    const lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7;
    const weeks = Math.ceil((lead + new Date(y, mo, 0).getDate()) / 7);
    const days = (week) => [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(y, mo - 1, 1 - lead + week * 7 + i, 12));
    const named = (x) => x.toLocaleDateString(locale(), { weekday: 'long' });
    room.replaceChildren(el('table', { class: 'glance-month' },
      el('thead', {}, el('tr', {}, days(0).map((x) => el('th', { scope: 'col', abbr: named(x), text: named(x).slice(0, 3) })))),
      el('tbody', {}, Array.from({ length: weeks }, (_, i) => el('tr', {}, days(i).map((x) => cell(x, known)))))));
  };
  const go = async (goal) => {
    const now = ++asked;
    try {
      const m = await ask(`/api/notebook/home-month?month=${goal}`);
      if (mine !== turn || now !== asked) return;
      says.textContent = '';
      homeAt = m.month;
      draw(m);
    } catch (e) {
      says.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  };
  const by = (n) => {
    const [y, mo] = month.split('-').map(Number);
    return dayOf(new Date(y, mo - 1 + n, 1)).slice(0, 7);
  };
  const arrow = (text, label, n) => el('button', { type: 'button', class: 'plain heat-arrow', 'aria-label': label, title: label, text, on: { click: () => void go(by(n)) } });
  const after = arrow('›', w.monthAfter, 1);
  draw(h);
  // Back from a note of another month: that month again.
  if (homeAt && homeAt < month) void go(homeAt);
  return [el('div', { class: 'heat-top' }, arrow('‹', w.monthBefore, -1), title, after), room, says,
    el('p', { class: 'glance-key soft' }, Object.entries(DAY_SIGNS).map(([s, sign]) => el('span', { text: `${sign} ${w.signs[s]}` })), h.records.length ? el('span', {}, bar(0.6), w.barMeans) : null)];
}

/** Keeps where the notes are read, or what NotesBook opens in; the page follows the first at once. */
async function opens(choice) {
  const r = await api('POST', '/api/opens', choice).catch(() => null);
  if (r?.status !== 200) {
    showToast(w.failed, 'err');
    return showSettings('look', '', turn);
  }
  Object.assign(book, choice);
  if (choice.notesIn) {
    find.hidden = inObsidian();
    tabs('settings');
  }
  showToast(w.opens.saved, 'ok');
}

async function showSettings(kind, sub, mine) {
  await openScreens(screens, book.language);
  const [old, choices] = kind === 'look' && !book.readOnly ? await Promise.all([ask('/api/notebook/archived').catch(() => []), ask('/api/notebook/divider-choices').catch(() => null)]) : [[], null];
  if (mine !== turn) return;
  const choose = (label, value, options, pick) => el('label', { class: 'pick' }, label, el('select', { on: { change: (e) => pick(e.target.value) } },
    options.map(([v, text]) => el('option', { value: v, selected: v === value, text }))));
  $('#own-look').replaceChildren(el('h1', { text: w.entries.look }),
    choose(w.language, book.language, [['en', 'English'], ['pt', 'Português']], async (language) => {
      await ask('/api/notebook/language', { language });
      location.reload();
    }),
    el('p', { class: 'muted', text: w.languageText }),
    choose(w.theme, state.settings?.theme ?? book.theme ?? 'system', Object.entries(w.themes), chooseTheme),
    ...(book.readOnly ? [] : [el('h2', { text: w.opens.title }),
      choose(w.opens.notesIn, book.notesIn, Object.entries(w.opens.notesIns), (notesIn) => opens({ notesIn })),
      el('p', { class: 'muted', text: w.opens.notesInText }),
      choose(w.opens.openIn, book.openIn, Object.entries(w.opens.openIns), (openIn) => opens({ openIn })),
      el('p', { class: 'muted', text: w.opens.openInText })]),
    el('h2', { text: w.pages }), el('p', { class: 'muted', text: w.pagesText }),
    el('div', { class: 'kinds' }, withOwn(book.dividers, book.own).map((d) => dividerRow(d, choices)), choices && moreDividers(old, choices)),
    choices && placesBox(choices),
    book.readOnly ? null : el('ul', { class: 'places' }, el('li', {}, el('a', { href: '#/templates' }, el('strong', { text: w.places.templates }), el('span', { class: 'muted', text: w.placeTexts.templates })))));
  page.hidden = true;
  screens.hidden = false;
  tabs(kind === 'trash' ? 'trash' : 'settings');
  showScreen(kind, sub, w);
  if (kind === 'look') sayAfter();
  if (kind === 'settings') await showHome(w);
  if (kind === 'advanced') showAdvanced(w);
  if (kind === 'obsidian') await showObsidian(w, book.readOnly);
  if (kind === 'trash') await showTrash({ w, ask, book, nameOf, divider, when, to, here: () => mine === turn });
  if (kind === 'templates') await showTemplates({ w, ask, book, nameOf, to, here: () => mine === turn });
}

// --- Going around ------------------------------------------------------------------------------------------

async function load() {
  const [now, status] = await Promise.all([ask('/api/notebook'), ask('/api/status').catch(() => null)]);
  book = now;
  attention = toDo(status?.attention).length > 0;
  w = WORDS[book.language] ?? WORDS.en;
  document.documentElement.lang = book.language;
  $('#only-reads').hidden = !book.readOnly;
  $('#only-reads').textContent = w.readsOnly;
  find.hidden = inObsidian();
  find.placeholder = w.search;
  find.setAttribute('aria-label', w.search);
  applyTheme(book.theme ?? 'system');
}

const inSettings = (kind) => OWN.includes(kind) || (kind !== 'today' && SCREENS.includes(kind));
const kindOf = (hash) => hash.split('/')[1];
let leaving = false;

/** What was written must be saved or settled first, and the settings' changes saved or discarded. */
async function mayLeave() {
  leaving = true;
  try {
    return (!live || (await live.leave())) && (await leaveScreen(kindOf(location.hash || '#/today')));
  } finally {
    leaving = false;
  }
}

async function route(again = false) {
  if (!location.hash || location.hash === '#/open') history.replaceState(null, '', firstPage());
  if (inObsidian() && !inSettings(kindOf(location.hash || '#/today'))) {
    // A link to a note, or to the day: Obsidian opens it, and the Settings stay as they are.
    const [, kind, ...rest] = location.hash.split('/');
    const note = kind === 'note' ? decodeURIComponent(rest.join('/')) : kind === 'today' && shownHash ? book.today : '';
    history.replaceState(null, '', shownHash || '#/settings');
    if (note) location.href = obsidian(note);
  }
  if (leaving || ((location.hash || '#/today') === shownHash && !again)) return;
  if (!(await mayLeave())) {
    if (location.hash !== shownHash) history.replaceState(null, '', shownHash);
    return;
  }
  const hash = location.hash || '#/today';
  if (hash !== shownHash) wholeDay = '';
  live = null;
  void awake?.release().catch(() => {});
  awake = null;
  clearInterval(todayTimer);
  const mine = ++turn;
  const wasSettings = inSettings(kindOf(shownHash));
  if (kindOf(hash) === 'book' && kindOf(shownHash) !== 'book') beforeBook = shownHash;
  if (kindOf(hash) === 'note' && ['home', 'inbox'].includes(kindOf(shownHash))) [fromHome, cameFrom] = [hash, kindOf(shownHash)];
  // A book opened from the note doesn't take its way back.
  else if (kindOf(hash) !== 'book' && hash !== fromHome) fromHome = '';
  shownHash = hash;
  placeBeside();
  const [, kind, ...rest] = hash.split('/');
  const what = decodeURIComponent(rest.join('/'));
  if (kind !== 'find') find.value = '';
  try {
    if (wasSettings && !inSettings(kind)) {
      closeScreens();
      // The folders or the theme may have changed there.
      await load();
      if (mine !== turn) return;
    }
    if (kind === 'in') await showFolder(what, mine);
    else if (kind === 'note') await showNote(what, mine);
    else if (kind === 'cook') await showCook(what, mine);
    else if (kind === 'book') showBook(what);
    else if (kind === 'find') await showFound(what, mine);
    else if (inSettings(kind)) await showSettings(kind, what, mine);
    else if (kind === 'home') await showGlance(mine);
    else if (kind === 'inbox') await showInbox(mine);
    else await showToday(mine);
  } catch (e) {
    if (mine !== turn) return;
    // A note that doesn't open still has its way back.
    const d = kind === 'note' || kind === 'cook' ? divider(topOf(what)) : null;
    turnTo(d ? `in:${d.folder}` : '', d ? colour(d.folder) : 'grey', kind === 'today' || kind === 'home' || kind === 'inbox' ? null : wayBack(kind === 'note' || kind === 'cook' ? what : ''), failed(e));
  }
  if (mine !== turn || kind === 'find' || again) return;
  toTop();
  // So that the keyboard scrolls the paper, unless it's already somewhere.
  if (document.activeElement === document.body) (page.hidden ? screens : page).focus({ preventScroll: true });
}

addEventListener('hashchange', () => route());
addEventListener('beforeunload', (e) => {
  if (anyDirty() || live?.stuck) e.preventDefault();
});

// --- In the window -----------------------------------------------------------------------------------------
// NotesBook's own window (scripts/settings-window.ps1) calls these. True: the page takes it from here.

let closing = false;
/** The window's X: saves what is left and closes the window, or asks. */
window.notesbookClose = () => {
  void (async () => {
    if (closing || leaving) return;
    closing = true;
    try {
      if (live && !(await live.leave())) {
        // It can't be saved (NotesBook stopped, say): staying must not be the only way.
        if (!(await sureToClose())) return;
        live.close();
      }
      if (await leaveScreen(null)) location.href = '/notebook/close'; // The window sees it, and closes.
    } finally {
      closing = false;
    }
  })();
  return true;
};

/** NotesBook is stopping, or being updated: saves what is left and lets the window close, without asking. */
window.notesbookSave = () => {
  if (!live) return false;
  void live.leave().catch(() => {}).then(() => {
    live.close();
    location.href = '/notebook/close';
  });
  return true;
};

/** Asks before what can't be undone, on the notebook's own pages: the settings' confirmDialog is only in their screens. */
function sureTo(title, lines, ok) {
  return new Promise((done) => {
    const box = el('dialog', { class: 'sure', 'aria-label': title, on: { close: () => (box.remove(), done(box.returnValue === 'ok')) } },
      el('h2', { text: title }), lines.map((text) => el('p', { text })),
      el('form', { method: 'dialog', class: 'choices' }, el('button', { class: 'button', value: '', text: w.cancel }), el('button', { class: 'button main', value: 'ok', text: ok })));
    page.append(box); // where the notebook's own look is
    box.showModal();
  });
}

function sureToClose() {
  return new Promise((done) => {
    const box = el('dialog', { class: 'sure', on: { close: () => (box.remove(), done(box.returnValue === 'close')) } },
      el('h2', { text: w.closeTitle }), el('p', { text: w.closeText }),
      el('form', { method: 'dialog', class: 'choices' }, el('button', { class: 'button main', value: 'stay', text: w.stay }), el('button', { class: 'button', value: 'close', text: w.closeAnyway })));
    page.append(box); // where the notebook's own look is
    box.showModal();
  });
}

/** A new link for the open window (the tray's menu): the same service's opens here, without reading the page again. */
window.notesbookOpen = (link) => {
  const url = new URL(link);
  if (url.origin !== location.origin || url.pathname !== location.pathname || !book) return false;
  void (async () => {
    // The link also starts a new session, as this one may have expired.
    await fetch(url.pathname + url.search).catch(() => {});
    // From the tray's icon: the window comes forward as it was left.
    if (url.hash === '#/open') return;
    const next = url.hash || firstPage();
    if (next !== shownHash) location.hash = next;
    else if (!live && !inSettings(kindOf(next))) await route(true);
  })();
  return true;
};

let typing;
let beforeSearch = '#/today';
find.addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(() => {
    const q = find.value.trim();
    if (!shownHash.startsWith('#/find/')) beforeSearch = shownHash;
    const next = q ? `#/find/${encodeURIComponent(q)}` : beforeSearch;
    // One step back leaves the search, however many letters it took.
    if (shownHash.startsWith('#/find/') && q) {
      history.replaceState(null, '', next);
      void route();
    } else location.hash = next;
  }, 200);
});

try {
  await load();
  await route();
} catch (e) {
  page.replaceChildren(failed(e));
}
