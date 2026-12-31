// SPDX-License-Identifier: GPL-3.0-or-later
// Appearance, in the settings: the sections' rows with their order and colours, and where the notes are read.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

const kept = new Map<string, string>();
Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } });

// @ts-expect-error: a page's module, plain JavaScript.
const { drawLook, readLook } = await import('../src/settings/static/page/lookpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const section = (folder: string, more = {}) => ({ folder, name: folder, icon: '', kind: 'list', colour: 3, template: '', more: false, hidden: false, archive: false, used: false, tasks: false, issues: false, ...more });
/** The notebook as the service has it: what it answers again after a change. */
let service: { dividers: any[]; own: any[] };
let choices: any;
let sent: [string, any][];
let refuses: Error | null;
let again: number;
let did: string[];
beforeEach(() => {
  service = {
    dividers: [section('Books'), section('Garden', { colour: 0 }), section('Lists', { tasks: true, kind: 'tasks' }), section('Archive', { archive: true, more: true }), section('', { more: true })],
    own: [{ folder: '/home', own: 'home', hidden: false, colour: null, at: 0 }, { folder: '/today', own: 'today', hidden: false, colour: 5, at: 1 }],
  };
  choices = { kinds: ['list'], withTemplate: ['list'], templates: [], folders: { area: ['Inbox'] }, asked: { area: [] }, bare: ['Garden'], missing: {}, ordered: false, renames: [], colours: null };
  sent = [];
  refuses = null;
  again = 0;
  did = [];
  kept.clear();
  (globalThis as any).location.reload = () => again++;
  const part = (tag: string, id: string) => Object.assign(new FakeElement(tag), { id });
  const dialog = part('dialog', 'confirm-dialog');
  dialog.append(part('h2', 'confirm-title'), part('div', 'confirm-body'), part('button', 'confirm-cancel'), part('button', 'confirm-ok'));
  body.replaceChildren(part('div', 'toasts'), dialog);
  document.querySelector = (s: string) => (s === '#page' ? body : body.all(s[0] === '#' ? `[id="${s.slice(1)}"]` : s)[0] ?? null);
  document.activeElement = null;
  app.setBook({ language: 'en', theme: 'dark', notesIn: 'notesbook', openIn: 'window', readOnly: false, ...structuredClone(service) });
  app.setLanguage('en');
  const answer = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
  globalThis.fetch = (async (url: string, o: any) => {
    const what = url.replace(/^.*\/api\/(notebook\/)?/, '');
    if (!o?.body) return answer(what === 'notebook' ? service : what === 'places' ? choices : what === 'archived' ? [{ folder: 'Archive/Old', name: 'Old', icon: '' }] : choices);
    const its = JSON.parse(o.body);
    sent.push([what, its]);
    if (refuses) return answer({ error: refuses.message }, 400);
    const d = [...service.dividers, ...service.own].find((x) => x.folder === its.folder);
    if (what === 'colour') d.colour = its.colour;
    if (what === 'show') d.hidden = !its.shown;
    if (what === 'obsidian-colours') return answer({ colours: its.on ? 'waiting' : 'off' });
    return answer({});
  }) as typeof fetch;
});
const settled = () => new Promise((r) => setTimeout(r, 5));
const toast = () => { const all = body.all('.toast').map((t) => `${t.className}: ${t.querySelector('.toast-text')!.textContent}`); body.querySelector('[id="toasts"]')!.replaceChildren(); return all; };

/** Draws the page, and gives what's needed to use it. */
function draw(more: { removed?: object[]; choices?: any; home?: { address: string | null } } = {}) {
  const box = new FakeElement('div');
  body.append(box);
  const scrolled: number[] = [];
  const screens = Object.assign(new FakeElement('div'), { getBoundingClientRect: () => ({ top: 0, bottom: 1000, height: 1000 }), scrollBy: (_: number, by: number) => scrolled.push(by) });
  drawLook(box, { removed: [], choices, ...more }, { screens, sides: () => did.push('sides'), readIn: () => did.push('read in'), again: async () => { did.push('again'); toast(); } }); // as in the notebook, a page drawn again has no messages
  const rows = () => box.all('.kind-row');
  const row = (name: string) => rows().find((r) => r.querySelector('.named')!.children[0].textContent === name)!;
  return {
    box, scrolled, rows, row,
    names: () => rows().map((r) => r.querySelector('.named')!.children[0].textContent),
    says: (name: string) => row(name).querySelector('.named')!.children[1].textContent,
    show: (name: string, on: boolean) => { const x = row(name).querySelector('input')!; x.checked = on; return x.happens('change'); },
    kind: (name: string) => row(name).querySelector('select'),
    edit: (name: string) => row(name).querySelector('.kind-line')!.all('button').at(-1)!,
    key: (name: string, k: string) => row(name).querySelector('.grip')!.happens('keydown', { key: k }),
    pick: (label: string) => box.all('.pick').find((p) => p.textContent.startsWith(label))!.querySelector('select')!,
    places: () => box.querySelector('.its-places')!,
  };
}
const choose = (select: FakeElement, value: string) => { select.value = value; return select.happens('change'); };

// --- The rows -------------------------------------------------------------------------------------------------

test('a row for each section, with Home and Today among them, and what each one can change', () => {
  const its = draw();
  assert.deepEqual(its.names(), [app.w.home, app.w.today, 'Books', 'Garden', 'Lists', 'Archive', app.w.loose]);
  const can = (r: FakeElement) => [r.all('button.grip').length, r.all('button.swatch').length, r.all('select').length, r.all('button.plain').length].join('');
  assert.deepEqual(its.rows().map(can), ['1100', '1100', '1111', '1111', '1111', '0111', '0000']);
  assert.deepEqual(its.rows().map((r) => r.dataset.moves), ['/home', '/today', 'Books', 'Garden', 'Lists', undefined, undefined]);
  assert.equal(its.row('Archive').all('span.grip').length, 1, 'its place in the line is kept');
  assert.deepEqual([app.w.home, 'Books', app.w.loose].map(its.says), [app.w.ownTexts.home, app.w.kindTexts.list, app.w.looseText]);
  const kinds = (name: string) => its.kind(name)!.options.map((o) => o.value);
  assert.deepEqual([kinds('Books').includes('tasks'), kinds('Lists').includes('tasks'), kinds('Lists').includes('issues')], [false, true, false]);
  assert.equal(its.kind('Lists')!.value, 'tasks');
  assert.equal(its.row('Books').querySelector('.swatch')!.className, 'swatch c3');
});

test('a notebook that is only read shows them, with nothing to change but what the side has', () => {
  app.book.readOnly = true;
  const its = draw({ choices: null });
  assert.deepEqual([its.box.all('button').length, its.box.all('.grip').length, its.places(), its.box.all('a').length, its.box.all('.pick').length], [0, 0, null, 0, 2]);
  assert.ok(its.box.childNodes.every((x) => x instanceof FakeElement), 'and no “null” for what is not there');
  assert.deepEqual(its.rows().map((r) => r.all('span.swatch').length), [1, 1, 1, 1, 1, 1, 1]);
});

test('a section is hidden and shown again', async () => {
  const its = draw();
  const books = app.book.dividers[0];
  await its.show('Books', false);
  assert.equal(app.book.dividers[0], books, 'the one its row has');
  const now = () => [its.row('Books').className, its.kind('Books')!.hidden, its.says('Books'), its.row('Books').querySelector('input')!.checked];
  assert.deepEqual(now(), ['kind-row off', true, app.w.hiddenText, false]);
  assert.deepEqual([sent, did, app.book.dividers[0].hidden], [[['show', { folder: 'Books', shown: false }]], ['sides'], true]);
  await its.show('Books', true);
  assert.deepEqual(now(), ['kind-row', false, app.w.kindTexts.list, true]);
  await its.show(app.w.today, false);
  assert.equal(its.says(app.w.today), app.w.ownHidden.today);
  refuses = new Error('No.');
  await its.show('Books', false);
  assert.deepEqual([now(), toast(), its.row('Books').querySelector('input')!.disabled], [['kind-row', false, app.w.kindTexts.list, true], ['toast err: No.'], false]);
  app.book.dividers[0].hidden = true;
  const hidden = draw();
  assert.deepEqual([hidden.row('Books').className, hidden.kind('Books')!.hidden, hidden.row('Books').querySelector('input')!.checked], ['kind-row off', true, false]);
});

test('another page for a section: it says what it is, and offers the folders it counts on', async () => {
  const its = draw();
  const form = (name: string) => its.row(name).querySelector('form');
  await choose(its.kind('Books')!, 'area');
  assert.deepEqual([sent, its.says('Books'), form('Books')], [[['kind', { folder: 'Books', kind: 'area' }]], app.w.kindTexts.area, null]);
  await choose(its.kind('Garden')!, 'sheets');
  assert.equal(form('Garden'), null, 'a page that counts on no folders');
  await choose(its.kind('Garden')!, 'area');
  assert.equal(form('Garden')!.querySelector('fieldset')!.all('input').length, 1);
  assert.equal(its.edit('Garden').getAttribute('aria-expanded'), 'true');
  // An open form is the one of the new page.
  await choose(its.kind('Garden')!, 'list');
  assert.deepEqual([its.row('Garden').all('form').length, form('Garden')!.querySelector('fieldset')!.hidden], [1, true]);
  refuses = new Error('No.');
  await choose(its.kind('Garden')!, 'area');
  assert.deepEqual([its.kind('Garden')!.value, its.says('Garden'), toast()], ['list', app.w.kindTexts.list, ['toast err: No.']]);
});

test('its form opens and closes under the row', async () => {
  const its = draw();
  const edit = its.edit('Books');
  await edit.happens('click');
  const form = its.row('Books').querySelector('form')!;
  assert.deepEqual([edit.getAttribute('aria-expanded'), document.activeElement === form.querySelector('[name="name"]')], ['true', true]);
  await edit.happens('click');
  assert.deepEqual([its.row('Books').querySelector('form'), edit.getAttribute('aria-expanded'), document.activeElement === edit], [null, 'false', true]);
});

test('a colour is chosen under the row, and seen at once', async () => {
  const its = draw();
  const swatch = (name: string) => its.row(name).querySelector('.swatch')!;
  const colours = (name: string) => its.row(name).querySelector('.colours')?.children ?? [];
  const pressed = (name: string) => colours(name).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.className).join();
  await swatch('Books').happens('click');
  assert.equal(swatch('Books').getAttribute('aria-expanded'), 'true');
  assert.deepEqual([colours('Books').length, colours('Books')[0].className, colours('Books').at(-1)!.className, pressed('Books')], [app.w.colourNames.length, 'c1', 'grey', 'c3']);
  assert.equal(colours('Books')[1].getAttribute('aria-label'), app.w.colourNames[2]);
  await colours('Books')[1].happens('click');
  assert.deepEqual([sent, swatch('Books').className, pressed('Books'), did], [[['colour', { folder: 'Books', colour: 2 }]], 'swatch c2', 'c2', ['sides']]);
  refuses = new Error('No.');
  await colours('Books')[4].happens('click');
  assert.deepEqual([swatch('Books').className, pressed('Books'), toast()], ['swatch c2', 'c2', ['toast err: No.']]);
  refuses = null;
  await swatch('Books').happens('click');
  assert.deepEqual([colours('Books').length, swatch('Books').getAttribute('aria-expanded')], [0, 'false']);
  // Home and Today have one of their own, to go back to.
  await swatch(app.w.today).happens('click');
  assert.deepEqual([colours(app.w.today).length, colours(app.w.today)[0].getAttribute('aria-label'), pressed(app.w.today)], [app.w.colourNames.length + 1, app.w.usualColour, 'c5']);
  await colours(app.w.today)[0].happens('click');
  assert.deepEqual([sent.at(-1), pressed(app.w.today)], [['colour', { folder: '/today', colour: null }], 'c0']);
});

