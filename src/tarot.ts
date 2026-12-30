// SPDX-License-Identifier: GPL-3.0-or-later
// The 78 cards of the tarot, each with a line or two on it, to start its note from. What each one means to a person is
// theirs to write: the note has places for it, and these words can be changed like any others.

import type { Config } from './config.ts';
import { SUITS, type Suit } from './notebookDecks.ts';

type Language = 'en' | 'pt';
/** Each card in its order: what it is and what kind of day it suggests, and after the bar what it traditionally stands for. */
const EN: Record<Suit, string[]> = {
  major: [
    'The Fool: The first step: trust and an open road. A day to begin something without knowing it all.|beginnings, innocence, freedom, a leap of faith.',
    'The Magician: The tools on the table: skill and will. A day to use what you already have.|will, skill, resources, making things happen.',
    'The High Priestess: The veil: quiet knowledge. A day to listen more than you speak, and to trust what you sense.|intuition, mystery, inner knowledge, silence.',
    'The Empress: The garden: care and abundance. A day to look after something, or someone, and let it grow.|abundance, nature, care, creativity.',
    'The Emperor: The throne: order and firmness. A day to set limits and take charge of what is yours.|authority, structure, stability, protection.',
    'The Hierophant: The teacher: what is passed on. A day to learn from those who came before, or to teach.|tradition, teaching, shared beliefs, guidance.',
    'The Lovers: The meeting: bonds and choices. A day to choose by what matters to you.|love, union, values, choice.',
    'The Chariot: The reins: direction and drive. A day to keep to your way when things pull to both sides.|determination, control, movement, victory.',
    'Strength: The lion: courage with a gentle hand. A day for patience, with others and with yourself.|courage, patience, compassion, inner strength.',
    'The Hermit: The lantern: time alone. A day to step back and look for your own answer.|solitude, reflection, inner search, wisdom.',
    'Wheel of Fortune: The turning: what goes up and comes down. A day to go along with a change.|cycles, luck, change, turning points.',
    'Justice: The scales: truth and consequence. A day to be fair, and to answer for your part.|fairness, truth, cause and effect, responsibility.',
    'The Hanged Man: The pause: the world upside down. A day to wait, and to look at things from another side.|pause, surrender, letting go, a new perspective.',
    'Death: The end that makes room: one thing closes and another opens. A day to let go of what is over.|endings, transformation, transition, renewal.',
    'Temperance: The two cups: the right mixture. A day for the middle way, without hurry.|balance, moderation, patience, harmony.',
    'The Devil: The chains: what holds you, sometimes loosely. A day to notice a habit or a fear.|attachment, temptation, habit, the material world.',
    'The Tower: The lightning: what falls all at once. A day to let go of what did not stand, and keep what did.|sudden change, upheaval, revelation, release.',
    'The Star: The clear night: calm after the storm. A day to rest, and to hope again.|hope, healing, inspiration, serenity.',
    'The Moon: The path in the dark: what isn’t what it seems. A day to go slowly and mind your dreams.|illusion, dreams, uncertainty, the unconscious.',
    'The Sun: The bright day: warmth with nothing hidden. A day to enjoy, and to share it.|joy, vitality, clarity, success.',
    'Judgement: The call: waking to something. A day to look back honestly, and to answer.|awakening, reckoning, calling, renewal.',
    'The World: The circle closed: a journey done. A day to see how far you came before you start again.|completion, wholeness, achievement, travel.',
  ],
  wands: [
    'The spark: an idea that wants out. A day to say yes to what excites you.|inspiration, energy, potential, a new venture.',
    'The world in the hand: plans seen from the window. A day to decide where to go next.|planning, vision, decisions, the wider world.',
    'The ships on their way: what you started is moving. A day to look further ahead.|expansion, foresight, progress, waiting for results.',
    'The garlands: a door open to friends. A day to celebrate what is already standing.|celebration, home, community, a happy milestone.',
    'The scuffle: everyone at once. A day to disagree without hurting.|competition, conflict, differences, rivalry.',
    'The laurel: others see what you did. A day to accept the praise.|victory, recognition, pride, progress.',
    'The higher ground: holding your place. A day to stand by what you believe.|defence, perseverance, conviction, challenge.',
    'The flight: everything moves fast. A day for news, and for quick answers.|speed, movement, messages, travel.',
    'The last watch: tired, and still on your feet. A day to keep a little strength in reserve.|resilience, persistence, boundaries, caution.',
    'The load: too much in your arms. A day to put something down, or to ask for help.|burden, responsibility, hard work, overload.',
    'The curious messenger: a new enthusiasm. A day to explore without needing a result.|enthusiasm, discovery, curiosity, good news.',
    'The rider at full speed: passion before the plan. A day to act, with an eye on the road.|action, adventure, impulse, passion.',
    'The sunflower: warmth and confidence. A day to be seen as you are.|confidence, warmth, determination, charm.',
    'The one who leads by fire: a vision others follow. A day to think big and show the way.|leadership, vision, boldness, enterprise.',
  ],
  cups: [
    'The cup that overflows: a feeling just born. A day to open up to it.|love, new feelings, compassion, creativity.',
    'The toast: two who meet halfway. A day to look after a bond.|partnership, attraction, mutual respect, union.',
    'The dance: joy with friends. A day to be together.|friendship, celebration, community, joy.',
    'The cup not seen: boredom and arms crossed. A day to notice what is being offered.|apathy, contemplation, discontent, a missed offer.',
    'The spilled cups: loss, and two still standing. A day to grieve, and then to turn around.|loss, grief, regret, what remains.',
    'The old courtyard: a memory with flowers. A day to go back to something simple.|nostalgia, childhood, memories, kindness.',
    'The cups in the clouds: too many dreams. A day to choose one, and to see whether it is real.|choices, fantasy, illusion, wishful thinking.',
    'The walk away: leaving what no longer fills you. A day to look for something deeper.|leaving, withdrawal, searching, disappointment.',
    'The wish granted: content with what there is. A day to enjoy it without guilt.|satisfaction, contentment, wishes, comfort.',
    'The rainbow: peace at home. A day to be thankful for your people.|harmony, family, lasting happiness, belonging.',
    'The fish in the cup: a surprise from within. A day to listen to a silly idea, or a tender one.|imagination, sensitivity, a tender message, wonder.',
    'The rider with an offering: the heart before all else. A day to make a kind gesture.|romance, charm, invitation, idealism.',
    'The one who listens: deep, calm care. A day to feel with others without losing yourself.|compassion, intuition, tenderness, emotional security.',
    'The calm in rough water: feeling without drowning. A day to answer with balance.|emotional balance, diplomacy, generosity, calm.',
  ],
  swords: [
    'The clean cut: a clear thought. A day to name things as they are.|clarity, truth, a breakthrough, new ideas.',
    'The blindfold: a choice put off. A day to admit that you have to decide.|indecision, stalemate, avoidance, truce.',
    'The heart pierced: a hurt that has to be felt. A day to be gentle with yourself.|heartbreak, sorrow, grief, painful truth.',
    'The rest: a pause between battles. A day to sleep, and to do less.|rest, recovery, retreat, contemplation.',
    'The hollow victory: winning, and ending up alone. A day to ask whether the fight is worth it.|conflict, defeat, winning at a cost, resentment.',
    'The crossing: leaving for calmer water. A day to take only what you need.|transition, moving on, leaving behind, a journey.',
    'The tiptoe: what is done out of sight. A day to be honest, with yourself first.|deception, strategy, secrecy, getting away with something.',
    'The loose ropes: a prison partly in the mind. A day to look for the way out that is there.|restriction, feeling trapped, self-doubt, powerlessness.',
    'The sleepless night: worries larger in the dark. A day to tell someone what weighs on you.|anxiety, worry, fear, nightmares.',
    'The bottom: it is over, and dawn is on its way. A day to accept an ending.|painful endings, exhaustion, defeat, a new dawn.',
    'The watchful one: questions and wind. A day to find out before you judge.|curiosity, vigilance, new ideas, frankness.',
    'The charge: straight ahead, words first. A day to think twice before you send it.|haste, ambition, directness, impatience.',
    'The clear eye: truth learned the hard way. A day to be frank, and just.|independence, clear judgement, honesty, experience.',
    'The one who weighs: head before heart. A day to decide by the facts.|intellect, authority, truth, ethics.',
  ],
  pentacles: [
    'The coin offered: a seed you can hold. A day to take a real, small opportunity.|opportunity, prosperity, a new job, security.',
    'The juggling: two things in the air. A day to put first things first, and to stay light.|balance, priorities, adaptability, change.',
    'The work of many hands: each does their part well. A day to work with others.|teamwork, craft, learning, collaboration.',
    'The coin held tight: safe, and shut in. A day to ask what you are keeping, and why.|security, control, saving, possessiveness.',
    'The snow outside the window: a hard time. A day to ask for help: there is a light close by.|hardship, need, worry, isolation.',
    'The scales and the coins: giving and receiving. A day to be generous, or to let someone be.|generosity, charity, giving, sharing.',
    'The wait by the vine: what grows slowly. A day to look at the work done, and be patient.|patience, investment, assessment, long-term work.',
    'The workbench: one more, a little better. A day to practise.|diligence, skill, practice, detail.',
    'The garden of one’s own: comfort earned. A day to enjoy what you built.|independence, comfort, self-reliance, reward.',
    'The old house: what stays from one generation to the next. A day to think of the long term.|legacy, family, wealth, stability.',
    'The one who studies the coin: a plan just begun. A day to learn something useful.|study, ambition, a new skill, diligence.',
    'The horse standing still: slow and sure. A day for routine, and for what you promised.|reliability, routine, patience, responsibility.',
    'The green lap: practical care. A day to look after the home, the body and the table.|nurturing, practicality, comfort, security.',
    'The vineyard ripe: plenty, well looked after. A day to be steady, and to share.|abundance, success, stability, generosity.',
  ],
};
const PT: Record<Suit, string[]> = {
  major: [
    'O Louco: O primeiro passo: confiança e caminho aberto. Um dia para começar algo sem saber tudo.|começos, inocência, liberdade, salto de fé.',
    'O Mago: As ferramentas na mesa: jeito e vontade. Um dia para usar o que já tens.|vontade, habilidade, recursos, concretização.',
    'A Sacerdotisa: O véu: um saber silencioso. Um dia para ouvir mais do que falar, e confiar no que sentes.|intuição, mistério, conhecimento interior, silêncio.',
    'A Imperatriz: O jardim: cuidado e abundância. Um dia para cuidar de algo, ou de alguém, e deixar crescer.|abundância, natureza, cuidado, criatividade.',
    'O Imperador: O trono: ordem e firmeza. Um dia para pôr limites e tomar conta do que é teu.|autoridade, estrutura, estabilidade, proteção.',
    'O Hierofante: Quem ensina: o que passa de uns para outros. Um dia para aprender com quem veio antes, ou para ensinar.|tradição, ensino, crenças partilhadas, orientação.',
    'Os Enamorados: O encontro: laços e escolhas. Um dia para escolher pelo que te importa.|amor, união, valores, escolha.',
    'O Carro: As rédeas: direção e impulso. Um dia para manter o rumo quando tudo puxa para os lados.|determinação, controlo, movimento, vitória.',
    'A Força: O leão: coragem com mão leve. Um dia para ter paciência, com os outros e contigo.|coragem, paciência, compaixão, força interior.',
    'O Eremita: A lanterna: tempo a sós. Um dia para te afastares um pouco e procurares a tua resposta.|solidão, reflexão, procura interior, sabedoria.',
    'A Roda da Fortuna: A volta: o que sobe e o que desce. Um dia para acompanhar uma mudança.|ciclos, sorte, mudança, pontos de viragem.',
    'A Justiça: A balança: verdade e consequência. Um dia para agir com justiça e assumir a tua parte.|equidade, verdade, causa e efeito, responsabilidade.',
    'O Enforcado: A pausa: o mundo de pernas para o ar. Um dia para esperar e ver as coisas de outro lado.|pausa, entrega, desapego, nova perspetiva.',
    'A Morte: O fim que abre espaço: uma coisa fecha e outra começa. Um dia para largar o que acabou.|fins, transformação, transição, renovação.',
    'A Temperança: Os dois copos: a mistura certa. Um dia para o caminho do meio, sem pressa.|equilíbrio, moderação, paciência, harmonia.',
    'O Diabo: As correntes: o que te prende, às vezes sem apertar. Um dia para reparar num hábito ou num medo.|apego, tentação, hábito, mundo material.',
    'A Torre: O raio: o que cai de uma vez. Um dia para largar o que não aguentou e guardar o que ficou.|mudança súbita, abalo, revelação, libertação.',
    'A Estrela: A noite limpa: a calma depois da tempestade. Um dia para descansar e voltar a ter esperança.|esperança, cura, inspiração, serenidade.',
    'A Lua: O caminho no escuro: o que não é o que parece. Um dia para ir devagar e dar atenção aos sonhos.|ilusão, sonhos, incerteza, inconsciente.',
    'O Sol: O dia claro: calor e nada escondido. Um dia para aproveitar e partilhar.|alegria, vitalidade, clareza, sucesso.',
    'O Julgamento: O chamamento: acordar para algo. Um dia para olhar para trás com honestidade, e responder.|despertar, balanço, vocação, renovação.',
    'O Mundo: O círculo fechado: uma viagem completa. Um dia para ver o caminho feito antes de recomeçar.|conclusão, plenitude, realização, viagem.',
  ],
  wands: [
    'A faísca: uma ideia que quer sair. Um dia para dizer sim ao que te entusiasma.|inspiração, energia, potencial, novo projeto.',
    'O mundo na mão: planos vistos da janela. Um dia para decidir para onde ir a seguir.|planeamento, visão, decisões, horizontes.',
    'Os barcos a caminho: o que começaste está a andar. Um dia para olhar mais longe.|expansão, previsão, progresso, espera pelos resultados.',
    'As grinaldas: a porta aberta aos amigos. Um dia para celebrar o que já está de pé.|celebração, casa, comunidade, um marco feliz.',
    'A confusão: todos ao mesmo tempo. Um dia para discordar sem magoar.|competição, conflito, diferenças, rivalidade.',
    'Os louros: os outros veem o que fizeste. Um dia para aceitar o elogio.|vitória, reconhecimento, orgulho, progresso.',
    'O terreno mais alto: manter o teu lugar. Um dia para defender aquilo em que acreditas.|defesa, perseverança, convicção, desafio.',
    'O voo: tudo anda depressa. Um dia de notícias e de respostas rápidas.|rapidez, movimento, mensagens, viagem.',
    'A última vigia: o cansaço, e ainda de pé. Um dia para guardar alguma força.|resistência, persistência, limites, cautela.',
    'A carga: demasiado nos braços. Um dia para pousar alguma coisa, ou pedir ajuda.|peso, responsabilidade, trabalho duro, excesso.',
    'A mensagem curiosa: um entusiasmo novo. Um dia para explorar sem precisar de um resultado.|entusiasmo, descoberta, curiosidade, boas notícias.',
    'A galope: a paixão antes do plano. Um dia para agir, de olho na estrada.|ação, aventura, impulso, paixão.',
    'O girassol: calor e confiança. Um dia para te mostrares como és.|confiança, calor, determinação, encanto.',
    'Quem lidera pelo fogo: uma visão que outros seguem. Um dia para pensar em grande e mostrar o caminho.|liderança, visão, ousadia, iniciativa.',
  ],
  cups: [
    'A taça que transborda: um sentimento que nasce. Um dia para te abrires a ele.|amor, novos sentimentos, compaixão, criatividade.',
    'O brinde: duas pessoas que se encontram a meio. Um dia para cuidar de um laço.|parceria, atração, respeito mútuo, união.',
    'A dança: alegria entre amigos. Um dia para estar em companhia.|amizade, celebração, comunidade, alegria.',
    'A taça que não se vê: tédio e braços cruzados. Um dia para reparar no que te oferecem.|apatia, contemplação, descontentamento, oferta perdida.',
    'As taças entornadas: a perda, e duas ainda de pé. Um dia para sentir a falta, e depois olhar para trás de ti.|perda, luto, arrependimento, o que resta.',
    'O pátio antigo: uma memória com flores. Um dia para voltar a uma coisa simples.|nostalgia, infância, memórias, bondade.',
    'As taças nas nuvens: sonhos a mais. Um dia para escolher um e ver se é real.|escolhas, fantasia, ilusão, desejos.',
    'A partida: deixar o que já não te enche. Um dia para procurar algo mais fundo.|abandono, afastamento, procura, desilusão.',
    'O desejo cumprido: contentamento com o que há. Um dia para o aproveitar sem culpa.|satisfação, contentamento, desejos, conforto.',
    'O arco-íris: paz em casa. Um dia para agradecer as tuas pessoas.|harmonia, família, felicidade duradoura, pertença.',
    'O peixe na taça: uma surpresa que vem de dentro. Um dia para ouvir uma ideia tonta, ou terna.|imaginação, sensibilidade, mensagem terna, espanto.',
    'Uma taça que se oferece: o coração à frente de tudo. Um dia para um gesto bonito.|romance, encanto, convite, idealismo.',
    'Quem escuta: um cuidado fundo e calmo. Um dia para sentir com os outros sem te perderes.|compaixão, intuição, ternura, segurança emocional.',
    'A calma em mar agitado: sentir sem ir ao fundo. Um dia para responder com equilíbrio.|equilíbrio emocional, diplomacia, generosidade, calma.',
  ],
  swords: [
    'O corte limpo: um pensamento claro. Um dia para chamar as coisas pelo nome.|clareza, verdade, avanço, novas ideias.',
    'A venda nos olhos: uma escolha adiada. Um dia para admitir que é preciso decidir.|indecisão, impasse, evitar, trégua.',
    'O coração trespassado: uma dor que tem de ser sentida. Um dia para te tratares com carinho.|desgosto, tristeza, luto, verdade dolorosa.',
    'O repouso: uma pausa entre batalhas. Um dia para dormir e fazer menos.|descanso, recuperação, recolhimento, contemplação.',
    'A vitória vazia: ganhar e ficar a sós. Um dia para perguntar se a luta vale a pena.|conflito, derrota, ganhar com custo, ressentimento.',
    'A travessia: partir para águas mais calmas. Um dia para levar só o que faz falta.|transição, seguir em frente, deixar para trás, viagem.',
    'Em bicos de pés: o que se faz às escondidas. Um dia para a honestidade, a começar por ti.|engano, estratégia, segredo, escapar de algo.',
    'As cordas soltas: uma prisão que está em parte na cabeça. Um dia para procurar a saída que existe.|restrição, sentir-se sem saída, dúvida, impotência.',
    'A noite em claro: preocupações maiores no escuro. Um dia para contar a alguém o que te pesa.|ansiedade, preocupação, medo, pesadelos.',
    'O fundo: acabou, e vem aí a manhã. Um dia para aceitar um fim.|fins dolorosos, exaustão, derrota, novo amanhecer.',
    'Olhos atentos: perguntas e vento. Um dia para saber mais antes de julgar.|curiosidade, vigilância, novas ideias, franqueza.',
    'A investida: sempre em frente, com as palavras primeiro. Um dia para pensar duas vezes antes de enviar.|pressa, ambição, frontalidade, impaciência.',
    'O olhar claro: a verdade aprendida à própria custa. Um dia de franqueza e justiça.|independência, juízo claro, honestidade, experiência.',
    'Quem pondera: a cabeça antes do coração. Um dia para decidir pelos factos.|intelecto, autoridade, verdade, ética.',
  ],
  pentacles: [
    'A moeda oferecida: uma semente que se pode agarrar. Um dia para aproveitar uma oportunidade pequena e real.|oportunidade, prosperidade, novo trabalho, segurança.',
    'O malabarismo: duas coisas no ar. Um dia para pôr primeiro o que importa, com leveza.|equilíbrio, prioridades, adaptação, mudança.',
    'A obra de muitas mãos: cada pessoa faz bem a sua parte. Um dia para trabalhar em conjunto.|trabalho de equipa, ofício, aprendizagem, colaboração.',
    'A moeda bem apertada: segurança, e a porta fechada. Um dia para perguntar o que guardas, e porquê.|segurança, controlo, poupança, possessividade.',
    'A neve do lado de fora da janela: um tempo difícil. Um dia para pedir ajuda: há uma luz perto.|dificuldade, falta, preocupação, isolamento.',
    'A balança e as moedas: dar e receber. Um dia para a generosidade, a tua ou a de alguém contigo.|generosidade, caridade, dádiva, partilha.',
    'A espera junto à vinha: o que cresce devagar. Um dia para olhar para o trabalho feito e ter paciência.|paciência, investimento, avaliação, trabalho a longo prazo.',
    'A bancada: mais uma, um pouco melhor. Um dia para praticar.|dedicação, habilidade, prática, pormenor.',
    'O jardim próprio: um conforto merecido. Um dia para gozar o que construíste.|independência, conforto, autonomia, recompensa.',
    'A casa antiga: o que fica de uma geração para a outra. Um dia para pensar a longo prazo.|legado, família, riqueza, estabilidade.',
    'Quem estuda a moeda: um plano ainda no início. Um dia para aprender algo útil.|estudo, ambição, nova competência, dedicação.',
    'O cavalo parado: devagar e com segurança. Um dia para a rotina e para o que prometeste.|fiabilidade, rotina, paciência, responsabilidade.',
    'O colo verde: um cuidado prático. Um dia para tratar da casa, do corpo e da mesa.|cuidado, sentido prático, conforto, segurança.',
    'A vinha madura: fartura bem cuidada. Um dia para a firmeza e a partilha.|abundância, sucesso, estabilidade, generosidade.',
  ],
};
const RANKS: Record<Language, string[]> = {
  en: ['Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Page', 'Knight', 'Queen', 'King'],
  pt: ['Ás', 'Dois', 'Três', 'Quatro', 'Cinco', 'Seis', 'Sete', 'Oito', 'Nove', 'Dez', 'Valete', 'Cavaleiro', 'Rainha', 'Rei'],
};
const SUIT_NAMES: Record<Language, Record<Suit, string>> = {
  en: { major: 'Major arcana', wands: 'Wands', cups: 'Cups', swords: 'Swords', pentacles: 'Pentacles' },
  pt: { major: 'Arcanos maiores', wands: 'Paus', cups: 'Copas', swords: 'Espadas', pentacles: 'Ouros' },
};
/** The planet or the sign of the zodiac each of the major arcana is linked to, in their order. */
const MAJOR_SIGNS = '♅☿☽♀♈♉♊♋♌♍♃♎♆♏♐♑♂♒♓☉♇♄';
/** The suits of the playing cards that came from these. */
const SUIT_SIGNS: Record<Exclude<Suit, 'major'>, string> = { wands: '♣', cups: '♥', swords: '♠', pentacles: '♦' };
const RANK_SIGNS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', '♙', '♘', '♕', '♔'];
/** Asks for the sign drawn as text, in the page's colour, and not as an emoji. */
const AS_TEXT = '\uFE0E';
/** A card's sign, for its `sign` property: at most the four characters that signOf reads. */
export const tarotSign = (suit: Suit, at: number): string => (suit === 'major' ? MAJOR_SIGNS[at] + AS_TEXT : SUIT_SIGNS[suit] + AS_TEXT + RANK_SIGNS[at]);
const WORDS = {
  en: { sign: 'sign', suit: 'suit', meaning: 'Meaning', usually: 'Traditionally', parts: ['My associations', 'Reversed', 'Study notes'], days: 'The days this card was drawn show up in this note\'s backlinks.' },
  pt: { sign: 'simbolo', suit: 'naipe', meaning: 'Significado', usually: 'Tradicionalmente', parts: ['As minhas associações', 'Invertida', 'Notas de estudo'], days: 'Os dias em que esta carta saiu aparecem nas ligações para esta nota.' },
};

/** A card to make: its name, its place (as `tarotCard` reads it in a name), and the text its note starts with. */
export interface TarotNote { name: string; suit: Suit; at: number; text: string }

export function tarotNotes(language: Config['language']): TarotNote[] {
  const l: Language = language === 'pt' ? 'pt' : 'en';
  const w = WORDS[l];
  return SUITS.flatMap((suit) => (l === 'pt' ? PT : EN)[suit].map((line, at) => {
    const [says, usually] = line.split('|');
    const cut = says.indexOf(': ');
    const name = suit === 'major' ? says.slice(0, cut) : `${RANKS[l][at]} ${l === 'pt' ? 'de' : 'of'} ${SUIT_NAMES[l][suit]}`;
    const about = suit === 'major' ? says.slice(cut + 2) : says;
    return {
      name, suit, at,
      text: `---\n${w.sign}: ${tarotSign(suit, at)}\n${w.suit}: ${SUIT_NAMES[l][suit]}\n---\n# ${name}\n\n> [!abstract] ${w.meaning}\n> ${about}\n>\n> **${w.usually}:** ${usually}\n\n${w.parts.map((p) => `## ${p}\n`).join('\n')}\n%% ${w.days} %%\n`,
    };
  }));
}
