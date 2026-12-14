# -*- coding: utf-8 -*-
"""把人工整理的骑行路线匹配到区县，按级别给加成，输出前端数据 + 匹配报告。"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

SUFFIX = re.compile(r"(省|市|自治区|特别行政区|自治州|地区|盟|县|区|旗|林区|特区)$")
TIER_SRC = {"national": "中国骑行地图 2025", "famous": "知名绿道 / 环线", "zj": "骑享浙里 · 骑行友好路 2026"}


def norm(s):
    s = str(s or "").strip()
    s = re.sub(r"(土家族苗族|土家族|苗族|侗族|彝族|哈尼族|壮族|回族|藏族|蒙古族|朝鲜族|布依族|傣族|白族|黎族|瑶族|羌族|哈萨克|柯尔克孜|维吾尔|自治)", "", s)
    s = SUFFIX.sub("", s)
    return s


def main():
    centers = json.load(open(os.path.join(ROOT, "build", "centers.json"), encoding="utf-8"))
    src = json.load(open(os.path.join(DATA, "routes.json"), encoding="utf-8"))
    tiers = src.get("tiers", {"national": 8, "famous": 6})
    items = src["items"]

    by_prov_name, by_name, by_city_name = {}, {}, {}
    for c in centers:
        by_prov_name.setdefault((norm(c["prov"]), norm(c["name"])), []).append(c)
        by_name.setdefault(norm(c["name"]), []).append(c)
        by_city_name.setdefault((norm(c["city"]), norm(c["name"])), []).append(c)

    out, unmatched = {}, []
    for it in items:
        p, ci = norm(it["p"]), norm(it["c"])
        names = it["n"] if isinstance(it["n"], list) else [it["n"]]
        for raw in names:
            n = norm(raw)
            hit = by_prov_name.get((p, n)) or by_city_name.get((ci, n))
            if not hit:
                cand = by_name.get(n, [])
                hit = cand if len(cand) == 1 else None
            if not hit:
                unmatched.append(f'{it["p"]}{it["c"]}{raw} {it["name"]}')
                continue
            for c in hit:
                out.setdefault(c["adcode"], []).append(
                    {"name": it["name"], "src": TIER_SRC.get(it["t"], "路线"), "t": it["t"], "d": it.get("date", "")})

    # 加成：取最高级别 + 每多一条 +1.5，上限 14
    bonus = {}
    for ac, rs in out.items():
        base = max(tiers.get(r["t"], 6) for r in rs)
        b = base + 1.5 * (len(rs) - 1)
        bonus[ac] = int(round(min(14, b)))

    payload = {"byCounty": out, "bonus": bonus, "total": len(items),
               "matched": len(out), "unmatched": unmatched}
    with open(os.path.join(ROOT, "build", "routes_matched.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    with open(os.path.join(DATA, "ride-routes.js"), "w", encoding="utf-8") as f:
        f.write("window.RIDE_ROUTES=")
        json.dump({"byCounty": out, "bonus": bonus, "total": len(items), "matched": len(out)},
                  f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    print("routes", len(items), "-> counties", len(out))
    if unmatched:
        print("unmatched", len(unmatched))
        for u in unmatched:
            print("  ", u)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
