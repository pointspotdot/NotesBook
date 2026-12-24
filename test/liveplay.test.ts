// SPDX-License-Identifier: GPL-3.0-or-later
// Liveplays: their notes made from the day's watching list or a shared link, and their next episodes added to them.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createCaptureNote } from '../src/capture.ts';
import type { Config } from '../src/config.ts';
import { texts } from '../src/i18n.ts';
import { createListedMedia } from '../src/listedMedia.ts';
import { addEpisode, readVideoTitle, systemAndName, systemsAndLiveplays, videoLink } from '../src/liveplay.ts';
import type { PageHttp } from '../src/mediaLink.ts';
import { liveplayTemplate } from '../src/settings/vaultRequirements.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const NOW = new Date(2026, 11, 21, 18, 0);
const TODAY = '2026-12-21';
let vault: string;
let config: Config;
const io = () => new VaultIO(false, () => {});
const logged: string[] = [];
const log = { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) } as any;
const file = (rel: string) => path.join(vault, ...rel.split('/'));
const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(file(rel)), { recursive: true });
  await fs.writeFile(file(rel), text);
};
const read = (rel: string) => fs.readFile(file(rel), 'utf8');
const exists = (rel: string) => fs.access(file(rel)).then(() => true, () => false);
/** YouTube as a fake: each video's title, and its description. */
const web = (videos: Record<string, { title: string; about?: string }>): PageHttp => async (url) => {
  const u = new URL(url);
  const v = videos[new URL(u.searchParams.get('url') ?? url).searchParams.get('v') ?? ''];
  const text = !v ? '' : u.pathname === '/oembed' ? JSON.stringify({ title: v.title, author_name: 'Dice Tower' }) : `<meta property="og:description" content="${v.about ?? ''}">`;
  return { ok: !!v, text: async () => text };
};
const share = (text: string, http: PageHttp = web({}), title?: string) => createCaptureNote(config, io(), { text, title }, NOW, http);
const NIGHT = 'RPG/Moonfall/Liveplays/The Long Night.md';

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-liveplay-'));
  config = {
    vaultPath: vault, language: 'en', tmdbKey: '',
    vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', templatesFolder: 'Templates', inboxFolder: 'Inbox', mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md' },
  } as unknown as Config;
  logged.length = 0;
  await write('RPG/Moonfall/Moonfall.md', '---\nsystem: Moonfall\n---\n# Moonfall\n');
  await write('RPG/Moonfall Zero/Moonfall Zero.md', '---\nsystem: "[[Moonfall Zero]]"\n---\n');
  // Not systems: a game of one, and a note without the property.
  await write('RPG/Moonfall/Solo/Solo.md', '---\nsystem: Moonfall\n---\n');
  await write('RPG/Ideas/Ideas.md', '# Ideas\n');
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

test('systems: notes named like their folder and their system property; "System - Name", either side first', async () => {
  const { systems } = await systemsAndLiveplays(config, io());
  assert.deepEqual(systems, [{ name: 'Moonfall Zero', folder: 'RPG/Moonfall Zero' }, { name: 'Moonfall', folder: 'RPG/Moonfall' }]);
  assert.equal(systemAndName('moonfall - The Long Night', systems)?.name, 'The Long Night');
  assert.equal(systemAndName('The Long Night – Moonfall Zero', systems)?.system.name, 'Moonfall Zero');
  assert.equal(systemAndName('Star Trek - Picard', systems), null);
  assert.equal(systemAndName('Moonfall', systems), null);
});

test('video links: one address for each, without what the share adds', () => {
  const watch = { url: 'https://www.youtube.com/watch?v=abc_1-2', video: true, youtube: true };
  for (const u of ['https://youtu.be/abc_1-2?si=xyz', 'https://m.youtube.com/watch?v=abc_1-2&t=60s&list=PL1', 'https://youtube.com/live/abc_1-2?feature=share']) assert.deepEqual(videoLink(u), watch);
  assert.deepEqual(videoLink('https://youtube.com/playlist?list=PL1&si=x'), { url: 'https://www.youtube.com/playlist?list=PL1', video: false, youtube: true });
  assert.deepEqual(videoLink('https://m.twitch.tv/videos/123?t=1h'), { url: 'https://www.twitch.tv/videos/123', video: true, youtube: false });
  for (const u of ['https://www.youtube.com/@someone', 'https://www.twitch.tv/someone', 'https://example.com/watch?v=1']) assert.equal(videoLink(u), null);
});

