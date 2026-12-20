# Prepara la música grabada del juego (public/assets/music/) a partir de
# pistas CC0 de OpenGameArt: recorta cada una, iguala su nivel (medido tras
# un paso alto de 300 Hz, como suena en el altavoz de un móvil), le pone un
# limitador, la pasa a MP3 estéreo y escribe public/assets/music/CREDITOS.md
# con el origen de cada fichero.
#
# Uso: python3 -I tools/musica.py <carpeta-de-originales>
#
# La carpeta de originales tiene una subcarpeta por entrada, con el nombre
# de su página en OpenGameArt (opengameart.org/content/<entrada>). Los
# originales no van en el repo (decenas de MB); se bajan de esas páginas o
# de los espejos CC0 de github.com/zuujis-cc0 (opengameart-music-*), que
# guardan cada entrada con su autor y su página.
#
# Necesita ffmpeg (con libmp3lame) y numpy.
import os, subprocess, sys
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'music')
# Nivel al que se dejan las piezas (RMS tras el paso alto de 300 Hz); el
# ambiente del menú y del taller, más bajo, para que no tape nada.
LOUD = -20.0
SOFT = -24.0


class P:
    """Una pieza: entrada y fichero de origen, autor y título, el tramo que
    se usa (desde, hasta, en segundos), el punto al que vuelve al repetirse
    (bucle, en segundos del fichero final), si es ambiente y su calidad."""

    def __init__(self, entry, src, author, title, start=0.0, end=None, loop=0.0, soft=False, kbps=96):
        self.entry, self.src, self.author, self.title = entry, src, author, title
        self.start, self.end, self.loop, self.soft, self.kbps = start, end, loop, soft, kbps


# Hueco del juego -> pieza. Los nombres son los de music.ts (TRACKS).
PIECES = {
    # Inicio: suspense oscuro y contenido.
    'menu': P('night-of-the-streets-horrorsuspense', 'Night of the Streets_0.mp3', 'nene',
              'Night of the Streets [Horror/Suspense]', end=150, soft=True, kbps=80),
    # Taller: ambiente de terror en bucle, sin ritmo.
    'rest': P('lost-in-a-bad-place-horror-ambience-loop', 'lost_2.ogg', 'congusbongus',
              'Lost in a bad place (horror ambience loop)', soft=True, kbps=80),
    # Acto I, la calle: electrónica rápida y sucia que va creciendo; al
    # repetirse vuelve a la parte llena (80 s).
    'act1': P('closing-in', 'S31-Closing In.ogg', 'section31', 'Closing In', end=170, loop=80),
    # Acto II, el jardín: pulso lento y amenazante. Se salta el silencio
    # del principio.
    'act2': P('the-stalker', 'ruskerdax_-_the_stalker.mp3', 'Ruskerdax', 'The Stalker', start=8, end=178, loop=18),
    # Acto III, el infierno: metal con guitarras muy distorsionadas.
    'act3': P('untitled-metal-track', 'untitled_metal_track.mp3', 'Kistol', 'Untitled Metal Track', end=143),
    # Jefes: el Capataz, electrónica pesada que se dispara a los 70 s; el
    # Jardinero, un bucle denso y sin respiro; el Devorador, metal.
    'boss1': P('heavy-steroid-use', 'S31-Heavy Steroid Use.ogg', 'section31', 'Heavy Steroid Use', loop=70),
    'boss2': P('brute-force', 'brute_force_loop.mp3', 'vitalezzz', 'Brute Force'),
    'boss3': P('metal-boss-song', 'metal_boss_song_0.mp3', 'ShggothSlave', 'Metal boss song', end=170, loop=15),
}


def decode(path, start, end):
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(start)]
    if end is not None:
        cmd += ['-t', str(end - start)]
    cmd += ['-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()


def rms300(x):
    m = x.mean(axis=1)
    spec = np.fft.rfft(m)
    spec[np.fft.rfftfreq(len(m), 1 / SR) < 300] = 0
    h = np.fft.irfft(spec, len(m))
    return 20 * np.log10(np.sqrt(np.mean(h**2)) + 1e-12)


def fades(x, fin, fout):
    n = len(x)
    a = int(fin * SR)
    if a:
        x[:a] *= np.linspace(0, 1, a)[:, None]
    b = int(fout * SR)
    if b:
        x[n - b:] *= np.linspace(1, 0, b)[:, None]
    return x


def encode(x, out, kbps):
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
           '-af', 'alimiter=limit=0.89:attack=5:release=60:level=0',
           '-c:a', 'libmp3lame', '-b:a', '%dk' % kbps, out]
    subprocess.run(cmd, input=x.astype(np.float32).tobytes(), check=True)


def main(root):
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for name, p in PIECES.items():
        x = decode(os.path.join(root, p.entry, p.src), p.start, p.end)
        # Un fundido corto al entrar si se corta en medio y uno largo al
        # salir: el juego funde de todos modos al repetir la pieza.
        x = fades(x, 0.03 if p.start else 0.0, 2.0)
        want = SOFT if p.soft else LOUD
        x *= 10 ** ((want - rms300(x)) / 20)
        out = os.path.join(OUT, name + '.mp3')
        # El limitador se come parte del nivel en las piezas con picos:
        # se compensa y se vuelve a codificar hasta quedar a medio dB.
        for _ in range(4):
            encode(x, out, p.kbps)
            y = decode(out, 0, None)
            miss = want - rms300(y)
            if abs(miss) < 0.5:
                break
            x *= 10 ** (miss / 20)
        dur = len(y) / SR
        rows.append((name, p, dur))
        print('%-6s %6.1f s  bucle %5.1f  rms300 %6.1f dB  pico %5.1f dB  %4d kB' % (
            name, dur, p.loop, rms300(y), 20 * np.log10(np.abs(y).max() + 1e-12), os.path.getsize(out) // 1024))
    with open(os.path.join(OUT, 'CREDITOS.md'), 'w', encoding='utf-8') as f:
        f.write('# Créditos de la música grabada\n\n'
                'Todas las piezas son de dominio público (CC0 1.0): se pueden usar, cambiar\n'
                'y redistribuir sin pedir permiso ni citar. Aun así, aquí va de dónde sale\n'
                'cada una. Se han recortado, nivelado y pasado a MP3 con `tools/musica.py`.\n\n')
        for name, p, dur in rows:
            f.write('- `%s.mp3`: «%s», de %s: https://opengameart.org/content/%s (CC0). '
                    'Fichero original: %s, de %.0f a %.0f s.\n' % (
                        name, p.title, p.author, p.entry, p.src, p.start, p.start + dur))


if __name__ == '__main__':
    main(sys.argv[1])
