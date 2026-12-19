// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the guide beside the screen, when the window is wide enough (page.css shows it): what the
// screen does and the guides' sections about it, from docs/ (GET /api/help/screens).

import { $, api, el } from './core.js';

let guides = null;
let loading = null;

/** Shows the guide of `screen`, or hides the panel when it has none (the Help screen, say). */
export async function showGuide(screen) {
  const panel = $('#guide');
  const app = document.querySelector('.app');
  if (!guides) {
    loading ??= api('GET', '/api/help/screens').then((r) => (guides = r.status === 200 ? r.data : {}), () => (guides = {}));
    await loading;
  }
  const g = guides[screen];
  const has = !!g && (g.about || g.sections.length);
  panel.hidden = !has;
  app.classList.toggle('with-guide', !!has);
  if (!has) return;
  const body = [el('h2', { text: 'About this screen' })];
  if (g.about) {
    const about = el('div', { class: 'doc' });
    about.innerHTML = g.about; // rendered and escaped by the service, from docs/
    body.push(about);
  }
  if (g.sections.length) {
    body.push(el('h2', { text: 'Questions and more' }));
    for (const s of g.sections) {
      const title = el('summary');
      title.innerHTML = s.titleHtml;
      const text = el('div', { class: 'doc' });
      text.innerHTML = s.html;
      body.push(el('details', { class: 'guide-section' }, title, text,
        el('a', { class: 'small-link', href: `#/help/${s.doc}`, text: `In ${s.docTitle} →` })));
    }
  }
  panel.replaceChildren(...body);
  panel.scrollTop = 0;
}
