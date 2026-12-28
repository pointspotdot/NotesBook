// SPDX-License-Identifier: GPL-3.0-or-later
// What a recipe's note says, and its amounts for more or fewer people. The page shows them and the server fills them in
// (notebookRecipes.ts). Nothing here changes a note.

/** The names a recipe's properties can have, in either language; the first of each is what NotesBook writes. */
export const KEYS = {
  status: ['status', 'estado'],
  dish: ['dish', 'prato', 'course', 'category', 'categoria'],
  time: ['time', 'tempo', 'total_time', 'tempo_total', 'duration'],
  serves: ['serves', 'doses', 'servings', 'yield', 'portions', 'porções', 'porcoes', 'pessoas'],
  rating: ['rating', 'classificacao', 'classificação', 'avaliacao', 'avaliação'],
  source: ['source', 'fonte', 'link', 'url'],
  cover: ['cover', 'capa', 'image', 'imagem', 'photo', 'foto'],
};
/** The headings of its two parts, whatever comes before the word (a number, an emoji). */
export const PARTS = {
  ingredients: /^[^\p{L}]*ingredientes?\b|^[^\p{L}]*ingredients?\b/iu,
  steps: /^[^\p{L}]*(?:steps?|method|directions?|instructions?|preparation|passos?|instruções|prepara[çc][ãa]o|modo de (?:preparo|preparação|fazer))(?!\p{L})/iu,
};

const HEAD = /^---\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const bare = (v) => {
  const s = v.trim();
  if (/^".*"$/.test(s)) {
    try {
      return String(JSON.parse(s)).trim();
    } catch { /* As it is. */ }
  }
  return /^'.*'$/.test(s) ? s.slice(1, -1).replaceAll("''", "'").trim() : s;
};

/**
 * A line of one of its parts, or a heading inside the part.
 * @typedef {{ text?: string, head?: string, done?: boolean }} Line
 */

/**
 * What the properties say of it: only the ones with a value.
 * @returns {{ [what in keyof typeof KEYS]?: string }}
 */
