// SPDX-License-Identifier: GPL-3.0-or-later
// build-launcher.ts
// Compiles NotesBook.exe (installer/NotesBook.cs), what an installed NotesBook's shortcuts open, with the C# compiler
// of the .NET Framework, which is part of Windows. Used by build-installer.ts and by the tests.

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csc = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

/** Compiles it to `exe`, with NotesBook's icon and `version` in its properties. */
export async function buildLauncher(exe: string, version: string): Promise<void> {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"${version}" is not a version like 1.2.3.`);
  await fs.mkdir(path.dirname(exe), { recursive: true });
  const info = `${exe}.info.cs`;
  await fs.writeFile(info, [
    'using System.Reflection;',
    '[assembly: AssemblyTitle("NotesBook")]', // The name Windows shows, in Task Manager for one.
    '[assembly: AssemblyProduct("NotesBook")]',
    `[assembly: AssemblyVersion("${version}.0")]`,
    `[assembly: AssemblyInformationalVersion("${version}")]`,
  ].join('\n'));
  try {
    execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', '/warnaserror+', '/reference:System.Windows.Forms.dll', `/win32icon:${path.join(repo, 'assets', 'logo', 'notesbook.ico')}`, `/out:${exe}`, path.join(repo, 'installer', 'NotesBook.cs'), info], { stdio: 'pipe', encoding: 'utf8', windowsHide: true });
  } catch (e) {
    throw new Error(`NotesBook.exe could not be compiled: ${(e as { stdout?: string }).stdout || (e as Error).message}`);
  } finally {
    await fs.rm(info, { force: true });
  }
}
