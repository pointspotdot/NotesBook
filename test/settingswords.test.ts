// SPDX-License-Identifier: GPL-3.0-or-later
// The settings screens in Portuguese: every phrase has its translation, and the values stay as they are.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..', 'src');
const dir = path.join(root, 'settings', 'static', 'page');
const words = await import(`file://${path.join(dir, 'settingswords.js').replace(/\\/g, '/')}`);
const { PAGE, HTML, SERVICE } = words as Record<string, Record<string, string>>;
const core = await import(`file://${path.join(dir, 'core.js').replace(/\\/g, '/')}`);

/** The phrases marked tr`…` in a script, with {0}, {1}… where their values go. */
function phrases(src: string): string[] {
  /** From after a template's first `, its text and where it ends. */
  const template = (from: number): [string, number] => {
    let text = '';
    let n = 0;
    for (let i = from; i < src.length; i++) {
      if (src[i] === '\\') text += src[++i];
      else if (src[i] === '`') return [text, i];
      else if (src.startsWith('${', i)) {
        text += `{${n++}}`;
        i += 2;
        for (let deep = 1; ; i++) {
          if (src[i] === '`') i = template(i + 1)[1];
          else if (src[i] === "'") i = src.indexOf("'", i + 1);
          else if (src[i] === '{') deep++;
          else if (src[i] === '}' && --deep === 0) break;
        }
      } else text += src[i];
    }
    throw new Error('a template is not closed');
  };
  return [...src.matchAll(/\btr`/g)].map((m) => template(m.index + 3)[0]);
}
const values = (text: string) => new Set([...text.matchAll(/\{(\d)\*?\}/g)].map((m) => m[1]));

test('every phrase of the settings screens is in Portuguese, and no translation is left over', () => {
  const used = new Set<string>();
  for (const f of readdirSync(dir)) {
    const src = readFileSync(path.join(dir, f), 'utf8').replace(/^\s*(?:\/\/|\/?\*).*$/gm, '');
    for (const p of phrases(src)) used.add(p);
  }
  assert.ok(used.size > 300, `${used.size} phrases found`);
  assert.deepEqual([...used].filter((p) => !Object.hasOwn(PAGE, p)), []);
  assert.deepEqual(Object.keys(PAGE).filter((p) => !used.has(p)), []);
});

test('a translation has no value its phrase does not give', () => {
  for (const [en, pt] of [...Object.entries(PAGE), ...Object.entries(SERVICE)]) {
    for (const v of values(pt)) assert.ok(values(en).has(v), `${en} → ${pt}`);
  }
});

test("page.html's words are the ones translated", () => {
  const html = readFileSync(path.join(dir, '..', 'page.html'), 'utf8').replace(/\s+/g, ' ');
  assert.deepEqual(Object.keys(HTML).filter((t) => !html.includes(t)), []);
});

test("the service's messages are the ones translated", () => {
  const src = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts')).map((f) => readFileSync(path.join(root, f), 'utf8')).join('\n').replace(/\\(?!\\)/g, '');
  // These are put together from smaller pieces there.
  const pieced = /doesn't exist|in a row|whole number|inside the vault|^Not installed here|for over/;
  const gone = Object.keys(SERVICE).filter((en) => !pieced.test(en)).flatMap((en) => en.split(/\{\d\}/)).map((p) => p.trim()).filter((p) => p.length > 14 && !src.includes(p));
  assert.deepEqual(gone, []);
});

test('messages are said in Portuguese, with their values as they are', () => {
  assert.equal(core.tr`Remove "${'Tasks'}"?`, 'Remove "Tasks"?');
  assert.equal(core.said('Give the habit a name.'), 'Give the habit a name.');
  core.speak('pt-PT', words);
  assert.equal(core.tr`Remove "${'Tasks {0}'}"?`, 'Remover "Tasks {0}"?');
  assert.equal(core.said('Give the habit a name.'), 'Dá um nome ao hábito.');
  assert.equal(core.said('Home note "Home.md" exists'), 'Nota Home "Home.md" existe');
  assert.equal(core.said('Account "Tasks" needs to sign in'), 'A conta "Tasks" precisa de iniciar sessão');
  assert.equal(core.said('The folder "a/b" isn\'t in the vault yet: the weekly reviews are created in it.'), 'A pasta "a/b" ainda não está no vault: é nela que se criam as revisões semanais.');
  assert.equal(core.said('Something new.'), 'Something new.');
  assert.equal(core.said(undefined), undefined);
});
