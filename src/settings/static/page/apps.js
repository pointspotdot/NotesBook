// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Apps screen. One line per app (type, name, the profile's address, a link to check it),
// and the usual apps to start from: a click adds the line with the app's name, type and the start of its address.

import { $, el, markDirty, state, tr } from './core.js';

/** Well-known apps: the profile address up to the user name, which the user types after it. */
const KNOWN_APPS = [
  { name: 'StoryGraph', type: 'books', url: 'https://app.thestorygraph.com/profile/' },
  { name: 'Goodreads', type: 'books', url: 'https://www.goodreads.com/user/show/' },
  { name: 'Letterboxd', type: 'films', url: 'https://letterboxd.com/' },
  { name: 'Serializd', type: 'series', url: 'https://www.serializd.com/user/' },
  { name: 'Trakt', type: 'series', url: 'https://trakt.tv/users/' },
  { name: 'Backloggd', type: 'games', url: 'https://www.backloggd.com/u/' },
  { name: 'Last.fm', type: 'music', url: 'https://www.last.fm/user/' },
];

/** Whether an address looks complete: http(s), and something after the app's own part. */
const looksDone = (url) => {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return false;
    return !KNOWN_APPS.some((k) => k.url === url.trim());
  } catch {
    return false;
  }
};

/**
 * The TMDB key, for films' and series' details on their notes' cards. Like the Google client secret, the page never
 * gets it back: it only knows whether one is set, and sends a new one (or clears it) with the apps.
 */
function tmdbSection() {
  const edit = state.tmdbEdit;
  const set = state.tmdbKeySet && !edit.clear;
  const input = el('input', { id: 'f-tmdb-key', type: 'password', value: edit.newKey, size: 40, autocomplete: 'new-password', 'aria-label': tr`TMDB key`,
    placeholder: set ? tr`Leave empty to keep the current one` : tr`API key or read access token`,
    on: { input: (e) => { edit.newKey = e.target.value; edit.clear = false; markDirty('apps'); } } });
  const remove = el('button', { type: 'button', class: 'small', text: tr`Remove`, title: tr`Remove the stored key`,
    on: { click: () => { edit.clear = true; edit.newKey = ''; markDirty('apps'); $('#tmdb').replaceWith(tmdbSection()); } } });
  return el('div', { id: 'tmdb' },
    el('h2', { text: tr`Details for books, films, series and games` }),
    el('p', { class: 'muted' },
      tr`A book, film, series or game note with a card (the Media template has one; the vault check adds it to older notes) gets its cover, author or developer, year, synopsis and more, ` +
      tr`and shows them in the card. Books come from Open Library, with no key. Films and series come from TMDB, with a free key: make one on `,
      el('a', { href: 'https://www.themoviedb.org/settings/api', target: '_blank', rel: 'noopener noreferrer', text: 'themoviedb.org ↗' }),
      tr` (Settings → API) and paste the API key, or the read access token, here.`),
    el('div', {}, input, ' ', el('span', { class: `pill ${set ? 'ok' : 'warn'}`, text: set ? tr`set` : tr`not set` }), ' ', set ? remove : ''),
  );
}

/**
 * IGDB, for games' cards: a Twitch app's Client ID and Client Secret, stored together and, like the TMDB key, never
 * sent back to the page. Both boxes are needed to set them.
 */
function igdbSection() {
  const edit = state.igdbEdit;
  const set = state.igdbKeySet && !edit.clear;
  const box = (k, id, label, placeholder) => el('input', { id, type: k === 'secret' ? 'password' : 'text', value: edit[k], size: 34, autocomplete: 'off', 'aria-label': label,
    placeholder: set ? tr`Leave empty to keep the current one` : placeholder, spellcheck: 'false',
    on: { input: (e) => { edit[k] = e.target.value; edit.clear = false; markDirty('apps'); } } });
  const remove = el('button', { type: 'button', class: 'small', text: tr`Remove`, title: tr`Remove the stored client ID and secret`,
    on: { click: () => { edit.clear = true; edit.id = ''; edit.secret = ''; markDirty('apps'); $('#igdb').replaceWith(igdbSection()); } } });
  return el('div', { id: 'igdb', 'data-field': 'igdbKey' },
    el('p', { class: 'muted' },
      tr`Games come from IGDB, which needs a free Twitch app: on `,
      el('a', { href: 'https://dev.twitch.tv/console/apps', target: '_blank', rel: 'noopener noreferrer', text: 'dev.twitch.tv ↗' }),
      tr` (with two-factor sign-in on), Register Your Application: any name, OAuth Redirect URL http://localhost, category Application Integration, client type Confidential. Then New Secret, and paste both here.`),
    el('div', { class: 'inline-field' }, box('id', 'f-igdb-id', tr`IGDB client ID`, tr`Client ID`), ' ', box('secret', 'f-igdb-secret', tr`IGDB client secret`, tr`Client Secret`),
      ' ', el('span', { class: `pill ${set ? 'ok' : 'warn'}`, text: set ? tr`set` : tr`not set` }), ' ', set ? remove : ''),
  );
}

