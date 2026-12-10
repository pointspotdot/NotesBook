// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook's setup steps (setup mode: no settings yet; see src/setup.ts). Plain JavaScript; what comes from files
// and folders is inserted as text, except the help page, which the service renders from docs/ and escapes.
'use strict';

const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 403) {
    banner('This page has expired. Open "NotesBook settings" from the Start menu (or the tray icon) again.', 'err');
    throw new Error('expired');
  }
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function banner(text, kind = 'ok') {
  const b = $('#banner');
  b.textContent = text;
  b.className = `banner ${kind}`;
  b.hidden = false;
  b.scrollIntoView({ block: 'nearest' });
}

// --- 1. The vault -------------------------------------------------------------------------------------------

let checkTimer = null;
async function checkVault() {
  const info = $('#vault-info');
  const p = $('#vault-path').value.trim();
  if (!p) return void (info.textContent = '');
  const { data } = await api('POST', '/api/setup/vault', { path: p });
  if (p !== $('#vault-path').value.trim()) return; // typed on meanwhile
  const sync = $('#vault-sync').value;
  const oneDrive = sync === 'onedrive' && !data.inOneDrive ? ' It is not in OneDrive: with OneDrive, the phone gets the vault only from a folder in it.'
    : sync === 'git' && data.exists && !data.git ? ' It is not a Git repository yet: clone yours into it, or set one up with the Git plugin.'
    : '';
  info.className = data.problem ? 'hint error' : 'hint';
  info.textContent = data.problem
    ?? (!data.exists ? `A new, empty vault: NotesBook makes this folder.${oneDrive}`
      : data.obsidian ? `An Obsidian vault with ${data.notes >= 1000 ? 'over 1000' : data.notes} ${data.notes === 1 ? 'note' : 'notes'}.${oneDrive}`
      : `A folder with ${data.notes} ${data.notes === 1 ? 'note' : 'notes'}, not opened in Obsidian yet (that's fine).${oneDrive}`);
}
$('#vault-sync').addEventListener('change', () => checkVault().catch(() => {}));
$('#vault-path').addEventListener('input', () => {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(() => checkVault().catch(() => {}), 300);
});

// --- 2. Google -------------------------------------------------------------------------------------------

$('#client-file').addEventListener('change', async (e) => {
  const info = $('#client-info');
  const file = e.target.files[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const c = json.installed ?? json.web;
    if (!c?.client_id || !c?.client_secret) throw new Error('not a client file');
    $('#client-id').value = c.client_id;
    $('#client-secret').value = c.client_secret;
    info.className = json.installed ? 'hint' : 'hint error';
    info.textContent = json.installed
      ? `✅ Client ${c.client_id.split('-')[0]}… loaded (a Desktop app client).`
      : '⚠️ This is a Web application client: the sign-in needs a Desktop app client. Create one under Clients, and load its file.';
  } catch {
    info.className = 'hint error';
    info.textContent = "This isn't a Google client file: download it from Google Cloud, Google Auth Platform → Clients (the download button of a Desktop app client).";
  }
});

$('#show-google-help').addEventListener('click', async (e) => {
  e.preventDefault();
  const box = $('#google-help');
  if (box.hidden && !box.childElementCount) {
    const docs = (await api('GET', '/api/help')).data;
    const doc = docs.find((d) => d.name === 'google-setup');
    // Rendered and escaped by the service, from docs/google-setup.md.
    box.innerHTML = doc ? doc.html : '<p>The help page is missing.</p>';
    box.querySelectorAll('a[href^="http"]').forEach((a) => Object.assign(a, { target: '_blank', rel: 'noopener' }));
  }
  box.hidden = !box.hidden;
});

// --- 3. Save -------------------------------------------------------------------------------------------

$('#save').addEventListener('click', async () => {
  const btn = $('#save');
  document.querySelectorAll('[data-field]').forEach((i) => i.classList.remove('has-error'));
  $('#errors').replaceChildren();
  btn.disabled = true;
  const r = await api('POST', '/api/setup/save', {
    language: $('#language').value,
    vaultPath: $('#vault-path').value,
    vaultSync: $('#vault-sync').value,
    clientId: $('#client-id').value,
    clientSecret: $('#client-secret').value,
    account: $('#account').value,
  }).catch(() => null);
  if (r?.status === 200) {
    document.querySelectorAll('section.card').forEach((s) => (s.hidden = true));
    banner('Saved. NotesBook is starting: the settings page opens in a new tab, on Getting started. You can close this one.');
    return;
  }
  btn.disabled = false;
  const errors = r?.data?.errors ?? [{ field: '', message: 'Could not save: is NotesBook still running?' }];
  for (const e of errors) document.querySelector(`[data-field="${e.field}"]`)?.classList.add('has-error');
  if (errors.some((e) => e.field === 'clientId' || e.field === 'clientSecret')) $('#step-google details').open = true;
  $('#errors').replaceChildren(el('ul', { class: 'errors' }, errors.map((e) => el('li', { text: e.message }))));
});

// --- Start ---------------------------------------------------------------------------------------------

(async () => {
  const { data } = await api('GET', '/api/setup');
  $('#version').textContent = `(version ${data.version})`;
  $('#vault-path').value = data.obsidianVaults[0] ?? data.vaultPath;
  if (data.obsidianVaults.length) {
    $('#vault-choices').replaceChildren(
      el('p', { text: 'Your Obsidian vaults on this PC:' }),
      el('div', { class: 'choices' }, [...data.obsidianVaults, data.vaultPath].map((p, i) =>
        el('button', { type: 'button', class: 'secondary', text: i === data.obsidianVaults.length ? 'A new vault' : p, title: p, on: { click: () => {
          $('#vault-path').value = p;
          checkVault().catch(() => {});
        } } }))));
  }
  await checkVault();
})().catch(() => {});
