#!/usr/bin/env python3
"""Timeboxed host memory/perf probe (docs/ENGINE-MEMORY.md).

Opens an image, renders live and full with fixed grain/glare, records host
timings and spk_memory_report, then repeats with the striped executor when the
schema accepts the flag. Prints numbers; it does not assert thresholds.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "engine", "tests"))
import host_smoke as hs  # noqa: E402


def short_mem(m: dict) -> dict:
    keys = [k for k in m if any(x in k.lower() for x in ("peak", "high", "pool", "live", "total", "trim", "rss", "plane", "buffer"))]
    return {k: m[k] for k in keys}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", required=True)
    ap.add_argument("--resources", required=True)
    ap.add_argument("--image", default=os.path.join(ROOT, "samples", "DSC_2328.NEF"))
    a = ap.parse_args()
    data = open(a.image, "rb").read()
    print("input", a.image, "bytes", len(data), "sha256", hashlib.sha256(data).hexdigest())
    host = hs.Host([a.host, "--resources", a.resources])
    try:
        hello, _ = host.call("hello")
        print("backend", json.dumps(hello["result"]["backend"]))
        h, _ = host.call("params_schema")
        names = {f["name"] for f in h["result"]["fields"]}
        print("striped_field", "striped" in names, "strip_rows_field", "strip_rows" in names)
        r, _ = host.call("open", {"path": a.image})
        sid = r["result"]["session"]
        print("open", json.dumps({k: r["result"].get(k) for k in ("width", "height", "source_width", "source_height", "timings_ms", "half_size")}))
        print("mem_open", json.dumps(host.call("memory_report")[0]["result"]))
        for mode, delta in (("default", {"grain_seed": 12345, "glare_active": False}),
                            ("striped", {"striped": True, "grain_seed": 12345, "glare_active": False})):
            if mode == "striped" and "striped" not in names:
                print("striped: not in schema, skipped")
                continue
            hr, _ = host.call("set_params", {"session": sid, "delta": delta})
            if not hr["ok"]:
                print(mode, "set_params failed", hr.get("error"))
                continue
            for tier in ("live", "full"):
                t0 = time.perf_counter()
                rr, payload = host.call("render", {"session": sid, "tier": tier, "format": "rgba16"})
                dt = time.perf_counter() - t0
                if not rr["ok"]:
                    print(mode, tier, "FAILED", rr.get("error"))
                    continue
                im = rr["result"].get("image", {})
                print(mode, tier, f"{dt:.3f}s", "host", rr["result"].get("timings_ms"),
                      "size", f'{im.get("width")}x{im.get("height")}', "payload", len(payload))
                print(mode, tier, "mem", json.dumps(host.call("memory_report")[0]["result"]))
        host.call("close", {"session": sid})
    finally:
        try:
            host.call("shutdown")
        except Exception:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
