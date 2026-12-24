// SPDX-License-Identifier: GPL-3.0-or-later
// Makes src/settings/static/vendor/codemirror.js, the text editor the notebook uses, from the npm packages below.
// Only needed to update it: change a version, run `node scripts/build-editor.ts`, and commit the file it writes.
// The packages are installed in a temporary folder, without running their scripts; nothing is added to the project.

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PACKAGES: Record<string, string> = {
  '@codemirror/commands': '6.11.2',
  '@codemirror/lang-markdown': '6.5.3',
  '@codemirror/language': '6.13.1',
  '@codemirror/state': '6.7.6',
  '@codemirror/view': '6.44.4',
  esbuild: '0.28.2',
};
/** What the page uses (noteeditor.js). */
const ENTRY = `
export { Annotation, Compartment, EditorSelection, EditorState, Transaction } from '@codemirror/state';
export { Decoration, EditorView, ViewPlugin, WidgetType, keymap } from '@codemirror/view';
export { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
export { ensureSyntaxTree, indentUnit, syntaxTree } from '@codemirror/language';
export { markdown, markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown';
`;

const out = path.join(import.meta.dirname, '..', 'src', 'settings', 'static', 'vendor', 'codemirror.js');
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-editor-'));
try {
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies: PACKAGES }));
  await fs.writeFile(path.join(dir, 'entry.js'), ENTRY);
  // npm is a .cmd on Windows, which needs a shell; nothing here comes from outside this file.
  execFileSync('npm install --ignore-scripts --no-audit --no-fund', { cwd: dir, shell: true, stdio: 'inherit' });
  const { build, stop } = await import(`file://${path.join(dir, 'node_modules', 'esbuild', 'lib', 'main.js').replaceAll('\\', '/')}`);
  const { metafile } = await build({
    absWorkingDir: dir, entryPoints: ['entry.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none', metafile: true, write: true, outfile: 'out.js',
  });
  await stop();
  const names = [...new Set(Object.keys(metafile.inputs).map((f) => /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1]).filter((n) => n !== undefined))].sort();
  const used = await Promise.all(names.map(async (n) => {
    const p = JSON.parse(await fs.readFile(path.join(dir, 'node_modules', n, 'package.json'), 'utf8'));
    if (p.license !== 'MIT') throw new Error(`${n} is ${p.license}, not MIT: check it before using it.`);
    return `${n} ${p.version}`;
  }));
  const head = `// CodeMirror 6 (https://codemirror.net), MIT licence, (c) Marijn Haverbeke and others: see THIRD-PARTY-NOTICES.\n// Made by scripts/build-editor.ts; don't edit. ${used.join(', ')}.\n`;
  await fs.copyFile(path.join(dir, 'node_modules', '@codemirror', 'view', 'LICENSE'), path.join(path.dirname(out), 'codemirror-LICENSE.txt'));
  await fs.writeFile(out, head + (await fs.readFile(path.join(dir, 'out.js'), 'utf8')));
  console.log(`${out}\n${used.join('\n')}`);
} finally {
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
