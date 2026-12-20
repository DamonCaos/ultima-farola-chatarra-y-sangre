# Prepara los sonidos grabados del juego (public/assets/sfx/) a partir de
# packs CC0: recorta cada toma, la mezcla si lleva dos, iguala el nivel de
# las variantes de un mismo efecto, la pasa a mono y la guarda en MP3.
# También escribe public/assets/sfx/CREDITOS.md con el origen de cada
# fichero.
#
# Uso: python3 -I tools/muestras.py <carpeta-de-originales>
#
# La carpeta de originales tiene una subcarpeta por pack, con el nombre
# de su página en OpenGameArt (opengameart.org/content/<pack>) o
# kenney_<pack> para los de Kenney. Los originales no van en el repo (son
# decenas de MB); se bajan de esas páginas, o de los espejos CC0 de
# github.com/zuujis-cc0, que guardan cada pack con su autor y su página.
#
# Necesita ffmpeg (con libmp3lame) y numpy.
import os, subprocess, sys, tempfile, wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'sfx')

# Autor y página de cada pack. Todos son CC0 (dominio público).
PACKS = {
    '25-cc0-bang-firework-sfx': ('rubberduck', '25 CC0 bang / firework SFX'),
    '80-cc0-creature-sfx': ('rubberduck', '80 CC0 creature SFX'),
    '75-cc0-breaking-falling-hit-sfx': ('rubberduck', '75 CC0 breaking / falling / hit sfx'),
    'gunshots': ('kurt', 'Gunshots'),
    'the-free-firearm-sound-library': ('bart', 'The Free Firearm Sound Library'),
    'zombies-sound-pack': ('artisticdude', 'Zombies Sound Pack'),
    'squish-sounds-effects': ('EZduzziteh', 'Squish Sounds Effects'),
    '8-wet-squish-slurp-impacts': ('qubodup', '8 wet squish, slurp impacts'),
    'fleshy-bone-breaksnap-sfx': ('Zane Little Music', 'Fleshy Bone Break/Snap SFX'),
    'monster-sound-effects-pack': ('Ogrebane', 'Monster Sound Effects Pack'),
    'monster-snarls': ('Darsycho', 'Monster snarls'),
    'cc0-deep-monster-roar': ('trazzz123', 'CC0 Deep Monster Roar'),
    '15-vocal-male-strainhurtpainjump-sounds': ('qubodup', '15 vocal male strain/hurt/pain/jump sounds'),
    'undead-moans': ('AntumDeluge', 'Undead Moans'),
    'electricity-sound-effects-0': ('BMacZero', 'Electricity Sound Effects'),
    'electric-buzz': ('themightyglider', 'Electric Buzz'),
    'explosion-8': ('Kutejnikov', 'Explosion'),
    'chunky-explosion': ('Joth', 'Chunky Explosion'),
    'fire-crackling': ('AntumDeluge', 'Fire Crackling'),
    'kenney_impact-sounds': ('Kenney', 'Impact Sounds'),
    'kenney_interface-sounds': ('Kenney', 'Interface Sounds'),
    'kenney_rpg-audio': ('Kenney', 'RPG Audio'),
}


def page(pack):
    if pack.startswith('kenney_'):
        return 'https://kenney.nl/assets/' + pack[len('kenney_') :]
    return 'https://opengameart.org/content/' + pack


# Una toma: (pack/fichero, inicio en s o None = donde empieza a sonar,
# duración en s, opciones). Opciones: rate (tono: 0.8 más grave y lento),
# db (ganancia de esta toma en la mezcla), at (retraso en s), fade (salida).
def T(src, start=None, dur=None, **o):
    return (src, start, dur, o)


# Disparos de la biblioteca de armas: el primero de cada ráfaga suena
# limpio; se corta antes de la cola larga del exterior.
FA = 'the-free-firearm-sound-library/'
GS = 'gunshots/'
ZS = 'zombies-sound-pack/zombie-'
WS = '8-wet-squish-slurp-impacts/impactsplat0'
WB = 'fleshy-bone-breaksnap-sfx/Wet Break '
CR = '80-cc0-creature-sfx/'
MS = 'monster-sound-effects-pack/monster-'
KI = 'kenney_impact-sounds/'
KU = 'kenney_interface-sounds/'
VM = '15-vocal-male-strainhurtpainjump-sounds/slightscream-'

