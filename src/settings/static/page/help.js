// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Help screens. A guide, its sections beside it ("On this page"), and a search
// through all the guides that opens the section a result is in.

import { $, api, el, helpLanguage, toTop, tr } from './core.js';
import { linkPlaces } from './guide.js';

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
  if (h.closest('details')) h.closest('details').open = true;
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
  box.replaceChildren(el('div', { class: 'help-contents-title', text: tr`On this page` }), ...links);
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
    el('p', { class: 'muted', text: found.length ? tr`${found.length}${found.length === 30 ? '+' : ''} ${found.length === 1 ? tr`section` : tr`sections`} with "${query.trim()}":` : tr`No guide has "${query.trim()}".` }),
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

/** What each guide is for, in the list under the questions. */
const guideTexts = () => ({
  screens: tr`Each screen, on the PC, on the phone and in Obsidian.`,
  notebook: tr`What each page does, the sections, writing, pictures and PDFs.`,
  'getting-started': tr`From installing to the first day, step by step.`,
  'google-setup': tr`The Google project NotesBook signs in through.`,
  'using-the-phone': tr`The everyday things in the Android app, and why it asks for each permission.`,
  'phone-app': tr`Installing the Android app, and how the vault reaches the phone.`,
  settings: tr`Every screen, one by one, and the icon next to the clock.`,
  linear: tr`Connecting it, your issues in the agenda and on a board, and changing them.`,
  'vault-roles-and-habits': tr`Where NotesBook keeps each thing, and how habits are counted.`,
  'how-it-works': tr`What NotesBook writes in your vault, and when.`,
  obsidian: tr`Your day, tasks and boards there, what you can type, and what to leave alone.`,
  'obsidian-settings': tr`The plugins and settings Obsidian needs.`,
  projects: tr`Notes you come back to, with where you left off.`,
  kits: tr`Games, courses and manuals that come with a PDF.`,
  troubleshooting: tr`Each problem, and how to solve it.`,
});

/** The first page of the notebook's help: the questions, each opening on its answer, then the other guides. */
function drawQuestions(doc) {
  const nodes = [...new DOMParser().parseFromString(doc.html, 'text/html').body.children]; // from the service, as below
  const out = [];
  let answer = null;
  let begun = false;
  for (const node of nodes) {
    if (node.tagName === 'H4') {
      answer = el('details', { class: 'question' }, el('summary', {}, node));
      out.push(answer);
    } else if (node.tagName === 'H3') {
      begun = true;
      answer = null;
      out.push(node);
    } else if (answer) {
      answer.append(node);
    } else if (!begun) {
      node.hidden = true; // the guide's title and what it says of itself: this page has its own
      out.push(node);
    }
  }
  const texts = guideTexts();
  $('#help-doc').replaceChildren(...out, el('h3', { text: tr`Read more` }),
    el('ul', { class: 'places' }, helpDocs.filter((d) => d !== doc).map((d) => el('li', {}, el('a', { href: `#/help/${d.name}`, on: { click: clearSearch } }, el('strong', { text: d.title }), el('span', { class: 'muted', text: texts[d.name] }))))));
}

const loadHelp = async () => (helpDocs ??= (await api('GET', `/api/help${helpLanguage()}`)).data);

/** The questions and the guides' sections, for the search in the notebook's settings. */
export async function helpSections() {
  await loadHelp();
  return (sections ??= indexSections());
}

/** Opens a section found there. */
export function openSection(s) {
  pendingHeading = s.index;
  const at = `#/help/${s.doc}`;
  if (location.hash === at) void showHelp(s.doc);
  else location.hash = at;
}

export async function showHelp(name) {
  await loadHelp();
  const nav = $('#help-nav');
  if (!nav.children.length) {
    nav.replaceChildren(...helpDocs.map((d) => el('a', { href: `#/help/${d.name}`, text: d.title, 'data-name': d.name, on: { click: clearSearch } })));
    $('#help-search').addEventListener('input', (e) => drawResults(e.target.value));
  }
  const doc = helpDocs.find((d) => d.name === name) ?? helpDocs[0];
  if (!doc) return;
  // The notebook's help begins with the questions, and the guides are listed under them, not as tabs.
  nav.hidden = helpDocs.some((d) => d.name === 'questions');
  if (doc.name === 'questions') drawQuestions(doc);
  else $('#help-doc').innerHTML = doc.html; // rendered and escaped by the service, from docs/
  linkPlaces($('#help-doc'));
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.name === doc.name));
  drawContents();
  $('#help-contents').classList.toggle('questions', doc.name === 'questions');
  if (pendingHeading !== null) {
    goToHeading(pendingHeading);
    pendingHeading = null;
  } else {
    toTop();
  }
}
