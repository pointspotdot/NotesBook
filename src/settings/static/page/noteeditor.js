// SPDX-License-Identifier: GPL-3.0-or-later
// Where a note is written: Markdown that looks like what it means. Only its look changes: the text is always the
// note's own, sign by sign. The signs (##, **, [[ ]]) are hidden, and come back where the cursor is.

import {
  Annotation, Compartment, Decoration, EditorSelection, EditorState, EditorView, Transaction, ViewPlugin, WidgetType, defaultKeymap, ensureSyntaxTree,
  history, historyKeymap, indentLess, indentMore, indentUnit, keymap, markdown, markdownKeymap, markdownLanguage, syntaxTree,
} from '../vendor/codemirror.js';

// --- What Obsidian adds to Markdown -------------------------------------------------------------------------

const Highlight = { resolve: 'Highlight', mark: 'HighlightMark' };
/** A sign that opens and closes on the same line: `%% … %%`, `[[ … ]]`. */
const span = (name, open, close, before) => ({
  name, before,
  parse(cx, next, pos) {
    if (next !== open.charCodeAt(0) || cx.slice(pos, pos + open.length) !== open) return -1;
    const rest = cx.slice(pos + open.length, cx.end);
    const end = rest.indexOf(close);
    if (end < 1 || rest.slice(0, end).includes('\n')) return -1;
    return cx.addElement(cx.elt(name, pos, pos + open.length + end + close.length));
  },
});
/** `%%` opened and not closed on its line: an aside, up to the line that closes it. */
const opensAside = (cx, line) => cx.depth === 1 && /^ {0,3}%%(?!.*%%)/.test(line.text);
const obsidian = {
  defineNodes: ['WikiLink', 'Embed', 'Comment2', 'Highlight', 'HighlightMark', { name: 'Aside', block: true }, { name: 'CardTitle', block: true }],
  parseBlock: [{
    name: 'Aside', before: 'IndentedCode',
    parse(cx, line) {
      if (!opensAside(cx, line)) return false;
      const from = cx.lineStart;
      for (let closed = false; ;) {
        const to = cx.lineStart + line.text.length;
        if (!cx.nextLine() || closed) return cx.addElement(cx.elt('Aside', from, to)), true;
        closed = line.text.includes('%%');
      }
    },
    endLeaf: opensAside,
  }, {
    // A card's title (`> [!tip] …`) is a line of its own, so that a table right below it is one.
    name: 'CardTitle', before: 'LinkReference',
    parse(cx, line) {
      if (cx.parentType().name !== 'Blockquote' || !/^\[![^\]\n]+\]/.test(line.text.slice(line.pos))) return false;
      const from = cx.lineStart + line.pos;
      const text = line.text.slice(line.pos);
      cx.addElement(cx.elt('CardTitle', from, from + text.length, cx.parser.parseInline(text, from)));
      cx.nextLine();
      return true;
    },
  }],
  parseInline: [
    span('Embed', '![[', ']]', 'Image'),
    span('WikiLink', '[[', ']]', 'Link'),
    span('Comment2', '%%', '%%', 'Emphasis'),
    {
      name: 'Highlight', after: 'Emphasis',
      parse(cx, next, pos) {
        if (next !== 61 || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61) return -1;
        const space = (s) => !s || /\s/.test(s);
        return cx.addDelimiter(Highlight, pos, pos + 2, !space(cx.slice(pos + 2, pos + 3)), !space(cx.slice(pos - 1, pos)));
      },
    },
  ],
};
export const language = () => markdown({ base: markdownLanguage, extensions: [obsidian], completeHTMLTags: false });

// --- What each part looks like ------------------------------------------------------------------------------

