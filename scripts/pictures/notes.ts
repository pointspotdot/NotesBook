// SPDX-License-Identifier: GPL-3.0-or-later
// notes.ts
// The made-up notebook of the pictures (scripts/pictures.ts): its notes, agenda, tasks and Linear issues, in English
// and Portuguese. Everything here is invented: never put in it a name, a title or a note from someone's own vault.

import { promises as fs, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Config, Language } from '../../src/config.ts';
import { addDays, localDate } from '../../src/dates.ts';
import { texts } from '../../src/i18n.ts';
import { detailKeys } from '../../src/mediaDetails.ts';
import { folderLabel } from '../../src/notebook.ts';

/** What is said in each language. */
export const sayIn = (language: Language) => (en: string, pt: string) => (language === 'pt' ? pt : en);

/** The covers' titles and colours; the browser draws them. */
export interface Cover {
  file: string;
  title: string;
  colour: string;
}

/** Fills a vault that makeVault just made. Gives the notes and folders the pictures are taken of. */
export async function madeUpNotes(config: Config) {
  const { language, vaultPath, vault: roles } = config;
  const pt = language === 'pt';
  const t = sayIn(language);
  const write = async (note: string, text: string | Buffer) => {
    const file = path.join(vaultPath, note);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  };
  const folderIn = (parent: string, name: RegExp) => readdirSync(path.join(vaultPath, parent)).find((f) => name.test(folderLabel(f).name))!;
  const projects = folderIn('', /^(Projects|Projetos)$/);
  const ideas = folderIn('', /^(Ideas|Ideias)$/);
  const people = folderIn('', /^(People|Pessoas)$/);
  const crafts = folderIn('', /^(Crafts|Trabalhos)/);
  const misc = folderIn('', /^(Misc|Diversos)/);
  const media = roles.mediaFolder;

  const now = new Date();
  const today = localDate(now);
  const day = (n: number) => addDays(today, n);

  // --- Media ---
  const keys = pt
    ? { type: 'tipo', status: 'estado', start: 'inicio', end: 'fim', rating: 'avaliacao' }
    : { type: 'type', status: 'status', start: 'start', end: 'end', rating: 'rating' };
  const kinds = { book: t('book', 'livro'), film: t('film', 'filme'), series: t('series', 'série'), game: t('game', 'jogo'), music: t('music', 'música') };
  const doing = { book: t('reading', 'a ler'), film: t('watching', 'a ver'), series: t('watching', 'a ver'), game: t('playing', 'a jogar'), music: t('listening', 'a ouvir') };
  const done = { book: t('read', 'lido'), film: t('watched', 'visto'), series: t('watched', 'visto'), game: t('played', 'jogado'), music: t('listened', 'ouvido') };
  const titles: { title: string; kind: keyof typeof kinds; at: 'now' | 'want' | 'done'; colour: string; stars?: number; by?: string }[] = [
    { title: t('The Tide House', 'A casa da maré'), kind: 'book', at: 'now', colour: '#2f5d62' },
    { title: t('Harbour Lights', 'Luzes do porto'), kind: 'series', at: 'now', colour: '#7a4069' },
    { title: t('Ember Valley', 'Vale das brasas'), kind: 'game', at: 'now', colour: '#a4502e' },
    { title: t('Low Lanterns', 'Lanternas baixas'), kind: 'music', at: 'now', colour: '#3b4371', by: 'Marta Vale' },
    { title: t('Salt Roads', 'Estradas de sal'), kind: 'book', at: 'want', colour: '#5c6b3c' },
    { title: t('Paper Moons', 'Luas de papel'), kind: 'film', at: 'want', colour: '#8a6d1d' },
    { title: t('A Map of Rain', 'Um mapa da chuva'), kind: 'book', at: 'want', colour: '#33658a' },
    { title: t('Night Trains', 'Comboios da noite'), kind: 'film', at: 'done', colour: '#2b2d42', stars: 4 },
    { title: t('The Quiet Orchard', 'O pomar sossegado'), kind: 'book', at: 'done', colour: '#4f772d', stars: 5 },
    { title: t('Small Weather', 'Tempo miúdo'), kind: 'book', at: 'done', colour: '#9c3848', stars: 3 },
  ];
  const covers: Cover[] = [];
  for (const [i, { title, kind, at, colour, stars, by }] of titles.entries()) {
    const status = at === 'want' ? t('want', 'quero') : at === 'now' ? doing[kind] : done[kind];
    await write(`${media}/${title}${by ? ` - ${by}` : ''}.md`, [
      '---', `${keys.type}: ${kinds[kind]}`, `${keys.status}: ${status}`, `${keys.start}: ${day(-12 - i)}`,
      ...(at === 'done' ? [`${keys.end}: ${day(-3 - i)}`, `${keys.rating}: ${stars}`] : []),
      ...(by ? [`${detailKeys(texts(language)).creator}: ${by}`] : []),
      `${detailKeys(texts(language)).cover}: "[[cover ${i}.png]]"`, '---', `# ${title}`, '',
    ].join('\n'));
    covers.push({ file: `${media}/_files/cover ${i}.png`, title, colour });
  }

  // --- Projects ---
  const leftOff = t('Where I left off', 'Onde parei');
  const updates = t('Updates', 'Atualizações');
  const step = t('Step', 'Passo');
  const remember = t('Remember', 'Lembrar');
  const going = t('in progress', 'em curso');
  const project = (title: string, kind: string, status: string, started: string, parts: string[]) =>
    write(`${projects}/${title}.md`, ['---', `category: ${kind}`, `status: ${status}`, `started: ${started}`, '---', `# ${title}`, '', ...parts, ''].join('\n'));
  await project(t('Shelf by the window', 'Estante da janela'), t('woodwork', 'marcenaria'), going, day(-20), [
    `## ${leftOff}`,
    `${step}: ${t('the boards are cut and sanded', 'as tábuas estão cortadas e lixadas')}`,
    `${remember}: ${t('two coats, and sand it in between', 'duas demãos, e lixar entre elas')}`,
    '', `## ${updates}`,
    `- ${day(-2)} · ${t('Sanded the last board', 'Lixei a última tábua')}`,
    `- ${day(-6)} · ${t('Cut the boards', 'Cortei as tábuas')}`,
    '', `## ${t('Notes', 'Notas')}`,
    `- [x] ${t('Measure the wall', 'Medir a parede')}`,
    `- [ ] ${t('Buy the varnish', 'Comprar o verniz')}`,
    `- [ ] ${t('Find the level', 'Encontrar o nível')}`,
  ]);
  await project(t('Italian course', 'Curso de italiano'), t('course', 'curso'), going, day(-40), [
    `## ${leftOff}`, `${step}: ${t('unit 6, the past tense', 'unidade 6, o passado')}`,
    '', `## ${updates}`, `- ${day(-1)} · ${t('Finished unit 5', 'Acabei a unidade 5')}`,
  ]);
  await project(t('Balcony garden', 'Horta da varanda'), t('garden', 'horta'), t('paused', 'em pausa'), day(-90), [
    `## ${leftOff}`, `${step}: ${t('wait for spring', 'esperar pela primavera')}`,
  ]);
  // One nobody has touched for a while.
  const kite = t('Kite', 'Papagaio de papel');
  await project(kite, t('craft', 'trabalho'), going, day(-90), [
    `## ${leftOff}`, `${step}: ${t('the frame is glued', 'a armação está colada')}`,
    '', `## ${updates}`, `- ${day(-60)} · ${t('Bought the paper', 'Comprei o papel')}`,
  ]);
  const longAgo = new Date(now.getTime() - 60 * 86_400_000);
  await fs.utimes(path.join(vaultPath, projects, `${kite}.md`), longAgo, longAgo);

  const scarf = t('Blue scarf', 'Cachecol azul');
  await write(`${crafts}/${folderIn(crafts, /^Proj/)}/${scarf}.md`, [
    '---', `craft: ${t('knitting', 'tricô')}`, `status: ${going}`, `started: ${day(-9)}`, '---', `# ${scarf}`, '',
    `## ${leftOff}`, `${t('Row', 'Carreira')}: 34`,
    `${remember}: ${t('switch to the darker yarn at row 40', 'mudar para o fio mais escuro na carreira 40')}`, '',
  ].join('\n'));

  // --- The other sections ---
  const page = (folder: string, title: string, text = '') => write(`${folder}/${title}.md`, `# ${title}\n${text && `\n${text}\n`}`);
  for (const [name, birthday, met] of [
    ['Mia', '03/02/1991', t('At the book club', 'No clube de leitura')],
    ['Theo', '18/01/1988', t('At school', 'Na escola')],
    ['Nora', '', t('A neighbour', 'Vizinha')],
  ]) {
    await write(`${people}/${name}.md`, `---\n${t('type: person', 'tipo: pessoa')}\nbirthday: ${birthday}\nhow_we_met: ${met}\n---\n# ${name}\n`);
  }
  await page(ideas, t('A story in a lighthouse', 'Uma história num farol'), t('Someone keeps the light on for a ship that never comes.', 'Alguém mantém a luz acesa por um barco que nunca chega.'));
  await page(ideas, t('Presents', 'Prendas'), `- ${t('Mia: the blue teapot', 'Mia: o bule azul')}\n- ${t('Theo: a pocket atlas', 'Theo: um atlas de bolso')}`);
  await page(misc, t('Curtains', 'Cortinas'), '140 × 210 cm');
  const club = t('70 🌳 Garden club', '70 🌳 Clube da horta');
  await page(`${club}/00 📥 Inbox`, t('Call the parish', 'Ligar à junta'));
  await page(`${club}/00 📥 Inbox`, t('Seeds for March', 'Sementes para março'));
  await page(`${club}/01 🗓️ ${t('Events', 'Eventos')}`, t('Seed swap', 'Troca de sementes'));
  await page(`${club}/02 💬 ${t('Meetings', 'Reuniões')}`, t('First meeting', 'Primeira reunião'));
  for (const title of [t('A name for the boat', 'Um nome para o barco'), t('Paint for the hall', 'Tinta para o corredor'), t('Book about moss', 'Livro sobre musgo')]) await page(roles.inboxFolder, title);

  // --- The days, from the template the notebook made ---
  const template = readFileSync(path.join(vaultPath, roles.dailyTemplate), 'utf8').replace(/\r\n/g, '\n');
  const habit = pt ? { read: 'ler', water: 'agua', steps: 'passos', exercise: 'exercicio' } : { read: 'read', water: 'water', steps: 'steps', exercise: 'exercise' };
  const wrote = [
    t('Rain all day. Read by the window until it was dark.', 'Choveu todo o dia. Li à janela até ser noite.'),
    t('A long walk by the river, and soup after.', 'Um passeio comprido junto ao rio, e sopa depois.'),
    t('Finished the last board. The room smells of wood.', 'Acabei a última tábua. A sala cheira a madeira.'),
  ];
  const wroteToday = [
    t('A slow morning, with the window open. Tea, then a walk to the river.', 'Uma manhã devagar, com a janela aberta. Chá, e depois um passeio até ao rio.'),
    '', t('Two things to remember:', 'Duas coisas para não esquecer:'), '',
    `- ${t('buy blue thread', 'comprar linha azul')}`, `- ${t('call about the class', 'ligar por causa da aula')}`,
  ].join('\n');
  for (let ago = 45; ago >= 0; ago--) {
    let text = template;
    const put = (key: string, value: string) => (text = text.replace(new RegExp(`^${key}:.*$`, 'm'), () => `${key}: ${value}`));
    const link = (key: string, title: string) => put(key, `\n  - "[[${title}]]"`);
    put(habit.read, String(ago % 6 !== 5));
    put(`${habit.water}_manual`, ago ? String(1.2 + ((ago * 7) % 5) / 5) : '0.9');
    put(`${habit.steps}_manual`, ago ? String(4200 + ((ago * 1370) % 5200)) : '6480');
    put(`${habit.exercise}_manual`, String(ago % 3 === 1));
    if (ago % 6 !== 5) link('reading', titles[0].title);
    if (ago % 5 === 2) link('watching', titles[1].title);
    if (ago === 0 || ago % 7 === 3) link('making', scarf);
    if (ago % 9 !== 4) text = `${text.trimEnd()}\n${ago ? wrote[ago % 3] : wroteToday}\n${ago % 8 === 1 ? `\n${t('With', 'Com')} [[Mia]].\n` : ''}`;
    await write(`${roles.dailyFolder}/${day(-ago)}.md`, text);
  }
  // The same day in other years.
  const before = [t('The first frost. We made far too many biscuits.', 'A primeira geada. Fizemos bolachas a mais.'), t('Snow on the hills, seen from the train.', 'Neve nos montes, vista do comboio.')];
  for (const [i, text] of before.entries()) await write(`${roles.dailyFolder}/${now.getFullYear() - 1 - i}${today.slice(4)}.md`, `${template.trimEnd()}\n${text}\n`);

  // --- A note about a PDF ---
  await write(`${projects}/Shelves.pdf`, manual());
  const reading = `${projects}/${t('What the book says', 'O que diz o livro')}.md`;
  await write(reading, [
    '---', 'source: "[[Shelves.pdf]]"', '---', `# ${t('What the book says', 'O que diz o livro')}`, '',
    t('The part about **shelves** is short and good. What I want to keep:', 'A parte das **estantes** é curta e boa. O que quero guardar:'), '',
    `- ${t('sand every edge, also the ones that do not show', 'lixar todas as arestas, também as que não se veem')}`,
    `- ${t('two *thin* coats, a day apart', 'duas demãos *finas*, com um dia entre elas')}`, '',
    `## ${t('Before Saturday', 'Antes de sábado')}`, '',
    `- [x] ${t('Mark the height', 'Marcar a altura')}`, `- [ ] ${t('Buy the brackets', 'Comprar os suportes')}`, '',
  ].join('\n'));
  return { covers, reading, projects, media };
}

