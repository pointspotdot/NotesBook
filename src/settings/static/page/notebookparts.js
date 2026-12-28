// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The pieces that more than one of the notebook's pages is made of: a note in a list, a month, a habit, a small form,
// and what is typed straight into a note.

import { $, el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { dayOf, locale, localDay, longDay, when } from './notebookdates.js';
import { colour, obsidian, to } from './notebooklinks.js';

/** The page being shown, where the notebook's own look is. */
export const page = $('#page');
/** How many of a long list show at first. */
export const SHOWN = 12;
/** And of one with pictures: a shelf, the recipes. */
export const ON_SHELF = 24;

export const failed = (e) => {
  console.error(e); // a mistake in the page says the same as no answer: this tells them apart
  return el('p', { class: 'soft', text: problem(e) });
};

export const row = (n, extra = {}) => el('li', {}, el('a', { class: 'row', href: to.note(n.note) },
  extra.before ?? null,
  extra.swatch ? el('span', { class: `swatch ${colour(n.folder)}` }) : null,
  el('span', { class: 'name' }, n.name, n.around ? el('span', { class: 'around', text: `…${n.around}…` }) : extra.under ? el('span', { class: 'around', text: extra.under }) : null),
  el('span', { class: 'when', text: extra.when ?? when(n.changed) })));

export const folded = (name, list, inside = (n) => row(n)) => (list.length ? el('details', { class: 'fold' }, el('summary', { text: `${name} ${list.length}` }), el('ul', { class: 'list' }, list.map(inside))) : null);

const SIGNS = { item: '• ', todo: '☐ ', done: '☑ ' };
/** A note as a sheet: its name is the link, and the whole sheet can be clicked. With its day, unless `dated` is false. */
export const sheet = (n, { dated = true } = {}) => el('li', { class: 'sheet' },
  el('a', { class: 'title', href: to.note(n.note), text: n.name }),
  el('div', { class: 'says' }, n.lines.length ? n.lines.map((l) => el('p', { class: l.as ?? null, text: `${SIGNS[l.as] ?? ''}${l.text}` })) : el('p', { class: 'soft', text: w.emptySheet }), n.cut && !n.lines.at(-1).text.endsWith('…') ? el('p', { class: 'soft', text: '…' }) : null),
  dated ? el('span', { class: 'soft small', text: when(n.changed) }) : null);

/** A note's picture; with none, or when it can't be had (no internet), what `instead` gives. */
export function picture(cover, cls, instead) {
  if (!cover) return instead();
  const none = () => img.replaceWith(instead());
  const img = el('img', { class: cls, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', src: cover.url ?? `/api/notebook/image?image=${encodeURIComponent(cover.image)}`, on: { error: none, load: () => img.naturalWidth < 10 && none() } });
  return img;
}

/** The first ones of a long list, in `ul`, and the button that shows the rest and goes to the first of them. */
export function firstOnes(ul, items, draw, many = SHOWN) {
  ul.append(...items.slice(0, many).map((i) => draw(i)));
  if (items.length <= many) return [ul];
  const all = el('button', { type: 'button', class: 'plain', text: w.showAll(items.length), on: { click: () => {
    ul.append(...items.slice(many).map((i) => draw(i)));
    all.remove();
    ul.children[many].querySelector('a')?.focus();
  } } });
  return [ul, all];
}

/** A part of a section, with its notes. */
export function chapter(ch) {
  const ul = el('ul', { class: 'list' }, ch.notes.slice(0, SHOWN).map((n) => row(n)));
  const all = ch.notes.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(ch.notes.length), on: { click: () => {
    ul.replaceChildren(...ch.notes.map((n) => row(n)));
    all?.remove();
  } } }) : null;
  return el('section', {}, ch.name ? el('h2', { text: ch.name }) : el('div', { class: 'inline' }), ul, all);
}

/** The two icons: as cards or as a list. `chosen` is told which; `now()` says how it is. */
export function chooseAs(now, chosen, ways = ['cards', 'list']) {
  const names = { cards: w.cards, list: w.kinds.list, groups: w.groups, columns: w.columns };
  const draw = () => {
    for (const b of choose.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === now()));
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
export function cardsOrList(name, box) {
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

/** The way to the folder's board in Obsidian, or a button that makes it. */
export function boardLink(folder, p) {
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
      says.textContent = problem(err);
      e.target.disabled = false;
    }
  } } });
  return [el('p', { class: 'board' }, p.board ? open(p.board) : make(), ' ', says)];
}

