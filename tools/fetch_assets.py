"""Download free-licensed assets for the realistic version of the game into assets/.

Runs in GitHub Actions (see .github/workflows/fetch-assets.yml). Every item is optional:
a failure is logged in assets/MANIFEST.md and the script carries on.

Sources
- three.js (MIT) from npm
- Poly Haven textures, models and HDRI sky (CC0) via https://api.polyhaven.com
- Copernicus DEM GLO-30 elevation (free licence) from AWS open data
- OpenStreetMap roads, buildings, land use (ODbL) via the Overpass API
"""
import json, os, shutil, subprocess, sys, tarfile, tempfile, time, traceback
import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")
UA = {"User-Agent": "ElkOnBolmso-AssetFetch/1.0 (github.com/ghosthugger/Elk-on-Bolms-)"}
# Game area: pin at Bollstad Hjärtstorp 2, Bolmsö, with margin
PIN = (56.95284, 13.71612)
BBOX = dict(s=56.9390, n=56.9600, w=13.6950, e=13.7350)  # covers the 900 x 1440 m island map (x -240..660, z -420..1020 around the pin) plus margin

log, manifest = [], {"textures": {}, "models": {}, "hdri": None, "data": {}, "libs": {}}


def note(msg):
    print(msg, flush=True)
    log.append(msg)


def get(url, **kw):
    for i in range(3):
        try:
            r = requests.get(url, headers=UA, timeout=120, **kw)
            r.raise_for_status()
            return r
        except Exception as e:
            if i == 2:
                raise
            time.sleep(3 * (i + 1))


def save(url, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(get(url).content)
    return os.path.getsize(path)


# ---------------- three.js ----------------
def fetch_three():
    tmp = tempfile.mkdtemp()
    subprocess.run(["npm", "pack", "three@latest", "--silent"], cwd=tmp, check=True)
    tgz = [f for f in os.listdir(tmp) if f.endswith(".tgz")][0]
    with tarfile.open(os.path.join(tmp, tgz)) as t:
        t.extractall(tmp)
    pkg = os.path.join(tmp, "package")
    ver = json.load(open(os.path.join(pkg, "package.json")))["version"]
    dst = os.path.join(OUT, "lib", "three")
    shutil.rmtree(dst, ignore_errors=True)
    shutil.copytree(os.path.join(pkg, "build"), os.path.join(dst, "build"))
    keep = ["loaders", "utils", "libs", "objects", "shaders", "postprocessing", "environments",
            "math", "controls", "geometries", "lights", "misc", "capabilities", "curves", "lines", "helpers", "textures", "tsl"]
    for k in keep:
        src = os.path.join(pkg, "examples", "jsm", k)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(dst, "examples", "jsm", k))
    shutil.copy(os.path.join(pkg, "LICENSE"), os.path.join(dst, "LICENSE"))
    manifest["libs"]["three"] = {"version": ver, "license": "MIT", "source": "npm three@" + ver}
    note(f"three.js {ver}: ok")


# ---------------- Poly Haven ----------------
PH = "https://api.polyhaven.com"

TEXTURE_SLOTS = {
    "forest_floor": ["forest_ground", "forest_floor", "forrest_ground", "forest_leaves", "pine_needles", "needles", "coast_land"],
    "moss": ["moss", "mossy_ground", "forest_moss"],
    "grass": ["grass", "aerial_grass", "meadow", "lawn"],
    "dry_field": ["dry_ground", "field", "stubble", "hay", "farm"],
    "gravel_road": ["gravel_road", "gravel", "rocky_trail", "dirt_road", "dirt"],
    "asphalt": ["asphalt", "road"],
    "mud_shore": ["mud", "brown_mud", "wet", "shore", "sand"],
    "rock": ["rock", "boulder", "granite", "cliff"],
    "wood_siding": ["wood_planks", "planks", "wooden", "plank", "siding"],
    "roof": ["roof_tiles", "roof", "tiles", "slate"],
    "bark_pine": ["pine_bark", "bark"],
}
MODEL_SLOTS = {
    "spruce": ["spruce", "fir"],
    "pine": ["pine"],
    "birch": ["birch"],
    "tree": ["tree"],
    "bush": ["shrub", "bush", "plant"],
    "grass": ["grass", "weed"],
    "fern": ["fern"],
    "rock": ["rock", "boulder", "stone"],
    "stump": ["stump", "log", "dead_tree", "trunk", "branch"],
}


MAX_MODEL_MB = 15  # phones: skip film-quality models (some Poly Haven trees are 0.5-0.9 GB)
SKIP_WORDS = ("jacaranda", "palm", "island_tree", "namaqualand", "cactus", "tropical", "banana")


def ph_assets(kind):
    return get(f"{PH}/assets", params={"type": kind}).json()


def tokens(text):
    import re
    return set(t for t in re.split(r"[^a-z0-9]+", text.lower()) if t)


