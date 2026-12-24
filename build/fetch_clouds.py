# -*- coding: utf-8 -*-
"""Free Open-Meteo cloud cover: 2-degree overview grid, hourly, Beijing time."""
import json, os, sys, time, urllib.parse, urllib.request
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

def build_clouds():
    dates = [(datetime.now(BJ).date()+timedelta(days=i)).isoformat() for i in range(8)]
    times = [f"{d}T{h:02d}:00" for d in dates for h in range(24)]
    encoded = []
    limit_start = time.monotonic()
    for idx in range(0, len(POINTS), BATCH):
        n = idx // BATCH
        if n and n % REQ_PER_MIN == 0:
            time.sleep(max(0, 61-(time.monotonic()-limit_start)))
            limit_start = time.monotonic()
        batch = POINTS[idx:idx+BATCH]
        query = urllib.parse.urlencode({"latitude": ",".join(str(p[0]) for p in batch),
            "longitude": ",".join(str(p[1]) for p in batch), "hourly": "cloud_cover",
            "forecast_days": 8, "timezone": "Asia/Shanghai"})
        try:
            req = urllib.request.Request("https://api.open-meteo.com/v1/forecast?"+query, headers={"User-Agent":"Bikemap-cloud/1.2"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                rows = json.load(resp)
            if not isinstance(rows, list) or len(rows) != len(batch):
                raise ValueError("unexpected batch length")
            for r in rows:
                h = r.get("hourly", {})
                bytime = dict(zip(h.get("time", []), h.get("cloud_cover", [])))
                encoded.append("".join("A" if isinstance(v,(int,float)) and v>=95 else str(round(v/10)) if isinstance(v,(int,float)) and 0<=v<95 else "?" for v in (bytime.get(t) for t in times)))
            print(f"cloud batch {n+1}: {len(batch)}", flush=True)
        except Exception as exc:
            print(f"cloud batch {n+1} unavailable: {exc}", flush=True)
            encoded.extend(["?"*len(times)]*len(batch))
    if len(encoded)!=len(POINTS) or sum(any(c!="?" for c in s) for s in encoded)<len(POINTS)*0.8:
        raise RuntimeError("Cloud forecast incomplete; keep prior dataset")
    return {"generated":datetime.now(BJ).isoformat(timespec="minutes"),"dates":dates,"step":STEP,
            "lats":LATS,"lons":LONS,"hours":len(times),"cover":encoded}

if __name__=="__main__":
    payload=build_clouds()
    (ROOT/"data"/"ride-cloud.js").write_text("window.RIDE_CLOUD="+json.dumps(payload,separators=(",",":"),ensure_ascii=False)+";\n",encoding="utf-8")
