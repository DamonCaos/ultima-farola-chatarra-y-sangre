# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

«Última farola · Chatarra y sangre»: supervivencia contra zombis vista desde arriba, en TypeScript + Vite + Phaser 3. Se juega en GitHub Pages (https://damoncaos.github.io/ultima-farola-chatarra-y-sangre/). Comentarios, textos del juego, README y mensajes de commit van en español.

## Comandos

```bash
npm run dev           # servidor de desarrollo
npm run build         # tsc --noEmit + vite build a dist/
npm run preview       # sirve dist/ (vite preview)
npm run typecheck
npm test              # vite build y luego node --test test/smoke.test.mjs
npm run sim           # vite build y simulador de expediciones (tools/expedicion.mjs)
npm run format        # prettier sobre src/ (format:check para comprobar)
```

- Un solo test: `npm run build && node --test --test-name-pattern="<parte del nombre>" test/smoke.test.mjs`. Los tests cargan el bundle de `dist/`, así que sin build se prueba código viejo.
- Simuladores de balance (tras `npm run build`; opciones en la cabecera de cada uno): `node tools/expedicion.mjs` juega expediciones completas con un bot (`--vueltas N` las encadena con el mismo guardado, prestigio incluido) y `node tools/jefes.mjs` lucha en el banco de jefes con un prestigio dado. El bot está en `tools/bot.mjs`; `test/harness.mjs` carga el bundle para tests y herramientas. `--amenaza`, `--jefes` y `--mordida` prueban valores de `TUNE` sin recompilar. Una expedición larga tarda minutos: lanzarlas en paralelo, una semilla por proceso (`--desde`).
- CI (`.github/workflows/`): `tests.yml` pasa typecheck, tests y build en cada push a main y en cada PR. `deploy.yml` publica `dist/` en Pages **en cada push a main**: subir a main es publicar.

## Cómo trabaja el autor

- Commits pequeños y descriptivos en español, uno por paso lógico, con el porqué en el cuerpo.
- Los experimentos van en su propia rama. No se fusiona ni se sube a main (que despliega) sin su aprobación expresa.
- Al terminar, typecheck, tests, build y format:check, informando del resultado real de cada uno.
- El trabajo visual no toca balance, mecánicas, controles, guardado ni el consumo del RNG (`R()`). Si algo no se puede hacer con el arte o la arquitectura actuales, se dice claramente en vez de simularlo.
- Se juega mucho en móvil: nada de crear objetos por fotograma en caminos calientes (pools reutilizados); se mide el fps en emulación de móvil.
- Los efectos respetan `REDUCED` (`prefers-reduced-motion`, en `state.ts`) y los ajustes `OPTS.shake` y `OPTS.lite` (`settings.ts`).

## Arquitectura

### Arranque y motor

- `main.ts` intenta `bootPhaser()` (`engine.ts`); si no hay Phaser, entra el respaldo con el canvas del DOM y `requestAnimationFrame`. Ese respaldo es el que corre en los tests de Node.
- Phaser no va en el bundle: el plugin `phaserVendor` de `vite.config.ts` copia `phaser.min.js` a `dist/vendor/` y lo inyecta con un `<script>`. `import Phaser from 'phaser'` es externo y resuelve a `window.Phaser`.
- El renderizador por defecto es **CANVAS**, porque en WebGL las capas de canvas se subían a la GPU en cada fotograma (23 fps frente a 60). `?render=webgl` lo fuerza. Consecuencia: no hay `tint` ni FX de WebGL; los tintes son canvas pretintados (`tinted()` en `sprites.ts`).
- Cada fotograma, `tick()` (`render.ts`) hace subpasos con `frameSteps`, llama a `update(dt)` (`loop.ts`) y luego a `draw()`. Con modal, pausa o hitstop (`G.fx.stop`) solo se dibuja.

### Estado

- Todo el estado de partida es el objeto mutable global `G` (`state.ts`):
  - `G.p` (jugador), `G.Z` (zombis), `G.B` (balas), `G.F` (partículas), `G.dead` (abatidos), `G.fx` (temporizadores);
  - mundo `G.W/H`, ventana `G.VW/VH`, cámara `G.cam` y `G.view` (cámara más sacudida).
- `strictNullChecks` está desactivado a propósito: `G.p`, la farola y la run solo existen durante la partida. `noUnusedLocals` y `noUnusedParameters` están activos.
- El guardado (`loadSave`/`storeSave`, `SAVE_V`) está versionado, con validación y migración, y los tests lo cubren. No romper la compatibilidad.
- La expedición en curso se guarda aparte (`runsave.ts`, clave `farolaRun1`) en cada parada entre oleadas: taller (`'work'`), evoluciones (`'evo'`) y doble o nada (`'bonus'`). `validRunSave` lo valida entero; un campo nuevo de `Run` que deba sobrevivir a una recarga va en `runSnapshot`, `validRunSave` y `applyRunSave`. `payRogue` y empezar otra expedición la borran (`dropRun`). Salir a media oleada («Salir y continuar luego», o la app oculta, sin foco o cerrada) apunta en ella la vida y la luz de ese momento (`markLeft`, campo `left`, solo si `G.wave` es la que sigue al taller guardado): al continuar, el taller parte de esa vida si es menor, y `rogueBegin` aplica esa luz tras la recarga de inicio de oleada (`Run.left`, una sola vez).
- Progresión entre expediciones en `META` (clave `farolaRogue3`): `META.perm` (potenciadores eternos, id → rango), `META.prestige` (experiencia, nivel, mejoras por elegir, oferta y mejoras elegidas), `META.legacy` (legado pendiente de guardados viejos) y `META.taught` (avisos de primera vez ya vistos: `hint` los apunta con `learn()` en `core.ts` y `start()` parte de ellos). Sus datos están en `eternal.ts` y `prestige.ts`, que no importan nada porque `rootMeta()` los usa al cargar el módulo (mismo motivo por el que `MAX_NIGHT` va antes de `rootMeta`).
- Copia de seguridad (`progress.ts`, Ajustes › Copia de seguridad, solo desde el inicio): exporta las claves de `PROGRESS_KEYS` (META, expedición a medias, variantes clásicas y su récord; no ajustes ni registro) y al cargar pasa cada una por su validador (`validMeta`, `validRunSave`, `validClassic`); si una falla no toca nada. Cargar sustituye el progreso entero y lo relee en su sitio con `reloadProgress()`. Un guardado de progreso nuevo va también en `PROGRESS_KEYS` y en `validEntry`.
- «Borrar progreso» (Ajustes, solo desde el inicio, con `resetScreen`) llama a `resetProgress()`: vacía `META` y `SV` en su sitio (otros módulos los tienen importados), borra la expedición guardada y el récord clásico (`farola2`) y pone `G.nightSel` a 0. No toca los ajustes (`farolaOpts`) ni el registro (`farolaLog`). Un guardado nuevo debe entrar ahí también.

### Dibujo: ActorSpec y capas

- `render.ts` construye cada fotograma una lista de `ActorSpec` (`sprites.ts`): imagen, punto de los pies, tamaño, giro y escala, alfa, profundidad, y formas sueltas `pre`/`post`.
  - Con Phaser, `engine.syncActors` la vuelca en un pool de imágenes por índice.
  - Sin Phaser, `drawSpec` la pinta en canvas.
  - Un actor nuevo debe pasar por `ActorSpec` para que funcionen los dos caminos.
- Profundidades: suelo del mundo (−3e6), capa canvas «under» `CU`/`xu` (−2e6, lo de ras de suelo), cadáveres (−1e6+y), actores por la y de los pies y capa canvas «over» `c`/`xo` (1e7: noche, luz, partículas, balas y avisos). `render.ts` pinta en `x`; se cambia de capa con `useLayer('under'|'over')`.
- Texturas:
  - La clave de una imagen sale de `texKey()` (WeakMap `KEY` en `sprites.ts`). Una imagen o canvas sin registrar no se ve en Phaser.
  - Un canvas que se redibuja cada fotograma lleva `dynamic: true`, y el engine lo refresca una vez por fotograma.
- El mundo es mayor que la ventana (`camera.ts`):
  - El mundo se pinta trasladado por `-G.view`; lo de pantalla va dentro de `inScreen()`.
  - `G.VW`/`G.VH` son px de mundo, no de la ventana: `G.zoom = viewZoom()` (de 1 a 3) amplía la vista cuando el lado corto pasa de `VIEW_SHORT` (800), para ver lo mismo que en 1280×800. En el móvil y en los tests (1280×800) vale 1.
  - La cámara de Phaser tiene zoom = dpr × `G.zoom` (`worldPx()` en `engine.ts`), y las capas de canvas (scrollFactor 0, a resolución física de la pantalla) van escaladas 1/(dpr × zoom). El joystick pasa de px CSS a px de capa dividiendo por `G.zoom`.
  - El tirón de zoom de `phaserfx` desplaza esas capas para que encajen.
- Convención de entidades: `(x, y)` es el centro lógico (colisiones); los pies están en `y + r*0.95`. Se ordena por los pies y `spriteScale(y)` da la escala de profundidad.

### Animación y el soldado

- Ciclo de paso: `advanceGait` (`anim.ts`) avanza la fase con la distancia recorrida, no con el reloj, y hay un apoyo al cruzar cada múltiplo de π. `GAIT` tiene un perfil por tipo.
- Zombis: hojas `<base>-ms<N>.png`, cargadas según la tabla `MS` de `sprites.ts`; `zombieFrame` elige el frame.
- Soldado (`soldier.ts`): no es una hoja de sprites, sino un esqueleto 3D (X este, Y sur, Z arriba).
  - Se proyecta con `KY=0.6`, `KZ=0.8` y se pinta en un canvas pequeño por fotograma: una sola vez por `G.now`, compartido con los clones. El alfa se umbraliza para que los bordes queden nítidos.
  - El ángulo de pantalla se «desproyecta», así el cañón proyectado cae justo en la línea de tiro.
  - `GAIT.player` se mide en unidades del modelo (`ky`) para que los pies no patinen.
  - `playerMuzzle()` da la boca del arma y su altura `hz`. `G.p.va` es la puntería visual y no interviene en la mecánica.
- Balas: salen y colisionan desde el jugador (`shoot()` en `classic.ts`). Solo el dibujo sube `b.hz` y se oculta hasta pasar la boca (`b.mx`/`b.my`).

### Sonido

- `audio.ts`: catálogo `SFX` de efectos con nombre, sintetizados con Web Audio. Se tocan con `sfx('nombre', pitch?, gain?, pan?)`; un sonido nuevo se añade al catálogo, no con osciladores sueltos.
  - Cada efecto tiene capas (`sweep`, `tone`, `glide` y `noise`, con retardo `at` y ataque `atk`), copias máximas a la vez (`voices`), hueco mínimo (`gap`) y variación de tono (`vary`); hay además un tope global (`MAX_VOICES`). Los huecos son tablas fijas: tocar no crea objetos de control.
  - Mezcla: `prio` (0 frecuente, 1 normal, 2 importante) limita las voces que puede ocupar cada nivel (`PRIO_VOICES`), así que disparos, impactos y bajas nunca dejan sin hueco a un jefe o a un mordisco; `duck` agacha la ruta de lo frecuente al sonar un golpe grande; `vol` multiplica todas las capas (es el mando para nivelar un sonido).
  - Estéreo: `sfxAt(nombre, x, y)` panea según la posición en pantalla (cinco paneadores fijos, `PANS`; sin `StereoPannerNode` va al canal sin panear) y apaga lo que pasa fuera de la vista. Lo que ocurre en el mundo usa `sfxAt`; lo del jugador o global, `sfx`.
  - Grabaciones: muchos efectos tienen además muestras CC0 en `public/assets/sfx/<nombre>-<i>.mp3`, declaradas en la tabla `REC` (`n` variantes, `vol` y `synth`, cuánto suena además el sintetizado). Las prepara `tools/muestras.py` desde los originales (recorte, fundidos, nivel entre variantes, MP3 mono) y escribe `CREDITOS.md` con autor y origen de cada una; un efecto nuevo con grabación va en su receta y en `REC` (un test compara la tabla con los ficheros).
    - `loadRecordings()` las carga todas al crear el contexto si `OPTS.rec` (Ajustes › Sonido › «Tipo de sonido»), o al activarlas. Un efecto pasa a grabado cuando han llegado todas sus variantes; hasta entonces, si falla alguna o sin `fetch`/`decodeAudioData` (Node), suena el sintetizado.
    - Al tocar: variante con `rand()` sin repetir la última, tono por velocidad de reproducción (dura más si va más grave y la voz se ocupa hasta el final) y la misma ruta, voces, prioridad y agachado que el sintetizado. Se salta el silencio inicial del MP3 (`leadIn`, calculado al cargar).
  - Niveles: se igualaron midiendo cada efecto renderizado con la cadena real (OfflineAudioContext en Playwright), tras un paso alto de 300 Hz, que imita el altavoz de un móvil. Un sonido grave puede parecer fuerte en cascos y no oírse en el móvil. Al medir, toca el sonido pasado medio segundo: el compresor recién creado atenúa los primeros milisegundos y en el instante 0 los sonidos secos (disparos, impactos) salen hasta 14 dB más bajos de lo que suenan en la partida. Los `vol` de `REC` igualan cada grabación con su versión sintetizada así medida (máximo del RMS en ventanas de 100 ms, que no depende de lo larga que sea la cola).
  - Canales `sfx` (juego y ambiente), `ui` (menús) y `music`, con su volumen en `OPTS` (`settings.ts`) hacia el general (`OPTS.vol`) y un compresor. Tras cambiar un volumen, `applyVolumes()`.
  - `soundscape.ts`: qué suena según el estado y no por un suceso: disparo por kit (`shotSound`), impacto, crítico y baja por tipo de zombi, gruñidos de los zombis a la vista, zumbido del Apagador, daño acumulado (mira la vida perdida en vez de sonar en cada sitio que la quita) y latido con poca vida. `tickSoundscape(dt)` va en `update()`.
  - Ajustes › Sonido › «Probar sonidos» (`soundTestScreen`, grupos en `SOUND_TEST` de `menus.ts`) toca cada efecto del juego, dice si ha sonado grabado o sintetizado, y su botón «Tipo de sonido» cambia de versión y repite el último para compararlas.
  - Azar propio (`soundRand`): el sonido no consume `R()`, y la partida es idéntica con y sin sonido; hay tests de ello.
  - Interfaz (`ui*`): `screen()` y `play()` suenan solo si los llama un toque (el `onclick` de sus botones se envuelve con `tapped`); un botón que toca su propio sonido llama a `tapMadeSound()`.
  - El contexto lo crea `unlockAudio()` con el primer toque o tecla (`listenForUnlock` en `main.ts`) y al empezar partida; con la pestaña oculta se suspende. Sin `AudioContext` (Node) todo es no-op. Los tests usan un `AudioContext` simulado (`fakeAudio`).
- Música (`music.ts`): grabada (`tracks.ts`) si `OPTS.rec`, o generada sin ficheros. `tickMusic()` va al principio de `tick()` (`render.ts`), no en `update()`, y usa `liveCtx()` y `channelIn()` de `audio.ts` (sale por el canal `music`; el ambiente, por `sfx`).
  - Grabada (`tracks.ts`): pistas CC0 en `public/assets/music/<hueco>.mp3`, tabla `TRACKS` (nombre, punto de bucle `loop`, `vol`), preparadas por `tools/musica.py` (recorte, nivel, limitador, MP3 estéreo y `CREDITOS.md`; un test compara la tabla con los ficheros y los créditos). Huecos: `menu` (también al ganar), `rest` (entre oleadas), `act1..3` y `boss1..3`; al caer, ninguno (`slotFor` en `music.ts`).
    - Dos `<audio>` («platinas») en streaming por `createMediaElementSource` (decodificar una pieza entera serían unos 50 MB). Se cruzan al cambiar de hueco y, a `LEAD` segundos del final, la otra entra en el `loop`. Cada hueco guarda su posición (`pos`); los jefes empiezan en 0.
    - `look()` llama a `tracksTick(c, mLp, usar, hueco, abierto)` a 10 Hz y, si devuelve `true`, la generada calla (`rec`). La tensión abre un paso bajo (`SHUT` → 20 kHz); un estante quita grave (las pistas traen hasta 13 dB más que la generada bajo 300 Hz) y la pausa pasa por `mLp` como la generada.
    - Las platinas nacen en un toque (`tracksGesture` desde `unlockAudio`) porque iOS solo deja sonar así; un `play()` rechazado (`blocked`) se reintenta en el siguiente. Con la pestaña oculta se paran.
    - Respaldo a la generada: un fichero que da `error` marca su hueco (`bad`); si a la sonda (`AnalyserNode`) no llega nada en 4 s con la platina sonando, la ruta está muda (`mute`) y vuelve toda. Sin `Audio` o `createMediaElementSource` (Node) no hay platinas: los tests usan la generada salvo con `fakeTracks`.
  - Secuenciador con antelación: programa en el reloj del audio las notas de los próximos `AHEAD` segundos, a semicorcheas. Tras un parón sigue desde ahora en vez de tocar lo atrasado.
  - `look()`, a 10 Hz, decide el ánimo (`menu`, `play`, `rest`, `over`, `win`; la pausa conserva el anterior y cierra un paso bajo), el acto, la tensión (`heatWanted`: zombis cerca, en pantalla, poca vida y oleada del acto; sube rápido y baja despacio) y el objetivo de cada capa (`pad`, `bass`, `drive`, `perc`, `full`, `arp`, `lead`, `boss`), a las que se acerca poco a poco.
  - Piezas (`Song`): `MENU` y `ACTS` (calle, parque, infierno), con tonalidad, tempo, acordes y patrones de bajo y batería; cada ciclo son 128 pasos. La melodía de los actos son motivos que se rehacen cada dos ciclos; la del menú es fija (`theme`).
  - Instrumentos (`instruments.ts`, sin importaciones): DSP a mano que se hornea una vez en un `AudioBuffer` por instrumento (de uno en uno por fotograma con `prebake`) y se transporta con `playbackRate` desde su nota `BASE`. Cada nota son dos nodos (fuente y ganancia); el pad, osciladores en vivo. Nada se crea por fotograma fuera de las notas.
  - Golpes musicales: `sting(nombre)` (`STINGS`) suena en la tonalidad del acto y agacha la pieza (también la grabada, `tracksDuck`). Sobre la grabada solo lleva percusión (boom, platillo, timbales; `keyed` falso): nada con tono, que desafinaría. `musicState().tonal` cuenta las notas con tono. Devuelve `false` sin música (en silencio, sin audio o rota), y quien lo llama toca entonces su efecto de siempre (`if (!sting('clear')) sfx('waveClear')`): los avisos viejos eran acordes fijos que desafinarían con la música.
  - Ambiente (`ambience.ts`): escena por acto (en el menú, la del fondo vivo): lechos de ruido filtrado con LFO, bucles horneados (grillos, fuego), sonidos sueltos (`EVENTS`) y el zumbido de la farola según la distancia (0 si está apagada). Cambia fundiendo; con el canal del juego en silencio, sin escena.
  - Mezcla: `MUSIC_V`, `AMB_V` y `V` por instrumento, y `REC_V` y los `vol` de `TRACKS` para la grabada, medidos como los efectos (grabando la salida real en Playwright y con el paso alto de 300 Hz): en plena horda, la música tiene un RMS parecido al del combate (unos −48 dB; la grabada, de −46 a −50 según el tramo), los golpes musicales igualan a los avisos grandes (máximo en 100 ms de −39 a −42) y el ambiente va unos 5 dB por debajo de la música en calma. Paso alto y estante grave en la ruta de la música para que la horda no suene más baja que la calma en el móvil.
  - Ajustes › Sonido › «Probar música» (`musicTestScreen`): `musicPreview()` fija pieza, tensión y jefe (o el taller, `rest`, o solo el ambiente, `quiet`) hasta que se suelta con `null` al salir. Dice qué pista grabada suena (`previewTrack`) y su «Tipo de sonido» cambia a la generada para compararlas.
  - Azar propio (mulberry32) y a prueba de fallos: una excepción pone `broken`, lo apunta en el registro y la música calla sin tocar el juego. `musicState()` la resume para tests y diagnóstico (no usarlo por fotograma).

### Efectos

- La lógica de juego emite `fx({ t: 'kill' | 'shot' | 'step' | 'spawn' | 'punch' })` (`fxbus.ts`), siempre protegido con `fxOn()`.
- `phaserfx.ts` (clase `Effects`, creada en el engine) los convierte en emisores de partículas, cadáveres en pool con tweens, restos con física y el tirón de zoom. Se congela (timeScale 0) en pausa, modal o hitstop.
- Sin Phaser nadie escucha y el canvas pinta lo de antes; por ejemplo, `render.ts` dibuja `G.dead` solo si `!fxOn()`.
- Emitir eventos no debe cambiar ni la mecánica ni el uso del RNG; hay tests de ello.

### Modos

- `expedition.ts`: modo principal (kits, contratos, taller).
  - Taller aleatorio: las mejoras del kit siempre salen; de las comunes, 3 tiradas con `rollOffers` (al menos una de `CORE_UPGRADES`) y guardadas en `G.runR.shop` (tirada, reserva, veces que se ha vuelto a tirar). Los efectos de las mejoras comunes nuevas no van en su `apply` sino en sus puntos de uso (`upgradeDamage`, `fireRateMult`, `takeScrap`, `rogueDash`, `tickRogue`).
  - Noches (`NIGHTS`, `MAX_NIGHT`, `G.runR.night`): reglas acumulativas consultadas con `lightFloor`, `nightDrain`, `dimmerWave`, `nightHorde`, `nightHp` y `nightBombCut`; con la noche 0 todas devuelven el valor base. `META.nights` sube al ganar en la noche más alta.
  - Potenciadores eternos: los de inicio en `applyPerms` (al final de `configureKit`); el resto donde ocurren (`rogueBegin`, `rerollCost`, `shopOffers`, `secondWick` desde `lose()`). La segunda mecha gastada va en `Run.revived` y `markRevived` la marca también en la partida guardada.
  - Prestigio (sustituye a los legados): `payRogue` suma la experiencia de una expedición de verdad (`runXp` por oleadas superadas más `BOSS_XP`; el laboratorio y el banco no dan). Abandonar, reiniciar o volver al inicio desde la pausa cobra como caer (`rogueQuit`, con la misma pantalla final que `rogueFail`). Cada nivel deja elegir una mejora entre tres (`prestigeScreen`; la oferta se guarda en `META.prestige.offer`). Los efectos de inicio van en `applyPrestige` (tras `applyPerms` en `configureKit`, así que cuentan también en el laboratorio y el banco); el daño, en `prestigeDamage` desde `hurt()`; el resto, en sus puntos de uso con `mark(id)`. El Fénix va en `secondWick` después de la segunda mecha y se gasta en `Run.rises`, guardado en la partida.
  - Legados: ya no se ofrecen. Uno pendiente de un guardado viejo se gasta igual (`takeLegacy` en `start()`, solo si no es continuar); `Run.legacy` guarda el de la partida para sus efectos (`takeScrap`, `fichaMult`, `rerollCost`).
  - Curva de dificultad (`TUNE` y `threat` en `campaign.ts`): la vida de la horda se multiplica por `threat(oleada)`, que crece por acto (`TUNE.growth`); los zapadores la siguen desde la 6 y el relleno del asedio lleva ×0,6. Cada jefe multiplica su vida por `TUNE.boss` y sus golpes por `TUNE.bite`. Está pensada para el prestigio: sin él se cae hacia la oleada 7-8 y los jefes parecen imposibles. Se calibra con los simuladores de `tools/`.
- Campaña (`campaign.ts`, sin importaciones): 30 oleadas en tres actos de 10 (calle, parque, infierno) con jefe en la 10, la 20 y la 30 (`bossWave`); `actOf` y `actWave` dan el acto y la oleada dentro del acto, que es lo que consultan contratos (3, 6, 9), caravana (8) y respiro de inicio de acto (`actRespite`).
  - Tras los jefes 1 y 2, `extractMenu`: extraer cobra `extractValue()` (×`ACT_PAYOUT` del acto) y seguir guarda en `Run.onward` la oleada del jefe; caer después paga la mitad (`stakeNow`). Solo `roguePayout('win')` al superar la 30 es victoria (récord, `wins`, noches).
  - Lo que crecía sin fin se acota: drenaje y luz por chatarra se paran en la oleada 16 (`LIGHT_CAP_WAVE`), los flancos en la 15, y el daño tardío (`lateHit`) sube lineal, un 2,5 % por oleada desde la 10, en vez de exponencial. La presión del acto III viene de la horda y el jefe.
- Jefes: `z.boss` es el acto. El Capataz (1) va en `boss.ts`; el Jardinero (2) y el Devorador (3), en `bosses.ts`, con estado en `z.bossState`, `z.phase` y la memoria `z.bx`.
  - Equilibrio: `BOSS_HP` (`expedition.ts`) × `TUNE.boss`, `GARDENER` y `DEVOURER` (`bosses.ts`, con sus golpes × `TUNE.bite` en `hitPlayer`) y, para el Capataz, `fury()` (su carga, × `TUNE.bite` en `bossChargeDamage`): `BOSS_FURY_RUN` en la expedición y `BOSS_FURY` en las variantes clásicas (que no cambian). Se calibran con el banco de jefes y un bot que esquiva (`bossHazards()` da los peligros vivos para eso y para los tests).
  - Contra un jefe, los powerups que dañan según la vida del objetivo (gigante, láser) hacen `POWER_VS_BOSS` por segundo.
  - Sus peligros (orbes en pool, espinos, raíces, llamas) viven en el módulo y se vacían con `clearBossFx` en `start()` y `rogueBegin()`. `bossFxState()` los resume para tests y diagnóstico (no usarlo por fotograma).
  - `bossHolds(z)`: su patrón lo mueve o lo planta; el bucle no lo mueve ni lo gira y la red anti-atascos no se lo lleva. Al morir el Devorador, `dawnPending()` retiene el cierre de la oleada hasta que amanece.
  - El arte (`bossart.ts`) es un lienzo propio como el soldado, redibujado a 30 Hz (`ART_HZ`). Brillos, fuego, orbes y rayos son lienzos de `bake()` estampados con drawImage: nada de degradados ni objetos nuevos por fotograma.
- Escenario: `th()` da el tema del acto. `ground()` se repinta al empezar cada acto (oleada 11 y 21) y al continuar una partida; el parque y el infierno salen de `scenery.ts` con su propia semilla (no consumen `R()`).
- Bombas (`bomb.ts`): en la oleada 4 de los actos I y II (`BOMB_WAVES`, escalón = `bombTier`), pegadas a la farola (`bombSpot` en `expedition.ts`). Nunca se guardan: `rogueClear` las anula antes del taller. Cada una trae un enigma (`PUZZLES`: `rules`, `liar`, `flash`) sin repetir en la expedición (`Run.puzzles`, que sí va en la partida guardada). `bomb.order` es siempre la solución (cables por posición; `faces` dice qué símbolo lleva cada uno) y es lo que leen tests y bot. El panel monta las pistas al abrirse (`buildPanel`) y `paintPanel` solo toca lo que cambia. El parpadeo de `flash` se pinta sobre la farola en `paintRogue` y espera a que se vea (`tickBomb(dt, lampSeen)`). Con el panel abierto no te mueves, disparas ni esquivas (`bombHandsBusy`), salvo mientras parpadea la farola.
- `classic.ts`: variantes clásicas (fusibles, asedio, sin final, tienda), además de `hurt()` y `shoot()`.
- `core.ts`: encuentros y derrota.
- Menús: `screen(título, texto, opciones, extra?)` en `sprites.ts`, síncrona, con los botones como hijos directos de `#menu` (los tests los leen ahí y los simuladores usan `menuOptions()`). `extra` es un elemento que va bajo el texto (el recuento del final, `tally.ts`).
  - `#menu` es una rejilla: dos columnas de botón con márgenes elásticos, y todo ocupa el ancho entero salvo las medias filas. `menu.style.display === 'grid'` es lo que marca que se ve.
  - Clases de opción (tercer elemento de `MenuOption`), además de `aux`: `half` y `mini` van a media fila (screen() las reparte a izquierda y derecha); `sect` es un título de sección que no cuenta en `menuOptions()`; `kit k-<id>` es una tarjeta de kit (icono y color por clase en el CSS). Lo que va tras « 🔒 » en la descripción sale en una pastilla (`.chip`).
  - El recuento del final nace con los valores finales y cuenta desde su primer fotograma: sin fotogramas (Node) o con `REDUCED` se queda en lo final.
  - Misma pantalla refrescada: sin animación. Desde el juego: entrada escalonada (`enter`). Entre pantallas: la vieja se copia en la capa fantasma `#menu-out` (sin eventos) y sale mientras la nueva entra por el otro lado (`slide`); las etiquetas de `BACK` («Volver», «Salir»…) van al revés. `play()` funde la capa con el fondo.
  - Los botones bloqueados tienen `pointer-events: none`; el toque llega a `#menu` y `denyAt` busca el botón debajo.
  - Las animaciones de entrada solo tienen `from` y `fill-mode: backwards`: con `to` y `both` se quedarían encima del CSS de cada botón (opacidad de los bloqueados, hover).
  - Fondo vivo (`menubg.ts`): canvas propio bajo `#menu`, encendido por screen() solo sin partida detrás (`!G.p`, atributo `data-live`) y apagado por `play()`. El fondo opaco del menú va en `::before` para poder fundirlo. A 30 Hz y escala 1, con lo fijo horneado (una copia de pantalla por fotograma fuera de los parpadeos) y azar propio. Mientras tapa la pantalla (`menuSceneCovers()`), el engine no pinta la escena de Phaser.
  - Títulos en Big Shoulders Display (SIL OFL, `public/assets/fonts/`), cargada con `FontFace` en `main.ts`: una url() en el CSS la resuelve Vite contra el script, que como módulo no tiene `currentScript`, y acaba en la raíz.
- Para comprobaciones visuales rápidas: menú «Variantes clásicas» → «Banco de pruebas» → «Asedio» → «Aguantar».
- Para ver un jefe de acto en el navegador: menú «Banco de jefes», o `Farola.benchStart(1 | 2 | 3)` y el botón «Luchar contra…» del taller.
- Para ver una bomba: menú «Banco de bombas», o `Farola.drillStart(0 | 1, 'rules' | 'liar' | 'flash' | null)`.
- Banco de jefes (`bench.ts`): run de práctica con `Run.bench` = acto. Empieza en el taller de la oleada anterior (`start(..., bench)` pone la oleada y el suelo; `benchReady` equipa y abre el taller) y `rogueBegin` saca al jefe con su escolta (`BENCH_ESCORT`), sin tandas por los flancos. No se guarda ni toca la expedición guardada: `storeRun`, `markRevived`, `markRisen` y el `dropRun` de `start()` lo respetan, y `rogueClear`/`rogueFail` acaban en `benchEnd` en vez de cobrar. Lleva el prestigio del jugador o uno simulado (`simulatedMarks`): `mark()` consulta `benchMarks()`, que solo da algo dentro del banco, así que no toca `META`. El equipo «típico» (`benchBudget`) es lo que ha invertido de media el simulador de expediciones al llegar a cada jefe.
- Banco de bombas (`bench.ts`, `Run.drill`): la oleada 4 con la bomba (`tier`) y el enigma elegidos. Sigue las reglas del banco de jefes (ni se guarda ni paga; los mismos puntos que miran `bench` miran `drill`) y acaba en `drillEnd` al resolverse la bomba (`drill.endT`), al cerrar la oleada o al caer.

### Escritorio y app instalable

- `app.ts` (sin importaciones): `VERSION` (la pone Vite con `define: __VERSION__`, de `package.json` y el commit; declarada en `env.d.ts`), pantalla completa (`toggleFullscreen`, tecla F y Ajustes, solo si `canFullscreen()`) y «Salir del juego» (`installedApp()`: ventana standalone, nunca en el iPhone). Ajustes rehace su línea en `fullscreenchange` si es la pantalla visible (`screenShown()` de `sprites.ts`).
- Perder el foco (`blur`) pausa, además de ocultar la pestaña. `keyDown` ignora las teclas escritas en un campo de texto.
- Mando (`gamepad.ts`): `tickGamepad(dt)` al principio de `tick()`, solo con mando conectado. El movimiento entra por `G.pad` en `update()`; los menús y el panel de la bomba se recorren moviendo el foco (`moveMenuFocus`) y A hace `click()` del botón con el foco. Estado previo de botones en un `Uint8Array`.
- Créditos (`creditsScreen` en `menus.ts`): sale de los `CREDITOS.md` de música y sonidos, metidos en el bundle con `?raw`. `phaserVendor` copia también la licencia de Phaser a `dist/vendor/`.
- PWA: `public/manifest.webmanifest`, iconos en `public/icons/` (los dibuja `tools/iconos.py`) y `src/sw.template.js`, que el plugin `pwa` de `vite.config.ts` escribe en `dist/sw.js` con la lista de ficheros del build (todo menos la música) y dos cachés con nombre por contenido (la de música aparte). La música se guarda entera al sonar por primera vez y se sirve por trozos (206) a las platinas. Las búsquedas en caché ignoran `Vary` (el script del juego, como módulo, se pide con `Origin`). `pwa.ts` registra el service worker solo en el build y con https o localhost; una versión nueva toma el control y el inicio ofrece recargar (`updateWaiting`). «Instalar como app» usa `beforeinstallprompt` donde existe y si no explica cómo (`installScreen`).

### Tests

- `test/smoke.test.mjs` ejecuta el bundle en `vm` con un DOM simulado. El contexto 2D es un Proxy de funciones vacías (`getImageData` devuelve `undefined`), así que el código de canvas tiene que tolerarlo.
- Lo que prueban los tests se expone en el objeto `window.Farola` de `main.ts`: para probar una función, añádela ahí.
- `loadGame(storage, { globals })` añade globales antes de cargar el bundle (lo que el juego mira al arrancar, como `navigator.serviceWorker` o `location`). El service worker se prueba ejecutando `dist/sw.js` en `vm` con cachés y red simuladas (`loadSW`).
- En el navegador, `Farola.G` y `Farola.fx` sirven también para manejar el juego desde Playwright (`vite preview`).
