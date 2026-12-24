#!/usr/bin/env python3
"""Desenha as imagens do HSI (rosa dos ventos, agulha de curso, CDI, avião, ícone).

Tudo é gerado em 4x e reduzido, para ficar com bordas suaves no AMOLED.
Uso: python3 tools/gen_assets.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "common.r"
S = 480  # tela de projeto
K = 4  # superamostragem
C = S * K / 2
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MAGENTA = (255, 0, 255, 255)
WHITE = (255, 255, 255, 255)


def canvas(size=S):
    return Image.new("RGBA", (size * K, size * K), (0, 0, 0, 0))


def save(img, name, size=S):
    img.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)


def polar(r, deg):
    a = math.radians(deg)
    return (C + r * K * math.sin(a), C - r * K * math.cos(a))


def rose():
    img = canvas()
    d = ImageDraw.Draw(img)
    for deg in range(0, 360, 5):
        if deg % 30 == 0:
            r0, w = 208, 4
        elif deg % 10 == 0:
            r0, w = 214, 3
        else:
            r0, w = 221, 2
        d.line([polar(r0, deg), polar(232, deg)], fill=WHITE, width=w * K)
    font = ImageFont.truetype(FONT, 30 * K)
    big = ImageFont.truetype(FONT, 36 * K)
    labels = {0: "N", 90: "E", 180: "S", 270: "W"}
    for deg in range(0, 360, 30):
        text = labels.get(deg, str(deg // 10))
        f = big if deg in labels else font
        box = d.textbbox((0, 0), text, font=f)
        tw, th = box[2] - box[0], box[3] - box[1]
        tile = Image.new("RGBA", (tw + 8 * K, th + 8 * K), (0, 0, 0, 0))
        ImageDraw.Draw(tile).text((4 * K - box[0], 4 * K - box[1]), text, font=f, fill=WHITE)
        tile = tile.rotate(-deg, expand=True, resample=Image.BICUBIC)
        cx, cy = polar(184, deg)
        img.alpha_composite(tile, (round(cx - tile.width / 2), round(cy - tile.height / 2)))
    save(img, "rose.png")


def course_arrow():
    """Pontas fixas da agulha de curso: seta em cima, cauda embaixo."""
    img = canvas()
    d = ImageDraw.Draw(img)
    w = 5 * K
    d.line([polar(150, 0), polar(92, 0)], fill=MAGENTA, width=2 * w)
    head = [polar(172, 0), (C - 16 * K, C - 140 * K), (C + 16 * K, C - 140 * K)]
    d.polygon(head, fill=MAGENTA)
    d.line([polar(92, 180), polar(168, 180)], fill=MAGENTA, width=2 * w)
    save(img, "crs.png")


def cdi_bar():
    """Barra central do CDI; o app desloca esta imagem lateralmente."""
    img = canvas()
    d = ImageDraw.Draw(img)
    d.line([polar(84, 0), polar(84, 180)], fill=MAGENTA, width=10 * K)
    save(img, "cdi.png")


def cdi_dots():
    img = canvas()
    d = ImageDraw.Draw(img)
    for dx in (-100, -50, 50, 100):
        x = C + dx * K
        r = 6 * K
        d.ellipse([x - r, C - r, x + r, C + r], outline=WHITE, width=2 * K)
    save(img, "dots.png")


def plane(name="plane.png", size=72, color=WHITE):
    k = size * K
    img = Image.new("RGBA", (k, k), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = k / 72

    def p(*pts):
        return [(x * u, y * u) for x, y in pts]

    d.polygon(p((36, 4), (41, 14), (41, 28), (68, 40), (68, 47), (41, 42), (40, 58),
                (50, 64), (50, 68), (36, 66), (22, 68), (22, 64), (32, 58), (31, 42),
                (4, 47), (4, 40), (31, 28), (31, 14)), fill=color)
    img.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)


def plane_map():
    """Aeronave do mapa: branca com contorno preto, com folga para girar sem cortar."""
    size, body = 64, 46
    k = size * K
    img = Image.new("RGBA", (k, k), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    shape = [(36, 4), (41, 14), (41, 28), (68, 40), (68, 47), (41, 42), (40, 58), (50, 64), (50, 68),
             (36, 66), (22, 68), (22, 64), (32, 58), (31, 42), (4, 47), (4, 40), (31, 28), (31, 14)]
    u = body * K / 72
    off = (k - body * K) / 2
    pts = [(off + x * u, off + y * u) for x, y in shape]
    d.line(pts + [pts[0]], fill=(0, 0, 0, 255), width=7 * K, joint="curve")
    d.polygon(pts, fill=WHITE)
    img.resize((size, size), Image.LANCZOS).save(OUT / "plane_map.png", optimize=True)


def icon():
    k = 248 * K
    img = Image.new("RGBA", (k, k), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([0, 0, k - 1, k - 1], fill=(8, 12, 20, 255))
    c = k / 2
    for deg in range(0, 360, 30):
        a = math.radians(deg)
        d.line([(c + 104 * K * math.sin(a), c - 104 * K * math.cos(a)),
                (c + 118 * K * math.sin(a), c - 118 * K * math.cos(a))], fill=WHITE, width=4 * K)
    a = math.radians(30)
    d.line([(c - 96 * K * math.sin(a), c + 96 * K * math.cos(a)),
            (c + 96 * K * math.sin(a), c - 96 * K * math.cos(a))], fill=MAGENTA, width=10 * K)
    img = img.resize((248, 248), Image.LANCZOS)
    pl = Image.open(OUT / "plane.png").resize((120, 120), Image.LANCZOS)
    img.alpha_composite(pl, (64, 64))
    img.save(OUT / "icon.png", optimize=True)


def splash():
    """Tela de abertura: um HSI ao centro (proa e agulha um pouco deslocadas) e o nome do app."""
    img = Image.new("RGBA", (S, S), (0, 0, 0, 255))
    # HSI montado com as próprias imagens do app
    hdg, course, dev = 32, 24, -34
    hsi = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    hsi.alpha_composite(Image.open(OUT / "rose.png").convert("RGBA").rotate(hdg, resample=Image.BICUBIC))
    needle = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    needle.alpha_composite(Image.open(OUT / "dots.png").convert("RGBA"))
    needle.alpha_composite(Image.open(OUT / "crs.png").convert("RGBA"))
    bar = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bar.paste(Image.open(OUT / "cdi.png").convert("RGBA"), (dev, 0))
    needle.alpha_composite(bar)
    hsi.alpha_composite(needle.rotate(-course, resample=Image.BICUBIC))
    pl = Image.open(OUT / "plane.png").convert("RGBA")
    hsi.alpha_composite(pl, ((S - pl.width) // 2, (S - pl.height) // 2))
    size = 300
    hsi = hsi.resize((size, size), Image.LANCZOS)
    img.alpha_composite(hsi, ((S - size) // 2, 244 - size // 2))

    d = ImageDraw.Draw(img)
    big = ImageFont.truetype(FONT, 50)
    box = d.textbbox((0, 0), "PT2VHF", font=big)
    d.text((S / 2 - (box[0] + box[2]) / 2, 62 - (box[1] + box[3]) / 2), "PT2VHF", font=big, fill=WHITE)
    sub = ImageFont.truetype(FONT, 24)
    text = "FLIGHT NAV"
    widths = [d.textlength(ch, font=sub) for ch in text]
    gap = 7
    x = S / 2 - (sum(widths) + gap * (len(text) - 1)) / 2
    for ch, w in zip(text, widths):
        d.text((x, 404), ch, font=sub, fill=(0, 229, 255, 255))
        x += w + gap
    img.convert("RGB").save(OUT / "splash.png", optimize=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    rose()
    course_arrow()
    cdi_bar()
    cdi_dots()
    plane()
    plane_map()
    icon()
    splash()
    print("imagens geradas em", OUT.relative_to(ROOT))
