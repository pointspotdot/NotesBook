// SPDX-License-Identifier: GPL-3.0-or-later
// How the notebook's Settings are arranged: a few entries by subject, each with its screens. The screens themselves are
// the settings page's own (page.html), and keep their addresses: #/calendars opens Calendars, under Google. A part of a
// screen has an address too: #/general/phone is General's Phone group alone.

/** The entries on the left, in order: the address each opens, and what it holds. Help comes last, apart from the rest. */
export const ENTRIES = [
  { id: 'home', at: 'settings', holds: ['settings', 'overview', 'welcome'] },
  { id: 'look', at: 'look', holds: ['look', 'templates'] },
  { id: 'google', at: 'accounts', holds: ['accounts', 'calendars', 'tasks'], tabs: true },
  { id: 'obsidian', at: 'obsidian', holds: ['obsidian'] },
  { id: 'habits', at: 'habits', holds: ['habits'] },
  { id: 'review', at: 'structure/review', holds: ['structure/review'] },
  { id: 'notifications', at: 'notifications', holds: ['notifications'] },
  { id: 'phone', at: 'phone', holds: ['phone', 'general/phone'], tabs: true },
  { id: 'advanced', at: 'advanced', holds: ['advanced', 'structure', 'vault', 'apps', 'general', 'general/move', 'log'] },
  { id: 'help', at: 'help', holds: ['help'] },
];

/** The notebook's own pages of the settings, which the settings page doesn't have. */
export const OWN = ['settings', 'look', 'templates', 'obsidian', 'advanced'];

/** The parts of a screen that open alone, and the group of it each one is. */
export const PARTS = { 'structure/review': 'review', 'general/phone': 'phone', 'general/move': 'move' };

/** An address as the map has it: a screen, or a part of one. What else follows a screen (#/help/projects) isn't one. */
export const placeOf = (screen, sub) => (sub && `${screen}/${sub}` in PARTS ? `${screen}/${sub}` : screen);

/** The entry that holds a place. */
export const entryOf = (place) => ENTRIES.find((e) => e.holds.includes(place)) ?? ENTRIES[0];

/** Where a screen goes back to: its entry's first page, when that's a page of its own that leads there. */
export function above(place) {
  const e = entryOf(place);
  return e.tabs || e.at === place ? null : e;
}

/**
 * The address of a place named in a guide, as "Settings → Google → Accounts", in the words of a language (WORDS in
 * notebookwords.js); null when it isn't one.
 */
export function placeNamed(text, w) {
  const [first, entry, place, ...more] = text.replace(/\s+/g, ' ').trim().split(' → ');
  const e = first === w.settings && !more.length && ENTRIES.find((x) => w.entries[x.id] === entry);
  if (!e) return null;
  const at = place === undefined ? e.at : e.holds.find((p) => w.places[p] === place);
  return at ? `#/${at}` : null;
}

/** Every place, as the settings' search finds it: by its name, its subject's, and other words people use for it. */
export const placesToFind = (w) => ENTRIES.flatMap((e) => e.holds.map((place) => {
  const inner = Boolean(e.tabs || place !== e.at);
  return { place, text: inner ? w.places[place] : w.entries[e.id], where: inner ? w.entries[e.id] : w.settings, hint: w.placeTexts[place], also: `${w.entries[e.id]} ${w.alsoCalled[place]}`, first: true };
}));

/** What needs attention but isn't about the settings: Today shows it. */
export const FOR_TODAY = ['streak', 'review'];
