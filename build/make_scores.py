# -*- coding: utf-8 -*-
"""日预报 + AQI -> 骑游适宜度，输出前端紧凑数据。"""
import json, os, math
from datetime import date, datetime, timezone, timedelta
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "wx")
DATA = os.path.join(ROOT, "data")
BATCH = 60

THUNDER = {95, 96, 99}
HEAVY_RAIN = {65, 67, 82}
SNOW = {71, 73, 75, 77, 85, 86}
FOG = {45, 48}
WD = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]


def clamp(v, lo=0.0, hi=100.0):
    return max(lo, min(hi, v))


def comfort(tapp, tmax):
    ideal = 19.0
    s = 8.0 if tapp < ideal else 6.5
    c = 100 * math.exp(-0.5 * ((tapp - ideal) / s) ** 2)
    if tmax > 30:
        c *= max(0.2, 1 - (tmax - 30) * 0.09)
    if tmax < 6:
        c *= max(0.2, 1 - (6 - tmax) * 0.07)
    return clamp(c)


def wind_s(gust, wind):
    return clamp(100 - max(0, gust - 8) * 11 - max(0, wind - 5) * 7)


def rain_s(precip, prob):
    return clamp(100 - min(100, precip * 26) - max(0, prob - 40) * 0.7)


def air_s(aqi):
    if aqi is None:
        return 72.0
    return clamp(120 - aqi * 1.1)


def other_s(uv, code):
    o = 100.0
    if uv and uv > 7:
        o -= (uv - 7) * 12
    if code in FOG:
        o -= 35
    return clamp(o)


def day_row(d, i, aqi):
    def g(k):
        vals = d.get(k, [])
        v = vals[i] if i < len(vals) else None
        return v if isinstance(v, (int, float)) and math.isfinite(v) else None

    tmax, tmin = g("temperature_2m_max"), g("temperature_2m_min")
    if tmax is None or tmin is None:
        return None
    ahi, alo = g("apparent_temperature_max"), g("apparent_temperature_min")
    tapp = 0.65 * (ahi if ahi is not None else tmax) + 0.35 * (alo if alo is not None else tmin)
    p = g("precipitation_sum")
    pr = g("precipitation_probability_max")
    w = g("wind_speed_10m_max")
    gu = g("wind_gusts_10m_max")
    code = g("weather_code")
    if any(v is None for v in (p, pr, w, gu, code)):
        return None
    uv = g("uv_index_max") or 0

    c_s = comfort(tapp, tmax)
    w_s = wind_s(gu, w)
    r_s = rain_s(p, pr)
    a_s = air_s(aqi)
    o_s = other_s(uv, code)
    score = 0.40 * c_s + 0.25 * r_s + 0.20 * w_s + 0.09 * a_s + 0.06 * o_s
    # 体感是骑游第一决定因素：不舒适时整体打折，避免「冷但无风无雨」被算成好天气
    if c_s < 32:
        score *= 0.42 + 0.58 * (c_s / 32.0)
    if r_s < 45:
        score *= 0.45 + 0.55 * (r_s / 45.0)

    if code in THUNDER or code in HEAVY_RAIN or code in SNOW:
        score = 0.0
    if p >= 8 or gu >= 17.2:
        score = 0.0
    if tmax <= -2 or tmax >= 37:
        score = 0.0

    return [round(score), round(tmax, 1), round(tmin, 1), round(tapp, 1),
            round(gu, 1), round(w, 1), round(p, 1), round(pr),
            (round(aqi) if aqi is not None else -1),
            round(c_s), round(w_s), round(r_s), round(a_s), round(o_s), code]


