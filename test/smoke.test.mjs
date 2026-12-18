// Tests de humo: cargan los seis módulos en orden, como hace index.html,
// con un DOM mínimo simulado, y comprueban que el juego arranca y que
// el guardado versionado se comporta. Sin dependencias: node --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const MODULES = ['core', 'expedition', 'sprites', 'classic', 'loop', 'render'];

function loadGame(storage = {}) {
  const elements = {};
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {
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
      set: (t, p, v) => { t[p] = v; return true; },
    });
  };
  const sandbox = {
    console,
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    requestAnimationFrame() {},
    Image: class {
      decode() { return Promise.resolve(); }
    },
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
    },
    document: {
      hidden: false,
      body: makeElement(),
      getElementById: (id) => (elements[id] ??= makeElement()),
      createElement: () => makeElement(),
      createTextNode: (text) => ({ textContent: text }),
      addEventListener() {},
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const name of MODULES) {
    const code = readFileSync(new URL(`../js/${name}.js`, import.meta.url), 'utf8');
    vm.runInContext(code, sandbox, { filename: `js/${name}.js` });
  }
  return { sandbox, elements, storage };
}

test('los seis módulos cargan en orden y el menú se construye', () => {
  const { elements } = loadGame();
  assert.ok(elements.menu.innerHTML.length > 0, 'el menú no debería estar vacío');
  assert.match(elements.menu.innerHTML, /farola/i);
});

test('el guardado versionado escribe v1 y lo relee', () => {
  const { sandbox, storage } = loadGame();
  vm.runInContext("storeSave('farolaTest', { pts: 42 })", sandbox);
  assert.equal(JSON.parse(storage.farolaTest).v, 1);
  const read = vm.runInContext(
    "loadSave('farolaTest', { pts: 0 }, (d) => typeof d.pts === 'number')",
    sandbox,
  );
  assert.equal(read.pts, 42);
});

test('datos corruptos o de otra versión caen al valor por defecto', () => {
  const { sandbox } = loadGame({
    corrupto: '{esto no es json',
    futura: JSON.stringify({ v: 99, pts: 7 }),
  });
  const check = "(d) => typeof d.pts === 'number'";
  assert.equal(vm.runInContext(`loadSave('corrupto', { pts: 0 }, ${check})`, sandbox).pts, 0);
  assert.equal(vm.runInContext(`loadSave('futura', { pts: 0 }, ${check})`, sandbox).pts, 0);
});

test('el formato original sin envolver sigue cargando (migración)', () => {
  const { sandbox } = loadGame({ viejo: JSON.stringify({ pts: 13 }) });
  const read = vm.runInContext(
    "loadSave('viejo', { pts: 0 }, (d) => typeof d.pts === 'number')",
    sandbox,
  );
  assert.equal(read.pts, 13);
});
