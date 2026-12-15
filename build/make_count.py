# -*- coding: utf-8 -*-
"""维护「100 分次数」：自 2026-12-15 起，某区县当日最终分数达到 100，记一次（每天最多一次）。
写入 data/ride-count.js，结构：
  window.RIDE_COUNT = { since, updated, dates: {date: [adcode...]}, counts: {adcode: n} }
同一天重跑会覆盖当天名单，不会重复计数。
"""
import json, os
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
SINCE = "2026-12-15"
BJ = timezone(timedelta(hours=8))


def now_bj():
    return datetime.now(BJ)


def load():
    p = os.path.join(DATA, "ride-count.js")
    if os.path.exists(p):
        try:
            raw = open(p, encoding="utf-8").read()
            return json.loads(raw.split("=", 1)[1].rstrip().rstrip(";"))
        except Exception:
            pass
    return {"since": SINCE, "updated": "", "dates": {}, "counts": {}}


def update(days_meta, out):
    st = load()
    st.setdefault("since", SINCE)
    st.setdefault("dates", {})
    today = now_bj().strftime("%Y-%m-%d")
    dates = st["dates"]
    for d in list(dates.keys()):
        if d > today:
            del dates[d]
    for i, dm in enumerate(days_meta[:8]):
        d = dm["date"]
        if d < st["since"] or d > today:
            continue
        lst = sorted(ac for ac, rows in out.items()
                     if not ac.endswith("0000") and rows and len(rows) > i and rows[i][0] == 100)
        dates[d] = lst
    counts = {}
    for d, lst in dates.items():
        for ac in lst:
            counts[ac] = counts.get(ac, 0) + 1
    st["counts"] = counts
    st["updated"] = now_bj().strftime("%m/%d %H:%M")
    with open(os.path.join(DATA, "ride-count.js"), "w", encoding="utf-8") as f:
        f.write("window.RIDE_COUNT=")
        json.dump(st, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print("count updated:", len(counts), "counties, since", st["since"], "| dates", sorted(dates.keys()))
    return st