/** What was just done, at the foot of the page (Settings has its own way). It goes by itself, or with `stay` on another page.
 * @param {(() => unknown) | null} undo */
export function sayHere(text, stay = false, undo = null) {
  page.querySelector('.said-here')?.remove();
  const said = el('div', { class: 'said-here', role: 'status' }, el('span', { text }),
    undo && el('button', { type: 'button', class: 'button small', text: w.undo, on: { click: () => { said.remove(); void undo?.(); } } }));
  page.append(said);
  if (!stay) setTimeout(() => said.remove(), Math.max(undo ? 15_000 : 5000, text.length * 70));
}

/** Asks before what can't be undone, on the notebook's own pages: the settings' confirmDialog is only in their screens. */
export function sureTo(title, lines, ok) {
  return new Promise((done) => {
    const box = el('dialog', { class: 'sure', 'aria-label': title, on: { close: () => (box.remove(), done(box.returnValue === 'ok')) } },
      el('h2', { text: title }), lines.map((text) => el('p', { text })),
      el('form', { method: 'dialog', class: 'choices' }, el('button', { class: 'button', value: '', text: w.cancel }), el('button', { class: 'button main', value: 'ok', text: ok })));
    page.append(box); // where the notebook's own look is
    box.showModal();
  });
}

/** A word to look for, whatever its accents and capitals. */
export const plainly = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The tab each page with tabs was left on: coming back finds it again. */
export const lastTab = new Map();

/** The names of a page's tabs on a line. `all`: each one's key and name; `panel`: what they show; `go`: called with the one chosen. */
export function tabLine(says, panel, all, go) {
  const tab = ([key, text]) => el('button', { type: 'button', role: 'tab', id: `${panel.id}-${key || 'first'}`, 'aria-controls': panel.id, 'data-key': key, text, on: { click: () => go(key) } });
  const list = all.map(tab);
  const dom = el('div', { class: 'title-tabs', role: 'tablist', 'aria-label': says, hidden: !all.length, on: { keydown: (e) => {
    const at = list.indexOf(e.target);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const next = list[(to + list.length) % list.length];
    go(next.dataset.key);
    next.focus();
  } } }, list);
  const show = (key) => {
    for (const b of list) {
      const on = b.dataset.key === key;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) panel.setAttribute('aria-labelledby', b.id);
    }
  };
  return { dom, show };
}

/**
 * A part of a page whose title folds it, and stays so; folded, it says how many are `left`.
 * @param {HTMLElement | null} beside What is beside the title, folded with it.
 * @param {'h2' | 'h3'} heading
 */
export function folding(part, name, left, inside, beside = null, heading = 'h2') {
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

/**
 * Days as labels, by month, each with who was there when it's said (`withWhom`: what that is, for its hint).
 * @param {{ date: string, note: string, with?: { name: string, note: string }[] }[]} days
 */
export function workedDays(days, withWhom = '') {
  const byMonth = Map.groupBy(days, (d) => d.date.slice(0, 7));
  return el('span', { class: 'worked-days' }, [...byMonth.values()].map((month) => el('span', { class: 'worked-month' },
    el('span', { class: 'soft', text: localDay(month[0].date).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) }),
    el('span', { class: 'worked-each' }, month.map((d) => {
      const day = localDay(d.date);
      return el('span', {},
        el('a', { class: 'worked-day', href: to.note(d.note), title: day.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), text: day.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) }),
        d.with?.length ? el('span', { class: 'soft worked-with', title: withWhom }, d.with.flatMap((p, i) => [i ? ', ' : '', el('a', { href: to.note(p.note), text: p.name })])) : null);
    })))));
}

/** The month each calendar was left on: coming back from a note finds it again. */
export const months = new Map();