def score(aid, a, words):
    """Whole-word matches only, so 'fir' never matches 'fire' and 'tree' never matches 'street'."""
    idt = tokens(aid.replace("_", " "))
    hay = idt | tokens(" ".join([a.get("name", "")] + a.get("tags", []) + a.get("categories", [])))
    s = 0
    for i, w in enumerate(words):
        wt = tokens(w)
        if wt <= idt:
            s += 10 - i * 0.5
        elif wt <= hay:
            s += 4 - i * 0.2
    return s


def pick(assets, words, n=1, used=()):
    ranked = sorted(((score(k, a, words), a.get("download_count", 0), k) for k, a in assets.items()
                     if k not in used and not any(w in k for w in SKIP_WORDS)), reverse=True)
    return [k for s, d, k in ranked if s > 0][:n]


def find_url(node, res, fmt):
    """Poly Haven file trees: map -> resolution -> format -> {url, include?}."""
    try:
        return node[res][fmt]
    except Exception:
        return None


def fetch_textures():
    assets = ph_assets("textures")
    used = set()
    for slot, words in TEXTURE_SLOTS.items():
        try:
            ids = pick(assets, words, 1, used)
            if not ids:
                note(f"texture {slot}: no match")
                continue
            aid = ids[0]
            used.add(aid)
            files = get(f"{PH}/files/{aid}").json()
            out = {}
            for m, key in [("diff", "Diffuse"), ("nor", "nor_gl"), ("rough", "Rough"), ("arm", "arm")]:
                node = files.get(key)
                f = find_url(node, "1k", "jpg") if node else None
                if f:
                    p = os.path.join(OUT, "textures", f"{slot}_{m}.jpg")
                    save(f["url"], p)
                    out[m] = os.path.relpath(p, ROOT)
            manifest["textures"][slot] = {"polyhaven_id": aid, "name": assets[aid].get("name"), "files": out,
                                          "license": "CC0", "url": f"https://polyhaven.com/a/{aid}"}
            note(f"texture {slot}: {aid} ({', '.join(out)})")
        except Exception as e:
            note(f"texture {slot}: FAILED {e}")


def fetch_models():
    assets = ph_assets("models")
    used = set()
    for slot, words in MODEL_SLOTS.items():
        n = 3 if slot in ("tree", "rock", "bush") else 2
        try:
            got = 0
            for aid in pick(assets, words, 8, used):
                if got >= n:
                    break
                used.add(aid)
                files = get(f"{PH}/files/{aid}").json()
                g = find_url(files.get("gltf", {}), "1k", "gltf")
                if not g:
                    note(f"model {slot}/{aid}: no 1k gltf")
                    continue
                mb = (g.get("size", 0) + sum(i.get("size", 0) for i in (g.get("include") or {}).values())) / 1e6
                if mb > MAX_MODEL_MB:
                    note(f"model {slot}/{aid}: skipped, {mb:.0f} MB is too heavy for phones")
                    continue
                got += 1
                base = os.path.join(OUT, "models", aid)
                total = save(g["url"], os.path.join(base, f"{aid}.gltf"))
                for rel, inc in (g.get("include") or {}).items():
                    total += save(inc["url"], os.path.join(base, rel))
                manifest["models"].setdefault(slot, []).append({"polyhaven_id": aid, "name": assets[aid].get("name"),
                    "path": os.path.relpath(os.path.join(base, f"{aid}.gltf"), ROOT), "bytes": total,
                    "polycount": assets[aid].get("polycount"), "license": "CC0", "url": f"https://polyhaven.com/a/{aid}"})
                note(f"model {slot}: {aid} ({total // 1024} KB)")
            if not got:
                note(f"model {slot}: nothing light enough")
        except Exception as e:
            note(f"model {slot}: FAILED {e}")


def fetch_hdri():
    assets = ph_assets("hdris")
    words = ["forest", "field", "meadow", "countryside", "partly_cloudy", "clear_sky", "sky", "nature", "outdoor"]
    cand = {k: a for k, a in assets.items() if "outdoor" in [c.lower() for c in a.get("categories", [])]}
    ids = pick(cand or assets, words, 1)
    if not ids:
        note("hdri: no match")
        return
    aid = ids[0]
    files = get(f"{PH}/files/{aid}").json()
    out = {}
    h = find_url(files.get("hdri", {}), "2k", "hdr")
    if h:
        p = os.path.join(OUT, "hdri", "sky_2k.hdr")
        save(h["url"], p)
        out["hdr"] = os.path.relpath(p, ROOT)
    tm = files.get("tonemapped")
    if tm and tm.get("url"):
        p = os.path.join(OUT, "hdri", "sky_tonemapped.jpg")
        save(tm["url"], p)
        out["jpg"] = os.path.relpath(p, ROOT)
    manifest["hdri"] = {"polyhaven_id": aid, "name": assets[aid].get("name"), "files": out, "license": "CC0",
                        "url": f"https://polyhaven.com/a/{aid}"}
    note(f"hdri: {aid}")


