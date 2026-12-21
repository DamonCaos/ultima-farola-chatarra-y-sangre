# Dibuja los iconos de la app instalable (public/icons/) a partir del
# sprite de la farola: noche azul, halo cálido en el farol y un cono de
# luz en el suelo.
#
# Uso: python3 -I tools/iconos.py
#
# Salen:
#   icon-192.png, icon-512.png   iconos normales (manifest.webmanifest)
#   maskable-512.png             para Android, que lo recorta en círculo
#                                o en squircle: la farola cabe en el 70 %
#                                central (la zona segura es el 80 %)
#   apple-touch-icon.png         180 px, para la pantalla de inicio de iOS
#   favicon-64.png               pestaña del navegador
#
# Necesita Pillow y numpy.
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..')
LAMP = os.path.join(ROOT, 'public', 'assets', 'sprites', 'lamp.png')
OUT = os.path.join(ROOT, 'public', 'icons')

SKY_TOP = np.array([8, 14, 24], float)  # #080e18, el fondo del juego
SKY_LOW = np.array([22, 34, 56], float)
WARM = np.array([255, 196, 110], float)


def draw(size, scale, cy):
    """Icono de size px: la farola mide scale × size de alto y la cabeza
    del farol queda en cy × size."""
    S = size * 4  # se dibuja a 4× y se reduce: bordes suaves
    y, x = np.mgrid[0:S, 0:S] / S
    img = SKY_TOP + (SKY_LOW - SKY_TOP) * np.clip(y, 0, 1)[..., None]
    lamp = Image.open(LAMP).convert('RGBA')
    h = int(S * scale)
    w = int(lamp.width * h / lamp.height)
    lamp = lamp.resize((w, h), Image.LANCZOS)
    top = int(S * cy - h * 0.1)  # el farol está en el 10 % de arriba
    head_y = (top + h * 0.1) / S
    base_y = (top + h) / S
    # Cono de luz desde el farol hasta el suelo y charco al pie.
    spread = 0.08 + 0.42 * np.clip((y - head_y) / (base_y - head_y), 0, 1)
    fade = np.clip((base_y + 0.08 - y) / 0.1, 0, 1)  # se apaga bajo el pie, sin corte
    cone = np.clip(1 - np.abs(x - 0.5) / spread, 0, 1) * (y > head_y) * fade
    pool = np.exp(-(((x - 0.5) / 0.32) ** 2 + ((y - base_y) / 0.05) ** 2))
    halo = np.exp(-(((x - 0.5) ** 2 + (y - head_y) ** 2) / 0.018))
    glow = np.clip(cone * 0.22 + pool * 0.35 + halo * 0.75, 0, 1)[..., None]
    img = img + (WARM - img) * glow
    base = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    base.alpha_composite(lamp, ((S - w) // 2, top))
    return base.convert('RGB').resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, size, scale, cy in [
        ('icon-192.png', 192, 0.86, 0.12),
        ('icon-512.png', 512, 0.86, 0.12),
        ('maskable-512.png', 512, 0.66, 0.2),
        ('apple-touch-icon.png', 180, 0.8, 0.14),
        ('favicon-64.png', 64, 0.92, 0.08),
    ]:
        draw(size, scale, cy).save(os.path.join(OUT, name), optimize=True)
        print(name)


if __name__ == '__main__':
    main()
