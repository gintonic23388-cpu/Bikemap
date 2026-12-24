# -*- coding: utf-8 -*-
"""为每个区县中心点抓 8 天「日」预报 + 空气质量，按批次缓存。

Open-Meteo 免费档限制：每分钟约 600 次调用（每个坐标算一次）。
所以用一个全局限速器（默认每分钟 8 个请求 = 480 个坐标）配合 4 个线程，
总时长可控（约 96 个请求 / 8 每分钟 = 12 分钟），又能避免 429 风暴。
已缓存且是当天的批次自动跳过。
"""
import collections, json, os, sys, threading, time, urllib.request, urllib.error, random
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "wx")
os.makedirs(CACHE, exist_ok=True)
BATCH = 60
WORKERS = 4
REQ_PER_MIN = 8          # 每请求 60 个坐标 -> 480 坐标/分钟，低于 600 上限
UA = {"User-Agent": "ride-map/0.1"}

DV = ("temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,"
      "precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,"
      "weather_code,uv_index_max")


class Limiter:
    """滑窗限速：任意 60 秒内最多发 max 个请求。"""
    def __init__(self, max_per_min):
        self.max = max_per_min
        self.times = collections.deque()
        self.lock = threading.Lock()

    def acquire(self):
        while True:
            with self.lock:
                now = time.time()
                while self.times and now - self.times[0] > 60:
                    self.times.popleft()
                if len(self.times) < self.max:
                    self.times.append(now)
                    return
                wait = self.times[0] + 60 - now
            time.sleep(max(0.5, wait) + random.random() * 0.5)


LIMITER = Limiter(REQ_PER_MIN)


def fresh(path):
    """缓存只有「今天下载的」才算有效，否则第二天会一直复用昨天的预报。"""
    try:
        bj = timezone(timedelta(hours=8))
        return datetime.fromtimestamp(os.path.getmtime(path), bj).date() == datetime.now(bj).date()
    except Exception:
        return False


def get(url, path, tries=6):
    if os.path.exists(path) and fresh(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            os.remove(path)
    for i in range(tries):
        LIMITER.acquire()
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read().decode("utf-8"))
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f)
            return data
        except urllib.error.HTTPError as e:
            wait = 20 + 10 * i if e.code == 429 else 2 * (i + 1)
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
    todo = []
    for idx, b in enumerate(batches):
        wp = os.path.join(CACHE, "wx_%03d.json" % idx)
        ap = os.path.join(CACHE, "aq_%03d.json" % idx)
        if os.path.exists(wp) and fresh(wp) and os.path.exists(ap) and fresh(ap):
            continue
        todo.append(idx)
    print("centers", len(centers), "batches", len(batches), "todo", len(todo), flush=True)

    def work(idx):
        b = batches[idx]
        lat = ",".join("%.4f" % c["lat"] for c in b)
        lon = ",".join("%.4f" % c["lon"] for c in b)
        u = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&daily=%s"
             "&forecast_days=8&wind_speed_unit=ms&timezone=Asia%%2FShanghai" % (lat, lon, DV))
        wp = os.path.join(CACHE, "wx_%03d.json" % idx)
        ap = os.path.join(CACHE, "aq_%03d.json" % idx)
        t0 = time.time()
        get(u, wp)
        get("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=%s&longitude=%s"
            "&hourly=pm2_5,european_aqi&forecast_days=7&timezone=Asia%%2FShanghai" % (lat, lon), ap)
        print("batch %d done in %.0fs" % (idx + 1, time.time() - t0), flush=True)

    t0 = time.time()
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        list(ex.map(work, todo))
    print("done, fetched", len(todo), "in", round(time.time() - t0), "s", flush=True)


if __name__ == "__main__":
    main()
