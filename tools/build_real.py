"""Build src/world.js from REAL data for Bollstad / Hjärtstorp on Bolmsö, 1:1 scale.

Sources (all in assets/):
  lm/dtm_2m.png + lm/meta.json   Lantmäteriet Markhöjdmodell (laser-scanned ground, resampled to 2 m)
  lm/marktacke.geojson           Lantmäteriet Marktäcke (forest / field / open land / lake / wetland)
  lm/ortnamn.geojson             Lantmäteriet Ortnamn (place names for the minimap)
  lm/traced/*.json               Roads and buildings traced from a Min karta screenshot (aligned to the real shoreline)
  data/osm.json                  OpenStreetMap paths and tracks (trails)

Keeps the WORLD format Erik's game already reads, plus:
  real: true, hbits: 16 (int16 heights x20), play: {x0,z0,x1,z1}, far: low-res real surroundings, names: [...]

Run:  python3 tools/build_real.py && python3 tools/build.py
"""
import base64, io, json, math, pathlib, random
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
A = ROOT / "assets"
OUT = ROOT / "src" / "world.js"
rng = random.Random(20261207)
np.random.seed(20261207)

META = json.load(open(A / "lm" / "meta.json"))
PE, PN = META["pin"]["e3006"], META["pin"]["n3006"]
LAKE = 141.48           # Bolmen surface in the laser data (metres above sea level) = game y 0
CELL = 4.5
PLAY = dict(x0=-280.0, z0=-890.0, x1=590.0, z1=760.0)   # = the area of the Min karta screenshot
MARGIN = 160.0
OX, OZ = PLAY["x0"] - MARGIN, PLAY["z0"] - MARGIN
GW = int(round((PLAY["x1"] - PLAY["x0"] + 2 * MARGIN) / CELL)) + 1
GH = int(round((PLAY["z1"] - PLAY["z0"] + 2 * MARGIN) / CELL)) + 1
WM, HM = (GW - 1) * CELL, (GH - 1) * CELL


def g2en(x, z):
    return PE + x, PN - z


def en2g(e, n):
    return e - PE, -(n - PN)


# ---------------- elevation ----------------
D = META["dtm"]
DTM = np.asarray(Image.open(A / "lm" / "dtm_2m.png")).astype(np.float32)
NOD = DTM == 65535
DTM = DTM / 100.0 + D["base_m"]
DTM[NOD] = LAKE


def dtm_at(x, z):
    """Bilinear real ground height (m above sea level) at game coords (arrays ok)."""
    e, n = g2en(np.asarray(x, float), np.asarray(z, float))
    c = (e - D["west"]) / D["res_m"]
    r = (D["north"] - n) / D["res_m"]
    c = np.clip(c, 0, DTM.shape[1] - 1.001)
    r = np.clip(r, 0, DTM.shape[0] - 1.001)
    c0, r0 = np.floor(c).astype(int), np.floor(r).astype(int)
    fc, fr = c - c0, r - r0
    return (DTM[r0, c0] * (1 - fc) * (1 - fr) + DTM[r0, c0 + 1] * fc * (1 - fr)
            + DTM[r0 + 1, c0] * (1 - fc) * fr + DTM[r0 + 1, c0 + 1] * fc * fr)


# ---------------- land cover raster (game frame) ----------------
RES = 1.5
FX0, FZ0 = OX - 40, OZ - 40
FW, FH = int((WM + 80) / RES), int((HM + 80) / RES)
CLASSES = {"Sjö": 1, "Barr- och blandskog": 2, "Lövskog": 3, "Åker": 4, "Öppen mark": 5,
           "Sankmark, fast": 6, "Sankmark, våt": 7, "Bebyggelse": 5, "Låg bebyggelse": 5}
LC = np.full((FH, FW), 2, np.uint8)   # default: conifer/mixed forest (Småland!)
MK = json.load(open(A / "lm" / "marktacke.geojson"))


def to_px(x, z):
    return ((x - FX0) / RES, (z - FZ0) / RES)


