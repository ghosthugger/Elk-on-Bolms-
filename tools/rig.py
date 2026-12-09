"""Skeleton helpers for the character bake: rest pose, clips by joint name, CPU skinning (mirrors src/skin.js)."""
import copy, numpy as np
from gltf_read import GLB, trs, parents, world, qmat

def quat_from_mat(R):
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1) * 2; return np.array([(R[2,1]-R[1,2])/s, (R[0,2]-R[2,0])/s, (R[1,0]-R[0,1])/s, 0.25*s])
    i = int(np.argmax([R[0,0], R[1,1], R[2,2]]))
    if i == 0:
        s = np.sqrt(1 + R[0,0] - R[1,1] - R[2,2]) * 2; return np.array([0.25*s, (R[0,1]+R[1,0])/s, (R[0,2]+R[2,0])/s, (R[2,1]-R[1,2])/s])
    if i == 1:
        s = np.sqrt(1 + R[1,1] - R[0,0] - R[2,2]) * 2; return np.array([(R[0,1]+R[1,0])/s, 0.25*s, (R[1,2]+R[2,1])/s, (R[0,2]-R[2,0])/s])
    s = np.sqrt(1 + R[2,2] - R[0,0] - R[1,1]) * 2; return np.array([(R[0,2]+R[2,0])/s, (R[1,2]+R[2,1])/s, 0.25*s, (R[1,0]-R[0,1])/s])

def decompose(M):
    t = M[:3, 3].copy(); A = M[:3, :3]
    s = np.linalg.norm(A, axis=0); R = A / s
    if np.linalg.det(R) < 0: s[0] = -s[0]; R[:, 0] = -R[:, 0]
    q = quat_from_mat(R); q /= np.linalg.norm(q)
    return t, q, s

def compose(t, q, s):
    M = np.eye(4); M[:3, :3] = qmat(q) * np.asarray(s)[None, :]; M[:3, 3] = t; return M

class Rig:
    """Joints of one skin; rest locals relative to the parent joint (the root's local includes everything above it)."""
    def __init__(self, path, mesh_node=None, rest_overrides=None):
        self.g = g = GLB(path); j = g.j
        if mesh_node is None:
            mesh_node = next(k for k, n in enumerate(j['nodes']) if 'mesh' in n and 'skin' in n)
        self.mesh_node = mesh_node
        skin = j['skins'][j['nodes'][mesh_node]['skin']]
        self.jn = list(skin['joints'])
        self.names = [j['nodes'][k].get('name', str(k)) for k in self.jn]
        self.ibm = g.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(np.float64)
        nodes = copy.deepcopy(j['nodes'])
        for k, v in (rest_overrides or {}).items(): nodes[k].update(v)
        jj = dict(j); jj['nodes'] = nodes
        W = world(jj, {k: trs(n) for k, n in enumerate(nodes)})
        P = parents(j); idx = {k: i for i, k in enumerate(self.jn)}
        self.parent = []
        for k in self.jn:
            p = P.get(k)
            while p is not None and p not in idx: p = P.get(p)
            self.parent.append(idx[p] if p is not None else -1)
        # order so parents come first
        order = []; seen = set()
        def visit(i):
            if i in seen: return
            if self.parent[i] >= 0: visit(self.parent[i])
            seen.add(i); order.append(i)
        for i in range(len(self.jn)): visit(i)
        self.order = order
        self.restW = [W[k] for k in self.jn]
        self.rest = []
        for i, k in enumerate(self.jn):
            p = self.parent[i]
            L = W[k] if p < 0 else np.linalg.inv(W[self.jn[p]]) @ W[k]
            self.rest.append(decompose(L))
        prim = j['meshes'][j['nodes'][mesh_node]['mesh']]['primitives']
        self.prims = prim

    def mesh(self):
        g = self.g; out = {k: [] for k in ('pos', 'nrm', 'uv', 'jnt', 'wgt', 'idx')}; base = 0
        for p in self.prims:
            A = p['attributes']; P = g.acc(A['POSITION']).astype(np.float64)
            out['pos'].append(P); out['nrm'].append(g.acc(A['NORMAL']).astype(np.float64))
            out['uv'].append(g.acc(A['TEXCOORD_0']).astype(np.float64) if 'TEXCOORD_0' in A else np.zeros((len(P), 2)))
            out['jnt'].append(g.acc(A['JOINTS_0']).astype(int)); w = g.acc(A['WEIGHTS_0']).astype(np.float64)
            out['wgt'].append(w / np.maximum(w.sum(1, keepdims=True), 1e-9))
            out['idx'].append(g.acc(p['indices']).reshape(-1).astype(np.int64) + base); base += len(P)
        return {k: np.concatenate(v) for k, v in out.items()}

    def worlds(self, locals_):
        W = [None] * len(self.jn)
        for i in self.order:
            p = self.parent[i]; W[i] = locals_[i] if p < 0 else W[p] @ locals_[i]
        return W

    def rest_locals(self):
        return [compose(*r) for r in self.rest]

    def skin(self, m, locals_):
        W = self.worlds(locals_)
        JM = np.stack([W[i] @ self.ibm[i] for i in range(len(W))])
        Ph = np.c_[m['pos'], np.ones(len(m['pos']))]; out = np.zeros((len(Ph), 4))
        for k in range(4): out += m['wgt'][:, k:k+1] * np.einsum('nij,nj->ni', JM[m['jnt'][:, k]], Ph)
        return out[:, :3]

