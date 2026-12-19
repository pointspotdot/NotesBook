// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the screens, one per hash route: switching, and leaving one with unsaved changes.

import { $, confirmDialog, hideBanner, markClean, SCREEN_NAMES, SCREENS, state } from './core.js';
import { buildCalendarRows, buildListRows } from './load.js';
import { renderOverview } from './overview.js';
import { renderWelcome } from './welcome.js';
import { refreshAccounts } from './accounts.js';
import { renderCalendars } from './calendars.js';
import { renderLists } from './tasks.js';
import { loadObsidianPlugins, renderGeneral } from './general.js';
import { renderNotifications } from './notifications.js';
import { renderStructure } from './structure.js';
import { renderApps } from './apps.js';
import { renderHabits } from './habits.js';
import { clearErrors } from './save.js';
import { loadVaultCheck } from './vault.js';
import { loadPhone } from './phone.js';
import { startLog, stopLog } from './log.js';
import { showHelp } from './help.js';
import { showGuide } from './guide.js';

export let current = null;
export let ignoreHash = false;

export function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const screen = SCREENS.includes(parts[0]) ? parts[0] : 'overview';
  return { screen, sub: parts.slice(1).join('/') };
}

export async function route() {
  if (ignoreHash) {
    ignoreHash = false;
    return;
  }
  const { screen, sub } = parseHash();
  if (current && current !== screen && state.dirty[current]) {
    const leave = await confirmDialog(
      `Unsaved changes on ${SCREEN_NAMES[current]}`,
      `Your changes on ${SCREEN_NAMES[current]} aren't saved. Leave the screen and discard them?`,
      'Discard changes',
      true,
    );
    if (!leave) {
      ignoreHash = true;
      location.hash = `#/${current}`;
      return;
    }
    discard(current);
  }
  current = screen;
  for (const s of SCREENS) $(`#screen-${s}`).hidden = s !== screen;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.screen === screen));
  hideBanner();
  window.scrollTo(0, 0);
  stopLog();
  if (screen === 'overview') renderOverview();
  if (screen === 'welcome') renderWelcome();
  if (screen === 'accounts') refreshAccounts();
  if (screen === 'vault') loadVaultCheck();
  if (screen === 'general') loadObsidianPlugins();
  if (screen === 'phone') loadPhone();
  if (screen === 'log') startLog();
  if (screen === 'help') showHelp(sub);
  showGuide(screen);
}

/** Leaving a screen without saving: back to the stored settings. */
export function discard(part) {
  if (part === 'calendars') buildCalendarRows(), renderCalendars();
  if (part === 'tasks') buildListRows(), renderLists();
  if (part === 'general') renderGeneral();
  if (part === 'structure') renderStructure();
  if (part === 'habits') renderHabits();
  if (part === 'apps') renderApps();
  if (part === 'notifications') renderNotifications();
  clearErrors();
  markClean(part);
}
