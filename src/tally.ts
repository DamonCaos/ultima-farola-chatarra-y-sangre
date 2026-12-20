/* Recuento del final de una expedición: las fichas y la experiencia
   suben contando y la barra de prestigio se llena; si sube de nivel,
   da la vuelta, destella y avisa de la mejora nueva.

   El panel se crea ya con los valores finales (es lo que leen los
   tests, el lector de pantalla y quien tiene el movimiento reducido) y
   solo en el primer fotograma vuelve a cero y empieza a contar: si no
   hay fotogramas, se queda como está. Dura dos segundos y
   solo toca tres textos y una transformación. */
import { levelNeed, levelOf, xpForLevel } from './prestige';
import { REDUCED } from './state';

export type TallyData = {
  chips: number; // fichas ganadas
  bank: number; // fichas en el almacén tras cobrar
  xp: number; // experiencia ganada
  xp0: number; // experiencia antes de sumarla
};

const DUR = 2000;
const ease = (k: number) => 1 - (1 - k) * (1 - k) * (1 - k);

function el(tag: string, cls: string, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function row(name: string, value: HTMLElement, note: string) {
  const r = el('div', 'tl-row');
  r.append(el('span', 'tl-k', name), value, el('small', 'tl-n', note));
  return r;
}
function ups(n: number) {
  return n > 1 ? n + ' mejoras nuevas' : 'Una mejora nueva';
}

export function tallyPanel(d: TallyData) {
  const box = el('div', 'tally'),
    chips = el('b', 'tl-v', '+' + d.chips),
    xp = el('b', 'tl-v', '+' + d.xp + ' XP'),
    lvl = el('span', 'tl-lvl'),
    prog = el('span', 'tl-xp'),
    bar = el('div', 'tl-bar'),
    fill = el('i', ''),
    up = el('div', 'tl-up'),
    end = d.xp0 + d.xp,
    lvl0 = levelOf(d.xp0),
    lvl1 = levelOf(end);
  bar.append(fill);
  const head = el('div', 'tl-pr');
  head.append(lvl, prog);
  box.append(row('Fichas', chips, 'tienes ' + d.bank), row('Experiencia', xp, ''), head, bar, up);
  // Estado de la barra para una experiencia total dada.
  let shownLvl = -1;
  const paint = (total: number) => {
    const l = levelOf(total),
      into = total - xpForLevel(l),
      need = levelNeed(l);
    if (l !== shownLvl) {
      lvl.textContent = '✦ Prestigio ' + l;
      // Al pasar de nivel durante la cuenta: destello y aviso.
      if (shownLvl >= 0 && l > shownLvl) {
        box.className = 'tally';
        void box.offsetWidth;
        box.className = 'tally up';
        up.textContent = '¡Nivel ' + l + '! ' + ups(l - lvl0);
        up.hidden = false;
      }
      shownLvl = l;
    }
    prog.textContent = Math.floor(into) + '/' + need + ' XP';
    fill.style.transform = 'scaleX(' + Math.min(1, into / need).toFixed(4) + ')';
  };
  paint(end);
  if (lvl1 > lvl0) up.textContent = '¡Nivel ' + lvl1 + '! ' + ups(lvl1 - lvl0);
  else up.hidden = true;
  if (REDUCED || !(d.chips || d.xp)) return box;

  let t0 = 0;
  const step = (now: number) => {
    // Pantalla cambiada antes de acabar: se deja.
    if (t0 && !box.isConnected) return;
    if (!t0) {
      t0 = now;
      up.hidden = true;
    }
    const k = Math.min(1, (now - t0) / DUR),
      a = ease(Math.min(1, k * 1.6)),
      b = ease(Math.max(0, Math.min(1, (k - 0.15) * 1.5))),
      c = ease(Math.max(0, (k - 0.25) / 0.75));
    chips.textContent = '+' + Math.round(d.chips * a);
    xp.textContent = '+' + Math.round(d.xp * b) + ' XP';
    paint(d.xp0 + d.xp * c);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return box;
}
