// SPDX-License-Identifier: GPL-3.0-or-later
// What is drawn on a day, runes, tarot, oracle cards or something else: a folder with a note for each. Which folder is
// one, its notes, and the order and group of each. Nothing here says what one means.

import path from 'node:path';
import type { Config } from './config.ts';
import { byName, fold, folderLabel, said } from './notebook.ts';
import { inside } from './notebookArea.ts';

export type DeckKind = 'runes' | 'tarot' | 'cards' | 'other';
/** By the folder's name, plain and in small letters. */
const DECKS: [DeckKind, RegExp][] = [
  ['runes', /^(runes|runas)$/],
  ['tarot', /\btarot\b/],
  ['cards', /^(oracles?|oracle (cards|decks?)|oraculos?|cartas de oraculos?|lenormand)$/],
  ['other', /^(ogham|i ching)$/],
];
/** Readings with several of them, kept beside them: not one of them. */
const READINGS = /^(readings?|spreads?|tiragens|tiragem|leituras?)$/;

const label = (rel: string) => fold(folderLabel(path.posix.basename(rel).normalize('NFC')).name);
const plain = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const texts = (c: Pick<Config, 'habits'>) => c.habits.filter((h) => h.type === 'text');

/** What a folder's name says is drawn from it. */
export const deckNamed = (rel: string): DeckKind | undefined => DECKS.find(([, name]) => name.test(label(rel)))?.[0];
/** The same; or a folder with any name, when a text habit has it too: "Dice", kept each day in the habit "Dice". */
export const deckKind = (c: Pick<Config, 'habits'>, rel: string): DeckKind | undefined =>
  deckNamed(rel) ?? (texts(c).some((h) => [h.name, h.property].some((n) => plain(n) === plain(label(rel)))) ? 'other' : undefined);

/** The habit of a folder nothing was drawn from yet. */
export function habitFor(c: Pick<Config, 'habits'>, rel: string, kind: DeckKind): string | undefined {
  const words = { runes: /^run[ea]s?\b/, tarot: /\btarot\b|^(card|carta)\b/, cards: /^(card|carta|oracle|oraculo)\b/, other: null }[kind];
  const named = (n: string) => plain(n) === plain(label(rel)) || Boolean(words?.test(plain(n)));
  return texts(c).find((h) => named(h.property) || named(h.name))?.property;
}

/** The folder a note is drawn from: the nearest one above it. */
export function deckOf(c: Pick<Config, 'habits'>, note: string): { folder: string; kind: DeckKind } | null {
  for (let dir = path.posix.dirname(note); dir !== '.'; dir = path.posix.dirname(dir)) {
    if (READINGS.test(label(dir))) return null;
    const kind = deckKind(c, dir);
    if (kind) return { folder: dir, kind };
  }
  return null;
}

/** Its notes, the ones in its folders too (a folder for each suit), and apart those of readings. */
export async function deckNotes(vault: string, dir: string): Promise<{ notes: string[]; readings: string[] }> {
  const own = await inside(vault, dir);
  const out = { notes: own.notes, readings: [] as string[] };
  for (const f of own.folders) {
    const more = await deckNotes(vault, f);
    out[READINGS.test(label(f)) ? 'readings' : 'notes'].push(...more.notes);
    out.readings.push(...more.readings);
  }
  return out;
}

/** The sign a note says it has. */
export const signOf = (text: string) => Array.from(['rune', 'runa', 'sign', 'symbol', 'simbolo', 'símbolo'].map((k) => said(text, k)).find(Boolean) ?? '').slice(0, 4).join('');

// --- Their order ---------------------------------------------------------------------------------------------

