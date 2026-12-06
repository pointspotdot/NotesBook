// SPDX-License-Identifier: GPL-3.0-or-later
// update.ts
// The updater (see src/updater.ts). The service starts it from the copy of the program in <folder>.previous, hidden:
//
//   node.exe update.ts --setup <NotesBook-Setup-x.exe> --app <program folder> --previous <copy> --state <state folder> --from <version> --to <version>
//
// Its log: update.log in the state folder.

import { execFile, spawn } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { callService, type ServiceStatus } from '../src/control.ts';
import { lockHolder, processExists } from '../src/lock.ts';
import { resultPath, runUpdate } from '../src/updater.ts';

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0 || !args[i + 1]) throw new Error(`--${name} is missing`);
  return args[i + 1];
};
const [setup, appDir, previous, stateDir, from, to] = ['setup', 'app', 'previous', 'state', 'from', 'to'].map(arg);
const logFile = path.join(stateDir, 'update.log');
const log = (m: string) => appendFileSync(logFile, `${new Date().toISOString()} ${m}\n`);
const run = (file: string, argv: string[]) =>
  new Promise<number>((resolve) => execFile(file, argv, { windowsHide: true, timeout: 300_000 }, (e) => resolve(e ? (typeof e.code === 'number' ? e.code : 1) : 0)));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

await runUpdate({ setup, appDir, previous, from, to }, {
  runSetup: (exe) => run(exe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', `/LOG=${path.join(stateDir, 'update-setup.log')}`]),
  async serviceVersion() {
    const s = await callService<ServiceStatus>(stateDir, 'GET', '/status');
    return s ? (s.version ?? 'unknown') : null;
  },
  async stopService() {
    await callService(stateDir, 'POST', '/quit');
    for (let i = 0; i < 20; i++) {
      const pid = await lockHolder(stateDir);
      if (!pid || !processExists(pid)) return;
      if (i === 15) await run('taskkill', ['/PID', String(pid), '/F']);
      await sleep(500);
    }
  },
  async mirror(src, dest) {
    // robocopy: exit codes below 8 mean success.
    const code = await run('robocopy', [src, dest, '/MIR', '/R:3', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS']);
    if (code >= 8) throw new Error(`robocopy ended with code ${code}`);
  },
  async startService() {
    const node = path.join(appDir, 'node', 'node.exe');
    if (!existsSync(node)) throw new Error(`${node} is missing`);
    spawn(node, [path.join(appDir, 'scripts', 'startup.ts'), 'start'], { cwd: appDir, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  },
  writeResult: (r) => fs.writeFile(resultPath(stateDir), JSON.stringify(r, null, 1) + '\n'),
  log,
  sleep,
  now: () => new Date(),
}).catch((e) => log(`Unexpected error: ${(e as Error).stack ?? e}`));