# Efecto del juego -> variantes; cada variante es una lista de tomas que
# se mezclan.
RECIPE = {
    # Disparos. Las variantes clásicas, un disparo seco y corto.
    'shot': [[T('25-cc0-bang-firework-sfx/shot_0%d.ogg' % i, None, 0.26)] for i in (1, 2, 3)],
    # Piromante: fusil (AR-15 y AK-47).
    # Piromante: fusil (AK-47). El último disparo de cada ráfaga lleva su
    # cola; los primeros se cortan antes del siguiente (van a 90 ms).
    'shotFire': [
        [T(FA + 'C_29P.wav', 1.340, 0.3)],
        [T(FA + 'C_29P.wav', 5.788, 0.3)],
        [T(FA + 'C_29P.wav', 1.065, 0.088, fade=0.05)],
        [T(FA + 'C_29P.wav', 5.517, 0.088, fade=0.05)],
    ],
    # Bobina: pistola (1911), cortada antes del eco del campo de tiro; el
    # chispazo lo pone el sintetizador.
    'shotCoil': [[T(FA + 'A_34P.wav', 1.538, 0.13)], [T(FA + 'A_34P.wav', 6.651, 0.13)]],
    # Chatarrero: pólvora negra, más sorda.
    'shotScrap': [[T(GS + 'Black Powder.wav', s, 0.26)] for s in (0.14, 0.833, 1.546, 2.255, 2.938, 3.502)],
    # Farolero: pistola pequeña, limpia.
    'shotLamp': [[T(GS + '22 Pistol.wav', s, 0.22)] for s in (0.135, 0.589, 1.387, 1.736)],
    # Impactos y bajas.
    'zHit': [[T('squish-sounds-effects/' + f, None, 0.22)] for f in ('squish_01_0.mp3', 'squish_02.mp3', 'squish_03.mp3', 'squish_04.mp3', 'squish_06.mp3', 'squishpop.mp3')],
    'crit': [[T(WB + '%d.wav' % i, None, 0.3)] for i in (1, 3, 5, 7)],
    'kill': [[T(WS + '%d.mp3.flac' % i, None, 0.5)] for i in (2, 3, 4)],
    'killBig': [
        [T(WS + '1.mp3.flac', None, 0.6), T(WB + '2.wav', None, 0.4, db=-4)],
        [T(WS + '5.mp3.flac', None, 0.6), T(WB + '9.wav', None, 0.4, db=-4)],
    ],
    'killSpit': [
        [T(WS + '3.mp3.flac', None, 0.5), T(CR + 'burble_01.ogg', None, 0.6, db=-5, at=0.05)],
        [T(WS + '6.mp3.flac', None, 0.5), T(CR + 'burble_02.ogg', None, 0.6, db=-5, at=0.05)],
    ],
    'killDimmer': [
        [T('electricity-sound-effects-0/spark.wav', None, 0.3), T('undead-moans/undead-4.ogg', 0.2, 0.6, db=-6, rate=1.3)],
    ],
    'boom': [
        [T('explosion-8/explosion_1.wav', None, 0.74)],
        [T('25-cc0-bang-firework-sfx/bang_01.ogg', None, 0.8)],
        [T('25-cc0-bang-firework-sfx/bang_07.ogg', None, 0.8)],
    ],
    # Zombis.
    'groan': [[T(ZS + '%d.wav' % i, None, 1.0)] for i in (1, 2, 6, 14, 19, 22, 23)],
    'groanBig': [[T(ZS + '%d.wav' % i, None, 1.0)] for i in (16, 18, 3, 7, 4)] + [[T(MS + '9.wav', None, 0.5)]],
    'gurgle': [[T(CR + f, None, 0.8)] for f in ('burp_01.ogg', 'burp_02.ogg', 'burble_02.ogg')],
    'whisper': [[T('undead-moans/undead-%d.ogg' % i, None, 1.2)] for i in (1, 2, 3, 4)],
    'emerge': [[T('75-cc0-breaking-falling-hit-sfx/bfh1_rock_falling_0%d.ogg' % i, None, 0.5)] for i in (1, 2, 3)],
    'spit': [[T(CR + 'spit_0%d.ogg' % i, None, 0.5)] for i in (1, 2, 3)],
    'acidHit': [[T('squish-sounds-effects/squishsplat_impact.mp3', None, 0.24)]],
    'dimmerDrain': [[T('electric-buzz/buzz_0.ogg', 0.05, 1.0)]],
    # Tú.
    'hurt': [[T(VM + '%02d.flac' % i, None, 0.45)] for i in (2, 11, 12, 8, 1)],
    'death': [[T(VM + '15.flac', None, 0.8), T('75-cc0-breaking-falling-hit-sfx/bfh1_falling_02.ogg', None, 0.6, db=-3, at=0.45)]],
    'powerBomb': [[T('chunky-explosion/Chunky Explosion.mp3', None, 1.6)]],
    'flankIn': [[T(ZS + '17.wav', None, 1.4, rate=0.9), T(ZS + '21.wav', None, 1.0, at=0.25, db=-3)]],
    # Expedición.
    'scrap': [[T(KI + 'impactMetal_light_00%d.ogg' % i, None, 0.3)] for i in (0, 1, 2, 3)],
    'discharge': [[T('electricity-sound-effects-0/continuousspark.wav', None, 0.22), T('electricity-sound-effects-0/spark.wav', None, 0.34, at=0.05)]],
    'acidSplash': [[T(WS + '7.mp3.flac', None, 0.4)]],
    'lampOut': [[T(KI + 'impactGlass_light_001.ogg', None, 0.4), T('electricity-sound-effects-0/spark.wav', None, 0.34, at=0.02, db=-3)]],
    'repair': [[T(KI + 'impactMining_00%d.ogg' % i, None, 0.4)] for i in (0, 1, 2)],
    'bombBlast': [[T('chunky-explosion/Chunky Explosion.mp3', None, 2.6)]],
    # El Capataz: obra, chapa y rugido.
    'foremanRage': [[T(MS + '6.wav', None, 1.0, rate=0.85)]],
    'foremanWindup': [[T(MS + '2.wav', None, 0.38, rate=0.9)]],
    'foremanWindup2': [[T(MS + '3.wav', None, 0.34, rate=0.85)]],
    'foremanCharge': [[T('monster-snarls/monster-snarl-attack.ogg', 10.581, 1.1, rate=0.9)]],
    'foremanSlam': [[T(KI + 'impactPlate_heavy_000.ogg', None, 0.6), T(KI + 'impactMetal_heavy_001.ogg', None, 0.6, db=-3)]],
    'foremanCrash': [[T(KI + 'impactPlate_heavy_002.ogg', None, 0.7), T('75-cc0-breaking-falling-hit-sfx/bfh1_metal_falling_01.ogg', None, 0.8, db=-4, at=0.05)]],
    'foremanRoar': [[T(MS + '8.wav', None, 0.94, rate=0.8), T(MS + '10.wav', None, 0.65, rate=0.7, db=-4)]],
    # El Jardinero: tijeras, raíces y gruñidos de bicho grande.
    'gardenerRoots': [[T('75-cc0-breaking-falling-hit-sfx/bfh1_rock_breaking_0%d.ogg' % i, None, 0.7)] for i in (1, 2, 3)],
    'gardenerSnipWind': [[T('kenney_rpg-audio/draw_knife%d_48kHz_16bit_%s.wav' % (i, s), None, 0.45)] for i, s in ((1, '0.4s_12000eb6_s03'), (2, '0.45s_51d1db1d_s03'))],
    'gardenerSnip': [[T('kenney_rpg-audio/knife_slice_48kHz_16bit_0.51s_9438a1db_s03.wav', None, 0.5)], [T('kenney_rpg-audio/knife_slice2_48kHz_16bit_0.56s_d1b73212_s03.wav', None, 0.5)]],
    'gardenerLungeWind': [[T(CR + 'troll_03.ogg', None, 0.42)]],
    'gardenerLunge': [[T(CR + 'troll_02.ogg', None, 0.79), T('monster-snarls/monster-snarls-2_0.ogg', 2.534, 0.9, db=-6)]],
    # El Devorador: el rugido grave lleva encima una capa media sintetizada
    # para que se oiga en el altavoz del móvil.
    'devourerArrive': [[T('cc0-deep-monster-roar/monster_roar.wav', None, 3.0)]],
    'devourerBurn': [[T('fire-crackling/fire-1_0.ogg', 0.2, 1.2)]],
    'devourerMaw': [[T(CR + 'eat_02.ogg', None, 0.4), T(CR + 'monster_06.ogg', None, 0.83, rate=0.7, db=-3)]],
    'devourerBite': [[T(CR + 'eat_01.ogg', None, 0.58), T(MS + '10.wav', None, 0.65, rate=0.75, db=-4)]],
    'devourerDown': [[T(CR + 'monster_07.ogg', None, 1.13, rate=0.8), T('cc0-deep-monster-roar/monster_roar.wav', 3.6, 3.0, db=-2, at=0.3)]],
    # Menús.
    'uiTap': [[T(KU + 'click_001.ogg')], [T(KU + 'click_002.ogg')]],
    'uiNext': [[T(KU + 'select_002.ogg')]],
    'uiBack': [[T(KU + 'back_002.ogg')]],
    'uiGo': [[T(KU + 'confirmation_002.ogg')]],
    'uiOpen': [[T(KU + 'open_002.ogg')]],
    'uiDeny': [[T(KU + 'error_004.ogg')]],
    'uiTick': [[T(KU + 'tick_001.ogg')]],
}