test("a video's title: the liveplay's name, the episode and its own title", () => {
  const cases: [string, object][] = [
    ['The Long Night | Episode 3 | The Tower', { name: 'The Long Night', episode: '3', title: 'The Tower' }],
    ['The Long Night Ep. 03 - The Tower (Moonfall Actual Play)', { name: 'The Long Night', episode: '3', title: 'The Tower' }],
    ['Moonfall Actual Play | The Long Night S2E4: The Tower', { name: 'The Long Night', episode: 'S2E4', title: 'The Tower' }],
    ['Episode 3 | The Long Night | Moonfall', { name: 'The Long Night', episode: '3' }],
    ['The Long Night (Episode 3) | Moonfall', { name: 'The Long Night', episode: '3' }],
    ['Moonfall | Episode 1 | The Tower', { name: '', episode: '1', title: 'The Tower' }],
    ['The Long Night | A Moonfall One-Shot', { name: 'The Long Night' }],
    ['The Long Night #12', { name: 'The Long Night', episode: '12' }],
    ['The Tower | The Long Night | Episode 3 | Livestream', { name: 'The Long Night', episode: '3', title: 'The Tower' }],
    ["Dice Tower's Moonfall TTRPG Actual Play - Season One - Episode One: 'The Inn'", { name: '', episode: '1', title: 'The Inn' }],
    ["Moonfall - It's Late! Actual Play", { name: "It's Late!" }],
  ];
  for (const [title, want] of cases) assert.deepEqual(readVideoTitle(title, 'Moonfall'), want, title);
});

