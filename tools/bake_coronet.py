"""Bake the Coronet 32 Oceanfarer CAD (assets/coronet/Coronet_32_Oceanfarer.stl, exported from the owner's Fusion
design, millimetres, x = bow, y = port, z = up, keel at z = 0) into src/coronetdata.js.
Each face gets a paint colour from the owner's photo (white hull, dark sheer and boot stripes, sage deck and cabin top,
cream cabin sides, windows with curtains, stainless rails), smooth normals with a 40 degree crease, and the game frame:
x = port, y = up (0 = waterline), z = bow.
Run: python3 tools/bake_coronet.py && python3 tools/build.py
"""
import base64, json, pathlib, struct
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
WL = 0.5          # waterline height above the keel (m)
Z0 = 4.6          # game z = cad x - Z0 (transom at -4.6, stem at +5.15)
PAL = {
    'white': [0.97, 0.97, 0.95], 'stripe': [0.12, 0.13, 0.14], 'bottom': [0.2, 0.24, 0.3], 'sage': [0.63, 0.71, 0.62],
    'cream': [0.94, 0.91, 0.8], 'steel': [0.84, 0.86, 0.88], 'curtain': [0.76, 0.8, 0.83], 'alu': [0.48, 0.51, 0.55],
    'glass': [0.42, 0.52, 0.58], 'dark': [0.3, 0.32, 0.34], 'red': [0.9, 0.1, 0.08], 'green': [0.1, 0.75, 0.2],
    'fitting': [0.92, 0.92, 0.9], 'floor': [0.6, 0.64, 0.58],
}
NAMES = list(PAL)
MATTE = {'dark', 'red', 'green', 'floor'}


def load():
    f = (ROOT / 'assets/coronet/Coronet_32_Oceanfarer.stl').read_bytes()
    n = struct.unpack('<I', f[80:84])[0]
    d = np.frombuffer(f[84:84 + n * 50], dtype=np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]))
    return d['v'].astype(np.float64) / 1000.0, d['a'].copy()


def components(V):
    key = np.round(V.reshape(-1, 3) * 1000).astype(np.int64)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1, 3)
    par = np.arange(len(u))
    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    for t in inv:
        a = find(t[0]); par[find(t[1])] = a; par[find(t[2])] = a
    roots = np.array([find(i) for i in range(len(u))])
    return roots[inv[:, 0]], inv, u


