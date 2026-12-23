#!/usr/bin/env python3
"""Gera assets/common.r/raw/apt.bin a partir das listas abertas da ANAC e dos VORs do DECEA.

Entrada (data/anac/, ISO-8859-1, separador ';'):
  AerodromosPublicos.csv, AerodromosPrivados.csv, Helipontos.csv
  https://sistemas.anac.gov.br/dadosabertos/Aerodromos/
Entrada (data/decea/pistas.json): pistas das camadas ICA:runway + ICA:airport do mesmo
  GeoServer, já cruzadas, como [OACI, CIAD, designação, comprimento m, piso]. Completa os
  aeródromos em que a lista da ANAC não traz pista (todos os públicos).
Entrada (data/decea/fixos.json): fixos nomeados de rota da camada ICA:waypoint, como
  [identificador, lat, lon].
Entrada (data/decea/vor.geojson): camada ICA:vor do GeoServer do GeoAISWEB
  https://geoaisweb.decea.mil.br/geoserver/ICA/ows?service=WFS&version=1.0.0
    &request=GetFeature&typeName=ICA:vor&outputFormat=application/json

Formato do arquivo (little-endian):
  cabeçalho 16 bytes: 'FNAV', u16 versão, u16 quantidade, 8 bytes data 'YYYYMMDD'
  registros de 64 bytes, ordenados por identificador:
    0  char[6]  ident (OACI; se vazio, CIAD), preenchido com espaços
    6  i32      latitude  em graus * 1e6
    10 i32      longitude em graus * 1e6
    14 i16      elevação em pés
    16 u8       flags: bit0 público, bit1 pavimentada, bit2 opera à noite, bit3 VOR,
                         bit4 heliponto, bit5 heliponto elevado, bit6 fixo
    17 u8       cabeceira principal (01..36), 0 se desconhecida
                VOR: declinação da estação em graus + 128 (0 = desconhecida)
    18 u16      comprimento da pista principal em metros
                VOR: frequência em MHz * 100
    20 char[2]  UF
    22 char[24] nome ASCII maiúsculo, preenchido com espaços
    46 char[18] município ASCII maiúsculo (VOR: tipo, 'VOR' ou 'DVOR')
"""
import csv
import json
import struct
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "anac"
RWY_SRC = ROOT / "data" / "decea" / "pistas.json"
FIX_SRC = ROOT / "data" / "decea" / "fixos.json"
VOR_SRC = ROOT / "data" / "decea" / "vor.geojson"
OUT = ROOT / "assets" / "common.r" / "raw" / "apt.bin"
REC = 64

UF = {
    "ACRE": "AC", "ALAGOAS": "AL", "AMAPA": "AP", "AMAZONAS": "AM", "BAHIA": "BA",
    "CEARA": "CE", "DISTRITO FEDERAL": "DF", "ESPIRITO SANTO": "ES", "GOIAS": "GO",
    "MARANHAO": "MA", "MATO GROSSO": "MT", "MATO GROSSO DO SUL": "MS",
    "MINAS GERAIS": "MG", "PARA": "PA", "PARAIBA": "PB", "PARANA": "PR",
    "PERNAMBUCO": "PE", "PIAUI": "PI", "RIO DE JANEIRO": "RJ",
    "RIO GRANDE DO NORTE": "RN", "RIO GRANDE DO SUL": "RS", "RONDONIA": "RO",
    "RORAIMA": "RR", "SANTA CATARINA": "SC", "SAO PAULO": "SP", "SERGIPE": "SE",
    "TOCANTINS": "TO",
}


