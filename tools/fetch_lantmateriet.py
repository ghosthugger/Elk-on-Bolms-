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


# ---------------- whole island ----------------
ISLAND_SEARCH = [13.60, 56.84, 13.92, 57.06]   # generous WGS84 box around Bolmsö, Sunnaryd and Tannåker
KEY_PLACES = ["Bolmsö kyrkby", "Bolmsö", "Bakarebo", "Tannåker", "Sunnaryd", "Håringe", "Bollstad", "Hjärtstorp", "Kyrkbyn"]


def all_items(svc, col, bbox):
    url = f"{BASE.format(svc)}/search"
    params = {"collections": col, "bbox": ",".join(map(str, bbox)), "limit": 100}
    out = []
    while url:
        r = get(url, auth=True, params=params)
        r.raise_for_status()
        j = r.json()
        out += j.get("features", [])
        nxt = [l for l in j.get("links", []) if l.get("rel") == "next"]
        url, params = (nxt[0]["href"], None) if nxt else (None, None)
    return out


def island():
    import zipfile
    import numpy as np
    import geopandas as gpd
    import pandas as pd
    import pyogrio
    import rasterio
    from PIL import Image
    from pyproj import Transformer
    from shapely.geometry import Point, Polygon, mapping, box
    from shapely.ops import unary_union
    o = os.path.join(OUT, "island")
    os.makedirs(o, exist_ok=True)
    t = Transformer.from_crs("EPSG:4326", "EPSG:3006", always_xy=True)
    sx0, sy0 = t.transform(ISLAND_SEARCH[0], ISLAND_SEARCH[1])
    sx1, sy1 = t.transform(ISLAND_SEARCH[2], ISLAND_SEARCH[3])
    S = box(min(sx0, sx1), min(sy0, sy1), max(sx0, sx1), max(sy0, sy1))
    pe, pn = t.transform(PIN[1], PIN[0])
    say("")
    say("# Whole island")

    # 1. land cover for the whole search box
    parts = []
    for it in all_items("stac-vektor", "marktacke", ISLAND_SEARCH):
        z = fetch_file(it["assets"]["data"]["href"], f"marktacke_{it['id']}.zip")
        d = z[:-4]
        if not os.path.isdir(d):
            zipfile.ZipFile(z).extractall(d)
        for dp, _, fs in os.walk(d):
            for fn in fs:
                if fn.endswith(".gpkg"):
                    fp = os.path.join(dp, fn)
                    for layer, _gt in pyogrio.list_layers(fp):
                        if layer not in ("mark", "sankmark"):
                            continue
                        g = gpd.read_file(fp, layer=layer, bbox=S.bounds, engine="pyogrio")
                        if len(g):
                            g = g.to_crs("EPSG:3006")
                            g["layer"] = layer
                            parts.append(g[["objekttyp", "layer", "geometry"]])
    mk = gpd.GeoDataFrame(pd.concat(parts, ignore_index=True), crs="EPSG:3006").clip(S)
    say(f"- land cover: {len(mk)} polygons")

    # 2. island outline = the hole in Bolmen's water polygon that contains the pin
    lake = unary_union(mk[mk["objekttyp"] == "Sjö"].geometry)
    pin = Point(pe, pn)
    isl = None
    geoms = list(lake.geoms) if hasattr(lake, "geoms") else [lake]
    for g in geoms:
        for ring in g.interiors:
            poly = Polygon(ring)
            if poly.contains(pin):
                isl = poly if isl is None or poly.area < isl.area else isl
    if isl is None:
        raise RuntimeError("could not find Bolmsö as a hole in the lake")
    say(f"- island: {isl.area / 1e6:.1f} km², bounds {[round(v) for v in isl.bounds]}")

    # 3. place names
    nz = fetch_file(all_items("stac-vektor", "ortnamn", ISLAND_SEARCH)[0]["assets"]["data"]["href"], "ortnamn_se.zip")
    nd = nz[:-4]
    if not os.path.isdir(nd):
        zipfile.ZipFile(nz).extractall(nd)
    names = None
    for dp, _, fs in os.walk(nd):
        for fn in fs:
            if fn.endswith(".gpkg"):
                fp = os.path.join(dp, fn)
                for layer, _gt in pyogrio.list_layers(fp):
                    g = gpd.read_file(fp, layer=layer, bbox=S.bounds, engine="pyogrio").to_crs("EPSG:3006")
                    names = g if names is None else pd.concat([names, g])
    names = names.clip(S)
    places = {}
    for _, r in names.iterrows():
        n = r["ortnamn"]
        if n in KEY_PLACES or "kyrka" in n.lower() or "färj" in n.lower() or "bro" == n.lower()[-3:]:
            places.setdefault(n, []).append({"e": r.geometry.x, "n": r.geometry.y, "typ": str(r.get("detaljtyp", ""))})
    for k, v in places.items():
        say(f"- place `{k}`: " + "; ".join(f"E {p['e']:.0f} N {p['n']:.0f} ({p['typ']})" for p in v[:4]))

    # 4. game area = island + 1.2 km of lake, plus Tannåker (east of the bridge) and Sunnaryd (ferry, west)
    ext = isl.buffer(1200).bounds
    xs, ys = [ext[0], ext[2]], [ext[1], ext[3]]
    for k in ("Tannåker", "Sunnaryd"):
        for p in places.get(k, []):
            if S.contains(Point(p["e"], p["n"])):
                xs += [p["e"] - 600, p["e"] + 600]; ys += [p["n"] - 600, p["n"] + 600]
    res = 4.0
    x0 = math.floor(min(xs) / 100) * 100; x1 = math.ceil(max(xs) / 100) * 100
    y0 = math.floor(min(ys) / 100) * 100; y1 = math.ceil(max(ys) / 100) * 100
    W, H = int((x1 - x0) / res), int((y1 - y0) / res)
    say(f"- game area (EPSG:3006): {x0},{y0} - {x1},{y1} = {(x1 - x0) / 1000:.1f} x {(y1 - y0) / 1000:.1f} km")

    # 5. elevation at 4 m, read from the cloud-optimised GeoTIFF overviews (no full 1 m downloads)
    from pyproj import Transformer as Tr
    back = Tr.from_crs("EPSG:3006", "EPSG:4326", always_xy=True)
    la0, lo0 = back.transform(x0, y0)[::-1]
    la1, lo1 = back.transform(x1, y1)[::-1]
    dem = np.full((H, W), np.nan, np.float32)
    items_ = all_items("stac-hojd", "dtm-cog", [min(lo0, lo1), min(la0, la1), max(lo0, lo1), max(la0, la1)])
    say(f"- elevation tiles: {len(items_)}")
    env = dict(GDAL_HTTP_AUTH="BASIC", GDAL_HTTP_USERPWD=f"{AUTH[0]}:{AUTH[1]}", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
               CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="2")
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds
    with rasterio.Env(**env):
        for k, it in enumerate(items_):
            href = it["assets"]["data"]["href"]
            try:
                with rasterio.open("/vsicurl/" + href) as src:
                    l, b, r_, t_ = src.bounds
                    il, ib, ir, it_ = max(l, x0), max(b, y0), min(r_, x1), min(t_, y1)
                    if ir <= il or it_ <= ib:
                        continue
                    win = from_bounds(il, ib, ir, it_, src.transform)
                    ow, oh = int(round((ir - il) / res)), int(round((it_ - ib) / res))
                    a = src.read(1, window=win, out_shape=(oh, ow), resampling=Resampling.average).astype(np.float32)
                    if src.nodata is not None:
                        a[a == src.nodata] = np.nan
                    c0, r0 = int(round((il - x0) / res)), int(round((y1 - it_) / res))
                    dem[r0:r0 + oh, c0:c0 + ow] = a
            except Exception as e:
                say(f"  - tile {it['id']}: {type(e).__name__} {str(e)[:120]}")
            if k % 10 == 0:
                print(f"  tiles {k + 1}/{len(items_)}", flush=True)
    valid = np.isfinite(dem)
    lo = float(np.nanmin(dem)) if valid.any() else 0.0
    q = np.where(valid, np.round((dem - lo) * 100), 65535).clip(0, 65535).astype("uint16")
    Image.fromarray(q).save(os.path.join(o, "dtm_4m.png"), optimize=True)
    say(f"- elevation: {W}x{H} at {res} m, {100 * valid.mean():.1f}% covered, {lo:.1f}-{float(np.nanmax(dem)):.1f} m")

    # 6. write vectors clipped to the game area
    G = box(x0, y0, x1, y1)
    mk.clip(G).to_file(os.path.join(o, "marktacke.geojson"), driver="GeoJSON", engine="pyogrio", COORDINATE_PRECISION=1)
    names.clip(G)[["ortnamn", "detaljtyp", "geometry"]].to_file(os.path.join(o, "ortnamn.geojson"), driver="GeoJSON", engine="pyogrio")
    gpd.GeoDataFrame({"name": ["Bolmsö"]}, geometry=[isl], crs="EPSG:3006").to_file(os.path.join(o, "island.geojson"), driver="GeoJSON", engine="pyogrio", COORDINATE_PRECISION=1)
    meta = {"source": "(c) Lantmäteriet", "crs": "EPSG:3006", "area": [x0, y0, x1, y1], "res_m": res, "width": W, "height": H,
            "dtm": {"file": "dtm_4m.png", "base_m": lo, "units": "cm above base_m, 65535 = no data"},
            "pin": {"e3006": pe, "n3006": pn}, "places": places, "island_km2": isl.area / 1e6}
    json.dump(meta, open(os.path.join(o, "meta.json"), "w"), indent=1, ensure_ascii=False)
    open(os.path.join(o, "LOG.md"), "w").write("\n".join(lines) + "\n")


