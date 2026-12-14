# -*- coding: utf-8 -*-
"""抓取全国区县边界（阿里云 DataV GeoAtlas），缓存并输出原始 county 列表。"""
import json, os, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "geo")
BASE = "https://geo.datav.aliyun.com/areas_v3/bound/"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}
os.makedirs(CACHE, exist_ok=True)


def fetch(adcode, name=""):
    url = BASE + str(adcode) + "_full.json"
    path = os.path.join(CACHE, str(adcode) + "_full.json")
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            os.remove(path)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read().decode("utf-8")
            data = json.loads(raw)
            with open(path, "w", encoding="utf-8") as f:
                f.write(raw)
            return data
        except urllib.error.HTTPError as e:
            if e.code == 404:
                print("  404", adcode, name, flush=True)
                return None
            time.sleep(1.2 * (attempt + 1))
        except Exception as e:
            print("  err", adcode, name, e, flush=True)
            time.sleep(1.2 * (attempt + 1))
    return None


def level_of(f):
    p = f.get("properties") or {}
    return (p.get("level") or "", int(p.get("childrenNum") or 0), str(p.get("adcode") or ""), p.get("name") or "")


def is_poly(f):
    g = f.get("geometry") or {}
    return g.get("type") in ("Polygon", "MultiPolygon")


def main():
    country = fetch("100000", "中国")
    if not country:
        sys.exit("无法获取全国边界")
    provs = [f for f in country["features"] if is_poly(f)]
    print("省级 %d 个" % len(provs), flush=True)

    # 1) 拉省 -> 下级
    def grab(f):
        lvl, cnt, ac, nm = level_of(f)
        if lvl == "district" or cnt == 0:
            return ac, None
        return ac, fetch(ac, nm)

    with ThreadPoolExecutor(max_workers=8) as ex:
        prov_children = list(ex.map(grab, provs))

    # 2) 收集需要继续下拉的地级
    pending = []
    for f, (ac, sub) in zip(provs, prov_children):
        if sub is None:
            continue
        for c in sub["features"]:
            lvl, cnt, cac, cnm = level_of(c)
            if lvl != "district" and cnt > 0 and is_poly(c):
                pending.append(c)
    print("地级待下拉 %d 个" % len(pending), flush=True)

    def grab2(f):
        ac = level_of(f)[2]
        return ac, fetch(ac, level_of(f)[3])

    with ThreadPoolExecutor(max_workers=8) as ex:
        city_children = list(ex.map(grab2, pending))
    cmap = dict(city_children)

    # 3) 组装区县
    out = []
    seen = set()

    def add(f, prov, city):
        lvl, cnt, ac, nm = level_of(f)
        if not is_poly(f) or not ac or ac in seen:
            return
        p = f.get("properties") or {}
        c = p.get("center")
        if not c:
            return
        seen.add(ac)
        out.append({
            "adcode": ac, "name": nm, "city": city or nm, "prov": prov,
            "center": [float(c[0]), float(c[1])],
            "geometry": f["geometry"],
        })

    for f, (ac, sub) in zip(provs, prov_children):
        plvl, pcnt, pac, pnm = level_of(f)
        if sub is None:
            # 省级没有下级（台湾等）：整体作为一个区县
            add(f, pnm, pnm)
            continue
        for c in sub["features"]:
            lvl, cnt, cac, cnm = level_of(c)
            if lvl == "district" or cnt == 0:
                add(c, pnm, cnm if lvl == "district" else cnm)
            else:
                sub2 = cmap.get(cac)
                if not sub2:
                    add(c, pnm, cnm)
                    continue
                for d in sub2["features"]:
                    add(d, pnm, cnm)

    print("区县合计 %d" % len(out), flush=True)
    with open(os.path.join(ROOT, "build", "counties_raw.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    # 省界（用于描边）
    prov_geo = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": (f.get("properties") or {}).get("name"),
                                           "adcode": (f.get("properties") or {}).get("adcode")},
         "geometry": f["geometry"]} for f in provs]}
    with open(os.path.join(ROOT, "build", "provinces.json"), "w", encoding="utf-8") as f:
        json.dump(prov_geo, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