// --- Their order ----------------------------------------------------------------------------------------------

test('the arrows move a row among those that move, and the order is kept', async () => {
  const its = draw();
  const order = () => sent.filter(([what]) => what === 'order').map(([, x]) => x.folders.join(' '));
  await its.key('Books', 'ArrowUp');
  await its.key('Books', 'ArrowUp');
  await its.key('Books', 'ArrowUp');
  await its.key('Lists', 'ArrowDown');
  await its.key('Books', 'a');
  await settled();
  assert.deepEqual(order(), ['/home Books /today Garden Lists', 'Books /home /today Garden Lists']);
  assert.deepEqual(its.names().slice(0, 3), ['Books', app.w.home, app.w.today]);
  assert.equal(did.length, 2);
  refuses = new Error('No.');
  await its.key('Books', 'ArrowDown');
  await settled();
  assert.deepEqual([order().length, toast()], [3, ['toast err: No.']]);
  refuses = null;
  await its.key('Books', 'ArrowDown');
  await settled();
  assert.equal(order().length, 4, 'one that failed does not stop the next');
});

test('one order is kept after the other', async () => {
  const its = draw();
  const then = globalThis.fetch;
  const waiting: (() => void)[] = [];
  globalThis.fetch = (async (...all: [string, any]) => { if (all[0].endsWith('/order')) await new Promise<void>((r) => waiting.push(r)); return then(...all); }) as typeof fetch;
  await its.key('Books', 'ArrowUp');
  await its.key('Books', 'ArrowUp');
  assert.equal(waiting.length, 1);
  waiting[0]();
  await settled();
  assert.equal(waiting.length, 2);
  waiting[1]();
  await settled();
});

