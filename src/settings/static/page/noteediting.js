// SPDX-License-Identifier: GPL-3.0-or-later
// A note being edited, while Obsidian and the service may be changing it too (noteEditor.ts does the saving).
//
// `base` is the last text this page and the file agreed on; what differs from it is still to be saved. The note is
// shown in parts: some in text boxes, some only kept (the agenda, the lines around the properties).

import { call, inWindow } from './connection.js';
import { el } from './core.js';
import { changes, mergedText, mergeNotes } from './notemerge.js';

const AFTER_TYPING = 400;
const LOOK_EVERY = 1000;
const LOOK_EVERY_READING = 3000;
const FRONTMATTER = /^---\n([^]*?)\n---[ \t]*(?:\n|$)/;

/** A note's parts: { yaml, body } are for boxes; `before`, `between` and `after` are kept as they are. */
export function noteParts(text) {
  const m = FRONTMATTER.exec(text);
  if (!m) return { before: '', yaml: null, between: '', body: text };
  return { before: '---\n', yaml: m[1], between: m[0].slice(4 + m[1].length), body: text.slice(m[0].length) };
}

/** What to replace, as places in the text, to turn `now` into `next`. */
export function edits(now, next) {
  const lines = now.split('\n');
  const starts = [0];
  for (const l of lines) starts.push(starts.at(-1) + l.length + 1);
  return changes(lines, next.split('\n')).map((c) => {
    let from = starts[c.from];
    let to = starts[c.to];
    let text = c.lines.map((l) => l + '\n').join('');
    if (c.to === lines.length) {
      // The last line has no line end: use the one before it.
      to--;
      if (c.from > 0) {
        from--;
        text = text && '\n' + text.slice(0, -1);
      } else text = text.slice(0, -1);
    }
    while (from < to && text && now[from] === text[0]) {
      from++;
      text = text.slice(1);
    }
    while (from < to && text && now[to - 1] === text.at(-1)) {
      to--;
      text = text.slice(0, -1);
    }
    return { from, to, text };
  });
}

/** Changes a box touching only what differs, so the cursor stays where it is. */
function show(box, next) {
  if (box.replace) return box.replace(edits(box.value, next));
  for (const e of edits(box.value, next).reverse()) box.setRangeText(e.text, e.from, e.to, 'preserve');
}

async function send(url, sent) {
  const res = await call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent) });
  const got = await res.json().catch(() => ({ expired: true }));
  if (!res.ok) throw Object.assign(new Error(got.error ?? ''), got);
  return got;
}

export class LiveNote {
  /**
   * `split` makes the parts; `body` is a NoteBox (noteeditor.js), `yaml` a text box, or none; `status` and `ask` are where the
   * page says how it stands; `words` gives the words in the language now; `changed` is called with each text shown,
   * and `gone` when the note was let go. With `readOnly` nothing can be written, and nothing is ever sent.
   */
  constructor({ note, text, split, body, yaml, status, ask, words, readOnly = false, changed = () => {}, gone = () => {} }) {
    Object.assign(this, { note, split, body, yaml, status, ask, words, readOnly, changed, gone });
    this.base = text;
    this.running = null;
    this.composing = false;
    this.closed = false;
    this.put(text);
    if (readOnly) {
      for (const box of this.boxes()) box.readOnly = true;
      this.say(words().readsOnly);
      this.looking = setInterval(() => this.look(), LOOK_EVERY_READING);
      return;
    }
    for (const box of this.boxes()) {
      box.addEventListener('input', () => {
        if (this.ask.hidden) this.say(this.words().saving);
        this.later();
      });
      box.addEventListener('compositionstart', () => (this.composing = true));
      box.addEventListener('compositionend', () => {
        this.composing = false;
        this.later();
      });
    }
    this.say(words().saved);
    this.looking = setInterval(() => this.sync(), LOOK_EVERY);
    // Closing the window in the middle of a sentence: what is left goes out as the page closes.
    this.leaving = () => {
      if (this.text() === this.base) return;
      const sent = new Blob([JSON.stringify({ note: this.note, base: this.base, mine: this.text() })], { type: 'application/json' });
      navigator.sendBeacon('/api/notebook/sync', sent);
    };
    addEventListener('pagehide', this.leaving);
  }

  boxes() {
    return [this.body, this.yaml].filter(Boolean);
  }

  /** The whole note, as it is on the page now. */
  text() {
    const { before, between, yaml, after = '' } = this.parts;
    return before + (yaml === null ? '' : this.yaml.value) + between + this.body.value + after;
  }

  /** Gives a note without properties a place for them, for the box to fill in. False when they are there, but were never closed. */
  begin() {
    if (this.parts.yaml !== null) return true;
    if (/^---\n/.test(this.parts.body)) return false;
    this.parts = { ...this.parts, before: `---\n`, yaml: '', between: '\n---\n' };
    return true;
  }

  /** Writes in the properties and in the text at once, as if it had been typed. */
  write(yaml, text) {
    show(this.yaml, yaml);
    show(this.body, text);
    this.later();
  }

  put(text) {
    this.parts = this.split(text);
    show(this.body, this.parts.body);
    if (this.yaml) show(this.yaml, this.parts.yaml ?? '');
    this.changed(text, this.parts);
  }

  say(text, bad = false) {
    if (this.status.textContent !== text) this.status.textContent = text;
    this.status.classList.toggle('bad', bad);
  }