def load(path):
    o = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(o, dtype=np.float32).astype(np.float64)


def onset(x):
    """Primer momento en que suena: 5 ms por encima de -20 dB del pico (más
    bajo se cuelan respiraciones y ruido de fondo antes de la voz), con 6 ms
    de margen para no comerse el ataque."""
    hop = 220
    n = len(x) // hop
    r = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1) + 1e-15)
    i = int(np.argmax(r > r.max() * 10 ** (-20 / 20)))
    return max(0, i * hop - 265) / SR


def take(raw, src, start, dur, o):
    x = load(os.path.join(raw, src))
    s = onset(x) if start is None else start
    rate = o.get('rate', 1.0)
    a = int(s * SR)
    b = len(x) if dur is None else min(len(x), a + int(dur * rate * SR))
    y = x[a:b]
    if rate != 1.0:
        n = int(len(y) / rate)
        y = np.interp(np.arange(n) * rate, np.arange(len(y)), y)
    # Entrada de 2 ms y salida suave (exponencial) para cortar sin chasquido.
    fi = min(len(y), int(0.002 * SR))
    y[:fi] *= np.linspace(0, 1, fi)
    fo = min(len(y), int(o.get('fade', max(0.03, len(y) / SR * 0.35)) * SR))
    y[len(y) - fo :] *= np.exp(np.linspace(0, -5, fo)) * np.linspace(1, 0, fo) ** 0.3
    y = y * 10 ** (o.get('db', 0) / 20)
    pad = int(o.get('at', 0) * SR)
    return np.concatenate([np.zeros(pad), y])


