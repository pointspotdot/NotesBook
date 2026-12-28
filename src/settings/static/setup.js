// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook's first run (setup mode: no settings yet; see src/setup.ts): one question a page, in the notebook's look,
// with the dividers chosen showing on its edge. Plain JavaScript; what comes from files and folders is inserted as text,
// except the help page, which the service renders from docs/ and escapes.
'use strict';

const WORDS = {
  en: {
    title: 'Set up NotesBook', step: (n, of) => `Step ${n} of ${of}`, next: 'Next', back: 'Back', home: 'Home', today: 'Today', more: 'More',
    welcome: 'Your notebook', welcomeSays: 'Choose its language: for the window, the folders and the habits.',
    place: 'Where do your notes go?', placeSays: 'Your notes are plain files in a folder of yours. You can open the same folder in Obsidian too, if you use it. You don’t need it.',
    folder: 'Folder', yours: 'Notes you already have in Obsidian:', aNew: 'A new notebook',
    willMake: 'A new notebook: NotesBook makes this folder.', emptyThere: 'The folder is there, with no notes yet: the notebook starts in it.',
    hasNotes: (n) => `There ${n === 1 ? 'is 1 note' : `are ${n >= 1000 ? 'over 1000' : n} notes`} here. They stay as they are: your folders become the sections, and NotesBook asks before adding what it needs.`,
    what: 'What do you want in your notebook?', whatSays: 'Turn on only what you want: each one is a section, with a folder of its own. You can turn them on and off later, change their names and add others.',
    always: 'Home, Today and the journal are always there.', game: 'A game you play', gameSays: 'This section is kept by game: you can add others later.',
    uses: 'Which of these do you use?', usesSays: 'Each one is a folder in this section. None is fine too.',
    parts: {
      projects: 'What you are doing, with where you left off.', ideas: 'Loose sheets, to write down before you forget.', media: 'What you read, watch, play and listen to, on a shelf.',
      people: 'Who matters to you, birthdays, and when you were together.', health: 'Your month, workouts, appointments and medication.', crafts: 'Knitting, sewing and other things you make: projects, patterns and materials.', recipes: 'Dishes to cook, from a link or your own words, with the ingredients and the steps.',
      area: 'A group, a cause or an association: events, meetings and roles.', tabletop: 'Roleplaying games: campaigns, characters and sessions.', spirit: 'Practices and study, and what you draw, if you do: runes, tarot, oracle cards.', misc: 'For what has no other place.',
    },
    habits: 'What do you want to keep up each day?', habitsSays: 'They show on each day, for you to tick or fill in. None is fine too.',
    habit: { read: 'Did you read today?', water: 'How many litres you drank.', steps: 'How many steps you took. The phone app can fill it in.', exercise: 'Did you exercise today? The phone app can fill it in.' },
    ownHabit: 'Another one of yours', ownSays: 'Yours: done or not, each day.', add: 'Add',
    google: 'Do you use Google Calendar or Google Tasks?', googleSays: 'NotesBook can show your events and tasks on each day. You can leave it for later: everything else works without it.',
    later: 'Leave it for later', laterSays: 'You can connect it whenever you like, in Settings.', now: 'Connect it now', nowSays: 'It takes about ten minutes, once: you make a small Google project of your own, so nobody else’s server is involved.',
    googleSteps: [['In Google Cloud', ', create a project.'], 'Turn on the Google Calendar API and the Google Tasks API.', 'Set up the Google Auth Platform. Under Branding, fill in only the app name (NotesBook, say) and your own email, twice: as support and as contact. Leave the logo and the links empty. Under Audience, choose External, and add yourself under Test users.', 'Under Clients, create a client of type Desktop app, and download its JSON file.'],
    guide: 'The full steps, with what each screen looks like', noGuide: 'The help page is missing.', file: 'The client’s JSON file', fileSays: 'It stays on this computer.',
    paste: 'Or paste the client ID and secret', clientId: 'Client ID', clientSecret: 'Client secret', account: 'A short name for your Google account', accountSays: 'Letters, digits, - and _.',
    loaded: 'The file is good.', web: 'This is a Web application client: NotesBook needs one of type Desktop app.', notClient: 'This isn’t a Google client file: download it under Clients, in the Google Auth Platform.',
    noClient: 'Open the file you downloaded from Google, or leave Google for later.', finish: 'Make my notebook', making: 'Making your notebook…', done: 'Your notebook is ready', doneSays: 'It opens by itself in a window of its own, in a moment. You can close this page.',
    expired: 'This page has expired. Open NotesBook again from the Start menu.', stopped: 'It couldn’t be saved: is NotesBook still running?',
    errors: {},
  },
  pt: {
    title: 'Preparar o NotesBook', step: (n, of) => `Passo ${n} de ${of}`, next: 'Seguinte', back: 'Voltar', home: 'Início', today: 'Hoje', more: 'Mais',
    welcome: 'O teu caderno', welcomeSays: 'Escolhe a língua: para a janela, as pastas e os hábitos.',
    place: 'Onde ficam as tuas notas?', placeSays: 'As notas são ficheiros simples, numa pasta tua. Também podes abrir a mesma pasta no Obsidian, se o usares. Não precisas dele.',
    folder: 'Pasta', yours: 'Notas que já tens no Obsidian:', aNew: 'Um caderno novo',
    willMake: 'Um caderno novo: o NotesBook cria esta pasta.', emptyThere: 'A pasta já existe e ainda não tem notas: o caderno começa nela.',
    hasNotes: (n) => `Já há ${n === 1 ? '1 nota' : `${n >= 1000 ? 'mais de 1000' : n} notas`} aqui. Ficam como estão: as tuas pastas passam a ser os separadores, e o NotesBook pergunta antes de juntar o que lhe faz falta.`,
    what: 'O que queres no teu caderno?', whatSays: 'Liga só o que quiseres: cada um é um separador, com a sua pasta. Mais tarde podes ligá-los e desligá-los, mudar-lhes o nome e juntar outros.',
    always: 'O Início, o Hoje e o diário estão sempre lá.', game: 'Um jogo que jogues', gameSays: 'Este separador organiza-se por jogo: podes juntar outros depois.',
    uses: 'Quais destas usas?', usesSays: 'Cada uma é uma pasta neste separador. Nenhuma também está bem.',
    parts: {
      projects: 'O que andas a fazer, e onde paraste.', ideas: 'Folhas soltas, para escrever antes que te esqueças.', media: 'O que lês, vês, jogas e ouves, numa estante.',
      people: 'Quem é importante para ti, os aniversários, e quando estiveram juntos.', health: 'O teu mês, os treinos, as consultas e a medicação.', crafts: 'Tricô, costura e outras coisas que fazes: projetos, receitas e materiais.', recipes: 'Pratos para cozinhar, a partir de uma ligação ou escritos por ti, com os ingredientes e os passos.',
      area: 'Um grupo, uma causa ou uma associação: eventos, reuniões e papéis.', tabletop: 'Jogos de interpretação: campanhas, personagens e sessões.', spirit: 'Práticas e estudo, e o que tiras, se tirares: runas, tarot, oráculos.', misc: 'Para o que não tem outro sítio.',
    },
    habits: 'O que queres acompanhar todos os dias?', habitsSays: 'Aparecem em cada dia, para marcares ou preencheres. Também podes não ter nenhum.',
    habit: { read: 'Leste hoje?', water: 'Quantos litros bebeste.', steps: 'Quantos passos deste. A app do telemóvel pode preencher.', exercise: 'Fizeste exercício hoje? A app do telemóvel pode preencher.' },
    ownHabit: 'Outro teu', ownSays: 'Teu: feito ou não, em cada dia.', add: 'Juntar',
    google: 'Usas o Google Calendar ou o Google Tasks?', googleSays: 'O NotesBook pode mostrar os teus eventos e tarefas em cada dia. Podes deixar para depois: tudo o resto funciona sem isso.',
    later: 'Deixar para depois', laterSays: 'Podes ligar quando quiseres, nas Definições.', now: 'Ligar agora', nowSays: 'Demora uns dez minutos, uma só vez: crias um pequeno projeto teu na Google, e assim não há o servidor de mais ninguém no meio.',
    googleSteps: [['Na Google Cloud', ', cria um projeto.'], 'Liga a Google Calendar API e a Google Tasks API.', 'Prepara a Google Auth Platform. Em Branding, preenche só o nome da app (por exemplo, NotesBook) e o teu email, duas vezes: como apoio e como contacto. Deixa o logótipo e os links vazios. Em Audience, escolhe External, e junta-te em Test users.', 'Em Clients, cria um cliente do tipo Desktop app, e descarrega o ficheiro JSON.'],
    guide: 'Os passos todos, com o que se vê em cada ecrã', noGuide: 'Falta a página de ajuda.', file: 'O ficheiro JSON do cliente', fileSays: 'Fica neste computador.',
    paste: 'Ou cola o ID e o segredo do cliente', clientId: 'ID do cliente', clientSecret: 'Segredo do cliente', account: 'Um nome curto para a tua conta Google', accountSays: 'Letras sem acentos, algarismos, - e _.',
    loaded: 'O ficheiro está bom.', web: 'Este cliente é do tipo Web application: o NotesBook precisa de um do tipo Desktop app.', notClient: 'Isto não é um ficheiro de cliente da Google: descarrega-o em Clients, na Google Auth Platform.',
    noClient: 'Abre o ficheiro que descarregaste da Google, ou deixa o Google para depois.', finish: 'Criar o meu caderno', making: 'A criar o teu caderno…', done: 'O teu caderno está pronto', doneSays: 'Abre-se sozinho daqui a um momento, numa janela própria. Podes fechar esta página.',
    expired: 'Esta página já não serve. Abre o NotesBook outra vez no menu Iniciar.', stopped: 'Não deu para guardar: o NotesBook ainda está a correr?',
    errors: {
      'Choose a folder.': 'Escolhe uma pasta.',
      'Give the full path, starting with the drive, like C:\\Users\\you\\Documents\\NotesBook.': 'Escreve o caminho todo, a começar pela letra do disco, como C:\\Users\\tu\\Documents\\NotesBook.',
      "A drive's root can't be the vault: choose a folder.": 'As notas não podem ficar soltas no disco: escolhe uma pasta.',
      'That is a file, not a folder.': 'Isso é um ficheiro, não uma pasta.',
      'Write the name of a game you play, or leave the tabletop games out.': 'Escreve o nome de um jogo que jogues, ou desliga o separador RPG.',
      'Give each habit a name with letters.': 'Dá a cada hábito um nome com letras.',
      'The client ID ends with .apps.googleusercontent.com: load the client file from Google Cloud, or paste it.': 'O ID do cliente acaba em .apps.googleusercontent.com: abre o ficheiro da Google Cloud, ou cola-o.',
      'Paste the client secret too (it is in the client file).': 'Cola também o segredo do cliente (está no ficheiro).',
      'The key may only use letters, digits, - and _ (at most 40).': 'O nome curto só pode ter letras sem acentos, algarismos, - e _ (no máximo 40).',
    },
  },
};

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