test('a row is drawn to its place, and the order is kept when it is let go', async () => {
  const its = draw();
  // Each row is 100 high, where it is now.
  for (const r of its.rows()) Object.assign(r, { getBoundingClientRect: () => ({ top: its.rows().indexOf(r) * 100, height: 100 }) });
  const grip = Object.assign(its.row('Books').querySelector('.grip')!, { setPointerCapture: () => {} });
  await grip.happens('pointermove', { clientY: 450 });
  await grip.happens('pointerdown', { button: 2 });
  await grip.happens('pointermove', { clientY: 450 });
  await grip.happens('pointerup');
  assert.equal(its.names()[2], 'Books');
  await grip.happens('pointerdown', { button: 0 });
  assert.ok(its.row('Books').classList.contains('moving'));
  await grip.happens('pointermove', { clientY: 440 });
  assert.deepEqual(its.names().slice(2, 5), ['Garden', 'Books', 'Lists'], 'not past the middle of the next');
  await grip.happens('pointermove', { clientY: 990 });
  assert.deepEqual([its.names().slice(4), its.scrolled], [['Books', 'Archive', app.w.loose], [12]], 'the Archive and the loose notes stay last');
  await grip.happens('pointermove', { clientY: 10 });
  assert.deepEqual([its.names()[0], its.scrolled, sent.length], ['Books', [12, -12], 0]);
  await grip.happens('pointerup');
  await grip.happens('pointerup');
  await settled();
  assert.deepEqual(sent, [['order', { folders: ['Books', '/home', '/today', 'Garden', 'Lists'] }]]);
  assert.ok(!its.row('Books').classList.contains('moving'));
  await grip.happens('pointerdown', { button: 0 });
  await grip.happens('pointerup');
  await settled();
  assert.equal(sent.length, 1, 'let go where it was');
  await grip.happens('pointerdown', { button: 0 });
  await grip.happens('pointermove', { clientY: 990 });
  await grip.happens('pointercancel');
  await settled();
  assert.deepEqual(sent[1], ['order', { folders: ['/home', '/today', 'Garden', 'Lists', 'Books'] }]);
});

