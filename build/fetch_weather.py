# -*- coding: utf-8 -*-
"""为每个区县中心点抓 8 天「日」预报 + 空气质量，按批次缓存。

Open-Meteo 免费档有每分钟调用上限（每个坐标算一次），所以这里限速串行：
每批 60 个点，批间隔约 8 秒，约 450 点/分钟。已缓存的批次自动跳过。
"""
import json, os, sys, time, urllib.request, urllib.error, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "wx")
os.makedirs(CACHE, exist_ok=True)
BATCH = 60
GAP = 8.0          # 每批之间的最小间隔（秒）
UA = {"User-Agent": "ride-map/0.1"}

DV = ("temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,"
      "precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,"
      "weather_code,uv_index_max")


def fresh(path):
    """缓存只有「今天下载的」才算有效，否则第二天会一直复用昨天的预报。"""
    try:
        return time.strftime("%Y-%m-%d", time.localtime(os.path.getmtime(path))) == time.strftime("%Y-%m-%d")
    except Exception:
        return False


def get(url, path, tries=8):
    if os.path.exists(path) and fresh(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            os.remove(path)
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read().decode("utf-8"))
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f)
            return data
        except urllib.error.HTTPError as e:
            wait = 45 if e.code == 429 else 3 * (i + 1)
            print("   %s %s -> wait %ds" % (os.path.basename(path), e.code, wait), flush=True)
            time.sleep(wait)
        except Exception as e:
            print("   retry %s %s" % (os.path.basename(path), type(e).__name__), flush=True)
            time.sleep(2 * (i + 1))
    print("   FAIL", os.path.basename(path), flush=True)
    return None


def main():
    centers = json.load(open(os.path.join(ROOT, "build", "centers.json"), encoding="utf-8"))
    batches = [centers[i:i + BATCH] for i in range(0, len(centers), BATCH)]
    print("centers", len(centers), "batches", len(batches), flush=True)

    todo = 0
    for idx, b in enumerate(batches):
        wp = os.path.join(CACHE, "wx_%03d.json" % idx)
        ap = os.path.join(CACHE, "aq_%03d.json" % idx)
        if os.path.exists(wp) and fresh(wp) and os.path.exists(ap) and fresh(ap):
            continue
        todo += 1
        t0 = time.time()
        lat = ",".join("%.4f" % c["lat"] for c in b)
        lon = ",".join("%.4f" % c["lon"] for c in b)
        u = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&daily=%s"
             "&forecast_days=8&wind_speed_unit=ms&timezone=Asia%%2FShanghai" % (lat, lon, DV))
        get(u, wp)
        get("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=%s&longitude=%s"
            "&hourly=pm2_5,european_aqi&forecast_days=7&timezone=Asia%%2FShanghai" % (lat, lon), ap)
        dt = time.time() - t0
        print("batch %d/%d  %.0fs  (todo left %d)" % (idx + 1, len(batches), dt, todo), flush=True)
        if dt < GAP:
            time.sleep(GAP - dt)
    print("done, fetched", todo, flush=True)


if __name__ == "__main__":
    main()