const page = document.querySelector('#page');
let given = null;
let w = WORDS.en;
/** What was chosen so far: kept while going back and forth. */
const pick = { language: 'en', vaultPath: '', parts: new Set(), game: '', spirit: new Set(), habits: new Set(), ownHabits: [], google: false, clientId: '', clientSecret: '', account: 'personal' };
/** What is at the folder chosen. */
let there = null;
let at = 'language';

const isNew = () => !there?.notes;
/** Notes that are there already keep their folders and habits: nothing to choose about them here. */
const steps = () => ['language', 'place', ...(isNew() ? ['parts', 'habits'] : []), 'google'];
const said = (message) => w.errors[message] ?? message;

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  if (res.status === 403) throw new Error(w.expired);
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

/** The notebook's edge, with the dividers chosen so far. */
function drawDividers() {
  const tab = (cls, icon, text) => el('span', { class: `tab ${cls}` }, el('span', { class: 'icon', text: icon }), el('span', { class: 'label', text }));
  const journal = pick.language === 'pt' ? 'Diário' : 'Journal';
  // By name, as the notebook has them; the Settings are behind More there.
  const chosen = isNew() ? [['📅', journal], ...given.parts.filter((p) => pick.parts.has(p.id)).map((p) => [p.icon, p.name[pick.language]])] : [];
  chosen.sort((a, b) => a[1].localeCompare(b[1]));
  document.querySelector('#dividers').replaceChildren(tab('at-home', '🏠', w.home), tab('c0', '📖', w.today), ...chosen.map(([icon, name], i) => tab(`c${(i % 10) + 1}`, icon, name)),
    tab('more low', '⋯', w.more));
}

