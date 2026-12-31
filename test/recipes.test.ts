// SPDX-License-Identifier: GPL-3.0-or-later
// The recipes: what a note says, amounts for more people, a new one from a link, and the shopping.
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { dividerPages, setPageKind } from '../src/notebook.ts';
import { readFilters } from '../src/notebookFilters.ts';
import { addRecipe, duration, filledIn, plainWords, readPage, readRecipes, recipeOn, shop, shoppingLists, webAddress } from '../src/notebookRecipes.ts';
import { chooseTemplate } from '../src/notebookTemplates.ts';
import { recipeTemplate } from '../src/recipeTemplate.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { recipeFacts, recipeIn, scaled, servesOf } from '../src/settings/static/page/recipes.js';

const x = JSON.parse(readFileSync(new URL('./fixtures/recipes.json', import.meta.url), 'utf8'));

test('amounts for more or fewer people', () => {
  for (const a of x.amounts) assert.equal(scaled(a.line, a.times, a.comma), a.is, `${a.line} × ${a.times}`);
  for (const [said, n] of x.serves) assert.equal(servesOf(said), n, said);
});

test("a recipe's properties, ingredients and steps, as they are in its note", () => {
  for (const n of x.notes) {
    assert.deepEqual(recipeFacts(n.text), n.facts);
    assert.deepEqual(recipeIn(n.text), n.is);
    assert.deepEqual(recipeIn(n.text.replaceAll('\n', '\r\n')), n.is, 'with Windows line ends');
  }
});

const page = (data: unknown, title = 'Soup | Some site') => `<html><head><title>${title}</title><script type="application/ld+json">{"@type":"Organization"}</script><script type='application/ld+json'>${JSON.stringify(data)}</script></head></html>`;
const SOUP = {
  '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, {
    '@type': ['Recipe', 'NewsArticle'], name: 'Carrot &amp; ginger soup', totalTime: 'PT1H5M', recipeYield: ['4', '4 servings'], recipeCategory: ['Soups'],
    image: [{ '@type': 'ImageObject', url: '/soup.jpg' }], recipeIngredient: ['200 g carrots', '&frac12; <b>onion</b>', ' '],
    recipeInstructions: [{ '@type': 'HowToSection', name: 'The soup', itemListElement: [{ '@type': 'HowToStep', text: 'Chop.' }, { '@type': 'HowToStep', name: 'Boil.' }] }, { '@type': 'HowToSection', name: 'To serve', itemListElement: ['Pour it.'] }],
  }],
};

test('the recipe a page has, in each way sites write it', () => {
  assert.deepEqual(recipeOn(page(SOUP), 'https://example.com/r/soup'), {
    name: 'Carrot & ginger soup', ingredients: ['200 g carrots', '½ onion'], steps: [{ head: 'The soup' }, { text: 'Chop.' }, { text: 'Boil.' }, { head: 'To serve' }, { text: 'Pour it.' }],
    time: '1 h 5 min', serves: '4 servings', image: 'https://example.com/soup.jpg', category: 'Soups',
  });
  const flat = recipeOn(page([{ '@type': 'http://schema.org/Recipe', name: 'Tea', recipeIngredient: 'water\ntea', recipeInstructions: '<p>1. Boil the water.</p><p>Wait.</p>', image: 'https://example.com/a.jpg' }]), 'https://example.com')!;
  assert.deepEqual([flat.ingredients, flat.steps, flat.image], [['water', 'tea'], [{ text: 'Boil the water.' }, { text: 'Wait.' }], 'https://example.com/a.jpg']);
  assert.equal(recipeOn('<script type="application/ld+json">{ not json</script>', 'https://example.com'), null);
  assert.equal(recipeOn(page({ '@type': 'Recipe', name: 'Only a name' }), 'https://example.com'), null);
  assert.deepEqual(['PT45M', 'PT0M', 'P0DT2H', 'soon', undefined].map(duration), ['45 min', undefined, '2 h', undefined, undefined]);
});