def fill_poly(arr, geom, val):
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"] if geom["type"] == "MultiPolygon" else []
    for poly in polys:
        rings = [np.array([to_px(*en2g(q[0], q[1])) for q in ring], np.float32) for ring in poly]
        cv2.fillPoly(arr, [np.round(rings[0] * 4).astype(np.int32)], int(val), shift=2)
        for h in rings[1:]:
            cv2.fillPoly(arr, [np.round(h * 4).astype(np.int32)], 2, shift=2)


order = ["Barr- och blandskog", "Lövskog", "Öppen mark", "Bebyggelse", "Låg bebyggelse", "Åker", "Sankmark, fast", "Sankmark, våt", "Sjö"]
for cls in order:
    for f in MK["features"]:
        p = f["properties"]
        if p["objekttyp"] == cls and p["layer"] in ("mark", "sankmark"):
            fill_poly(LC, f["geometry"], CLASSES[cls])

WATER = (LC == 1).astype(np.uint8)
d_in_water = cv2.distanceTransform(WATER, cv2.DIST_L2, 5) * RES
d_on_land = cv2.distanceTransform(1 - WATER, cv2.DIST_L2, 5) * RES


def lc_at(x, z):
    c = int((x - FX0) / RES); r = int((z - FZ0) / RES)
    if 0 <= r < FH and 0 <= c < FW:
        return int(LC[r, c])
    return 2


def water_depth_at(x, z):
    c = int((x - FX0) / RES); r = int((z - FZ0) / RES)
    if 0 <= r < FH and 0 <= c < FW:
        return float(d_in_water[r, c]) if WATER[r, c] else -float(d_on_land[r, c])
    return -99.0


# ---------------- heights on the game grid ----------------
gx = OX + np.arange(GW) * CELL
gz = OZ + np.arange(GH) * CELL
XX, ZZ = np.meshgrid(gx, gz)
H = dtm_at(XX, ZZ) - LAKE
for j in range(GH):
    for i in range(GW):
        d = water_depth_at(XX[j, i], ZZ[j, i])
        if d > 0:      # in the lake: shelve down from the real shoreline
            H[j, i] = -(0.35 + min(d * 0.055, 3.6))
        else:          # on land: never below the water line near the shore
            H[j, i] = max(H[j, i], 0.18 + min(-d * 0.02, 0.4))
H = cv2.GaussianBlur(H.astype(np.float32), (0, 0), 0.6)
HQ = np.clip(np.round(H * 20), -32767, 32767).astype("<i2")
print(f"terrain {GW}x{GH} cells of {CELL} m ({WM:.0f} x {HM:.0f} m), heights {H.min():.1f}..{H.max():.1f} m")


def h_at(x, z):
    fx = (x - OX) / CELL; fz = (z - OZ) / CELL
    i = int(np.clip(math.floor(fx), 0, GW - 2)); j = int(np.clip(math.floor(fz), 0, GH - 2))
    tx, tz = fx - i, fz - j
    return float(H[j, i] * (1 - tx) * (1 - tz) + H[j, i + 1] * tx * (1 - tz) + H[j + 1, i] * (1 - tx) * tz + H[j + 1, i + 1] * tx * tz)


# ---------------- roads, trails, buildings ----------------
TR = json.load(open(A / "lm" / "traced" / "roads.json"))["roads"]
roads = []
for k, r in enumerate(TR):
    if r["main"]:
        name, w = "main", 6.5
    elif r.get("small"):
        name, w = f"road_{k}", 4.2
    else:
        name, w = "paved", 5.2
    roads.append({"n": name, "w": w, "p": r["p"]})

trails = []
OSM = json.load(open(A / "data" / "osm.json"))
for el in OSM.get("elements", []):
    t = el.get("tags", {})
    if el.get("type") == "way" and t.get("highway") in ("path", "track", "footway") and "geometry" in el:
        from sweref import to3006  # noqa: E402  (tools/ is on sys.path when run as a script)
        pts = [en2g(*to3006(q["lat"], q["lon"])) for q in el["geometry"] if q]
        pts = [[round(x, 1), round(z, 1)] for x, z in pts if OX < x < OX + WM and OZ < z < OZ + HM]
        if len(pts) >= 2:
            trails.append({"n": t.get("name", t["highway"]), "w": 2.6 if t["highway"] == "track" else 1.9, "p": pts})

