# -*- coding: utf-8 -*-
"""通过搜索页 SSR 拿到 UP 主视频 BV 号，再用 view 接口补全标题/合集。

用法：
  python build/fetch_bili_ups.py            # 抓内置列表
  python build/fetch_bili_ups.py 57623304   # 只抓指定 mid，并合并进缓存
"""
import json, os, re, sys, time, urllib.parse, urllib.request, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "bili_ups.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
H = {"User-Agent": UA, "Referer": "https://www.bilibili.com/"}

UPS = [
    {"mid": 256425855, "name": "Fitz在追风"},
    {"mid": 3546932892928769, "name": "派导骑行日记"},
    {"mid": 57623304, "name": ""},
]


def get(url, headers=None, tries=3):
    h = dict(H)
    if headers:
        h.update(headers)
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=30).read()
        except Exception:
            time.sleep(1.5 * (i + 1) + random.random())
    return None


def card(mid):
    b = get("https://api.bilibili.com/x/web-interface/card?mid=%d" % mid)
    try:
        d = json.loads(b)["data"]["card"]
        return {"mid": mid, "name": d["name"], "sign": d.get("sign", "")}
    except Exception:
        return {"mid": mid, "name": str(mid), "sign": ""}


def search_bvs(keyword, pages=4):
    out = []
    for p in range(1, pages + 1):
        u = "https://search.bilibili.com/all?keyword=%s&page=%d" % (urllib.parse.quote(keyword), p)
        b = get(u, {"Referer": "https://search.bilibili.com/"})
        if not b:
            break
        h = b.decode("utf-8", "ignore")
        found = re.findall(r"BV[0-9A-Za-z]{10}", h)
        new = [x for x in dict.fromkeys(found) if x not in out]
        if not new:
            break
        out += new
        time.sleep(1.2)
    return out


def crawl(up):
    mid, name = up["mid"], up["name"]
    bvs = search_bvs(name)
    print("  candidate bv", len(bvs), flush=True)
    vids = {}
    for bv in bvs:
        b = get("https://api.bilibili.com/x/web-interface/view?bvid=" + bv)
        if not b:
            continue
        try:
            d = json.loads(b)["data"]
        except Exception:
            continue
        if d["owner"]["mid"] != mid:
            continue
        vids[bv] = {"bvid": bv, "title": d["title"], "desc": d.get("desc", "")[:200],
                    "pubdate": d.get("pubdate"), "play": d["stat"]["view"]}
        if d.get("ugc_season"):
            for sec in d["ugc_season"]["sections"]:
                for e in sec["episodes"]:
                    arc = e.get("arc") or {}
                    vids[e["bvid"]] = {"bvid": e["bvid"], "title": e["title"], "desc": "",
                                       "pubdate": arc.get("pubdate"), "play": (arc.get("stat") or {}).get("view"),
                                       "season": d["ugc_season"]["title"]}
        time.sleep(0.4 + random.random() * 0.3)
    return {"name": name, "mid": mid, "videos": list(vids.values())}


def main():
    args = [a for a in sys.argv[1:] if a.isdigit()]
    cache = {}
    if os.path.exists(CACHE):
        cache = json.load(open(CACHE, encoding="utf-8"))

    if args:
        targets = [card(int(a)) for a in args]
    else:
        targets = []
        for u in UPS:
            targets.append(card(u["mid"]) if not u["name"] else {"mid": u["mid"], "name": u["name"]})

    for up in targets:
        print("==", up["name"], up["mid"], flush=True)
        old = cache.get(str(up["mid"]))
        if old and len(old.get("videos", [])) >= 5:
            print("  cached", len(old["videos"]), "skip", flush=True)
            continue
        res = crawl(up)
        res["sign"] = up.get("sign", "")
        cache[str(up["mid"])] = res
        print("  own videos", len(res["videos"]), flush=True)
        time.sleep(2)

    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=1)
    for k, v in cache.items():
        print(k, v["name"], len(v["videos"]))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