test('nothing from a site runs or links in Obsidian', () => {
  assert.equal(plainWords('a `= this.file` b'), "a '= this.file' b");
  assert.equal(plainWords('%%hidden%% [[Note]] ![[x.png]] ![a](b)'), '%hidden% [Note] [x.png] [a](b)');
  assert.equal(plainWords('&lt;iframe src="x"&gt;2 eggs\n\n---\n<% tp %>'), '2 eggs ---');
  assert.doesNotMatch(plainWords('<<b>script src=x'), /<\w/);
});

test('only pages on the web are read', async () => {
  for (const bad of ['http://localhost/x', 'http://127.0.0.1/x', 'https://192.168.0.1/x', 'http://[::1]/x', 'https://router.lan/x', 'file:///c:/x', 'https://me:pw@example.com/x', 'soup', null]) assert.equal(webAddress(bad), null, String(bad));
  assert.equal(webAddress('Look: https://example.com/soup#top')?.href, 'https://example.com/soup');
  assert.equal(webAddress('example.com/soup')?.href, 'https://example.com/soup');
  // A name that leads to this PC.
  assert.equal(await readPage(new URL('http://localhost:1/')), null);
});

let dir: string;
let vault: string;
let configPath: string;
const c = () => loadConfig(configPath);
const now = new Date(2026, 4, 3, 12);
const read = (file: string) => fs.readFile(path.join(vault, file), 'utf8');
const write = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, file)), { recursive: true });
  await fs.writeFile(path.join(vault, file), text);
};
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-recipes-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  await write('85 🍲 Recipes/Soups/Leek.md', '---\nstatus: to try\n---\n# Leek\n');
  await write('85 🍲 Recipes/Bread.md', '---\nstatus: made\nrating: 4\ntime: 3 h\ncover: https://example.com/bread.jpg\n---\n# Bread\n');
  await write('85 🍲 Recipes/Cake.md', '---\nstatus: favourite\ndish: dessert\nrating: 5\n---\n# Cake\n');
  await write('Tasks/Groceries.md', '# Groceries\n%% vault-sync:start tarefas %%\n- [ ] leeks\n- [x] 1 onion\n%% vault-sync:end tarefas %%\n');
  await fs.writeFile(configPath, JSON.stringify({
    vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', accounts: [{ key: 'personal', name: 'Personal' }], habits: [],
    taskLists: [{ key: 'groceries', account: 'personal', listId: 'abc123', note: 'Groceries' }], oauth: { clientId: 'abc123', clientSecret: 'GOCSPX-super-secret-value' },
  }));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));
const FOLDER = '85 🍲 Recipes';

test('the page: chosen by the folder’s name, the favourites first, then the ones to try', async () => {
  assert.equal((await dividerPages(c())).find((d) => d.folder === FOLDER)?.kind, 'recipes');
  const { groups } = await readRecipes(c(), FOLDER);
  assert.deepEqual(groups.map((g) => [g.name, g.items.map((i) => i.name)]), [['favourite', ['Cake']], ['to try', ['Leek']], ['made', ['Bread']]]);
  assert.deepEqual(groups[2].items[0], { note: `${FOLDER}/Bread.md`, name: 'Bread', status: 'made', time: '3 h', rating: 4, cover: { url: 'https://example.com/bread.jpg' } });
  assert.deepEqual((await readFilters(c(), FOLDER)).fields.map((f) => f.name), ['status', 'rating']);
});

test('a new one from a link fills in the note; the same link again makes no other', async () => {
  const web = async () => page(SOUP);
  const made = await addRecipe(c(), { folder: FOLDER, said: 'https://example.com/r/soup?utm_source=x' }, now, web);
  assert.deepEqual(made, { note: `${FOLDER}/Carrot & ginger soup.md`, read: true });
  assert.equal(await read(made.note), `---
status: to try
dish: soup
time: 1 h 5 min
serves: 4 servings
rating: ${''}
source: "https://example.com/r/soup?utm_source=x"
cover: "https://example.com/soup.jpg"
---
# Carrot & ginger soup

%% status: to try, made, favourite · dish: starter, main, side, soup, dessert, bread and cakes, drink %%

## Ingredients
- [ ] 200 g carrots
- [ ] ½ onion

## Steps
### The soup
1. Chop.
2. Boil.

### To serve
1. Pour it.

## Notes
%% What to change next time, swaps, what it goes well with. %%

## 📅 Days
\`\`\`dataview
TABLE WITHOUT ID file.link AS "Day"
FROM "Daily"
WHERE contains(cooking, this.file.link)
SORT file.day DESC
\`\`\`
`);
  assert.deepEqual(await addRecipe(c(), { folder: FOLDER, said: 'http://www.example.com/r/soup/' }, now, web), { note: made.note, there: true });
  assert.deepEqual(recipeIn(await read(made.note)).steps.length, 5);
});