/** One step: its question, what it asks, and the way on and back. `on` runs before going on; it throws to stay. */
function show(title, says, body, { on, next = w.next } = {}) {
  const all = steps();
  const n = all.indexOf(at);
  const problem = el('p', { class: 'problem', role: 'alert', hidden: true });
  const go = el('button', { type: 'submit', class: 'button main', text: next });
  const h1 = el('h1', { tabindex: '-1', text: title });
  const form = el('form', { novalidate: true, on: { submit: async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true;
    problem.hidden = true;
    form.querySelectorAll('.wrong').forEach((i) => i.classList.remove('wrong'));
    try {
      await on?.();
      const now = steps();
      if (now[now.indexOf(at) + 1]) turn(now[now.indexOf(at) + 1]);
    } catch (err) {
      go.disabled = false;
      problem.textContent = err instanceof TypeError ? w.stopped : err.message;
      problem.hidden = false;
      const field = err.field && form.querySelector(`[data-field="${err.field}"]`);
      if (field) {
        field.closest('details')?.setAttribute('open', '');
        field.classList.add('wrong');
        field.focus();
      } else problem.scrollIntoView({ block: 'nearest' });
    }
  } } },
  el('p', { class: 'step', text: w.step(n + 1, all.length) }), h1, el('p', { class: 'soft', text: says }), body, problem,
  at === 'language' ? null : el('div', { class: 'foot' }, go, el('button', { type: 'button', class: 'button', text: w.back, on: { click: () => turn(all[n - 1]) } })));
  page.replaceChildren(form);
  page.scrollTop = 0;
  drawDividers();
  h1.focus();
}
const wrong = (message, field) => Object.assign(new Error(said(message)), { field });
const refuse = (errors) => {
  const e = errors?.[0];
  throw e ? wrong(e.message, e.field) : new Error(w.stopped);
};