def mix(parts):
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[: len(p)] += p
    return out


def phone_rms(x):
    """RMS de lo que suena por encima de 300 Hz (el altavoz de un móvil),
    en la parte activa."""
    X = np.fft.rfft(x)
    X[np.fft.rfftfreq(len(x), 1 / SR) < 300] = 0
    y = np.fft.irfft(X, len(x))
    hop = 441
    n = max(1, len(y) // hop)
    r = np.sqrt((y[: n * hop].reshape(n, hop) ** 2).mean(1) + 1e-15)
    act = r > r.max() * 10 ** (-24 / 20)
    return float(np.sqrt((r[act] ** 2).mean()))


def write_mp3(x, path):
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        tmp = f.name
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', 'highpass=f=40', '-ac', '1', '-ar', str(SR), '-c:a', 'libmp3lame', '-q:a', '6', path],
        check=True,
    )
    os.unlink(tmp)


def main():
    raw = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith('.mp3'):
            os.unlink(os.path.join(OUT, f))
    used = {}
    counts = {}
    for name, variants in RECIPE.items():
        xs = [mix([take(raw, *t) for t in v]) for v in variants]
        # Variantes al mismo nivel (el del móvil) y el grupo con el pico a -1 dB:
        # el volumen final de cada efecto se ajusta en el catálogo (vol).
        lv = [phone_rms(x) for x in xs]
        ref = float(np.median(lv))
        xs = [x * ref / l for x, l in zip(xs, lv)]
        pk = max(np.abs(x).max() for x in xs)
        xs = [x * 0.89 / pk for x in xs]
        for i, (x, v) in enumerate(zip(xs, variants)):
            fn = f'{name}-{i}.mp3'
            write_mp3(x, os.path.join(OUT, fn))
            used[fn] = sorted({t[0] for t in v})
        counts[name] = len(xs)
    # Créditos.
    lines = [
        '# Créditos de los sonidos grabados',
        '',
        'Todos son de dominio público (CC0 1.0): se pueden usar, cambiar y',
        'redistribuir sin pedir permiso ni citar. Aun así, aquí va de dónde',
        'sale cada uno. Se han recortado, mezclado, pasado a mono y nivelado',
        'con `tools/muestras.py`.',
        '',
        '## Packs',
        '',
    ]
    packs = sorted({s.split('/')[0] for v in used.values() for s in v})
    for p in packs:
        a, t = PACKS[p]
        lines.append(f'- «{t}», de {a}: {page(p)} (CC0)')
    lines += ['', '## Ficheros', '']
    for fn in sorted(used):
        lines.append(f'- `{fn}`: ' + ', '.join(f'{s.split("/", 1)[1]} («{PACKS[s.split("/")[0]][1]}»)' for s in used[fn]))
    open(os.path.join(OUT, 'CREDITOS.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.mp3'))
    print(f'{sum(counts.values())} ficheros, {total // 1024} KB')
    print(' '.join(f'{k}:{v}' for k, v in counts.items()))


main()
