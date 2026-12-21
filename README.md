# Última farola · Chatarra y sangre

![Captura del juego: el soldado dispara con la linterna del rifle junto a la farola, un zombi cae abatido y otros se acercan entre la sangre del asedio](docs/captura.jpg)

[![Tests](https://github.com/DamonCaos/ultima-farola-chatarra-y-sangre/actions/workflows/tests.yml/badge.svg)](https://github.com/DamonCaos/ultima-farola-chatarra-y-sangre/actions/workflows/tests.yml)

**▶ [Jugar ahora](https://damoncaos.github.io/ultima-farola-chatarra-y-sangre/)** · en el navegador del móvil o del PC, o instalado como app que funciona sin conexión

Juego de supervivencia contra zombis visto desde arriba, en TypeScript con Vite y Phaser 3. El mapa es más grande que la pantalla y la cámara te sigue. Defiendes la última farola durante una campaña de 30 oleadas en tres actos (la calle, el parque y el infierno), cada uno con su jefe: te mueves, disparas automáticamente, recoges chatarra y eliges mejoras entre oleadas. Es un roguelite: la primera vez se cae pronto y los jefes parecen imposibles, pero cada expedición da **prestigio**, mejoras permanentes que se acumulan hasta dejar un personaje muy chetado.

## Kits

- **Piromante** — los críticos marcan; los marcados explotan al morir.
- **Bobina** — esquivar carga la farola y descarga rayos.
- **Chatarrero** — un dron recoge chatarra y entra en sobrecarga.
- **Farolero** (10 fichas) — su luz llega un 25 % más lejos y las esquivas perfectas alimentan la farola; una de sus evoluciones hace que la luz queme a los zombis dentro del círculo.

## Enemigos con nombre propio

Desde la oleada 6 aparece el **Apagador** (anillo índigo y luna): se planta a distancia de la farola y canaliza un pulso que estrecha la luz mientras vive. No es el más duro, pero si lo ignoras juegas casi a oscuras: hay que priorizarlo.

Al final del primer acto, en la oleada 10, manda **El Capataz**, y al bajar del 60 % de vida entra en **furia**: corre más, se para y brilla con un carril rojo antes de cargar en línea recta, y ruge para llamar una mini-horda desde los bordes haciendo temblar la farola y estrechando la luz. La carga se esquiva, pero si fallas la primera vuelve a cargar enseguida con un aviso más corto; si esquivas las dos, queda expuesto unos segundos recibiendo daño extra. Tumbarlo tras la furia paga 16 de chatarra y +1 ficha. (En las variantes clásicas sigue siendo el de antes: furia a media vida y una sola carga.)

## Campaña: tres actos y tres jefes

| Acto | Oleadas | Escenario   | Jefe                |
| ---- | ------- | ----------- | ------------------- |
| I    | 1-10    | La calle    | El Capataz          |
| II   | 11-20   | El parque   | El Jardinero        |
| III  | 21-30   | El infierno | El Devorador de luz |

Cada acto tiene contratos en sus oleadas 3, 6 y 9 y la caravana en la 8; las bombas salen en la oleada 4 de los dos primeros actos (la 4 y la 14). Las dos primeras oleadas de los actos II y III dan un respiro (un 20 % y un 10 % menos de zombis) para que cambiar de escenario no sea un muro. Los jefes van de menos a más: 19.800, 64.500 y 150.000 de vida, y sus golpes pegan ×1,6, ×1,5 y ×2 (el Devorador es el que más muerde: sus fauces quitan 100). Están pensados para el prestigio y calibrados con dos simuladores que juegan con el código real y un bot que esquiva con reflejos de jugador medio en el móvil (decide cada 0,22-0,25 s; ver «Simuladores»). En el banco de jefes, con el equipo típico de una partida, el bot tumba al Capataz 4 de cada 6 veces con prestigio 1, en uno o dos minutos; al Jardinero, 2 de 6 con prestigio 12, en dos o tres; y al Devorador, ninguna de 6 con prestigio 25 y 5 de 6 con prestigio 40, en unos tres minutos. El gigante y el láser, que contra la horda hacen daño según la vida del zombi, contra un jefe hacen un daño fijo: antes lo tumbaban al instante.

**Extraer o seguir.** Tras tumbar al Capataz y al Jardinero eliges: **extraer** y cobrar tus fichas (×1 tras el primer acto, ×1,25 tras el segundo) o **seguir** al acto siguiente recuperando 10 de vida. Seguir es arriesgar: si caes después, cobras la mitad. Solo superar la oleada 30 cuenta como victoria: paga ×1,5, sube tu récord y desbloquea la siguiente noche.

**El Jardinero** (oleada 20) es un guarda de parque muerto con sombrero de paja y unas tijeras de podar enormes. Avisa antes de cada tijeretazo, que pega en un cono delante de él, y siembra espinos que frenan y pinchan. Si te alejas, marca un carril en el suelo, **salta** hacia ti y corta al caer: no se le puede tener a distancia para siempre. A media vida **florece**: hace brotar tres hileras de raíces marcadas en el suelo, y al brotar se queda **enraizado** unos segundos recibiendo un 50 % más de daño. También llama plantones desde los espinos.

**El Devorador de luz** (oleada 30) se presenta con cartel de cine y va directo a la farola **a comérsela**: la luz baja mientras come (nunca del todo) hasta que le haces daño suficiente, momento en que la suelta, retrocede y queda expuesto. A dos tercios **arde**: te persigue, llueve fuego en círculos avisados, gira espirales de sombra con huecos y saca un coro de muertos de la lava. A un tercio llega el **eclipse**: oscurece la noche y se traga parte de la luz, gira espirales de cuatro brazos y abre unas **fauces** que te arrastran y muerden; después del mordisco queda expuesto. Al caer estalla en luz, la horda arde con él y amanece.

**Banco de jefes.** Desde el inicio puedes luchar contra cualquiera de los tres jefes sin jugar las oleadas de antes. Eliges jefe, kit, dificultad y equipo: el de una partida normal a esas alturas (lo que ha invertido de media el simulador de expediciones al llegar a cada jefe: unas 340 y 640 de chatarra, y casi todo el taller en el acto 3, gastada sobre todo en mejoras base, más una evolución por acto) o todo a tope. Empiezas en el taller de la oleada anterior, donde puedes gastar lo que sobra, y el jefe sale nada más empezar con sus 8 de escolta. Llevas tu prestigio, así que sirve para ver si ya estás listo; para probar un jefe sin jugar tantas vueltas, también puedes simular un prestigio de nivel 10, 20, 30 o 45, con las mejoras repartidas como las elegiría alguien con experiencia (no cambia el tuyo). Es práctica: no da fichas ni experiencia, no cuenta para el récord, no se guarda y no toca tu expedición guardada. Al terminar puedes repetirlo o elegir otro.

**Banco de bombas.** Igual, pero con las bombas: juegas la oleada 4 con el enigma que elijas (un botón por enigma, o al azar) y con la bomba de la calle (4 cables) o la del parque (5 cables), con horda de verdad y el equipo de quien llega ahí (unos 100 de chatarra invertidos), y eliges kit y dificultad. Al resolverla ves los segundos que te sobraron y puedes repetir la misma. Tampoco se guarda, ni paga, ni toca tu expedición guardada.

## Evento: las bombas (oleadas 4 y 14)

En la oleada 4 de los dos primeros actos aparece una bomba pegada a la farola, dentro de su luz (en el lado contrario a donde estés, para que el panel no salte nada más aparecer), con 90 s de cuenta atrás (75 en Pesadilla). La de la calle tiene 4 cables; la del parque, 5 cables y un enigma más duro. El reloj **no se pausa nunca** en partida: al acercarte se abre el panel de cables a pantalla completa y el mundo sigue corriendo detrás, con los zombis acercándose y pudiendo dañarte inmóvil (con las manos en los cables no te mueves ni disparas). Equivocarte de cable resta 8 s. Un aviso crece cuando la horda se acerca y el botón «Volver a luchar» siempre está visible: sales, despejas la zona y reentras dando un paso fuera de la bomba y volviendo, con el progreso intacto. La oleada **no termina hasta desactivar la bomba o que explote**, aunque acabes con todos los zombis (si se acaban los refuerzos, entra un goteo lento que no da chatarra ni orbes, para que esperar no sea farmeo). Desactivar la de la calle paga 14 de chatarra y 1 ficha, y la del parque 28 y 2; las dos, la luz al máximo. Si explota, daño fuerte (34 y 50) con suelo de vida y la luz cae al mínimo, pero la partida sigue.

El panel nunca enseña el orden tal cual: cada bomba trae un **enigma** al azar, sin repetir en la misma expedición:

- **Las reglas.** Frases cortas sobre los símbolos («☠ va justo después de ⚙», «✦ no va ni primero ni último», «entre ☾ y ☠ hay justo un cable»…) con las que solo un orden es posible: 3 reglas con 4 cables y 4 con 5. Se generan desde el orden secreto y se comprueba a fuerza bruta que la solución es única y que ninguna regla sobra.
- **El cable que miente.** La bomba trae el orden escrito, pero dos cables se han intercambiado el símbolo, así que en ellos el color y el símbolo señalan cables distintos. La carcasa dice de cuál fiarse («Fíate del COLOR» o «del SÍMBOLO») y añade un giro: en el orden escrito, al revés, o sin cortar el cable que parpadea (con movimiento reducido, el de borde a rayas). La del parque siempre trae uno de los dos giros difíciles.
- **La farola parpadea.** La farola enseña el orden símbolo a símbolo, sobre ella, con una nota por cable; el panel solo muestra huecos. El primer parpadeo espera a que la farola esté en pantalla y se anuncia. Desde el panel puedes pedir que parpadee otra vez (la primera es gratis, las demás cuestan 3 s); mientras parpadea, el panel se aparta y tienes las manos libres: puedes moverte, disparar y esquivar sin dejar de mirarla. Al acabar, el panel vuelve si sigues junto a la bomba y, si te has ido a pelear, se cierra.

## Evento: caravana de chatarra

En la oleada 8 de cada acto (8, 18 y 28) una caravana cruza la arena soltando chatarra. Los zombis cercanos la atacan: si llega al otro lado ganas 12 de chatarra y 1 ficha; si sobrevive hasta limpiar la oleada, 8 de chatarra y 1 ficha. Si cae, no hay premio.

## Cómo se juega

- **Móvil:** joystick táctil para moverte y botón ⚡ para esquivar.
- **Teclado:** WASD o flechas para moverte, Espacio para esquivar, P o Esc para pausar y F para la pantalla completa.
- **Mando** (Xbox, PlayStation, Steam Deck…): stick izquierdo o cruceta para moverte, A, RB o RT para esquivar y Start para pausar. En los menús y en el panel de la bomba, la cruceta cambia de botón, A pulsa y B vuelve.
- Esquivar cerca de los enemigos carga la farola; al llenarla, descarga rayos.
- La luz de la farola se estrecha con el tiempo (drena ~1,7 %/s al principio y ~3,8 %/s desde la oleada 16 si te alejas) y se alimenta de la chatarra que recoges (+8 % por recogida normal en la oleada 1, que crece hasta ~+12,8 % en la 16 para que el drenaje no la deje atrás): salir a por ella compite con quedarse a salvo. Desde la oleada 16 ni el drenaje ni la luz por chatarra suben más: el reto del tercer acto son la horda y el jefe. Las oleadas duran de ~45 s a ~80 s, con entradas por los flancos como picos de presión.
- Entre oleadas gastas la chatarra en mejoras o ahorras para evolucionar tu kit. Los zombis aguantan mucho y cada vez más (ver «La curva» en Prestigio) y los orbes de mejora son escasos, unos 3-5 por oleada: cada uno cuenta y las mejoras de daño se notan necesarias.
- La primera vez que aparece algo nuevo, un aviso emergente pausa el juego y espera tu OK: así no se te escapa ninguna mecánica.

Modos: expedición de 30 oleadas en tres actos como modo principal, variantes clásicas (fusibles, asedio y oleadas sin final) y selector de dificultad Normal/Pesadilla.

## Guardar y continuar

La expedición (y el laboratorio) se guarda sola en cada parada entre oleadas: el taller, la tienda de evoluciones y la decisión tras cada jefe (extraer o seguir). Haber elegido seguir también se guarda: salir y continuar no lo deshace. Si cierras la pestaña o el móvil mata el navegador, al volver el inicio ofrece **Continuar expedición** con el kit, la oleada, la dificultad y la noche, y retomas en el mismo punto, con la misma tirada del taller. Desde la pausa puedes **salir y continuar luego** (repetirás la oleada en curso desde su comienzo) o **abandonar la expedición**, que borra la partida guardada. Empezar una expedición nueva con una guardada pide confirmación. Al cobrar o caer se borra la partida guardada. No se guardan los powerups activos ni los orbes del suelo, y las bombas nunca llegan a guardarse porque la oleada no termina hasta resolverlas (sí se guarda qué enigmas han salido, para no repetirlos).

## Instalar como app y jugar sin conexión

El juego es una app web instalable (PWA). Desde Ajustes › **Instalar como app**, o con el botón de instalar del navegador (Chrome o Edge en el PC, Chrome en Android; en el iPhone, Safari › Compartir › Añadir a pantalla de inicio), queda con su icono y se abre en su propia ventana o a pantalla completa. Funciona sin conexión: la primera visita guarda el juego entero (unos 3 MB) y cada pieza de música se guarda la primera vez que suena; sin red, la que aún no ha sonado se sustituye por la música generada. Cuando sale una versión nueva, se baja sola y el inicio ofrece **Versión nueva lista** para estrenarla. La versión (número y commit) sale en Ajustes, en Créditos y en el registro de errores.

En el PC, el juego se pausa al cambiar de ventana, la tecla F o Ajustes ponen la pantalla completa y, como app instalada, el inicio tiene **Salir del juego**. En pantallas grandes la vista se amplía para ver la misma porción de mapa que en un portátil, en vez de verse todo diminuto.

**Copia de seguridad** (Ajustes, desde el inicio) guarda el progreso en un fichero o lo copia como texto, y lo carga en otro dispositivo; en el iPhone, la app instalada guarda aparte de Safari y así se pasa de una a otra. Antes de sustituir nada dice qué trae la copia y qué tienes ahora, y una copia dañada o de otro juego se rechaza sin tocar nada. Los ajustes no van en la copia.

## Taller aleatorio

Las mejoras del kit siempre están en el taller; de las comunes salen **3 al azar** entre las que no tienes al máximo, y al menos una es **base** (Munición pesada, Alimentación rápida, Segundo cañón o Blindaje de calle) mientras te quede alguna por subir. Puedes:

- **Volver a tirar** por 3 ⚙, y 2 ⚙ más cada vez en la misma visita: salen comunes nuevas y evita repetir las de la tirada anterior.
- **Reservar** una mejora (📌): se queda en el taller las siguientes visitas, aunque vuelvas a tirar, hasta que la quites o llegue al máximo.

Siete mejoras comunes nuevas para que el taller tenga de dónde elegir:

| Mejora            | Efecto                                                | Precio | Máx. |
| ----------------- | ----------------------------------------------------- | ------ | ---- |
| Contraluz         | +12 % de daño a los zombis dentro de la luz           | 12 ⚙   | 3    |
| Ojos de gato      | Fuera de la luz disparas un 8 % más rápido            | 12 ⚙   | 3    |
| Chatarra al rojo  | Cada recogida da +4 % de daño durante 4 s, hasta ×5   | 13 ⚙   | 2    |
| Mecha de repuesto | Cada chatarra da un 3 % más de luz                    | 10 ⚙   | 2    |
| Reflejos          | Esquiva perfecta: +1 ⚙ y algo más de invulnerabilidad | 11 ⚙   | 2    |
| Rebote            | Tus balas rebotan en cajas y rocas                    | 12 ⚙   | 2    |
| Pacto de sombra   | +35 % de daño, pero la farola drena un 25 % más       | 16 ⚙   | 1    |

## Noches

Escalones de dificultad para la expedición, al estilo de los niveles de ascensión. Sobrevivir a las 30 oleadas en tu noche más alta desbloquea la siguiente, hasta la Noche 5. Cada noche suma su regla a las anteriores y da un 20 % más de fichas (se multiplica con el ×1,5 de Pesadilla). Se elige en la pantalla de kits; el laboratorio siempre es sin noche.

1. **Mecha corta:** la luz drena un 20 % más y puede bajar hasta el 10 % (en vez del 16 %).
2. **Apagadores tempranos:** el Apagador aparece desde la oleada 3.
3. **Horda espesa:** un 15 % más de zombis en cada oleada.
4. **Carne dura:** los zombis tienen un 12 % más de vida.
5. **Reloj corto:** las bombas tienen 12 segundos menos.

## Prestigio

Cada expedición, caigas, extraigas o ganes, da experiencia de prestigio: el número de cada oleada superada (la 7 da 7) y 20, 40 y 80 por tumbar al Capataz, al Jardinero y al Devorador. Cada nivel cuesta un poco más que el anterior (12, 18, 24…) y deja **elegir una mejora permanente entre tres** al azar. La elección se puede dejar para luego: el inicio la recuerda y las tres opciones no cambian aunque salgas. Las mejoras valen para todas las expediciones, el laboratorio y el banco de jefes, pero solo las expediciones de verdad dan experiencia. Son 23 mejoras con 62 rangos en total: no se llenan todas, así que cada personaje acaba distinto.

| Mejora               | Por rango                                            | Rangos |
| -------------------- | ---------------------------------------------------- | ------ |
| Mano dura            | +15 % de todo tu daño                                | 5      |
| Gatillo fácil        | Disparas un 10 % más rápido                          | 4      |
| Cañón de más         | Un proyectil más por disparo                         | 2      |
| Ojo del tuerto       | +6 % de crítico y críticos más fuertes               | 3      |
| Bala que no para     | Atraviesas un zombi más                              | 2      |
| Cazajefes            | +25 % de daño a los jefes                            | 3      |
| Gemelo fantasma      | Disparas también hacia atrás                         | 2      |
| Sierras eternas      | Tres sierras giran siempre contigo                   | 1      |
| Tormenta de plomo    | Cada pocos segundos, balas en todas direcciones      | 2      |
| Granadero            | Uno de cada pocos disparos explota                   | 3      |
| Cadáveres bomba      | Tus víctimas pueden reventar y dañar a otras         | 2      |
| Corazón de hierro    | +20 de vida máxima                                   | 5      |
| Costras              | Recibes un 8 % menos de daño                         | 4      |
| Sed                  | Cada baja te cura 1                                  | 2      |
| Sangre espesa        | +0,5 de vida por segundo                             | 3      |
| Fénix                | Una vez más por expedición, al caer te levantas      | 2      |
| Pies ligeros         | Esquivas un 12 % más a menudo y corres un 5 % más    | 3      |
| Ojo para la chatarra | Cada chatarra que recoges vale 1 más                 | 2      |
| Fondos de guerra     | Empiezas con +20 de chatarra                         | 3      |
| Alquimia             | Los powerups duran un 25 % más                       | 2      |
| Coleccionista        | Caen más orbes de powerup                            | 3      |
| Arsenal              | Cada oleada empieza con un powerup al azar           | 2      |
| Llama eterna         | La luz drena un 20 % menos y llega un 10 % más lejos | 2      |

**La curva.** La vida de la horda crece sola con cada oleada: un 17 % por oleada en la calle, un 13 % en el parque y un 10 % en el infierno (el zombi base pasa de 41 de vida en la oleada 1 a ~435 en la 10, ~2.300 en la 20 y ~8.200 en la 30). El taller de una expedición no basta para seguir ese ritmo; el prestigio, sí. Los zapadores del asedio siguen la curva desde la oleada 6 y, en el asedio, los zombis que no van a por el poste tienen un 40 % menos de vida para que defenderlo sea posible sin prestigio, aunque difícil: es una apuesta por la evolución que da.

**Cómo sale en el simulador.** Con diez jugadores simulados que encadenan hasta 20 expediciones (un bot de reflejos medios que elige la primera mejora de prestigio que le ofrecen y compra potenciadores con sus fichas):

- La primera expedición cae hacia la oleada 8 de mediana, en los contratos de la 6 o ante el Capataz, aunque alguno con suerte lo pasa a la primera.
- El Capataz cae por primera vez entre la vuelta 1 y la 4 (prestigio 0-5): más o menos la mitad de los primeros intentos.
- El Jardinero es el muro: se quedan varias vueltas en la oleada 20 y lo tumban por primera vez entre la vuelta 6 y la 12 (prestigio 10-22).
- El Devorador cae entre la vuelta 9 y la 20 (prestigio 25-40). Desde ahí se gana casi siempre, porque el personaje ya está muy chetado; las Noches suben el reto después.

Una persona aprende los patrones y elige las mejoras y los powerups con cabeza, así que irá algo más deprisa que el bot. Una expedición completa dura unos 25-30 minutos.

## Potenciadores eternos

Las fichas que cobras (al extraer o al caer) sirven para dos cosas: desbloquear kits y comprar **potenciadores eternos** desde el inicio. Valen para todas tus expediciones, también en el laboratorio. Son pequeños y caros a propósito (todo junto cuesta 223 fichas; extraer tras el primer jefe paga unas 17 en Normal y una expedición completa, unas 85): cada partida sigue siendo un reto y la fuerza llega poco a poco. Las Noches siguen ahí para cuando ya seas fuerte.

| Potenciador       | Efecto                                                          | Fichas por rango |
| ----------------- | --------------------------------------------------------------- | ---------------- |
| Piel curtida      | +10 de vida máxima por rango                                    | 6 · 12 · 20      |
| Pulso firme       | +1 de daño base por rango                                       | 8 · 16 · 26      |
| Bolsillos hondos  | Empiezas con +5 de chatarra por rango                           | 5 · 10 · 16      |
| Mecha gruesa      | Cada oleada empieza con +5 % de luz por rango                   | 6 · 12 · 20      |
| Ojo de chatarrero | El primer «volver a tirar» de cada visita al taller es gratis   | 14               |
| Mostrador ancho   | El taller ofrece 4 mejoras comunes en vez de 3                  | 22               |
| Segunda mecha     | Una vez por expedición, al caer te levantas con el 40 % de vida | 30               |

Los **legados** (un regalo para la siguiente expedición al caer) ya no se ofrecen: el prestigio ocupa su sitio. Si tu guardado tenía uno pendiente, se gasta en la próxima expedición como antes.

## Desarrollo

Requiere Node 22 o similar.

```bash
npm install     # dependencias de desarrollo (Vite y TypeScript)
npm run dev     # servidor de desarrollo con recarga en caliente
npm run build   # typecheck + build de producción en dist/
npm run preview # sirve el build localmente
npm run typecheck
npm run format  # formatea src/ con Prettier
npm test        # compila y pasa los tests de humo contra el build
npm run sim     # compila y juega expediciones con el bot (simulador)
```

El modo sin conexión (service worker) solo se activa en el build servido por https o desde localhost (`npm run preview`), no con `npm run dev`. Para sacar una versión nueva, se sube `"version"` en `package.json`; el commit se añade solo.

### Simuladores

Para equilibrar sin jugar cien partidas, `tools/` tiene dos simuladores que cargan el bundle real de `dist/` (como los tests) y lo juegan con un bot (`tools/bot.mjs`) que decide cada 0,22 s (`--reflejos`): ve todo el mapa, esquiva cuando algo le toca, recoge chatarra y orbes, desactiva las bombas pensando cada enigma lo que tardaría una persona (las reglas, 12 s con 4 cables y 20 con 5; el cable que miente, 5 y 8; la farola, cuando ha visto el parpadeo entero), aguanta en los relés del apagón y repara el poste del asedio. Compra en el taller lo que haría alguien sin mucha estrategia y elige la primera mejora de prestigio que le ofrecen. No es una persona: sirve para comparar cambios entre sí.

```bash
npm run build
node tools/expedicion.mjs --vueltas 20 --semillas 2 --desde 1   # expediciones seguidas con el mismo guardado
node tools/jefes.mjs --actos 3 --prestigio 25                   # combates del banco con N mejoras de prestigio
```

`--amenaza`, `--jefes` y `--mordida` cambian la curva (`TUNE` en `campaign.ts`) sin recompilar. Cada expedición tarda minutos: conviene lanzar varias semillas en paralelo con `--desde`.

## Estructura

```
index.html            Página; carga src/main.ts como módulo
src/main.ts           Entrada: estilos, arranque y bucle de respaldo sin Phaser
src/engine.ts         Escena de Phaser: bucle, entrada, escalado, cámara, sprites
src/camera.ts         Mundo mayor que la pantalla y cámara que sigue al jugador
src/input.ts          Teclado y joystick táctil, comunes a Phaser y al respaldo
src/gamepad.ts        Mando: moverse, esquivar, pausar y navegar menús y la bomba
src/app.ts            Versión, pantalla completa y salir (sin importaciones)
src/pwa.ts            App instalable: registra el service worker, versión nueva e instalar
src/sw.template.js    Service worker; vite.config.ts lo escribe en dist/sw.js con la lista de ficheros
src/progress.ts       Copia de seguridad del progreso: guardar, comprobar y cargar
src/bomb.ts           Las bombas: reloj sin pausa, panel de cables y sus tres enigmas
src/state.ts          Estado compartido tipado (objeto G), DOM y guardado
src/types.ts          Tipos de entidades: jugador, zombi, farola, run...
src/core.ts           Encuentros especiales, derrota y escenario
src/expedition.ts     Modo principal: kits, contratos, taller y oleadas
src/campaign.ts       Estructura de la campaña: actos, oleadas de jefe, pagos y curva de amenaza (sin importaciones)
src/runsave.ts        Guardado de la expedición entre oleadas: foto, validación y restauración
src/eternal.ts        Datos de los potenciadores eternos y los legados (sin importaciones)
src/prestige.ts       Datos y cuentas del prestigio: mejoras, experiencia y niveles (sin importaciones)
src/sprites.ts        Actores como datos (ActorSpec), menús y flujo de partida
src/soldier.ts        El soldado: esqueleto 3D proyectado a la vista 3/4 y pintado cada fotograma
src/fxbus.ts          Bus de eventos de efectos (muerte, disparo, paso, aparición, impacto)
src/phaserfx.ts       Efectos con Phaser: partículas, muerte en secuencia, vísceras, zoom
src/classic.ts        Variantes clásicas: mejoras, powerups y tienda
src/boss.ts           Segunda fase del Capataz: furia, carga y rugido
src/bosses.ts         El Jardinero y el Devorador de luz: patrones, peligros y su dibujo
src/bossart.ts        Arte procedural de esos dos jefes y brillos precocinados
src/bench.ts          Bancos de jefes y de bombas: práctica sin jugar las oleadas de antes
src/scenery.ts        Suelos procedurales del parque y del infierno
src/loop.ts           Bucle de juego con delta-time y anti-softlock
src/diag.ts           Registro local de errores y eventos anómalos
src/settings.ts       Ajustes guardados: volúmenes (general y por canal), sacudida y efectos
src/audio.ts          Sonido: catálogo de efectos con nombre, grabaciones, canales, mezcla, estéreo y azar propio
src/soundscape.ts     Paisaje sonoro: disparo por kit, bajas por tipo, gruñidos, daño y latido
src/music.ts          Música: qué suena en cada momento; la generada (piezas por acto y del menú, capas según la tensión, jefe) y los golpes musicales
src/tracks.ts         Música grabada: pistas CC0 en streaming, cruces, bucles, por dónde iba cada una y respaldo a la generada
src/instruments.ts    Instrumentos de la música y sonidos del ambiente, sintetizados una vez en búferes (sin importaciones)
src/ambience.ts       Ambiente de cada acto: viento, grillos, fuego, sonidos sueltos y el zumbido de la farola
src/menus.ts          Ajustes, resumen de pausa, confirmación y estadísticas
src/menubg.ts         Fondo vivo de los menús: farola, niebla, bichos y siluetas
src/tally.ts          Recuento del final: fichas, experiencia y barra de prestigio
src/render.ts         Capas de suelo y luz, actores del fotograma y legibilidad
src/style.css         Estilos (importados desde main.ts)
public/assets/sprites/ Sprites PNG (se sirven tal cual)
public/assets/fonts/  Letra de los títulos y su licencia (SIL OFL 1.1)
public/assets/sfx/    Efectos grabados (CC0) y sus créditos
public/assets/music/  Música grabada (CC0) y sus créditos
public/icons/         Iconos de la app (los dibuja tools/iconos.py)
public/manifest.webmanifest  Manifiesto de la app instalable
test/smoke.test.mjs   Tests de humo contra el bundle de dist/
test/harness.mjs      Carga el bundle con un DOM simulado (tests y simuladores)
tools/                Simuladores de balance (expediciones completas, jefes y el bot), muestras.py, que prepara los sonidos grabados, musica.py, la música grabada, e iconos.py, los iconos de la app
```

El progreso (fichas, tienda, récords, noches desbloqueadas, potenciadores eternos, prestigio y el legado pendiente) se guarda en `localStorage` con guardado versionado y migración desde las claves de las primeras versiones. La expedición en curso va aparte, en `farolaRun1`, y se valida entera al cargarla: si está corrupta o es de una versión que no encaja, se descarta sin tocar el progreso.

## Aspecto

Canvas 2D con luz dinámica y contraste de estilos: escenario, farola, caja, roca, arbusto, montón de chatarra y carrito de la caravana en ilustrado oscuro tipo cómic, y zombis (normal, rápido, blindado/Capataz, escupidor y Apagador con su luna) en pixel art lateral estilo arcade, con frames de verdad recortados de una hoja (avance, escupitajo). Un sprite lateral solo mira a izquierda/derecha, así que la dirección en la arena se lee en tres vías: volteo horizontal según la componente x del movimiento u objetivo, inclinación y escala según la componente y (profundidad ±8 %: hacia la cámara crece y se aplasta un pelo, alejándose mengua y se estira) y orden de dibujo por la y de los pies, para que quien está delante tape a quien está detrás, como en un beat'em up. El soldado no es una hoja de sprites sino un esqueleto 3D procedimental (`soldier.ts`) proyectado en la misma vista inclinada: gira entero hacia el objetivo, sus pies siguen la distancia recorrida sin patinar, retrocede un poco al disparar, y las balas, el fogonazo y el cono de linterna salen de la boca del rifle. Animación: los frames avanzan con la distancia recorrida (ciclo de paso por desplazamiento, no por reloj), con squash & stretch sutil, embestida con anticipación, sacudida al impacto y ritmo y semilla por tipo e individuo; dibujo sin suavizado para que el píxel se lea nítido. Halo cálido de la farola con núcleo y polvo en el haz, noche con viñeta y borde suave, calle con aceras, farolas apagadas y asfalto con manchas; el parque (césped segado, caminos de grava, plazoleta, bancos, setos y parterres) y el infierno (roca quemada, grietas de brasa, círculo de runas, huesos y ríos de lava en el borde) son suelos procedurales (`scenery.ts`) con su propia semilla, sin tocar el azar del juego. El Jardinero y el Devorador tampoco son hojas de sprites: se dibujan en código como el soldado (`bossart.ts`), a 30 Hz para no castigar el móvil, y sus brillos, fuego y rayos son lienzos que se pintan una vez y se reutilizan; sombras de contacto y anillos de color a los pies por tipo de zombi para leer la amenaza de un vistazo. Pulido visual: el arte se reduce en pantallas pequeñas (por debajo de ~620 px de lado corto, con suelo del 78 %) y las cajas se dibujan a la medida de su colisión; sacudida de cámara suave y acotada; los zombis abatidos se desploman hacia donde iba la bala y se funden; destello de impacto aditivo; sangre en abanico, partículas en estela y manchas de suelo irregulares; linterna de bordes difuminados; textos flotantes con contorno y entrada con rebote; powerups por encima de la noche; menús con transiciones (la pantalla vieja sale por un lado y la nueva entra escalonada por el otro, al revés al volver, y el menú se funde al pasar al juego), sonidos al tocar, temblor en los botones bloqueados, botones con nombre y descripción y fundido desde negro al empezar. El inicio y lo que cuelga de él tienen fondo vivo (`menubg.ts`): la farola del juego que parpadea a ratos con su cono de luz, niebla que se desplaza, polillas alrededor de los cristales y zombis que pasan a contraluz, en la calle, el parque (con luciérnagas) o el infierno (con brasas) según hasta dónde hayas llegado; va a 30 Hz con lo fijo pintado de antemano y, mientras tapa la pantalla, el juego de debajo no se dibuja. El inicio va por bloques (jugar, práctica, progreso y, en pequeño, ajustes y registro), los kits son tarjetas con su icono, su color y el coste en una pastilla, y el final de una expedición cuenta las fichas y la experiencia y llena la barra de prestigio, que da la vuelta y destella al subir de nivel. Los títulos van en Big Shoulders Display (SIL Open Font License 1.1, licencia en `public/assets/fonts/OFL.txt`). Todo respeta `prefers-reduced-motion`. Los sprites anteriores del personaje ya no están en el repo; siguen en el historial de git.

## Decisiones de diseño

- **Misión en una frase:** defender la farola. Todo lo demás (chatarra, kits, evoluciones) cuelga de ahí.
- **Legibilidad antes que espectáculo:** cada tipo de zombi anuncia lo que es por color e icono; la farola comunica su estado con el halo.
- **Dificultad por presión y decisiones,** no por números injustos: entradas por flancos con aviso, economía apretada y la luz como recurso.
- **Roguelite de verdad:** una sola expedición no basta para ganar. La horda crece más deprisa que lo que da el taller y los jefes están pensados para un personaje con prestigio: la primera vez parecen imposibles, y tras varias vueltas, con mejoras elegidas y estrategia con los powerups, se ganan. Caer siempre deja algo.
- **Phaser 3 como motor:** lleva el bucle, la entrada (teclado y táctil), el escalado al dpr, la cámara y el dibujo por capas: el suelo del mundo entero como imagen, los personajes, zombis, cadáveres y obstáculos como sprites ordenados por la y de los pies, y por encima una capa de canvas 2D con la noche, la luz, las partículas y los avisos (más otra bajo los sprites para lo que va a ras de suelo). Cada actor se describe con un `ActorSpec` en `sprites.ts`; `engine.ts` lo convierte en sprites de Phaser. El soldado no es una hoja de sprites: `soldier.ts` lo dibuja desde su esqueleto, así gira entero hacia donde apunta, anda en cualquier dirección y las balas salen de la boca de su rifle. Los momentos clave del juego emiten eventos (`fxbus.ts`) que `phaserfx.ts` adorna con partículas y tweens; sin Phaser nadie escucha y el juego se ve como antes. Se usa el renderizador canvas de Phaser porque la luz se pinta en canvas 2D y en WebGL esas capas se subían a la GPU en cada fotograma (`?render=webgl` lo fuerza para probar). Phaser se sirve aparte en `vendor/phaser.min.js` (plugin en `vite.config.ts`). Si no carga, el juego sigue con su bucle de respaldo en canvas, que es también lo que usan los tests en Node. El sonido sale de un catálogo de efectos con nombre en `audio.ts` (`sfx('shot')`, `sfx('foremanRoar')`…). Cada uno tiene una versión sintetizada con Web Audio, con sus capas (oscilador que cae o sube, tono fijo o ruido filtrado), y muchos además grabaciones de dominio público (CC0, con autor y origen de cada una en `public/assets/sfx/CREDITOS.md`): disparos, impactos, gruñidos, gritos, golpes de los jefes y toques de menú, con varias variantes que se turnan. Las grabaciones se preparan con `tools/muestras.py` (recorte, fundidos, nivel y MP3 mono, unos 500 kB en total), se cargan al encender el audio y, mientras llegan o si falla alguna, suena la versión sintetizada. Ajustes › Sonido elige entre grabados y sintetizados. Cada efecto tiene su límite de copias sonando a la vez y un hueco mínimo entre dos, más un tope global; así una cadencia alta o veinte bajas de golpe no amontonan nodos. Cada kit tiene su disparo, cada tipo de zombi su impacto, su baja y su gruñido, los jefes rugen, embisten y rematan con sonidos por capas, de menos a más hasta el Devorador, y el daño se oye según la vida perdida, con latido cuando queda poca. Lo que pasa en el mundo suena del lado de la pantalla donde ocurre y se apaga fuera de ella. La mezcla tiene prioridades: disparos, impactos y bajas solo pueden ocupar parte de las voces y se agachan bajo un golpe grande, así nunca tapan a un jefe ni el aviso de un mordisco. Los niveles se igualaron midiendo cada efecto como sonaría en el altavoz de un móvil. Va por tres canales (juego, menús y música) hacia un volumen general con compresor; los menús suenan solo cuando los tocas (siguiente, atrás, comprar, al juego, pausa, bloqueado), usa su propio azar (no toca el de la partida) y se enciende con el primer toque, también en los menús; con la pestaña oculta se suspende. Con los sonidos grabados, la música también lo es (`tracks.ts`): piezas de dominio público (CC0, de OpenGameArt, con autor y origen en `public/assets/music/CREDITOS.md`) recortadas y niveladas con `tools/musica.py`. Suspense oscuro en el inicio, ambiente de terror en el taller, electrónica rápida y sucia en la calle, un pulso lento y amenazante en el parque y metal en el infierno, más una pieza por jefe: electrónica pesada para el Capataz, un bucle sin respiro para el Jardinero y metal para el Devorador. Son unos 14 MB, pero se transmiten: solo se baja la que suena. Al cambiar de momento se cruzan, cada una recuerda por dónde iba (tras el taller, el acto sigue donde estaba; los jefes empiezan por su entrada) y, al acabar, vuelven a su punto de bucle con otro cruce. Con poca tensión suena tapada tras un filtro que se abre con la horda encima, y lleva los graves recortados para no tapar los efectos en cascos. Los golpes musicales, sobre ella, son solo percusión, para no desafinar con la pieza. Si un fichero no carga, o el navegador deja muda la ruta (pasa con ficheros de otro origen o en algún iOS), suena la música generada. La música generada (`music.ts`), la de los sonidos sintetizados, no usa ficheros: un secuenciador programa las notas con antelación en el reloj del audio, con instrumentos sintetizados una sola vez al arrancar (cuerda pulsada, piano eléctrico, campana, bajo, metales y batería, en `instruments.ts`) y un pad de osciladores. Cada acto tiene su pieza, con su tonalidad y su tempo (la calle en re menor, el parque en mi menor y el infierno en do frigio, cada vez más rápido), y el inicio su propio tema. La pieza no cambia de canción según la partida, sino de capas: tranquila es pad y melodía; con zombis cerca, muchos en pantalla o poca vida sube la tensión y entran el bajo, la batería, el arpegio y la percusión completa; un jefe vivo añade timbales y metales. La tensión sube deprisa y baja despacio, para que no vaya a saltos. En el taller suena en calma, en pausa se oye apagada tras un filtro y al caer se queda solo el pad. Los momentos clave tienen golpes musicales en la tonalidad del acto (empieza la oleada, empieza un acto, oleada superada, llega un jefe, cae un jefe, caes y la victoria), que agachan la pieza mientras suenan; con la música en silencio suenan los avisos de antes. Debajo va el ambiente de cada acto (`ambience.ts`): viento y chatarra que cae en la calle, grillos y algún búho en el parque, fuego y lamentos en el infierno, más el zumbido de la farola, que se oye al acercarte y calla cuando se apaga; el ambiente va con el volumen del juego y la música con el suyo. Sus niveles se midieron como los efectos, con el altavoz de un móvil: la música en plena horda suena más o menos como el combate, los golpes musicales como los avisos grandes y el ambiente algo por debajo de la música. La música usa su propio azar y, si algo falla, se apaga sola y lo apunta en el registro sin tocar el juego.
- **Mapa mayor que la pantalla:** el mundo mide unas 1,4 veces la vista (mínimo 820×900) y la cámara sigue al jugador con suavizado y un poco de adelanto hacia donde camina. Los radios de luz, visión y alcance se miden con la ventana visible, el disparo automático prefiere lo que se ve y una flecha ámbar en el borde señala la farola cuando queda fuera de la vista. La vista se mide en píxeles de mundo: si el lado corto de la ventana pasa de 800 px, se amplía (hasta ×3) para ver lo mismo que en un portátil de 1280×800, así un monitor grande no ve más mapa ni lo pinta diminuto; el móvil no cambia.

## Ajustes y accesibilidad

Desde el inicio o la pausa: sonido (volumen general, del juego, de la música y de los menús, cada uno con silencio; efectos grabados o sintetizados; **Probar sonidos** para escuchar cada efecto del juego y comparar las dos versiones, y **Probar música** para oír cada pieza en calma, con la horda y contra su jefe, la del taller, los golpes musicales y el ambiente de cada acto, con el nombre de la pista grabada que suena y un botón para cambiar a la generada y compararlas), intensidad de la sacudida de cámara, efectos reducidos (menos partículas y destellos), pantalla completa (también con la tecla F) e instalar como app. Se guardan en el dispositivo. En el inicio, **Créditos** dice la versión y de dónde sale cada pieza de música y cada pack de sonidos, con las licencias de Phaser y de la letra. Solo desde el inicio, **Copia de seguridad** (ver «Instalar como app») y **Borrar progreso** deja el juego como recién instalado (fichas, potenciadores, kits, récord, victorias, noches, prestigio, la expedición guardada y lo de las variantes clásicas) tras una confirmación que dice lo que se pierde; los ajustes se quedan. Los menús se recorren con las flechas y Enter o Espacio, abandonar una partida pide confirmación, la pausa resume tu kit, evoluciones y mejoras, y el final de partida muestra bajas, tiempo y mejor cadena. Las animaciones respetan `prefers-reduced-motion`: con él, las pantallas se funden sin desplazarse, el fondo de los menús es un fotograma quieto y el recuento del final sale ya terminado. Con efectos reducidos, el fondo lleva menos bichos y la farola no parpadea.

## Registro de errores y anti-softlock

Si algo falla jugando, queda apuntado: captura global de errores y promesas rechazadas, enemigos rescatados y valores no válidos se guardan en un registro local (máximo 60 entradas, solo en tu dispositivo, sin enviar nada a ningún servidor) que puedes ver, copiar y borrar desde **Registro de errores** en el menú principal o en la pausa. Un frame que falle no congela el juego: el bucle sigue, y si el error se repite, pausa con aviso.

Además hay una red anti-softlock: ningún enemigo puede quedar inalcanzable para siempre. El Apagador solo canaliza ya dentro de la arena visible (su alcance se adapta a pantallas estrechas), el disparo automático puede apuntar al último enemigo aunque esté en un lateral, y si un zombi lleva demasiado tiempo sin avanzar ni recibir daño (4 s fuera de pantalla, 6 s si es de los últimos de la oleada, 12 s en general), el juego lo trae a un borde visible, lo marca objetivo prioritario y lo apunta en el registro. Los jefes de acto quietos a propósito (comiendo la farola, enraizados, con las fauces abiertas) no cuentan como atascados.

## Tests

Tests de humo con el runner nativo de Node contra el build real: cargan el bundle de `dist/` con un DOM simulado, comprueban que el menú se construye, que el guardado versionado migra y resiste datos corruptos, que la expedición se guarda y se retoma en cada parada, el taller aleatorio (tirada, reserva, precio de volver a tirar), las reglas y el desbloqueo de las noches, la compra, los efectos y el guardado de los potenciadores eternos, el prestigio (experiencia, niveles, elegir mejora, efectos y guardado raro) y la curva de amenaza, la campaña de tres actos (extraer o seguir, pagos y victoria en la 30), los patrones del Jardinero y el Devorador (avisos, esquivas, fases, muerte y amanecer), el sonido (catálogo, voces, grabaciones con respaldo, sin tocar el azar de la partida), la música (piezas y capas según la partida, golpes con el aviso de antes como respaldo, ambiente por acto, instrumentos sin muestras rotas, fallos que la apagan sin romper nada y Probar música), la música grabada (su pista en cada momento, sigue donde iba, bucle con la otra platina, la generada si un fichero falla, si la ruta llega muda o con los sonidos sintetizados, arranque con el siguiente toque si el navegador la bloquea, golpes sin notas y la tabla frente a los ficheros y sus créditos) los menús (transiciones, fondo vivo, bloques, tarjetas de kit y recuento del final), la vista ampliada en pantallas grandes, el mando, la pausa al cambiar de ventana, la pantalla completa, los créditos, la copia de seguridad (ida y vuelta entre dos dispositivos y rechazo de copias dañadas) y la app instalable (manifiesto e iconos, la lista del service worker y cómo responde sin red, también por trozos a la música, instalar y el aviso de versión nueva). GitHub Actions ejecuta typecheck, tests y build en cada push, y despliega `dist/` en GitHub Pages.

```bash
npm test
```

## Autor

Francisco Javier Rodríguez Romera ([@DamonCaos](https://github.com/DamonCaos)). Proyecto personal de portfolio: nació como un único HTML y evolucionó a proyecto TypeScript con Vite, tests y despliegue continuo.
