/**
 * A tiny DOM, just enough to start the real game (index.html + src/main.js) inside node:test with no
 * dependencies and no browser. It does no layout, painting or CSS: tests drive the real event handlers
 * and check state, never looks. Import it once per test file (each file runs in its own process).
 */
import fs from 'node:fs';

const VOID_TAGS = new Set(['meta', 'link', 'input', 'br', 'img', 'path', 'circle', 'rect', 'use']);
const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

class FakeEvent {
  constructor(type, init = {}) {
    Object.assign(this, { type, bubbles: false, defaultPrevented: false, detail: 0 }, init);
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
}

class Target {
  #handlers = {};
  addEventListener(type, fn) { (this.#handlers[type] ??= new Set()).add(fn); }
  removeEventListener(type, fn) { this.#handlers[type]?.delete(fn); }
  dispatchEvent(event) {
    event.target ??= this;
    for (let node = this; node && !event.stopped; node = event.bubbles ? node.parentNode ?? (node === window ? null : window) : null) {
      event.currentTarget = node;
      node.fire(event);
    }
    return !event.defaultPrevented;
  }
  fire(event) { for (const fn of [...(this.#handlers[event.type] ?? [])]) fn(event); }
}

/** Compound selectors only: tag, #id, .class, [attr], [attr="v"], :disabled, :not(...). */
function matchesOne(el, compound) {
  const not = /:not\(([^)]+)\)/g;
  for (const m of compound.matchAll(not)) if (matchesOne(el, m[1])) return false;
  return (compound.replace(not, '').match(/^[a-z][\w-]*|[#.][\w-]+|\[[^\]]+\]|:[\w-]+/gi) ?? []).every((part) => {
    if (part[0] === '#') return el.id === part.slice(1);
    if (part[0] === '.') return el.classList.contains(part.slice(1));
    if (part === ':disabled') return el.disabled;
    if (part[0] === ':') return false;
    if (part[0] === '[') {
      const [, name, value] = /^\[([\w-]+)(?:="([^"]*)"|='([^']*)')?\]$/.exec(part) ?? [];
      return el.hasAttribute(name) && (value === undefined || el.getAttribute(name) === value);
    }
    return el.tagName === part.toUpperCase();
  });
}

const context2d = () => new Proxy({}, {
  get: (o, key) => (key in o ? o[key] : () => ({ addColorStop() {} })),
  set: (o, key, value) => { o[key] = value; return true; }
});

export class Element extends Target {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.childNodes = [];
    this.parentNode = null;
    this.style = { setProperty() {} };
    this.dataset = new Proxy({}, {
      get: (_, k) => this.attrs.get(`data-${kebab(k)}`),
      set: (_, k, v) => { this.attrs.set(`data-${kebab(k)}`, String(v)); return true; },
      deleteProperty: (_, k) => { this.attrs.delete(`data-${kebab(k)}`); return true; }
    });
    const classes = () => (this.className || '').split(/\s+/).filter(Boolean);
    this.classList = {
      contains: (c) => classes().includes(c),
      add: (c) => { if (!classes().includes(c)) this.className = [...classes(), c].join(' '); },
      remove: (c) => { this.className = classes().filter((x) => x !== c).join(' '); },
      toggle: (c, on = !classes().includes(c)) => (on ? this.classList.add(c) : this.classList.remove(c))
    };
  }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  get parentElement() { return this.parentNode; }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  get textContent() { return this.childNodes.map((n) => (n instanceof Element ? n.textContent : n)).join(''); }
  set textContent(text) { this.childNodes = text === '' ? [] : [String(text)]; }
  append(...nodes) { for (const n of nodes) { if (n instanceof Element) { n.remove(); n.parentNode = this; } this.childNodes.push(n); } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.childNodes = []; this.append(...nodes); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); this.parentNode = null; }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  *descendants() { for (const c of this.children) { yield c; yield* c.descendants(); } }
  matches(selector) {
    return selector.split(',').some((one) => {
      const parts = one.trim().split(/\s+/);
      if (!matchesOne(this, parts.pop())) return false;
      let node = this.parentNode;
      while (parts.length) {
        while (node && !matchesOne(node, parts.at(-1))) node = node.parentNode;
        if (!node) return false;
        parts.pop();
        node = node.parentNode;
      }
      return true;
    });
  }
  closest(selector) { for (let n = this; n; n = n.parentNode) if (n.matches?.(selector)) return n; return null; }
  querySelectorAll(selector) { return [...this.descendants()].filter((el) => el.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus() { document.activeElement = this; }
  blur() { if (document.activeElement === this) document.activeElement = document.body; }
  select() {}
  click() {
    if (this.disabled) return;
    if (this.type === 'checkbox') { this.checked = !this.checked; this.dispatchEvent(new FakeEvent('change', { bubbles: true })); }
    if (this.tagName === 'SUMMARY') this.parentNode.open = !this.parentNode.open;
    this.dispatchEvent(new FakeEvent('click', { bubbles: true }));
  }
  /** Empty when the element is not displayed, like the real one. */
  getClientRects() {
    for (let n = this; n; n = n.parentNode) {
      if (n.hidden || (n.tagName === 'DIALOG' && !n.open)) return [];
      if (n.parentNode?.tagName === 'DETAILS' && !n.parentNode.open && n.tagName !== 'SUMMARY') return [];
    }
    return [{}];
  }
  getBoundingClientRect() { return { left: 0, top: 0, right: 380, bottom: 420, width: 380, height: 420 }; }
  getContext() { return (this.ctx ??= context2d()); }
  setPointerCapture() {}
  showModal() { this.open = true; }
  close() { if (this.open) { this.open = false; this.dispatchEvent(new FakeEvent('close')); } }
  stepUp() { this.value = String(Math.min(Number(this.max), Number(this.value) + Number(this.step || 1))); }
  stepDown() { this.value = String(Math.max(Number(this.min), Number(this.value) - Number(this.step || 1))); }
  createTHead() { return this.appendChild(new Element('thead')); }
  createTBody() { return this.appendChild(new Element('tbody')); }
  insertRow() { return this.appendChild(new Element('tr')); }
  insertCell() { return this.appendChild(new Element('td')); }
  get tabIndex() { return this.attrs.has('tabindex') ? Number(this.attrs.get('tabindex')) : 0; }
  set tabIndex(n) { this.attrs.set('tabindex', String(n)); }
  get clientWidth() { return 380; }
  get clientHeight() { return 420; }
}
for (const name of ['id', 'type', 'min', 'max', 'step', 'lang', 'href', 'title']) {
  Object.defineProperty(Element.prototype, name, { get() { return this.getAttribute(name) ?? ''; }, set(v) { this.setAttribute(name, v); } });
}
Object.defineProperty(Element.prototype, 'className', { get() { return this.getAttribute('class') ?? ''; }, set(v) { this.setAttribute('class', v); } });
for (const name of ['hidden', 'disabled', 'open']) {
  Object.defineProperty(Element.prototype, name, { get() { return this.hasAttribute(name); }, set(on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); } });
}

function parse(html) {
  const root = new Element('#root');
  let node = root;
  for (const [token, close, tag, attrs, selfClose] of html.replace(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/g, '').matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|[^<]+/g)) {
    if (!tag) { if (token.trim()) node.childNodes.push(token); continue; }
    if (close) { while (node.tagName !== tag.toUpperCase()) node = node.parentNode; node = node.parentNode; continue; }
    const el = new Element(tag);
    for (const [, name, value = ''] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(name, value);
    node.append(el);
    if (!selfClose && !VOID_TAGS.has(tag)) node = el;
  }
  return root;
}

/** The pad the game sees; tests press its buttons. */
export const pad = { connected: true, buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0] };

/**
 * Loads the page and starts the game. `store` carries over between "visits" when given.
 * Returns { app, game, menu } plus helpers.
 */
export async function openGame({ languages = ['en-US'], touch = false, store = new Map() } = {}) {
  const windowTarget = new Target();
  Object.assign(globalThis, {
    window: globalThis, top: globalThis, self: globalThis,
    addEventListener: windowTarget.addEventListener.bind(windowTarget),
    fire: windowTarget.fire.bind(windowTarget),
    Event: FakeEvent, KeyboardEvent: FakeEvent,
    MutationObserver: class { observe() {} },
    location: { hostname: 'localhost', href: 'http://localhost/' },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    // Reduced motion: skips the opening animation, which needs real layout
    matchMedia: (q) => ({ matches: /reduced-motion/.test(q) || (/hover: hover/.test(q) && !touch), addEventListener() {} }),
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}
  });
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
  define('navigator', { languages, language: languages[0], maxTouchPoints: touch ? 5 : 0, userAgent: 'test', getGamepads: () => [pad] });

  const doc = parse(fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8'));
  doc.documentElement = doc.querySelector('html');
  doc.body = doc.querySelector('body');
  doc.activeElement = doc.body;
  doc.createElement = (tag) => new Element(tag);
  const byId = new Map([...doc.descendants()].filter((el) => el.id).map((el) => [el.id, el]));
  doc.getElementById = (id) => byId.get(id) ?? null;
  doc.hidden = false;
  define('document', doc);
  for (const input of doc.querySelectorAll('input')) input.value = '';

  await import(`../../src/main.js?visit=${Math.random()}`);
  const { app, game, menu } = globalThis.__pacman;
  const $ = app.$;
  return {
    app, game, menu, $, store,
    key: (code, target = doc.activeElement) => target.dispatchEvent(new FakeEvent('keydown', { code, key: code, bubbles: true })),
    /** Presses and releases one gamepad button. */
    press(button) {
      pad.buttons[button].pressed = true;
      game.input.pollGamepad();
      pad.buttons[button].pressed = false;
      game.input.pollGamepad();
    },
    /** Runs the countdown out, so the board is live. */
    play() { while (game.state === 'READY') game.tick(); },
    /** Dismisses the short lock that protects result screens from held keys. */
    unlock() { game.overlayReadyAt = 0; },
    toasts: () => $('toasts').children.map((el) => el.textContent)
  };
}

export const PAD = { A: 0, B: 1, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