/** The Elder Futhark's order. */
const FUTHARK = 'fehu uruz thurisaz ansuz raidho kenaz gebo wunjo hagalaz nauthiz isa jera eihwaz perthro algiz sowilo tiwaz berkano ehwaz mannaz laguz ingwaz dagaz othala'.split(' ');
/** The major arcana, each by its names in English and in Portuguese. */
const MAJOR = [
  'fool|louco', 'magician|mago', 'high priestess|sacerdotisa|papisa', 'empress|imperatriz', 'emperor|imperador', 'hierophant|hierofante|papa', 'lovers|enamorados|amantes', 'chariot|carro',
  'strength|forca', 'hermit|eremita', 'wheel of fortune|roda da fortuna', 'justice|justica', 'hanged man|enforcado|pendurado', 'death|morte', 'temperance|temperanca', 'devil|diabo',
  'tower|torre', 'star|estrela', 'moon|lua', 'sun|sol', 'judgement|judgment|julgamento', 'world|mundo',
].map((names) => names.split('|'));
export const SUITS = ['major', 'wands', 'cups', 'swords', 'pentacles'] as const;
export type Suit = (typeof SUITS)[number];
const SUIT_NAMES: Record<string, Suit> = { wands: 'wands', paus: 'wands', cups: 'cups', copas: 'cups', swords: 'swords', espadas: 'swords', pentacles: 'pentacles', coins: 'pentacles', ouros: 'pentacles' };
const RANKS = ['ace|as', 'two|dois', 'three|tres', 'four|quatro', 'five|cinco', 'six|seis', 'seven|sete', 'eight|oito', 'nine|nove', 'ten|dez', 'page|pajem|valete', 'knight|cavaleiro', 'queen|rainha', 'king|rei'].map((r) => r.split('|'));

/** A tarot card by its name, "The Fool", "00 The Fool", "Ace of Cups" or "3 de Copas": its suit, and its place in it. */
export function tarotCard(name: string): { suit: Suit; at: number } | null {
  const whole = plain(name);
  for (const s of new Set([whole, whole.replace(/^(\d+|[ivx]+) /, '')])) {
    const major = MAJOR.findIndex((names) => names.includes(s.replace(/^(the|o|a|os|as) /, '')));
    if (major >= 0) return { suit: 'major', at: major };
    const [, rank, suit] = /^(\p{L}+|\d+) (?:of|de) (\p{L}+)$/u.exec(s) ?? [];
    const at = /^\d+$/.test(rank ?? '') ? Number(rank) - 1 : RANKS.findIndex((r) => r.includes(rank));
    if (suit && Object.hasOwn(SUIT_NAMES, suit) && at >= 0 && at < RANKS.length) return { suit: SUIT_NAMES[suit], at };
  }
  return null;
}

export interface Placed {
  /** What its group is called, as written: a property, or the folder it's in. */
  group: string;
  /** A tarot card's suit, known by its name. */
  suit?: Suit;
  /** Its number, for a tarot card that has one: the major arcana from 0, the others from the ace to the ten. */
  number?: number;
}
/** A deck's notes in their order: the futhark's, the tarot's, or by the number each one says it has and its name. */
export function inOrder(folder: string, kind: DeckKind, notes: { note: string; text: string }[]): ({ note: string; text: string; name: string } & Placed)[] {
  const last = Number.MAX_SAFE_INTEGER;
  return notes.map(({ note, text }) => {
    const name = path.posix.basename(note).replace(/\.md$/i, '');
    const dir = path.posix.dirname(note);
    const card = kind === 'tarot' ? tarotCard(name) : null;
    const written = ['aett', 'suit', 'naipe', 'group', 'grupo'].map((k) => said(text, k)).find(Boolean);
    const number = Number(['number', 'numero', 'número'].map((k) => said(text, k)).find(Boolean) || NaN);
    const rune = kind === 'runes' ? FUTHARK.indexOf(fold(name)) : -1;
    return {
      it: { note, text, name, group: card ? '' : written ?? (dir === folder ? '' : folderLabel(path.posix.basename(dir)).name), ...(card ? { suit: card.suit } : {}), ...(card?.suit === 'major' ? { number: card.at } : card && card.at < 10 ? { number: card.at + 1 } : {}) },
      at: card ? SUITS.indexOf(card.suit) * 100 + card.at : rune >= 0 ? rune : Number.isFinite(number) ? 1000 + number : last,
    };
  }).sort((a, b) => a.at - b.at || byName(a.it.name, b.it.name)).map(({ it }) => it);
}