export function recipeFacts(text) {
  const found = {};
  const its = new Map((HEAD.exec(text)?.[1] ?? '').split(/\r?\n/).flatMap((l) => {
    const m = /^([^\s:#][^:]*):(?:\s+(.*))?$/.exec(l);
    return m ? [[m[1].trim().normalize('NFC').toLowerCase(), bare(m[2] ?? '')]] : [];
  }));
  for (const [what, names] of Object.entries(KEYS)) {
    const name = names.find((n) => its.get(n));
    if (name) found[what] = its.get(name);
  }
  return found;
}

/** A line's words, without what Markdown writes around them. */
const words = (s) => s
  .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/(\*\*|__|==|~~|`)(.+?)\1/g, '$2').replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=$|[\s.,;:!?)])/g, '$1$2')
  .replace(/\s+/g, ' ').trim();

/**
 * Its ingredients and steps, each { text } or, for a heading inside the part ("For the sauce"), { head }. An ingredient
 * ticked in the note has `done`.
 * @returns {{ ingredients: Line[], steps: Line[] }}
 */
export function recipeIn(text) {
  const out = { ingredients: [], steps: [] };
  let part = null;
  let level = 0;
  let open = false;
  for (const raw of text.replace(HEAD, '').replace(/%%[^]*?%%/g, '').replace(/<!--[^]*?-->/g, '').split(/\r?\n/)) {
    const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(raw);
    if (h) {
      const which = Object.keys(PARTS).find((p) => PARTS[p].test(words(h[2])));
      if (which && (!part || h[1].length <= level)) [part, level] = [which, h[1].length];
      else if (part && h[1].length > level) out[part].push({ head: words(h[2]) });
      else part = null;
      open = false;
      continue;
    }
    if (!part) continue;
    const m = /^(\s*)(?:[-*+]|\d+[.)])\s*(?:\[(.)\]\s*)?(.*)$/.exec(raw);
    const said = words(m ? m[3] : raw);
    if (!said) {
      open = false;
      continue;
    }
    const last = out[part].at(-1);
    // A line that goes on with the one before it, in the same paragraph or step.
    if (!m && open && last?.text) last.text += ` ${said}`;
    else out[part].push({ text: said, ...(part === 'ingredients' && m?.[2] && m[2] !== ' ' ? { done: true } : {}) });
    open = part === 'steps' || Boolean(m);
  }
  return out;
}

const SIGNS = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };
const N = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+\\s?[¼½¾⅓⅔⅛⅜⅝⅞]|[¼½¾⅓⅔⅛⅜⅝⅞]|\\d+(?:[.,]\\d+)?)';
const SMALL = 'g|gr|grs|grams?|gramas?|ml|millilit(?:er|re)s?|mililitros?';
const METRIC = `${SMALL}|kg|quilos?|mg|cl|dl|l|lt|lit(?:er|re)s?|litros?`;
const MEASURE = `${METRIC}|cups?|tbsps?|tsps?|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|pints?|colher(?:es)?|c\\.|chávenas?|chavenas?|xícaras?|xicaras?|copos?`;
const END = '(?![\\p{L}\\d])';
const AMOUNT = `(${N})(?:(\\s*(?:-|–|—|\\s(?:to|or|a|ou)\\s)\\s*)(${N}))?`;
const LEADS = new RegExp(`^((?:about|approx\\.?|around|cerca de|aprox\\.?|~|≈)?\\s*)${AMOUNT}(?!\\s*%)(?!\\d)(\\s*(${MEASURE})${END})?`, 'iu');
const WITH_UNIT = new RegExp(`(^|[\\s(:,])${AMOUNT}(\\s*)(${MEASURE})${END}`, 'iu');
const MORE = new RegExp(`((?:\\bplus|\\+|/|\\bmais|\\band|\\be|\\()\\s*(?:about |cerca de )?)${AMOUNT}(\\s*)(${MEASURE})${END}`, 'giu');

function valueOf(said, small) {
  const s = said.trim();
  const sign = /^(\d*)\s?([¼½¾⅓⅔⅛⅜⅝⅞])$/.exec(s);
  if (sign) return Number(sign[1] || 0) + SIGNS[sign[2]];
  const f = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(s);
  if (f) return Number(f[1] ?? 0) + (Number(f[3]) ? Number(f[2]) / Number(f[3]) : 0);
  // 1,000 g is a thousand; 1,250 kg isn't.
  if (small && /^\d{1,3}[.,]\d{3}$/.test(s)) return Number(s.replace(/[.,]/, ''));
  return Number(s.replace(',', '.'));
}

function written(v, unit, comma) {
  const small = new RegExp(`^(?:${SMALL})$`, 'iu').test(unit ?? '');
  const metric = small || new RegExp(`^(?:${METRIC})$`, 'iu').test(unit ?? '');
  if (!metric) {
    const whole = Math.floor(v + 0.03);
    const rest = v - whole;
    if (Math.abs(rest) <= 0.03 && whole > 0) return String(whole);
    const [sign, near] = Object.entries(SIGNS).map(([k, x]) => [k, Math.abs(x - rest)]).sort((a, b) => a[1] - b[1])[0];
    if (near <= 0.03) return `${whole || ''}${sign}`;
  }
  const places = small && v >= 10 ? 0 : small || v >= 10 ? 1 : 2;
  const said = String(Number(v.toFixed(places)));
  return comma ? said.replace('.', ',') : said;
}

/**
 * An ingredient for `times` as many people. Its amount is the number it begins with, or else the first one with a
 * measure ("Flour: 500 g"). What says how big each one is stays: "2 x 400 g tins" becomes "4 x 400 g tins".
 */
export function scaled(line, times, comma = false) {
  if (!(times > 0) || times === 1) return line;
  const text = line.replaceAll('⁄', '/');
  const grow = (a, join, b, unit) => {
    const small = new RegExp(`^(?:${SMALL})$`, 'iu').test(unit ?? '');
    const point = /\d,\d/.test(`${a} ${b ?? ''}`) || (comma && !/\d\.\d/.test(`${a} ${b ?? ''}`));
    const to = (n) => written(valueOf(n, small) * times, unit, point);
    return to(a) + (b ? join + to(b) : '');
  };
  const lead = LEADS.exec(text);
  if (lead) {
    const [all, before, a, join, b, after = '', unit] = lead;
    const rest = text.slice(all.length);
    // The same amount in another measure, or more of it. After a thing ("2 tins (400 g)"), it's the size of each.
    return before + grow(a, join, b, unit) + after + (unit ? rest.replace(MORE, (_, sign, x, j, y, gap, u) => sign + grow(x, j, y, u) + gap + u) : rest);
  }
  const m = WITH_UNIT.exec(text);
  if (!m) return line;
  return text.slice(0, m.index) + m[1] + grow(m[2], m[3], m[4], m[6]) + m[5] + m[6] + text.slice(m.index + m[0].length);
}

/**
 * How many it serves: the first number of "4 people" or "4-6"; null when it doesn't say.
 * @returns {number | null}
 */
export function servesOf(said) {
  const n = Number(/\d+/.exec(said ?? '')?.[0]);
  return n > 0 && n <= 500 ? n : null;
}
