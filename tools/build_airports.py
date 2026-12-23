#!/usr/bin/env python3
"""Gera assets/common.r/raw/apt.bin a partir das listas abertas da ANAC.

Entrada (data/anac/, ISO-8859-1, separador ';'):
  AerodromosPublicos.csv, AerodromosPrivados.csv, Helipontos.csv
  https://sistemas.anac.gov.br/dadosabertos/Aerodromos/

Formato do arquivo (little-endian):
  cabeçalho 16 bytes: 'FNAV', u16 versão, u16 quantidade, 8 bytes data 'YYYYMMDD'
  registros de 64 bytes, ordenados por identificador:
    0  char[6]  ident (OACI; se vazio, CIAD), preenchido com espaços
    6  i32      latitude  em graus * 1e6
    10 i32      longitude em graus * 1e6
    14 i16      elevação em pés
    16 u8       flags: bit0 público, bit1 pavimentada, bit2 opera à noite,
                         bit3 heliponto, bit4 heliponto elevado
    17 u8       cabeceira principal (01..36), 0 se desconhecida
    18 u16      comprimento da pista principal em metros
    20 char[2]  UF
    22 char[24] nome ASCII maiúsculo, preenchido com espaços
    46 char[18] município ASCII maiúsculo
"""
import csv
import struct
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "anac"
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
                | (8 if heli else 0) | (16 if elevated else 0)
            )
            recs[ident[:6]] = (
                ident[:6], round(lat * 1e6), round(lon * 1e6),
                max(-32768, min(32767, round(alt_m * 3.28084))),
                flags, rwy, length, uf, ascii_up(r.get("Nome"))[:24],
                ascii_up(col(r, "MUNICIPIO"))[:18],
            )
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
    heli = sum(1 for i in items if i[4] & 8)
    print(
        f"{OUT.relative_to(ROOT)}: {len(items)} registros "
        f"({len(items) - heli} aeródromos, {pub} públicos; {heli} helipontos), "
        f"{len(buf)} bytes, base {max(stamps)}"
    )


if __name__ == "__main__":
    sys.exit(main())