const field = (label, input, hint) => {
  input.id = `f-${input.dataset.field}`;
  return el('div', { class: 'field' }, el('label', { for: input.id, text: label }), input, typeof hint === 'string' ? el('span', { class: 'soft small', text: hint }) : hint);
};
const typed = (key, attrs = {}) => el('input', { type: 'text', 'data-field': key, value: pick[key], autocomplete: 'off', spellcheck: 'false', on: { input: (e) => (pick[key] = e.target.value) }, ...attrs });
const choice = (attrs, icon, name, about, change) => el('label', { class: 'choice' }, el('input', { ...attrs, on: { change } }),
  icon ? el('span', { class: 'icon', 'aria-hidden': 'true', text: icon }) : null, el('span', {}, el('strong', { text: name }), about ? el('span', { class: 'about', text: about }) : null));

const PAGES = {
  language() {
    show(w.welcome, w.welcomeSays, el('div', { class: 'languages' }, [['en', 'English'], ['pt', 'Português']].map(([id, name]) =>
      el('button', { type: 'button', class: `button${id === pick.language ? ' main' : ''}`, lang: id, text: name, on: { click: () => {
        speak(id);
        turn('place');
      } } }))));
  },

  place() {
    const info = el('span', { class: 'soft small', role: 'status' });
    const input = typed('vaultPath');
    let timer;
    const look = async () => {
      const asked = pick.vaultPath;
      const { data } = await api('POST', '/api/setup/vault', { path: asked });
      if (asked !== pick.vaultPath) return;
      there = data;
      info.textContent = data.problem ? said(data.problem) : !isNew() ? w.hasNotes(data.notes) : data.exists ? w.emptyThere : w.willMake;
      drawDividers();
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => look().catch(() => {}), 300);
    };
    input.addEventListener('input', later);
    const choose = (p, name) => el('button', { type: 'button', class: 'button', text: name, on: { click: () => {
      input.value = pick.vaultPath = p;
      look().catch(() => {});
    } } });
    show(w.place, w.placeSays, [
      given.obsidianVaults.length ? el('div', { class: 'field' }, el('strong', { text: w.yours }), el('div', { class: 'places' }, given.obsidianVaults.map((p) => choose(p, p)), choose(given.vaultPath, w.aNew))) : null,
      field(w.folder, input, info),
    ], { on: async () => {
      clearTimeout(timer);
      await look();
      if (there.problem) throw wrong(there.problem, 'vaultPath');
    } });
    look().catch(() => {});
  },

  parts() {
    const game = el('div', { class: 'within' }, field(w.game, typed('game', { maxlength: '60' }), w.gameSays));
    game.hidden = !pick.parts.has('tabletop');
    const uses = el('fieldset', { class: 'within uses' }, el('legend', { text: w.uses }), given.spirit.map((s) => el('label', {},
      el('input', { type: 'checkbox', checked: pick.spirit.has(s.id), on: { change: (e) => pick.spirit[e.target.checked ? 'add' : 'delete'](s.id) } }), s.name[pick.language])), el('span', { class: 'soft small', text: w.usesSays }));
    uses.hidden = !pick.parts.has('spirit');
    show(w.what, w.whatSays, [
      el('p', { text: w.always }),
      el('div', { class: 'all' }, given.parts.flatMap((p) => [
        choice({ type: 'checkbox', checked: pick.parts.has(p.id) }, p.icon, p.name[pick.language], w.parts[p.id], (e) => {
          pick.parts[e.target.checked ? 'add' : 'delete'](p.id);
          if (p.id === 'tabletop') game.hidden = !e.target.checked;
          if (p.id === 'spirit') uses.hidden = !e.target.checked;
          drawDividers();
        }),
        p.id === 'tabletop' ? game : p.id === 'spirit' ? uses : null,
      ])),
    ], { on: () => {
      if (pick.parts.has('tabletop') && !pick.game.trim()) throw wrong('Write the name of a game you play, or leave the tabletop games out.', 'game');
    } });
  },

  habits() {
    const own = el('div', { class: 'all' });
    const another = el('input', { type: 'text', 'data-field': 'ownHabits', maxlength: '40', autocomplete: 'off' });
    const draw = () => own.replaceChildren(...pick.ownHabits.map((name) => choice({ type: 'checkbox', checked: true }, '', name, w.ownSays, () => {
      pick.ownHabits = pick.ownHabits.filter((n) => n !== name);
      draw();
      another.focus();
    })));
    const add = () => {
      const name = another.value.replace(/\s+/g, ' ').trim();
      if (!name) return;
      if (!/\p{L}/u.test(name)) throw wrong('Give each habit a name with letters.', 'ownHabits');
      if (!pick.ownHabits.includes(name)) pick.ownHabits.push(name);
      another.value = '';
      draw();
    };
    // Enter in the box adds the habit; what is still written there when going on is added too.
    another.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !another.value.trim() || !/\p{L}/u.test(another.value)) return;
      e.preventDefault();
      add();
    });
    draw();
    another.id = 'f-ownHabits';
    const box = el('div', { class: 'field' }, el('label', { for: another.id, text: w.ownHabit }), el('div', { class: 'add' }, another,
      el('button', { type: 'button', class: 'button', text: w.add, on: { click: () => {
        if (/\p{L}/u.test(another.value)) add();
        another.focus();
      } } })));
    show(w.habits, w.habitsSays, [
      el('div', { class: 'all' }, given.habits.map((h) => choice({ type: 'checkbox', checked: pick.habits.has(h.id) }, '', h.name[pick.language], w.habit[h.id], (e) => pick.habits[e.target.checked ? 'add' : 'delete'](h.id)))),
      own, box,
    ], { on: add });
  },

  google() {
    const info = el('span', { class: 'soft small', role: 'status', text: w.fileSays });
    const id = typed('clientId');
    const secret = typed('clientSecret', { type: 'password' });
    const file = el('input', { type: 'file', accept: '.json,application/json', 'data-field': 'clientFile', on: { change: async () => {
      if (!file.files[0]) return;
      try {
        const json = JSON.parse(await file.files[0].text());
        const c = json.installed ?? json.web;
        if (!c?.client_id || !c?.client_secret) throw new Error('not a client file');
        if (!json.installed) return void (info.textContent = w.web);
        id.value = pick.clientId = c.client_id;
        secret.value = pick.clientSecret = c.client_secret;
        info.textContent = `✓ ${w.loaded}`;
      } catch {
        info.textContent = w.notClient;
      }
    } } });
    const guide = el('div', { class: 'guide' });
    const [first, ...rest] = w.googleSteps;
    const now = el('div', { class: 'all' },
      el('ol', {}, el('li', {}, el('a', { href: 'https://console.cloud.google.com/', target: '_blank', rel: 'noopener', text: first[0] }), first[1]), rest.map((s) => el('li', { text: s }))),
      el('details', { on: { toggle: async () => {
        if (guide.childElementCount) return;
        const docs = await api('GET', `/api/help?language=${pick.language}`).then((r) => r.data, () => []);
        // Rendered and escaped by the service, from docs/google-setup.md.
        guide.innerHTML = docs.find((d) => d.name === 'google-setup')?.html ?? '';
        if (!guide.childElementCount) guide.textContent = w.noGuide;
        guide.querySelectorAll('a[href^="http"]').forEach((a) => Object.assign(a, { target: '_blank', rel: 'noopener' }));
      } } }, el('summary', { text: w.guide }), guide),
      field(w.file, file, info),
      el('details', {}, el('summary', { text: w.paste }), field(w.clientId, id), field(w.clientSecret, secret)),
      field(w.account, typed('account', { maxlength: '40' }), w.accountSays));
    now.hidden = !pick.google;
    const which = (google) => () => {
      pick.google = google;
      now.hidden = !google;
    };
    show(w.google, w.googleSays, [
      choice({ type: 'radio', name: 'google', checked: !pick.google }, '', w.later, w.laterSays, which(false)),
      choice({ type: 'radio', name: 'google', checked: pick.google }, '', w.now, w.nowSays, which(true)),
      now,
    ], { next: w.finish, on: save });
  },
};