test('a site that can’t be read leaves the link; a name alone makes the note', async () => {
  const made = await addRecipe(c(), { folder: FOLDER, said: 'https://example.com/recipes/apple-pie.html' }, now, async () => null);
  assert.deepEqual(made, { note: `${FOLDER}/Apple Pie.md`, read: false });
  assert.match(await read(made.note), /^source: "https:\/\/example\.com\/recipes\/apple-pie\.html"$/m);
  assert.equal((await addRecipe(c(), { folder: FOLDER, said: 'https://example.com/123' }, now, async () => '<title>Fig jam - Some site</title><p>x</p>')).note, `${FOLDER}/Fig jam.md`);
  assert.deepEqual(await addRecipe(c(), { folder: FOLDER, said: 'Rice pudding' }, now), { note: `${FOLDER}/Rice pudding.md` });
  await assert.rejects(addRecipe(c(), { folder: FOLDER, said: ' ' }, now), /Paste a link/);
  await assert.rejects(addRecipe(c(), { folder: FOLDER, said: 'http://192.168.0.1/admin' }, now), /address of a page/);
});

test("the person's own template is filled in, whatever it has", async () => {
  await write('Templates/Dish.md', '# {{title}}\n\nHello.\n');
  await fs.writeFile(configPath, JSON.stringify({ ...JSON.parse(await fs.readFile(configPath, 'utf8')), vault: { templatesFolder: 'Templates' } }));
  await chooseTemplate(c(), FOLDER, 'Templates/Dish.md');
  const made = await addRecipe(c(), { folder: FOLDER, said: 'https://example.com/soup' }, now, async () => page(SOUP));
  const text = await read(made.note);
  assert.match(text, /^---\nsource: "https:\/\/example\.com\/soup"\ntime: 1 h 5 min\n[^]*\n---\n# Carrot & ginger soup\n\nHello\.\n\n## Ingredients\n- \[ \] 200 g carrots/);
  assert.match(text, /## Steps\n### The soup\n1\. Chop\./);

  const pt = filledIn(recipeTemplate('pt').replaceAll('\n', '\r\n'), 'https://example.com/a', { ingredients: ['2 ovos'], steps: [{ text: 'Bater.' }], time: '10 min', category: 'Sobremesas' }, 'pt');
  assert.match(pt, /prato: sobremesa\r\ntempo: 10 min\r\n/);
  assert.match(pt, /## Ingredientes\r\n- \[ \] 2 ovos\r\n\r\n## Passos\r\n1\. Bater\.\r\n/);
  assert.doesNotMatch(pt, /[^\r]\n/);
});

test('what is missing goes to the list once, and the list is remembered', async () => {
  assert.deepEqual(await shoppingLists(c()), { lists: [{ key: 'groceries', name: 'Groceries' }], last: 'groceries' });
  const edit = async (note: string, to: (t: string) => string) => fs.writeFile(path.join(vault, note), to(await read(note)));
  assert.deepEqual(await shop(c(), { list: 'groceries', items: ['Leeks', '1 onion', '400 g  flour', '400 g flour'] }, edit), { added: 2, there: 1 });
  assert.match(await read('Tasks/Groceries.md'), /- \[ \] leeks\n- \[x\] 1 onion\n- \[ \] 1 onion\n- \[ \] 400 g flour\n%% vault-sync:end/);
  await assert.rejects(shop(c(), { list: 'other', items: ['x'] }, edit), /not synced/);
  await assert.rejects(shop(c(), { list: 'groceries', items: [] }, edit), /missing first/);
});

test('any section can have the page', async () => {
  await write('Food/Rice.md', '# Rice\n');
  await setPageKind(c(), 'Food', 'recipes');
  assert.deepEqual((await readRecipes(c(), 'Food')).groups.map((g) => [g.name, g.items.length]), [['', 1]]);
});
