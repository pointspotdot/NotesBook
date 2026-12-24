// SPDX-License-Identifier: GPL-3.0-or-later
// Settings → Appearance → Templates: the person's templates, and new ones put together from pieces, with a sample of
// the note they make beside them (templateMaker.ts writes the real one).

import { $, el, showToast } from './core.js';

/** What was being put together: still there after a look at another page. */
let draft = null;
const empty = () => ({ name: '', fields: [], sections: [], divider: '' });

/** `w`: the words; `ask`: a request; `to.note`: a note's address; `here()`: whether this page is still the one shown. */
export async function showTemplates({ w, ask, book, nameOf, to, here }) {
  const page = $('#own-templates');
  const head = () => el('h1', { text: w.places.templates });
  if (book.readOnly) return page.replaceChildren(head(), el('p', { class: 'muted', text: w.readsOnly }));
  let got;
  try {
    got = await ask('/api/notebook/templates');
  } catch (e) {
    return page.replaceChildren(head(), el('p', { class: 'muted', text: e instanceof TypeError ? w.failed : e.message }));
  }
  if (!here()) return;
  const again = () => showTemplates({ w, ask, book, nameOf, to, here });
  const failed = (e) => showToast(e instanceof TypeError ? w.failed : e.message, 'err');

  const start = el('button', { type: 'button', text: w.newTemplate, hidden: draft !== null, on: { click: () => {
    draft = empty();
    open();
    place.querySelector('input').focus();
  } } });
  const place = el('div', {});
  const open = () => {
    start.hidden = true;
    place.replaceChildren(maker());
  };

  function row(t) {
    const li = el('li', { class: 'template-row' });
    const copy = el('button', { type: 'button', class: 'small', text: w.useAsBase, 'aria-label': `${w.useAsBase}: ${t.name}`, on: { click: () => {
      const name = el('input', { type: 'text', 'aria-label': w.templateName, value: w.copyName(t.name), maxlength: 60, autocomplete: 'off' });
      const form = el('form', { class: 'copy-form', on: { submit: async (e) => {
        e.preventDefault();
        try {
          location.hash = to.note((await ask('/api/notebook/copy-template', { template: t.template, name: name.value })).note);
        } catch (err) {
          failed(err);
        }
      }, keydown: (e) => { if (e.key === 'Escape') { form.replaceWith(copy); copy.focus(); } } } }, name, el('button', { type: 'submit', text: w.create }));
      copy.replaceWith(form);
      name.select();
    } } });
    li.append(el('a', { href: to.note(t.template), text: t.name }), copy);
    return li;
  }

  function maker() {
    const sample = el('div', { class: 'sample paper-like', 'aria-live': 'off' });
    const show = () => sample.replaceChildren(el('p', { class: 'muted', text: w.sample }), ...sampleOf(draft, got.habits, w));
    /** The pieces of a kind, each with its own row; they are drawn again when one comes, goes or moves. */
    const pieces = (list, rowOf, add, label) => {
      const ul = el('ol', { class: 'pieces' });
      const draw = (focus = -1) => {
        ul.replaceChildren(...list.map((x, i) => {
          const tools = el('span', { class: 'piece-tools' },
            i ? el('button', { type: 'button', class: 'small', text: '↑', title: w.moveUp, 'aria-label': `${w.moveUp}: ${x.name || x.title || i + 1}`, on: { click: () => { list.splice(i - 1, 0, ...list.splice(i, 1)); draw(i - 1); } } }) : null,
            el('button', { type: 'button', class: 'small', text: '×', title: w.takeAway, 'aria-label': `${w.takeAway}: ${x.name || x.title || i + 1}`, on: { click: () => { list.splice(i, 1); draw(); more.focus(); } } }));
          return el('li', {}, rowOf(x, () => draw(i)), tools);
        }));
        ul.children[focus]?.querySelector('input, select')?.focus();
        show();
      };
      const more = el('button', { type: 'button', class: 'secondary', text: label, on: { click: () => { list.push(add()); draw(list.length - 1); } } });
      draw();
      return [ul, more];
    };
    const typed = (x, key, name, attrs = {}) => el('label', {}, name, el('input', { type: 'text', value: x[key] ?? '', autocomplete: 'off', maxlength: 80, ...attrs, on: { input: (e) => { x[key] = e.target.value; show(); } } }));
    const pick = (x, key, name, options, after = show) => {
      const s = el('select', { on: { change: () => { x[key] = s.value; after(); } } }, options.map(([v, text]) => el('option', { value: v, text, selected: v === x[key] })));
      return el('label', {}, name, s);
    };
    const field = (f, redraw) => el('div', { class: 'piece' }, el('div', { class: 'fields' }, typed(f, 'name', w.fieldName, { maxlength: 40 }), pick(f, 'kind', w.fieldKind, Object.entries(w.fieldKinds), redraw)),
      f.kind === 'choice' ? typed(f, 'choices', w.optionsOf, { maxlength: 400 }) : null);
    const kinds = Object.entries(w.sectionKinds).filter(([k]) => k !== 'heat' || got.habits.length);
    const section = (s, redraw) => {
      const area = s.kind === 'text' || s.kind === 'tasks' ? el('label', {}, s.kind === 'text' ? w.sectionHelp : w.sectionTasks, el('textarea', { rows: 2, maxlength: 2000, on: { input: (e) => { s.text = e.target.value; show(); } } })) : null;
      if (area) area.querySelector('textarea').value = s.text ?? '';
      if (s.kind === 'heat') s.habit ||= got.habits[0].property;
      return el('div', { class: 'piece' }, el('div', { class: 'fields' }, pick(s, 'kind', w.fieldKind, kinds, redraw),
        s.kind === 'heat' ? pick(s, 'habit', w.whichHabit, got.habits.map((h) => [h.property, h.name])) : s.kind === 'leftOff' ? null : typed(s, 'title', w.sectionTitle)),
      area, s.kind === 'days' || s.kind === 'heat' ? el('p', { class: 'muted', text: w.updatesItself }) : null);
    };
    const uses = book.dividers.filter((d) => d.folder && !d.archive && got.withTemplate.includes(d.kind));
    const close = () => { draft = null; void again().then(() => $('#own-templates .new-template')?.focus()); };
    const form = el('form', { class: 'divider-form template-form', on: { submit: async (e) => {
      e.preventDefault();
      const buttons = [...form.querySelectorAll('.actions button')];
      for (const b of buttons) b.disabled = true;
      try {
        const { note } = await ask('/api/notebook/make-template', {
          name: draft.name,
          fields: draft.fields.map((f) => ({ name: f.name, kind: f.kind, ...(f.kind === 'choice' ? { options: optionsOf(f) } : {}) })),
          sections: draft.sections.map(({ kind, title, text, habit }) => ({ kind, title, text, habit })),
        });
        const [name, divider] = [draft.name.trim(), draft.divider];
        // It is made: a problem from here on is not a reason to make it again.
        draft = null;
        if (divider) {
          await ask('/api/notebook/template', { folder: divider, template: note }).then(() => { book.dividers.find((d) => d.folder === divider).template = note; }).catch(failed);
        }
        await again();
        if (!$('#toasts').childElementCount) showToast(w.templateMade(name));
      } catch (err) {
        for (const b of buttons) b.disabled = false;
        failed(err);
      }
    } } },
    typed(draft, 'name', w.templateName, { maxlength: 60, required: true }),
    el('h3', { text: w.fieldsHead }), el('p', { class: 'muted', text: w.fieldsText }), ...pieces(draft.fields, field, () => ({ name: '', kind: 'text' }), w.addField),
    el('h3', { text: w.sectionsHead }), el('p', { class: 'muted', text: w.sectionsText }), ...pieces(draft.sections, section, () => ({ kind: 'text', title: '', text: '' }), w.addSection),
    sample,
    uses.length ? pick(draft, 'divider', w.useIn, [['', w.noDivider], ...uses.map((d) => [d.folder, nameOf(d)])]) : null,
    el('div', { class: 'actions' }, el('button', { type: 'submit', text: w.makeTemplate }), el('button', { type: 'button', class: 'secondary', text: w.cancel, on: { click: close } })));
    return form;
  }

  start.classList.add('new-template');
  page.replaceChildren(head(), el('p', { class: 'muted', text: w.templatesText }), start, place,
    el('h2', { text: w.yourTemplates }), got.templates.length ? el('ul', { class: 'template-list' }, got.templates.map(row)) : el('p', { class: 'muted', text: w.noTemplates }));
  if (draft) open();
}

