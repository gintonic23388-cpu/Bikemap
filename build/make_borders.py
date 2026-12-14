# -*- coding: utf-8 -*-
"""国界 + 省界（用于描边和省份标签），单独简化。"""
import json, os, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_geo import simplify_geom
import fetch_geo


def fetch_url(url, path):
    if os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read().decode("utf-8")
    with open(path, "w", encoding="utf-8") as f:
        f.write(raw)
    return json.loads(raw)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")


def dump(name, obj):
    p = os.path.join(DATA, name)
    with open(p, "w", encoding="utf-8") as f:
        f.write("window.%s=" % ("RIDE_COUNTRY" if name.startswith("ride-country") else "RIDE_PROV"))
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(name, round(os.path.getsize(p) / 1024), "KB")


def main():
    country = None
    try:
        country = fetch_url("https://geo.datav.aliyun.com/areas_v3/bound/100000.json",
                            os.path.join(ROOT, "build", "cache", "geo", "country_outline.json"))
    except Exception as e:
        print("country outline failed", e)
    if country:
        feats = []
        for f in country["features"]:
            g = simplify_geom(f["geometry"])
            if g:
                feats.append({"type": "Feature", "properties": {}, "geometry": g})
        dump("ride-country.js", {"type": "FeatureCollection", "features": feats})
    else:
        print("no country outline")

    prov = json.load(open(os.path.join(ROOT, "build", "cache", "geo", "100000_full.json"), encoding="utf-8"))
    feats = []
    for f in prov["features"]:
        p = f.get("properties") or {}
        g = simplify_geom(f["geometry"])
        if not g:
            continue
        feats.append({"type": "Feature",
                      "properties": {"n": p.get("name"), "a": p.get("adcode"), "c": p.get("center")},
                      "geometry": g})
    dump("ride-prov.js", {"type": "FeatureCollection", "features": feats})


if __name__ == "__main__":
    main()
