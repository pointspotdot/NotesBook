// SPDX-License-Identifier: GPL-3.0-or-later
// note-lab.ts
// An experiment: one plain page that edits the example vault's notes while Obsidian and the service may be changing
// the same ones. It only ever opens the example vault made by `npm run dev:vault`; there is no option for another.
//
//   npm run dev:vault
//   node scripts/note-lab.ts
//
// Copies of what it replaces, and texts it couldn't save, are in the example's folder, in "note-lab-copies".

import { existsSync, promises as fs, readFileSync } from 'node:fs';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { NoteEditor, NoteError } from '../src/noteEditor.ts';
import { devDir } from '../src/paths.ts';
import { PageAccess, SESSION_COOKIE } from '../src/settings/access.ts';

const PORT = 4877;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const MAX_BODY = 20 * 1024 * 1024;
const vault = path.join(devDir(), 'Example vault');
if (!existsSync(vault)) {
  console.error('There is no example vault yet. Make it first: npm run dev:vault');
  process.exit(1);
}
const editor = new NoteEditor(vault, path.join(devDir(), 'note-lab-copies'));
const access = new PageAccess();
const own = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

const FILES: Record<string, [type: string, body: () => string]> = {
  '/': ['text/html', () => own('./note-lab/page.html')],
  '/page.js': ['text/javascript', () => own('./note-lab/page.js')],
  '/noteMerge.js': ['text/javascript', () => stripTypeScriptTypes(own('../src/noteMerge.ts'))],
};

async function notes(): Promise<string[]> {
  const all = await fs.readdir(vault, { recursive: true });
  return all
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.md') && !f.split('/').some((s) => s.startsWith('.')))
    .sort((a, b) => a.localeCompare(b));
}

async function body(req: http.IncomingMessage): Promise<any> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw new NoteError('This note is too big for the experiment.');
    parts.push(part);
  }
  const sent = JSON.parse(Buffer.concat(parts).toString('utf8'));
  for (const key of ['note', 'base', 'mine']) if (typeof sent?.[key] !== 'string') throw new NoteError(`${key} is missing.`);
  return sent;
}

async function answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', ORIGIN);
  const send = (status: number, type: string, text: string) => {
    res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
    res.end(text);
  };
  const json = (value: unknown, status = 200) => send(status, 'application/json', JSON.stringify(value));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  if (req.headers.host !== `127.0.0.1:${PORT}`) return send(403, 'text/plain', 'Wrong address.');
  const token = url.searchParams.get('token');
  if (token) {
    const session = access.redeem(token);
    if (session) {
      res.writeHead(303, { Location: '/', 'Set-Cookie': `${SESSION_COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/` });
      res.end();
      return;
    }
  }
  if (!access.check(req.headers.cookie)) return send(403, 'text/plain', 'This link was used already. Start note-lab again for a new one.');
  if (req.method === 'GET') {
    if (url.pathname === '/notes') return json(await notes());
    if (url.pathname === '/note') return json({ text: await editor.open(url.searchParams.get('note') ?? '') });
    const file = FILES[url.pathname];
    return file ? send(200, file[0], file[1]()) : send(404, 'text/plain', 'Not found.');
  }
  if (req.method !== 'POST' || req.headers.origin !== ORIGIN) return send(403, 'text/plain', 'Not allowed.');
  const { note, base, mine } = await body(req);
  if (url.pathname === '/sync') return json(await editor.sync(note, base, mine));
  if (url.pathname === '/put-back') return json({ made: await editor.putBack(note, mine) });
  send(404, 'text/plain', 'Not found.');
}

const server = http.createServer((req, res) => {
  answer(req, res).catch((e) => {
    if (!(e instanceof NoteError)) console.error(e);
    if (!res.headersSent) res.writeHead(e instanceof NoteError ? 422 : 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: e instanceof NoteError ? e.message : 'The note could not be saved. Your text is still here.' }));
  });
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`The example vault: ${vault}`);
  console.log(`Open within a minute: ${ORIGIN}/?token=${access.issueToken()}`);
});
