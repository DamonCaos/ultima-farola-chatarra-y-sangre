// Tipos de las entidades y del estado del juego.
// El código heredado era JavaScript con globales; aquí cada entidad
// tiene su forma explícita para que TypeScript cace errores al escribir.
import type { Prestige } from './prestige';

export interface Vec {
  x: number;
  y: number;
}

export type KitId = 'marks' | 'coil' | 'drone' | 'keeper';
export type Difficulty = 'normal' | 'pesadilla';
export type GameMode = 'mission' | 'rogue' | 'endless';
export type GameState =
  | 'menu'
  | 'brief'
  | 'play'
  | 'pause'
  | 'over'
  | 'win'
  | 'up'
  | 'evoMenu'
  | 'work'
  | 'contract'
  | 'bank'
  | 'royal';

/* Estado de animación procedural (ver anim.ts): ángulo visual con
   inercia, fase y amplitud del ciclo de paso, posición anterior
   para medir el desplazamiento real y velocidad suavizada. */
export interface AnimState {
  va?: number;
  gait?: number;
  gaitAmt?: number;
  px?: number;
  py?: number;
  spd?: number;
  mvx?: number;
  mvy?: number;
  face?: number;
  atk?: boolean;
  atkT?: number;
  atkAmt?: number;
  hitA?: number;
  born?: number; // segundos desde que apareció (fundido de entrada)
  rise?: number; // 1 si nació a la vista: con Phaser sale del suelo
}

export interface Player extends Vec, AnimState {
  hp: number;
  max: number;
  sp: number;
  rate: number;
  dmg: number;
  shots: number;
  pierce: number;
  cd: number;
  a: number;
  vamp: number;
  arm: number;
  regen: number;
  crit: number;
  luck: number;
  dur: number;
  gren: number;
  kb: number;
  n: number;
  boom: number;
  twin: number;
  saw: number;
  storm: number;
  kc: number;
  need: number;
  mx: number;
  my: number;
}

export type ZombieKind = 'normal' | 'fast' | 'brute' | 'spit' | 'sapper' | 'boss' | 'dimmer';

export interface Zombie extends Vec, AnimState {
  r: number;
  kind: ZombieKind;
  hp: number;
  max: number;
  sp: number;
  col: string;
  shirt?: string;
  hit: number;
  ph: number;
  boss?: number;
  sapper?: boolean;
  spit?: number;
  mark?: boolean;
  push?: number;
  base?: number;
  sc?: number;
  at?: number;
  n?: number;
  rush?: number;
  channel?: boolean;
  // Anti-softlock (loop.ts): ancla de progreso, tiempo sin avanzar
  // ni recibir daño y ventana de objetivo prioritario tras rescate.
  stuckT?: number;
  anchorX?: number;
  anchorY?: number;
  anchorHp?: number;
  rescueT?: number;
  // Segunda fase del Capataz (ver boss.ts).
  phase?: 1 | 2 | 3;
  enraged?: boolean;
  bossBaseSp?: number;
  bossState?:
    | 'idle'
    | 'enrage'
    | 'windup'
    | 'charge'
    | 'exposed'
    | 'roar'
    | 'recover'
    // Jefes de acto (bosses.ts): el Jardinero y el Devorador.
    | 'snipwind'
    | 'lungewind'
    | 'lunge'
    | 'sow'
    | 'rootwind'
    | 'roots'
    | 'bloom'
    | 'intro'
    | 'stalk'
    | 'feed'
    | 'stagger'
    | 'howl'
    | 'eclipse'
    | 'spiral'
    | 'maw';
  bossT?: number;
  chargeCd?: number;
  roarCd?: number;
  chargeA?: number;
  chargeHit?: boolean;
  // Capataz de la expedición: va por la segunda carga seguida.
  second?: boolean;
  steamT?: number;
  // Memoria de los jefes de acto (bosses.ts): enfriamientos a-e, daño
  // recibido mientras come, vida del fotograma anterior y giro.
  bx?: {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    fed: number;
    last: number;
    spin: number;
    dir: number;
    burst: number;
    // Zancada del Jardinero: largo del salto y duración de su aviso.
    len: number;
    wind: number;
  };
  // Goteo de la bomba (loop.ts): no da chatarra ni cuenta para orbes.
  drip?: boolean;
}

/* Zombi recién abatido: solo se dibuja (cae y se funde), ya no
   colisiona ni cuenta para la oleada. */
export interface Corpse {
  z: Zombie;
  t: number;
}