/** A manual of three pages, as a PDF. */
function manual(): Buffer {
  const pages = [
    ['Shelves', '1. Measure the wall, and mark the height.', '2. Cut the boards, and sand every edge.', '3. Two thin coats of varnish.', '4. Leave a day between the coats.', '5. Fix the brackets to the wall first.'],
    ['Joints', 'Glue, then hold for an hour.'],
    ['Finish', 'Sand with a fine paper.'],
  ];
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R 4 0 R 5 0 R]/Count 3>>',
    ...pages.map((_, i) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 595]/Contents ${6 + i} 0 R/Resources<</Font<</F 9 0 R/G 10 0 R>>>>>>`),
    ...pages.map(([title, ...lines]) => {
      const text = `BT /F 26 Tf 44 520 Td (${title}) Tj /G 13 Tf ${lines.map((l) => `0 -34 Td (${l}) Tj`).join(' ')} ET`;
      return `<</Length ${text.length}>>stream\n${text}\nendstream`;
    }),
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>',
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let pdf = '%PDF-1.4\n';
  const at = objects.map((o, i) => {
    const start = pdf.length;
    pdf += `${i + 1} 0 obj${o}endobj\n`;
    return `${String(start).padStart(10, '0')} 00000 n \n`;
  });
  const table = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.join('')}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

/** Google, with a made-up day in it. Nothing is ever sent. */
export function madeUpGoogle(language: Language) {
  const t = sayIn(language);
  const now = new Date();
  const at = (hours: number, minutes = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  const task = (id: string, title: string, days?: number, status = 'needsAction') => ({ id, title, status, ...(days === undefined ? {} : { due: `${addDays(localDate(now), days)}T00:00:00.000Z` }) });
  const events = [
    { id: 'e1', title: t('Dentist', 'Dentista'), allDay: false, start: at(9, 30), end: at(10) },
    { id: 'e2', seriesId: 'club', title: t('Book club', 'Clube de leitura'), allDay: false, start: at(21), end: at(22, 30) },
  ];
  const lists: Record<string, { title: string; tasks: object[] }> = {
    L1: {
      title: t('Home', 'Casa'),
      tasks: [
        task('a', t('Renew the library card', 'Renovar o cartão da biblioteca'), -2),
        task('b', t('Buy batteries', 'Comprar pilhas'), 0),
        task('c', t('Return the kite book', 'Devolver o livro dos papagaios'), 0),
        task('d', `💊 ${t('Vitamins', 'Vitaminas')}`, 0, 'completed'),
        task('e', t('Tidy the balcony', 'Arrumar a varanda')),
      ],
    },
    L2: { title: t('Chess', 'Xadrez'), tasks: [task('f', t('Send the notes', 'Enviar a ata'), 1), task('g', t('Book the room', 'Marcar a sala'), 6)] },
  };
  return {
    lists: Object.entries(lists).map(([id, l]) => ({ id, title: l.title })),
    api: {
      events: async (_account: string, _calendar: string, from: Date, to: Date) => [0, 7, 14].flatMap((days) => events.filter((e) => !days || e.seriesId)
        .map((e) => ({ ...e, id: `${e.id}+${days}`, start: new Date(e.start.getTime() + days * 86_400_000), end: new Date(e.end.getTime() + days * 86_400_000) }))).filter((e) => e.start < to && e.end > from),
      taskLists: async () => Object.entries(lists).map(([id, l]) => ({ id, title: l.title })),
      tasks: async (_account: string, id: string) => structuredClone(lists[id].tasks),
      upcomingEvents: async () => [],
      getEvent: async () => null,
      series: async () => null,
      getTask: async () => null,
      setTaskStatus: async () => {},
    },
  };
}

/** Linear, with the issues of a made-up team. `finish()` ends one: the board only shows what it saw being worked on. */
export function madeUpLinear(language: Language) {
  const t = sayIn(language);
  const states = { backlog: ['Backlog', 'backlog'], todo: ['Todo', 'unstarted'], doing: ['In Progress', 'started'], done: ['Done', 'completed'] } as const;
  const day = (n: number) => addDays(localDate(new Date()), n);
  const issue = (no: number, title: string, state: keyof typeof states, who: string, priority: number, dueDate: string | null = null) => ({
    id: `i${no}`, identifier: `WEB-${no}`, title, url: `https://linear.app/example/issue/WEB-${no}`, dueDate, priority,
    stateName: states[state][0] as string, stateType: states[state][1] as string, assignee: who, teamId: 'T', teamKey: 'WEB',
    completedAt: null as string | null, canceledAt: null,
  });
  const issues = [
    issue(11, t('Pick a typeface', 'Escolher a letra'), 'backlog', 'Alex', 4),
    issue(18, t('Move the old news', 'Passar as notícias antigas'), 'backlog', 'Alex', 0),
    issue(12, t('Write the opening hours', 'Escrever o horário'), 'todo', 'Alex', 0, day(4)),
    issue(16, t('Answer the last comments', 'Responder aos últimos comentários'), 'todo', 'Mia', 2, day(19)),
    issue(13, t('Photos of the garden', 'Fotografias do jardim'), 'todo', 'Alex', 3),
    issue(14, t('Fix the menu on small screens', 'Corrigir o menu em ecrãs pequenos'), 'doing', 'Alex', 1, day(1)),
    issue(15, t('New home page', 'Nova página inicial'), 'doing', 'Alex', 2, day(12)),
    issue(17, t('Shorten the contact form', 'Encurtar o formulário de contacto'), 'doing', 'Alex', 0),
  ];
  return {
    finish: () => Object.assign(issues.at(-1)!, { stateName: 'Done', stateType: 'completed', completedAt: new Date().toISOString() }),
    api: {
      viewer: async () => ({ name: 'Alex', email: 'you@example.com', organization: 'Example' }),
      issues: async () => issues.filter((i) => i.assignee === 'Alex'),
      withOthers: async () => issues.filter((i) => i.assignee !== 'Alex'),
      byId: async (ids: string[]) => issues.filter((i) => ids.includes(i.id)),
      states: async () => Object.values(states).map(([name, type], position) => ({ id: `s${position}`, name, type, position })),
      people: async () => [],
      texts: async () => new Map(),
      me: async () => ({ id: 'me', teams: [{ id: 'T', key: 'WEB', name: 'Website' }] }),
      projects: async () => [],
      project: async () => [],
    },
  };
}