# ---------------- elevation ----------------
def fetch_dem():
    import numpy as np
    import rasterio
    from rasterio.windows import from_bounds
    url = ("https://copernicus-dem-30m.s3.eu-central-1.amazonaws.com/"
           "Copernicus_DSM_COG_10_N56_00_E013_00_DEM/Copernicus_DSM_COG_10_N56_00_E013_00_DEM.tif")
    with rasterio.open(url) as src:
        win = from_bounds(BBOX["w"], BBOX["s"], BBOX["e"], BBOX["n"], src.transform).round_offsets().round_lengths()
        a = src.read(1, window=win).astype("float32")
        tr = src.window_transform(win)
    d = {"source": "Copernicus DEM GLO-30 (surface model, EGM2008 heights in metres)",
         "license": "Copernicus DEM licence, free use with attribution: (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA",
         "west": tr.c, "north": tr.f, "dx_deg": tr.a, "dy_deg": tr.e, "width": a.shape[1], "height": a.shape[0],
         "min": float(a.min()), "max": float(a.max()), "heights_dm": [int(round(v * 10)) for v in a.flatten()]}
    os.makedirs(os.path.join(OUT, "data"), exist_ok=True)
    json.dump(d, open(os.path.join(OUT, "data", "dem.json"), "w"), separators=(",", ":"))
    manifest["data"]["dem"] = {"path": "assets/data/dem.json", "size": [a.shape[1], a.shape[0]], "min_m": d["min"], "max_m": d["max"],
                               "license": d["license"]}
    note(f"dem: {a.shape[1]}x{a.shape[0]} cells, {d['min']:.1f}-{d['max']:.1f} m")


# ---------------- OpenStreetMap ----------------
def fetch_osm():
    b = f'({BBOX["s"]},{BBOX["w"]},{BBOX["n"]},{BBOX["e"]})'
    q = f"""[out:json][timeout:90];
(
  way["highway"]{b};
  way["building"]{b};
  way["landuse"]{b};
  way["natural"]{b};
  way["waterway"]{b};
  way["leisure"]{b};
  way["man_made"]{b};
  way["barrier"]{b};
  relation["natural"="water"]{b};
  relation["landuse"]{b};
  node["natural"="tree"]{b};
  node["place"]{b};
  node["amenity"]{b};
);
out geom{b};"""
    last = None
    for host in ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
                 "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]:
        try:
            r = requests.post(host, data={"data": q}, headers=UA, timeout=180)
            r.raise_for_status()
            j = r.json()
            os.makedirs(os.path.join(OUT, "data"), exist_ok=True)
            json.dump(j, open(os.path.join(OUT, "data", "osm.json"), "w"), separators=(",", ":"))
            kinds = {}
            for el in j.get("elements", []):
                t = el.get("tags", {})
                k = next((x for x in ("building", "highway", "landuse", "natural", "waterway") if x in t), "other")
                kinds[k] = kinds.get(k, 0) + 1
            manifest["data"]["osm"] = {"path": "assets/data/osm.json", "counts": kinds, "bbox": BBOX,
                                       "license": "(c) OpenStreetMap contributors, ODbL 1.0"}
            note(f"osm: {kinds} via {host}")
            return
        except Exception as e:
            last = e
            note(f"osm: {host} failed: {e}")
    # Fallback: the main OSM API (small areas only; ours is about 0.001 square degrees)
    try:
        url = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={BBOX['w']},{BBOX['s']},{BBOX['e']},{BBOX['n']}"
        j = get(url).json()
        os.makedirs(os.path.join(OUT, "data"), exist_ok=True)
        json.dump(j, open(os.path.join(OUT, "data", "osm_api.json"), "w"), separators=(",", ":"))
        n = {}
        for el in j.get("elements", []):
            n[el["type"]] = n.get(el["type"], 0) + 1
        manifest["data"]["osm"] = {"path": "assets/data/osm_api.json", "format": "OSM API 0.6 JSON (ways reference node ids)",
                                   "counts": n, "bbox": BBOX, "license": "(c) OpenStreetMap contributors, ODbL 1.0"}
        note(f"osm: {n} via api.openstreetmap.org")
        return
    except Exception as e:
        note(f"osm: api.openstreetmap.org failed: {e}")
    raise last


def write_manifest():
    json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1, ensure_ascii=False)
    L = ["# Downloaded assets", "", "Fetched by `tools/fetch_assets.py` in GitHub Actions.", "",
         "Textures, models and sky from [Poly Haven](https://polyhaven.com) (CC0, powered by Poly Haven).",
         "Elevation: Copernicus DEM GLO-30. Map data: (c) OpenStreetMap contributors, ODbL.", "", "## Log", ""]
    L += [f"- {m}" for m in log]
    open(os.path.join(OUT, "MANIFEST.md"), "w").write("\n".join(L) + "\n")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for step in (fetch_three, fetch_textures, fetch_models, fetch_hdri, fetch_dem, fetch_osm):
        try:
            step()
        except Exception as e:
            note(f"{step.__name__}: FAILED {e}")
            traceback.print_exc()
    write_manifest()
    print("done")
