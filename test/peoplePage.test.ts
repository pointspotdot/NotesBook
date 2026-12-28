// SPDX-License-Identifier: GPL-3.0-or-later
// The people's page as it is drawn in the notebook, and what is said with a person's note.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';
import type { PersonCard, PersonPage } from '../src/notebookPeople.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showPeople } = await import('../src/settings/static/page/peoplepage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { aboutPerson, birthdayText, inDays } = await import('../src/settings/static/page/personparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
/** What was asked for, and what the service answers. */
let sent: [string, any][];
let answers: Record<string, any>;
beforeEach(() => {
  sent = [];
  answers = {};
  place.hash = '';
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const open = (more: object = {}) => app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'People', name: 'People', colour: 3 }], own: [], closed: [], ...more });
const person = (name: string, more: Partial<PersonCard> = {}): PersonCard => ({ note: `People/${name}.md`, name, birthday: '', met: '', remember: [], ...more });
/** So many days from today. */
const from = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dayOf(d) as string;
};
async function draw(people: PersonCard[], more: object = {}, notes: object[] = []): Promise<FakeElement> {
  answers['/api/notebook/people'] = { people, notes };
  open(more);
  await showPeople('People', app.nextTurn(), { turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)) });
  return body;
}
const card = (page: FakeElement, name: string) => page.all('.person-card').find((x) => x.getAttribute('data-note') === `People/${name}.md`)!;
const field = (page: FakeElement, name: string) => page.all('input').find((x) => x.getAttribute('aria-label') === name)!;

test("a birthday is said as a day, with the year when it's written; what is not a day, as it was written", () => {
  open();
  assert.equal(birthdayText(person('Ana', { birthday: '17/11/1990', on: '11-17' })), '17 November 1990');
  assert.equal(birthdayText(person('Bo', { birthday: '29/2', on: '02-29' })), '29 February');
  assert.equal(birthdayText(person('Leo', { birthday: '29/02/2000', on: '02-29', next: { date: '2027-02-28', turns: 27 } })), '29 February 2000');
  assert.equal(birthdayText(person('Rui', { birthday: 'in spring' })), 'in spring');
  assert.deepEqual([inDays(from(0)), inDays(from(1)), inDays(from(13))], ['today', 'tomorrow', 'in 13 days']);
  assert.doesNotMatch(inDays(from(14)), /in /);
});

test('the next birthdays, the nearest first and five at most; and a card with what is known of each', async () => {
  const w = app.w;
  const page = await draw([
    ...[6, 5, 4, 3, 2].map((n) => person(`P${n}`, { birthday: 'x', on: '01-01', next: { date: from(n) } })),
    person('Ana', { birthday: '17/11/1990', on: '11-17', next: { date: from(1), turns: 37 }, met: 'At school', remember: ['Likes tea', 'Ferns'], last: { date: '2020-02-03', note: 'Daily/2020-02-03.md' } }),
    person('Rui'),
  ]);
  const next = page.querySelector('.next-birthdays')!.children.map((x) => x.textContent);
  assert.deepEqual(next, [`Ana · tomorrow · ${w.turns(37)}`, 'P2 · in 2 days', 'P3 · in 3 days', 'P4 · in 4 days', 'P5 · in 5 days']);
  assert.equal(card(page, 'Ana').querySelector('.person-facts')!.textContent, `🎂 17 November 1990At school${w.lastTogether} 3 Feb 2020Likes tea · Ferns`);
  assert.deepEqual([card(page, 'Rui').querySelector('.person-face')!.textContent, card(page, 'Rui').querySelector('.person-facts')!.textContent], ['R', '']);
  const none = await draw([], {}, [{ note: 'People/People.md', name: 'People' }]);
  assert.ok(none.textContent.includes(w.noPeople));
  assert.equal(none.querySelector('.next-birthdays'), null);
  assert.equal(none.querySelector('.about')!.querySelector('a')!.textContent, 'People');
});

test('"Change" opens the form in the card; it is written and shown, or says why not', async () => {
  const w = app.w;
  const page = await draw([person('Ana', { birthday: '17/11', on: '11-17', met: 'At school' }), person('Bo')]);
  const change = card(page, 'Ana').saying('button', w.changeIt);
  await change.happens('click');
  assert.equal(change.hidden, true);
  assert.equal(card(page, 'Ana').querySelector('.person-facts'), null);
  await card(page, 'Ana').saying('button', w.cancel).happens('click');
  assert.ok(card(page, 'Ana').textContent.includes('17 November'));
  assert.deepEqual([change.hidden, document.activeElement], [false, change]);

  await change.happens('click');
  const form = card(page, 'Ana').querySelector('form')!;
  assert.deepEqual([field(form, w.birthdayField).value, field(form, w.howMet).value], ['17/11', 'At school']);
  field(form, w.birthdayField).value = 'soon';
  answers['/api/notebook/person'] = new Error('Write the day.');
  await form.happens('submit');
  assert.ok(form.textContent.includes('Write the day.'));
  field(form, w.birthdayField).value = '18/11';
  answers['/api/notebook/person'] = { ok: true };
  answers['/api/notebook/people'] = { people: [person('Ana', { birthday: '18/11', on: '11-18' }), person('Bo')], notes: [] };
  await form.happens('submit');
  assert.deepEqual(sent.at(-1), ['/api/notebook/person', { note: 'People/Ana.md', birthday: '18/11', met: 'At school' }]);
  assert.ok(card(page, 'Ana').textContent.includes('18 November'));
  assert.equal(document.activeElement, card(page, 'Ana').saying('button', w.changeIt));
});