def main():
    centers = json.load(open(os.path.join(ROOT, "build", "centers.json"), encoding="utf-8"))
    try:
        RB = json.load(open(os.path.join(ROOT, "build", "routes_matched.json"), encoding="utf-8"))["bonus"]
    except Exception:
        RB = {}
    out = {}
    today = datetime.now(timezone(timedelta(hours=8))).date()
    dates = [(today + timedelta(days=i)).isoformat() for i in range(8)]
    nbatch = (len(centers) + BATCH - 1) // BATCH
    for bi in range(nbatch):
        wp = os.path.join(CACHE, "wx_%03d.json" % bi)
        if not os.path.exists(wp):
            print("missing", wp, flush=True)
            continue
        wx = json.load(open(wp, encoding="utf-8"))
        wxs = wx if isinstance(wx, list) else [wx]
        aq = None
        ap = os.path.join(CACHE, "aq_%03d.json" % bi)
        if os.path.exists(ap):
            try:
                aq = json.load(open(ap, encoding="utf-8"))
            except Exception:
                aq = None
        aqs = (aq if isinstance(aq, list) else [aq]) if aq else []
        for i, c in enumerate(centers[bi * BATCH:(bi + 1) * BATCH]):
            if i >= len(wxs):
                break
            d = wxs[i].get("daily")
            if not d:
                continue
            day_index = {v: j for j, v in enumerate(d.get("time", []))}
            a = aqs[i] if i < len(aqs) else None
            aq_by_date = {}
            if a and a.get("hourly"):
                hourly = a["hourly"]
                for ts, v in zip(hourly.get("time", []), hourly.get("european_aqi", [])):
                    if isinstance(v, (int, float)) and math.isfinite(v) and 9 <= int(ts[11:13]) < 18:
                        aq_by_date.setdefault(ts[:10], []).append(v)
            rows = []
            bonus = RB.get(c["adcode"], 0)
            for ds in dates:
                aq_values = aq_by_date.get(ds, [])
                aq_value = sum(aq_values) / len(aq_values) if aq_values else None
                r = day_row(d, day_index[ds], aq_value) if ds in day_index else None
                if not r:
                    r = [-1, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0]
                wx_score = r[0]
                # 保留原始统计用的综合分字段，增加独立天气分。
                if bonus and r[0] > 0:
                    r[0] = min(100, r[0] + bonus)
                r.extend([bonus, wx_score])
                rows.append(r)
            out[c["adcode"]] = rows

    if not out or not any(row[16] >= 0 for rows in out.values() for row in rows):
        raise RuntimeError("未获得有效日预报，保留线上已有数据")
    days_meta = []
    for ds in dates[:8]:
        y, m, dd = map(int, ds.split("-"))
        wd = date(y, m, dd).weekday()
        days_meta.append({"date": ds, "wd": wd, "label": WD[wd]})

    bands = [(80, "极佳"), (68, "很好"), (55, "一般"), (40, "较差"), (0, "不宜")]
    summary = []
    for i in range(len(days_meta)):
        cnt = {b[1]: 0 for b in bands}
        for v in out.values():
            s = v[i][0]
            for th, nm in bands:
                if s >= th:
                    cnt[nm] += 1
                    break
        summary.append(cnt)

    now = datetime.now(timezone(timedelta(hours=8)))
    payload = {"generated": now.strftime("%m/%d %H:%M"), "generated_date": now.date().isoformat(), "days": days_meta, "summary": summary, "data": out}
    # Cloud layer is independent: if the free API is unavailable, retain existing
    # cloud forecast (with its original timestamp) rather than blocking daily weather.
    p = os.path.join(DATA, "ride-scores.js")
    try:
        from fetch_clouds import build_clouds
        # Weather and cloud data use the same free provider's rolling quota.
        import time
        time.sleep(65)
        payload["cloud"] = build_clouds()
    except Exception as exc:
        print("cloud forecast unavailable:", exc, flush=True)
        try:
            old = json.loads(open(p, encoding="utf-8").read().split("=", 1)[1].rstrip().rstrip(";"))
            if old.get("cloud"):
                payload["cloud"] = old["cloud"]
        except Exception:
            pass
    with open(p, "w", encoding="utf-8") as f:
        f.write("window.RIDE_SCORES=")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    try:
        import make_count
        make_count.update(days_meta, out)
    except Exception as e:
        print("count update failed:", e, flush=True)
    print("counties", len(out), "days", len(days_meta), "size_MB", round(os.path.getsize(p) / 1048576, 2))
    print("days:", [x["date"] + x["label"] for x in days_meta])
    print("summary:", summary)


if __name__ == "__main__":
    main()
