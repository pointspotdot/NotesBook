// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook: the vault's folders as dividers, their notes, and the day. One page per hash route (#/today,
// #/in/<folder>, #/note/<note>, #/find/<words>, #/settings and the settings' screens: #/accounts, #/help/<guide>…). Everything from the vault goes in as text, never as HTML.

import { reconnect } from './connection.js';
import { $, SCREENS, anyDirty, api, applyTheme, el, toTop } from './core.js';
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
import { when } from './notebookdates.js';
import { closed, to, topOf, divider, nameOf, colour, obsidian } from './notebooklinks.js';
import { failed, asking, page, cardsOrList } from './notebookparts.js';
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
import { bookBeside } from './bookbeside.js';
import { showBook } from './bookpage.js';
import { sayAfter } from './sectionforms.js';
import { drawLook, readLook } from './lookpage.js';
import { folderTop } from './foldertop.js';
import { showFound, showList, showSheets } from './listpage.js';
import { showMisc } from './miscpage.js';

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
const writing = (label, note, says, mine) => new NoteBox({ label, task: w.toDo, mark: w.marked, ...forWriting(note, says, mine, beside.openBook) });

for (const type of ['dragover', 'drop']) addEventListener(type, (e) => {
  if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files') || e.target.closest?.('input[type="file"]')) return;
  e.preventDefault();
  if (!e.target.closest?.('.write')) e.dataTransfer.dropEffect = 'none';
});

// --- Pages -------------------------------------------------------------------------------------------------

async function showFolder(folder, mine) {
  const kind = divider(folder)?.kind;
  if (kind === 'calendar') return showCalendar(folder, mine, { turnTo, folderTop });
  if (kind === 'shelf') return showShelf(folder, mine, { turnTo, folderTop });
  if (kind === 'projects') return showProjects(folder, mine, { turnTo, folderTop });
  if (kind === 'issues') return showIssues(folder, mine, { turnTo, folderTop });
  if (kind === 'sheets') return showSheets(folder, mine, { turnTo, folderTop });
  if (kind === 'tasks') return showTasks(folder, mine, { turnTo });
  if (kind === 'area') return showArea(folder, mine, { turnTo, folderTop, tabs });
  if (kind === 'systems') return showGames(folder, mine, { turnTo, showFile: beside.showFile });
  if (kind === 'crafts') return showCrafts(folder, mine, { turnTo, showFile: beside.showFile });
  if (kind === 'health') return showHealth(folder, mine, { turnTo, folderTop, again: () => route(true), openBook: beside.openBook });
  if (kind === 'people') return showPeople(folder, mine, { turnTo });
  if (kind === 'spirit') return showSpirit(folder, mine, { turnTo, folderTop, again: () => route(true) });
  if (kind === 'misc') return showMisc(folder, mine, { turnTo });
  if (kind === 'recipes') return showRecipes(folder, mine, { turnTo });
  return showList(folder, mine, { turnTo, folderTop });
}

/** What is open beside the notes: a PDF, or a note to read. */
const beside = bookBeside($('#beside'), $('#between'), $('main'), (title, note, says) => {
  const box = writing(title, note, says, null);
  box.tidy({ title });
  box.readOnly = true;
  return { dom: box.dom, show: (text) => box.replace(edits(box.value, noteParts(text).body)), close: () => box.destroy() };
});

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
  showNotePage(note, mine, { text, place, days }, daysIn, { ...noteShell(place), showFile: beside.showFile, openBook: beside.openBook });
}

/** One of the settings' screens. Appearance is always drawn: the settings' search finds the sections in it. */
async function showSettings(kind, sub, mine) {
  await openScreens(screens, book.language);
  const its = await readLook(kind === 'look');
  if (mine !== turn) return;
  drawLook($('#own-look'), its, {
    screens,
    sides: () => { if (!screens.hidden) tabs('settings'); },
    readIn: () => {
      find.hidden = inObsidian();
      tabs('settings');
    },
    again: () => showSettings('look', '', turn),
  });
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
  beside.place(hash);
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
    else if (kind === 'book') showBook(what, beforeBook, { turnTo, beside });
    else if (kind === 'find') await showFound(what, mine, { turnTo });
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

/** A link the window brings by itself, as this page was let go: it goes on as it is, or at the service's new address. */
window.notesbookReconnect = (link) => {
  void reconnect(link, async () => {
    const box = document.activeElement;
    const writing = (box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement) && box.value !== box.defaultValue;
    return !writing && !anyDirty() && (!live || (await live.leave()));
  });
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