TB = json.load(open(A / "lm" / "traced" / "buildings.json"))["buildings"]
WALL_HOUSE = [[0.55, 0.13, 0.10]] * 10 + [[0.92, 0.91, 0.87]] * 5 + [[0.90, 0.80, 0.50]] * 3 + [[0.66, 0.68, 0.66]] * 2
WALL_OUT = [[0.52, 0.14, 0.10]] * 8 + [[0.58, 0.58, 0.56]] * 2
ROOFS = [[0.21, 0.21, 0.23]] * 5 + [[0.50, 0.21, 0.16]] * 3 + [[0.30, 0.27, 0.26]] * 2
bld = []
for b in TB:
    big = max(b["w"], b["d"])
    if big / max(min(b["w"], b["d"]), 0.1) > 3.6 or b.get("fill", 1) < 0.45:
        continue   # thin slivers / hollow outlines are map symbols, not buildings
    if b["kind"] == "house":
        typ, h, wall = "house", (3.4 if big > 13 else 3.0), rng.choice(WALL_HOUSE)
    else:
        typ = "barn" if big >= 10 else "shed"
        h, wall = (4.2 if typ == "barn" else 2.4), rng.choice(WALL_OUT)
    bld.append({"p": [b["x"], b["z"]], "w": max(3.0, b["w"]), "d": max(2.6, b["d"]), "r": round(b["ang"], 3),
                "roof": rng.choice(ROOFS), "wall": wall, "h": h, "type": typ})
# The village shop (game feature): the house nearest the Hjärtstorp crossroads
cx, cz = 286.0, 186.0
shop = min((b for b in bld if b["type"] == "house"), key=lambda b: math.hypot(b["p"][0] - cx, b["p"][1] - cz))
shop["type"] = "shop"
houses = [b for b in bld if b["type"] in ("house", "shop")]
print(f"{len(roads)} roads, {len(trails)} trails, {len(bld)} buildings ({len(houses)} houses)")

# distance fields to roads and buildings (for placing trees and props)
OCC = np.zeros((FH, FW), np.uint8)
for r in roads:
    pts = np.array([to_px(x, z) for x, z in r["p"]], np.float32)
    cv2.polylines(OCC, [np.round(pts * 4).astype(np.int32)], False, 1, max(1, int((r["w"] / 2 + 2.5) * 2 / RES)), shift=2)
