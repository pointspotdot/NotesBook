// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What was watched, read, played, listened to, made or cooked, on Today and on another day's page: what the day's note has, and
// a line to add to it (notebookMedia.ts).

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { to } from './notebooklinks.js';
import { chooseAs, folding, picture, row } from './notebookparts.js';
import { iconOf } from './titleparts.js';

/**
 * @typedef {Awaited<ReturnType<typeof import('../../../notebookMedia.ts').dayMedia>>} DayMedia
 * @typedef {import('../../../notebookMedia.ts').DayTitle} DayTitle
 */

/** The day's titles, as cards with their covers or as a list. */
function titlesAs() {
  /** @type {DayTitle[]} */
  let titles = [];
  // An artist's note has no status, and a project worked on today is being made whatever its note says.
  /** @param {DayTitle} m */
  const how = (m) => m.status || w.doing[m.kind] || '';
  /** @param {DayTitle} m */
  const image = (m) => picture(m.cover, 'thumb', () => el('span', { class: 'thumb', 'aria-hidden': 'true', text: iconOf(m) }));
  /** @param {DayTitle} m */
  const card = (m) => {
    const inside = [el('span', { class: 'photo' }, image(m)), el('span', { class: 'title', text: m.name }), m.creator ? el('span', { class: 'soft', text: m.creator }) : null, how(m) ? el('span', { class: 'soft', text: how(m) }) : null,
      m.rating ? el('span', { class: 'soft by', role: 'img', 'aria-label': w.stars(m.rating), text: '★'.repeat(m.rating) }) : null];
    return el('li', {}, m.note ? el('a', { href: to.note(m.note) }, inside) : el('div', {}, inside));
  };
  /** @param {DayTitle} m */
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

/** The line to add one: what was done, its title, and for some a game, whether it was finished and its stars. */
function addLine(date, added) {
  const option = (value, text) => el('option', { value, text });
  const says = el('p', { class: 'soft', role: 'status' });
  /** @type {DayMedia['known']} */
  let known = [];
  const titles = el('datalist', { id: 'media-titles' });
  const kind = el('select', { 'aria-label': w.whichKind, on: { change: () => fits(true) } }, Object.entries(w.did).map(([k, text]) => option(k, text)));
  const plays = Object.entries(w.didPlay).map(([k, text]) => option(k, text));
  const cooked = option('recipe', w.didCook);
  const isPlay = () => Object.hasOwn(w.didPlay, kind.value);
  const system = el('select', { 'aria-label': w.whichSystem }, option('', w.whichSystem));
  /** The title of a note there is says what it is, and an actual play's its game. */
  const knows = () => {
    const same = known.filter((k) => k.name.toLowerCase() === title.value.trim().toLowerCase());
    if (same.length !== 1) return;
    const [its] = same;
    if (its.kind === 'liveplay') system.value = its.system ?? '';
    if (its.kind === (isPlay() ? 'liveplay' : kind.value) || !(w.did[its.kind] ?? w.didPlay[its.kind] ?? (its.kind === 'recipe'))) return;
    kind.value = its.kind;
    fits(true);
  };
  const title = el('input', { type: 'text', 'aria-label': w.mediaTitle, placeholder: w.mediaTitle, list: 'media-titles', autocomplete: 'off', on: { input: knows } });
  const finished = el('input', { type: 'checkbox', on: { change: () => fits() } });
  const stars = el('select', { 'aria-label': w.rating }, option('', w.noStars), [5, 4, 3, 2, 1].map((n) => option(n, '★'.repeat(n))));
  const ended = el('label', { class: 'tick' }, finished, w.finished);
  /** An album is heard in a day, an artist is never finished, a project's end is said in its note, and a recipe is only cooked: nothing to tick. A film is nearly always seen whole. */
  const fits = (chosen = false) => {
    if (chosen) finished.checked = kind.value === 'film';
    system.hidden = !isPlay();
    ended.hidden = ['music', 'artist', 'project', 'recipe'].includes(kind.value);
    stars.hidden = kind.value !== 'music' && (ended.hidden || !finished.checked);
  };
  const add = el('button', { class: 'button', text: w.add });
  const form = el('form', { class: 'inline', on: { submit: async (e) => {
    e.preventDefault();
    add.disabled = true;
    try {
      const { note, made } = await ask('/api/notebook/media', { date, kind: kind.value, title: title.value, finished: finished.checked && !ended.hidden, rating: stars.hidden ? '' : stars.value, ...(isPlay() ? { system: system.value } : {}) });
      says.className = 'soft';
      says.replaceChildren(!made ? w.mediaThere : isPlay() ? w.playMade : kind.value === 'recipe' ? w.recipeMade : w.mediaMade, ' ', el('a', { href: to.note(note), text: note.split('/').at(-1).replace(/\.md$/i, '') }));
      title.value = stars.value = system.value = '';
      await added();
    } catch (err) {
      says.className = 'status bad';
      says.textContent = problem(err);
    }
    add.disabled = false;
  } } }, kind, title, titles, system, ended, stars, add);
  fits(true);

  /** What there is to choose from. @param {DayMedia} all */
  const offer = (all) => {
    known = all.known;
    // Only where there are games to have been played.
    if (all.systems.length && !kind.contains(plays[0])) kind.querySelector('[value="ttrpg"]')?.after(...plays);
    if (all.cooks && !kind.contains(cooked)) kind.append(cooked);
    if (all.systems.length !== system.options.length - 1) system.replaceChildren(option('', w.whichSystem), ...all.systems.map((s) => option(s, s)));
    const names = [...new Set(known.map((k) => k.name))];
    if (names.length !== titles.children.length) titles.replaceChildren(...names.map((name) => el('option', { value: name })));
  };
  return { form, says, offer };
}

/**
 * Today's, or another `date`'s.
 * @param {number} mine
 */
export function mediaPart(mine, date = '') {
  const has = titlesAs();
  let shown = '';
  const show = async () => {
    /** @type {DayMedia | null} */
    const all = await ask(`/api/notebook/media?date=${date}`).catch(() => null);
    if (!all || mine !== turn) return;
    line.offer(all);
    // Drawn again only when something changed, so that the covers don't blink.
    if (shown !== (shown = JSON.stringify(all.today))) has.draw(all.today);
    part.draw(all.today.length);
  };
  const line = addLine(date, show);
  const inside = el('div', {}, book.readOnly ? null : line.form, line.says, has.body);
  const part = folding('media', w.dayMedia, 0, inside, has.choose);
  has.draw();
  void show();
  return { box: part.box, show };
}