const INLINE = { StrongEmphasis: 'strong', Emphasis: 'em', Strikethrough: 'strike', InlineCode: 'code', Highlight: 'highlight' };
const SIGNS = new Set(['EmphasisMark', 'StrikethroughMark', 'CodeMark', 'HighlightMark']);
/** The HTML that only changes how letters look, as NotesBook's cards and some notes have it. */
const LETTERS = /^<\/?(b|strong|i|em|u|s|del|mark|small|span|sub|sup)(\s[^>]*)?>$/i;
const HTML_LOOKS = { b: 'strong', strong: 'strong', i: 'em', em: 'em', s: 'strike', del: 'strike', mark: 'highlight' };
/** `%%t12%%`: what NotesBook knows a task by, when the day's tasks were a plain list. */
const TASK_CODE = /^%%t\d+%%$/;
/** In a card, `%%…%%` is never words of the note: only NotesBook writes there. */
const inQuote = (node) => {
  for (let n = node.parent; n; n = n.parent) if (n.name === 'Blockquote') return true;
  return false;
};
const OPENS = /^(https?|obsidian):\/\//i;
const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i;
/** A size as Obsidian writes it, after the last bar: "300" or "300x200". */
const SIZE = /^(?:([^]*?)\\?\|)?[ \t]*(\d{1,4})(?:x(\d{1,4}))?[ \t]*$/;
const decoded = (address) => {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
};
/** What a Markdown image names: a web address, or an image of the vault. Null for what isn't shown. */
const imageAt = (address) => (/^https:\/\//i.test(address) ? { url: address } : !/^[a-z][a-z\d+.-]+:/i.test(address) && IMAGE.test(decoded(address)) ? { name: decoded(address) } : null);
/** Its words and its size, from what is written beside it. */
const described = (words) => {
  const [, before = '', width, height] = SIZE.exec(words) ?? [];
  return width ? { alt: before.trim(), width: Number(width), ...(height ? { height: Number(height) } : {}) } : { alt: words.trim() };
};
/** A place to mark, as a game's sheets have them: free or marked. */
const PIP = /\[([○●])\](?!\()/g;
const NO_PIPS = new Set(['FencedCode', 'CodeBlock', 'InlineCode', 'Comment2', 'Aside', 'Comment', 'WikiLink']);

// --- Tables -------------------------------------------------------------------------------------------------

/**
 * A table's rows, each with its cells (between the bars), and how wide each column is, in %. The line of dashes has no
 * cells. Null for one that is left as it's written: inside a list. In a quote (`quoted`), as NotesBook's cards have
 * them, a row starts after the quote's signs, and names that are all empty aren't shown.
 */
function grid(doc, node) {
  const quoted = node.parent?.name === 'Blockquote';
  if (!quoted && node.parent?.name !== 'Document') return null;
  const rows = [];
  const wide = [];
  for (let part = node.firstChild; part; part = part.nextSibling) {
    if (part.name === 'QuoteMark') continue;
    const { from: line, to } = doc.lineAt(part.from);
    const from = quoted ? part.from : line;
    if (part.name === 'TableDelimiter') {
      rows.push({ line, from, to, dashes: true, cells: [], bars: [] });
      continue;
    }
    const bars = part.getChildren('TableDelimiter').map((b) => b.from);
    const cells = [];
    let at = from;
    for (const bar of [...bars, to]) {
      // Before the first bar and after the last one there is a cell only when something is written.
      if ((at !== from && bar !== to) || doc.sliceString(at, bar).trim()) cells.push({ from: at, to: bar });
      at = bar + 1;
    }
    const head = !rows.length;
    cells.forEach((c, i) => {
      const words = doc.sliceString(c.from, c.to).trim().replace(/\[\[(?:[^\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/\*\*|\[(?=[○●])/g, '');
      if (head || i < wide.length) wide[i] = Math.min(30, Math.max(wide[i] ?? 6, words.length));
    });
    if (quoted && head && !/[^|\s]/.test(doc.sliceString(from, to))) rows.push({ line, from, to, dashes: true, cells: [], bars: [] });
    else rows.push({ line, from, to, head, cells, bars });
  }
  const all = wide.reduce((a, b) => a + b, 0);
  return { from: node.from, to: node.to, quoted, rows, widths: wide.map((n) => Math.floor((n / all) * 9950) / 100) };
}

/** The table at this place, the row and the cell (-1 between two), or null. */
function cellAt(state, pos) {
  const line = state.doc.lineAt(pos);
  if (!line.text.includes('|')) return null;
  for (let n = syntaxTree(state).resolveInner(line.from, 1); n; n = n.parent) {
    if (n.name !== 'Table') continue;
    const table = grid(state.doc, n);
    // The keys that go from cell to cell are for a table of one's own.
    if (table?.quoted) return null;
    const row = table ? table.rows.findIndex((r) => r.from === line.from) : -1;
    return row < 0 ? null : { table, row, cell: table.rows[row].cells.findIndex((c) => c.from <= pos && c.to >= pos) };
  }
  return null;
}

/** A cell's words selected, to write over them; an empty one gets the cursor. */
function inCell(state, { from, to }) {
  const text = state.sliceDoc(from, to);
  if (!text.trim()) return EditorSelection.cursor(Math.min(to, from + 1));
  return EditorSelection.range(from + text.length - text.trimStart().length, from + text.trimEnd().length);
}

/** Tab goes to the next cell; on the last one it leaves the table. */
const nextCell = (way) => (view) => {
  const { state } = view;
  const here = cellAt(state, state.selection.main.head);
  if (!here) return false;
  const all = here.table.rows.flatMap((r) => r.cells);
  const to = all[all.indexOf(here.table.rows[here.row].cells[here.cell]) + way];
  const past = way > 0 ? Math.min(state.doc.length, here.table.to + 1) : Math.max(0, here.table.from - 1);
  view.dispatch({ selection: to ? EditorSelection.create([inCell(state, to)]) : { anchor: past }, scrollIntoView: true });
  return true;
};

/** Enter goes to the cell below; on the last row it adds one. */
function cellBelow(view) {
  const { state } = view;
  const here = cellAt(state, state.selection.main.head);
  if (!here || here.cell < 0 || state.readOnly) return false;
  const { rows, widths } = here.table;
  const below = rows.slice(here.row + 1).find((r) => !r.dashes);
  if (below) {
    view.dispatch({ selection: EditorSelection.create([inCell(state, below.cells[Math.min(here.cell, below.cells.length - 1)] ?? below)]), scrollIntoView: true });
    return true;
  }
  const { to } = rows.at(-1);
  view.dispatch({ changes: { from: to, insert: `\n|${'  |'.repeat(widths.length)}` }, selection: { anchor: to + 3 + 3 * Math.min(here.cell, widths.length - 1) }, scrollIntoView: true, userEvent: 'input' });
  return true;
}

/** Rubbing out stops at the edge of its cell: the bar next to it isn't seen. */
const keepsBar = (way) => ({ state }) => {
  const { main } = state.selection;
  const here = main.empty ? cellAt(state, main.head) : null;
  if (!here || here.cell < 0) return false;
  const c = here.table.rows[here.row].cells[here.cell];
  return !(way < 0 ? state.sliceDoc(c.from, main.head) : state.sliceDoc(main.head, c.to)).trim();
};

/** The cursor is always in a cell, never beside a bar that isn't seen nor in the line of dashes. */
const staysInCells = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || tr.selection.ranges.length > 1 || !tr.selection.main.empty) return tr;
  const { head } = tr.selection.main;
  const state = tr.startState;
  const here = cellAt(state, head);
  if (!here || here.cell >= 0) return tr;
  const was = state.selection.main.head;
  const row = here.table.rows[here.row];
  let to;
  if (row.dashes) {
    const next = was < head ? here.table.rows[here.row + 1]?.cells[0]?.from ?? Math.min(state.doc.length, here.table.to + 1) : here.table.rows[0].cells.at(-1)?.to;
    to = next ?? head;
  } else if (!row.cells.length) return tr;
  else {
    const first = head < row.cells[0].from;
    to = first ? row.cells[0].from : row.cells.at(-1).to;
    // It was there already: it's on its way out of the row.
    if (to === was) {
      const past = here.table.rows[here.row + (first ? -1 : 1)];
      const over = past?.dashes ? here.table.rows[here.row + (first ? -2 : 2)] : past;
      to = over ? (first ? over.cells.at(-1)?.to : over.cells[0]?.from) ?? to : first ? Math.max(0, here.table.from - 1) : Math.min(state.doc.length, here.table.to + 1);
    }
  }
  return [tr, { selection: { anchor: to }, sequential: true }];
});

/**
 * How the text from `from` to `to` looks, as { from, to, ... } with one of: `line` (a class for the whole line),
 * `text` (a class for these letters, `link` when they open something), `hide`, `bullet` or `box` (a task's, and
 * whether it's ticked), `newLine` (a `<br>`), `pip` (a place to mark), `image` (in place of its signs or, while they're in sight, after them) or `cell` (its width, in %). `touched(from, to)` says if the cursor is there: then the signs stay in sight.
 */
export function looks(state, from, to, touched, tree = syntaxTree(state)) {
  const out = [];
  const { doc } = state;
  const lines = (node, cls) => {
    for (let at = doc.lineAt(Math.max(node.from, from)); ; at = doc.line(at.number + 1)) {
      out.push({ from: at.from, to: at.from, line: cls });
      if (at.to >= Math.min(node.to, to) || at.number === doc.lines) return;
    }
  };
  const hide = (a, b) => a < b && out.push({ from: a, to: b, hide: true });
  const lineTouched = (pos) => touched(doc.lineAt(pos).from, doc.lineAt(pos).to);
  const noPips = [];
  tree.iterate({ from, to, enter(ref) {
    const { name } = ref;
    const node = ref.node;
    if (NO_PIPS.has(name)) noPips.push(node);
    // Words over a lone `-` are a list being started, not a title.
    const dash = (n) => n?.name.startsWith('Setext') && n.lastChild.to - n.lastChild.from === 1 && doc.sliceString(n.lastChild.from, n.lastChild.to) === '-';
    if (dash(node)) return;
    const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
    if (heading) return void lines(node, `h${heading[1]}`);
    if (INLINE[name]) {
      out.push({ from: node.from, to: node.to, text: INLINE[name] });
      return;
    }
    if (name === 'HeaderMark') {
      const line = doc.lineAt(node.from);
      if (dash(node.parent)) {
        out.push({ from: line.from, to: line.from, line: 'item deep1' });
        if (touched(line.from, line.to)) out.push({ from: line.from, to: line.to, text: 'lead' });
        else out.push({ from: line.from, to: Math.min(line.to, node.to + 1), bullet: true });
      } else if (node.parent?.name.startsWith('Setext') || touched(line.from, line.to)) out.push({ from: node.from, to: node.to, text: 'sign' });
      else if (node.from === node.parent.from) hide(node.from, Math.min(line.to, node.to + /^[ \t]*/.exec(doc.sliceString(node.to, line.to))[0].length));
      else hide(node.from, node.to);
    } else if (SIGNS.has(name)) {
      if (node.parent?.name === 'FencedCode' || touched(node.parent.from, node.parent.to)) out.push({ from: node.from, to: node.to, text: 'sign' });
      else hide(node.from, node.to);
    } else if (name === 'Escape') {
      if (!touched(node.from, node.to)) hide(node.from, node.from + 1);
    } else if (name === 'Embed') {
      const [, file, words = ''] = /^([^|]*?)(?:\\?\|([^]*))?$/.exec(doc.sliceString(node.from + 3, node.to - 2));
      const at = file.split('#')[0].trim();
      const raw = touched(node.from, node.to);
      if (IMAGE.test(at)) out.push({ from: node.from, to: node.to, image: { name: at, ...described(words) }, raw });
      else {
        // Another note or a PDF: a link to it.
        out.push({ from: node.from, to: node.to, text: 'link', link: { note: file.trim() }, raw });
        if (!raw) {
          hide(node.from, node.from + 3);
          hide(node.to - 2, node.to);
        }
      }
      return false;
    } else if (name === 'Image') {
      const url = node.getChild('URL');
      const [open, close] = node.getChildren('LinkMark');
      const image = url && close && imageAt(doc.sliceString(url.from, url.to).replace(/^<|>$/g, ''));
      if (!image || doc.lineAt(node.from).to < node.to) return;
      out.push({ from: node.from, to: node.to, image: { ...image, ...described(doc.sliceString(open.to, close.from)) }, raw: touched(node.from, node.to) });
      return false;
    } else if (name === 'WikiLink') {
      const inside = doc.sliceString(node.from + 2, node.to - 2);
      const bar = inside.indexOf('|');
      const raw = touched(node.from, node.to);
      out.push({ from: node.from, to: node.to, text: 'link', link: { note: (bar < 0 ? inside : inside.slice(0, bar).replace(/\\$/, '')).trim() }, raw });
      if (!raw) {
        hide(node.from, node.from + 2 + (inside.slice(bar + 1).trim() ? bar + 1 : 0));
        hide(node.to - 2, node.to);
      }
      return false;
    } else if (name === 'Link') {
      // [text] alone is only text.
      const url = node.getChild('URL');
      const [open, close] = node.getChildren('LinkMark');
      if (!url || !close) return;
      const raw = touched(node.from, node.to);
      const address = doc.sliceString(url.from, url.to).replace(/^<|>$/g, '');
      // An address with nothing before it is a note's or a PDF's path.
      const note = !/^[a-z][a-z\d+.-]+:/i.test(address) && /\.(md|pdf)(#.*)?$/i.test(decoded(address)) ? decoded(address).replace(/\.md(?=#|$)/i, '') : null;
      out.push({ from: node.from, to: node.to, text: 'link', ...(OPENS.test(address) ? { link: { url: address } } : note ? { link: { note } } : {}), raw });
      if (!raw && close.from > open.to && doc.lineAt(close.from).to >= node.to) {
        hide(open.from, open.to);
        hide(close.from, node.to);
      }
    } else if (name === 'URL') {
      if (node.parent?.name === 'Link' || node.parent?.name === 'Image') return;
      const address = doc.sliceString(node.from, node.to);
      out.push({ from: node.from, to: node.to, text: 'link', ...(OPENS.test(address) ? { link: { url: address } } : {}), raw: touched(node.from, node.to) });
    } else if (name === 'ListMark') {
      const line = doc.lineAt(node.from);
      let deep = 0;
      for (let p = node.parent; p; p = p.parent) if (p.name === 'ListItem') deep++;
      const task = node.parent?.getChild('Task')?.getChild('TaskMarker');
      const end = task && task.to <= line.to ? task.to : node.to;
      const text = Math.min(line.to, end + 1);
      const drawn = (task && end === task.to) || node.parent?.parent?.name === 'BulletList';
      // The dot or the box takes the place of all that comes before the words. Inside a quote its own signs come first.
      const alone = !doc.sliceString(line.from, node.from).trim();
      const start = alone ? line.from : node.from;
      const raw = !drawn || touched(start, end);
      if (alone) {
        out.push({ from: line.from, to: line.from, line: `item deep${Math.min(deep, 6)}` });
        if (raw) out.push({ from: line.from, to: text, text: 'lead' });
      }
      if (task && end === task.to) {
        const ticked = /x/i.test(doc.sliceString(task.from, task.to));
        if (ticked) out.push({ from: line.from, to: line.from, line: 'ticked' });
        if (!raw) out.push({ from: start, to: text, box: true, ticked });
      } else if (!raw) out.push({ from: start, to: text, bullet: true });
    } else if (name === 'Blockquote') {
      const first = doc.lineAt(node.from);
      const callout = /^[ \t]*(?:>[ \t]*)+\[!([^\]\n]+)\][+-]?[ \t]*/.exec(first.text);
      // One inside another has only its title: the look is the outer one's.
      if (node.parent?.name !== 'Blockquote') lines(node, callout ? 'quote callout' : 'quote');
      if (callout) {
        out.push({ from: first.from, to: first.from, line: 'title' });
        // Without a title of its own, its kind is the title.
        if (!lineTouched(first.from) && callout[0].length < first.length) hide(first.from + first.text.indexOf('[!'), first.from + callout[0].length);
      }
    } else if (name === 'QuoteMark') {
      const after = doc.sliceString(node.to, node.to + 1) === ' ' ? 1 : 0;
      if (lineTouched(node.from)) out.push({ from: node.from, to: node.to, text: 'sign' });
      else hide(node.from, node.to + after);
    } else if (name === 'HorizontalRule') {
      if (!lineTouched(node.from)) {
        lines(node, 'rule');
        hide(node.from, node.to);
      }
    } else if (name === 'FencedCode' || name === 'CodeBlock') lines(node, 'mono');
    else if (name === 'Table') {
      const table = grid(doc, node);
      if (!table) return void lines(node, 'mono');
      for (const row of table.rows) {
        if (row.to < from || row.from > to) continue;
        out.push({ from: row.line, to: row.line, line: row.dashes ? 'dashes' : row.head ? 'cells names' : 'cells' });
        if (row.dashes) hide(row.from, row.to);
        for (const bar of row.bars) hide(bar, bar + 1);
        row.cells.forEach((c, i) => {
          out.push({ from: c.from, to: c.to, cell: table.widths[i] ?? 10 });
          // The space before the words would push them to a second line in a narrow column.
          if (/^ \S/.test(doc.sliceString(c.from, c.from + 2)) && c.to > c.from + 1) hide(c.from, c.from + 1);
        });
      }
    } else if (name === 'Aside') lines(node, 'sign');
    else if (name === 'HTMLTag' && /^<br\s*\/?>$/i.test(doc.sliceString(node.from, node.to))) out.push(touched(node.from, node.to) ? { from: node.from, to: node.to, text: 'sign' } : { from: node.from, to: node.to, newLine: true });
    else if (name === 'HTMLTag' && /^<img\s/i.test(doc.sliceString(node.from, node.from + 5))) {
      const said = (key) => new RegExp(`\\s${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(doc.sliceString(node.from, node.to))?.slice(1).find((v) => v !== undefined) ?? '';
      const image = imageAt(said('src'));
      if (!image || doc.lineAt(node.from).to < node.to) return void out.push({ from: node.from, to: node.to, text: 'sign' });
      const width = /^\d{1,4}$/.test(said('width')) ? { width: Number(said('width')) } : {};
      out.push({ from: node.from, to: node.to, image: { ...image, alt: said('alt'), ...width, ...(/^left$/i.test(said('align')) ? { left: true } : {}) }, raw: touched(node.from, node.to) });
    } else if (name === 'HTMLTag' && LETTERS.test(doc.sliceString(node.from, node.to))) {
      // `<b>`, `<span class="nb-habit">`: how the letters between them look, and not something to read.
      if (touched(node.from, node.to)) out.push({ from: node.from, to: node.to, text: 'sign' });
      else hide(node.from, node.to);
      const [, tag, rest] = /^<(\w+)([^>]*)>/.exec(doc.sliceString(node.from, node.to)) ?? [];
      const look = tag && (HTML_LOOKS[tag.toLowerCase()] ?? (/\bnb-habit\b/.test(rest) ? (/\bnb-done\b/.test(rest) ? 'habit done' : 'habit') : ''));
      if (!look) return;
      for (let n = node.nextSibling; n; n = n.nextSibling) {
        if (n.name !== 'HTMLTag' || doc.sliceString(n.from, n.to).toLowerCase() !== `</${tag.toLowerCase()}>`) continue;
        if (n.from > node.to) out.push({ from: node.to, to: n.from, text: look });
        return;
      }
    } else if (name === 'Comment2' && (inQuote(node) || TASK_CODE.test(doc.sliceString(node.from, node.to))) && !lineTouched(node.from)) hide(node.from, node.to);
    else if (name === 'Comment2' || name === 'HTMLTag' || name === 'Comment') out.push({ from: node.from, to: node.to, text: 'sign' });
  } });
  for (const m of doc.sliceString(from, to).matchAll(PIP)) {
    const at = from + m.index;
    if (!touched(at, at + 3) && !noPips.some((n) => n.from <= at && n.to > at)) out.push({ from: at, to: at + 3, pip: true, marked: m[1] === '●' });
  }
  return out;
}

// --- What a note says twice ----------------------------------------------------------------------------------

const LEFT_OFF = /^#{1,6}\s+(where i left off|onde parei|onde fiquei)\s*$/i;
const HAS_ITS_PLACE = /^\s*(?:[-*+]\s+)?(?:(?:rows?|rounds?|carreiras?|voltas?)(?:\s*\/\s*(?:rounds?|voltas?))?|(?:to )?remember|(?:a )?lembrar|lembra-te|n[ãa]o esquecer)\s*:/i;

const plain = (s) => s.normalize('NFC').trim().toLowerCase();
/** The sign a title has before the note's name ("# ᚠ Fehu" in Fehu): an icon, or a letter of another script. */
export const signBefore = (heading, title) => {
  const m = /^([^\p{Script=Latin}\p{N}\p{P}\s]\S{0,6})\s+(.+)$/u.exec(heading.normalize('NFC').trim());
  return m && plain(m[2]) === plain(title) ? m[1] : '';
};

/** What isn't only words: a list, a table, a picture, code, an aside. */
const NOT_WORDS = /^\s*(?:[-*+]\s|\d+[.)]\s|```|~~~|!\[|\||<|%%)/;
/**
 * What a note says one is, between its title and its first part: the lines it's in (`first` to `last`), where its words
 * start (`at`), and its paragraphs, out of the card they can be in (`> [!abstract] Title`). Null when there is none, when
 * no part comes after it (it's all the note says), and when there is more in it than words.
 * @param {string} text the note's, without its properties
 * @returns {{ first: number, last: number, at: number, title: string, says: string[] } | null}
 */
export function definitionIn(text) {
  const lines = text.split('\n');
  let first = lines.findIndex((l) => l.trim());
  if (first >= 0 && /^# /.test(lines[first])) first = lines.findIndex((l, i) => i > first && l.trim());
  const part = lines.findIndex((l) => /^##+\s/.test(l));
  if (first < 0 || part <= first) return null;
  const last = lines.findLastIndex((l, i) => i < part && l.trim());
  const its = lines.slice(first, last + 1).map((l) => l.trimEnd().replace(/^ {0,3}>[ \t]?/, ''));
  const card = /^\[![^\]]+\][+-]?[ \t]*(.*)$/.exec(its[0]);
  if (card) its[0] = '';
  if (its.some((l) => NOT_WORDS.test(l) || /^#{1,6}\s/.test(l))) return null;
  const says = its.join('\n').split(/\n\s*\n/).map((p) => p.trim().replace(/\s*\n\s*/g, ' ')).filter(Boolean);
  if (!says.length) return null;
  const words = first + its.findIndex((l) => l.trim());
  const at = lines.slice(0, words).reduce((n, l) => n + l.length + 1, 0) + lines[words].length - lines[words].replace(/^ {0,3}>[ \t]?/, '').length;
  return { first, last, at, title: card?.[1].trim() ?? '', says };
}

/**
 * The lines that aren't shown, as { from, end, to }: `end` is where the last one ends, and `to` where the next one
 * starts. They are the title, when it's the page's own (`title`); the asides (%% … %%) that have lines of their own; and,
 * with `leftOff`, the row and what to remember, which the page shows in another place. `days` are the lists of days
 * ({ query }) and the heatmaps ({ query, heat }) drawn in place of their code. What the cursor (`at`) is in the middle of is always shown.
 * `part`: a part of NotesBook's that the page has in another place, which goes with its heading. `definition`: what the
 * note says one is (definitionIn) is in a box of the page.
 */
export function untold(text, { title, leftOff = false, days = [], part = '', definition = false } = {}, at = -1) {
  const lines = text.split('\n');
  const starts = [0];
  for (const l of lines) starts.push(starts.at(-1) + l.length + 1);
  const hide = new Array(lines.length).fill(false);
  const blank = (i) => !lines[i].trim();
  const out = [];
  const first = lines.findIndex((l) => l.trim());
  if (title && first >= 0 && /^# /.test(lines[first]) && (plain(lines[first].slice(2)) === plain(title) || signBefore(lines[first].slice(2), title))) for (let i = 0; i <= first; i++) hide[i] = true;
  const its = definition ? definitionIn(text) : null;
  for (let i = its?.first ?? 0; i <= (its?.last ?? -1); i++) hide[i] = true;
  const partFrom = part ? lines.indexOf(`%% vault-sync:start ${part} %%`) : -1;
  const partTo = lines.indexOf(`%% vault-sync:end ${part} %%`);
  if (partFrom >= 0 && partTo > partFrom) {
    const above = lines.findLastIndex((l, i) => i < partFrom && l.trim());
    for (let i = above >= 0 && /^#{1,6}\s/.test(lines[above]) ? above : partFrom; i <= partTo; i++) hide[i] = true;
  }
  let section = null;
  const closes = () => {
    // Nothing else was written there: its heading goes too.
    if (section?.some((i) => hide[i]) && section.slice(1).every((i) => hide[i] || blank(i))) hide[section[0]] = true;
    section = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (fence) {
      const close = lines.findIndex((l, n) => n > i && l.trim().startsWith(fence[1]) && !l.trim().slice(fence[1].length).replaceAll(fence[1][0], ''));
      const last = close < 0 ? lines.length - 1 : close;
      const code = fence[2].trim();
      const list = close > 0 && (code === 'dataview' || code === 'heatmap-tracker') ? days.find((d) => Boolean(d.heat) === (code !== 'dataview') && d.query === lines.slice(i + 1, close).join('\n')) : null;
      if (list) out.push({ from: starts[i], end: starts[close] + lines[close].length, to: Math.min(text.length, starts[close + 1]), days: list });
      for (let n = i; n <= last; n++) section?.push(n);
      i = last;
      continue;
    }
    if (/^#{1,6}\s/.test(lines[i])) {
      closes();
      if (leftOff && LEFT_OFF.test(lines[i].trim())) section = [];
    }
    section?.push(i);
    if (section && HAS_ITS_PLACE.test(lines[i])) hide[i] = true;
    else if (/^ {0,3}%%(?!%)/.test(lines[i])) {
      const rest = lines[i].trim().slice(2);
      const last = rest.includes('%%') ? i : lines.findIndex((l, n) => n > i && l.includes('%%'));
      // Only when nothing comes after the sign that closes it.
      if (last < 0 || !(last === i ? rest : lines[last]).trimEnd().endsWith('%%') || (last === i && rest.indexOf('%%') !== rest.length - 2)) continue;
      for (; ; i++) {
        hide[i] = true;
        if (i === last) break;
        section?.push(i + 1);
      }
    }
  }
  closes();
  // A gap that stood around them doesn't stay open, and the last line of a note is always there to write on.
  for (let i = 1, before = null; i <= lines.length; i++) {
    if (!hide[i - 1]) before = i - 1;
    if (i < lines.length && !hide[i] && blank(i) && hide[i - 1] && (before === null || blank(before))) hide[i] = true;
  }
  hide[lines.length - 1] = false;
  for (let i = 0; i < lines.length; i++) {
    if (!hide[i]) continue;
    const from = starts[i];
    while (hide[i + 1]) i++;
    out.push({ from, end: starts[i] + lines[i].length, to: starts[i + 1] });
  }
  return out.filter((r) => r.from < r.end && !(at > r.from && at < r.to)).sort((a, b) => a.from - b.from);
}

/** The days of a list, in place of its code. */
class Days extends WidgetType {
  constructor(list, draw) {
    super();
    Object.assign(this, { draw, list, key: JSON.stringify(list) });
  }
  eq(other) {
    return other.key === this.key;
  }
  toDOM() {
    return this.draw(this.list);
  }
  ignoreEvent() {
    return true;
  }
}

/** Keeps what isn't shown out of sight and out of reach: the cursor goes past it, and typing beside it can't change it. */
function tidied(options) {
  const known = new WeakMap();
  const at = (state) => {
    if (!known.has(state)) known.set(state, untold(state.doc.toString(), options, state.selection.main.head));
    return known.get(state);
  };
  return [
    // Line by line, each still on the page without any height. A block in place of them all would be simpler, but typing
    // on the line before one makes CodeMirror go round for ever (isAtDocEnd, in view 6.44.4).
    EditorView.decorations.compute(['doc', 'selection'], (state) => Decoration.set(at(state).flatMap((r) => {
      const all = [];
      for (let line = state.doc.lineAt(r.from); ; line = state.doc.line(line.number + 1)) {
        const drawn = r.days && line.from === r.from;
        all.push(Decoration.line({ class: drawn ? 'in-place' : 'untold' }).range(line.from));
        if (drawn) all.push(Decoration.replace({ widget: new Days(r.days, options.draw) }).range(line.from, line.to));
        if (line.to >= r.end) return all;
      }
    }))),
    EditorView.atomicRanges.of((view) => Decoration.set(at(view.state).map((r) => Decoration.replace({}).range(r.from, r.to)))),
    EditorState.transactionFilter.of((tr) => {
      if (tr.annotation(fromFile)) return tr;
      const all = at(tr.startState);
      const { main } = tr.startState.selection;
      if (tr.docChanged) {
        // What is selected from one side to the other goes whole.
        if (!main.empty) return tr;
        let bad = false;
        tr.changes.iterChanges((from, to, _a, _b, text) => {
          bad ||= all.some((r) => (from < r.to && to >= r.from) || (from === r.end && r.end === r.to && !/^\n/.test(text.toString())));
        });
        return bad ? [] : tr;
      }
      if (!tr.selection?.main.empty) return tr;
      const { head } = tr.selection.main;
      const r = all.find((x) => head >= x.from && head < x.to);
      return r ? [tr, { selection: { anchor: main.head >= r.to && r.from > 0 ? r.from - 1 : r.to }, sequential: true }] : tr;
    }),
  ];
}

class Bullet extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const dot = document.createElement('span');
    dot.className = 'lead bullet';
    dot.textContent = '•';
    return dot;
  }
}

class Box extends WidgetType {
  constructor(ticked, label) {
    super();
    Object.assign(this, { ticked, label });
  }
  eq(other) {
    return other.ticked === this.ticked && other.label === this.label;
  }
  toDOM(view) {
    const box = document.createElement('input');
    Object.assign(box, { type: 'checkbox', checked: this.ticked, className: 'box', tabIndex: -1 });
    box.setAttribute('aria-label', this.label);
    // The note decides how it looks: the click only changes the note.
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => {
      e.preventDefault();
      tick(view, view.posAtDOM(lead));
    });
    const lead = document.createElement('span');
    lead.className = 'lead';
    lead.append(box);
    return lead;
  }
  ignoreEvent() {
    return true;
  }
}

class Pip extends WidgetType {
  constructor(marked, label) {
    super();
    Object.assign(this, { marked, label });
  }
  eq(other) {
    return other.marked === this.marked && other.label === this.label;
  }
  toDOM(view) {
    const pip = document.createElement('span');
    pip.className = this.marked ? 'pip marked' : 'pip';
    for (const [k, v] of Object.entries({ role: 'checkbox', 'aria-checked': this.marked, 'aria-label': this.label })) pip.setAttribute(k, v);
    pip.addEventListener('mousedown', (e) => e.preventDefault());
    pip.addEventListener('click', () => {
      const at = view.posAtDOM(pip) + 1;
      const now = view.state.sliceDoc(at, at + 1);
      if (!view.state.readOnly && /[○●]/.test(now)) view.dispatch({ changes: { from: at, to: at + 1, insert: now === '○' ? '●' : '○' }, userEvent: 'input' });
    });
    return pip;
  }
  ignoreEvent() {
    return true;
  }
}

class NewLine extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    return document.createElement('br');
  }
}

class NoWords extends WidgetType {
  constructor(width) {
    super();
    this.width = width;
  }
  eq(other) {
    return other.width === this.width;
  }
  toDOM() {
    const cell = document.createElement('span');
    cell.className = 'cell';
    cell.style.width = `${this.width}%`;
    return cell;
  }
}

/** The height of a rule: an image takes a whole number of them, for the words after it to sit on the lines. */
const RULE = 32;
/** How high each image was drawn: drawn again, the note doesn't jump while it's read. */
const heights = new Map();

class Picture extends WidgetType {
  constructor(image, words) {
    super();
    Object.assign(this, { image, words, key: JSON.stringify([image, words.from]) });
  }
  eq(other) {
    return other.key === this.key;
  }
  toDOM(view) {
    const { url, name, alt, width, height, left } = this.image;
    const box = document.createElement('span');
    box.className = left ? 'picture left' : 'picture';
    const img = document.createElement('img');
    Object.assign(img, { alt: alt || name || '', draggable: false, referrerPolicy: 'no-referrer', src: url ?? this.words.src(name) });
    if (width) img.style.width = `${width}px`;
    if (height) img.style.height = `${height}px`;
    if (!width) img.classList.add('whole');
    const at = heights.get(this.key);
    if (at) box.style.height = `${at}px`;
    // Its size is known when it comes, and changes with the paper's.
    this.sees = new ResizeObserver(() => requestAnimationFrame(() => {
      if (!img.offsetHeight || !img.naturalWidth) return;
      const now = Math.ceil((img.offsetHeight + 8) / RULE) * RULE;
      heights.set(this.key, now);
      if (box.style.height !== `${now}px`) box.style.height = `${now}px`;
      view.requestMeasure();
    }));
    this.sees.observe(img);
    img.addEventListener('load', () => view.requestMeasure());
    img.addEventListener('error', () => {
      box.className = 'picture none';
      box.style.height = '';
      box.textContent = this.words.none(alt || (name ?? url).split('/').at(-1));
      view.requestMeasure();
    });
    box.append(img);
    box.sees = this.sees;
    return box;
  }
  destroy(dom) {
    dom.sees?.disconnect();
  }
  /** A click puts the cursor beside it, and what is written comes into sight. */
  ignoreEvent() {
    return false;
  }
}

/** Ticks the task on this line, or unticks it. */
function tick(view, pos) {
  const line = view.state.doc.lineAt(pos);
  const m = /^([ \t>]*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])\]/.exec(line.text);
  if (!m || view.state.readOnly) return false;
  const at = line.from + m[1].length;
  view.dispatch({ changes: { from: at, to: at + 1, insert: m[2] === ' ' ? 'x' : ' ' }, userEvent: 'input' });
  return true;
}

function decorations(view, label, mark, pictures, untolds) {
  const { state } = view;
  const touched = (from, to) => view.hasFocus && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
  const hidden = untolds(state);
  const all = [];
  const cells = [];
  let done = -1;
  for (const { from, to } of view.visibleRanges) {
    const start = Math.max(state.doc.lineAt(from).from, done + 1);
    const end = state.doc.lineAt(to).to;
    if (start > end) continue;
    done = end;
    for (const x of looks(state, start, end, touched)) {
      if (hidden.some((r) => x.from <= r.end && x.to >= r.from)) continue;
      if (x.line) all.push(Decoration.line({ class: x.line }).range(x.from));
      else if (x.hide) all.push(Decoration.replace({}).range(x.from, x.to));
      else if (x.bullet) all.push(Decoration.replace({ widget: new Bullet() }).range(x.from, x.to));
      else if (x.box) all.push(Decoration.replace({ widget: new Box(x.ticked, label) }).range(x.from, x.to));
      else if (x.pip) all.push(Decoration.replace({ widget: new Pip(x.marked, mark) }).range(x.from, x.to));
      else if (x.newLine) all.push(Decoration.replace({ widget: new NewLine() }).range(x.from, x.to));
      else if (x.image) {
        const widget = new Picture(x.image, pictures);
        if (x.raw) all.push(Decoration.mark({ class: 'sign' }).range(x.from, x.to), Decoration.widget({ widget, side: 1 }).range(x.to));
        else all.push(Decoration.replace({ widget }).range(x.from, x.to));
      } else if (x.cell) {
        if (x.from < x.to) cells.push(Decoration.mark({ class: 'cell', inclusive: true, attributes: { style: `width: ${x.cell}%` } }).range(x.from, x.to));
        else all.push(Decoration.widget({ widget: new NoWords(x.cell), side: 1 }).range(x.from));
      } else if (x.from < x.to) {
        const opens = x.link?.url ? { 'data-url': x.link.url } : x.link?.note ? { 'data-note': x.link.note } : {};
        all.push(Decoration.mark({ class: x.text, inclusive: false, attributes: { ...opens, ...(x.raw ? { 'data-raw': '' } : {}) } }).range(x.from, x.to));
      }
    }
  }
  return { all: Decoration.set(all, true), cells: Decoration.set(cells, true) };
}

const pretty = (label, mark, pictures, untolds) => ViewPlugin.fromClass(class {
  constructor(view) {
    this.looks = decorations(view, label, mark, pictures, untolds);
  }
  update(u) {
    // Not in the middle of an accent or a word being composed: changing what's around it would break it.
    if (u.view.composing && u.docChanged) this.looks = { all: this.looks.all.map(u.changes), cells: this.looks.cells.map(u.changes) };
    else if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || u.transactions.some((t) => t.reconfigured) || syntaxTree(u.startState) !== syntaxTree(u.state)) this.looks = decorations(u.view, label, mark, pictures, untolds);
  }
}, {
  // The cells go around everything else, so that each stays in one piece.
  provide: (plugin) => [
    EditorView.decorations.of((view) => view.plugin(plugin)?.looks.all ?? Decoration.none),
    EditorView.outerDecorations.of((view) => view.plugin(plugin)?.looks.cells ?? Decoration.none),
  ],
});

// --- Keys ---------------------------------------------------------------------------------------------------

/** Puts signs around what's selected, or takes them away. */
export const around = (sign) => ({ state, dispatch }) => {
  if (state.readOnly) return false;
  const n = sign.length;
  dispatch(state.update(state.changeByRange((r) => {
    if (state.sliceDoc(r.from - n, r.from) === sign && state.sliceDoc(r.to, r.to + n) === sign) {
      return { changes: [{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }], range: EditorSelection.range(r.from - n, r.to - n) };
    }
    return { changes: [{ from: r.from, insert: sign }, { from: r.to, insert: sign }], range: EditorSelection.range(r.from + n, r.to + n) };
  }), { userEvent: 'input' }));
  return true;
};

const inList = (state) => state.selection.ranges.every((r) => /^[ \t>]*([-*+]|\d+[.)])([ \t]|$)/.test(state.doc.lineAt(r.head).text));
/** Tab moves a list's items; anywhere else it leaves the note, as in any page. */
const listOnly = (command) => (view) => inList(view.state) && command(view);

// --- The box ------------------------------------------------------------------------------------------------

/** Set on what comes from the file: it isn't typing, and Ctrl+Z must not take it away. */
const fromFile = Annotation.define();

/** Used like a text box: `value`, `readOnly`, and the events 'input' (typed here), 'change' (left) and composition's. */
export class NoteBox extends EventTarget {
  /**
   * `pictures` is { src(name), none(name), from }: an image's address, what is said when it isn't there, and whose note it
   * is; `keep(file)` keeps an image and gives what its link says, or null when it couldn't.
   */
  constructor({ label, task, mark, open, pictures, keep }) {
    super();
    this.keep = keep;
    this.places = new Set();
    this.coming = Promise.resolve();
    this.been = false;
    this.lock = new Compartment();
    this.tidying = new Compartment();
    this.options = null;
    const say = (type) => () => void this.dispatchEvent(new Event(type));
    const follow = (link, e) => {
      e.preventDefault();
      open(link);
      return true;
    };
    const nonce = document.querySelector('meta[name="style-nonce"]')?.content;
    this.view = new EditorView({
      state: EditorState.create({
        extensions: [
          nonce ? EditorView.cspNonce.of(nonce) : [],
          this.lock.of(EditorState.readOnly.of(false)),
          this.tidying.of([]),
          history(),
          language(),
          indentUnit.of('\t'),
          EditorView.lineWrapping,
          // The note's title stays at the top of the paper: the cursor's line isn't left behind it.
          EditorView.scrollMargins.of((view) => ({ top: (view.dom.closest('.paper')?.querySelector('.head')?.offsetHeight ?? 0) + 12 })),
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'true' }),
          pretty(task, mark, pictures, (state) => (this.options ? untold(state.doc.toString(), this.options, state.selection.main.head) : [])),
          staysInCells,
          keymap.of([
            { key: 'Tab', run: nextCell(1), shift: nextCell(-1) },
            { key: 'Enter', run: cellBelow },
            { key: 'Backspace', run: keepsBar(-1) },
            { key: 'Mod-Backspace', run: keepsBar(-1) },
            { key: 'Delete', run: keepsBar(1) },
            { key: 'Mod-Delete', run: keepsBar(1) },
            { key: 'Mod-b', run: around('**') },
            { key: 'Mod-i', run: around('*') },
            { key: 'Mod-;', run: () => !this.dispatchEvent(new Event('stamp', { cancelable: true })) },
            { key: 'Mod-Enter', run: (view) => tick(view, view.state.selection.main.head) },
            { key: 'Alt-Enter', run: (view) => {
              const at = view.state.selection.main.head;
              const line = view.state.doc.lineAt(at);
              const hit = looks(view.state, line.from, line.to, () => true).find((x) => x.link && x.from <= at && x.to >= at);
              if (hit) open(hit.link);
              return Boolean(hit);
            } },
            { key: 'Tab', run: listOnly(indentMore), shift: listOnly(indentLess) },
            ...markdownKeymap, ...historyKeymap, ...defaultKeymap,
          ]),
          EditorView.domEventHandlers({
            mousedown: (e) => {
              const at = e.target.closest?.('[data-url], [data-note]');
              // With its signs in sight it's being written: a click puts the cursor there, and Ctrl+click opens it.
              if (!at || e.button !== 0 || e.shiftKey || ('raw' in at.dataset && !e.ctrlKey)) return false;
              return follow(at.dataset.url ? { url: at.dataset.url } : { note: at.dataset.note }, e);
            },
            // Words copied along with a picture of them (from Word, say) are words.
            paste: (e, view) => {
              const files = [...(e.clipboardData?.files ?? [])];
              if (!files.length || e.clipboardData.getData('text/plain').trim()) return false;
              e.preventDefault();
              if (!view.state.readOnly) void this.files(files);
              return true;
            },
            drop: (e, view) => {
              const files = [...(e.dataTransfer?.files ?? [])];
              if (!files.length) return false;
              e.preventDefault();
              if (!view.state.readOnly) void this.files(files, view.posAtCoords({ x: e.clientX, y: e.clientY }, false));
              return true;
            },
            focus: () => void (this.been = true),
            blur: say('change'),
            compositionstart: say('compositionstart'),
            compositionend: say('compositionend'),
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) for (const p of this.places) p.at = u.changes.mapPos(p.at, 1);
            if (u.docChanged && !u.transactions.every((t) => !t.docChanged || t.annotation(fromFile))) this.dispatchEvent(new Event('input'));
          }),
        ],
      }),
    });
    // A box around it: the editor sets its own classes again whenever it's focused.
    this.dom = document.createElement('div');
    this.dom.className = 'write';
    this.dom.append(this.view.dom);
  }

  get value() {
    return this.view.state.doc.toString();
  }

  /** Changes places in the text, [{ from, to, text }]: the cursor stays with the words around it. */
  replace(changes) {
    if (!changes.length) return;
    this.view.dispatch({ changes: changes.map((c) => ({ from: c.from, to: c.to, insert: c.text })), annotations: [fromFile.of(true), Transaction.addToHistory.of(false)] });
    this.settle();
  }

  /** Writes some words where the cursor is, apart from the word before them, and stays after them; at the end, before it was ever there. */
  write(words) {
    const { view } = this;
    if (view.state.readOnly) return;
    const { from, to } = this.been ? view.state.selection.main : { from: view.state.doc.length, to: view.state.doc.length };
    const insert = `${/\S/.test(view.state.sliceDoc(Math.max(0, from - 1), from)) ? ' ' : ''}${words} `;
    view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: 'input' });
    view.focus();
  }

  /** Leaves out what the page shows in another place (see `untold`; `draw(list)` draws the days). Null shows everything. */
  tidy(options) {
    this.options = options;
    this.view.dispatch({ effects: this.tidying.reconfigure(options ? tidied(options) : []) });
    this.settle();
  }

  /** The cursor doesn't stay in what isn't shown. */
  settle() {
    const { head } = this.view.state.selection.main;
    const r = this.options && untold(this.value, this.options).find((x) => head >= x.from && head < x.to);
    if (r && !this.view.hasFocus) this.view.dispatch({ selection: { anchor: r.to } });
  }

  /** The headings in sight: [{ level, text, at }]. */
  headings() {
    const { state } = this.view;
    const hidden = this.options ? untold(this.value, this.options) : [];
    return headingsIn(state, ensureSyntaxTree(state, state.doc.length, 1000) ?? syntaxTree(state)).filter((h) => !hidden.some((r) => h.at >= r.from && h.at < r.to));
  }

  /** Brings a heading to the top, with the cursor on it for when the text is written in. */
  goTo(at) {
    this.view.dispatch({ selection: { anchor: this.view.state.doc.lineAt(at).to }, effects: EditorView.scrollIntoView(at, { y: 'start', yMargin: 8 }) });
  }

  /** Puts the cursor there, to write. */
  writeAt(at) {
    this.view.dispatch({ selection: { anchor: Math.min(at, this.view.state.doc.length) }, scrollIntoView: true });
    this.view.focus();
  }

  /** Puts images and other files in the text: where the cursor is, or at its end when it was never there. */
  files(files, at = this.been ? this.view.state.selection.main.to : this.view.state.doc.length) {
    // The note may change while they're being kept.
    const place = { at };
    this.places.add(place);
    this.coming = this.coming.then(async () => {
      for (const file of files) {
        const link = await this.keep?.(file, file === files[0]);
        if (link) this.embed(place, link);
      }
    }).finally(() => this.places.delete(place));
    return this.coming;
  }

  /** Each one has its own line, but in a table's cell or in an item with nothing yet. */
  embed(place, link) {
    const { state } = this.view;
    const line = state.doc.lineAt(place.at);
    const before = state.sliceDoc(line.from, place.at);
    const inline = Boolean(cellAt(state, place.at));
    const alone = !before.trim() || /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+(?:\[.\][ \t]+)?)?$/.test(before);
    const insert = `${inline || alone ? '' : '\n'}${link}${inline ? '' : '\n'}`;
    const { at } = place;
    // The place moves with the change, to after it.
    this.view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true, userEvent: 'input.paste' });
  }

  get readOnly() {
    return this.view.state.readOnly;
  }

  set readOnly(on) {
    this.view.dispatch({ effects: this.lock.reconfigure(EditorState.readOnly.of(on)) });
  }

  destroy() {
    this.view.destroy();
  }
}

