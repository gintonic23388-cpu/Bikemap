"""Offline regression checks for the independent cloud refresh."""
import json
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import fetch_clouds as clouds

TODAY = date(2026, 12, 25)


def grid(today=TODAY, rows=None):
    return dict(generated=f"{today}T06:00+08:00", dates=clouds.forecast_dates(today),
                hours=192, step=clouds.STEP, lats=clouds.LATS, lons=clouds.LONS,
                cover=rows if rows is not None else ["5" * 192] * len(clouds.POINTS))


class CloudRefreshTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "ride-cloud.js"

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, payload):
        self.path.write_text("window.RIDE_CLOUD=" + json.dumps(payload) + ";\n", encoding="utf-8")

    def test_calendar_boundary_and_freshness(self):
        self.assertFalse(clouds.fresh_grid(self.path, TODAY))
        self.write(grid(TODAY - timedelta(days=1)))
        self.assertFalse(clouds.fresh_grid(self.path, TODAY))
        self.write(grid())
        self.assertTrue(clouds.fresh_grid(self.path, TODAY))
        self.assertEqual(clouds.forecast_dates(TODAY)[-1], "2027-01-01")

    def test_last_day_empty_and_invalid_encoding(self):
        self.write(grid(rows=["5" * 168 + "?" * 24] * len(clouds.POINTS)))
        self.assertFalse(clouds.fresh_grid(self.path, TODAY))
        self.write(grid(rows=["5" * 191 + "X"] * len(clouds.POINTS)))
        self.assertFalse(clouds.fresh_grid(self.path, TODAY))

    def test_hourly_coverage_threshold(self):
        n = len(clouds.POINTS)
        self.write(grid(rows=["5" * 192] * (n * 4 // 5) + ["?" * 192] * (n // 5)))
        self.assertTrue(clouds.fresh_grid(self.path, TODAY))
        self.write(grid(rows=["5" * 192] * (n*4//5-1) + ["?"*192]*(n//5+1)))
        self.assertFalse(clouds.fresh_grid(self.path, TODAY))

    def test_transient_batch_retry_without_duplicate_full_fetch(self):
        calls = []
        def load(batch, times):
            calls.append(batch[0])
            if len(calls) == 1:
                raise OSError("transient error")
            return ["5" * len(times)] * len(batch)
        with patch.object(clouds, "forecast_dates", return_value=clouds.forecast_dates(TODAY)), patch.object(clouds, "fetch_batch", side_effect=load), patch.object(clouds.time, "sleep"):
            result = clouds.build_clouds()
        self.assertEqual(len(calls), 12)
        self.assertEqual(calls[0], calls[-1])
        self.assertEqual(clouds.min_hour_coverage(result["cover"]), 660)

    def test_failed_fetch_preserves_previous_bytes(self):
        self.write(grid(TODAY - timedelta(days=1)))
        old = self.path.read_bytes()
        with patch.object(clouds, "build_clouds", side_effect=RuntimeError("API unavailable")):
            with self.assertRaises(RuntimeError):
                clouds.refresh(self.path)
        self.assertEqual(old, self.path.read_bytes())
        with patch.object(clouds, "build_clouds", return_value=grid()):
            clouds.refresh(self.path)
        self.assertTrue(clouds.fresh_grid(self.path, TODAY))


if __name__ == "__main__":
    unittest.main()
