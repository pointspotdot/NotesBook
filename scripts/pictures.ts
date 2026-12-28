// SPDX-License-Identifier: GPL-3.0-or-later
// pictures.ts
// Takes the pictures of the guides (docs/images) and of the wiki (docs/wiki/images) again, in English and Portuguese:
//
//   npm run pictures
//
// Then look at each one that changed before committing it. The phone app's pictures aren't taken here.
//
// Everything in them is made up (pictures/notes.ts), in a folder of its own in the temp folder: it never opens your
// vault, your settings or the example vault, and never asks the internet for anything. The browser is an invisible
// Chrome or Edge with an empty profile. The clock is always the same day, so a picture only changes with its screen.
// A picture whose page shows an email address or a folder of this PC isn't kept.

import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, promises as fs, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type Language, loadConfig } from '../src/config.ts';
import { callService } from '../src/control.ts';
import { saveLinearKey } from '../src/linear.ts';
import { issuesFolder } from '../src/linearNotes.ts';
import { chosenIn, makeVault } from '../src/newVault.ts';
import { connect, obsidianState } from '../src/obsidian.ts';
import { linearDir } from '../src/paths.ts';
import { startService } from '../src/service.ts';
import { runSetup, setupConfig } from '../src/setup.ts';
import { emptyState, saveState } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';
import { dailyNote, vaultFile } from '../src/vault/roles.ts';
import { localDate } from '../src/dates.ts';
import { madeUpGoogle, madeUpLinear, madeUpNotes, sayIn } from './pictures/notes.ts';

const repo = path.resolve(import.meta.dirname, '..');
const GUIDES = path.join(repo, 'docs/images');
const WIKI = path.join(repo, 'docs/wiki/images');
/** The wiki's pictures that the guides show too, in English, and the name they have there. */
const IN_GUIDES: Record<string, string> = { today: 'notebook', linear: 'linear', setup: 'setup' };
/** A Sunday at noon: the week's review is there, and the evening's event is still to come. */
const THE_DAY = new Date(2026, 11, 27, 12);
const SIZE = { width: 1264, height: 861 };
const TOO_LONG = 170_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor<T>(what: string, find: () => Promise<T | null | undefined | false>, ms = 25_000): Promise<T> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const found = await find().catch(() => null);
    if (found) return found;
    await sleep(150);
  }
  throw new Error(`Waited too long for ${what}`);
}

/** Each part and language in a process of its own, all at once: under two minutes. */
async function takeAll(): Promise<void> {
  const parts = ['notebook', 'setup'].flatMap((p) => ['en', 'pt'].map((language) => [p, language]));
  const codes = await Promise.all(parts.map((args) => new Promise<number>((done) => {
    const child = spawn(process.execPath, [import.meta.filename, ...args], { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
    child.on('error', () => done(1));
    child.on('exit', (code) => done(code ?? 1));
  })));
  if (codes.some(Boolean)) {
    console.error('\nNot every picture was taken: see above.');
    process.exitCode = 1;
  } else console.log('\nAll taken. Look at the ones that changed (git status) before committing them.');
}

async function takePart(which: string, language: Language): Promise<void> {
  const name = `${which} ${language}`;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-pictures-'));
  const browser = new Browser(dir, language);
  // Everything ends here, also what the service or the browser would keep running.
  const end = async (error?: unknown) => {
    clearTimeout(late);
    if (error) console.error(`${name}: ${(error as Error)?.stack ?? error}`);
    await browser.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => console.error(`${name}: could not delete ${dir}`));
    process.exit(error || browser.failed ? 1 : 0);
  };
  const late = setTimeout(() => void end('it took too long'), TOO_LONG);
  process.on('uncaughtException', end);
  process.on('unhandledRejection', end);
  onlyThisPc();
  setClock(THE_DAY.getTime() - Date.now());
  try {
    await (which === 'setup' ? setupPictures : notebookPictures)(browser, dir, language);
    await end();
  } catch (e) {
    await end(e);
  }
}

/** No request leaves this PC. */
function onlyThisPc(): void {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const { hostname } = new URL(input instanceof Request ? input.url : String(input));
    return hostname === '127.0.0.1' || hostname === 'localhost' ? real(input, init) : new Response('{}', { status: 404 });
  };
}

