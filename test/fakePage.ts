// SPDX-License-Identifier: GPL-3.0-or-later
// As much of a browser's page as the notebook's own pages need to be drawn and clicked in a test: elements with their
// attributes, text, classes and listeners. No layout and no styles. Import it before the page's modules.

/** What a selector of the pages can say: a tag, classes, [name="value"], :not([name="value"]), one inside another, and several with commas. */
function fits(e: FakeElement, selector: string): boolean {
  return selector.split(',').some((one) => {
    const inside = one.trim().split(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    let rest = inside.pop()!;
    if (inside.length && !e.parent?.closest(inside.join(' '))) return false;
    const without: string[] = [];
    rest = rest.replace(/:not\((\[[^\]]+\])\)/g, (_, not) => (without.push(not), ''));
    const has = (part: string) => {
      const [, name, value] = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(part)!;
      return value === undefined ? e.attributes.has(name) : e.attributes.get(name) === value;
    };
    const parts = rest.match(/^[a-z][\w-]*|\.[\w-]+|\[[^\]]+\]/g) ?? [];
    if (parts.join('') !== rest) throw new Error(`The test's page doesn't know this selector: ${one}`);
    return parts.every((p) => (p[0] === '.' ? e.classList.contains(p.slice(1)) : p[0] === '[' ? has(p) : e.tagName === p.toUpperCase())) && !without.some(has);
  });
}

export class FakeElement {
  tagName: string;
  attributes = new Map<string, string>();
  childNodes: (FakeElement | string)[] = [];
  parent: FakeElement | null = null;
  listeners = new Map<string, ((e: any) => unknown)[]>();
  validity = { badInput: false };
  #value: string | undefined;
  checked = false;
  disabled = false;
  className = '';
  /** What the page sets of its style by itself. */
  styles = new Map<string, string>();
  style = { setProperty: (name: string, value: string) => void this.styles.set(name, value) };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  get children(): FakeElement[] { return this.childNodes.filter((c) => c instanceof FakeElement); }
  get options(): FakeElement[] { return this.all('option'); }
  /** A select's is its chosen option's: the first, until another is. */
  get value(): string { return this.#value ?? (this.tagName === 'SELECT' ? (this.options.find((o) => o.attributes.has('selected')) ?? this.options[0])?.value : undefined) ?? ''; }
  set value(text: string) {
    this.#value = String(text);
    if (this.tagName === 'OPTION') this.attributes.set('value', this.#value);
  }
  get selectedOptions(): FakeElement[] { return this.options.filter((o) => o.value === this.value).slice(0, 1); }
  get selectedIndex(): number { return this.options.findIndex((o) => o.value === this.value); }
  set selectedIndex(at: number) { this.value = this.options[at]?.value ?? ''; }
  get textContent(): string { return this.childNodes.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(text: string) { this.replaceChildren(...(text === '' ? [] : [String(text)])); }
  get title(): string { return this.attributes.get('title') ?? ''; }
  set title(text: string) { this.attributes.set('title', text); }
  get type(): string { return this.attributes.get('type') ?? ''; }
  get id(): string { return this.attributes.get('id') ?? ''; }
  set id(name: string) { this.attributes.set('id', name); }
  get hidden(): boolean { return this.attributes.has('hidden'); }
  set hidden(is: boolean) { if (is) this.attributes.set('hidden', ''); else this.attributes.delete('hidden'); }
  get isConnected(): boolean { return this === body || (this.parent?.isConnected ?? false); }
  get parentElement(): FakeElement | null { return this.parent; }
  get previousElementSibling(): FakeElement | null { const all = this.parent?.children ?? []; return all[all.indexOf(this) - 1] ?? null; }
  get nextElementSibling(): FakeElement | null { const all = this.parent?.children ?? []; return all[all.indexOf(this) + 1] ?? null; }
  get parentNode(): FakeElement | null { return this.parent; }
  /** Read only: the data- attributes. */
  get dataset(): Record<string, string | undefined> { return Object.fromEntries([...this.attributes].filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5), v])); }
  classList = {
    contains: (name: string) => this.className.split(/\s+/).includes(name),
    add: (name: string) => void this.classList.toggle(name, true),
    remove: (name: string) => void this.classList.toggle(name, false),
    toggle: (name: string, on: boolean) => { this.className = [...this.className.split(/\s+/).filter((c) => c && c !== name), ...(on ? [name] : [])].join(' '); },
  };