def clip_tracks(path, names, fps=15):
    """Sample an animation file onto this rig's joint names: returns dur, frames, {joint: (q[n,4], t[n,3] or None)}."""
    g = GLB(path); j = g.j; a = j['animations'][0]
    byname = {}
    for c in a['channels']:
        nm = j['nodes'][c['target']['node']].get('name'); s = a['samplers'][c['sampler']]
        byname.setdefault(nm, {})[c['target']['path']] = (g.acc(s['input'])[:, 0].astype(np.float64), g.acc(s['output']).astype(np.float64))
    dur = max(float(v[0][-1]) for d in byname.values() for v in d.values())
    n = max(2, int(round(dur * fps)) + 1); ts = np.linspace(0, dur, n)
    def samp(T, V, t, quat):
        if len(T) == 1: return V[0]
        k = np.searchsorted(T, t) ; k = min(max(k, 1), len(T) - 1)
        f = np.clip((t - T[k-1]) / max(T[k] - T[k-1], 1e-9), 0, 1)
        a0, a1 = V[k-1], V[k]
        if quat and np.dot(a0, a1) < 0: a1 = -a1
        v = a0 * (1 - f) + a1 * f
        return v / np.linalg.norm(v) if quat else v
    tracks = {}
    for nm in names:
        if nm not in byname: continue
        d = byname[nm]
        q = np.stack([samp(*d['rotation'], t, True) for t in ts]) if 'rotation' in d else None
        tr = np.stack([samp(*d['translation'], t, False) for t in ts]) if 'translation' in d else None
        tracks[nm] = (q, tr)
    return dur, n, tracks

def cluster_decimate(m, cell):
    """Vertex-clustering simplification (keeps skin data of the vertex nearest each cluster centre)."""
    P = m['pos']; key = np.floor(P / cell).astype(np.int64)
    # split clusters by normal hemisphere too, so thin parts (fingers, ears) keep both sides
    nb = (m['nrm'] @ np.array([1.0, 0.0, 0.0]) > 0).astype(np.int64) + 2 * (m['nrm'] @ np.array([0.0, 0.0, 1.0]) > 0) + 4 * (m['nrm'][:, 1] > 0)
    uniq, inv = np.unique(np.c_[key, nb], axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    n = len(uniq)
    cen = np.zeros((n, 3)); np.add.at(cen, inv, P); cnt = np.bincount(inv, minlength=n)[:, None]; cen /= cnt
    d = np.linalg.norm(P - cen[inv], axis=1)
    rep = np.full(n, -1); best = np.full(n, np.inf)
    for i in np.argsort(d)[::-1]: rep[inv[i]] = i
    nrm = np.zeros((n, 3)); np.add.at(nrm, inv, m['nrm']); nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    out = {'pos': cen, 'nrm': nrm, 'uv': m['uv'][rep], 'jnt': m['jnt'][rep], 'wgt': m['wgt'][rep]}
    f = inv[m['idx'].reshape(-1, 3)]
    keep = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    f = f[keep]
    f = np.unique(np.sort(f, axis=1), axis=0, return_index=True)[1]
    ff = inv[m['idx'].reshape(-1, 3)][keep][np.sort(f)]
    out['idx'] = ff.reshape(-1)
    return out
