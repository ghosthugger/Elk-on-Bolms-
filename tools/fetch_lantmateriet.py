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


# ---------------- download + process ----------------
PIN = (56.95284, 13.71612)  # Bollstad Hjärtstorp 2 = game origin
DL = os.path.join(ROOT, ".lm_cache")


def items(svc, col):
    r = get(f"{BASE.format(svc)}/search", auth=True, params={"collections": col, "bbox": ",".join(map(str, BBOX)), "limit": 100})
    r.raise_for_status()
    return r.json().get("features", [])


def fetch_file(href, name):
    os.makedirs(DL, exist_ok=True)
    path = os.path.join(DL, name)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    with requests.get(href, headers=UA, auth=AUTH, timeout=600, stream=True) as r:
        r.raise_for_status()
        with open(path, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
    say(f"- downloaded {name}: {os.path.getsize(path) / 1e6:.1f} MB")
    return path


def area_3006():
    from pyproj import Transformer
    t = Transformer.from_crs("EPSG:4326", "EPSG:3006", always_xy=True)
    xs, ys = zip(*[t.transform(BBOX[0], BBOX[1]), t.transform(BBOX[2], BBOX[1]), t.transform(BBOX[0], BBOX[3]), t.transform(BBOX[2], BBOX[3])])
    pe, pn = t.transform(PIN[1], PIN[0])
    return (min(xs), min(ys), max(xs), max(ys)), (pe, pn)


def dl_dtm(meta):
    import numpy as np
    import rasterio
    from rasterio.merge import merge
    from PIL import Image
    (x0, y0, x1, y1), _ = area_3006()
    paths = []
    for it in items("stac-hojd", "dtm-cog"):
        paths.append(fetch_file(it["assets"]["data"]["href"], "dtm_" + it["id"] + ".tif"))
    srcs = [rasterio.open(p) for p in paths]
    res = 2.0
    arr, tr = merge(srcs, bounds=(x0, y0, x1, y1), res=res, nodata=-9999)
    a = arr[0].astype("float32")
    valid = a > -1000
    lo = float(a[valid].min()) if valid.any() else 0.0
    q = np.where(valid, np.round((a - lo) * 100), 65535).clip(0, 65535).astype("uint16")  # centimetres above `lo`
    Image.fromarray(q).save(os.path.join(OUT, "dtm_2m.png"), optimize=True)
    meta["dtm"] = {"file": "assets/lm/dtm_2m.png", "crs": "EPSG:3006", "res_m": res, "west": tr.c, "north": tr.f,
                   "width": int(a.shape[1]), "height": int(a.shape[0]), "base_m": lo, "units": "cm above base_m, 65535 = no data",
                   "min_m": lo, "max_m": float(a[valid].max()) if valid.any() else lo}
    say(f"- dtm: {a.shape[1]}x{a.shape[0]} at {res} m, {meta['dtm']['min_m']:.1f}-{meta['dtm']['max_m']:.1f} m above sea level")


def dl_vector(col, out_name, meta, keep_layers=None):
    import zipfile
    import geopandas as gpd
    import pyogrio
    (x0, y0, x1, y1), _ = area_3006()
    parts = []
    for it in items("stac-vektor", col):
        z = fetch_file(it["assets"]["data"]["href"], f"{col}_{it['id']}.zip")
        d = z[:-4]
        if not os.path.isdir(d):
            zipfile.ZipFile(z).extractall(d)
        for dirpath, _, files in os.walk(d):
            for fn in files:
                if not fn.lower().endswith((".gpkg", ".shp", ".geojson")):
                    continue
                fp = os.path.join(dirpath, fn)
                for layer, _gt in pyogrio.list_layers(fp):
                    if keep_layers and not any(k in layer.lower() for k in keep_layers):
                        continue
                    try:
                        info = pyogrio.read_info(fp, layer=layer)
                        crs = info.get("crs") or "EPSG:3006"
                        if "3006" in str(crs):
                            bb = (x0, y0, x1, y1)
                        else:
                            bb = tuple(BBOX)
                        g = gpd.read_file(fp, layer=layer, bbox=bb, engine="pyogrio")
                        if g.empty:
                            continue
                        g = g.to_crs("EPSG:3006")
                        g = g.clip((x0, y0, x1, y1))
                        if g.empty:
                            continue
                        g["layer"] = layer
                        parts.append(g)
                        say(f"  - {col}/{layer}: {len(g)} features")
                    except Exception as e:
                        say(f"  - {col}/{layer}: failed {type(e).__name__}: {e}")
    if not parts:
        say(f"- {col}: nothing in area")
        return
    import pandas as pd
    g = gpd.GeoDataFrame(pd.concat(parts, ignore_index=True), crs="EPSG:3006")
    for c in g.columns:
        if c != "geometry" and str(g[c].dtype).startswith(("datetime", "object")):
            g[c] = g[c].astype(str)
    path = os.path.join(OUT, out_name)
    g.to_file(path, driver="GeoJSON", engine="pyogrio", COORDINATE_PRECISION=2)
    meta[col] = {"file": "assets/lm/" + out_name, "crs": "EPSG:3006", "features": int(len(g)),
                 "layers": sorted(set(g["layer"])), "columns": [c for c in g.columns if c != "geometry"]}
    say(f"- {col}: {len(g)} features -> {out_name} ({os.path.getsize(path) / 1e6:.1f} MB)")


def download():
    os.makedirs(OUT, exist_ok=True)
    say("")
    say("# Download")
    (x0, y0, x1, y1), (pe, pn) = area_3006()
    meta = {"source": "(c) Lantmäteriet", "area_wgs84": BBOX, "area_3006": [x0, y0, x1, y1],
            "pin": {"lat": PIN[0], "lon": PIN[1], "e3006": pe, "n3006": pn},
            "game_axes": "game x = E - pin.e3006, game z = -(N - pin.n3006)"}
    for name, fn in [("dtm", lambda: dl_dtm(meta)),
                     ("marktacke", lambda: dl_vector("marktacke", "marktacke.geojson", meta)),
                     ("ortnamn", lambda: dl_vector("ortnamn", "ortnamn.geojson", meta)),
                     ("byggnader", lambda: dl_vector("byggnader", "byggnader.geojson", meta))]:
        try:
            fn()
        except Exception as e:
            say(f"- {name}: FAILED {type(e).__name__}: {str(e)[:200]}")
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), indent=1, ensure_ascii=False)
    open(os.path.join(OUT, "DOWNLOAD.md"), "w").write("\n".join(lines) + "\n")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "probe"
    if mode == "probe":
        probe()
    else:
        download()