def osm_island():
    """Roads, paths, bridges and ferry routes for the whole search box from OpenStreetMap."""
    b = f"({ISLAND_SEARCH[1]},{ISLAND_SEARCH[0]},{ISLAND_SEARCH[3]},{ISLAND_SEARCH[2]})"
    q = f'''[out:json][timeout:180];(way["highway"]{b};way["route"="ferry"]{b};way["building"]{b};node["amenity"]{b};node["shop"]{b};node["place"]{b};);out geom;'''
    for host in ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
                 "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]:
        for attempt in range(3):
            try:
                r = requests.post(host, data={"data": q}, headers=UA, timeout=300)
                r.raise_for_status()
                j = r.json()
                os.makedirs(os.path.join(OUT, "island"), exist_ok=True)
                json.dump(j, open(os.path.join(OUT, "island", "osm.json"), "w"), separators=(",", ":"), ensure_ascii=False)
                say(f"- osm: {len(j.get('elements', []))} elements via {host}")
                return
            except Exception as e:
                say(f"- osm: {host} attempt {attempt + 1} failed: {str(e)[:100]}")
                time.sleep(10)


if __name__ == "__main__":
    import math
    mode = sys.argv[1] if len(sys.argv) > 1 else "probe"
    if mode == "probe":
        probe()
    elif mode == "island":
        osm_island()
        island()
    else:
        download()
