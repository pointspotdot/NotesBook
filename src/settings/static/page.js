// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page. Plain JavaScript; everything from Google or the vault is inserted as
// text (never as HTML), except the help pages, which the service renders from docs/ and escapes.
//
// Screens, one per hash route (#/overview, #/accounts, …, #/help/<doc>), so Back and reloading work.
// Calendars, Tasks, Folders and notes, Habits and General each save their own part of the settings with their own Save button.
//
// The code is in page/, one module per screen (core.js: what they share). This module wires up the page and
// starts it.

import { reconnect } from './page/connection.js';
import { anyDirty, applyTheme } from './page/core.js';
import { route } from './page/router.js';
import { loadScreens, wireScreens } from './page/screens.js';

wireScreens();
window.addEventListener('hashchange', () => route().catch(() => {}));
window.addEventListener('beforeunload', (e) => {
  if (anyDirty()) e.preventDefault();
});
// A link NotesBook's own window brings by itself, when this page was let go.
window.notesbookReconnect = (link) => {
  void reconnect(link, async () => !anyDirty());
  return true;
};
try {
  applyTheme(localStorage.getItem('notesbook-os-theme') ?? 'system');
} catch {
  applyTheme('system');
}
route().catch(() => {});
loadScreens();