const optionsOf = (f) => (f.choices ?? '').split(',').map((o) => o.trim()).filter(Boolean);

/** How a note made from these pieces looks, in plain words: what the lists show comes later. */
export function sampleOf({ name: _, fields, sections }, habits, w) {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const value = (f) => ({ today: day, check: '☐', choice: optionsOf(f)[0] ?? '' })[f.kind] || '…';
  const lines = (s) => (s.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const inside = (s) => {
    if (s.kind === 'tasks') return el('ul', { class: 'sample-tasks' }, (lines(s).length ? lines(s) : ['…']).map((l) => el('li', { text: `☐ ${l}` })));
    if (s.kind === 'days') return el('p', { class: 'sample-list', text: w.sampleDays });
    if (s.kind === 'heat') return el('p', { class: 'sample-list', text: w.sampleHeat });
    return el('p', { class: 'muted', text: s.kind === 'text' ? lines(s).join(' ') || '…' : '…' });
  };
  const titleOf = (s) => (s.kind === 'heat' ? habits.find((h) => h.property === s.habit)?.name : s.kind === 'leftOff' ? w.leftOff : s.title?.trim()) || w.sectionKinds[s.kind];
  return [el('p', { class: 'sample-title', text: w.sampleTitle }),
    fields.length ? el('dl', { class: 'sample-fields' }, fields.flatMap((f) => [el('dt', { text: f.name || w.fieldName }), el('dd', { text: value(f) })])) : null,
    ...sections.flatMap((s) => [el('p', { class: 'sample-section', text: titleOf(s) }), inside(s)])].filter(Boolean);
}