export interface Bullet extends Vec {
  vx: number;
  vy: number;
  n: number;
  seen: Set<Zombie>;
  boom?: boolean;
  dead?: number;
  // Solo dibujo: altura del cañón sobre la línea de tiro y boca del
  // arma (en coordenadas lógicas) desde la que empieza a verse.
  hz?: number;
  mx?: number;
  my?: number;
  // Rebotes que le quedan contra cajas y rocas (mejora Rebote).
  bounce?: number;
}

export interface Particle extends Vec {
  vx: number;
  vy: number;
  t: number;
  col: string;
}

export interface PowerupDrop extends Vec {
  k: string;
}

export interface ScrapDrop extends Vec {
  val: number;
  t0: number;
}

export interface Arc {
  a: Vec;
  b: Vec;
  t: number;
  violet?: number;
}

export interface Ring extends Vec {
  r: number;
  col: string;
  t: number;
  max: number;
}

export interface Mote extends Vec {
  t: number;
  m?: number; // vida inicial, para animar la entrada
  label: string | number;
  scrap?: boolean;
}

export interface AcidZone extends Vec {
  r: number;
  t: number;
  max: number;
  hit: boolean;
}

export interface AcidDrop extends Vec {
  vx: number;
  vy: number;
  t: number;
}

export interface Hint {
  title: string;
  text: string;
}

export interface TrailPoint extends Vec {
  t: number;
}

export interface FxMessage {
  t: number;
  m?: number; // duración inicial, para animar entrada y salida
  n: string;
  col: string;
}

// Temporizadores de powerups y efectos. Los ids de powerup (PW en
// classic.ts) comparten nombre con estos campos numéricos; el acceso
// dinámico por id se hace con un cast localizado en classic/loop.
export interface Fx {
  dcd: number;
  dmax: number;
  inv: number;
  stop: number;
  scd?: number; // enfriamiento del hitstop de críticos
  trail: TrailPoint[];
  flank: { t: number; n: number } | null;
  msg?: FxMessage;
  acid?: AcidDrop[];
  arc?: Vec[];
  al?: number;
  pos?: Vec;
  hole?: Vec;
  // Temporizadores de powerup (segundos restantes).
  mini?: number;
  fuego?: number;
  sierra?: number;
  hielo?: number;
  nova?: number;
  escudo?: number;
  rayo?: number;
  furia?: number;
  turbo?: number;
  torreta?: number;
  iman?: number;
  agujero?: number;
  meteoro?: number;
  dios?: number;
  laser?: number;
  gigante?: number;
  clon?: number;
  // Contadores internos de cadencia de cada efecto.
  tw?: number;
  st?: number;
  nt?: number;
  rt?: number;
  tt?: number;
  mt?: number;
  dt?: number;
  ct?: number;
}

export interface Relay {
  done: number;
  progress: number;
  clock: number;
  points: number[][];
}

export interface Guard {
  hp: number;
  spare: number;
  repair: number;
  hit: number;
}

export interface Lamp {
  energy: number;
  installed: number;
  carry: boolean;
  fuse: number[] | null;
  serial: number;
  out: boolean;
  relay?: Relay | null;
  guard?: Guard | null;
}

export interface Caravan extends Vec {
  hp: number;
  max: number;
  speed: number;
  dropT: number;
  hit: number;
}

/* La bomba de la oleada 4 (bomb.ts): t es la cuenta atrás en
   segundos de juego y nunca se pausa en partida; order es el orden
   de corte de los 4 cables y cut el progreso, que persiste al
   salir a luchar y reentrar. armed evita que el panel se reabra
   solo al cerrarlo: hay que alejarse y volver a acercarse. */
/* Enigmas de la bomba (bomb.ts). */
export type BombPuzzle = 'rules' | 'liar' | 'flash';
export type BombRuleKind = 'before' | 'next' | 'apart' | 'gap' | 'middle' | 'edge' | 'notFirst' | 'notLast';
/* Regla sobre los símbolos del orden secreto: a y b son índices de
   WIRES (b = -1 en las de un solo símbolo). */
export interface BombRule {
  k: BombRuleKind;
  a: number;
  b: number;
}
/* Banco de bombas (bench.ts): la bomba elegida (escalón y enigma,
   null = al azar) y cómo acabó: resultado, segundos que sobraron y
   la cuenta atrás hasta la pantalla final. */