/** A note's headings, as they're read: without their signs. */
export function headingsIn(state, tree) {
  const found = [];
  tree.iterate({ enter({ name, from, node }) {
    const level = Number(/^(?:ATX|Setext)Heading(\d)$/.exec(name)?.[1]);
    if (!level) return;
    const line = state.doc.lineAt(from);
    let text = line.text;
    for (const x of looks(state, line.from, line.to, () => false, tree).filter((l) => l.hide).sort((a, b) => b.from - a.from)) text = text.slice(0, x.from - line.from) + text.slice(x.to - line.from);
    if (text.trim() && node.to > from) found.push({ level, text: text.trim(), at: line.from });
    return false;
  } });
  return found;
}

/** For the tests: an editor's state with parts left out, and its headings. */
export const tidyState = (doc, options) => EditorState.create({ doc, extensions: [language(), tidied(options)] });
export const headingsOf = (doc) => {
  const state = EditorState.create({ doc, extensions: [language()] });
  return headingsIn(state, ensureSyntaxTree(state, doc.length, 5000));
};

/** For the tests: a note's looks, with the cursor at `cursor` (or nowhere). */
export function looksOf(text, cursor = -1) {
  const state = EditorState.create({ doc: text, extensions: [language()] });
  return looks(state, 0, state.doc.length, (from, to) => cursor >= from && cursor <= to, ensureSyntaxTree(state, state.doc.length, 5000));
}
