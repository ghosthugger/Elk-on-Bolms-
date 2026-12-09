"""Bake the elk (moose) and the human mannequins + clips into src/skindata.js for the CPU skinning in src/skin.js.

Run: python3 tools/bake_characters.py   (then tools/build.py)
Sources and licences: assets/characters/CREDITS.md
"""
import base64, io, json, pathlib, sys
import numpy as np
from PIL import Image
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from rig import Rig, clip_tracks, compose, cluster_decimate
from gltf_read import GLB

ROOT = pathlib.Path(__file__).resolve().parent.parent
A = ROOT / "assets" / "characters"
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def pack_mesh(m, nJ):
    nV = len(m["pos"])
    w = np.round(m["wgt"] * 255).astype(np.int32)
    w[np.arange(nV), np.argmax(w, 1)] += 255 - w.sum(1)            # weights sum to exactly 255
    idx = m["idx"].astype(np.uint16 if nV < 65536 else np.uint32)
    return {"nV": nV, "nI": len(idx), "pos": b64(m["pos"].astype(np.float32)),
            "nrm": b64(np.clip(np.round(m["nrm"] * 127), -127, 127).astype(np.int8)),
            "uv": b64(np.round(np.clip(m["uv"], 0, 1) * 65535).astype(np.uint16)),
            "jnt": b64(m["jnt"].astype(np.uint8)), "wgt": b64(w.astype(np.uint8)), "idx": b64(idx), "i32": nV >= 65536}


def pack_rig(R, keep):
    """Skeleton restricted to joints in `keep` (indices into R.jn, parents first)."""
    remap = {o: n for n, o in enumerate(keep)}
    def kept_parent(i):
        p = R.parent[i]
        while p >= 0 and p not in remap: p = R.parent[p]
        return p
    parent, T, Q, S, IBM = [], [], [], [], []
    W = R.worlds(R.rest_locals())
    for o in keep:
        p = kept_parent(o)
        L = W[o] if p < 0 else np.linalg.inv(W[p]) @ W[o]
        from rig import decompose
        t, q, s = decompose(L)
        parent.append(remap[p] if p >= 0 else -1); T += list(t); Q += list(q); S += list(s)
        IBM.append(R.ibm[o].T.reshape(-1))                          # column-major for JS
    return {"nJ": len(keep), "parent": parent, "names": [R.names[o] for o in keep],
            "t": b64(np.array(T, np.float32)), "q": b64(np.array(Q, np.float32)), "s": b64(np.array(S, np.float32)),
            "ibm": b64(np.array(IBM, np.float32))}, remap


def pack_clip(path, R, keep, fps, loop=True, drop_root_xz=True, scale_t=1.0):
    names = [R.names[o] for o in keep]
    dur, n, tr = clip_tracks(path, names, fps)
    jq, q, jt, t = [], [], [], []
    for k, nm in enumerate(names):
        if nm not in tr: continue
        qq, tt = tr[nm]
        if qq is not None:
            for f in range(1, n):                                    # keep consecutive quats in one hemisphere
                if np.dot(qq[f], qq[f - 1]) < 0: qq[f] = -qq[f]
            jq.append(k); q.append(qq)
        if tt is not None and np.ptp(tt, axis=0).max() > 1e-4:
            jt.append(k); t.append(tt * scale_t)
    q = np.stack(q, 1) if q else np.zeros((n, 0, 4))
    out = {"dur": round(dur, 4), "n": n, "jq": jq, "q": b64(np.round(q * 32767).astype(np.int16)), "loop": loop}
    if jt:
        out["jt"] = jt; out["t"] = b64(np.stack(t, 1).astype(np.float32))
    return out