for b in bld:
    c, s = math.cos(b["r"]), math.sin(b["r"])
    hw, hd = b["w"] / 2 + 4.5, b["d"] / 2 + 4.5
    poly = [to_px(b["p"][0] + c * u * hw - s * v * hd, b["p"][1] + s * u * hw + c * v * hd) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    cv2.fillPoly(OCC, [np.round(np.array(poly) * 4).astype(np.int32)], 1, shift=2)
d_free = cv2.distanceTransform(1 - OCC, cv2.DIST_L2, 5) * RES
HOUSEMASK = np.zeros((FH, FW), np.uint8)
for b in houses:
    cv2.circle(HOUSEMASK, tuple(int(v) for v in to_px(*b["p"])), int(26 / RES), 1, -1)
d_house = cv2.distanceTransform(1 - HOUSEMASK, cv2.DIST_L2, 5) * RES


def free_at(x, z):
    c = int((x - FX0) / RES); r = int((z - FZ0) / RES)
    return float(d_free[r, c]) if 0 <= r < FH and 0 <= c < FW else 0.0


def near_house(x, z):
    c = int((x - FX0) / RES); r = int((z - FZ0) / RES)
    return 0 <= r < FH and 0 <= c < FW and HOUSEMASK[r, c] > 0


def in_play(x, z, m=0.0):
    return PLAY["x0"] + m < x < PLAY["x1"] - m and PLAY["z0"] + m < z < PLAY["z1"] - m


# ---------------- trees ----------------
trees = []
for z in np.arange(OZ + 2, OZ + HM - 2, 1.0):
    pass
step_play, step_margin = 8.0, 11.5
z = OZ + 2
while z < OZ + HM - 2:
    x = OX + 2
    inside_z = PLAY["z0"] - 20 < z < PLAY["z1"] + 20
    while x < OX + WM - 2:
        inside = inside_z and PLAY["x0"] - 20 < x < PLAY["x1"] + 20
        st = step_play if inside else step_margin
        px, pz = x + rng.uniform(-st * 0.42, st * 0.42), z + rng.uniform(-st * 0.42, st * 0.42)
        x += st
        cls = lc_at(px, pz)
        if water_depth_at(px, pz) > -1.0 or free_at(px, pz) < 2.0:
            continue
        if cls in (2, 3):
            if rng.random() < 0.06:
                continue
            if cls == 2:
                sp = 1 if rng.random() < 0.58 else (2 if rng.random() < 0.75 else 0)
            else:
                sp = 0 if rng.random() < 0.72 else 1
            trees.append([round(px, 1), round(pz, 1), sp, round(rng.uniform(0.78, 1.32), 2)])
        elif cls in (6, 7) and rng.random() < 0.18:      # sparse birch and pine on wetland
            trees.append([round(px, 1), round(pz, 1), 0 if rng.random() < 0.6 else 2, round(rng.uniform(0.55, 0.9), 2)])
        elif cls == 5 and near_house(px, pz) and free_at(px, pz) > 3 and rng.random() < 0.07:   # garden trees
            trees.append([round(px, 1), round(pz, 1), 0, round(rng.uniform(0.6, 1.0), 2)])
    z += step_play if inside_z else step_margin
print(f"{len(trees)} trees")

# ---------------- biome splat map (r grass/meadow, g forest floor, b gravel/dirt, a mown lawn) ----------------
BR = 2.5
BW, BH = int(round(WM / BR)), int(round(HM / BR))
bx = OX + (np.arange(BW) + 0.5) * BR
bz = OZ + (np.arange(BH) + 0.5) * BR
ci = np.clip(((bx - FX0) / RES).astype(int), 0, FW - 1)
ri = np.clip(((bz - FZ0) / RES).astype(int), 0, FH - 1)
L = LC[np.ix_(ri, ci)]
rgba = np.zeros((BH, BW, 4), np.float32)
rgba[..., 1] = np.isin(L, (2, 3))
rgba[..., 0] = np.isin(L, (4, 5)) + 0.55 * np.isin(L, (6, 7))
rgba[..., 1] += 0.45 * np.isin(L, (6, 7))
rgba[..., 0] += 1.0 * (L == 1)          # lake bed under shallow water: shore texture comes from height
yard = HOUSEMASK[np.ix_(ri, ci)] > 0
rgba[..., 3] = (yard & np.isin(L, (4, 5))).astype(np.float32)
road_img = Image.new("L", (BW, BH), 0)
dr = ImageDraw.Draw(road_img)
for r in roads + trails:
    dr.line([((x - OX) / BR, (z - OZ) / BR) for x, z in r["p"]], fill=255, width=max(1, int((r["w"] + 2.0) / BR)))
rb = np.asarray(road_img, np.float32) / 255
rgba[..., 2] = rb
rgba[..., :2] *= (1 - rb[..., None] * 0.8)
for k in range(4):
    rgba[..., k] = cv2.GaussianBlur(rgba[..., k], (0, 0), 0.9)
biome = Image.fromarray(np.clip(rgba * 255, 0, 255).astype(np.uint8), "RGBA")
buf = io.BytesIO(); biome.save(buf, "PNG", optimize=True)
BIOME_B64 = base64.b64encode(buf.getvalue()).decode()

# ---------------- gameplay objects on real ground ----------------
def land_point(pred, tries=4000):
    for _ in range(tries):
        x = rng.uniform(PLAY["x0"] + 25, PLAY["x1"] - 25)
        z = rng.uniform(PLAY["z0"] + 25, PLAY["z1"] - 25)
        if water_depth_at(x, z) > -3 or free_at(x, z) < 2.5:
            continue
        if pred(x, z):
            return x, z
    return None


def spaced(points, x, z, d):
    return all(math.hypot(x - a, z - b) >= d for a, b in points)


apples = []
while len([a for a in apples if a[2] == 0]) < 12:
    p = land_point(lambda x, z: lc_at(x, z) in (2, 3) and not near_house(x, z))
    if p and spaced([(a[0], a[1]) for a in apples], *p, 70):
        apples.append([round(p[0], 1), round(p[1], 1), 0])
hs = houses[:]; rng.shuffle(hs)
for b in hs:
    if len(apples) >= 25:
        break
    for _ in range(30):
        a = rng.uniform(0, 6.283); dd = max(b["w"], b["d"]) / 2 + rng.uniform(6, 11)
        x, z = b["p"][0] + math.cos(a) * dd, b["p"][1] + math.sin(a) * dd
        if in_play(x, z, 20) and free_at(x, z) > 1.5 and water_depth_at(x, z) < -3 and spaced([(q[0], q[1]) for q in apples], x, z, 45):
            apples.append([round(x, 1), round(z, 1), 1]); break

npcs = []
for b in hs:
    if len(npcs) >= 23:
        break
    if not in_play(*b["p"], 20):
        continue
    for _ in range(20):
        a = rng.uniform(0, 6.283); dd = max(b["w"], b["d"]) / 2 + 4.5
        x, z = b["p"][0] + math.cos(a) * dd, b["p"][1] + math.sin(a) * dd
        if free_at(x, z) > 0.8 and water_depth_at(x, z) < -2:
            npcs.append({"x": round(x, 1), "z": round(z, 1), "r": round(rng.uniform(0, 6.28), 2), "homeX": round(x, 1), "homeZ": round(z, 1)}); break

wolves = []
while len(wolves) < 6:
    p = land_point(lambda x, z: lc_at(x, z) == 2 and float(d_house[int((z - FZ0) / RES), int((x - FX0) / RES)]) > 150)
    if p and spaced([(w["x"], w["z"]) for w in wolves], *p, 160):
        wolves.append({"x": round(p[0], 1), "z": round(p[1], 1), "homeX": round(p[0], 1), "homeZ": round(p[1], 1), "patrolR": 60.0})


def hill_top(x, z, rad):
    best = (h_at(x, z), x, z)
    for dx in np.arange(-rad, rad + 1, 4):
        for dz in np.arange(-rad, rad + 1, 4):
            if water_depth_at(x + dx, z + dz) < -4 and free_at(x + dx, z + dz) > 4:
                v = h_at(x + dx, z + dz)
                if v > best[0]:
                    best = (v, x + dx, z + dz)
    return best[1], best[2]


sx, sz = hill_top(-8, -257, 60)
ax, az = -5.0, -700.0
for _ in range(200):   # Aludden: firm ground just inland from the point
    if water_depth_at(ax, az) < -12 and free_at(ax, az) > 3:
        break
    ax += 3
fx, fz = land_point(lambda x, z: x > 380 and z > 520 and lc_at(x, z) == 2) or (500.0, 640.0)
sanctuaries = [
    {"x": round(sx, 1), "z": round(sz, 1), "r": 0.4, "name": "Änga berget"},
    {"x": round(ax, 1), "z": round(az, 1), "r": 1.1, "name": "Aludden"},
    {"x": round(fx, 1), "z": round(fz, 1), "r": -0.6, "name": "Fällan"},
]

props = []
def near_road_point(b):
    best = None
    for r in roads:
        p = r["p"]
        for (x1, z1), (x2, z2) in zip(p, p[1:]):
            vx, vz = x2 - x1, z2 - z1; L2 = vx * vx + vz * vz or 1
            t = max(0, min(1, ((b["p"][0] - x1) * vx + (b["p"][1] - z1) * vz) / L2))
            qx, qz = x1 + t * vx, z1 + t * vz
            d = math.hypot(qx - b["p"][0], qz - b["p"][1])
            if best is None or d < best[0]:
                best = (d, qx, qz, r["w"], math.atan2(vz, vx))
    return best


for b in houses:
    nr = near_road_point(b)
    if not nr or nr[0] > 60 or not in_play(*b["p"], 10):
        continue
    d, qx, qz, w, ang = nr
    ux, uz = (b["p"][0] - qx) / (d or 1), (b["p"][1] - qz) / (d or 1)
    if len([p for p in props if p["t"] == "mailbox"]) < 26:
        props.append({"t": "mailbox", "x": round(qx + ux * (w / 2 + 1.2), 1), "z": round(qz + uz * (w / 2 + 1.2), 1), "r": round(ang, 2)})
    mid = (min(d, 14) * 0.55)
    if len([p for p in props if p["t"] == "car"]) < 23 and d > 8:
        props.append({"t": "car", "x": round(qx + ux * (w / 2 + mid), 1), "z": round(qz + uz * (w / 2 + mid), 1), "r": round(ang + rng.choice((0, 3.14)), 2)})
for t, n in (("trash", 22), ("crate", 21), ("table", 15), ("fence", 63)):
    k = 0
    for _ in range(4000):
        if k >= n:
            break
        b = rng.choice(houses)
        if not in_play(*b["p"], 15):
            continue
        a = rng.uniform(0, 6.283); dd = max(b["w"], b["d"]) / 2 + (rng.uniform(9, 15) if t == "fence" else rng.uniform(2.5, 6))
        x, z = b["p"][0] + math.cos(a) * dd, b["p"][1] + math.sin(a) * dd
        if free_at(x, z) > 0.6 and water_depth_at(x, z) < -2:
            props.append({"t": t, "x": round(x, 1), "z": round(z, 1), "r": round(a + (1.57 if t == "fence" else 0), 2)}); k += 1
for r in roads[:15]:
    x, z = r["p"][0]
    if in_play(x, z, 5):
        props.append({"t": "sign", "x": round(x + 3, 1), "z": round(z + 3, 1), "r": 0.0})


def scatter(n, pred, smin, smax, extra=None):
    out = []
    for _ in range(n * 30):
        if len(out) >= n:
            break
        x = rng.uniform(PLAY["x0"] - 40, PLAY["x1"] + 40); z = rng.uniform(PLAY["z0"] - 40, PLAY["z1"] + 40)
        if pred(x, z):
            v = [round(x, 1), round(z, 1), round(rng.uniform(smin, smax), 2)]
            if extra:
                v.append(extra())
            out.append(v)
    return out


land = lambda x, z: water_depth_at(x, z) < -1.5 and free_at(x, z) > 1.0
foliage = {
    "grass": scatter(3200, lambda x, z: land(x, z) and lc_at(x, z) in (4, 5, 6), 0.7, 1.2),
    "flowers": scatter(1000, lambda x, z: land(x, z) and lc_at(x, z) == 5, 0.9, 1.4, lambda: rng.randrange(4)),
    "ferns": scatter(2400, lambda x, z: land(x, z) and lc_at(x, z) in (2, 3), 0.8, 1.3),
    "bushes": scatter(1600, lambda x, z: land(x, z) and (lc_at(x, z) in (3, 6) or (lc_at(x, z) == 5 and rng.random() < 0.3)), 0.7, 1.2),
    "rocks": scatter(550, lambda x, z: land(x, z) and lc_at(x, z) == 2, 0.7, 2.0),
    "reeds": scatter(750, lambda x, z: 0.5 < water_depth_at(x, z) < 9, 0.8, 1.2),
}
buoys = []
for _ in range(4000):
    if len(buoys) >= 40:
        break
    x = rng.uniform(OX + 20, OX + WM - 20); z = rng.uniform(PLAY["z0"], PLAY["z1"])
    if 55 < water_depth_at(x, z) < 75 and spaced(buoys, x, z, 30):
        buoys.append([round(x, 1), round(z, 1)])

# ---------------- place names ----------------
names = []
for f in json.load(open(A / "lm" / "ortnamn.geojson"))["features"]:
    x, z = en2g(*f["geometry"]["coordinates"][:2])
    if OX < x < OX + WM and OZ < z < OZ + HM:
        names.append({"n": f["properties"]["ortnamn"], "x": round(x, 1), "z": round(z, 1)})

# ---------------- minimap image (whole terrain grid) ----------------
MW = 360; MHt = int(round(MW * HM / WM))
mcol = {1: (118, 170, 214), 2: (64, 104, 64), 3: (88, 132, 72), 4: (205, 196, 120), 5: (156, 176, 112), 6: (112, 140, 110), 7: (100, 130, 120)}
mx_ = OX + (np.arange(MW) + 0.5) * WM / MW
mz_ = OZ + (np.arange(MHt) + 0.5) * HM / MHt
Lm = LC[np.ix_(np.clip(((mz_ - FZ0) / RES).astype(int), 0, FH - 1), np.clip(((mx_ - FX0) / RES).astype(int), 0, FW - 1))]
rgb = np.zeros((MHt, MW, 3), np.float32)
for k, c in mcol.items():
    rgb[Lm == k] = c
Hm = np.array([[h_at(x, z) for x in mx_] for z in mz_])
gyy, gxx = np.gradient(Hm)
shade = np.clip(1.0 + (-gxx + gyy) * 0.18, 0.75, 1.2)
rgb *= shade[..., None]
mimg = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
md = ImageDraw.Draw(mimg)
S = MW / WM
P = lambda x, z: ((x - OX) * S, (z - OZ) * S)
for r in trails:
    md.line([P(x, z) for x, z in r["p"]], fill=(205, 190, 150), width=1)
for r in roads:
    md.line([P(x, z) for x, z in r["p"]], fill=(250, 246, 235), width=3 if r["n"] in ("main", "paved") else 2)
for b in bld:
    c, s = math.cos(b["r"]), math.sin(b["r"]); hw, hd = b["w"] / 2, b["d"] / 2
    md.polygon([P(b["p"][0] + c * u * hw - s * v * hd, b["p"][1] + s * u * hw + c * v * hd) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
               fill=(176, 64, 48) if b["type"] in ("house", "shop") else (150, 120, 100))
try:
    font = ImageFont.truetype("DejaVuSans.ttf", 9)
except Exception:
    font = ImageFont.load_default()
for nm in names:
    x, y = P(nm["x"], nm["z"])
    md.text((x + 1, y + 1), nm["n"], fill=(20, 30, 20), font=font)
    md.text((x, y), nm["n"], fill=(255, 255, 250), font=font)
md.rectangle([P(PLAY["x0"], PLAY["z0"]), P(PLAY["x1"], PLAY["z1"])], outline=(255, 255, 255), width=1)
buf = io.BytesIO(); mimg.save(buf, "JPEG", quality=86)
MAP_B64 = base64.b64encode(buf.getvalue()).decode()

# ---------------- far surroundings (real terrain of the whole 4 x 4.5 km area) ----------------
FC = 22.0
fx0, fz0 = en2g(META["area_3006"][0], META["area_3006"][3])
fx1, fz1 = en2g(META["area_3006"][2], META["area_3006"][1])
fgw, fgh = int((fx1 - fx0) / FC) + 1, int((fz1 - fz0) / FC) + 1
FXg = fx0 + np.arange(fgw) * FC
FZg = fz0 + np.arange(fgh) * FC
FXX, FZZ = np.meshgrid(FXg, FZg)
FHt = dtm_at(FXX, FZZ) - LAKE
fcol = np.zeros((fgh, fgw, 3), np.uint8)
lake_far = np.zeros((fgh, fgw), bool)
# coarse land cover for the far area straight from the polygons
FAR = np.full((fgh, fgw), 2, np.uint8)
def far_px(x, z):
    return ((x - fx0) / FC, (z - fz0) / FC)
for cls in order:
    for f in MK["features"]:
        p = f["properties"]
        if p["objekttyp"] != cls or p["layer"] not in ("mark", "sankmark"):
            continue
        geom = f["geometry"]
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        for poly in polys:
            ring = np.array([far_px(*en2g(q[0], q[1])) for q in poly[0]], np.float32)
            cv2.fillPoly(FAR, [np.round(ring * 4).astype(np.int32)], CLASSES[cls], shift=2)
noise = cv2.GaussianBlur(np.random.rand(fgh, fgw).astype(np.float32), (0, 0), 1.2)
for k, c in {1: (60, 90, 110), 2: (40, 66, 42), 3: (58, 88, 48), 4: (150, 146, 92), 5: (104, 122, 76), 6: (80, 100, 80), 7: (74, 96, 88)}.items():
    fcol[FAR == k] = c
FHt = np.where(FAR == 1, -2.5, np.maximum(FHt, 0.4))
FHt = FHt + np.where(np.isin(FAR, (2, 3)), 12.0 + noise * 10.0, 0.0)   # forest canopy silhouette on the horizon
# sink the far mesh under the detailed terrain so it never pokes through
inner = (FXX > OX + CELL) & (FXX < OX + WM - CELL) & (FZZ > OZ + CELL) & (FZZ < OZ + HM - CELL)
FHt = np.where(inner, -8.0, FHt)
far = {"ox": round(float(fx0), 1), "oz": round(float(fz0), 1), "cell": FC, "gw": fgw, "gh": fgh,
       "hgt": base64.b64encode(np.clip(np.round(FHt * 10), -32767, 32767).astype("<i2").tobytes()).decode(),
       "col": base64.b64encode(fcol.tobytes()).decode()}

# ---------------- write ----------------
data = {
    "S": 0.3, "W": round(WM, 1), "H": round(HM, 1), "ox": OX, "oz": OZ, "cell": CELL, "gw": GW, "gh": GH,
    "hbits": 16, "real": True, "play": PLAY,
    "hgt": base64.b64encode(HQ.tobytes()).decode(),
    "roads": roads, "trails": trails, "bld": bld, "trees": trees, "apples": apples,
    "jetty": {"p": [-72.0, 29.0], "r": 3.14},
    # Bolmsöbron, the ferry pier and the church are not in this part of Bolmsö: park them far outside the map
    "bridge": {"x": -9000, "z": -9000, "dirX": 0, "dirZ": -1, "len": 60, "blockDist": 40},
    "church": {"x": -9000, "z": 9000, "r": 0},
    "ferry": {"x": 9000, "z": 9000, "dirX": 0, "dirZ": 1, "len": 40, "blockDist": 28},
    "sanctuaries": sanctuaries, "foliage": foliage, "props": props, "npcs": npcs,
    "barriers": [], "buoys": buoys, "borderWalls": [], "wolves": wolves,
    "names": names, "far": far,
    "credits": "Elevation, land cover and place names (c) Lantmäteriet. Paths (c) OpenStreetMap contributors.",
}
js = ("const WORLD=" + json.dumps(data, separators=(",", ":"), ensure_ascii=False, default=lambda o: o.item())
      + ';\nconst BIOME_IMG="data:image/png;base64,' + BIOME_B64 + '";\nconst MAP_IMG="data:image/jpeg;base64,' + MAP_B64 + '";\n')
OUT.write_text(js, encoding="utf-8")
mimg.resize((MW * 2, MHt * 2)).save(ROOT / ".map_preview.png")
print(f"wrote {OUT.relative_to(ROOT)}: {len(js) / 1e6:.2f} MB · {len(apples)} apples, {len(npcs)} npcs, {len(wolves)} wolves, "
      f"{len(props)} props, {len(names)} names, far grid {fgw}x{fgh}")
