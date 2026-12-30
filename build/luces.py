"""Los fondos del inicio de Naviris: las luces de naviris.site, en los colores de cada tema.

    python build/luces.py [carpeta]

Son propias (números, sin fotos ni IA), así que van dentro del programa. Cada una es una forma, de 0 (oscuro)
a 1 (la parte más viva), pasada por los colores del tema. El grano va aparte, en una baldosa que se repite encima
(grano.webp): dentro de la imagen se ensuciaba al comprimir, y así sale nítido en cualquier pantalla.
Hacen falta numpy y pillow. No forma parte de la compilación: se corrió una vez."""
import os, sys
import numpy as np
from PIL import Image

W, H = 2560, 1440
y, x = np.mgrid[0:H, 0:W].astype(np.float32); u, v = x / W, y / H

def haz():   # la de la portada: una franja de luz en diagonal
    def luz(cx, cy, a, l, g):
        c, s = np.cos(a), np.sin(a); p = (u - cx) * 1.6 * c + (v - cy) * s; q = -(u - cx) * 1.6 * s + (v - cy) * c + .10 * np.sin(p * 2.6 + .6)
        return np.exp(-(p / l) ** 2 - (q / g) ** 2)
    return (luz(.60, .36, -.62, .95, .235) * .92 + luz(.40, .98, -.5, .62, .17) * .62 + luz(.97, .02, -.6, .5, .2) * .55) * (.86 + .14 * np.sin(u * 3 + v * 5)) / 1.06
def alza():   # la del portátil: una luz que nace abajo y sube
    r = np.hypot((u - .5) * 1.42, (1.10 - v) * 1.0)
    return np.exp(-(np.clip(r - .10, 0, 9) / .47) ** 1.45) * .97
def ondas():   # la de «Más volumen»: anillos que salen de abajo
    r = np.hypot((u - .5) * W / H, v - 1.06); k = r / .175; e = np.floor(k); f = k - e
    return np.clip(.93 - .135 * (e + .12 * f) + .10 * np.exp(-f * 8), .0, 1) * np.clip(1.25 - r * .38, .35, 1)

PASOS = [0, .11, .30, .52, .72, .89, 1]
TEMAS = dict(
    mono=['070707', '0f0f0f', '2c2c2c', '666666', 'a6a6a6', 'd8d8d8', 'fafafa'],
    azul=['04050c', '060822', '090e68', '1222d6', '3460ff', '7eacff', 'cee2ff'],
    rojo=['090406', '1e050c', '6a0519', 'cc0a30', 'fa3a2e', 'ff8a40', 'ffc276'],
    rosanegro=['08040a', '1c0520', '620a50', 'c41c80', 'b84ae6', 'a48cff', 'd8d0ff'],
    oscuro=['050805', '09150c', '123c24', '2c7a44', '6fbe52', 'b8e351', 'e4f7a0'],
    claro=['f1f2f5', 'f7f3ea', 'fdedc9', 'ffd98f', 'ffb25c', 'f98448', 'e95f3c'],
    rosa=['f7f1fb', 'f1e7fb', 'e0d0fa', 'efbde4', 'f6a5cc', 'fba0b2', 'ffb098'],
)
def pinta(t, colores):   # medio nivel de ruido, lo justo para que al redondear no se marquen escalones
    c = np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for h in colores], np.float32)
    a = np.stack([np.interp(t, PASOS, c[:, i]) for i in range(3)], -1) + np.random.default_rng(8).uniform(-.5, .5, t.shape)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).round().astype('uint8'))

def grano(n=256):   # una baldosa que se repite sin costura: puntos blancos y negros casi transparentes
    g = np.random.default_rng(3).normal(0, 1, (n, n)); g = g + np.roll(g, 1, 0) + np.roll(g, 1, 1) + np.roll(g, 1, (0, 1)); g /= g.std()
    v = np.where(g > 0, 255, 0).astype('uint8'); return Image.fromarray(np.dstack([v, v, v, np.clip(np.abs(g) * 3.6, 0, 16).round().astype('uint8')]), 'RGBA')

if __name__ == '__main__':
    fuera = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'fondos'); os.makedirs(os.path.join(fuera, 'mini'), exist_ok=True)
    grano().save(os.path.join(fuera, 'grano.webp'), lossless=True, quality=100, method=6)
    for nombre, forma in dict(haz=haz, alza=alza, ondas=ondas).items():
        t = np.clip(forma(), 0, 1)
        for tema, colores in TEMAS.items():
            im = pinta(t, colores); grande = im if nombre == 'ondas' else im.resize((1600, 900), Image.LANCZOS)   # las lisas se agrandan sin que se note
            grande.save(os.path.join(fuera, f'{nombre}-{tema}.webp'), quality=88, method=6)
            im.resize((240, 135), Image.LANCZOS).save(os.path.join(fuera, 'mini', f'{nombre}-{tema}.webp'), quality=82, method=6)   # para elegirla en «Aspecto del hub»
    print(sum(os.path.getsize(os.path.join(d, x)) for d, _, l in os.walk(fuera) for x in l) // 1024, 'KB')
