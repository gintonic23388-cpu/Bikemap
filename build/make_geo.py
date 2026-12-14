# -*- coding: utf-8 -*-
"""把 25MB 原始边界简化成网页可用的 GeoJSON，并导出区县中心点供天气抓取。"""
import json, os, math

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOL = 0.006          # 度；约等于 zoom 8 的 1px
MIN_AREA = 0.00008   # 度^2，过滤看不见的小岛环
DATA = os.path.join(ROOT, "data")


def ring_area(r):
    s = 0.0
    for i in range(len(r) - 1):
        x1, y1 = r[i]
        x2, y2 = r[i + 1]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def dp(points, tol):
    n = len(points)
    if n < 3:
        return points
    keep = [False] * n
    keep[0] = keep[-1] = True
    tol2 = tol * tol
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        ax, ay = points[i]
        bx, by = points[j]
        dx, dy = bx - ax, by - ay
        den = dx * dx + dy * dy
        best, idx = -1.0, -1
        for k in range(i + 1, j):
            px, py = points[k]
            if den == 0:
                d2 = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = ((px - ax) * dx + (py - ay) * dy) / den
                t = 0.0 if t < 0 else (1.0 if t > 1 else t)
                qx, qy = ax + t * dx, ay + t * dy
                d2 = (px - qx) ** 2 + (py - qy) ** 2
            if d2 > best:
                best, idx = d2, k
        if best > tol2:
            keep[idx] = True
            stack.append((i, idx))
            stack.append((idx, j))
    return [points[i] for i in range(n) if keep[i]]


def simplify_ring(ring):
    if len(ring) < 4:
        return None
    closed = ring[0] == ring[-1]
    pts = ring[:-1] if closed else ring[:]
    if len(pts) < 3:
        return None
    if ring_area(pts + [pts[0]]) < MIN_AREA:
        return None
    s = dp(pts, TOL)
    if len(s) < 3:
        return None
    # 闭合，保留 4 位小数
    out = [[round(p[0], 4), round(p[1], 4)] for p in s]
    out.append(out[0])
    return out


def simplify_geom(g):
    t = g.get("type")
    if t == "Polygon":
        rings = [r for r in (simplify_ring(x) for x in g["coordinates"]) if r]
        return {"type": "Polygon", "coordinates": rings} if rings else None
    if t == "MultiPolygon":
        polys = []
        for poly in g["coordinates"]:
            rings = [r for r in (simplify_ring(x) for x in poly) if r]
            if rings:
                polys.append(rings)
        return {"type": "MultiPolygon", "coordinates": polys} if polys else None
    return None


def main():
    raw = json.load(open(os.path.join(ROOT, "build", "counties_raw.json"), encoding="utf-8"))
    prov = json.load(open(os.path.join(ROOT, "build", "provinces.json"), encoding="utf-8"))
    feats = []
    centers = []
    npts = 0
    for c in raw:
        g = simplify_geom(c["geometry"])
        if not g:
            continue
        f = {"type": "Feature",
             "properties": {"a": c["adcode"], "n": c["name"], "c": c["city"],
                            "p": c["prov"], "x": round(c["center"][0], 4), "y": round(c["center"][1], 4)},
             "geometry": g}
        feats.append(f)
        centers.append({"adcode": c["adcode"], "name": c["name"], "city": c["city"],
                        "prov": c["prov"], "lon": round(c["center"][0], 4), "lat": round(c["center"][1], 4)})
        cs = g["coordinates"]
        if g["type"] == "Polygon":
            npts += sum(len(r) for r in cs)
        else:
            npts += sum(len(r) for p in cs for r in p)
    geo = {"type": "FeatureCollection", "features": feats}
    out = os.path.join(DATA, "ride-geo.js")
    with open(out, "w", encoding="utf-8") as f:
        f.write("window.RIDE_GEO=")
        json.dump(geo, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    with open(os.path.join(DATA, "ride-prov.js"), "w", encoding="utf-8") as f:
        f.write("window.RIDE_PROV=")
        json.dump(prov, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    json.dump(centers, open(os.path.join(ROOT, "build", "centers.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print("counties", len(feats), "points", npts, "size_MB", round(os.path.getsize(out) / 1048576, 2))


if __name__ == "__main__":
    main()
