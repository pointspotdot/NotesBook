// SPDX-License-Identifier: GPL-3.0-or-later
// Applies the remembered theme before the page is drawn (no flash). The setting itself is in config.json;
// page.js keeps this copy up to date.
'use strict';
try {
  const t = localStorage.getItem('notesbook-os-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch {
  // No storage: the page follows Windows until page.js reads the setting.
}
