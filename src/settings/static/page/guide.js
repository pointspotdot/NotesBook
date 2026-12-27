// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the guide beside the screen, when the window is wide enough (page.css shows it): what the
// screen does and the guides' sections about it, from docs/ (GET /api/help/screens).

import { $, api, el, helpLanguage, tr } from './core.js';
import { WORDS } from './notebookwords.js';
import { placeNamed } from './settingsmap.js';

let guides = null;
let loading = null;

/** Makes the places a guide names, such as "Settings → Accounts", links to them. */
export function linkPlaces(node) {
  const w = WORDS[document.documentElement.lang.slice(0, 2)] ?? WORDS.en;
  for (const b of node.querySelectorAll('strong')) {
    const href = placeNamed(b.textContent, w);
    if (href) b.replaceChildren(el('a', { href, text: b.textContent }));
  }
}

/** Shows the guide of `screen`, or hides the panel when it has none (the Help screen, say). */
export async function showGuide(screen) {
  const panel = $('#guide');
  const app = document.querySelector('.app');
  if (!guides) {
    loading ??= api('GET', `/api/help/screens${helpLanguage()}`).then((r) => (guides = r.status === 200 ? r.data : {}), () => (guides = {}));
    await loading;
  }
  const g = guides[screen];
  const has = !!g && (g.about || g.sections.length);
  panel.hidden = !has;
  app?.classList.toggle('with-guide', !!has); // the notebook has it below the screen
  if (!has) return;
  const about = [];
  const more = [];
  if (g.about) {
    about.push(el('h2', { text: tr`About this screen` }));
    const text = el('div', { class: 'doc' });
    text.innerHTML = g.about; // rendered and escaped by the service, from docs/
    about.push(text);
  }
  if (g.sections.length) {
    more.push(el('h2', { text: tr`Questions and more` }));
    for (const s of g.sections) {
      const title = el('summary');
      title.innerHTML = s.titleHtml;
      const text = el('div', { class: 'doc' });
      text.innerHTML = s.html;
      more.push(el('details', { class: 'guide-section', open: !g.about && g.sections.length === 1 }, title, text,
        s.doc === 'questions' ? null : el('a', { class: 'small-link', href: `#/help/${s.doc}`, text: tr`In ${s.docTitle} →` })));
    }
  }
  // The notebook's questions come first: they answer in a line or two what the rest tells at length.
  panel.replaceChildren(...(g.sections.some((s) => s.doc === 'questions') ? [...more, ...about] : [...about, ...more]));
  linkPlaces(panel);
  panel.scrollTop = 0;
}