test("the day's watching list: [[System - Name]] makes the liveplay, once; the empty note a click made goes", async () => {
  await write('Daily/2026-12-20.md', '---\nwatching: ["[[Moonfall - The Long Night]]"]\n---\n');
  await write('Inbox/Moonfall - The Long Night.md', '');
  const noWeb = async () => assert.fail('nothing to look up');
  const run = () => createListedMedia({ config, io: io(), log, now: NOW }, TODAY, noWeb as any);
  await run();
  const rel = 'RPG/Moonfall/Liveplays/Moonfall - The Long Night.md';
  const text = await read(rel);
  assert.match(text, /^type: liveplay$/m);
  assert.match(text, /^system: Moonfall$/m);
  assert.match(text, /^status: watching$/m);
  assert.match(text, /^start: 2026-12-20$/m, 'the day it was listed');
  assert.match(text, /^# Moonfall - The Long Night$/m);
  assert.ok(!(await exists('Inbox/Moonfall - The Long Night.md')));
  assert.ok(!(await exists('Media')));
  await write(rel, `${text}mine\n`);
  await run();
  assert.equal(await read(rel), `${text}mine\n`);
});

test('a shared video: the note with its link, channel and episode; the next ones added to it, each once', async () => {
  const http = web({
    a1: { title: 'The Long Night | Episode 1 | The Inn', about: 'A Moonfall actual play.' },
    a2: { title: 'The Long Night | Episode 2 | The [Tower]' },
  });
  assert.deepEqual(await share('https://youtu.be/a1?si=x', http), { rel: NIGHT, what: 'a liveplay' });
  const first = await read(NIGHT);
  assert.match(first, /^channel: Dice Tower$/m);
  assert.match(first, /^link: "https:\/\/www\.youtube\.com\/watch\?v=a1"$/m);
  assert.match(first, /^episode: 1$/m);
  assert.ok(first.includes('### Episode 1 · The Inn\n- Link: https://www.youtube.com/watch?v=a1\n- Watched on: 2026-12-21\n- Comments: \n\n## What I thought'), first);

  await write(NIGHT, first.replace('- Comments: ', '- Comments: loved it'));
  // The second doesn't name the system: its name is enough.
  assert.deepEqual(await share('https://www.youtube.com/watch?v=a2', http), { rel: NIGHT, what: 'the liveplay there already' });
  const second = await read(NIGHT);
  assert.ok(second.includes('- Comments: loved it\n\n### Episode 2 · The Tower\n- Link: https://www.youtube.com/watch?v=a2\n'), second);
  assert.match(second, /^episode: 2$/m);
  assert.ok(second.indexOf('### Episode 2') < second.indexOf('## What I thought'));
  await share('https://youtu.be/a1', web({}));
  await share('https://youtu.be/a2', web({}));
  assert.equal(await read(NIGHT), second, 'there already: nothing added, and nothing looked up');
});

test("an address in the day's watching list: the note with its link, and the list links it; others stay", async () => {
  const daily = 'Daily/2026-12-20.md';
  await write(daily, '---\nwatching:\n  - https://youtu.be/w1?si=x\n  - "[[Moonfall - Embers]]"\n  - https://youtu.be/w2\n  - Moonfall - By Hand https://example.com/v/2\nmood: 3\n---\nmine\n');
  let asked = 0;
  const pages = web({ w1: { title: 'The Long Night | Episode 2', about: 'A Moonfall game.' }, w2: { title: 'A song' } });
  const run = () => createListedMedia({ config, io: io(), log, now: NOW }, TODAY, (async () => assert.fail('no media to look up')) as any, (...a) => (asked++, pages(...a)));
  await run();
  assert.equal(await read(daily), '---\nwatching:\n  - "[[The Long Night]]"\n  - "[[Moonfall - Embers]]"\n  - "https://youtu.be/w2"\n  - "[[By Hand]]"\nmood: 3\n---\nmine\n');
  const text = await read(NIGHT);
  assert.match(text, /^link: "https:\/\/www\.youtube\.com\/watch\?v=w1"$/m);
  assert.match(text, /^start: "2026-12-20"$/m);
  assert.ok(text.includes('- Watched on: 2026-12-20'));
  assert.ok(text.includes('# The Long Night\n\n`= choice(this.link, elink(this.link, "▶ Watch"), "")`\n'), text);
  const before = asked;
  await run();
  assert.equal(asked, before, 'the other video is not looked at again at each refresh');
  // Made from its name alone, it has no link: the first video shared gives it.
  await share('https://youtu.be/w3', web({ w3: { title: 'Embers | Moonfall | Episode 1' } }));
  assert.match(await read('RPG/Moonfall/Liveplays/Moonfall - Embers.md'), /^link: "https:\/\/www\.youtube\.com\/watch\?v=w3"$/m);
});

test('other videos stay in the inbox: no system or several, a lesson, a recap, a page out of reach', async () => {
  const http = web({ b1: { title: 'Some Show | Episode 1' }, b2: { title: 'Moonfall: how to run session 0' }, b3: { title: 'Is Moonfall any good?', about: 'For your next campaign' },
    b4: { title: 'The Long Night (Moonfall) Episode 1 recap' }, b5: { title: 'The Long Night | Episode 1', about: 'We also play Moonfall and Lanterns.' } });
  await write('RPG/Lanterns/Lanterns.md', '---\nsystem: Lanterns\n---\n');
  for (const id of ['b1', 'b2', 'b3', 'b4', 'b5', 'gone']) assert.equal((await share(`https://youtu.be/${id}`, http))?.what, 'an inbox note', id);
  assert.ok(!(await exists('RPG/Moonfall/Liveplays')));
});

test("a title written by hand names it, on any site; only the system's name in a video's title: the channel's too", async () => {
  assert.equal((await share('https://example.com/v/1', web({}), 'Moonfall - The Long Night'))?.rel, NIGHT);
  assert.match(await read(NIGHT), /^- Link: https:\/\/example\.com\/v\/1$/m);
  const made = await share('https://youtu.be/c1', web({ c1: { title: 'Moonfall | Episode 1 | The Inn' } }));
  assert.equal(made?.rel, 'RPG/Moonfall/Liveplays/Moonfall - Dice Tower.md');
  const list = await share('https://youtube.com/playlist?list=PL9', async (u) => ({ ok: u.includes('oembed'), text: async () => JSON.stringify({ title: 'Moonfall Campaign: Embers', author_name: 'Dice Tower' }) }));
  const text = await read(list!.rel);
  assert.equal(list!.rel, 'RPG/Moonfall/Liveplays/Embers.md');
  assert.match(text, /^link: "https:\/\/www\.youtube\.com\/playlist\?list=PL9"$/m);
  assert.match(text, /^### Episode 1\n- Link: $/m, 'a playlist is no episode');
});

test("adding an episode: Portuguese, CRLF, a note without the heading; never back to an earlier one", () => {
  const e = { url: 'https://x.test/3', episode: '3', date: TODAY };
  const pt = addEpisode(liveplayTemplate(texts('pt')).replace(/\n/g, '\r\n'), e, 'pt');
  assert.ok(pt.includes('### Episódio 3\r\n- Link: https://x.test/3\r\n- Visto em: 2026-12-21\r\n- Comentários: \r\n'), pt);
  assert.ok(!/[^\r]\n/.test(pt));
  assert.match(addEpisode(pt, { ...e, episode: '2' }, 'pt'), /^episode: 3\r$/m);
  assert.ok(addEpisode('# Mine\nwords', e, 'en').endsWith('# Mine\nwords\n\n## Episodes\n\n### Episode 3\n- Link: https://x.test/3\n- Watched on: 2026-12-21\n- Comments: \n'));
});
