/* ===== Prestigio =====
   Progresión entre expediciones al estilo roguelite: cada expedición
   (caigas, extraigas o ganes) da experiencia de prestigio por cada
   oleada superada, más cuanto más lejos, y un extra por cada jefe
   tumbado. Cada nivel deja elegir una mejora permanente entre tres.
   Las mejoras se acumulan y no caducan: la primera vez se cae pronto y
   los jefes parecen imposibles; tras varias vueltas el personaje está
   muy chetado y se gana con estrategia.

   Como eternal.ts, este módulo es solo datos y funciones puras, sin
   importaciones: rootMeta() (expedition.ts) lo usa para validar el
   guardado al cargar el módulo. Los efectos viven donde ocurren
   (applyPrestige en expedition.ts y sus puntos de uso). */

export interface PrestigeMark {
  id: string;
  name: string;
  // Lo que da cada rango.
  detail: string;
  max: number;
}

/* Mejoras de prestigio. Las de números se notan rango a rango; las
   raras cambian cómo se juega. 62 rangos en total: no se llenan nunca
   del todo, así cada personaje acaba siendo distinto. */
export const MARKS: PrestigeMark[] = [
  { id: 'fuerza', name: 'Mano dura', detail: '+15 % de todo tu daño', max: 5 },
  { id: 'cadencia', name: 'Gatillo fácil', detail: 'Disparas un 10 % más rápido', max: 4 },
  { id: 'canon', name: 'Cañón de más', detail: 'Un proyectil más por disparo', max: 2 },
  { id: 'critico', name: 'Ojo del tuerto', detail: '+6 % de crítico y críticos más fuertes', max: 3 },
  { id: 'perfora', name: 'Bala que no para', detail: 'Atraviesas un zombi más', max: 2 },
  { id: 'jefes', name: 'Cazajefes', detail: '+25 % de daño a los jefes', max: 3 },
  { id: 'gemelo', name: 'Gemelo fantasma', detail: 'Disparas también hacia atrás', max: 2 },
  { id: 'sierras', name: 'Sierras eternas', detail: 'Tres sierras giran siempre contigo', max: 1 },
  {
    id: 'tormenta',
    name: 'Tormenta de plomo',
    detail: 'Cada pocos segundos, balas en todas direcciones',
    max: 2,
  },
  { id: 'granada', name: 'Granadero', detail: 'Uno de cada pocos disparos explota', max: 3 },
  { id: 'cadaver', name: 'Cadáveres bomba', detail: 'Tus víctimas pueden reventar y dañar a otras', max: 2 },
  { id: 'vida', name: 'Corazón de hierro', detail: '+20 de vida máxima', max: 5 },
  { id: 'blindaje', name: 'Costras', detail: 'Recibes un 8 % menos de daño', max: 4 },
  { id: 'vampiro', name: 'Sed', detail: 'Cada baja te cura 1', max: 2 },
  { id: 'regen', name: 'Sangre espesa', detail: '+0,5 de vida por segundo', max: 3 },
  { id: 'fenix', name: 'Fénix', detail: 'Una vez más por expedición, al caer te levantas', max: 2 },
  {
    id: 'esquiva',
    name: 'Pies ligeros',
    detail: 'Esquivas un 12 % más a menudo y corres un 5 % más',
    max: 3,
  },
  { id: 'botin', name: 'Ojo para la chatarra', detail: 'Cada chatarra que recoges vale 1 más', max: 2 },
  { id: 'fondos', name: 'Fondos de guerra', detail: 'Empiezas con +20 de chatarra', max: 3 },
  { id: 'alquimia', name: 'Alquimia', detail: 'Los powerups duran un 25 % más', max: 2 },
  { id: 'suerte', name: 'Coleccionista', detail: 'Caen más orbes de powerup', max: 3 },
  { id: 'arsenal', name: 'Arsenal', detail: 'Cada oleada empieza con un powerup al azar', max: 2 },
  {
    id: 'llama',
    name: 'Llama eterna',
    detail: 'La luz drena un 20 % menos y llega un 10 % más lejos',
    max: 2,
  },
];
export const MARK_OFFERS = 3;

export interface Prestige {
  // Experiencia total ganada y nivel alcanzado.
  xp: number;
  lvl: number;
  // Mejoras ganadas que aún no se han elegido.
  pending: number;
  // Las tres que se ofrecen ahora: se guardan para que salir y volver
  // no dé otra tirada.
  offer: string[];
  // Mejoras elegidas: id → rango.
  marks: Record<string, number>;
}

export function emptyPrestige(): Prestige {
  return { xp: 0, lvl: 0, pending: 0, offer: [], marks: {} };
}
export function markMax(id: string) {
  return MARKS.find((m) => m.id === id)?.max ?? 0;
}
export function markInfo(id: string) {
  return MARKS.find((m) => m.id === id);
}
/* Experiencia para pasar del nivel n al n+1: sube poco a poco, así
   cada expedición da una o varias mejoras durante mucho tiempo. */
export function levelNeed(n: number) {
  return 12 + 6 * n;
}
/* Experiencia acumulada para tener el nivel n. */
export function xpForLevel(n: number) {
  return 12 * n + 3 * n * (n - 1);
}
export function levelOf(xp: number) {
  let n = 0;
  while (xpForLevel(n + 1) <= xp) n++;
  return n;
}
/* Extra por tumbar a cada jefe (acto 1, 2 y 3). */
export const BOSS_XP = [20, 40, 80];
/* Experiencia de una expedición: cada oleada superada vale su número
   (la 1 da 1, la 20 da 20), más el extra de cada jefe tumbado. Caer
   aposta pronto no compensa: la oleada 8 sola vale más que las 3
   primeras juntas. */
export function runXp(cleared: number, actWaves = 10) {
  const w = Math.max(0, Math.floor(cleared));
  let xp = (w * (w + 1)) / 2;
  for (let act = 1; act <= BOSS_XP.length; act++) if (w >= act * actWaves) xp += BOSS_XP[act - 1];
  return xp;
}
/* Tres mejoras distintas al azar entre las que no están al máximo. */
export function rollMarks(rand: () => number, marks: Record<string, number>, n = MARK_OFFERS) {
  const pool = MARKS.filter((m) => (marks[m.id] || 0) < m.max).map((m) => m.id),
    out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice((rand() * pool.length) | 0, 1)[0]);
  return out;
}
/* Prestigio de un guardado: lo raro se corrige o se descarta en vez de
   romper la carga. El nivel se recalcula con la experiencia y las
   mejoras pendientes no pueden pasar de lo que da ese nivel. */
export function cleanPrestige(d: unknown): Prestige {
  const out = emptyPrestige();
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  const o = d as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  out.xp = num(o.xp);
  out.lvl = levelOf(out.xp);
  if (o.marks && typeof o.marks === 'object' && !Array.isArray(o.marks))
    for (const m of MARKS) {
      const v = (o.marks as Record<string, unknown>)[m.id];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 1)
        out.marks[m.id] = Math.min(m.max, Math.floor(v));
    }
  const chosen = Object.values(out.marks).reduce((a, b) => a + b, 0);
  out.pending = Math.min(num(o.pending), Math.max(0, out.lvl - chosen));
  if (Array.isArray(o.offer) && out.pending > 0)
    out.offer = o.offer
      .filter((id): id is string => typeof id === 'string' && (out.marks[id] || 0) < markMax(id))
      .filter((id, i, a) => a.indexOf(id) === i)
      .slice(0, MARK_OFFERS);
  return out;
}
