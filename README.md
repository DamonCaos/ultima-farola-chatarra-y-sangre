# Última farola · Chatarra y sangre

![Captura del juego: la farola encendida en el centro, zombis acercándose y el HUD de la oleada 1](docs/captura.jpg)

[![Tests](https://github.com/DamonCaos/ultima-farola-chatarra-y-sangre/actions/workflows/tests.yml/badge.svg)](https://github.com/DamonCaos/ultima-farola-chatarra-y-sangre/actions/workflows/tests.yml)

**▶ [Jugar ahora](https://damoncaos.github.io/ultima-farola-chatarra-y-sangre/)** · sin instalación, en móvil o en PC

Juego de supervivencia contra zombis visto desde arriba, en HTML, CSS y JavaScript sin dependencias. Defiendes la última farola de la calle: te mueves, disparas automáticamente, recoges chatarra y eliges mejoras entre oleadas.

## Cómo se juega

- **Móvil:** joystick táctil para moverte y botón ⚡ para esquivar.
- **Teclado:** WASD o flechas para moverte, Espacio para esquivar.
- Esquivar cerca de los enemigos carga la farola; al llenarla, descarga rayos.
- La luz de la farola se estrecha con el tiempo y se alimenta de la chatarra que recoges: salir a por ella compite con quedarse a salvo.
- Entre oleadas gastas la chatarra en mejoras o ahorras para evolucionar tu kit.

Modos: expedición de 12 oleadas como modo principal, variantes clásicas (fusibles, asedio y oleadas sin final) y selector de dificultad Normal/Pesadilla.

## Ejecutarlo en local

No necesita instalación ni build. Sirve la carpeta con cualquier servidor estático:

```bash
npx serve .
```

o abre `index.html` en el navegador (los sprites cargan como archivos, así que un servidor local es lo recomendado).

## Estructura

```
index.html          Estructura de la página
css/style.css       Estilos
js/core.js          Estado global, guardado versionado y utilidades
js/expedition.js    Modo principal: kits, contratos, taller y oleadas
js/sprites.js       Carga de sprites y tintes
js/classic.js       Variantes clásicas: mejoras, powerups y tienda
js/loop.js          Bucle de juego con delta-time
js/render.js        Dibujo y legibilidad en pantalla
assets/sprites/     Sprites PNG
```

El progreso (fichas, tienda y récords) se guarda en `localStorage` con guardado versionado y migración desde las claves de las primeras versiones.

## Decisiones de diseño

- **Misión en una frase:** defender la farola. Todo lo demás (chatarra, kits, evoluciones) cuelga de ahí.
- **Legibilidad antes que espectáculo:** cada tipo de zombi anuncia lo que es por color e icono; la farola comunica su estado con el halo.
- **Dificultad por presión y decisiones,** no por números injustos: entradas por flancos con aviso, economía apretada y la luz como recurso.
- **Sin dependencias:** canvas 2D y Web Audio, para que el juego funcione en cualquier navegador y sin conexión.

## Tests

Tests de humo sin dependencias, con el runner nativo de Node: cargan los seis módulos en orden con un DOM simulado, comprueban que el menú se construye y que el guardado versionado migra y resiste datos corruptos. GitHub Actions los ejecuta en cada push.

```bash
node --test test/smoke.test.mjs
```

## Autor

Francisco Javier Rodríguez Romera ([@DamonCaos](https://github.com/DamonCaos)). Proyecto personal de portfolio: nació como un único HTML y evolucionó a proyecto ordenado con historial de cambios.