  later() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), AFTER_TYPING);
  }

  /** Only reading: shows what was written elsewhere. */
  async look() {
    const got = await call(`/api/notebook/note?note=${encodeURIComponent(this.note)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (this.closed || !got) return;
    if (got.text === null) return this.say(this.words().notThere, true);
    if (got.text !== this.base) {
      this.base = got.text;
      this.put(got.text);
    }
    this.say(this.words().readsOnly);
  }

  /** Saves what was written here and shows what was written elsewhere. */
  async sync() {
    if (this.readOnly || this.held || this.running || this.closed || !this.ask.hidden || this.composing) return;
    const w = this.words();
    const sent = this.text();
    if (sent !== this.base) this.say(w.saving);
    this.running = send('/api/notebook/sync', { note: this.note, base: this.base, mine: sent });
    try {
      const r = await this.running;
      if (this.closed) return;
      if (r.state === 'gone') return this.askGone();
      if (r.state === 'conflict') return this.askWhich(r.theirs);
      // Typed since it was sent: joined with what came back. If that can't be done, the file and this page go on
      // from what was sent, and the next save asks.
      const next = this.composing ? null : mergedText(mergeNotes(sent, this.text(), r.text));
      if (next === null) this.base = sent;
      else {
        if (next !== this.text()) this.put(next);
        this.base = r.text;
      }
      this.say(this.text() === this.base ? w.saved : w.saving);
    } catch (e) {
      this.say(e instanceof TypeError ? w.offline : e.expired ? `${w.notSaved}. ${inWindow() ? w.expired : w.expiredBrowser}` : `${w.notSaved}. ${w[e.message] ?? e.message}`, true);
    } finally {
      this.running = null;
      if (!this.closed && this.ask.hidden && this.text() !== this.base) this.later();
    }
  }

  /** Written here and not in the file, with no way to put it there by itself: the save failed, or a question is open. */
  get stuck() {
    return !this.closed && (!this.ask.hidden || (this.text() !== this.base && this.status.classList.contains('bad')));
  }

  /** Before another page: saves what is left. False when it can't be, and this note must stay. */
  async leave() {
    if (!(await this.saveAll())) return false;
    this.close();
    return true;
  }

  /** Saves what is left, with the note still open. False when it can't be, and it says so. */
  async saveAll() {
    clearTimeout(this.timer);
    // An image still being kept has its link to write.
    await this.body.coming;
    for (let tries = 0; tries < 3 && this.ask.hidden && (this.running || this.text() !== this.base); tries++) {
      if (this.running) await this.running.catch(() => {});
      await new Promise((done) => setTimeout(done));
      await this.sync();
    }
    if (this.text() !== this.base || !this.ask.hidden) {
      this.say(this.words().firstChoose, true);
      (this.ask.hidden ? this.status : this.ask).scrollIntoView({ block: 'nearest' });
      return false;
    }
    return true;
  }

  close() {
    this.closed = true;
    clearInterval(this.looking);
    clearTimeout(this.timer);
    removeEventListener('pagehide', this.leaving);
    this.body.destroy?.();
  }

  asking(...content) {
    for (const box of this.boxes()) box.readOnly = true;
    this.ask.replaceChildren(...content);
    this.ask.hidden = false;
  }

  asked() {
    this.ask.hidden = true;
    this.ask.replaceChildren();
    for (const box of this.boxes()) box.readOnly = false;
    void this.sync();
  }

  askGone() {
    const w = this.words();
    this.say(w.notSaved, true);
    const putBack = async () => {
      const text = this.text();
      try {
        if ((await send('/api/notebook/put-back', { note: this.note, base: this.base, mine: text })).made) this.base = text;
        this.asked();
      } catch (e) {
        this.say(`${w.notSaved}. ${w[e.message] ?? e.message}`, true);
      }
    };
    const letGo = () => {
      this.close();
      this.gone();
    };
    this.asking(el('h2', { text: w.gone }), el('p', { text: w.goneText }), el('div', { class: 'choices' },
      el('button', { type: 'button', class: 'button main', text: w.putBack, on: { click: putBack } }),
      el('button', { type: 'button', class: 'button', text: w.letGo, on: { click: letGo } })));
  }

  /** Both changed the same place: the person picks, for each one. */
  askWhich(theirs) {
    const w = this.words();
    const pieces = mergeNotes(this.base, this.text(), theirs);
    const places = pieces.filter((p) => p.kind === 'conflict');
    if (!places.length) return this.later(); // Typing went on and settled it.
    this.say(w.waiting, true);
    const picked = new Map();
    const save = el('button', { type: 'button', class: 'button main', text: w.saveThese, disabled: true, on: { click: () => {
      const text = pieces.flatMap((p) => (p.kind === 'same' ? p.lines : picked.get(p))).join('\n');
      this.base = theirs;
      this.put(text);
      this.asked();
    } } });
    const rows = places.map((p) => {
      const side = (title, lines) => el('div', {}, el('strong', { text: title }), el('pre', { text: lines.join('\n') || w.deleted }));
      const buttons = [[w.keepHere, p.mine], [w.keepOther, p.theirs], [w.keepBoth, [...p.mine, ...p.theirs]]].map(([text, lines]) =>
        el('button', { type: 'button', class: 'button', 'aria-pressed': 'false', text, on: { click: (e) => {
          picked.set(p, lines);
          for (const b of buttons) b.setAttribute('aria-pressed', String(b === e.currentTarget));
          save.disabled = picked.size < places.length;
        } } }));
      return el('div', { class: 'place' }, el('div', { class: 'two' }, side(w.here, p.mine), side(w.elsewhere, p.theirs)), el('div', { class: 'choices' }, buttons));
    });
    this.asking(el('h2', { text: w.both }), el('p', { text: w.bothText }), ...rows, save);
  }
}
