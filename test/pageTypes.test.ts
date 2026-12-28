// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's page scripts that have their types in comments (tsconfig.page.json): a name that doesn't exist, a word
// that isn't in notebookwords.js or something the service doesn't give is found here, and not when the page is used.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const PAGE = 'src/settings/static/page/';

test("the page scripts' types", () => {
  const checked = readdirSync(path.join(root, PAGE)).filter((f) => /^\/\/ @ts-check\r?$/m.test(readFileSync(path.join(root, PAGE, f), 'utf8')));
  assert.ok(checked.includes('healthpage.js') && checked.includes('notebookapp.js'));
  const its = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.page.json', '--listFiles'], { cwd: root, encoding: 'utf8' });
  const lines = its.stdout.split(/\r?\n/);
  for (const f of checked) assert.ok(lines.some((l) => l.endsWith(`/${PAGE}${f}`)), `${f} is not read: add it to tsconfig.page.json`);
  // The service's own files are read for their types only: `npx tsc` checks them, with its own settings.
  assert.deepEqual(lines.filter((l) => l.startsWith(PAGE) && l.includes('error TS')), []);
});

test('a word that is not there is a mistake for the types, though the words are in plain JavaScript', () => {
  const text = readFileSync(path.join(root, PAGE, 'notebookapp.js'), 'utf8');
  assert.match(text, /@type \{\{ \[K in keyof typeof WORDS\.en\]: [^\n]+\r?\nexport let w = /, 'without its type written out, TypeScript lets any word be asked for');
});
