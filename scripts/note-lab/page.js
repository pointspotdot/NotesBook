// SPDX-License-Identifier: GPL-3.0-or-later
// The experiment's page. `base` is the last text this page and the file agreed on; the difference between it and what
// is in the box is what this page still has to save.
import { changes, mergedText, mergeNotes } from './noteMerge.js';

const box = document.getElementById('text');
const list = document.getElementById('notes');
const status = document.getElementById('status');
const ask = document.getElementById('ask');
const AFTER_TYPING = 400;
const LOOK_EVERY = 1000;

let note = null;
let base = '';
let running = null;
let composing = false;
let timer = 0;

const say = (text) => {
  if (status.textContent !== text) status.textContent = text;
};
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });

async function call(url, sent) {
  const res = await fetch(url, sent && { method: 'POST', body: JSON.stringify(sent) });
  const got = await res.json().catch(() => ({ error: 'The lab was started again. Copy your text and open the new link.' }));
  if (!res.ok) throw new Error(got.error);
  return got;
}

/** What to replace, as places in the text, to turn `now` into `next`. */
function edits(now, next) {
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

/** Puts another text in the box touching only what differs, so the cursor and the scroll stay where they are. */
function show(next) {
  const scroll = box.scrollTop;
  // From the end, so the places before stay right.
  for (const e of edits(box.value, next).reverse()) box.setRangeText(e.text, e.from, e.to, 'preserve');
  box.scrollTop = scroll;
}

/** Saves what was written here and shows what was written elsewhere. */
async function sync() {
  if (running || note === null || !ask.hidden || composing) return;
  const sent = box.value;
  if (sent !== base) say('Saving…');
  running = call('/sync', { note, base, mine: sent });
  try {
    const r = await running;
    if (r.state === 'gone') return askGone();
    if (r.state === 'conflict') return askWhich(r.theirs);
    // Typed since it was sent: joined with what came back. If that can't be done, the file and this page go on from
    // what was sent, and the next save asks.
    const next = composing ? null : mergedText(mergeNotes(sent, box.value, r.text));
    if (next === null) base = sent;
    else {
      show(next);
      base = r.text;
    }
    say(box.value === base ? 'Saved' : 'Saving…');
  } catch (e) {
    say(e instanceof TypeError ? 'Not saved: the lab is not running. Your text is still here.' : `Not saved. ${e.message}`);
  } finally {
    running = null;
    if (ask.hidden && box.value !== base) later();
  }
}

function later() {
  clearTimeout(timer);
  timer = setTimeout(sync, AFTER_TYPING);
}

function stopAsking() {
  ask.hidden = true;
  ask.replaceChildren();
  box.readOnly = false;
  void sync();
}

function askGone() {
  say('Not saved');
  const back = el('button', 'Put it back', { className: 'main' });
  back.onclick = async () => {
    const text = box.value;
    try {
      if ((await call('/put-back', { note, base, mine: text })).made) base = text;
      stopAsking();
    } catch (e) {
      say(`Not saved. ${e.message}`);
    }
  };
  ask.replaceChildren(el('h2', 'This note was renamed or deleted somewhere else'), el('p', 'Your text is still here. You can put the note back, or open another one.'), back);
  ask.hidden = false;
}

/** Both changed the same place: the person picks, for each one. */
function askWhich(theirs) {
  const pieces = mergeNotes(base, box.value, theirs);
  const places = pieces.filter((p) => p.kind === 'conflict');
  if (!places.length) {
    // Typing went on and settled it.
    return later();
  }
  box.readOnly = true;
  say('Waiting for you');
  const picked = new Map();
  const done = el('button', 'Save these', { className: 'main', disabled: true });
  done.onclick = () => {
    const text = pieces.flatMap((p) => (p.kind === 'same' ? p.lines : picked.get(p))).join('\n');
    base = theirs;
    show(text);
    stopAsking();
  };
  const rows = places.map((p) => {
    const row = el('div', '', { className: 'place' });
    const two = el('div', '', { className: 'two' });
    for (const [title, lines] of [['Here', p.mine], ['Elsewhere', p.theirs]]) {
      const side = el('div', '');
      side.append(el('strong', title), el('pre', lines.join('\n') || '(deleted)'));
      two.append(side);
    }
    const choices = el('div', '', { className: 'choices' });
    const options = [['Keep this page’s', p.mine], ['Keep the other', p.theirs], ['Keep both', [...p.mine, ...p.theirs]]];
    const buttons = options.map(([label, lines]) => {
      const b = el('button', label);
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        picked.set(p, lines);
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === b));
        done.disabled = picked.size < places.length;
      };
      return b;
    });
    choices.append(...buttons);
    row.append(two, choices);
    return row;
  });
  ask.replaceChildren(
    el('h2', 'The same part was changed here and somewhere else'),
    el('p', 'Nothing is lost: both texts are below. The file keeps the other one until you choose.'),
    ...rows,
    done,
  );
  ask.hidden = false;
}

async function open(name) {
  // What was typed in the note before is saved first.
  if (running) await running.catch(() => {});
  await sync();
  if (note !== null && box.value !== base && ask.hidden) {
    list.value = note;
    return;
  }
  try {
    const { text } = await call(`/note?note=${encodeURIComponent(name)}`);
    if (text === null) throw new Error('This note is not there any more.');
    note = name;
    base = text;
    box.value = text;
    box.disabled = box.readOnly = false;
    ask.hidden = true;
    ask.replaceChildren();
    say('Saved');
  } catch (e) {
    list.value = note ?? '';
    say(e.message);
  }
}

box.addEventListener('input', () => {
  if (ask.hidden) say('Saving…');
  later();
});
box.addEventListener('compositionstart', () => (composing = true));
box.addEventListener('compositionend', () => {
  composing = false;
  later();
});
list.addEventListener('change', () => open(list.value));
// Closing the window in the middle of a sentence: what is left goes out as the page closes.
addEventListener('pagehide', () => {
  if (note !== null && box.value !== base) navigator.sendBeacon('/sync', JSON.stringify({ note, base, mine: box.value }));
});
setInterval(sync, LOOK_EVERY);

const names = await call('/notes');
list.replaceChildren(el('option', 'Pick a note', { value: '' }), ...names.map((n) => el('option', n.replace(/\.md$/, ''), { value: n })));
