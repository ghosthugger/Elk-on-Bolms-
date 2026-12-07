"""Lantmäteriet open data for the game area, via Lantmäteriet's STAC download services.

Runs in GitHub Actions with the repository secrets LM_USER / LM_PASS (your Geotorget login).
The login is only sent to api.lantmateriet.se and is never printed or written to disk.

  python tools/fetch_lantmateriet.py probe     # list collections near Bolmsö and test a real download per product
  python tools/fetch_lantmateriet.py download  # (next step) download and clip the data for the game area

Data: (c) Lantmäteriet. See assets/lm/PROBE.md for what this account can reach.
"""
import json, os, sys, time
import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "lm")
AUTH = (os.environ.get("LM_USER", ""), os.environ.get("LM_PASS", ""))
UA = {"User-Agent": "ElkOnBolmso/1.0 (github.com/ghosthugger/Elk-on-Bolms-)"}
# Game area around Bollstad Hjärtstorp 2 (WGS84): about 4 x 4.4 km, covering the Min karta screenshot with margin
BBOX = [13.685, 56.935, 13.750, 56.975]
SERVICES = ["stac-hojd", "stac-vektor", "stac-bild", "stac-karta", "stac-ortofoto", "stac-ortnamn", "stac-topografi"]
BASE = "https://api.lantmateriet.se/{}/v1"

lines = []


def say(s=""):
    print(s, flush=True)
    lines.append(s)


def get(url, auth=False, **kw):
    return requests.get(url, headers=UA, auth=AUTH if auth else None, timeout=60, **kw)


def probe():
    say("# Lantmäteriet access probe")
    say("")
    say(f"Login provided: {'yes' if AUTH[0] and AUTH[1] else 'NO (LM_USER / LM_PASS secrets missing)'}")
    say(f"Area (WGS84 lon/lat): {BBOX}")
    say("")
    summary = []
    for svc in SERVICES:
        root = BASE.format(svc)
        say(f"## {svc}")
        try:
            r = get(root + "/collections")
            if r.status_code == 401 or r.status_code == 403:
                r = get(root + "/collections", auth=True)
            if r.status_code != 200:
                say(f"- collections: HTTP {r.status_code}")
                say("")
                continue
            cols = r.json().get("collections", [])
        except Exception as e:
            say(f"- not reachable: {type(e).__name__}")
            say("")
            continue
        say(f"- {len(cols)} collections")
        for c in cols:
            cid = c.get("id")
            title = c.get("title", "")
            item = None
            try:
                sr = get(f"{root}/search", auth=True, params={"collections": cid, "bbox": ",".join(map(str, BBOX)), "limit": 50})
                if sr.status_code != 200:
                    sr = get(f"{root}/collections/{cid}/items", auth=True, params={"bbox": ",".join(map(str, BBOX)), "limit": 50})
                feats = sr.json().get("features", []) if sr.status_code == 200 else []
                n = len(feats)
                item = feats[0] if feats else None
            except Exception as e:
                n = f"search failed ({type(e).__name__})"
            status = "no items here"
            asset_info = ""
            if item:
                assets = item.get("assets", {})
                # Test the smallest-looking data asset with a ranged request, so the probe stays quick
                keys = [k for k in assets if not k.lower().startswith(("thumb", "overview", "metadata"))] or list(assets)
                if keys:
                    a = assets[keys[0]]
                    href = a.get("href", "")
                    try:
                        dr = requests.get(href, headers={**UA, "Range": "bytes=0-1023"}, auth=AUTH, timeout=60, stream=True)
                        code = dr.status_code
                        dr.close()
                    except Exception as e:
                        code = type(e).__name__
                    ok = code in (200, 206)
                    status = "ACCESS OK" if ok else f"NO ACCESS (HTTP {code})"
                    asset_info = f" · asset `{keys[0]}` {a.get('type', '')} · item `{item.get('id')}`"
                    summary.append((svc, cid, title, ok, code))
            say(f"- `{cid}` {title}: {n} items in area · {status}{asset_info}")
        say("")
    say("## Summary")
    for svc, cid, title, ok, code in summary:
        say(f"- {'OK ' if ok else 'NO '} {svc}/{cid} ({title})" + ("" if ok else f" HTTP {code}"))
    os.makedirs(OUT, exist_ok=True)
    open(os.path.join(OUT, "PROBE.md"), "w").write("\n".join(lines) + "\n")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "probe"
    if mode == "probe":
        probe()
    else:
        print("download mode comes next")