/**
 * The way from the month a page shows to another. Quick clicks each count, from the month asked for and not from the one
 * still shown, and only the last answer is drawn.
 * @template M
 * @param {string} month the one shown
 * @param {number} mine
 * @param {object} page
 * @param {(month: string) => Promise<M | null>} page.read null to stay on the one shown
 * @param {(m: M, month: string) => void} page.draw
 * @param {(e: unknown) => void} page.wrong
 * @param {string} [page.last] the last month there is to go to
 */
export function monthSteps(month, mine, { read, draw, wrong, last }) {
  let goal = month;
  let asked = 0;
  /** @param {string} to */
  const go = async (to) => {
    if (last && to > last) return;
    const now = ++asked;
    goal = to;
    try {
      const m = await read(to);
      if (mine !== turn || now !== asked) return;
      if (m === null) return void (goal = month);
      month = to;
      draw(m, to);
    } catch (e) {
      if (mine !== turn || now !== asked) return;
      goal = month;
      wrong(e);
    }
  };
  /** @param {number} n */
  const by = (n) => {
    const [y, mo] = goal.split('-').map(Number);
    return go(dayOf(new Date(y, mo - 1 + n, 1)).slice(0, 7));
  };
  return { go, by };
}

/** A month, Monday first. A day with a note opens it; one without says so, and offers to make it. */
export function monthGrid(month, days, pickEmpty) {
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

export function emptyDay(date) {
  const says = el('span', { class: 'status bad', role: 'status' });
  return el('div', { class: 'empty-day' }, el('span', { role: 'status', text: `${longDay(date)}: ${w.noNoteYet}.` }),
    book.readOnly ? null : el('button', { type: 'button', class: 'button', text: w.makeDay, on: { click: async () => {
      try {
        location.hash = to.note((await ask('/api/notebook/day', { date })).note) ?? '';
      } catch (e) {
        says.textContent = problem(e);
      }
    } } }), says);
}

/** What is typed straight into a note, a field at a time: kept when it's left, and before the page is. */
export function keepsTyped(says) {
  let saves = Promise.resolve();
  /** @type {HTMLElement | null} */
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
          says.textContent = problem(e);
          box.after(says);
        }
      });
    });
    return box;
  };
  /** False once for what couldn't be saved: the reason is next to it, and the text can still be copied. */
  const settle = async () => {
    const at = /** @type {HTMLElement | null} */ (document.activeElement);
    if (at?.matches('.typed-here')) at.blur();
    await saves;
    if (!wrong?.isConnected || told) return true;
    told = true;
    wrong.scrollIntoView({ block: 'center' });
    return false;
  };
  return { field, settle, live: { leave: settle, close() {}, get stuck() { return Boolean(wrong?.isConnected); } } };
}

/** A button that opens a small form; `send` does what it's for. */
export function asking(label, send, ...fields) {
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
      wrong.textContent = problem(err);
    }
    save.disabled = false;
  } } }, fields, save);
  const button = book.readOnly ? null : el('button', { type: 'button', class: 'button small adds', text: label, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    button?.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) /** @type {HTMLElement | null} */ (form.querySelector('input:not([type="date"]), select'))?.focus();
  } } });
  return { button, form, wrong };
}

/**
 * A hidden form with "Create", that a button of the page opens; `send` does what it's for, once at a time.
 * @param {HTMLElement} says where it says what went wrong
 * @param {() => Promise<void>} send
 */
export function creating(says, send, ...fields) {
  const save = el('button', { class: 'button main', text: w.create });
  return el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    says.textContent = '';
    try {
      await send();
    } catch (err) {
      says.textContent = problem(err);
    }
    save.disabled = false;
  } } }, fields, save);
}

/** A number of the notes' as the language writes it: 0,9 in Portuguese. */
export const decimal = (n) => (locale().startsWith('pt') && /^-?\d+\.\d+$/.test(String(n)) ? String(n).replace('.', ',') : String(n ?? ''));

/** "[[Runes/Algiz|the elk]]" as its note's name; anything else as it is. */
export const linkName = (text = '') => /^\[\[([^|\]#]+)[^\]]*\]\]$/.exec(text)?.[1].split('/').at(-1) ?? text;

/** A habit: a tick is a click, a number opens a field; one filled in by itself only shows. */
export function habit(h, change) {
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
