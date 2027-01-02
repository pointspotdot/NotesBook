// SPDX-License-Identifier: GPL-3.0-or-later
// Today, and another day's note opened as one, as they are drawn in the notebook, and what their buttons ask the service
// for. What the service answers is in today.test.ts, notebookDay.test.ts and the others.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showToday } = await import('../src/settings/static/page/todaypage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf, longDay } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const TODAY = dayOf(new Date());
const OTHER = '2020-12-16';
let sent: [string, any][];
let asked: string[];
let answers: Record<string, any>;
let on: string;
let did: string[];
/** What the page gave notebook.js: the text to keep, the look of every minute, and the menu. */
let kept: any;
let minute: () => unknown;
let items: () => { text: string; run?: () => void }[];
beforeEach(() => {
  sent = [];
  asked = [];
  did = [];
  kept = items = null as any;
  document.activeElement = null;
  app.setLive(null);
  answers = {
    '/api/today': { date: TODAY, note: { uri: 'x' }, google: null, habits: [] },
    '/api/notebook': { language: 'en', readOnly: false, google: true, today: `Daily/${TODAY}.md`, dividers: [{ folder: 'Daily', name: 'Daily', colour: 2 }], own: [], closed: [], locked: [], taskLists: ['home'], folded: [], lists: [], going: 'cards', inbox: 'Inbox' },
    '/api/notebook/choices': {},
    '/api/notebook/note': { text: 'The day.' },
    '/api/notebook/with': { there: true, makes: true, known: ['Ann', 'Bo'], today: [] },
    '/api/notebook/media': { known: [], systems: [], today: [] },
    '/api/notebook/inbox': { notes: [], waiting: 0 },
  };
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    const at = url.split('?')[0];
    if (options) sent.push([at, JSON.parse(options.body)]);
    else asked.push(url);
    const answer = (options && answers[`POST ${at}`]) ?? (options ? { ok: true } : answers[at]);
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: !answer || answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const settled = () => new Promise((r) => setTimeout(r, 15));
/** Draws today, or `date`, with this of the day and this of the notebook. */
async function draw(day: object = {}, more: object = {}, date = ''): Promise<FakeElement> {
  answers['/api/today'] = { ...answers['/api/today'], ...(date ? { date } : {}), ...day };
  answers['/api/notebook'] = { ...answers['/api/notebook'], ...more };
  app.setBook(answers['/api/notebook']);
  app.setLanguage('en');
  await showToday(app.nextTurn(), {
    turnTo: (at: string, _colour: string, ...content: any[]) => { on = at; body.replaceChildren(...content.flat().filter(Boolean)); },
    wayBack: () => Object.assign(new FakeElement('a'), { hash: '#/in/Daily' }),
    writing: () => ({ dom: new FakeElement('textarea'), dispatchEvent: (e: Event) => did.push(e.type) }),
    askImages: () => did.push('images'), askFiles: () => did.push('files'),
    places: () => [{ text: 'rename' }],
    more: (its: typeof items) => { items = its; return new FakeElement('div'); },
    whole: (note: string) => did.push(`whole ${note}`),
    tabs: () => did.push('tabs'), reload: () => did.push('reload'),
    everyMinute: (run: typeof minute) => { minute = run; },
    keep: (its: any) => { kept = its; },
  }, date ? { note: `Daily/${date}.md`, date } : null);
  await settled();
  return body;
}
const key = (name: string) => {
  const found = body.all('[data-key]').find((x) => x.getAttribute('data-key') === name);
  assert.ok(found, `nothing has the key ${name}`);
  return found;
};
const click = async (e: FakeElement) => { await e.happens('click'); await settled(); };
const task = (id: string, more: object = {}) => ({ id, title: `Task ${id}`, list: 'Home', key: 'home', due: '2020-12-01', checked: false, ...more });
const event = (title: string, state: string, more: object = {}) => ({ title, state, start: '10:00', end: '11:00', calendar: 'work', ...more });
const plans = (more: object = {}) => ({ google: { missing: [], events: [], overdue: [], dueToday: [], ...more } });
const read = { name: 'Read', input: 'checkbox', property: 'read', ticked: false, streak: 0 };
const rune = { name: 'Rune', input: 'text', property: 'rune', typed: '', streak: 0 };

test('Today has its day, its text and its parts; there is no way back and no menu', async () => {
  const w = app.w;
  const page = await draw(plans());
  assert.deepEqual([on, items], ['today', null]);
  assert.match(page.querySelector('h1')!.textContent, /^[A-Z][a-z]+day/);
  for (const text of [w.agenda, w.tasks, w.noEvents, w.noTasks, w.withWhom, w.dayMedia]) assert.ok(page.textContent.includes(text), text);
  await click(page.saying('button', w.addTime));
  await click(page.saying('button', w.addImage));
  assert.deepEqual(did, ['stamp', 'images']);
  assert.deepEqual([kept.note, kept.text], [`Daily/${TODAY}.md`, 'The day.']);
  kept.gone();
  assert.equal(did.at(-1), 'reload');
  assert.ok(asked.includes('/api/today') && asked.includes('/api/notebook/with?date=') && asked.includes('/api/notebook/media?date='), 'today is the service’s own');
});

test('another day has its way back and a menu, and says what is written elsewhere in it', async () => {
  const w = app.w;
  answers['/api/notebook/note'] = { text: '%% vault-sync:start day %%\n[[2020-12-15]] · [[Old]]\n%% vault-sync:end day %%\nThe day.' };
  answers['POST /api/notebook/links'] = [{ note: 'Daily/2020-12-15.md', name: '2020-12-15' }, { note: 'Old.md', name: 'Old', locked: true }];
  const page = await draw(plans(), {}, OTHER);
  assert.deepEqual([on, page.querySelector('h1')!.textContent], ['in:Daily', longDay(OTHER)]);
  for (const part of ['today', 'notebook/with', 'notebook/media']) assert.ok(asked.includes(`/api/${part}?date=${OTHER}`), part);
  assert.deepEqual(items().map((x) => x.text), [w.addFile, w.showEverything, w.openObsidian, 'rename']);
  items()[0].run!();
  items()[1].run!();
  assert.deepEqual(did, ['files', `whole Daily/${OTHER}.md`]);
  assert.deepEqual(page.querySelector('.links')!.children.map((a) => [a.textContent, a.getAttribute('href')]), [['2020-12-15', '#/note/Daily%2F2020-12-15.md']]);
  assert.ok(page.textContent.includes(w.noEventsThen) && page.textContent.includes(w.noTasksThen));
  const more = page.all('p').find((p) => p.textContent.startsWith(w.moreInDay))!;
  assert.equal(more.hidden, true);
  const agenda = '%% vault-sync:start agenda %%\n- 10:00 Yoga\n%% vault-sync:end agenda %%\n';
  kept.changed(`Above.\n${agenda}Mine.`, { before: `Above.\n${agenda}` });
  assert.equal(more.hidden, false);
  kept.changed(`${agenda}Mine.`, { before: `Above.\n${agenda}` });
  assert.equal(more.hidden, true, 'its agenda is on the page');
  (globalThis as any).location.hash = '';
  kept.gone();
  assert.equal((globalThis as any).location.hash, '#/in/Daily');
  await draw({ google: null }, {}, OTHER);
  assert.equal(body.querySelector('.two'), null, 'nothing of a day that was never written');
  kept.changed(`${agenda}Mine.`, { before: agenda });
  assert.equal(body.all('p').find((p) => p.textContent.startsWith(w.moreInDay))!.hidden, false, 'an agenda only the note shows');
  await draw({}, { readOnly: true }, OTHER);
  assert.deepEqual(items().map((x) => x.text), [w.showEverything, w.openObsidian]);
});

test('a day without a note: today says so and is drawn again once it has one, and another is not there', async () => {
  answers['/api/notebook/note'] = { text: null };
  const page = await draw({ note: null });
  assert.ok(page.textContent.includes(app.w.noDay) && !page.textContent.includes(app.w.withWhom));
  assert.equal(kept, null);
  await minute();
  await settled();
  assert.deepEqual(did, []);
  answers['/api/today'].note = { uri: 'x' };
  await minute();
  await settled();
  assert.deepEqual(did, ['reload']);
  await assert.rejects(draw({}, {}, OTHER), { message: app.w.notThere });
});

test('after midnight the page is another day’s', async () => {
  await draw();
  answers['/api/today'] = { ...answers['/api/today'], date: '2099-01-01' };
  await minute();
  await settled();
  assert.deepEqual(did, ['reload']);
});

test('a habit goes to the day’s note, and the day is drawn again from it with the keyboard where it was', async () => {
  const w = app.w;
  await draw({ habits: [read, { name: 'Steps', done: true, value: '9000', streak: 0 }], rest: false }, { habits: 'Habits.md' });
  assert.deepEqual(body.querySelector('.chips')!.children.length, 4, 'two habits, the rest day and the way to all of them');
  key('habit read').focus();
  answers['/api/today'].habits = [{ ...read, done: true, ticked: true }];
  await click(key('habit read'));
  assert.deepEqual(sent, [['/api/notebook/habit', { date: TODAY, other: false, property: 'read', value: 'true' }]]);
  assert.equal(body.querySelector('.chips')!.children[0].className, 'done');
  assert.equal(document.activeElement, key('habit read'));
  answers['POST /api/notebook/rest'] = new Error('Not now.');
  await click(key('rest'));
  assert.deepEqual(sent.at(-1), ['/api/notebook/rest', { date: TODAY, other: false, rest: true }]);
  assert.equal(body.querySelector('.status')!.textContent, 'Not now.');
  delete answers['POST /api/notebook/rest'];
  answers['/api/today'].rest = true;
  await click(key('rest'));
  assert.deepEqual([body.querySelector('.status')!.textContent, key('rest').getAttribute('aria-pressed')], ['', 'true']);
  await draw({ habits: [], rest: true }, { readOnly: true });
  assert.ok(body.querySelector('.rest-day')!.textContent.includes(w.rest));
  assert.equal(body.querySelector('.rest-day')!.querySelector('button'), null);
  await draw({ rest: false });
  assert.equal(body.querySelector('.rest-day'), null, 'read only, a usual day says nothing');
  await draw({ habits: [rune] });
  assert.deepEqual([body.querySelector('.said'), body.querySelector('.chips')!.textContent.includes('Rune')], [null, true], 'an empty text is only said');
});

test('a value being typed isn’t drawn over; what is saved is', async () => {
  await draw({ habits: [read, rune] });
  const field = key('habit rune');
  field.focus();
  field.value = 'El';
  answers['/api/today'].habits = [{ ...read, done: true }, rune];
  await minute();
  await settled();
  assert.equal(key('habit rune'), field);
  field.value = 'Elk';
  answers['/api/today'].habits = [read, { ...rune, typed: 'Elk' }];
  await field.happens('change');
  await settled();
  assert.deepEqual(sent, [['/api/notebook/habit', { date: TODAY, other: false, property: 'rune', value: 'Elk' }]]);
  assert.ok(body.querySelector('.told')!.textContent.includes('Elk'));
});

test('what is drawn each day is side by side: the cards, and the fields still to fill in', async () => {
  const card = { ...rune, name: 'Card', property: 'card' };
  await draw({ habits: [read, { ...rune, typed: 'Elk' }, { ...card, typed: 'The Sun' }] });
  assert.deepEqual(body.querySelector('.beside')!.children.map((x) => x.getAttribute('aria-label')), ['Rune', 'Card']);
  await draw({ habits: [read, { ...rune, typed: 'Elk' }, card] });
  assert.equal(body.querySelector('.beside')!.children.length, 2);
  await draw({ habits: [read] });
  assert.equal(body.querySelector('.beside'), null);
});

test('a task done while a number is being filled in says so, and the number stays', async () => {
  await draw({ habits: [{ name: 'Water', input: 'number', property: 'water', typed: '', streak: 0 }], ...plans({ dueToday: [task('a'), task('b')] }) });
  await click(key('habit water'));
  const field = body.querySelector('.chips input')!;
  field.value = '5';
  key('task a').focus();
  key('task a').checked = true;
  answers['/api/today'].google.dueToday = [task('b'), task('a', { checked: true })];
  await key('task a').happens('change');
  await settled();
  assert.deepEqual(body.all('.task').map((r) => r.querySelector('.line')!.classList.contains('ticked')), [false, true]);
  assert.deepEqual([body.querySelector('.chips input'), field.value, document.activeElement], [field, '5', key('task a')]);
});

test('the look of every minute waits for a change that is being saved', async () => {
  await draw({ habits: [read] });
  const was = key('habit read');
  const real = globalThis.fetch;
  let done = () => {};
  globalThis.fetch = (async (url: string, options?: any) => {
    if (options) await new Promise<void>((r) => { done = r; });
    return real(url, options);
  }) as typeof fetch;
  void was.happens('click');
  await settled();
  await minute();
  await settled();
  assert.equal(key('habit read'), was, 'it still says what it said');
  done();
  await settled();
  assert.notEqual(key('habit read'), was);
});

test('nothing is drawn under a click that is still being made', async () => {
  await draw({ habits: [read] });
  const was = key('habit read');
  let up = () => {};
  (globalThis as any).addEventListener = (_: string, fn: () => void) => { up = fn; };
  await was.parent!.parent!.parent!.happens('pointerdown');
  void minute();
  await settled();
  assert.equal(key('habit read'), was);
  up();
  for (let i = 0; key('habit read') === was && i < 100; i++) await settled();
  assert.ok(key('habit read') !== was, 'drawn once it is let go');
});

test('the events: their time, their note and who they are with', async () => {
  const w = app.w;
  const google = plans({ says: 'Read late.', missing: ['work'], events: [event('Yoga', 'over', { key: 'e1', with: { who: [{ name: 'Ann', link: '[[Ann]]' }] } }), event(' ', 'now'), event('Trip', 'allDay'), event('Long', 'next', { since: '2020-12-14', uri: 'obsidian://open?vault=x&file=Projects%2FYarn' })] });
  await draw(google);
  const lines = body.all('.event');
  assert.deepEqual(lines.map((l) => l.querySelector('.time')!.textContent), ['10:00–11:00', '10:00–11:00', w.allDay, `${w.since('14 Dec 2020')}–11:00`]);
  assert.ok(lines[0].textContent.includes('Ann') && lines[1].textContent.includes(w.noTitle));
  assert.equal(lines[3].querySelector('a')!.getAttribute('href'), '#/note/Projects%2FYarn.md');
  assert.deepEqual(lines.map((l) => l.all('.who').length), [1, 0, 0, 0]);
  assert.ok(body.textContent.includes('Read late.') && body.textContent.includes(w.missing('work')));
  await click(key('fold agenda'));
  assert.equal(key('fold agenda').querySelector('.how-many')!.textContent, '3', 'the ones still to come');
  await draw(google, { readOnly: true });
  assert.equal(body.querySelector('.who'), null);
  await draw({ google: null }, { readOnly: false });
  assert.equal(body.all('p').filter((p) => p.textContent === w.notRead).length, 2);
  await draw({ google: null }, { apart: true });
  assert.equal(body.all('p').filter((p) => p.textContent === w.notWrittenYet).length, 2);
  await draw(google, { google: false });
  assert.ok(body.textContent.includes(w.noGoogle) && body.textContent.includes(w.noGoogleTasks));
});

test('the tasks: what is late, what is for today, and what each can have done to it', async () => {
  const w = app.w;
  const pen = { list: 'home', title: 'x', due: '' };
  const google = plans({ overdue: [task('a', { pen }), task('b', { recurring: true })], dueToday: [task('c', { checked: true, pen }), task('d', { url: 'https://example.com/d' }), task(''), task('e', { said: 'As said', pen: { ...pen, repeats: true } })] });
  await draw(google);
  assert.deepEqual(body.all('.task-head').map((h) => h.textContent), [w.overdue, `${w.dueToday} ${w.doneOf(1, 4)}`]);
  const rows = body.all('.task');
  // Who it's with, the pencil and the bin.
  assert.deepEqual(rows.map((r) => [r.all('input').length, r.all('button').length]), [[1, 3], [1, 1], [1, 2], [1, 0], [0, 0], [1, 2]]);
  assert.deepEqual(rows.map((r) => r.all('.late').length), [1, 1, 0, 0, 0, 0]);
  const box = key('task e');
  box.checked = true;
  answers['POST /api/notebook/task'] = new Error('Gone.');
  await box.happens('change');
  await settled();
  assert.deepEqual(sent, [['/api/notebook/task', { date: TODAY, other: false, id: 'e', title: 'As said', checked: true }]]);
  assert.deepEqual([box.checked, body.querySelector('.status')!.textContent], [false, 'Gone.']);
  await click(key('fold tasks'));
  assert.equal(key('fold tasks').querySelector('.how-many')!.textContent, '5');
  await draw(google, { folded: [] }, OTHER);
  assert.deepEqual(body.all('.task').map((r) => r.all('button').length), [1, 0, 1, 0, 0, 1], 'on a day that is over, only the pencil');
  assert.deepEqual([body.all('.task-head')[1].textContent, body.querySelector('.day-tag')!.textContent], [`${w.dueThen} ${w.doneOf(1, 4)}`, '1 Dec 2020']);
  await draw(google, { readOnly: true });
  assert.equal(body.querySelector('.task')!.querySelector('input'), null);
  await draw(plans({ dueToday: [task('a')] }));
  assert.equal(body.querySelector('.task-head'), null, 'one list alone needs no name');
});

const inPeople = () => body.querySelector('.with-today')!.parent!;

test('who was there: a name is added, taken out, or asks what to do when it has no note', async () => {
  const w = app.w;
  answers['/api/notebook/with'] = { there: true, makes: true, known: ['Ann', 'Bo'], today: [{ name: 'Ann', note: 'People/Ann.md' }, { name: 'Di' }], planned: ['Bo'] };
  await draw();
  assert.deepEqual(inPeople().querySelector('datalist')!.children.map((o) => o.value), ['Bo']);
  assert.deepEqual(inPeople().querySelector('.with-today')!.children.map((x) => x.querySelector('a')?.getAttribute('href')), ['#/note/People%2FAnn.md', undefined]);
  await click(inPeople().saying('button', '+ Bo'));
  assert.deepEqual(sent.at(-1), ['/api/notebook/with', { date: TODAY, other: false, name: 'Bo', how: 'name' }]);
  const name = inPeople().querySelector('input')!;
  assert.equal(document.activeElement, name);
  await click(inPeople().all('.take-out')[1]);
  assert.deepEqual(sent.at(-1), ['/api/notebook/without', { date: TODAY, other: false, name: 'Di' }]);
  answers['POST /api/notebook/with'] = { unknown: true };
  name.value = ' Zed ';
  const before = sent.length;
  void inPeople().querySelector('form')!.happens('submit');
  await inPeople().querySelector('form')!.happens('submit');
  await settled();
  assert.equal(sent.length, before + 1, 'twice in a row is once');
  assert.ok(inPeople().textContent.includes(w.noPerson('Zed')) && inPeople().saying('button', w.onlyName));
  delete answers['POST /api/notebook/with'];
  answers['/api/notebook/with'] = { ...answers['/api/notebook/with'], today: [], planned: [] };
  await click(inPeople().saying('button', w.makePerson));
  assert.deepEqual(sent.at(-1), ['/api/notebook/with', { date: TODAY, other: false, name: ' Zed ', how: 'make' }]);
  assert.deepEqual([name.value, inPeople().querySelector('.with-today')!.hidden, inPeople().querySelector('.planned')!.hidden], ['', true, true]);
  answers['POST /api/notebook/with'] = new Error('No name.');
  await inPeople().querySelector('form')!.happens('submit');
  await settled();
  assert.equal(inPeople().querySelector('.bad')!.textContent, 'No name.');
  answers['/api/notebook/with'].today = [{ name: 'Cy' }];
  await minute();
  await settled();
  assert.equal(inPeople().querySelector('.with-today')!.children[0].textContent, 'Cy×', 'written in the note meanwhile');
  answers['/api/notebook/with'].today = [];
  await draw({}, { readOnly: true });
  assert.equal(inPeople().hidden, true, 'read only, and no one was there');
});

const film = { note: 'Media/Road.md', name: 'Road', kind: 'film' };
const inMedia = () => body.all('div').find((d) => d.id === 'part-media')!;

test('what was watched: as cards or as a list', async () => {
  const w = app.w;
  answers['/api/notebook/media'] = { known: [], systems: [], today: [{ ...film, status: 'finished', rating: 4, creator: 'X' }, { name: 'Yarn', kind: 'project' }] };
  await draw();
  const cards = inMedia().querySelector('.cards')!.children;
  assert.equal(cards[0].querySelector('a')!.getAttribute('href'), '#/note/Media%2FRoad.md');
  assert.ok(cards[0].textContent.endsWith('RoadXfinished★★★★') && cards[1].textContent.endsWith(`Yarn${w.doing.project}`));
  await minute();
  await settled();
  assert.equal(inMedia().querySelector('.cards')!.children[0], cards[0], 'not drawn again when it is the same');
  await click(body.all('button').find((b) => b.getAttribute('aria-label') === w.kinds.list)!);
  assert.deepEqual(sent.at(-1), ['/api/notebook/going', { going: 'list' }]);
  assert.equal(inMedia().querySelector('.list')!.children.length, 2);
  answers['/api/notebook/media'].today = [film];
  await minute();
  await settled();
  assert.equal(inMedia().querySelector('.list')!.children.length, 1, 'taken out of the note meanwhile');
});

test('what was cooked is offered where there are recipes', async () => {
  const w = app.w;
  answers['/api/notebook/media'] = { known: [{ note: 'Recipes/Soup.md', name: 'Soup', kind: 'recipe' }], systems: [], cooks: true, today: [{ name: 'Pie', kind: 'recipe' }] };
  await draw({}, {}, OTHER);
  assert.ok(inMedia().querySelector('.cards')!.children[0].textContent.endsWith(`Pie${w.doing.recipe}`));
  const form = inMedia().querySelector('form')!;
  const [kind, , stars] = form.all('select');
  const [title] = form.all('input');
  title.value = 'soup';
  await title.happens('input');
  assert.deepEqual([kind.value, form.querySelector('.tick')!.hidden, stars.hidden], ['recipe', true, true]);
  answers['POST /api/notebook/media'] = { note: 'Recipes/Soup.md', made: true };
  await form.happens('submit');
  await settled();
  assert.deepEqual(sent.at(-1), ['/api/notebook/media', { date: OTHER, kind: 'recipe', title: 'soup', finished: false, rating: '' }]);
  assert.ok(inMedia().textContent.includes(w.recipeMade));
});

test('what was watched: a title is added, with only what its kind can have', async () => {
  const w = app.w;
  answers['/api/notebook/media'] = { known: [film, { note: 'Media/Show.md', name: 'Show', kind: 'liveplay', system: 'Dice' }], systems: ['Dice', 'Cards'], today: [] };
  await draw({}, {}, OTHER);
  const form = inMedia().querySelector('form')!;
  const [kind, system, stars] = form.all('select');
  const [title, finished] = form.all('input');
  const ended = form.querySelector('.tick')!;
  const as = async (value: string) => { kind.value = value; await kind.happens('change'); return [system.hidden, ended.hidden, stars.hidden, finished.checked]; };
  const play = Object.keys(w.didPlay)[0];
  assert.ok(kind.options.some((o) => o.value === play), 'there are games to have been played');
  assert.deepEqual(system.options.map((o) => o.textContent), [w.whichSystem, 'Dice', 'Cards']);
  assert.deepEqual(await as('film'), [true, false, false, true]);
  assert.deepEqual(await as('book'), [true, false, true, false]);
  assert.deepEqual(await as('music'), [true, true, false, false]);
  assert.deepEqual(await as('project'), [true, true, true, false]);
  assert.deepEqual(await as(play), [false, false, true, false]);
  assert.ok(!kind.options.some((o) => o.value === 'recipe'), 'no section of recipes');
  await as('book');
  title.value = 'road';
  await title.happens('input');
  assert.deepEqual([kind.value, finished.checked], ['film', true], 'a title there is says what it is');
  stars.value = '4';
  answers['POST /api/notebook/media'] = { note: 'Media/Road.md', made: false };
  await form.happens('submit');
  await settled();
  assert.deepEqual(sent.at(-1), ['/api/notebook/media', { date: OTHER, kind: 'film', title: 'road', finished: true, rating: '4' }]);
  assert.ok(inMedia().textContent.includes(`${w.mediaThere} Road`));
  assert.deepEqual([title.value, stars.value, form.saying('button', w.add).disabled], ['', '', false]);
  stars.value = '5';
  finished.checked = false;
  await finished.happens('change');
  await form.happens('submit');
  await settled();
  assert.deepEqual([stars.hidden, sent.at(-1)![1].rating], [true, ''], 'no stars for one not finished');
  await as(play);
  title.value = 'Show';
  await title.happens('input');
  assert.deepEqual([kind.value, system.value], [play, 'Dice']);
  answers['POST /api/notebook/media'] = new Error('Write its title.');
  await form.happens('submit');
  await settled();
  assert.equal(sent.at(-1)![1].system, 'Dice');
  assert.equal(inMedia().querySelector('.bad')!.textContent, 'Write its title.');
  assert.equal(title.value, 'Show', 'what was typed stays');
  await draw({}, { readOnly: true }, OTHER);
  assert.equal(inMedia().querySelector('form'), null);
});

test('a habit changed in the note is shown without waiting for the minute', async () => {
  await draw({ habits: [read] });
  kept.changed('a', { before: 'a' });
  answers['/api/today'].habits = [{ ...read, done: true }];
  await settled();
  assert.equal(body.querySelector('.chips')!.children[0].className, '');
  kept.changed('b', { before: 'b' });
  await settled();
  assert.equal(body.querySelector('.chips')!.children[0].className, 'done');
});

test('the Inbox is on Today only, when there is one, and one opened while another page is asked for is not shown', async () => {
  const w = app.w;
  assert.ok((await draw()).textContent.includes(w.inbox));
  assert.ok(!(await draw({}, {}, OTHER)).textContent.includes(w.inbox));
  assert.ok(!(await draw({}, { inbox: '' })).textContent.includes(w.inbox));
  body.replaceChildren();
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, options?: any) => {
    app.nextTurn();
    return real(url, options);
  }) as typeof fetch;
  await draw();
  assert.equal(body.children.length, 0);
});