test('under them, what the order is and where it could be too', async () => {
  assert.equal(draw().places().children.length, 0, 'nothing chosen, and no colours for Obsidian');
  Object.assign(choices, { ordered: true, renames: [{ from: 'Garden', to: '01 Garden' }] });
  const its = draw();
  const texts = () => its.places().children.map((x) => x.textContent);
  assert.deepEqual(texts(), [app.w.orderHere, app.w.orderThere + app.w.orderByNames]);
  let asked = its.places().saying('button', app.w.orderThere).happens('click');
  assert.match(document.querySelector('#confirm-body')!.textContent, /Garden → 01 Garden/);
  (document.querySelector('#confirm-cancel') as any).onclick();
  await asked;
  assert.equal(sent.length, 0);
  asked = its.places().saying('button', app.w.orderThere).happens('click');
  (document.querySelector('#confirm-ok') as any).onclick();
  await asked;
  assert.deepEqual([sent, again, JSON.parse(kept.get('said')!).text], [[['number-divider', {}]], 1, app.w.orderDone]);
  const byNames = () => its.places().saying('button', app.w.orderByNames).happens('click');
  await byNames();
  assert.deepEqual([sent[1], again], [['order', { folders: null }], 2]);
  refuses = new Error('No.');
  await byNames();
  assert.deepEqual([again, toast()], [2, ['toast err: No.']]);
  // It's read again after another order.
  refuses = null;
  choices = { ...choices, renames: [] };
  await its.key('Garden', 'ArrowUp');
  await settled();
  assert.deepEqual(texts(), [app.w.orderSame, app.w.orderByNames]);
});

