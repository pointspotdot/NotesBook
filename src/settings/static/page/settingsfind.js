// SPDX-License-Identifier: GPL-3.0-or-later
// Finding something in the notebook's Settings: the matching itself, over what the screens and the guides hold.
// An item is { text, where?, hint?, also?, first? }: what it's called, the place it's in, what's said of it, other
// words people use for it, and whether it goes before the others that match as well.

/** Without accents or capitals, and as long as it was: a place found in it is the same place in the text. */
export const fold = (text) => text.normalize('NFC').replace(/[\u00c0-\u024f]/g, (c) => c.normalize('NFD')[0]).toLowerCase();

/** Words that say nothing of what is looked for: "how do I change the language" is about "change" and "language". */
const EMPTY = new Set(('a an and are at can do does for from how i in is it my of on or the to what when where which why with not dont '
  + 'o os as ao aos com como da das de do dos e em eu me meu minha minhas meus na nas no nos onde ou para por porque quando que se um uma nao').split(' '));

/** The words looked for. A plural finds its singular too. */
export function wordsOf(query) {
  const all = fold(query).replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const telling = all.filter((x) => !EMPTY.has(x));
  return [...new Set((telling.length ? telling : all).map((x) => (x.length > 4 ? x.replace(/s$/, '') : x)))];
}

const starts = (text, word) => text.startsWith(word) || new RegExp(`[^\\p{L}\\p{N}]${word}`, 'u').test(text);

/** The items with every word, best first. When none has them all, those with the most of them. */
export function find(items, query, limit) {
  const words = wordsOf(query);
  if (!words.length) return [];
  const scored = items.map((item, at) => {
    const [text, also, rest] = [item.text, item.also ?? '', `${item.where ?? ''} ${item.hint ?? ''}`].map(fold);
    let has = 0;
    let score = item.first ? 8 : 0;
    for (const x of words) {
      // Another form of a long word, without its ending: "esconder" finds "escondo".
      const root = x.length > 6 ? x.slice(0, -2) : x;
      const points = starts(text, x) ? 12 : starts(text, root) ? 9 : text.includes(x) ? 7 : starts(also, x) ? 6 : starts(also, root) ? 4 : starts(rest, x) ? 3 : starts(rest, root) ? 2 : rest.includes(x) ? 1 : 0;
      if (points) has++;
      score += points;
    }
    // Its whole name is in what was asked.
    if (wordsOf(text).every((x) => words.includes(x))) score += 10;
    return { item, at, has, score };
  });
  const most = Math.max(0, ...scored.map((x) => x.has));
  return most ? scored.filter((x) => x.has === most).sort((a, b) => b.score - a.score || a.at - b.at).slice(0, limit).map((x) => x.item) : [];
}

/** The part of a text around the first word found, cut between words. */
export function around(text, query, long = 150) {
  const flat = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (flat.length <= long) return flat;
  const found = wordsOf(query).map((x) => fold(flat).indexOf(x)).filter((i) => i >= 0);
  const near = found.length ? Math.min(...found) : 0;
  const from = near < long * 0.7 ? 0 : flat.lastIndexOf(' ', near - 40) + 1;
  const end = from + long >= flat.length ? flat.length : flat.lastIndexOf(' ', from + long);
  return `${from ? '…' : ''}${flat.slice(from, end)}${end < flat.length ? '…' : ''}`;
}