/** The apps as the page edits them: a copy of the stored ones. */
export function renderApps() {
  const apps = (state.appsEdit = structuredClone(state.settings.apps ?? []));
  state.tmdbEdit = { newKey: '', clear: false };
  state.igdbEdit = { id: '', secret: '', clear: false };
  const form = $('#apps-form');
  const changed = () => markDirty('apps');
  const draw = (focus) => {
    const mediaOff = !state.roles?.mediaFolder?.trim();
    const rows = apps.map((a, i) => {
      const id = (k) => `f-apps-${i}-${k}`;
      const open = el('a', { class: 'small-link', href: a.url, target: '_blank', rel: 'noopener noreferrer', text: tr`Open ↗`, title: tr`Open the address, to check it` });
      const showOpen = () => (open.hidden = !looksDone(a.url ?? ''), open.href = a.url ?? '');
      showOpen();
      const input = (k, attrs) => el('input', { id: id(k), 'data-field': `apps[${i}].${k}`, value: a[k] ?? '', ...attrs,
        on: { input: (e) => { a[k] = e.target.value; if (k === 'url') showOpen(); changed(); } } });
      return el('tr', {},
        el('td', {}, el('select', { id: id('type'), 'aria-label': tr`Type`, 'data-field': `apps[${i}].type`, on: { change: (e) => { a.type = e.target.value; changed(); } } },
          ...Object.entries(state.appTypes).map(([v, label]) => el('option', { value: v, text: label, selected: a.type === v })))),
        el('td', {}, input('name', { type: 'text', size: 14, placeholder: 'StoryGraph', 'aria-label': tr`Name` })),
        el('td', { class: 'grow' }, input('url', { type: 'url', placeholder: tr`https://…/your-profile`, 'aria-label': tr`Your profile's address` })),
        el('td', { class: 'open' }, open),
        el('td', { class: 'remove' }, el('button', { type: 'button', class: 'small', text: '✕', title: tr`Remove this app`, 'aria-label': tr`Remove this app`, on: { click: () => { apps.splice(i, 1); draw(); changed(); } } })));
    });
    const add = (app) => {
      apps.push({ ...app });
      draw(apps.length - 1);
      changed();
    };
    const known = KNOWN_APPS.filter((k) => !apps.some((a) => a.name.trim().toLowerCase() === k.name.toLowerCase()));
    form.replaceChildren(
      mediaOff ? el('p', { class: 'notice' }, tr`Media is off, so these aren't shown anywhere yet: set a media folder on `, el('a', { href: '#/structure', text: tr`Folders and notes` }), '.') : '',
      apps.length
        ? el('table', { class: 'apps' },
            el('thead', {}, el('tr', {}, ...[tr`Type`, tr`Name`, tr`Your profile's address`, '', ''].map((t) => el('th', { text: t })))),
            el('tbody', {}, ...rows))
        : el('p', { class: 'muted', text: tr`No apps yet.` }),
      el('div', { class: 'add-apps' },
        el('span', { class: 'muted', text: tr`Add:` }),
        ...known.map((k) => el('button', { type: 'button', class: 'small', text: k.name, title: `${state.appTypes[k.type]}: ${k.url}…`, on: { click: () => add(k) } })),
        el('button', { type: 'button', class: 'small', text: tr`Another app…`, on: { click: () => add({ name: '', type: 'books', url: '' }) } })),
      el('p', { class: 'hint', text: tr`For a listed app, finish its address with your user name, then check it with Open ↗. https:// or http:// only.` }),
      tmdbSection(),
      igdbSection(),
    );
    if (focus !== undefined) {
      const i = form.querySelector(`#f-apps-${focus}-${apps[focus].name ? 'url' : 'name'}`);
      i?.focus();
      i?.setSelectionRange?.(i.value.length, i.value.length);
    }
  };
  draw();
}