  setAttribute(name: string, value: unknown) { this.attributes.set(name, String(value)); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  addEventListener(name: string, fn: (e: any) => unknown) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn]); }
  remove() {
    if (this.parent) this.parent.childNodes = this.parent.childNodes.filter((c) => c !== this);
    this.parent = null;
  }
  append(...nodes: (FakeElement | string)[]) {
    for (const n of nodes) {
      if (n instanceof FakeElement) { n.remove(); n.parent = this; }
      this.childNodes.push(n instanceof FakeElement ? n : String(n));
    }
  }
  prepend(node: FakeElement) {
    node.remove();
    node.parent = this;
    this.childNodes.unshift(node);
  }
  replaceChildren(...nodes: (FakeElement | string)[]) {
    for (const c of this.children) c.parent = null;
    this.childNodes = [];
    this.append(...nodes);
  }
  after(...nodes: FakeElement[]) {
    for (const node of [...nodes].reverse()) {
      node.remove();
      node.parent = this.parent;
      this.parent!.childNodes.splice(this.parent!.childNodes.indexOf(this) + 1, 0, node);
    }
  }
  before(node: FakeElement) {
    node.remove();
    node.parent = this.parent;
    this.parent!.childNodes.splice(this.parent!.childNodes.indexOf(this), 0, node);
  }
  replaceWith(...nodes: FakeElement[]) {
    this.after(...nodes);
    this.remove();
  }
  /** A window of its own, for a dialog. */
  open = false;
  showModal() { this.open = true; }
  close() {
    this.open = false;
    void this.happens('close');
  }
  focus() { document.activeElement = this; }
  click() { void this.happens('click'); }
  blur() { document.activeElement = null; }
  select() {}
  scrollIntoView() {}
  setCustomValidity() {}
  reportValidity() { return true; }
  closest(selector: string): FakeElement | null { return fits(this, selector) ? this : this.parent?.closest(selector) ?? null; }
  contains(other: FakeElement | null): boolean { return other !== null && (other === this || this.contains(other.parent)); }
  matches(selector: string) { return fits(this, selector); }
  all(selector: string): FakeElement[] { return this.children.flatMap((c) => [...(fits(c, selector) ? [c] : []), ...c.all(selector)]); }
  querySelectorAll(selector: string) { return this.all(selector); }
  querySelector(selector: string): FakeElement | null { return this.all(selector)[0] ?? null; }

  /** What the page itself says happened: as happens(), without waiting for it. */
  dispatchEvent(e: Event) { for (const fn of this.listeners.get(e.type) ?? []) fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} }); }

  /** What a click, a change or a submit does, until it's all done. */
  async happens(name: string, more: object = {}): Promise<void> {
    const e: any = { target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...more };
    const did = (this.listeners.get(name) ?? []).map((fn) => fn(e));
    e.currentTarget = null; // as in a browser, once the event is over
    await Promise.all(did);
    await new Promise((r) => setImmediate(r));
  }
  /** The first element with exactly this text. */
  saying(selector: string, text: string): FakeElement {
    const found = this.all(selector).find((x) => x.textContent === text);
    if (!found) throw new Error(`No ${selector} says “${text}”. There are: ${this.all(selector).map((x) => x.textContent).join(' | ')}`);
    return found;
  }
}

export const body = new FakeElement('body');
export const document = {
  body,
  createElement: (tag: string) => new FakeElement(tag),
  querySelector: (s: string) => (s === '#page' ? body : body.querySelector(s)),
  activeElement: null as FakeElement | null,
  /** What the editor's own code looks for as it's read. */
  documentElement: { style: {} },
  listeners: new Map<string, ((e: any) => unknown)[]>(),
  addEventListener(name: string, fn: (e: any) => unknown) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn]); },
  removeEventListener(name: string, fn: (e: any) => unknown) { this.listeners.set(name, (this.listeners.get(name) ?? []).filter((x) => x !== fn)); },
  /** What is listened for on the whole page. */
  async happens(name: string, e: object) { await Promise.all((this.listeners.get(name) ?? []).map((fn) => fn(e))); },
};
Object.assign(globalThis, { document, location: { hash: '' } });
