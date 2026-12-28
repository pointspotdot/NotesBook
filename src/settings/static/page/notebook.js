// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook: the vault's folders as dividers, their notes, and the day. One page per hash route (#/today,
// #/in/<folder>, #/note/<note>, #/find/<words>, #/settings and the settings' screens: #/accounts, #/help/<guide>…). Everything from the vault goes in as text, never as HTML.

import { $, SCREENS, anyDirty, api, applyTheme, chooseTheme, confirmDialog, el, showToast, state, toTop } from './core.js';
import { closeScreens, leaveScreen, openScreens, showAdvanced, showHome, showScreen, toDo } from './notebooksettings.js';
import { OWN, withOwn } from './settingsmap.js';
import { showObsidian } from './connectobsidian.js';
import { showTemplates } from './templatespage.js';
import { showTrash } from './trashpage.js';
import { NoteBox } from './noteeditor.js';
import { LiveNote, edits, noteParts } from './noteediting.js';
import { askFiles, askImages, forWriting, timed } from './notewriting.js';
import { inInbox, isTemplate, placeItems } from './noteplace.js';
import { dropDown } from './dropdown.js';
import { ask, book, live, nextTurn, setBook, setLanguage, setLive, turn, w } from './notebookapp.js';
import { when, two } from './notebookdates.js';
import { closed, to, topOf, divider, nameOf, colourClass, OWN_COLOURS, colour, obsidian } from './notebooklinks.js';
import { failed, row, asking, page, chapter, sheet, ON_SHELF, cardsOrList } from './notebookparts.js';
import { showHealth } from './healthpage.js';
import { showTasks } from './taskspage.js';
import { showIssues } from './issuespage.js';
import { showProjects } from './projectspage.js';
import { showCrafts } from './craftspage.js';
import { showRecipes } from './recipespage.js';
import { letSleep, showCook } from './cookpage.js';
import { showShelf } from './shelfpage.js';
import { showPeople } from './peoplepage.js';
import { showSpirit } from './spiritpage.js';
import { showGames } from './gamespage.js';
import { showArea } from './areaspage.js';
import { showInbox } from './inboxpage.js';
import { showGlance } from './homepage.js';
import { showCalendar } from './calendarpage.js';
import { showWeek } from './weekpage.js';
import { showToday } from './todaypage.js';
import { showNotePage } from './notepage.js';
import { typeDialog } from './typedialog.js';
import { chaptersLeft, filterBar, filtersOf } from './filterbar.js';
import { ICONS } from './titleparts.js';
import { project } from './projectparts.js';
import { titled } from './taskparts.js';

const screens = $('#screens');
const find = $('#find');
let more = false;
let attention = false;
let shownHash = '';
/** Where a book was opened from: its way back. */
let beforeBook = '';
/** The note that was opened from Home or from the Inbox, which goes back there. */
let fromHome = '';
let cameFrom = '';
let todayTimer;
const OWN_ICONS = { home: '🏠', today: '📖' };
/** Where NotesBook opens: Today; with it turned off, Home. */
const firstPage = () => (divider('/today').hidden && !divider('/home').hidden ? '#/home' : '#/today');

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

/** Where a note is written, with what it asks of the page. `mine` is null for a note that stays when the page turns. */
const writing = (label, note, says, mine) => new NoteBox({ label, task: w.toDo, mark: w.marked, ...forWriting(note, says, mine, openBook) });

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