def jpeg(img, size, q=86):
    im = img.convert("RGB")
    if size: im = im.resize((size, size), Image.LANCZOS)
    bio = io.BytesIO(); im.save(bio, "JPEG", quality=q, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(bio.getvalue()).decode()


# ------------------------------------------------------------------ elk
def bake_elk():
    g = GLB(A / "moose.glb"); j = g.j
    an = j["animations"][0]
    # rest pose = first frame of the idle clip (the file's own default pose has the head turned)
    over = {}
    for c in an["channels"]:
        s = an["samplers"][c["sampler"]]; v = g.acc(s["output"])[0]
        over.setdefault(c["target"]["node"], {})[c["target"]["path"]] = [float(x) for x in v]
    R = Rig(A / "moose.glb", mesh_node=55, rest_overrides=over)
    m = R.mesh()
    keep = list(R.order)
    rig, remap = pack_rig(R, keep)
    m["jnt"] = np.vectorize(lambda o: remap[o])(m["jnt"])
    X = m["pos"]; print("elk verts", len(X), "bbox", X.min(0).round(2), X.max(0).round(2))
    img = Image.open(io.BytesIO(g.b[j["bufferViews"][j["images"][0]["bufferView"]]["byteOffset"]:][:j["bufferViews"][j["images"][0]["bufferView"]]["byteLength"]]))
    idle = pack_clip(A / "moose.glb", R, keep, fps=10)
    return dict(rig, mesh=pack_mesh(m, len(keep)), tex=jpeg(img, 1024, 88), clips={"idle": idle},
                credit="Elk: 'Low Poly: Moose - Anim Test' by Ulrik Langvandsbråten (CC BY 4.0)")


# ------------------------------------------------------------------ humans
CLIPS = {"walk": "walk", "walkF": "walk-female", "jog": "jog", "run": "run-female", "idle": "idle-a",
         "talk": "idle-talking", "swim": "swim-fwd", "sit": "sitting-idle", "fish": "fishing-reel"}
REG = dict(skin=0, shirt=1, forearm=2, trousers=3, shoes=4, hair=5, shin=6, beard=7, hands=8)


def bake_human(fname):
    R = Rig(A / fname)
    m = R.mesh()
    m = cluster_decimate(m, 0.0035)                                  # weld the split seams (keeps the shape)
    names = R.names
    skip = lambda n: any(k in n for k in ("index", "middle", "pinky", "ring", "thumb", "leaf"))
    keep = [o for o in R.order if not skip(names[o])]
    rig, remap = pack_rig(R, keep)
    # finger / leaf weights go to the nearest kept ancestor (hand, head, foot)
    def up(o):
        while o not in remap: o = R.parent[o]
        return remap[o]
    J = np.vectorize(up)(m["jnt"])
    W = m["wgt"].copy()
    # merge duplicate joint slots
    for a in range(4):
        for b in range(a + 1, 4):
            same = J[:, a] == J[:, b]; W[same, a] += W[same, b]; W[same, b] = 0
    m["jnt"], m["wgt"] = J, W
    kn = rig["names"]
    dom = np.array([kn[J[i, np.argmax(W[i])]] for i in range(len(J))])
    P = m["pos"]
    Wr = R.worlds(R.rest_locals()); nm = {n: i for i, n in enumerate(names)}
    pel_y = Wr[nm["pelvis"]][1, 3]; waist = pel_y + 0.07
    reg = np.zeros(len(P), np.uint8)
    for i, d in enumerate(dom):
        y = P[i, 1]
        if d.startswith(("foot", "ball")): r = "shoes"
        elif d.startswith("calf"): r = "shin"
        elif d.startswith("thigh"): r = "trousers"
        elif d in ("pelvis", "spine_01", "root"): r = "trousers" if y < waist else "shirt"
        elif d.startswith(("spine", "clavicle", "upperarm")): r = "shirt"
        elif d.startswith("lowerarm"): r = "forearm"
        elif d.startswith("hand"): r = "hands"
        elif d.startswith("neck"): r = "skin"
        else: r = "skin"
        reg[i] = REG[r]
    hd = np.isin(dom, ["head"])
    H = P[hd]; y0, y1 = H[:, 1].min(), H[:, 1].max(); z0, z1 = H[:, 2].min(), H[:, 2].max(); xw = np.abs(H[:, 0]).max()
    h = y1 - y0; zc = (z0 + z1) / 2; dz = z1 - z0
    for i in np.where(hd)[0]:
        x, y, z = P[i]; fy = (y - y0) / h; fz = (z - zc) / dz
        if fy > 0.80 or (fz < -0.12 and fy > 0.38) or (abs(x) > 0.78 * xw and fy > 0.55 and fz < 0.2): reg[i] = REG["hair"]
        elif fz > 0.05 and 0.1 < fy < 0.36: reg[i] = REG["beard"]
    # eyes in rest space (front-most head surface at eye height)
    eyes = []
    for sx in (-1, 1):
        ey = y0 + 0.58 * h; ex = sx * 0.031
        sel = hd & (np.abs(P[:, 1] - ey) < 0.02) & (np.abs(P[:, 0] - ex) < 0.02)
        ez = P[sel, 2].max() if sel.any() else z1
        eyes.append([round(float(ex), 4), round(float(ey), 4), round(float(ez - 0.006), 4)])
    m["jnt"] = J
    out = dict(rig, mesh=pack_mesh(m, len(keep)), reg=b64(reg),
               head={"j": kn.index("head"), "y0": round(float(y0), 4), "y1": round(float(y1), 4), "z0": round(float(z0), 4), "z1": round(float(z1), 4), "xw": round(float(xw), 4), "eyes": eyes},
               hands={k: {"j": kn.index(k), "p": [round(float(v), 4) for v in Wr[nm[k]][:3, 3]]} for k in ("hand_l", "hand_r")},
               feet={k: [round(float(v), 4) for v in Wr[nm[k]][:3, 3]] for k in ("foot_l", "foot_r")},
               pelvisY=round(float(pel_y), 4), height=round(float(P[:, 1].max()), 4))
    print(fname, "verts", len(P), "tris", len(m["idx"]) // 3, "joints", len(keep), "height", out["height"])
    return out, R, keep


def main():
    data = {"elk": bake_elk()}
    man, Rm, keepm = bake_human("human_male.glb")
    woman, Rw, keepw = bake_human("human_female.glb")
    clips = {}
    for k, f in CLIPS.items():
        clips[k] = pack_clip(A / "human_anims" / f"{f}.glb", Rm, keepm, fps=20)
    data["man"] = man; data["woman"] = woman; data["humanClips"] = clips
    data["humanCredit"] = "People: Quaternius / Mesh2Motion mannequins and animations (CC0)"
    js = "// Generated by tools/bake_characters.py; sources and licences in assets/characters/CREDITS.md\nconst SKDATA = " + json.dumps(data, separators=(",", ":")) + ";\n"
    (ROOT / "src" / "skindata.js").write_text(js)
    print("src/skindata.js", len(js) // 1024, "KB")


if __name__ == "__main__":
    main()