def main():
    V, A = load()
    comp, inv, U = components(V)
    C = V.mean(1)
    N = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]); area = np.linalg.norm(N, axis=1); N = N / np.maximum(area[:, None], 1e-12)
    hull_id = np.bincount(comp).argmax()
    # sheer and half beam along the hull
    H = V[comp == hull_id].reshape(-1, 3)
    bins = np.arange(0, 9.76, 0.25); sheer = []; hb = []
    for x in bins:
        s = H[(H[:, 0] >= x - 0.2) & (H[:, 0] < x + 0.2)]
        ay = np.abs(s[:, 1]); m = ay.max(); hb.append(m); sheer.append(s[ay > m - 0.06][:, 2].max())
    sheerF = lambda x: np.interp(x, bins, sheer); hbF = lambda x: np.interp(x, bins, hb)
    cab_id = np.argsort(np.bincount(comp))[-2]
    col = np.empty(len(V), dtype=object)
    for c in np.unique(comp):
        m = np.where(comp == c)[0]
        lo, hi = V[m].reshape(-1, 3).min(0), V[m].reshape(-1, 3).max(0); ext = np.sort(hi - lo)
        for i in m:
            x, y, z = C[i]; n = N[i]
            if A[i] == 4311: col[i] = 'red'; continue
            if A[i] == 8776: col[i] = 'green'; continue
            if A[i] == 30653: col[i] = 'glass'; continue
            if A[i] == 32768: col[i] = 'curtain' if abs(n[1]) > 0.75 else 'alu'; continue
            if c == hull_id:
                sh = sheerF(x); out = abs(y) > hbF(x) - 0.3 and (n[1] * np.sign(y) > 0.25 or (x > 7.5 and n[0] > 0.2))
                if n[2] > 0.55 and z > sh - 0.14: col[i] = 'sage'
                elif n[2] > 0.55: col[i] = 'floor'
                elif z < WL - 0.04 and (out or n[2] < -0.2 or x < 0.05): col[i] = 'bottom'
                elif out or x < 0.05:
                    col[i] = 'white'   # the sheer stripe and boot line are drawn as clean bands in src/coronet.js
                else: col[i] = 'white'
            elif c == cab_id:
                col[i] = 'sage' if (n[2] > 0.5 or z > 2.34) else 'cream'
            elif lo[0] < 0.45 and hi[2] < 0.62: col[i] = 'dark'                     # outdrives
            elif (lo[0] > 3.75 and hi[0] < 4.25 and hi[2] > 2.8): col[i] = 'dark'   # helm seat
            elif ext[1] < 0.1: col[i] = 'steel'                                     # rails, stanchions, frames
            else: col[i] = 'fitting'
    # drop the CAD's steering wheel (the game draws one that turns)
    wheel = [c for c in np.unique(comp) if (comp == c).sum() == 76]
    keep = ~np.isin(comp, wheel)
    # smooth normals with a crease
    cos_c = np.cos(np.radians(40))
    from collections import defaultdict
    vf = defaultdict(list)
    for f in np.where(keep)[0]:
        for k in range(3): vf[inv[f, k]].append(f)
    out = {'matte': ([], []), 'gloss': ([], [])}
    vmap = {'matte': {}, 'gloss': {}}
    for f in np.where(keep)[0]:
        grp = 'matte' if col[f] in MATTE else 'gloss'
        P, I = out[grp]
        tri = []
        for k in range(3):
            vi = inv[f, k]
            nb = [g for g in vf[vi] if comp[g] == comp[f] and np.dot(N[g], N[f]) > cos_c]
            nn = sum(N[g] * area[g] for g in nb); nn = nn / (np.linalg.norm(nn) or 1)
            q = (vi, tuple(np.round(nn * 100).astype(int)), col[f])
            if q not in vmap[grp]:
                p = U[vi] / 1000.0
                vmap[grp][q] = len(P)
                # game frame: x = port (cad y), y = up from the waterline, z = bow
                P.append([p[1], p[2] - WL, p[0] - Z0, nn[1], nn[2], nn[0], NAMES.index(col[f])])
            tri.append(vmap[grp][q])
        I.append(tri)
    # hull half width at the boot line and just under the sheer, from plane cuts through the hull triangles
    def cut(zc):
        T = V[comp == hull_id]; res = {}
        for t in T:
            zs = t[:, 2]
            if zs.min() > zc or zs.max() < zc: continue
            pts = []
            for a, b in ((0, 1), (1, 2), (2, 0)):
                za, zb = t[a, 2], t[b, 2]
                if (za - zc) * (zb - zc) <= 0 and za != zb:
                    f = (zc - za) / (zb - za); pts.append(t[a] + (t[b] - t[a]) * f)
            for p in pts:
                k = int(round(p[0] / 0.25)); res[k] = max(res.get(k, 0), abs(p[1]))
        return res
    boot = cut(WL + 0.03)
    bands = []
    for k, x in enumerate(bins):
        kk = int(round(x / 0.25))
        sh = sheerF(x); top = cut_cache.setdefault(round(sh - 0.05, 2), cut(sh - 0.05)) if False else None
        bands.append([round(float(x - Z0), 3), round(float(boot.get(kk, 0)), 3)])
    data = {'pal': [PAL[k] for k in NAMES], 'boot': bands, 'sheer': [[round(float(b - Z0), 3), round(float(s - WL), 3), round(float(h), 3)] for b, s, h in zip(bins, sheer, hb)]}
    for grp, (P, I) in out.items():
        P = np.array(P); I = np.array(I, dtype=np.uint16 if len(P) < 65536 else np.uint32)
        # winding: make the geometric normal agree with the stored smooth normal
        a, b, c = P[I[:, 0], :3], P[I[:, 1], :3], P[I[:, 2], :3]
        fn = np.cross(b - a, c - a); sn = P[I[:, 0], 3:6] + P[I[:, 1], 3:6] + P[I[:, 2], 3:6]
        flip = (fn * sn).sum(1) < 0; I[flip] = I[flip][:, [0, 2, 1]]
        data[grp] = {'n': len(P), 'pos': base64.b64encode(np.round(P[:, :3] * 1000).astype(np.int16).tobytes()).decode(),
                     'nrm': base64.b64encode(np.clip(np.round(P[:, 3:6] * 127), -127, 127).astype(np.int8).tobytes()).decode(),
                     'col': base64.b64encode(P[:, 6].astype(np.uint8).tobytes()).decode(),
                     'idx': base64.b64encode(I.tobytes()).decode(), 'i32': I.dtype == np.uint32}
        print(grp, len(P), 'verts', len(I), 'tris')
    from collections import Counter
    print(Counter(col[keep]))
    js = '// Generated by tools/bake_coronet.py from assets/coronet/Coronet_32_Oceanfarer.stl (the owner\'s Fusion design)\nconst CORDATA = ' + json.dumps(data, separators=(',', ':')) + ';\n'
    (ROOT / 'src/coronetdata.js').write_text(js)
    print('src/coronetdata.js', len(js) // 1024, 'KB')


if __name__ == '__main__':
    main()