async function save() {
  const body = { language: pick.language, vaultPath: pick.vaultPath, parts: [...pick.parts], game: pick.game, spirit: [...pick.spirit], habits: [...pick.habits], ownHabits: pick.ownHabits };
  if (there?.git) body.vaultSync = 'git';
  if (pick.google) {
    if (!pick.clientId.trim()) throw wrong(w.noClient, 'clientFile');
    Object.assign(body, { clientId: pick.clientId, clientSecret: pick.clientSecret, account: pick.account });
  }
  const go = page.querySelector('.foot .main');
  go.textContent = w.making;
  try {
    const r = await api('POST', '/api/setup/save', body);
    if (r.status !== 200) refuse(r.data.errors);
  } catch (e) {
    go.textContent = w.finish;
    throw e;
  }
  const h1 = el('h1', { tabindex: '-1', text: w.done });
  page.replaceChildren(h1, el('p', { class: 'soft', text: w.doneSays }));
  h1.focus();
}

function speak(language) {
  pick.language = language;
  w = WORDS[language];
  document.documentElement.lang = language;
  document.title = w.title;
}
function turn(to) {
  at = to;
  PAGES[to]();
}

(async () => {
  speak(/^pt\b/i.test(navigator.language) ? 'pt' : 'en');
  try {
    given = (await api('GET', '/api/setup')).data;
  } catch (e) {
    return page.replaceChildren(el('p', { class: 'problem', role: 'alert', text: e instanceof TypeError ? w.stopped : e.message }));
  }
  pick.vaultPath = given.obsidianVaults[0] ?? given.vaultPath;
  turn('language');
})();
