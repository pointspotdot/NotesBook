// SPDX-License-Identifier: GPL-3.0-or-later
// A small Markdown renderer for the help pages (the files in docs/). No dependencies; it handles what
// those files use: headings, paragraphs, lists, code blocks, tables, inline code, bold, italics, links. Images are
// left out (the docs' screenshots are for GitHub).
// Everything is HTML-escaped first, so a doc can't inject markup.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Inline markup on already-escaped text. Links to other docs become #help/<name>. */
function inline(text: string): string {
  const codes: string[] = [];
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/!\[[^\]]*\]\([^)\s]+\)/g, '') // images (the screenshots on GitHub): the help pages don't serve them
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const doc = /^(?:\.\/)?([\w-]+)\.md(#.*)?$/.exec(href);
      if (doc) return `<a href="#/help/${doc[1]}">${label}</a>`;
      if (/^https?:\/\//.test(href)) return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      return label; // other relative links (repo files) have no page here
    })
    .replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

const LIST_ITEM = /^\s*(?:([-*])|(\d+)\.)\s+(.*)$/;

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n').map((l) => (/^\s*!\[[^\]]*\]\([^)\s]+\)\s*$/.test(l) ? '' : l));
  const out: string[] = [];
  let para: string[] = [];
  /** An open list; each item's text, and blocks inside it (an indented code block). */
  let list: { tag: 'ul' | 'ol'; start: number; items: { text: string; blocks: (string | { text: string })[] }[] } | null = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) {
      const start = list.tag === 'ol' && list.start !== 1 ? ` start="${list.start}"` : '';
      out.push(`<${list.tag}${start}>${list.items.map((i) => `<li>${inline(i.text)}${i.blocks.map((b) => (typeof b === 'string' ? b : `<p>${inline(b.text)}</p>`)).join('')}</li>`).join('')}</${list.tag}>`);
    }
    list = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^(\s*)(`{3,})/.exec(line);
    if (fence) {
      flushPara();
      const indent = fence[1].length;
      const code: string[] = [];
      // It ends at a fence as long as its own: a ```` block can show a ``` one.
      const end = new RegExp(`^\\s*${fence[2]}`);
      for (i++; i < lines.length && !end.test(lines[i]); i++) code.push(lines[i].slice(Math.min(indent, lines[i].search(/\S|$/))));
      const block = `<pre><code>${esc(code.join('\n'))}</code></pre>`;
      // Indented under a list item: it belongs to that item.
      if (list && indent > 0) list.items[list.items.length - 1].blocks.push(block);
      else {
        flushList();
        out.push(block);
      }
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`);
      continue;
    }
    if (/^\|.*\|\s*$/.test(line) && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      flushPara();
      flushList();
      const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && /^\|.*\|\s*$/.test(lines[i]); i++) rows.push(cells(lines[i]));
      i--;
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>` +
          rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table>',
      );
      continue;
    }
    const li = LIST_ITEM.exec(line);
    if (li) {
      flushPara();
      const tag = li[1] ? 'ul' : 'ol';
      if (list && list.tag !== tag) flushList();
      list ??= { tag, start: li[2] ? Number(li[2]) : 1, items: [] };
      list.items.push({ text: li[3], blocks: [] });
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) {
      const item = list.items[list.items.length - 1];
      const last = item.blocks.at(-1);
      if (typeof last === 'object') last.text += ' ' + line.trim();
      else if (last !== undefined) item.blocks.push({ text: line.trim() }); // what follows an item's code block
      else item.text += ' ' + line.trim(); // a list item's continuation line
      continue;
    }
    if (!line.trim()) {
      flushPara();
      // A blank line inside a list (before an indented block or the next item) doesn't end it.
      const next = lines.slice(i + 1).find((l) => l.trim());
      if (!(list && next && (/^\s{2,}\S/.test(next) || LIST_ITEM.exec(next)?.[1] === (list.tag === 'ul' ? next.trim()[0] : undefined) || (list.tag === 'ol' && /^\s*\d+\.\s/.test(next))))) {
        flushList();
      }
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return out.join('\n');
}

/** The first heading of a doc, as its title. */
export const docTitle = (md: string, fallback: string) => /^#\s+(.+)$/m.exec(md)?.[1].trim() ?? fallback;