/** The clock moved by `shift` ms, here and in the browser. It goes on from there. */
const movedClock = (shift: number) => `{ const Real = Date; globalThis.Date = class extends Real {
  constructor(...a) { if (a.length) super(...a); else super(Real.now() + ${shift}); }
  static now() { return Real.now() + ${shift}; }
}; }`;
let clock = '';
function setClock(shift: number): void {
  clock = movedClock(shift);
  (0, eval)(clock);
}

/** An invisible browser, spoken to by its debugging port. */
class Browser {
  failed = false;
  readonly #profile: string;
  readonly #language: Language;
  #process: ChildProcess | null = null;
  #socket: WebSocket | null = null;
  #last = 0;
  readonly #waiting = new Map<number, { done(result: any): void; failed(e: Error): void }>();

  constructor(dir: string, language: Language) {
    this.#profile = path.join(dir, 'browser');
    this.#language = language;
  }

  async open(url: string): Promise<void> {
    const programs = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap((p) => [path.join(p!, 'Google/Chrome/Application/chrome.exe'), path.join(p!, 'Microsoft/Edge/Application/msedge.exe')]);
    const program = programs.find((p) => existsSync(p));
    if (!program) throw new Error('It needs Chrome or Edge, and found neither.');
    this.#process = spawn(program, [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${this.#profile}`, '--no-first-run', '--disable-background-networking',
      `--lang=${this.#language === 'pt' ? 'pt-PT' : 'en-GB'}`, 'about:blank',
    ], { stdio: 'ignore', windowsHide: true });
    // The browser says which port it took in this file.
    const port = await waitFor('the browser', async () => (await fs.readFile(path.join(this.#profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim());
    const page = await waitFor('its page', async () => ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as any[]).find((p) => p.type === 'page'));
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    this.#socket = socket;
    await new Promise((done, failed) => {
      socket.onopen = done;
      socket.onerror = () => failed(new Error('The browser did not answer'));
    });
    socket.onmessage = (m) => {
      const { id, result, error } = JSON.parse(String(m.data));
      const it = this.#waiting.get(id);
      this.#waiting.delete(id);
      if (error) it?.failed(new Error(error.message));
      else it?.done(result);
    };
    await this.#send('Page.enable');
    await this.#send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await this.#send('Page.addScriptToEvaluateOnNewDocument', { source: clock });
    await this.size();
    await this.#send('Page.navigate', { url });
  }

  #send(method: string, params: object = {}): Promise<any> {
    return new Promise((done, failed) => {
      this.#waiting.set(++this.#last, { done, failed });
      this.#socket!.send(JSON.stringify({ id: this.#last, method, params }));
    });
  }

  /** Runs this in the page, and gives what it gives. */
  async run(expression: string): Promise<any> {
    const r = await this.#send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`In the page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result?.value;
  }

  size(height = SIZE.height, width = SIZE.width): Promise<void> {
    return this.#send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }

  /** As tall as what is on it, up to `max`. */
  async fit(max: number): Promise<void> {
    const [over, height, width] = await this.run(`[Math.max(0, ...[...document.querySelectorAll('#screens, #page, main')].filter((e) => e.clientHeight).map((e) => e.scrollHeight - e.clientHeight)), innerHeight, innerWidth]`);
    if (over > 0) await this.size(Math.min(max, height + over), width);
    await sleep(400);
  }

  async go(hash: string, ms = 2000): Promise<void> {
    await this.run(`location.hash = ${JSON.stringify(hash)}; 1`);
    await sleep(ms);
    await this.run(`document.querySelector('#page')?.scrollTo(0, 0); document.querySelector('#screens')?.scrollTo(0, 0); scrollTo(0, 0); 1`);
  }

  async reload(): Promise<void> {
    await this.run('location.reload(); 1');
    await sleep(2500);
  }

  /** Clicks the last thing seen that is `selector` and whose words are like `words`. */
  async click(selector: string, words: RegExp): Promise<void> {
    const found = await this.run(`(() => {
      const it = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => e.offsetParent && ${words}.test(e.textContent.trim())).at(-1);
      it?.click();
      return Boolean(it);
    })()`);
    if (!found) throw new Error(`Nothing to click on: ${selector} ${words}`);
    await sleep(600);
  }

  /** Keeps the picture of what is on screen, unless something of this PC is in it. */
  async take(files: string[], look: 'light' | 'dark' = 'light'): Promise<void> {
    await this.run(`document.documentElement.dataset.theme = '${look}'; document.activeElement?.blur?.(); 1`);
    await sleep(450);
    const words: string = await this.run(`[document.body.innerText, ...[...document.querySelectorAll('input, textarea')].filter((i) => i.offsetParent).map((i) => i.value)].join('\\n')`);
    const own = privateIn(words);
    if (own) {
      this.failed = true;
      console.error(`Not kept, it shows "${own}": ${path.basename(files[0])}`);
      return;
    }
    const { data } = await this.#send('Page.captureScreenshot', { format: 'png' });
    for (const file of files) {
      await fs.writeFile(file, Buffer.from(data, 'base64'));
      console.log(path.relative(repo, file));
    }
  }

  async close(): Promise<void> {
    const it = this.#process;
    if (!it || it.exitCode !== null) return;
    const gone = new Promise((r) => it.once('exit', r));
    await Promise.race([this.#socket ? this.#send('Browser.close').catch(() => {}) : null, sleep(2000)]);
    if (it.exitCode === null) it.kill();
    await Promise.race([gone, sleep(3000)]);
  }
}

/** An email address or a person's folder that isn't one of the made-up ones. */
function privateIn(words: string): string | null {
  const emails = words.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
  const folders = words.match(/[A-Z]:[\\/]Users[\\/][^\\/\n]+/gi) ?? [];
  return emails.find((e) => !/@example\.(?:com|org)$/i.test(e)) ?? folders.find((f) => !/[\\/]you$/i.test(f)) ?? (words.toLowerCase().includes(os.homedir().toLowerCase()) ? os.homedir() : null);
}

const quiet = (name: string): any => ({ info() {}, warn: (m: string) => void (/answered 404/.test(m) || console.warn(`${name}: ${m}`)), error: (m: string) => console.error(`${name}: ${m}`) });
const wiki = (name: string, language: Language) => [path.join(WIKI, `${name}-${language}.png`), ...(language === 'en' && IN_GUIDES[name] ? [path.join(GUIDES, `${IN_GUIDES[name]}.png`)] : [])];

/** The first screens, up to the one that asks what goes in the notebook. */
async function setupPictures(browser: Browser, dir: string, language: Language): Promise<void> {
  const url = await new Promise<string>((ready) => {
    void runSetup({
      dir, configPath: path.join(dir, 'config.json'), docsDir: path.join(repo, 'docs'), background: false, log: quiet('setup'),
      env: { USERPROFILE: 'C:\\Users\\you', APPDATA: path.join(dir, 'none'), LOCALAPPDATA: path.join(dir, 'none') },
      openBrowser: () => {}, startTray() {}, started: (page: any) => ready(page.pageUrl()),
    } as any);
  });
  await browser.open(url);
  await waitFor('the setup page', () => browser.run(`!!document.querySelector('#page h1')`));
  await sleep(700);
  // The language's button goes to where the notes are kept, and that one to what goes in the notebook.
  if (language === 'pt') await browser.click('button, a, label', /Português/);
  else await browser.run(`document.querySelector('#page form').requestSubmit(); 1`);
  await sleep(900);
  await browser.run(`document.querySelector('#page form').requestSubmit(); 1`);
  await sleep(900);
  await browser.run(`[...document.querySelectorAll('#page input[type=checkbox]')].slice(0, 4).forEach((i) => i.checked || i.click()); document.querySelector('#page').scrollTo(0, 0); 1`);
  await browser.take(wiki('setup', language));
}

async function notebookPictures(browser: Browser, dir: string, language: Language): Promise<void> {
  const t = sayIn(language);
  const log = quiet(`notebook ${language}`);
  const configPath = path.join(dir, 'config.json');
  const google = madeUpGoogle(language);

  // --- A notebook as the setup makes it, with made-up notes ---
  const input = { language, vaultPath: path.join(dir, 'Notebook'), parts: ['projects', 'ideas', 'media', 'people', 'crafts', 'misc', 'health', 'recipes'], habits: ['read', 'water', 'steps', 'exercise'] };
  const made: any = setupConfig(input);
  if (!made.config) throw new Error(`Setup: ${JSON.stringify(made.errors)}`);
  const raw = {
    ...made.config, stateDir: dir, tray: false, notebook: true, apkFolder: 'C:\\Users\\you\\Documents\\NotesBook',
    oauth: { clientId: 'example-client-id.apps.googleusercontent.com', clientSecret: 'GOCSPX-example-not-a-secret' },
    accounts: [{ key: 'personal', taskSync: true, calendars: [{ id: 'primary', name: t('Personal', 'Pessoal'), notes: 'ignore' }] }],
    taskLists: google.lists.map(({ id, title }) => ({ key: id.toLowerCase(), account: 'personal', listId: id, note: title })),
    apps: [{ name: 'StoryGraph', type: 'books', url: 'https://books.example/me' }],
    notifications: { ...made.config.notifications, off: [], balloons: false, updateChecks: false },
  };
  const save = async (settings: object) => {
    await fs.writeFile(configPath, JSON.stringify(settings, null, 2));
    return loadConfig(configPath);
  };
  const config = await save(raw);
  await makeVault(config, chosenIn(input, language).chosen!);
  const { covers, reading, projects, media } = await madeUpNotes(config);

  // --- The program itself, with Google and Obsidian made up ---
  let signedIn = true;
  const obsidian = { running: async () => false, env: { APPDATA: path.join(dir, 'none') } };
  const state = emptyState();
  const io = new VaultIO(false, () => {});
  // First as it was last Sunday, so that there is a week to look back at.
  let now: Date | null = new Date(THE_DAY.getTime() - 7 * 86_400_000);
  const run = async (c: object, more: object, warnings: string[] = []) => {
    const report = {};
    await refresh({ config: c, google: google.api, state, io, log, now: now ?? new Date(), warnings, report, ...more } as any);
    return { warnings: [], needsSignIn: [], ...report };
  };
  const service = await startService({
    notebook: true, configPath, config, background: false, log,
    refresh: (c: object, warnings: string[]) => run(c, {}, warnings),
    signIn: async () => {}, exit() {}, startTray() {}, tokenInfo: async () => ({ signedIn }),
    page: {
      obsidian, hasObsidian: () => true,
      accounts: { check: async (_: unknown, key: string) => ({ key, state: signedIn ? 'ok' : 'signin', email: 'you@example.com' }), disconnect: async () => ({ revoked: false }) },
      google: { calendars: async () => [], taskLists: async () => [], upcoming: async () => [] },
    },
    fetch: async () => new Response('', { status: 404 }),
  } as any);
  if (!service) throw new Error('The service did not start');
  const refreshed = async () => {
    const done = service.refreshed();
    await callService(dir, 'POST', '/refresh');
    await done;
  };
  await service.refreshed();
  now = null;
  await refreshed();
  // Who an event and a task are with, as if written in the day.
  const dayFile = vaultFile(config.vaultPath, dailyNote(config.vault, localDate(new Date())));
  await fs.writeFile(dayFile, (await fs.readFile(dayFile, 'utf8')).replace(/ · (Book club|Clube de leitura)/, '$& @[[Mia]]').replace(/\] (Return the kite book|Devolver o livro dos papagaios)/, '$& @[[Theo]]'));
  await refreshed();
  await saveState(config.stateDir, state);
  const windowFile = path.join(dir, 'notebook.json');
  await fs.writeFile(windowFile, JSON.stringify({ ...JSON.parse(await fs.readFile(windowFile, 'utf8')), language }));

  await browser.open(service.pageUrl('/notebook') + '#/today');
  await waitFor('the notebook', () => browser.run(`document.querySelectorAll('#dividers a').length > 1`));
  await fs.mkdir(path.join(config.vaultPath, media, '_files'), { recursive: true });
  for (const [i, { file, title, colour }] of covers.entries()) {
    const url: string = await browser.run(`(${drawCover})(${JSON.stringify(title)}, ${JSON.stringify(colour)}, ${i})`);
    await fs.writeFile(path.join(config.vaultPath, file), Buffer.from(url.split(',')[1], 'base64'));
  }
  await browser.run(`localStorage.setItem('notesbook-os-theme', 'light'); 1`);
  await browser.reload();

  // --- The wiki's ---
  const inside = (folder: string) => `#/in/${encodeURIComponent(folder)}`;
  const note = (file: string) => `#/note/${encodeURIComponent(file)}`;
  await browser.go('#/today');
  await browser.take(wiki('today', language));
  await browser.take(wiki('today-dark', language), 'dark');
  await browser.go('#/home');
  await browser.take(wiki('home', language));
  await browser.go(await browser.run(`[...document.querySelectorAll('#dividers a')].find((a) => /Inbox/.test(a.textContent)).getAttribute('href')`));
  await browser.take(wiki('inbox', language));
  const reviews = config.vault.reviewsFolder;
  const week = readdirSync(path.join(config.vaultPath, reviews)).filter((f) => /W\d/.test(f)).sort().at(-1);
  if (!week) throw new Error('No review of the week was made');
  await browser.go(inside(reviews), 1500);
  await browser.go(note(`${reviews}/${week}`), 2500);
  await browser.take(wiki('week', language));
  await browser.go(inside(media));
  await browser.take(wiki('media', language));
  await browser.go(inside(projects));
  await browser.take(wiki('projects', language));
  await browser.click('button, a', /^(New note|Nova nota)$/);
  await browser.run(`(() => { const kind = document.querySelector('form.inline select'); kind.value = '+'; kind.dispatchEvent(new Event('change')); })()`);
  await sleep(600);
  await browser.take(wiki('types', language));
  await browser.go(note(reading), 2500);
  await browser.click('button, a', /^(Open book|Abrir (o )?livro)/);
  await sleep(3000);
  await browser.take(wiki('pdf', language));
  await browser.go('#/look', 2500);
  await browser.run(`[...document.querySelectorAll('#own-look h2, #own-look h3, #own-look summary, #screens h2, #screens h3')].find((h) => /^(Sections|Secções|Separadores)/.test(h.textContent.trim())).scrollIntoView(); 1`);
  await sleep(500);
  await browser.take(wiki('sections', language));

  // --- The guides' settings screens, in English ---
  if (language === 'en') {
    const guide = (name: string) => [path.join(GUIDES, `${name}.png`)];
    // Obsidian, all set: with its plugins, and the settings NotesBook itself writes.
    await fs.mkdir(path.join(dir, 'none/obsidian'), { recursive: true });
    await fs.writeFile(path.join(dir, 'none/obsidian/obsidian.json'), JSON.stringify({ vaults: { a: { path: config.vaultPath } } }));
    for (const p of (await obsidianState(config, obsidian as any)).plugins) {
      const folder = path.join(config.vaultPath, '.obsidian/plugins', p.id);
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(path.join(folder, 'manifest.json'), JSON.stringify({ id: p.id, name: p.name }));
    }
    const its = await obsidianState(config, obsidian as any);
    await connect(config, its.settings.map((s) => s.id), its.version, obsidian as any, path.join(dir, 'backups'));
    await fs.mkdir(path.join(config.vaultPath, config.vault.phone.folder), { recursive: true });
    await browser.reload();

    await browser.size(1000, 1280);
    await browser.go('#/vault', 3500);
    await browser.click('button', /^Fix all/);
    await sleep(900);
    await browser.run(`[...document.querySelectorAll('dialog[open] button')].at(-1)?.click(); 1`);
    await sleep(2500);
    await browser.go('#/habits', 800);
    await browser.go('#/vault', 3500);
    await browser.take(guide('vault-check'));

    const unfold = (words: RegExp) => browser.run(`[...document.querySelectorAll('details')].filter((d) => d.offsetParent && ${words}.test(d.textContent.trim())).at(-1).open = true`);
    await browser.go('#/habits');
    await unfold(/^Water/);
    await browser.fit(1800);
    await browser.take(guide('habits'));
    await browser.size(900, 1280);
    await browser.go('#/structure');
    await unfold(/^Daily notes/);
    await browser.fit(1400);
    await browser.take(guide('structure'));

    // The first steps, before signing in to Google, with a phone app to install.
    signedIn = false;
    await save({ ...raw, taskLists: [], accounts: [{ ...raw.accounts[0], calendars: [] }], notifications: { ...raw.notifications, updateChecks: true } });
    const updates = path.join(dir, 'updates.json');
    await fs.writeFile(updates, JSON.stringify({ checkedAt: new Date().toISOString(), format: 2, result: 'ok', latest: latest() }));
    await refreshed();
    await browser.reload();
    await browser.size(1000, 1280);
    await browser.go('#/welcome', 3500);
    await browser.fit(2000);
    await browser.take(guide('getting-started'));
    signedIn = true;
    await save(raw);
    await fs.rm(updates);
    await refreshed();
    await browser.size();
  }

  // --- Linear ---
  const linear = madeUpLinear(language);
  const folder = await issuesFolder(config.vaultPath);
  const withLinear = await save({ ...raw, vault: { ...raw.vault, linearFolder: folder } });
  if (path.resolve(linearDir(withLinear)) !== path.resolve(dir)) throw new Error("Linear's key would go to another folder");
  await saveLinearKey(`lin_api_${'EXAMPLE0'.repeat(5)}`, dir);
  await run(withLinear, { linear: linear.api });
  linear.finish();
  await run(withLinear, { linear: linear.api });
  await saveState(dir, state);
  await browser.go('#/today');
  await browser.reload();
  await browser.go(inside(folder), 2500);
  await browser.run(`document.querySelector('.show-as [value=columns]').click(); 1`);
  await sleep(900);
  await browser.take(wiki('linear', language));
}

/** The version in this folder, as if it was the last one released. */
function latest() {
  const { version } = JSON.parse(readFileSync(path.join(repo, 'package.json'), 'utf8'));
  const apkVersion = /versionName = "([^"]+)"/.exec(readFileSync(path.join(repo, 'android/app/build.gradle.kts'), 'utf8'))?.[1];
  const releases = 'https://github.com/pointspotdot/NotesBook/releases';
  return { version, notes: '', url: `${releases}/tag/v${version}`, apkUrl: `${releases}/download/v${version}/NotesBook-${apkVersion}.apk`, apkVersion };
}

/** Draws the cover of a made-up title. It runs in the page. */
const drawCover = `(title, colour, i) => {
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 450;
  const g = canvas.getContext('2d');
  g.fillStyle = colour;
  g.fillRect(0, 0, 300, 450);
  g.globalAlpha = 0.25;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(60 + (i * 53) % 200, 300 - (i * 31) % 90, 70 + (i * 17) % 60, 0, 7);
  g.fill();
  g.globalAlpha = 0.18;
  g.fillStyle = '#000';
  g.fillRect(0, 330, 300, 120);
  g.globalAlpha = 1;
  g.fillStyle = '#fff';
  g.font = 'bold 34px Georgia';
  let y = 70;
  let line = '';
  for (const word of title.split(' ')) {
    if (g.measureText(line + word).width > 240) {
      g.fillText(line, 28, y);
      y += 42;
      line = '';
    }
    line += word + ' ';
  }
  g.fillText(line, 28, y);
  return canvas.toDataURL('image/png');
}`;

const [part, said] = process.argv.slice(2);
if (part === undefined) await takeAll();
else if ((part === 'notebook' || part === 'setup') && (said === 'en' || said === 'pt')) await takePart(part, said);
else {
  console.error('Use: npm run pictures');
  process.exitCode = 1;
}
