// SPDX-License-Identifier: GPL-3.0-or-later
// How the notebook's Settings are arranged: nothing the settings page has is left out, and everything has its words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ATTENTION_KINDS } from '../src/attention.ts';
import { PAGE_KINDS } from '../src/notebook.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { SCREENS } from '../src/settings/static/page/core.js';
// @ts-expect-error: the same.
import { toDo } from '../src/settings/static/page/notebooksettings.js';
// @ts-expect-error: the same.
import { WORDS } from '../src/settings/static/page/notebookwords.js';
// @ts-expect-error: the same.
import { ENTRIES, INSIDE, OWN, PARTS, above, besideOf, entryOf, placeNamed, placeOf, tabsOf, withOwn } from '../src/settings/static/page/settingsmap.js';

const held: string[] = ENTRIES.flatMap((e: any) => e.holds);
const file = (...p: string[]) => readFileSync(path.join(import.meta.dirname, '..', 'src', 'settings', 'static', ...p), 'utf8');

test('every screen is in the settings once, under one entry (Today is a divider of its own)', () => {
  const places = [...OWN, ...SCREENS.filter((s: string) => s !== 'today'), ...Object.keys(PARTS)];
  assert.deepEqual([...held].sort(), places.sort());
  for (const e of ENTRIES) assert.equal(e.holds[0], e.at, `${e.id} opens on its first page`);
});

test('a place knows its entry and the way back, and a guide of the help is still the help', () => {
  assert.equal(entryOf('calendars').id, 'accounts');
  assert.equal(above('calendars'), null, 'side by side with the others');
  assert.equal(above('log').id, 'advanced');
  assert.equal(above('advanced'), null);
  assert.equal(above('overview').id, 'home');
  assert.equal(placeOf('general', 'phone'), 'general/phone');
  assert.equal(entryOf(placeOf('general', 'phone')).id, 'phone');
  assert.equal(placeOf('general', ''), 'general');
  assert.equal(placeOf('help', 'phone-app'), 'help');
});

test("Accounts has Google and Linear, and Google's calendars and tasks are inside Google", () => {
  const accounts = ENTRIES.find((e: any) => e.id === 'accounts');
  assert.deepEqual(tabsOf(accounts), ['accounts', 'linear']);
  for (const p of ['accounts', 'calendars', 'tasks']) assert.deepEqual(besideOf(p), ['accounts', 'calendars', 'tasks'], p);
  assert.deepEqual(besideOf('linear'), []);
  for (const [p, top] of Object.entries<any>(INSIDE)) assert.equal(entryOf(p), entryOf(top), p);
  for (const w of Object.values<any>(WORDS)) assert.deepEqual(Object.keys(w.inTab), [...new Set(Object.values(INSIDE))]);
});

test('the Vault check is inside Obsidian, beside connecting to it', () => {
  assert.deepEqual(tabsOf(entryOf('vault')), ['obsidian', 'vault']);
  assert.equal(placeNamed('Settings → Obsidian → Vault check', WORDS.en), '#/vault');
  assert.equal(placeNamed('Definições → Obsidian', WORDS.pt), '#/obsidian');
});

test('Home and Today go where they were put among the sections, and behind More only at its end', () => {
  const d = (folder: string, more = false, archive = false) => ({ folder, more, archive });
  const side = (home: number, today: number, all = [d('A'), d('Archive', true, true), d('B'), d('C', true), d('', true)]) =>
    withOwn(all, [{ folder: '/home', own: 'home', at: home }, { folder: '/today', own: 'today', at: today }]).map((x: any) => x.folder + (x.more ? '+' : '')).join(' ');
  assert.equal(side(0, 1), '/home /today A B C+ Archive+ +');
  assert.equal(side(2, 0), '/today A /home B C+ Archive+ +');
  assert.equal(side(0, 4), '/home A B C+ /today+ Archive+ +');
  assert.equal(side(50, 40), 'A B C+ /today+ /home+ Archive+ +', 'folders that are gone');
  assert.equal(side(0, 1, []), '/home /today');
  assert.equal(side(1, 2, [d('Empty', true), d('B')]), 'Empty+ /home /today B', 'after an empty folder, still in sight');
  for (const w of Object.values<any>(WORDS)) for (const own of ['home', 'today']) assert.ok(w[own] && w.ownTexts[own] && w.ownHidden[own]);
});

test('the parts of General are groups it has', () => {
  assert.match(file('page', 'general.js'), /GROUPS = \[[^\]]*'phone'/);
  assert.match(file('page', 'general.js'), /group\('phone', /);
  assert.match(file('page.html'), /id="general-move"/);
});

test('each entry, place, page of a divider and notice has its words, in both languages', () => {
  for (const [language, w] of Object.entries<any>(WORDS)) {
    assert.deepEqual(Object.keys(w.entries).sort(), ENTRIES.map((e: any) => e.id).sort(), language);
    for (const e of ENTRIES) if (e.tabs || e.id === 'advanced') for (const p of e.holds) if (p !== 'advanced') assert.ok(w.places[p], `${language}: ${p}`);
    assert.deepEqual(Object.keys(w.placeTexts).sort(), [...held].sort(), language);
    assert.deepEqual(Object.keys(w.alsoCalled).filter((p) => !held.includes(p)), [], language);
    assert.deepEqual(Object.keys(w.kindTexts).sort(), [...PAGE_KINDS].sort(), language);
    const about = ATTENTION_KINDS.filter((kind) => toDo([{ kind }]).length);
    assert.deepEqual(Object.keys(w.solve).sort(), [...about, 'other'].sort(), language);
  }
});

test('each place a guide names is one the settings have, in its language', () => {
  assert.equal(placeNamed('Settings → Accounts', WORDS.en), '#/accounts');
  assert.equal(placeNamed('Settings → Accounts → Linear', WORDS.en), '#/linear');
  assert.equal(placeNamed('Definições → Contas → Google', WORDS.pt), '#/accounts');
  assert.equal(placeNamed('Settings →\nAccounts → Google → Tasks', WORDS.en), '#/tasks');
  assert.equal(placeNamed('Definições → Contas → Google → Calendários', WORDS.pt), '#/calendars');
  assert.equal(placeNamed('Settings → Accounts → Tasks', WORDS.en), null, 'it is inside Google');
  assert.equal(placeNamed('Settings → Habits → Tasks', WORDS.en), null);
  assert.equal(placeNamed('Settings', WORDS.en), null);
  for (const [language, folder] of [['en', []], ['pt', ['pt']]] as const) {
    const dir = path.join(import.meta.dirname, '..', 'docs', ...folder);
    const w = WORDS[language];
    let found = 0;
    // Not the other guides: theirs may be Obsidian's own settings, or Windows'.
    for (const f of ['questions.md', 'notebook.md', 'settings.md']) {
      for (const [, text] of readFileSync(path.join(dir, f), 'utf8').matchAll(/\*\*([^*]+)\*\*/g)) {
        if (!text.startsWith(`${w.settings} →`)) continue;
        found++;
        assert.ok(placeNamed(text, w), `${language}/${f}: ${text}`);
      }
    }
    assert.ok(found > 15, `${language}: ${found}`);
  }
});

test("a habit's streak or the week's review isn't something to solve in the settings", () => {
  assert.deepEqual(toDo([{ kind: 'streak' }, { kind: 'signIn' }, { kind: 'review' }]), [{ kind: 'signIn' }]);
  assert.deepEqual(toDo(undefined), []);
});
