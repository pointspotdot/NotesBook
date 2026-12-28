// SPDX-License-Identifier: GPL-3.0-or-later
// The search in the notebook's Settings: people's own words lead to the right place, in both languages.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
// @ts-expect-error: a page's module, plain JavaScript.
import { WORDS } from '../src/settings/static/page/notebookwords.js';
// @ts-expect-error: the same.
import { around, find, fold, wordsOf } from '../src/settings/static/page/settingsfind.js';
// @ts-expect-error: the same.
import { placesToFind } from '../src/settings/static/page/settingsmap.js';

test('accents and capitals do not count, and a place in the folded text is the same in the text', () => {
  assert.equal(fold('Calendários À parte'), 'calendarios a parte');
  assert.equal(fold('Açã́o').length, 'Açã́o'.normalize('NFC').length);
  assert.deepEqual(wordsOf('Como mudo a língua?'), ['mudo', 'lingua']);
  assert.deepEqual(wordsOf("Why don't I see my calendars?"), ['see', 'calendar']);
  assert.deepEqual(wordsOf('the'), ['the'], 'a word that says little is still a word when alone');
  assert.deepEqual(wordsOf(' ?! '), []);
});

test('the items with every word come, best first; when none has them all, those with the most', () => {
  const items = [{ text: 'Vault sync', hint: 'How the vault reaches the phone.' }, { text: 'Phone' }, { text: 'Tray icon', hint: 'phone' }, { text: 'Folder', where: 'Advanced › Weekly review' }];
  const names = (q: string, n = 9) => find(items, q, n).map((x: any) => x.text);
  assert.deepEqual(names('phone'), ['Phone', 'Vault sync', 'Tray icon']);
  assert.deepEqual(names('phone', 1), ['Phone']);
  assert.deepEqual(names('weekly folder'), ['Folder']);
  assert.deepEqual(names('sync the phone'), ['Vault sync']);
  assert.deepEqual(names('sync zebra'), ['Vault sync'], 'a word that is nowhere does not hide the rest');
  assert.deepEqual(names('zebra'), []);
  assert.deepEqual(names('(.*'), []);
});

test('what is shown of a long text is around the word found, cut between words', () => {
  const text = `${'before '.repeat(60)}the calendário is here ${'after '.repeat(60)}`;
  const shown = around(text, 'calendario');
  assert.match(shown, /^…before .*calendário is here.* after…$/);
  assert.ok(shown.length < 160);
  assert.equal(around('Short.', 'x'), 'Short.');
});

/** The places and the questions, as the page has them. */
function all(language: 'en' | 'pt') {
  const w = WORDS[language];
  const md = readFileSync(path.join(import.meta.dirname, '..', 'docs', ...(language === 'pt' ? ['pt'] : []), 'questions.md'), 'utf8').replace(/\r\n/g, '\n');
  const questions = md.split(/^### /m).slice(1).map((q) => ({ text: q.split('\n')[0], hint: q.split('\n').slice(1).join(' ') }));
  return { places: placesToFind(w), questions };
}

test("people's own words find the place, and the question", () => {
  const cases = {
    en: { 'dark mode': 'look', colours: 'look', 'hide a divider': 'look', password: 'accounts', 'add account': 'accounts', google: 'accounts', linear: 'linear', 'api key': 'linear', reminders: 'notifications', android: 'phone', backup: 'general/backup', 'other computer': 'general/move', templates: 'templates', syncthing: 'general/phone', errors: 'log', 'google calendar': 'calendars', streak: 'habits', phone: 'phone', language: 'look' },
    pt: { 'modo escuro': 'look', cores: 'look', lingua: 'look', 'esconder separador': 'look', 'palavra-passe': 'accounts', 'juntar conta': 'accounts', google: 'accounts', linear: 'linear', 'chave api': 'linear', notificacoes: 'notifications', android: 'phone', 'cópia de segurança': 'general/backup', 'outro computador': 'general/move', modelos: 'templates', sincronizacao: 'general/phone', erros: 'log', calendario: 'calendars', telemovel: 'phone' },
  };
  for (const language of ['en', 'pt'] as const) {
    const { places } = all(language);
    for (const [query, place] of Object.entries(cases[language])) assert.equal(find(places, query, 1)[0]?.place, place, `${language}: ${query}`);
  }
  assert.equal(find(all('en').questions, 'close the window', 1)[0].text, 'What happens if I close the window?');
  assert.equal(find(all('pt').questions, 'esconder um separador', 1)[0].text, 'Como escondo um separador?');
  assert.equal(find(all('pt').questions, 'calendario', 1)[0].text, 'Porque não vejo um calendário?');
});
