// Arnés compartido por los tests de humo y los simuladores de tools/:
// carga el bundle de dist/ en un contexto vm con un DOM mínimo
// simulado (el contexto 2D es un Proxy de funciones vacías).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

export function bundleCode() {
  const assets = new URL('../dist/assets/', import.meta.url);
  const file = readdirSync(assets).find((f) => f.endsWith('.js'));
  assert.ok(file, 'dist/assets debe contener el bundle JS; ejecuta npm run build');
  return readFileSync(new URL(file, assets), 'utf8');
}

// globals: más globales del navegador antes de cargar el bundle (los
// que el juego mira al arrancar, como navigator.serviceWorker).
export function loadGame(storage = {}, { dpr = 1, width = 1280, height = 800, random = null, globals = {} } = {}) {
  const elements = {};
  const listeners = {};
  const docListeners = {};
  const transforms = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {
      setTransform: (...m) => transforms.push(m),
      measureText: () => ({ width: 10 }),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
    },
    { get: (t, p) => (p in t ? t[p] : () => {}), set: () => true },
  );
  const makeElement = () => {
    const el = {
      innerHTML: '',
      textContent: '',
      style: {},
      width: 0,
      height: 0,
      children: [],
      getContext: () => ctx,
      querySelectorAll: () => [],
      append(...kids) {
        el.children.push(...kids);
        el.innerHTML += kids.map((k) => k.textContent ?? '').join('');
      },
    };
    return new Proxy(el, {
      get: (t, p) => (p in t ? t[p] : () => {}),
      set: (t, p, v) => {
        t[p] = v;
        return true;
      },
    });
  };
  const sandbox = {
    console,
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: dpr,
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => {
      (listeners[type] ??= []).push(fn);
    },
    requestAnimationFrame() {},
    Image: class {
      decode() {
        return Promise.resolve();
      }
    },
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => {
        storage[k] = String(v);
      },
      removeItem: (k) => {
        delete storage[k];
      },
    },
    document: {
      hidden: false,
      body: makeElement(),
      head: makeElement(),
      getElementById: (id) => (elements[id] ??= makeElement()),
      createElement: () => makeElement(),
      createTextNode: (text) => ({ textContent: text }),
      addEventListener: (type, fn) => {
        (docListeners[type] ??= []).push(fn);
      },
    },
  };
  Object.assign(sandbox, globals);
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  // Azar con semilla (simuladores): sustituye Math.random antes de que
  // el bundle lo capture en R.
  if (random) {
    sandbox.__random = random;
    vm.runInContext('Math.random = __random;', sandbox);
  }
  vm.runInContext(bundleCode(), sandbox, { filename: 'dist bundle' });
  return { sandbox, elements, storage, listeners, docListeners, transforms };
}
