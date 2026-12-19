/* Progresión entre expediciones: potenciadores eternos, que se compran
   con fichas y duran para siempre.

   Este módulo es solo datos y funciones puras, sin importaciones:
   rootMeta() (expedition.ts) lo usa para validar el guardado al cargar
   el módulo, y así no depende del orden de evaluación de los módulos.
   Los efectos viven donde ocurren, en expedition.ts y sprites.ts. */

export interface Perm {
  id: string;
  name: string;
  // Lo que da cada rango.
  detail: string;
  // Precio en fichas de cada rango: su longitud es el máximo.
  costs: number[];
}

/* Mejoras pequeñas y caras a propósito: la curva de cada expedición
   sigue siendo un reto y la fuerza llega poco a poco, partida a
   partida. Todo junto cuesta 223 fichas (una expedición completa en
   Normal paga unas 22). Las Noches compensan desde arriba. */
export const PERMS: Perm[] = [
  { id: 'hide', name: 'Piel curtida', detail: '+10 de vida máxima por rango', costs: [6, 12, 20] },
  { id: 'aim', name: 'Pulso firme', detail: '+1 de daño base por rango', costs: [8, 16, 26] },
  {
    id: 'pockets',
    name: 'Bolsillos hondos',
    detail: 'Empiezas con +5 de chatarra por rango',
    costs: [5, 10, 16],
  },
  {
    id: 'thick',
    name: 'Mecha gruesa',
    detail: 'Cada oleada empieza con +5 % de luz por rango',
    costs: [6, 12, 20],
  },
  {
    id: 'eye',
    name: 'Ojo de chatarrero',
    detail: 'El primer «volver a tirar» de cada visita al taller es gratis',
    costs: [14],
  },
  {
    id: 'counter',
    name: 'Mostrador ancho',
    detail: 'El taller ofrece 4 mejoras comunes en vez de 3',
    costs: [22],
  },
  {
    id: 'second',
    name: 'Segunda mecha',
    detail: 'Una vez por expedición, al caer te levantas con el 40 % de vida',
    costs: [30],
  },
];

export function permMax(id: string) {
  return PERMS.find((p) => p.id === id)?.costs.length ?? 0;
}
/* Precio del siguiente rango, o null si ya está al máximo. */
export function permCost(id: string, rank: number) {
  return PERMS.find((p) => p.id === id)?.costs[rank] ?? null;
}
/* Rangos de un guardado: solo ids conocidos, enteros y dentro del
   máximo. Lo raro se descarta en vez de romper la carga. */
export function cleanPerms(d: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const p of PERMS) {
    const v = (d as Record<string, unknown>)[p.id];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 1)
      out[p.id] = Math.min(p.costs.length, Math.floor(v));
  }
  return out;
}
