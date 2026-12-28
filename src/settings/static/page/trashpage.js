// SPDX-License-Identifier: GPL-3.0-or-later
// Trash, behind More and in Settings → Advanced: the notes in the vault's .trash folder, to read and to put back
// (notebookTrash.ts). It is among the settings so that who writes in Obsidian has it too.

import { $, el, showToast } from './core.js';

/** How many show before the rest is asked for. */
const FEW = 50;

/** `w`: the words; `ask`: a request; `divider`, `nameOf`: a section and its name; `here()`: whether this page is still the one shown. */
export async function showTrash({ w, ask, book, nameOf, divider, when, to, here }) {
  const page = $('#own-trash');
  const back = el('p', { class: 'trash-back', role: 'status', tabindex: -1 });
  const body = el('div', {});
  const problem = (e) => (e instanceof TypeError ? w.failed : e.message);
  const where = (note) => note.split('/').slice(0, -1).map((f, i) => (!i && divider(f) ? nameOf(divider(f)) : f)).join(' / ') || w.loose;
  let all = false;

  const row = (n) => {
    const text = el('pre', { class: 'trash-text', hidden: true, tabindex: 0, 'aria-label': n.name });
    const read = el('button', { type: 'button', class: 'small secondary', text: w.trashRead, 'aria-label': `${w.trashRead}: ${n.name}`, 'aria-expanded': 'false', on: { click: async () => {
      try {
        if (text.hidden) text.textContent = (await ask(`/api/notebook/trash-note?trash=${encodeURIComponent(n.trash)}`)).text.trim() || w.trashBlank;
        text.hidden = !text.hidden;
        read.setAttribute('aria-expanded', String(!text.hidden));
      } catch (e) {
        showToast(problem(e), 'err');
      }
    } } });
    const tools = el('div', { class: 'trash-tools' }, read);
    const restore = async (sent, buttons) => {
      for (const b of buttons) b.disabled = true;
      try {
        const { note } = await ask('/api/notebook/restore-note', { trash: n.trash, ...sent });
        if (!here()) return;
        back.replaceChildren(`${w.trashIsBack(where(note))} `, el('a', { href: to.note(note), text: note.split('/').at(-1).replace(/\.md$/i, '') }));
        await draw();
        back.focus();
      } catch (e) {
        for (const b of buttons) b.disabled = false;
        showToast(problem(e), 'err');
      }
    };
    /** Its place isn't known: a section, or a folder in one. */
    const choose = async (open) => {
      let folders;
      try {
        folders = await ask('/api/notebook/note-folders');
      } catch (e) {
        return showToast(problem(e), 'err');
      }
      const pick = el('select', { 'aria-label': `${w.trashWhere}: ${n.name}` }, folders.flatMap((d) => [el('option', { value: d.folder, text: [d.icon, d.name].filter(Boolean).join(' ') }),
        ...d.inside.map((f) => el('option', { value: f.folder, text: `${'\u2003'.repeat(f.deep + 1)}${f.name}` }))]));
      const go = el('button', { type: 'submit', class: 'small', text: w.trashBack });
      const form = el('form', { class: 'copy-form', on: { submit: (e) => { e.preventDefault(); void restore({ folder: pick.value }, [go]); }, keydown: (e) => {
        if (e.key === 'Escape') { form.replaceWith(open); open.focus(); }
      } } }, pick, go);
      open.replaceWith(form);
      pick.focus();
    };
    if (!book.readOnly) {
      const put = el('button', { type: 'button', class: 'small', text: n.note ? w.trashBack : w.trashBackIn, 'aria-label': `${n.note ? w.trashBack : w.trashBackIn} ${n.name}`, on: { click: () => void (n.note ? restore({}, [put]) : choose(put)) } });
      tools.append(put);
    }
    return el('li', { class: 'trash-row' }, el('div', { class: 'trash-line' }, el('div', { class: 'trash-name' }, el('strong', { text: n.name }), el('span', { class: 'muted', text: n.note ? w.trashWas(where(n.note), when(n.at)) : w.trashUnknown })), tools), text);
  };

  const draw = async () => {
    let notes;
    try {
      notes = await ask('/api/notebook/trash');
    } catch (e) {
      return body.replaceChildren(el('p', { class: 'muted', text: problem(e) }));
    }
    if (!here()) return;
    const shown = all ? notes : notes.slice(0, FEW);
    body.replaceChildren(notes.length ? el('ul', { class: 'trash-list' }, shown.map(row)) : el('p', { class: 'muted', text: w.trashEmpty }),
      ...(shown.length < notes.length ? [el('button', { type: 'button', class: 'secondary', text: w.trashAll(notes.length), on: { click: () => { all = true; void draw(); } } })] : []));
  };
  page.replaceChildren(el('h1', { text: w.places.trash }), el('p', { class: 'muted', text: w.trashText }), back, body);
  await draw();
}
