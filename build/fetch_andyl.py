# -*- coding: utf-8 -*-
"""抓 -AndyL- 个人站(WordPress)的骑行路线文章：标题=『AndyL骑行线路推荐EPxx – 城市·路线』"""
import json, os, re, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "andyl.json")
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"}


def get(url):
    return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=40).read())


def main():
    posts = []
    for page in (1, 2, 3):
        u = ("https://www.andyl.com.cn/index.php?rest_route=/wp/v2/posts&per_page=100&page=%d"
             "&_fields=title,link,date" % page)
        try:
            d = get(u)
        except Exception as e:
            print("page", page, "stop", type(e).__name__)
            break
        if not d:
            break
        posts += d
        print("page", page, len(d))
    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump(posts, f, ensure_ascii=False)
    print("total posts", len(posts))
    for p in posts[:5]:
        print("  ", p["title"]["rendered"])


if __name__ == "__main__":
    main()
