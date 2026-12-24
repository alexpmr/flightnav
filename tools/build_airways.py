#!/usr/bin/env python3
"""Gera assets/common.r/raw/awy.bin: trechos das aerovias de baixa (DECEA) para o mapa.

Formato: 'FAWY', u16 versão, u16 nº de trechos; cada trecho tem 16 bytes:
lon1, lat1, lon2, lat2 (i16, 1/400 de grau), nome[6] ASCII, tipo u8 (0 RNAV, 1 convencional),
nível mínimo u8 em centenas de pés (FL).
"""
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "decea" / "aerovias_baixa.json"
OUT = ROOT / "assets" / "common.r" / "raw" / "awy.bin"
Q = 400

def main():
    src = json.loads(SRC.read_text(encoding="utf-8"))
    recs = []
    for s in src["segmentos"]:
        fl = s["min"] or 0
        if s["umin"] == "FT":
            fl = fl / 100
        q = lambda v: int(round(v * Q))
        recs.append(struct.pack("<4h6sBB", q(s["a"][0]), q(s["a"][1]), q(s["b"][0]), q(s["b"][1]),
                                s["awy"].encode("ascii")[:6], 0 if s["tipo"] == "RNAV" else 1, min(255, int(round(fl)))))
    OUT.write_bytes(b"FAWY" + struct.pack("<HH", 1, len(recs)) + b"".join(recs))
    info = {"trechos": len(recs), "aerovias": len({s["awy"] for s in src["segmentos"]}), "emenda": src["emenda"], "baixado": src["baixado"]}
    (ROOT / "lib" / "awyinfo.js").write_text(
        "// Gerado por tools/build_airways.py: resumo das aerovias embutidas, para a tela Sobre.\n"
        "export const AWY_INFO = " + json.dumps(info, indent=2) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(recs)} trechos de {info['aerovias']} aerovias, {OUT.stat().st_size} bytes, emenda {src['emenda']}")

if __name__ == "__main__":
    main()
