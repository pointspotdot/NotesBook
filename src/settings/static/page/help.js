// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Help screens. A guide, its sections beside it ("On this page"), and a search
// through all the guides that opens the section a result is in.

import { $, api, el } from './core.js';

export let helpDocs = null;
/** Each guide's sections, as text, for the search: { doc, title, heading, text }. */
let sections = null;

/** The guides' sections as text: a section is a heading and what follows it, up to the next heading. */
function indexSections() {
  const out = [];
  for (const d of helpDocs) {
    const body = new DOMParser().parseFromString(d.html, 'text/html').body;
    let current = { doc: d.name, title: d.title, heading: null, index: -1, text: '' };
    let n = -1;
    for (const node of body.children) {
      if (/^H[2-4]$/.test(node.tagName)) {
        n++;
        if (current.text.trim()) out.push(current);
        current = { doc: d.name, title: d.title, heading: node.textContent, index: n, text: '' };
      } else {
        current.text += ` ${node.textContent}`;
      }
    }
    if (current.text.trim()) out.push(current);
  }
  return out;
}

/** Up to 30 sections with the words searched for (all of them, in any order), best first: heading matches first. */
function search(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  sections ??= indexSections();
  return sections
    .map((s) => {
      const heading = (s.heading ?? '').toLowerCase();
      const text = s.text.toLowerCase();
      if (!words.every((w) => heading.includes(w) || text.includes(w) || s.title.toLowerCase().includes(w))) return null;
      return { ...s, score: words.filter((w) => heading.includes(w)).length * 10 + words.reduce((n, w) => n + text.split(w).length - 1, 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);
}

/** A bit of the section around the first word found, with the words marked (as text: never HTML). */
function snippet(text, words) {
  const flat = text.replace(/\s+/g, ' ').trim();
  const lower = flat.toLowerCase();
  const at = Math.max(0, Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0)) - 60);
  const piece = (at > 0 ? '…' : '') + flat.slice(at, at + 200) + (at + 200 < flat.length ? '…' : '');
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return piece.split(re).map((part, i) => (i % 2 ? el('mark', { text: part }) : part));
}

/** Scrolls to the guide's `index`th heading and marks it for a moment. */
function goToHeading(index) {
  const h = $('#help-doc').querySelectorAll('h2, h3, h4')[index];
  if (!h) return;
  h.scrollIntoView({ block: 'start' });
  h.classList.add('flash');
  setTimeout(() => h.classList.remove('flash'), 1600);
}

/** The guide's sections, beside it; the one being read is marked as you scroll. */
function drawContents() {
  const headings = [...$('#help-doc').querySelectorAll('h3, h4')];
  const all = [...$('#help-doc').querySelectorAll('h2, h3, h4')];
  const box = $('#help-contents');
  if (headings.length < 2) return box.replaceChildren();
  const links = headings.map((h) =>
    el('a', { href: '#', class: h.tagName === 'H4' ? 'sub' : '', text: h.textContent, on: { click: (e) => { e.preventDefault(); goToHeading(all.indexOf(h)); } } }));
  box.replaceChildren(el('div', { class: 'help-contents-title', text: 'On this page' }), ...links);
  const mark = () => {
    let at = 0;
    headings.forEach((h, i) => { if (h.getBoundingClientRect().top < 120) at = i; });
    links.forEach((a, i) => a.classList.toggle('active', i === at));
  };
  mark();
  window.onscroll = () => location.hash.startsWith('#/help') && mark();
}

/** The search's results, in place of the guide while there's something in the box. */
function drawResults(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = search(query);
  const list = $('#help-results');
  list.hidden = !words.length;
  $('#help-doc').hidden = !!words.length;
  $('#help-contents').hidden = !!words.length;
  if (!words.length) return;
  list.replaceChildren(
    el('p', { class: 'muted', text: found.length ? `${found.length}${found.length === 30 ? '+' : ''} ${found.length === 1 ? 'section' : 'sections'} with "${query.trim()}":` : `No guide has "${query.trim()}".` }),
    ...found.map((s) =>
      el('a', { class: 'help-result', href: `#/help/${s.doc}`, on: { click: () => { pendingHeading = s.index; clearSearch(); } } },
        el('div', { class: 'help-result-where' }, el('strong', { text: s.title }), s.heading ? ` › ${s.heading}` : ''),
        el('div', { class: 'hint' }, ...snippet(s.text, words)))),
  );
}

/** The heading to go to once the guide a search result is in shows. */
let pendingHeading = null;

function clearSearch() {
  $('#help-search').value = '';
  drawResults('');
}

export async function showHelp(name) {
  helpDocs ??= (await api('GET', '/api/help')).data;
  const nav = $('#help-nav');
  if (!nav.children.length) {
    nav.replaceChildren(...helpDocs.map((d) => el('a', { href: `#/help/${d.name}`, text: d.title, 'data-name': d.name, on: { click: clearSearch } })));
    $('#help-search').addEventListener('input', (e) => drawResults(e.target.value));
  }
  const doc = helpDocs.find((d) => d.name === name) ?? helpDocs[0];
  if (!doc) return;
  $('#help-doc').innerHTML = doc.html; // rendered and escaped by the service, from docs/
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.name === doc.name));
  drawContents();
  if (pendingHeading !== null) {
    goToHeading(pendingHeading);
    pendingHeading = null;
  } else {
    window.scrollTo(0, 0);
  }
}
