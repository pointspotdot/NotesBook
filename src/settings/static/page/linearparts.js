// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The pieces of Linear's issues that the tasks and the issues' page share: choosing a state, a person, a priority or a
// day, making an issue, and what can be changed of one from its line in the tasks.

import { el } from './core.js';
import { ask, book, problem, w } from './notebookapp.js';
import { daysTo, localDay, longDay, shortDay } from './notebookdates.js';

/** A list from Linear to choose one of, read when it's opened: a button until then. */
export function linearPick(name, about, read, choose, done) {
  const says = el('span', { class: 'soft small', role: 'status' });
  const wrong = (e) => { says.textContent = problem(e); };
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
export function issueChoices() {
  const box = el('span', { class: 'issue-choices' });
  /** @type {Promise<void> | null} */
  let read = null;
  /** @type {any} */
  let team = null;
  /** @type {any} */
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
export const newIssue = () => {
  let last = { said: '', id: '' };
  return async (it) => {
    const said = JSON.stringify(it);
    if (last.said !== said) last = { said, id: crypto.randomUUID() };
    const made = await ask('/api/notebook/linear-create', { ...it, id: last.id });
    last = { said: '', id: '' };
    return made;
  };
};

export const moveIt = (t) => linearPick(w.changeState, t.title, async () => (await ask(`/api/notebook/linear-states?id=${encodeURIComponent(t.id)}`)).states,
  (s) => ask('/api/notebook/linear-state', { id: t.id, state: s.id }), w.movedTo);

export const giveIt = (t) => linearPick(w.giveTo, t.title, async () => (await ask(`/api/notebook/linear-people?id=${encodeURIComponent(t.id)}`)).people,
  (p) => ask('/api/notebook/linear-assign', { id: t.id, person: p.id }), w.givenTo);

/** Linear's priorities, with none first. */
export const priorityPick = (title, now, chosen) => {
  const pick = el('select', { class: `priority${now ? '' : ' none'}`, 'aria-label': `${w.priority}: ${title}`, on: { change: () => chosen(pick.value) } },
    now === null ? el('option', { value: '-', disabled: true, text: `${w.priority}…` }) : null, Object.entries(w.priorities).map(([v, text]) => el('option', { value: v, text })));
  pick.value = now ?? '-';
  return pick;
};

/** The day as a button, and a field once it's pressed; leaving the field, or Enter, keeps what it says. */
export const dayPick = (title, now, chosen) => {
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
export const dayAndPriority = (t) => {
  const says = el('span', { class: 'soft small', role: 'status' });
  const box = el('span', { class: 'linear-pick' });
  const send = async (what, value, said) => {
    says.textContent = '';
    try {
      await ask('/api/notebook/linear-change', { id: t.id, what, value });
      says.textContent = said;
    } catch (e) {
      says.textContent = problem(e);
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
export const changeIssue = (t) => {
  const box = el('span', { class: 'changes', hidden: true });
  const button = el('button', { type: 'button', class: 'plain', text: w.changeIt, 'aria-label': `${w.changeIt}: ${t.title}`, 'aria-expanded': 'false', on: { click: () => {
    if (!box.firstChild) box.append(moveIt(t), giveIt(t), dayAndPriority(t));
    box.hidden = !box.hidden;
    button.setAttribute('aria-expanded', String(!box.hidden));
  } } });
  return [button, box];
};

export const itsLink = (t) => (t.url ? el('a', { class: 'its-page', href: t.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': w.inLinear(t.title), title: w.inLinear(t.title), text: '↗' }) : null);

/** A Linear issue's own page, and the way to give it to someone: beside its line, so that a click there doesn't tick it. */
export const itsPage = (t) => {
  if (!t.url) return null;
  const [button, box] = t.id && !t.checked && !book.readOnly && book.linear ? changeIssue(t) : [];
  return el('span', { class: 'in-linear' }, button, itsLink(t), box);
};

/** The part of an issue's note that is for writing a comment in Obsidian. */
export const NEW_COMMENT = 'linear-new';

/** Under an issue's note: a comment to send, in place of that part. `show(text)` is told what the note says now. @param {string} note */
export function issueComment(note) {
  const says = el('p', { class: 'status', role: 'status' });
  const words = el('textarea', { rows: 3, 'aria-label': w.newComment, placeholder: w.newComment });
  const send = el('button', { class: 'button main', text: w.sendComment });
  let last = { said: '', id: '' };
  const submit = async (e) => {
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
      says.textContent = problem(err);
    }
    send.disabled = false;
  };
  const dom = el('form', { class: 'inline adding issue-comment', hidden: true, on: { submit } }, words, send, says);
  /** @param {string} text */
  const show = (text) => { dom.hidden = book.readOnly || !book.linear || !text.includes('%% vault-sync:start linear-comments %%'); };
  return { dom, show };
}
