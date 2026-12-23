#!/usr/bin/env python3
"""Gera assets/common.r/raw/map.bin: mapa de fundo vetorial para o mapa móvel.

Entrada: GeoJSON do Natural Earth (domínio público), escala 1:10m, numa pasta
passada como argumento (padrão data/naturalearth, que não é versionada):
  https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
  ne_10m_coastline, ne_10m_admin_0_boundary_lines_land,
  ne_10m_admin_1_states_provinces_lines, ne_10m_rivers_lake_centerlines,
  ne_10m_lakes, ne_10m_populated_places_simple

Formato (little-endian), coordenadas em 1/400 de grau:
  cabeçalho 12 bytes: 'FMAP', u16 versão=1, u16 nº de linhas, u16 nº de cidades, u16 0
  linha: u8 tipo (0 litoral, 1 fronteira, 2 divisa de estado, 3 rio/lago), u8 0, u16 n,
         i16 lonMin, latMin, lonMax, latMax, depois n pares i16 (lon, lat)
  cidade (20 bytes): i16 lon, i16 lat, u8 classe (0 = maiores), char[15] nome ASCII
"""
import json
import struct
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data" / "naturalearth"
OUT = ROOT / "assets" / "common.r" / "raw" / "map.bin"

LA0, LA1, LO0, LO1 = -36.0, 8.0, -76.0, -28.0  # Brasil com folga
Q = 400  # unidades por grau
TOL = 0.004  # simplificação (graus): ~0,25 NM, abaixo de 1 px até o zoom 10
CHUNK = 48  # pontos por trecho, para o recorte por retângulo ser eficiente


def load(name):
    return json.loads((SRC / f"{name}.geojson").read_text(encoding="utf-8"))["features"]


def parts(geom):
    t, c = geom["type"], geom["coordinates"]
    if t == "LineString":
        return [c]
    if t in ("MultiLineString", "Polygon"):
        return c
    if t == "MultiPolygon":
        return [ring for poly in c for ring in poly]
    return []


def inside(p):
    return LO0 <= p[0] <= LO1 and LA0 <= p[1] <= LA1


def clip(line):
    """Trechos da linha dentro da área, mantendo um ponto de fora em cada ponta."""
    out, cur = [], []
    for i, p in enumerate(line):
        if inside(p):
            if not cur and i > 0:
                cur.append(line[i - 1])
            cur.append(p)
        elif cur:
            cur.append(p)
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return [seg for seg in out if len(seg) >= 2]


def simplify(line):
    """Douglas-Peucker iterativo."""
    if len(line) < 3:
        return line
    keep = [False] * len(line)
    keep[0] = keep[-1] = True
    stack = [(0, len(line) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = line[a][0], line[a][1]
        bx, by = line[b][0], line[b][1]
        dx, dy = bx - ax, by - ay
        d2 = dx * dx + dy * dy
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            px, py = line[i][0] - ax, line[i][1] - ay
            if d2 == 0:
                d = (px * px + py * py) ** 0.5
            else:
                t = max(0.0, min(1.0, (px * dx + py * dy) / d2))
                d = ((px - t * dx) ** 2 + (py - t * dy) ** 2) ** 0.5
            if d > best:
                best, idx = d, i
        if best > TOL:
            keep[idx] = True
            stack.append((a, idx))
            stack.append((idx, b))
    return [p for p, k in zip(line, keep) if k]


def quant(line):
    pts = []
    for lo, la in ((p[0], p[1]) for p in line):
        q = (round(max(-81.0, min(81.0, lo)) * Q), round(max(-81.0, min(81.0, la)) * Q))
        if not pts or pts[-1] != q:
            pts.append(q)
    return pts


def main():
    layers = (
        (0, "ne_10m_coastline", None),
        (1, "ne_10m_admin_0_boundary_lines_land", None),
        (2, "ne_10m_admin_1_states_provinces_lines", lambda p: p.get("ADM0_A3") == "BRA"),
        (3, "ne_10m_rivers_lake_centerlines", None),
        (3, "ne_10m_lakes", None),
    )
    lines = []
    for kind, name, keep in layers:
        for f in load(name):
            if keep and not keep(f["properties"]):
                continue
            for part in parts(f["geometry"]):
                for seg in clip(part):
                    pts = quant(simplify(seg))
                    for i in range(0, len(pts) - 1, CHUNK - 1):
                        piece = pts[i:i + CHUNK]
                        if len(piece) >= 2:
                            lines.append((kind, piece))

    places = []
    for f in load("ne_10m_populated_places_simple"):
        p = f["properties"]
        lo, la = f["geometry"]["coordinates"][:2]
        if not inside((lo, la)):
            continue
        name = unicodedata.normalize("NFKD", p.get("name") or "").encode("ascii", "ignore").decode().upper()[:15]
        rank = p.get("scalerank", 9)
        places.append((0 if rank <= 2 else 1 if rank <= 5 else 2, round(lo * Q), round(la * Q), name))
    places.sort()

    buf = bytearray(struct.pack("<4sHHHH", b"FMAP", 1, len(lines), len(places), 0))
    npts = 0
    for kind, pts in lines:
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        buf += struct.pack("<BBHhhhh", kind, 0, len(pts), min(xs), min(ys), max(xs), max(ys))
        for x, y in pts:
            buf += struct.pack("<hh", x, y)
        npts += len(pts)
    for cls, x, y, name in places:
        buf += struct.pack("<hhB15s", x, y, cls, name.ljust(15).encode())
    OUT.write_bytes(buf)
    print(f"{OUT.relative_to(ROOT)}: {len(lines)} linhas, {npts} pontos, {len(places)} cidades, {len(buf)} bytes")


if __name__ == "__main__":
    main()