def ascii_up(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.encode("ascii", "ignore").decode().upper()
    return " ".join(s.split())


def num(s):
    s = (s or "").strip().replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def read(name):
    text = (SRC / name).read_text(encoding="latin-1")
    lines = text.splitlines()
    stamp = lines[0].split(":")[-1].strip().replace("-", "")
    rows = list(csv.DictReader(lines[1:], delimiter=";"))
    return stamp, rows


def col(row, *prefixes):
    for k, v in row.items():
        if k and any(ascii_up(k).startswith(p) for p in prefixes):
            return v
    return ""


def main():
    recs = {}
    stamps = []
    # Ordem importa: quem vem depois prevalece se o mesmo código aparecer em duas listas.
    sources = (
        ("Helipontos.csv", False, True),
        ("AerodromosPrivados.csv", False, False),
        ("AerodromosPublicos.csv", True, False),
    )
    for name, public, heli in sources:
        stamp, rows = read(name)
        stamps.append(stamp)
        for r in rows:
            lat, lon = num(r.get("LATGEOPOINT")), num(r.get("LONGEOPOINT"))
            if lat is None or lon is None or not (-35 < lat < 7 and -75 < lon < -28):
                continue
            ident = ascii_up(col(r, "CODIGO OACI")) or ascii_up(r.get("CIAD"))
            if not ident:
                continue
            uf = ascii_up(r.get("UF"))
            uf = UF.get(uf, uf)[:2]
            alt_m = num(col(r, "ALTITUDE")) or 0
            surface = ascii_up(col(r, "SUPERFICIE 1"))
            paved = public or any(w in surface for w in ("ASFALTO", "CONCRETO", "PAVIMENT"))
            night = ascii_up(col(r, "OPERACAO NOTURNA"))
            night_ok = bool(night) and "SEM OPERACAO" not in night
            desig = col(r, "DESIGNACAO 1")
            rwy = 0
            digits = "".join(c for c in desig[:2] if c.isdigit())
            if digits:
                rwy = int(digits) if 1 <= int(digits) <= 36 else 0
            length = int(min(num(col(r, "COMPRIMENTO 1")) or 0, 65535))
            if heli:
                surface = ascii_up(col(r, "SUPERFICIE"))
                paved = any(w in surface for w in ("ASFALTO", "CONCRETO", "PAVIMENT"))
                rwy, length = 0, 0
            elevated = heli and "ELEVADO" in ascii_up(r.get("Tipo"))
            flags = (
                (1 if public else 0) | (2 if paved else 0) | (4 if night_ok else 0)
                | (16 if heli else 0) | (32 if elevated else 0)
            )
            recs[ident[:6]] = (
                ident[:6], round(lat * 1e6), round(lon * 1e6),
                max(-32768, min(32767, round(alt_m * 3.28084))),
                flags, rwy, length, uf, ascii_up(r.get("Nome"))[:24],
                ascii_up(col(r, "MUNICIPIO"))[:18],
            )
    # Pistas do DECEA para quem ficou sem comprimento: vale a mais longa
    best = {}
    for oaci, ciad, desig, length, surface in json.loads(RWY_SRC.read_text(encoding="utf-8"))["pistas"]:
        for key in (oaci, ciad):
            if key and (key not in best or length > best[key][1]):
                best[key] = (desig, length, surface)
    filled = 0
    for ident, rec in list(recs.items()):
        if rec[6] or rec[4] & 16 or ident not in best:
            continue
        desig, length, surface = best[ident]
        digits = "".join(c for c in (desig or "")[:2] if c.isdigit())
        rwy = int(digits) if digits and 1 <= int(digits) <= 36 else 0
        paved = surface in ("ASPH", "CONC", "CONC_ASPH")
        flags = (rec[4] & ~2) | (2 if paved else 0)
        recs[ident] = rec[:4] + (flags, rwy, min(length, 65535)) + rec[7:]
        filled += 1
    # VORs: só os brasileiros (a camada traz alguns de países vizinhos)
    vors = 0
    for feat in json.loads(VOR_SRC.read_text(encoding="utf-8"))["features"]:
        p = feat["properties"]
        ident = ascii_up(p.get("ident"))
        lat, lon = p.get("latitude"), p.get("longitude")
        if not ident or lat is None or lon is None or p.get("icaocode") not in (None, "SB"):
            continue
        if not (-35 < lat < 7 and -75 < lon < -28) or ident in recs:
            continue
        decl = p.get("magvariati")
        recs[ident[:6]] = (
            ident[:6], round(lat * 1e6), round(lon * 1e6),
            round((p.get("elevation") or 0) * 3.28084),
            8, 0 if decl is None else round(decl) + 128, round(p["frequency"] * 100),
            "", ascii_up(p.get("txtname"))[:24], ascii_up(p.get("vortype"))[:18],
        )
        vors += 1
    # Fixos: só identificador e posição; perdem para qualquer outro registro de mesmo código
    fixes = 0
    for ident, lat, lon in json.loads(FIX_SRC.read_text(encoding="utf-8"))["fixos"]:
        ident = ascii_up(ident)[:6]
        if not ident or ident in recs or not (-35 < lat < 7 and -75 < lon < -28):
            continue
        recs[ident] = (ident, round(lat * 1e6), round(lon * 1e6), 0, 64, 0, 0, "", "", "")
        fixes += 1
    items = [recs[k] for k in sorted(recs)]
    buf = bytearray(struct.pack("<4sHH8s", b"FNAV", 1, len(items), max(stamps).encode()[:8]))
    for ident, lat, lon, elev, flags, rwy, length, uf, name, city in items:
        buf += struct.pack(
            "<6siihBBH2s24s18s", ident.ljust(6).encode(), lat, lon, elev, flags, rwy, length,
            uf.ljust(2).encode(), name.ljust(24).encode(), city.ljust(18).encode(),
        )
    assert len(buf) == 16 + REC * len(items)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(buf)
    pub = sum(1 for i in items if i[4] & 1)
    heli = sum(1 for i in items if i[4] & 16)
    print(
        f"{OUT.relative_to(ROOT)}: {len(items) - vors - heli - fixes} aeródromos ({pub} públicos), "
        f"{heli} helipontos, {vors} VORs e {fixes} fixos; {len(buf)} bytes, base {max(stamps)}"
    )
    # Resumo para a tela "Sobre"
    decea = json.loads(FIX_SRC.read_text(encoding="utf-8"))
    iso = lambda st: f"{st[:4]}-{st[4:6]}-{st[6:8]}"
    info = {
        "aerodromos": len(items) - vors - heli - fixes,
        "publicos": pub,
        "helipontos": heli,
        "vors": vors,
        "fixos": fixes,
        "anac": iso(max(stamps)),
        "deceaEmenda": decea["emenda"],
        "deceaBaixado": decea["baixado"],
    }
    (ROOT / "lib" / "dbinfo.js").write_text(
        "// Gerado por tools/build_airports.py: resumo da base embutida para a tela Sobre.\n"
        "export const DB_INFO = " + json.dumps(info, indent=2) + "\n",
        encoding="utf-8",
    )
    nolen = sum(1 for i in items if not i[4] & (8 | 16 | 64) and not i[6])
    print(f"pistas completadas pelo DECEA: {filled}; aeródromos sem comprimento de pista: {nolen}")


if __name__ == "__main__":
    sys.exit(main())
