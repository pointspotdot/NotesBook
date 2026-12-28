// SPDX-License-Identifier: GPL-3.0-or-later
// How the notebook's Settings are arranged: a few entries by subject, each with its screens. The screens themselves are
// the settings page's own (page.html), and keep their addresses: #/calendars opens Calendars, under Accounts → Google. A part of a
// screen has an address too: #/general/phone is General's Phone group alone.

/** The entries on the left, in order: the address each opens, and what it holds. Help comes last, apart from the rest. */
export const ENTRIES = [
  { id: 'home', at: 'settings', holds: ['settings', 'overview', 'welcome'] },
  { id: 'look', at: 'look', holds: ['look', 'templates'] },
  { id: 'accounts', at: 'accounts', holds: ['accounts', 'calendars', 'tasks', 'linear'], tabs: true },
  { id: 'obsidian', at: 'obsidian', holds: ['obsidian', 'vault'], tabs: true },
  { id: 'habits', at: 'habits', holds: ['habits'] },
  { id: 'review', at: 'structure/review', holds: ['structure/review'] },
  { id: 'notifications', at: 'notifications', holds: ['notifications'] },
  { id: 'phone', at: 'phone', holds: ['phone', 'general/phone'], tabs: true },
  { id: 'advanced', at: 'advanced', holds: ['advanced', 'trash', 'structure', 'apps', 'general', 'general/backup', 'general/move', 'log'] },
  { id: 'help', at: 'help', holds: ['help'] },
];

/**
 * Everything at the side in the order chosen: the dividers, with Home and Today at their places among them. The Archive and
 * the loose notes come last. One of the two placed after the last divider in sight is behind More, as those around it are.
 */
export function withOwn(dividers, own) {
  const last = (d) => d.archive || !d.folder;
  const rows = dividers.filter((d) => !last(d));
  for (const o of [...own].sort((a, b) => a.at - b.at)) rows.splice(o.at, 0, o);
  const placed = rows.map((o, i) => (o.own ? { row: o, more: rows.slice(0, i).some((d) => d.more && !d.own) && rows.slice(i + 1).every((d) => d.more || d.own) } : null));
  for (const p of placed) if (p) p.row.more = p.more;
  return [...rows, ...dividers.filter(last)];
}

/** The notebook's own pages of the settings, which the settings page doesn't have. */
export const OWN = ['settings', 'look', 'templates', 'obsidian', 'trash', 'advanced'];

/** The parts of a screen that open alone, and the group of it each one is. */
export const PARTS = { 'structure/review': 'review', 'general/phone': 'phone', 'general/backup': 'backup', 'general/move': 'move' };

/** The places inside another one, and which: Google's calendars and tasks are with its accounts. */
export const INSIDE = { calendars: 'accounts', tasks: 'accounts' };

/** The places side by side at the top of an entry with tabs. */
export const tabsOf = (e) => e.holds.filter((p) => !(p in INSIDE));

/** The places in the same tab as this one, the tab's own first; none when it's alone there. */
export function besideOf(place) {
  const top = INSIDE[place] ?? place;
  const inside = Object.keys(INSIDE).filter((p) => INSIDE[p] === top);
  return inside.length ? [top, ...inside] : [];
}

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
 * The address of a place named in a guide, as "Settings → Accounts → Google" or "Settings → Accounts → Google → Tasks",
 * in the words of a language (WORDS in notebookwords.js); null when it isn't one.
 */
export function placeNamed(text, w) {
  const [first, entry, ...rest] = text.replace(/\s+/g, ' ').trim().split(' → ');
  const e = first === w.settings && ENTRIES.find((x) => w.entries[x.id] === entry);
  if (!e) return null;
  const named = (p) => (p in INSIDE ? [w.places[INSIDE[p]], w.places[p]] : [w.places[p]]).join(' → ');
  const at = rest.length ? e.holds.find((p) => named(p) === rest.join(' → ')) : e.at;
  return at ? `#/${at}` : null;
}

/** Every place, as the settings' search finds it: by its name, its subject's, and other words people use for it. */
export const placesToFind = (w) => ENTRIES.flatMap((e) => e.holds.map((place) => {
  const inner = Boolean(e.tabs || place !== e.at);
  return { place, text: inner ? w.places[place] : w.entries[e.id], where: place in INSIDE ? `${w.entries[e.id]} › ${w.places[INSIDE[place]]}` : inner ? w.entries[e.id] : w.settings, hint: w.placeTexts[place], also: `${w.entries[e.id]} ${w.alsoCalled[place]}`, first: true };
}));

/** What needs attention but isn't about the settings: Today shows it. */
export const FOR_TODAY = ['streak', 'review'];
