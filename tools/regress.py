#!/usr/bin/env python3
"""One-command regression baseline for the staged host.

Runs a deterministic synthetic frame through the real host (open -> fixed grain
seed -> full render) twice and checks the 16-bit RGBA payload hashes. Any
change that claims to be schedule/cache/resolution-only must keep this hash
equal; a pixel change is then a deliberate decision, recorded in
docs/REGRESSION.md.

Cross-platform:
  python tools/regress.py --host build/host-linux-x64/spektralab-host \
      --resources build/host-linux-x64/engine --expect <hash>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import struct
import subprocess
import sys
import tempfile
import threading
import zlib


def fnv1a64(data: bytes) -> str:
    h = 0xCBF29CE484222325
    for b in data:
        h ^= b
        h = (h * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    return f"{h:016x}"


def write_png(path: str, w: int, h: int) -> None:
    rows = b""
    for y in range(h):
        rows += b"\x00" + bytes(
            v for x in range(w) for v in (int(255 * x / (w - 1)), int(255 * y / (h - 1)), 128)
        )

    def chunk(t: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    data = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(data)


class Host:
    def __init__(self, cmd: list[str]):
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.next_id = 1
        self.stderr: list[str] = []
        threading.Thread(target=self._drain, daemon=True).start()

    def _drain(self) -> None:
        assert self.p.stderr is not None
        for line in self.p.stderr:
            self.stderr.append(line.decode("utf-8", "replace").rstrip())

    def call(self, method: str, params: dict | None = None, payload: bytes = b""):
        rid = self.next_id
        self.next_id += 1
        head = json.dumps({"id": rid, "method": method, "params": params or {}}).encode()
        assert self.p.stdin is not None and self.p.stdout is not None
        self.p.stdin.write(struct.pack("<II", len(head), len(payload)) + head + payload)
        self.p.stdin.flush()
        while True:
            pre = self.p.stdout.read(8)
            if len(pre) < 8:
                raise RuntimeError("host closed stdout; stderr tail:\n" + "\n".join(self.stderr[-20:]))
            hn, pn = struct.unpack("<II", pre)
            header = json.loads(self.p.stdout.read(hn))
            body = self.p.stdout.read(pn) if pn else b""
            if "event" in header:
                continue
            if header.get("id") == rid:
                if not header.get("ok"):
                    raise RuntimeError(f"{method}: {header.get('error')}")
                return header.get("result", {}), body

    def close(self) -> None:
        try:
            self.call("shutdown")
        except Exception:
            pass
        try:
            self.p.wait(timeout=5)
        except Exception:
            self.p.kill()


def run(host: Host, fixture: str) -> tuple[str, list[int]]:
    result, _ = host.call("open", {"path": fixture})
    sid = result["session"]
    try:
        # A fixed seed makes the grain realization reproducible. The print
        # glare field has its own fresh draw per render (not seedable today), so
        # turn it off for a deterministic baseline.
        host.call("set_params", {"session": sid, "delta": {"grain_seed": 12345, "glare_active": False}})
        hashes = []
        payload = b""
        for _ in range(2):
            _, payload = host.call("render", {"session": sid, "tier": "full", "format": "rgba16"})
            hashes.append(fnv1a64(payload))
        if hashes[0] != hashes[1]:
            raise RuntimeError(f"repeat render differs ({hashes[0]} vs {hashes[1]}); grain_seed is not deterministic")
        values = struct.unpack("<" + "H" * (len(payload) // 2), payload)
        channels = []
        n = len(values) // 4
        for c in range(3):
            total = sum(values[i * 4 + c] for i in range(n))
            channels.append(round(65535.0 * total / max(1, n * 65535)))
        return hashes[0], channels
    finally:
        try:
            host.call("close", {"session": sid})
        except Exception:
            pass


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", required=True)
    ap.add_argument("--resources")
    ap.add_argument("--expect", help="expected 16-char FNV-1a 64-bit hash")
    ap.add_argument("--fixture", help="optional PNG fixture (default: generated 96x64 synthetic ramp)")
    ap.add_argument("--wrapper", help="optional launcher before the host (e.g. wine)")
    a = ap.parse_args()

    cmd = ([a.wrapper] if a.wrapper else []) + [a.host]
    if a.resources:
        cmd += ["--resources", a.resources]
    if a.fixture:
        fixture = os.path.abspath(a.fixture)
        tmp = None
    else:
        tmp = tempfile.TemporaryDirectory(prefix="bromoil-regress-")
        fixture = os.path.join(tmp.name, "ramp.png")
        write_png(fixture, 96, 64)

    host = Host(cmd)
    try:
        h, means = run(host, fixture)
    finally:
        host.close()
        if tmp:
            tmp.cleanup()

    print(f"regress: hash {h}  mean {means[0]}/{means[1]}/{means[2]}")
    if a.expect:
        want = a.expect.strip().lower()
        if want != h:
            print(f"FAIL: expected {want}, got {h}", file=sys.stderr)
            return 1
        print("ok: baseline matches")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