test("the sections' colours in Obsidian too", async () => {
  choices.colours = 'off';
  const its = draw();
  const box = () => its.places().querySelector('input')!;
  const says = () => its.places().querySelector('[role="status"]')!.textContent;
  assert.deepEqual([box().checked, says()], [false, app.w.coloursText]);
  box().checked = true;
  await box().happens('change');
  assert.deepEqual([sent, box().checked, says()], [[['obsidian-colours', { on: true }]], true, app.w.coloursWait]);
  refuses = new Error('No.');
  box().checked = false;
  await box().happens('change');
  assert.deepEqual([box().checked, box().disabled, says(), toast()], [true, false, app.w.coloursWait, ['toast err: No.']]);
});

// --- The rest of the page -------------------------------------------------------------------------------------

test('where the notes are read and what NotesBook opens in are kept, and followed at once', async () => {
  const its = draw();
  assert.deepEqual([its.pick(app.w.opens.notesIn).value, its.pick(app.w.opens.openIn).value, its.pick(app.w.theme).value, its.pick(app.w.language).value], ['notesbook', 'window', 'dark', 'en']);
  await choose(its.pick(app.w.opens.notesIn), 'obsidian');
  assert.deepEqual([sent, app.book.notesIn, did, toast()], [[['opens', { notesIn: 'obsidian' }]], 'obsidian', ['read in'], [`toast ok: ${app.w.opens.saved}`]]);
  await choose(its.pick(app.w.opens.openIn), 'browser');
  assert.deepEqual([sent[1], app.book.openIn, did.length, toast().length], [['opens', { openIn: 'browser' }], 'browser', 1, 1]);
  refuses = new Error('No.');
  await choose(its.pick(app.w.opens.notesIn), 'notesbook');
  assert.deepEqual([app.book.notesIn, did, toast()], ['obsidian', ['read in', 'again'], [`toast err: ${app.w.failed}`]]);
});

test('another language starts the page again', async () => {
  await choose(draw().pick(app.w.language), 'pt');
  assert.deepEqual([sent, again], [[['language', { language: 'pt' }]], 1]);
  refuses = new Error('No.');
  const its = draw();
  await choose(its.pick(app.w.language), 'pt');
  assert.deepEqual([again, its.pick(app.w.language).value, toast()], [1, 'en', ['toast err: No.']]);
});

test('what the page needs is read only when it is the one to show', async () => {
  const none = { removed: [], choices: null, home: null };
  assert.deepEqual(await readLook(false), none);
  const its = await readLook(true);
  assert.deepEqual([its.removed.length, its.choices.bare], [1, ['Garden']]);
  assert.equal(draw(its).box.querySelector('summary')!.textContent, app.w.inArchive(1));
  app.book.readOnly = true;
  assert.deepEqual(await readLook(true), none);
  app.book.readOnly = false;
  globalThis.fetch = (async () => new Response('{"error":"No."}', { status: 400 })) as typeof fetch;
  assert.deepEqual(await readLook(true), none);
});

test("the notebook's own address: a browser is remembered in a tab of its own, and all are forgotten only after asking", async () => {
  const opened: unknown[] = [];
  (globalThis as any).window ??= globalThis;
  (globalThis as any).window.open = (...a: unknown[]) => void opened.push(a);
  const address = 'http://notesbook.localhost';
  const ask = globalThis.fetch;
  globalThis.fetch = (async (url: string, o: any) => (refuses || !url.startsWith('/api/home/') ? ask(url, o) : new Response(JSON.stringify(url.endsWith('remember') ? { link: `${address}/notebook?t=x`, address } : { address: null })))) as typeof fetch;
  assert.equal(draw().box.querySelector('.its-address'), null, 'nothing where there is none');
  const its = draw({ home: { address: null } }).box.querySelector('.its-address')!;
  const button = (text: string) => its.all('button').find((b) => b.textContent === text);
  assert.equal(button(app.w.homeAt.forget), undefined);
  refuses = new Error('No.');
  await button(app.w.homeAt.remember)!.happens('click');
  assert.deepEqual([opened, toast()], [[], [`toast err: ${app.w.homeAt.failed}`]]);
  refuses = null;
  await button(app.w.homeAt.remember)!.happens('click');
  assert.deepEqual(opened, [[`${address}/notebook?t=x`, '_blank', 'noopener']]);
  assert.equal(its.querySelector('strong')!.textContent, address);
  const asked = button(app.w.homeAt.forget)!.happens('click');
  await settled();
  assert.ok(button(app.w.homeAt.forget), 'not before the answer');
  (document.querySelector('#confirm-ok') as any).onclick();
  await asked;
  assert.deepEqual([button(app.w.homeAt.forget), its.querySelector('strong')], [undefined, null]);
});