export interface BombDrill {
  tier: number;
  puzzle: BombPuzzle | null;
  done?: 'ok' | 'boom';
  left?: number;
  endT?: number;
}
export interface Bomb extends Vec {
  // Escalón: 0 la de la calle (oleada 4), 1 la del parque (oleada 14).
  tier: number;
  puzzle: BombPuzzle;
  t: number;
  total: number;
  // Símbolo que lleva cada cable (índice de WIRES); el color es el de
  // su posición. Normalmente coinciden.
  faces: number[];
  // La solución: cables que hay que cortar, en orden.
  order: number[];
  // Las reglas: pistas del panel.
  rules: BombRule[];
  // El cable que miente: orden escrito (índices de WIRES, cada uno con
  // su color y su símbolo de siempre), de qué fiarse, el giro de la
  // carcasa y el cable que parpadea y no se corta (-1 si no hay).
  chips: number[];
  trust: 'color' | 'symbol';
  twist: 'written' | 'reverse' | 'skip';
  flicker: number;
  // La farola parpadea: segundos dentro del parpadeo (-1 si no está
  // parpadeando), si el primero espera a que la farola esté en
  // pantalla, último símbolo que ha sonado y repeticiones pedidas.
  flashT: number;
  flashWait: boolean;
  flashI: number;
  replays: number;
  cut: number;
  open: boolean;
  armed: boolean;
  beepT: number;
  threat: number;
  dripT: number;
}

/* Vida y luz del momento en que se salió a media oleada. */
export interface RunLeft {
  hp: number;
  lamp: number;
}
export interface Run {
  kit: KitId;
  practice: boolean;
  // Banco de jefes (bench.ts): el acto del jefe; ausente en el resto.
  // Nunca se guarda ni toca la expedición guardada.
  bench?: number;
  // Banco de bombas (bench.ts); como el de jefes, nunca se guarda.
  drill?: BombDrill;
  diff: Difficulty;
  bursts: number[];
  bossDone: boolean;
  scrap: number;
  earned: number;
  cleared: number;
  paid: boolean;
  active: string | null;
  waveSize: number;
  lvl: Record<string, number>;
  ev: Record<string, boolean>;
  drops: ScrapDrop[];
  arcs: Arc[];
  rings: Ring[];
  debt: AcidZone[];
  motes: Mote[];
  meter: number;
  // Última oleada de jefe tras la que se eligió seguir (0: ninguna).
  // Con algo distinto de 0, caer cobra solo una parte (campaign.ts).
  onward: number;
  cool: number;
  acid: number;
  over: number;
  drone: Vec | null;
  serial: number;
  invest: number;
  chain: number;
  chainTime: number;
  peak: number;
  contracts: number;
  burnT: number;
  caravan: Caravan | null;
  caravanRewarded: boolean;
  bomb: Bomb | null;
  // Enigmas de bomba ya salidos en la expedición: no se repiten.
  puzzles?: BombPuzzle[];
  // Taller aleatorio (expedition.ts): ofertas comunes de la visita.
  shop: ShopState;
  // Chatarra al rojo: cargas de daño por recogida y su temporizador.
  heat: number;
  heatT: number;
  // Noche elegida (0 = sin noche): reglas acumuladas de expedition.ts.
  night: number;
  // Segunda mecha (potenciador eterno) ya gastada en esta expedición.
  revived: boolean;
  // Veces que el Fénix (prestigio) te ha levantado en esta expedición.
  rises?: number;
  // Vida y luz con las que saliste a media oleada (runsave.ts): al
  // continuar, la oleada repetida empieza con esa luz como mucho.
  left?: RunLeft | null;
  // Legado que se gastó al empezar esta expedición (o null).
  legacy: string | null;
}

/* Ofertas comunes del taller en la visita de la oleada wave: rolls
   tiradas pagadas en esta visita y keep la reservada para la próxima. */
export interface ShopState {
  wave: number;
  offers: string[];
  rolls: number;
  keep: string | null;
}

export interface Meta {
  bank: number;
  best: number;
  wins: number;
  opened: Record<KitId, boolean>;
  // Noche más alta desbloqueada (0 = ninguna todavía).
  nights: number;
  // Potenciadores eternos comprados: id de eternal.ts → rango.
  perm: Record<string, number>;
  // Legado pendiente de un guardado anterior al prestigio (eternal.ts):
  // ya no se ofrecen, pero el que quedara se gasta en la próxima.
  legacy: string | null;
  // Prestigio: experiencia, nivel y mejoras permanentes (prestige.ts).
  prestige: Prestige;
  // Avisos de primera vez ya vistos (hint en core.ts): no se repiten de
  // una partida a otra.
  taught: string[];
}

export interface ClassicSave {
  pts: number;
  n: number;
  lv: Record<string, number>;
}

export interface Joy {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
}

export interface Kit {
  name: string;
  line: string;
  color: string;
  fee: number;
}

// [id, nombre, detalle, coste base, rango máximo, aplicar]
export type Upgrade = [string, string, string, number, number, () => void];
// [id, etiqueta, coste base, rango máximo, aplicar]
export type ShopItem = [string, string, number, number, () => void];
// [etiqueta, acción, clase?]
export type MenuOption = [string, () => void, string?];