async function showFolder(folder, mine) {
  const kind = divider(folder)?.kind;
  if (kind === 'calendar') return showCalendar(folder, mine, { turnTo, folderTop });
  if (kind === 'shelf') return showShelf(folder, mine, { turnTo, folderTop });
  if (kind === 'projects') return showProjects(folder, mine, { turnTo, folderTop });
  if (kind === 'issues') return showIssues(folder, mine, { turnTo, folderTop });
  if (kind === 'sheets') return showSheets(folder, mine);
  if (kind === 'tasks') return showTasks(folder, mine, { turnTo });
  if (kind === 'area') return showArea(folder, mine, { turnTo, folderTop, tabs });
  if (kind === 'systems') return showGames(folder, mine, { turnTo, showFile });
  if (kind === 'crafts') return showCrafts(folder, mine, { turnTo, showFile });
  if (kind === 'health') return showHealth(folder, mine, { turnTo, folderTop, again: () => route(true) });
  if (kind === 'people') return showPeople(folder, mine, { turnTo });
  if (kind === 'spirit') return showSpirit(folder, mine, { turnTo, folderTop, again: () => route(true) });
  if (kind === 'misc') return showMisc(folder, mine);
  if (kind === 'recipes') return showRecipes(folder, mine, { turnTo });
  const [list, got] = await Promise.all([ask(`/api/notebook/divider?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const body = el('div', {});
  const draw = () => body.replaceChildren(...chaptersLeft(list, bar).map(chapter));
  const bar = filterBar(folder, got, draw);
  draw();
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), bar.dom, list.length ? body : el('p', { class: 'soft', text: w.empty }));
}

async function showSheets(folder, mine) {
  const [list, got] = await Promise.all([ask(`/api/notebook/sheets?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const body = el('div', { class: 'cards-here' });
  const draw = () => body.replaceChildren(...chaptersLeft(list, bar).map((ch) => {
    const ul = el('ul', { class: 'sheets' }, ch.notes.slice(0, ON_SHELF).map((n) => sheet(n)));
    const all = ch.notes.length > ON_SHELF ? el('button', { type: 'button', class: 'plain', text: w.showAll(ch.notes.length), on: { click: () => {
      ul.append(...ch.notes.slice(ON_SHELF).map((n) => sheet(n)));
      all.remove();
      ul.children[ON_SHELF].querySelector('a').focus();
    } } }) : null;
    return el('section', {}, ch.name ? el('h2', { text: ch.name }) : null, ul, all);
  }));
  const bar = filterBar(folder, got, draw);
  draw();
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), bar.dom, list.length ? body : el('p', { class: 'soft', text: w.empty }));
}

/** Opens a PDF beside the page or, in a narrow window, on its own. With `stay`, one that is open already stays on the page it's on. */
function openBook(file, at, folder, stay = false) {
  if (!roomBeside.matches) location.hash = to.book(file, at);
  else openBeside(file, stay && held.book?.file === file ? undefined : at, folder);
}

/** Opens a note or a PDF beside the page or, in a narrow window, on its own: an oracle, a pattern. */
function showFile(file, folder) {
  if (roomBeside.matches) openBeside(file.note ?? file.book, undefined, folder);
  else location.hash = file.note ? to.note(file.note) : to.book(file.book);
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
    all.replaceChildren(...(shown.length ? shown.map((g) => el('section', {}, g.name ? el('h2', { text: g.name }) : null, el('ul', { class: 'sheets' }, g.notes.map((n) => sheet(n, { dated: false })), g.locked.map(lockedSheet)))) : [el('p', { class: 'soft', role: 'status', text: q ? w.none(q) : w.empty })]));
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
  setLive({ leave: async () => {
    if (adding.form.hidden || told || !text.value.trim()) return true;
    told = true;
    adding.wrong.textContent = w.notKept;
    text.focus();
    return false;
  }, close() {}, get stuck() { return Boolean(!adding.form.hidden && text.isConnected && text.value.trim()); } });
}
const lockedSheet = (l) => el('li', { class: 'sheet locked-sheet' }, el('a', { class: 'title', href: obsidian(l.file), text: l.name }), el('div', { class: 'says' }, el('p', { class: 'soft', text: `🔒 ${w.lockedNote}` })), el('span', { class: 'soft small', text: w.openObsidian }));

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

/** From a note to its divider's page, or to Today. */
function wayBack(note) {
  if (fromHome && fromHome === shownHash) return el('a', { class: 'plain', href: `#/${cameFrom}`, text: `← ${cameFrom === 'inbox' ? w.inbox : w.home}` });
  if (inInbox(note)) return el('a', { class: 'plain', href: '#/inbox', text: `← ${w.inbox}` });
  if (isTemplate(note)) return el('a', { class: 'plain', href: '#/templates', text: `← ${w.places.templates}` });
  const d = divider(topOf(note));
  return el('a', { class: 'plain', href: d ? to.folder(d.folder) : '#/today', text: `← ${d ? nameOf(d) : w.today}` });
}

/** The day's note shown as any other, with all that is in it. */
let wholeDay = '';
/** What the page of a note, a day or a week needs of the notebook; `place`: where the note is, when it's one opened as that. */
const noteShell = (place = null) => ({
  turnTo, wayBack, tabs, askImages, askFiles,
  writing: (name, note, says, mine) => timed(writing(name, note, says, mine), note, says),
  places: (note, back) => placeItems(note, place, back, route),
  more: (items) => dropDown('⋯', { 'aria-label': w.moreHere, title: w.moreHere }, items),
  whole: (note) => {
    wholeDay = note;
    void route(true);
  },
  reload: () => void route(true),
  everyMinute: (run) => { todayTimer = setInterval(run, 60_000); },
  keep: (its) => setLive(new LiveNote({ split: noteParts, ...its, words: () => w, readOnly: book.readOnly })),
});

/** A note: a day's and a week's have pages of their own, until everything in them is asked for. */
async function showNote(note, mine) {
  if (closed(note)) throw new Error(w.phoneOwn);
  const daysIn = () => ask(`/api/notebook/days?note=${encodeURIComponent(note)}`).catch(() => []);
  const [{ text, place }, days] = await Promise.all([ask(`/api/notebook/note?place&note=${encodeURIComponent(note)}`), daysIn()]);
  if (text === null) throw new Error(w.notThere);
  if (mine !== turn) return;
  if (place.date && wholeDay !== note) return showToday(mine, noteShell(place), { note, date: place.date });
  if (place.week && wholeDay !== note) return showWeek(note, mine, text, noteShell(place));
  showNotePage(note, mine, { text, place, days }, daysIn, { ...noteShell(place), showFile, openBook });
}

async function showFound(query, mine) {
  const list = await ask(`/api/notebook/search?q=${encodeURIComponent(query)}`);
  if (mine !== turn) return;
  turnTo('find', 'settings', el('h1', { text: w.searchTitle }),
    el('p', { class: 'soft', role: 'status', text: !list.length ? w.none(query) : list.length >= 60 ? w.foundMany(list.length) : w.found(list.length) }),
    el('ul', { class: 'list' }, list.map((n) => row(n, { swatch: true }))));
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
  sayAfter();
  if (kind === 'settings') await showHome(w);
  if (kind === 'advanced') showAdvanced(w);
  if (kind === 'obsidian') await showObsidian(w, book.readOnly);
  if (kind === 'trash') await showTrash({ w, ask, book, nameOf, divider, when, to, here: () => mine === turn });
  if (kind === 'templates') await showTemplates({ w, ask, book, nameOf, to, here: () => mine === turn });
}

// --- Going around ------------------------------------------------------------------------------------------

async function load() {
  const [now, status] = await Promise.all([ask('/api/notebook'), ask('/api/status').catch(() => null)]);
  setBook(now);
  attention = toDo(status?.attention).length > 0;
  setLanguage(book.language);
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
  setLive(null);
  letSleep();
  clearInterval(todayTimer);
  const mine = nextTurn();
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
    else if (kind === 'cook') await showCook(what, mine, { turnTo });
    else if (kind === 'book') showBook(what);
    else if (kind === 'find') await showFound(what, mine);
    else if (inSettings(kind)) await showSettings(kind, what, mine);
    else if (kind === 'home') await showGlance(mine, { turnTo });
    else if (kind === 'inbox') await showInbox(mine, { turnTo, tabs });
    else await showToday(mine, noteShell());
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
