// SPDX-License-Identifier: GPL-3.0-or-later
// A PDF or a note open beside the page: when it's shown, its side and its room, and a PDF's own page.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

/** The window has room for both, until a test says otherwise. */
const room = { matches: true, changed: () => {}, addEventListener(_: string, fn: () => void) { this.changed = fn; } };
const saved = new Map<string, string>();
Object.assign(globalThis, { matchMedia: () => room, localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, String(v)) } });

// @ts-expect-error: a page's module, plain JavaScript.
const { bookBeside } = await import('../src/settings/static/page/bookbeside.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { showBook } = await import('../src/settings/static/page/bookpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
const RULES = 'Games/Rules.pdf';
const ORACLE = 'Games/Oracle.md';
const at = (note: string) => `#/note/${encodeURIComponent(note)}`;
const pdf = (file: string, page = '') => `#/book/${encodeURIComponent(file)}${page}`;
let answers: Record<string, any>;
let closed: string[];
beforeEach(() => {
  saved.clear();
  room.matches = true;
  answers = { [ORACLE]: { text: 'Yes.' } };
  closed = [];
  place.hash = '#/here';
  document.activeElement = null;
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Games', name: 'Games', colour: 4 }, { folder: 'Crafts', name: 'Crafts', colour: 2 }], own: [{ folder: '/today', name: 'Today', own: 'today', colour: 1 }], closed: [] });
  app.setLanguage('en');
  globalThis.fetch = (async (url: string) => {
    const answer = answers[decodeURIComponent(url.split('note=')[1])];
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});
const settled = () => new Promise((r) => setTimeout(r, 5));

/** The notebook's parts, with the page of a note of Games. */
function draw() {
  const both = new FakeElement('div');
  const [main, between, beside] = ['main', 'div', 'section'].map((tag) => new FakeElement(tag));
  both.append(main, between, beside);
  body.replaceChildren(both);
  const boxes: { dom: FakeElement; text: string }[] = [];
  const it = bookBeside(beside, between, main, (_title: string, note: string) => {
    const box = { dom: new FakeElement('p'), text: '', show: (text: string) => { box.text = text; }, close: () => closed.push(note) };
    boxes.push(box);
    return box;
  }) as { place: (hash: string) => void; hasRoom: () => boolean; openBook: (file: string, at: string | undefined, folder: string, stay?: boolean) => void; showFile: (file: object, folder: string) => void };
  it.place(at('Games/Night.md'));
  const click = (text: string) => beside.all('button').find((b) => b.textContent === text || b.getAttribute('aria-label') === text)!.happens('click');
  /** What can be seen: null when nothing is open. */
  const seen = () => (beside.hidden ? null : beside.children.filter((x) => !x.hidden && !x.classList.contains('bar')).map((x) => x.title || x.getAttribute('aria-label')).join());
  return { ...it, both, main, between, beside, boxes, click, seen };
}

// --- What is open ---------------------------------------------------------------------------------------------

test('a PDF opens at its page, on the notes of its section and nowhere else', () => {
  const its = draw();
  assert.deepEqual([its.seen(), its.between.hidden], [null, true]);
  its.openBook(RULES, '3', 'Games');
  assert.deepEqual([its.seen(), its.between.hidden], ['Rules', false]);
  const frame = its.beside.querySelector('iframe')!;
  assert.equal(frame.getAttribute('src'), `/api/notebook/book?book=${encodeURIComponent(RULES)}#page=3&view=FitH`);
  assert.equal(its.beside.getAttribute('aria-label'), 'Rules');
  assert.equal(its.between.getAttribute('aria-label'), app.w.roomBeside);
  assert.equal(its.beside.className, 'paper c4');
  assert.equal(its.beside.querySelector('strong')!.textContent, 'Rules');
  assert.equal(its.beside.querySelector('a')!.getAttribute('href'), pdf(RULES, '/3'));
  for (const [hash, shown] of [['#/in/Games', true], ['#/in/Crafts', false], [at('Crafts/Hat.md'), false], ['#/today', false], [at('Games/Deep/Other.md'), true]] as const) {
    its.place(hash);
    assert.equal(its.seen() !== null, shown, hash);
  }
  assert.equal(its.beside.querySelector('iframe'), frame, 'the same one: it keeps the page it was on');
  assert.equal(its.beside.all('.bar').length, 1);
});

test('one that is open stays on its page, unless another page is asked for', () => {
  const its = draw();
  const frame = () => its.beside.all('iframe').map((f) => f.getAttribute('src')!.replace(/.*#/, '')).join();
  its.openBook(RULES, undefined, 'Games');
  assert.equal(frame(), 'view=FitH');
  its.openBook(RULES, '9', 'Games', true);
  its.openBook(RULES, undefined, 'Games');
  assert.equal(frame(), 'view=FitH');
  its.openBook(RULES, '9', 'Games');
  assert.equal(frame(), 'page=9&view=FitH');
  const first = its.beside.querySelector('iframe');
  its.openBook(RULES, '9', 'Games');
  its.openBook(RULES, undefined, 'Games');
  assert.equal(its.beside.querySelector('iframe'), first);
  its.openBook('Games/Maps.PDF', '2', 'Games', true);
  assert.deepEqual([frame(), its.seen()], ['page=2&view=FitH', 'Maps']);
});

test('opened again from another section, it goes with that one', () => {
  const its = draw();
  its.openBook(RULES, undefined, 'Games');
  its.place('#/in/Crafts');
  its.openBook(RULES, undefined, 'Crafts');
  assert.deepEqual([its.seen(), its.beside.className], ['Rules', 'paper c2']);
  its.openBook(RULES, undefined, 'Gone');
  its.place('#/in/Gone');
  assert.equal(its.beside.className, 'paper c1', 'a folder that is not a section has the colour of the day');
});

test('a PDF and a note are both at hand, one in sight', async () => {
  const its = draw();
  its.openBook(RULES, undefined, 'Games');
  its.showFile({ note: ORACLE }, 'Games');
  await settled();
  assert.equal(its.seen(), 'Oracle');
  assert.equal(its.boxes[0].text, 'Yes.');
  const names = () => its.beside.querySelector('.both')!.all('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
  assert.deepEqual(names(), [['Rules', 'false'], ['Oracle', 'true']]);
  assert.equal(its.beside.querySelector('a')!.getAttribute('href'), at(ORACLE));
  await its.click('Rules');
  assert.equal(its.seen(), 'Rules');
  assert.deepEqual(names(), [['Rules', 'true'], ['Oracle', 'false']]);
  assert.equal(document.activeElement!.textContent, 'Rules');
  // Another of the same kind takes its place.
  its.showFile({ note: 'Games/Odds.md' }, 'Games');
  assert.deepEqual([names().map(([n]) => n), closed], [['Rules', 'Odds'], [ORACLE]]);
});

test("a note isn't shown beside itself: the other one is, or nothing", () => {
  const its = draw();
  its.showFile({ note: ORACLE }, 'Games');
  its.place(at(ORACLE));
  assert.equal(its.seen(), null);
  its.openBook(RULES, undefined, 'Games');
  its.showFile({ note: ORACLE }, 'Games');
  assert.equal(its.seen(), 'Rules');
});

test('closed, the other one is in sight, and then nothing; the keyboard goes back to the page', async () => {
  const its = draw();
  its.openBook(RULES, undefined, 'Games');
  its.showFile({ note: ORACLE }, 'Games');
  await its.click(app.w.closeBook);
  assert.deepEqual([its.seen(), closed, document.activeElement === body], ['Rules', [ORACLE], true]);
  await its.click(app.w.closeBook);
  assert.deepEqual([its.seen(), its.beside.querySelector('iframe'), its.between.hidden], [null, null, true]);
  its.place('#/in/Games');
  assert.equal(its.seen(), null);
});

test('the note is read again each time it comes in sight, and says when it is not there', async () => {
  const its = draw();
  its.showFile({ note: ORACLE }, 'Games');
  await settled();
  const says = () => its.beside.querySelector('.leaf')!.querySelector('.bad')!.textContent;
  answers[ORACLE] = { text: null };
  its.place('#/in/Games');
  await settled();
  assert.deepEqual([says(), its.boxes[0].text], [app.w.notThere, 'Yes.']);
  answers[ORACLE] = new Error('No.');
  its.place('#/in/Games');
  await settled();
  assert.equal(says(), 'No.');
  answers[ORACLE] = { text: 'No, and.' };
  its.place('#/in/Games');
  await settled();
  assert.deepEqual([says(), its.boxes[0].text], ['', 'No, and.']);
});

test('in a narrow window each opens on a page of its own, and what was open comes back with the room', () => {
  const its = draw();
  its.openBook(RULES, undefined, 'Games');
  room.matches = false;
  room.changed();
  assert.deepEqual([its.seen(), its.between.hidden, its.hasRoom()], [null, true, false]);
  its.openBook('Games/Maps.pdf', '4', 'Games');
  assert.equal(place.hash, pdf('Games/Maps.pdf', '/4'));
  its.showFile({ book: RULES }, 'Games');
  assert.equal(place.hash, pdf(RULES));
  its.showFile({ note: ORACLE }, 'Games');
  assert.equal(place.hash, at(ORACLE));
  room.matches = true;
  room.changed();
  assert.equal(its.seen(), 'Rules');
});

// --- Its side and its room ------------------------------------------------------------------------------------

test('its side is chosen, and kept for the next time', async () => {
  let its = draw();
  const now = () => [its.both.getAttribute('data-side'), its.between.getAttribute('aria-orientation'), saved.get('bookSide')];
  assert.deepEqual(now(), ['right', 'vertical', 'right']);
  its.openBook(RULES, undefined, 'Games');
  await its.click(app.w.sides.top);
  assert.deepEqual(now(), ['top', 'horizontal', 'top']);
  assert.deepEqual(its.beside.querySelector('.sides')!.all('button').map((b) => b.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false']);
  its = draw();
  assert.deepEqual(now(), ['top', 'horizontal', 'top']);
  its.openBook(RULES, undefined, 'Games');
  assert.equal(its.beside.querySelector('.sides')!.all('button')[2].getAttribute('aria-pressed'), 'true');
  await its.click(app.w.sides.left);
  assert.deepEqual(now(), ['left', 'vertical', 'left']);
  saved.set('bookSide', 'nowhere');
  its = draw();
  assert.equal(now()[0], 'right');
});

test('the arrows give it more room or less, by the side it is on, from a quarter to three', async () => {
  saved.set('bookShare', '60');
  const its = draw();
  its.openBook(RULES, undefined, 'Games');
  const share = () => [its.both.styles.get('--share'), its.between.getAttribute('aria-valuenow'), saved.get('bookShare')].join(' ');
  assert.equal(share(), '0.6 60 60');
  let kept = 0;
  const key = (k: string) => its.between.happens('keydown', { key: k, preventDefault: () => kept++ });
  await key('ArrowLeft');
  assert.equal(share(), '0.65 65 65');
  await key('ArrowRight');
  await key('ArrowUp');
  assert.deepEqual([share(), kept], ['0.6 60 60', 2]);
  await its.click(app.w.sides.left);
  await key('ArrowLeft');
  assert.equal(share(), '0.55 55 55');
  await its.click(app.w.sides.top);
  await key('ArrowDown');
  await key('ArrowLeft');
  assert.equal(share(), '0.6 60 60');
  await its.click(app.w.sides.bottom);
  for (let i = 0; i < 9; i++) await key('ArrowUp');
  assert.equal(share(), '0.75 75 75');
  for (let i = 0; i < 12; i++) await key('ArrowDown');
  assert.equal(share(), '0.25 25 25');
});

test('the line between them is dragged to where the hand is', async () => {
  const its = draw();
  its.openBook(RULES, undefined, 'Games');
  let holds = false;
  const box = (left: number, top: number, right: number, bottom: number) => ({ getBoundingClientRect: () => ({ left, top, right, bottom }) });
  Object.assign(its.main, box(100, 0, 500, 400));
  Object.assign(its.beside, box(510, 0, 1100, 400));
  Object.assign(its.between, { setPointerCapture: () => { holds = true; }, hasPointerCapture: () => holds });
  const share = () => its.between.getAttribute('aria-valuenow');
  await its.between.happens('pointermove', { clientX: 400, clientY: 0 });
  assert.equal(share(), '50', 'only with the hand on it');
  await its.between.happens('pointerdown', { pointerId: 1 });
  assert.ok(body.classList.contains('moving'));
  await its.between.happens('pointermove', { clientX: 400, clientY: 0 });
  assert.equal(share(), '70');
  await its.click(app.w.sides.left);
  await its.between.happens('pointermove', { clientX: 400, clientY: 0 });
  assert.equal(share(), '30');
  Object.assign(its.main, box(0, 100, 400, 500));
  Object.assign(its.beside, box(0, 510, 400, 1100));
  await its.click(app.w.sides.bottom);
  await its.between.happens('pointermove', { clientX: 0, clientY: 500 });
  assert.equal(share(), '60');
  await its.click(app.w.sides.top);
  await its.between.happens('pointermove', { clientX: 0, clientY: 500 });
  assert.equal(share(), '40');
  await its.between.happens('lostpointercapture');
  assert.ok(!body.classList.contains('moving'));
});

// --- A page of its own ----------------------------------------------------------------------------------------

function own(what: string, before = '') {
  const page = { on: '', colour: '', opened: [] as any[] };
  showBook(what, before, { turnTo: (on: string, colour: string, ...content: any[]) => {
    Object.assign(page, { on, colour });
    body.replaceChildren(...content.flat().filter(Boolean));
  }, beside: { hasRoom: () => room.matches, open: (...args: any[]) => page.opened.push(args) } });
  const [back, obsidian] = body.all('a');
  return { ...page, back: [back.textContent, back.getAttribute('href')], obsidian, src: body.querySelector('iframe')!.getAttribute('src'), keep: body.all('button').find((b) => b.textContent === app.w.besideNotes) };
}

test('a PDF has a page of its own, with the way back to where it was opened', () => {
  const its = own(`${RULES}/7`, at('Games/Night.md'));
  assert.deepEqual([its.on, its.colour], ['in:Games', 'book c4']);
  assert.match(its.src!, /#page=7&/);
  assert.deepEqual(its.back, ['← Night', at('Games/Night.md')]);
  assert.match(its.obsidian.getAttribute('href')!, /^obsidian:.*Rules\.pdf/);
  assert.deepEqual(own(RULES, '#/today').back, ['← Games', '#/in/Games']);
  const loose = own('Rules.pdf');
  assert.deepEqual([loose.back, loose.on, loose.keep], [[`← ${app.w.today}`, '#/today'], 'today', undefined]);
  assert.throws(() => own('x'), { message: app.w.notThere });
});

test('from there it can be kept beside the notes, where there is room', async () => {
  const its = own(`${RULES}/7`, at('Games/Night.md'));
  await its.keep!.happens('click');
  assert.deepEqual([its.opened, place.hash], [[[RULES, '7', 'Games']], at('Games/Night.md')]);
  room.matches = false;
  assert.equal(own(RULES).keep, undefined);
});
