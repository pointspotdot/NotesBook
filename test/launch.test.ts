// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { explorer, launchArgs, launchCommand, shortcutPath, wscript } from '../src/launch.ts';

test('with the login shortcut, Explorer opens it, so the service is started as at login', () => {
  const lnk = 'C:\\Users\\YOU\\Startup\\NotesBook.lnk';
  assert.deepEqual(launchCommand('C:\\node\\node.exe', lnk), { file: explorer, args: [lnk] });
  assert.equal(path.basename(explorer).toLowerCase(), 'explorer.exe');
});

test('without it, wscript starts the service hidden with the given Node', () => {
  assert.deepEqual(launchCommand('C:\\node\\node.exe', null), { file: wscript, args: launchArgs('C:\\node\\node.exe') });
});

test('the shortcut is NotesBook.lnk in the Startup folder', () => {
  const before = process.env.NOTESBOOK_STARTUP_DIR;
  process.env.NOTESBOOK_STARTUP_DIR = 'C:\\fake\\Startup';
  try {
    assert.equal(shortcutPath(), path.join('C:\\fake\\Startup', 'NotesBook.lnk'));
  } finally {
    if (before === undefined) delete process.env.NOTESBOOK_STARTUP_DIR;
    else process.env.NOTESBOOK_STARTUP_DIR = before;
  }
});
