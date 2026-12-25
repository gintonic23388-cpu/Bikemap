# -*- coding: utf-8 -*-
"""Free Open-Meteo cloud cover: 2-degree overview grid, hourly, Beijing time."""
import json, os, sys, time, urllib.parse, urllib.request, tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BJ = timezone(timedelta(hours=8))
STEP = 2
# Center samples, approximately 200 km apart. Not a local-resolution cloud image.
LATS = list(range(16, 55, STEP))
LONS = list(range(72, 137, STEP))
POINTS = [(lat, lon) for lat in LATS for lon in LONS]
BATCH = 60
# 8 * 60 points/minute leaves headroom under the free 600-call/minute ceiling.
REQ_PER_MIN = 8

OUTPUT = ROOT / "data" / "ride-cloud.js"

def forecast_dates(today=None):
    today = today or datetime.now(BJ).date()
    return [(today + timedelta(days=i)).isoformat() for i in range(8)]

def min_hour_coverage(cover):
    if len(cover) != len(POINTS) or any(not isinstance(row, str) or len(row) != 192 or set(row) - set("0123456789A?") for row in cover):
        return 0
    return min(sum(row[h] != "?" for row in cover) for h in range(192))

def fresh_grid(path=OUTPUT, today=None):
    today = today or datetime.now(BJ).date()
    try:
        raw = path.read_text(encoding="utf-8").strip()
        if not raw.startswith("window.RIDE_CLOUD=") or not raw.endswith(";"):
            return False
        grid = json.loads(raw.split("=", 1)[1][:-1])
        generated = datetime.fromisoformat(grid["generated"])
        return (generated.tzinfo is not None and generated.astimezone(BJ).date() == today
                and grid["dates"] == forecast_dates(today)
                and grid["lats"] == LATS and grid["lons"] == LONS
                and grid["hours"] == 192 and grid["step"] == STEP
                and min_hour_coverage(grid["cover"]) >= len(POINTS) * 0.8)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False

def fetch_batch(batch, times):
    query = urllib.parse.urlencode({"latitude": ",".join(str(p[0]) for p in batch),
        "longitude": ",".join(str(p[1]) for p in batch), "hourly": "cloud_cover",
        "forecast_days": 8, "timezone": "Asia/Shanghai"})
    req = urllib.request.Request("https://api.open-meteo.com/v1/forecast?" + query,
                                 headers={"User-Agent": "Bikemap-cloud/1.202"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        rows = json.load(resp)
    if not isinstance(rows, list) or len(rows) != len(batch):
        raise ValueError("unexpected batch length")
    encoded = []
    for row in rows:
        h = row.get("hourly", {})
        bytime = dict(zip(h.get("time", []), h.get("cloud_cover", [])))
        encoded.append("".join("A" if isinstance(v,(int,float)) and 95<=v<=100 else str(round(v/10)) if isinstance(v,(int,float)) and 0<=v<95 else "?" for v in (bytime.get(t) for t in times)))
    return encoded

def build_clouds():
    dates = forecast_dates()
    times = [f"{d}T{h:02d}:00" for d in dates for h in range(24)]
    batches = [POINTS[i:i+BATCH] for i in range(0, len(POINTS), BATCH)]
    encoded = [["?" * len(times)] * len(batch) for batch in batches]
    failed = []
    limit_start = time.monotonic()
    requests = 0

    def load(n):
        nonlocal limit_start, requests
        if requests and requests % REQ_PER_MIN == 0:
            time.sleep(max(0, 61 - (time.monotonic() - limit_start)))
            limit_start = time.monotonic()
        requests += 1
        try:
            encoded[n] = fetch_batch(batches[n], times)
            print(f"cloud batch {n+1}: {len(batches[n])}", flush=True)
            return True
        except Exception as exc:
            print(f"cloud batch {n+1} unavailable: {exc}", flush=True)
            return False

    for n in range(len(batches)):
        if not load(n):
            failed.append(n)
    # A small retry allowance for transient errors; no unbounded calls.
    for n in failed[:2]:
        load(n)
    encoded = [row for batch in encoded for row in batch]
    if min_hour_coverage(encoded) < len(POINTS)*0.8:
        raise RuntimeError("Cloud forecast incomplete; keep prior dataset")
    if dates != forecast_dates():
        raise RuntimeError("Beijing date changed during cloud fetch; keep prior dataset")
    print(f"Cloud coverage: at least {min_hour_coverage(encoded)}/{len(POINTS)} points in every hour", flush=True)
    return {"generated":datetime.now(BJ).isoformat(timespec="minutes"),"dates":dates,"step":STEP,
            "lats":LATS,"lons":LONS,"hours":len(times),"cover":encoded}

def refresh(path=OUTPUT):
    payload = build_clouds()
    # Atomic replacement: interrupted or failed writes leave the last good grid intact.
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as fp:
            temp = Path(fp.name)
            fp.write("window.RIDE_CLOUD=" + json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + ";\n")
        os.replace(temp, path)
    finally:
        if temp is not None and temp.exists():
            temp.unlink()

if __name__ == "__main__":
    if sys.argv[1:] == ["--check-fresh"]:
        sys.exit(0 if fresh_grid() else 1)
    if sys.argv[1:]:
        sys.exit("Usage: fetch_clouds.py [--check-fresh]")
    refresh()