test('a new person is made and opened; when it only reads, no one is made or changed', async () => {
  const w = app.w;
  let page = await draw([person('Ana')]);
  const form = page.querySelector('form')!;
  assert.equal(form.hidden, true);
  await page.saying('button', w.addPerson).happens('click');
  assert.equal(form.hidden, false);
  field(form, w.personName).value = 'Zoe';
  field(form, w.howMet).value = 'Book Club';
  answers['/api/notebook/add-person'] = { note: 'People/Zoe.md' };
  await form.happens('submit');
  assert.deepEqual(sent, [['/api/notebook/add-person', { name: 'Zoe', birthday: '', met: 'Book Club' }]]);
  assert.equal(place.hash, `#/note/${encodeURIComponent('People/Zoe.md')}`);
  page = await draw([person('Ana')], { readOnly: true });
  assert.equal(page.all('button').length, 0);
});

const task = (title: string, more: object = {}) => ({ id: 'a1', title, list: 'home', listName: 'Home', checked: false, ...more });
const about = (more: Partial<PersonPage> = {}): PersonPage => ({ person: person('Ana'), days: [], mentions: [], ...more });

test("with a person's note: a line about them, what is to do and to come, the days and the notes", async () => {
  open();
  const w = app.w;
  const its = aboutPerson('People/Ana.md', app.nextTurn());
  answers['/api/notebook/person'] = about({
    person: person('Ana', { birthday: '17/11/1990', on: '11-17', next: { date: from(3), turns: 37 }, met: 'At school' }),
    tasks: [task('Buy tea', { with: { who: [{ name: 'Ana', link: '[[Ana]]', note: 'People/Ana.md' }, { name: 'Bo', link: '[[Bo]]', note: 'People/Bo.md' }] } })] as unknown as PersonPage['tasks'],
    events: [{ date: from(0), start: '10:00', title: 'Walk', others: ['Bo'] }, { date: '2020-02-03', title: ' ', others: [] }],
    days: [{ date: '2020-03-05', note: 'Daily/2020-03-05.md' }, { date: '2020-02-03', note: 'Daily/2020-02-03.md' }],
    mentions: [{ note: 'Notes.md', name: 'Notes', changed: '2020-02-03T10:00:00Z', folder: '' }],
  });
  await its.refresh();
  assert.equal(its.facts.textContent, `🎂 17 November 1990 · ${w.turnsOn(37, 'in 3 days')} · At school`);
  assert.deepEqual(its.dom.all('h2').map((h: FakeElement) => h.textContent), [w.toDoWith, w.nextWith, `${w.daysTogether} 2`, w.speaksOf]);
  const said = its.dom.querySelector('.task').textContent;
  assert.ok(said.includes('Bo') && !said.includes('Ana'), 'the others only');
  assert.deepEqual(its.dom.all('.event').map((e: FakeElement) => e.textContent), [`${w.today} 10:00Walk${w.andWith('Bo')}`, `3 Feb 2020${w.noTitle}`]);
  assert.deepEqual(its.dom.all('.worked-month').map((m: FakeElement) => m.children[0].textContent), ['March 2020', 'February 2020']);
  const first = its.dom.children[0];
  await its.refresh();
  assert.equal(its.dom.children[0], first, 'the same is not drawn again');
  answers['/api/notebook/person'] = null;
  globalThis.fetch = (async () => new Response('null')) as typeof fetch;
  await its.refresh();
  assert.deepEqual([its.facts.hidden, its.dom.children.length], [true, 0], "a note that isn't a person's any more");
});

test('a task with them is ticked right there; what fails is taken back', async () => {
  open();
  const its = aboutPerson('People/Ana.md', app.nextTurn());
  answers['/api/notebook/person'] = about({ tasks: [task('Buy tea'), task('No id', { id: undefined })] as unknown as PersonPage['tasks'] });
  await its.refresh();
  assert.equal(its.dom.all('input').length, 1);
  const box = its.dom.querySelector('input');
  box.checked = true;
  await box.happens('change');
  assert.deepEqual(sent, [['/api/notebook/tick', { date: from(0), list: 'home', id: 'a1', title: 'Buy tea', checked: true }]]);
  assert.ok(its.dom.querySelector('.line').classList.contains('ticked'));
  answers['/api/notebook/tick'] = new Error('Try again.');
  box.checked = false;
  await box.happens('change');
  assert.deepEqual([box.checked, box.disabled], [true, false]);
  assert.ok(its.dom.textContent.includes('Try again.'));
});
