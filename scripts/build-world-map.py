#!/usr/bin/env python3
"""
Membuat src/data/geo/worldMap.ts dari TopoJSON world-atlas (countries-110m.json, Natural Earth).

Pakai:  python3 scripts/build-world-map.py path/ke/countries-110m.json
Sumber: npm `world-atlas@2` (ISC, © Mike Bostock), data Natural Earth (public domain).
Proyeksi equirectangular, lintang 84°U–58°S, viewBox 1000 × 394, Antartika dibuang.
"""
import json, sys

W, LAT_TOP, LAT_BOT = 1000.0, 84.0, -58.0
H = round(W * (LAT_TOP - LAT_BOT) / 360.0)

def main(src, dst):
    topo = json.load(open(src))
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx; y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)

    def ring(idx):
        out = []
        for i in idx:
            pts = arcs[i] if i >= 0 else list(reversed(arcs[~i]))
            out.extend(pts if not out else pts[1:])
        return out

    def proj(lon, lat):
        lat = max(LAT_BOT, min(LAT_TOP, lat))
        return (lon + 180.0) / 360.0 * W, (LAT_TOP - lat) / (LAT_TOP - LAT_BOT) * H

    def path(rings):
        parts = []
        for r in rings:
            prev = None
            seg = []
            offset, last_lon = 0.0, None
            for lon, lat in r:
                # Ring yang melintasi antimeridian (Rusia, Fiji): buat bujur kontinu; bagian
                # yang keluar viewBox terpotong oleh SVG, sehingga tidak ada garis melintang peta.
                if last_lon is not None:
                    if lon + offset - last_lon > 180: offset -= 360
                    elif lon + offset - last_lon < -180: offset += 360
                last_lon = lon + offset
                x, y = proj(lon + offset, lat)
                p = (round(x, 1), round(y, 1))
                if p != prev:
                    seg.append(p); prev = p
            if len(seg) < 3:
                continue
            parts.append("M" + "L".join(f"{x:g},{y:g}" for x, y in seg) + "Z")
        return "".join(parts)

    countries = []
    for g in topo["objects"]["countries"]["geometries"]:
        gid = g.get("id")
        name = g.get("properties", {}).get("name", "")
        if gid == "010" or name == "Antarctica" or g.get("type") is None:
            continue
        polys = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]
        d = path([ring(r) for poly in polys for r in poly])
        if d:
            countries.append({"id": gid or name, "name": name, "d": d})
    countries.sort(key=lambda c: c["name"])

    with open(dst, "w") as f:
        f.write("/* eslint-disable */\n")
        f.write("// File ini dibuat oleh scripts/build-world-map.py; jangan diedit manual.\n")
        f.write("// Geometri: Natural Earth 1:110m (public domain) via npm world-atlas@2 (ISC, © Mike Bostock).\n")
        f.write("// `id` = kode negara ISO 3166-1 numerik (string 3 digit).\n\n")
        f.write("export interface WorldCountryShape {\n  id: string;\n  name: string;\n  d: string;\n}\n\n")
        f.write(f"export const WORLD_VIEWBOX = {{ width: {int(W)}, height: {H} }} as const;\n\n")
        f.write("export const WORLD_COUNTRIES: WorldCountryShape[] = [\n")
        for c in countries:
            f.write(f"  {{ id: {json.dumps(c['id'])}, name: {json.dumps(c['name'])}, d: {json.dumps(c['d'])} }},\n")
        f.write("];\n")
    print(len(countries), "negara ->", dst)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "src/data/geo/worldMap.ts")
