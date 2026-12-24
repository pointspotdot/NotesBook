// SPDX-License-Identifier: GPL-3.0-or-later
// A simple oracle, for playing a tabletop game alone with real dice: it answers yes or no in the game master's place,
// gives words to start from, and turns a scene around. A note like any other, to be changed at will.

import type { Config } from './config.ts';

/** The answers to a question, from worst to best, with the d20 each one begins at: [unlikely, uncertain, likely]. */
export const ANSWERS: { from: [number, number, number]; en: [string, string]; pt: [string, string] }[] = [
  { from: [1, 1, 1], en: ['No, and…', 'something makes it worse'], pt: ['Não, e…', 'alguma coisa piora'] },
  { from: [4, 3, 2], en: ['No', ''], pt: ['Não', ''] },
  { from: [13, 9, 5], en: ['No, but…', 'you get something out of it'], pt: ['Não, mas…', 'ganhas alguma coisa com isso'] },
  { from: [15, 11, 7], en: ['Yes, but…', 'there is a cost or a catch'], pt: ['Sim, mas…', 'há um custo ou um senão'] },
  { from: [17, 13, 9], en: ['Yes', ''], pt: ['Sim', ''] },
  { from: [20, 19, 18], en: ['Yes, and…', 'it goes better than you asked'], pt: ['Sim, e…', 'corre melhor do que perguntaste'] },
];

/** Twenty actions and twenty themes: one of each makes a prompt. */
export const WORDS = {
  en: {
    actions: ['Hide', 'Reveal', 'Follow', 'Break', 'Protect', 'Steal', 'Return', 'Promise', 'Wait for', 'Betray', 'Repair', 'Refuse', 'Search for', 'Trade', 'Warn about', 'Forget', 'Gather', 'Escape from', 'Imitate', 'Give up'],
    themes: ['A secret', 'An old friend', 'A debt', 'The weather', 'A locked place', 'A letter', 'Someone powerful', 'A mistake', 'Food or shelter', 'A rumour', 'A family', 'Something broken', 'A journey', 'A rival', 'A name', 'The dead', 'A celebration', 'A creature', 'A rule', 'Hope'],
  },
  pt: {
    actions: ['Esconder', 'Revelar', 'Seguir', 'Partir', 'Proteger', 'Roubar', 'Devolver', 'Prometer', 'Esperar por', 'Trair', 'Reparar', 'Recusar', 'Procurar', 'Trocar', 'Avisar sobre', 'Esquecer', 'Juntar', 'Fugir de', 'Imitar', 'Desistir de'],
    themes: ['Um segredo', 'Uma velha amizade', 'Uma dívida', 'O tempo que faz', 'Um lugar fechado', 'Uma carta', 'Alguém com poder', 'Um erro', 'Comida ou abrigo', 'Um boato', 'Uma família', 'Uma coisa partida', 'Uma viagem', 'Uma rivalidade', 'Um nome', 'Quem já morreu', 'Uma festa', 'Uma criatura', 'Uma regra', 'Esperança'],
  },
};

/** What happens when a scene stands still: one for each side of a d12. */
export const TWISTS = {
  en: [
    'Someone arrives, and not alone', 'Something you counted on is missing', 'An earlier choice comes back', 'Two people want the same thing', 'The way out closes', 'Someone tells the truth at a bad moment',
    'A sound, a smell or a light that should not be here', 'Help comes, and it wants something', 'What you were looking for is somewhere else', 'Time runs out sooner than you thought', 'Someone is not who they said', 'It goes quiet: take a breath, and ask what you feel',
  ],
  pt: [
    'Chega alguém, e não vem só', 'Falta uma coisa com que contavas', 'Uma escolha de antes volta', 'Duas pessoas querem a mesma coisa', 'A saída fecha-se', 'Alguém diz a verdade em má altura',
    'Um som, um cheiro ou uma luz que não devia estar aqui', 'Chega ajuda, e quer alguma coisa em troca', 'O que procuravas está noutro sítio', 'O tempo acaba mais cedo do que pensavas', 'Alguém não é quem disse ser', 'Fica tudo calmo: respira, e pergunta o que sentes',
  ],
};

/** The oracle's note. */
export function oracleNote(name: string, language: Config['language']): string {
  const pt = language === 'pt';
  const say = (en: string, inPt: string) => (pt ? inPt : en);
  const range = (column: 0 | 1 | 2, i: number) => {
    const from = ANSWERS[i].from[column];
    const to = (ANSWERS[i + 1]?.from[column] ?? 21) - 1;
    return from === to ? String(from) : `${from}–${to}`;
  };
  const w = WORDS[pt ? 'pt' : 'en'];
  return [
    '---', 'type: oracle', '---', `# ${name}`, '',
    say('> Answers in the game master\'s place, with real dice. Change any of it.', '> Responde no lugar de quem mestra, com dados a sério. Muda o que quiseres.'), '',
    say('## Yes or no?', '## Sim ou não?'),
    say('Ask a question that a yes or a no can answer. Decide how likely a yes is, and roll a d20.', 'Faz uma pergunta que se responda com sim ou não. Decide se o sim é provável, e lança um d20.'), '',
    say('| Unlikely | Uncertain | Likely | Answer |', '| Improvável | Incerto | Provável | Resposta |'), '|---|---|---|---|',
    ...ANSWERS.map((a, i) => `| ${range(0, i)} | ${range(1, i)} | ${range(2, i)} | ${a[pt ? 'pt' : 'en'].map((x, k) => (k ? x : `**${x}**`)).join(' ').trim()} |`), '',
    say('- The first answer that makes sense is the right one: don\'t roll again.', '- A primeira resposta que fizer sentido é a certa: não lances outra vez.'),
    say('- When you already know the answer, there is nothing to ask.', '- Quando já sabes a resposta, não há nada a perguntar.'), '',
    say('## What is it about?', '## É sobre o quê?'),
    say('For an open question, roll a d20 twice: once for the action and once for the theme.', 'Para uma pergunta aberta, lança um d20 duas vezes: uma para a ação e outra para o tema.'), '',
    say('| d20 | Action | Theme |', '| d20 | Ação | Tema |'), '|---|---|---|',
    ...w.actions.map((a, i) => `| ${i + 1} | ${a} | ${w.themes[i]} |`), '',
    say('## A twist', '## Uma reviravolta'),
    say('When a scene stands still, roll a d12.', 'Quando uma cena fica parada, lança um d12.'), '',
    say('| d12 | What happens |', '| d12 | O que acontece |'), '|---|---|',
    ...TWISTS[pt ? 'pt' : 'en'].map((t, i) => `| ${i + 1} | ${t} |`), '',
  ].join('\n');
}
