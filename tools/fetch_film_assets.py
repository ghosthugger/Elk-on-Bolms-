"""Download the intro film's extra graphics from Poly Haven (CC0) and pack them into assets/textures/film/.

The game fetches these files one by one while the film (src/flyover.js) is already playing, and frees them from
memory when it ends. They live under assets/textures because that is what the site publishes.

- <sky>.jpg / <sky>_s.jpg: the upper half of a panorama, 4096 x 1024, and 2048 x 512 for phones
- <model>.jpg: the model's colour, darkened by its ambient occlusion
- <model>.bin: 'FLM1', vertex count, index count (uint32), then the lowest corner (3 float32) and size (float32) of the
  bounding cube, then per vertex: position (3 uint16, fraction of the cube), normal (3 int8) and a spare byte,
  uv (2 float32); then the indices (uint32). Little-endian throughout, metres, y up.

Run: python3 tools/fetch_film_assets.py   (needs tools/requirements.txt and `pip install requests`)
"""
import io, json, pathlib, struct
import numpy as np
import requests
from PIL import Image
from gltf_read import GLB, trs, world

OUT = pathlib.Path(__file__).resolve().parent.parent / 'assets/textures/film'
API = 'https://api.polyhaven.com/files/'
UA = {'User-Agent': 'ElkOnBolmso-AssetFetch/1.0'}
SKIES = {'sky_day': 'kloppenheim_06_puresky', 'sky_night': 'qwantani_moonrise_puresky'}
MODELS = ['rock_moss_set_01', 'tree_stump_01', 'wicker_basket_01', 'wine_barrel_01', 'wooden_crate_01', 'wooden_bucket_02',
          'rusted_spade_01', 'watering_can_metal_01', 'garden_gnome', 'vintage_binocular', 'vintage_video_camera']


def get(url):
    r = requests.get(url, headers=UA, timeout=180)
    r.raise_for_status()
    return r.content


def files(asset):
    return json.loads(get(API + asset))


class Gltf(GLB):
    def __init__(self, j, b):
        self.j, self.b = j, b


def sky(name, asset):
    im = Image.open(io.BytesIO(get(files(asset)['tonemapped']['url']))).convert('RGB')
    im = im.crop((0, 0, im.width, im.height // 2))
    im.resize((4096, 1024), Image.LANCZOS).save(OUT / f'{name}.jpg', quality=88)
    im.resize((2048, 512), Image.LANCZOS).save(OUT / f'{name}_s.jpg', quality=85)


def model(name):
    f = files(name)['gltf']['1k']['gltf']
    j = json.loads(get(f['url']))
    inc = {k: v['url'] for k, v in f['include'].items()}
    g = Gltf(j, get(inc[j['buffers'][0]['uri']]))
    W = world(j, [trs(n) for n in j['nodes']])
    P, N, T, I, images, base = [], [], [], [], set(), 0
    for k, node in enumerate(j['nodes']):
        if 'mesh' not in node:
            continue
        for pr in j['meshes'][node['mesh']]['primitives']:
            a = pr['attributes']
            p, n = g.acc(a['POSITION']), g.acc(a['NORMAL'])
            M = W[k]
            P.append(p @ M[:3, :3].T + M[:3, 3])
            n = n @ np.linalg.inv(M[:3, :3])
            N.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9))
            T.append(g.acc(a['TEXCOORD_0']).astype('<f4'))
            I.append(g.acc(pr['indices']).ravel().astype(np.uint32) + base)
            base += len(p)
            m = j['materials'][pr['material']]
            tex = m['pbrMetallicRoughness']['baseColorTexture']['index']
            images.add((j['images'][j['textures'][tex]['source']]['uri'],
                        j['images'][j['textures'][m['occlusionTexture']['index']]['source']]['uri'] if 'occlusionTexture' in m else None))
    assert len(images) == 1, f'{name} has {len(images)} materials; the packer takes one'
    P, N, T, I = (np.concatenate(x) for x in (P, N, T, I))
    # stand it on the ground, centred
    lo, hi = P.min(0), P.max(0)
    P -= [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
    lo = P.min(0)
    size = float((P.max(0) - lo).max())
    v = np.zeros(len(P), dtype=[('p', '<u2', 3), ('n', 'i1', 3), ('_', 'i1'), ('t', '<f4', 2)])
    v['p'] = np.round((P - lo) / size * 65535)
    v['n'] = np.round(N * 127)
    v['t'] = T
    (OUT / f'{name}.bin').write_bytes(b'FLM1' + struct.pack('<II4f', len(P), len(I), *lo, size) + v.tobytes() + I.astype('<u4').tobytes())
    diff, ao = images.pop()
    c = Image.open(io.BytesIO(get(inc[diff]))).convert('RGB')
    if ao:
        a = np.asarray(Image.open(io.BytesIO(get(inc[ao]))).convert('RGB').resize(c.size))[..., :1].astype(np.float32) / 255
        c = Image.fromarray((np.asarray(c) * (0.35 + 0.65 * a)).astype(np.uint8))
    c.save(OUT / f'{name}.jpg', quality=84)
    print(f'{name}: {len(I) // 3} triangles, {np.round(P.max(0) - lo, 2)} m')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name, asset in SKIES.items():
        sky(name, asset)
    for name in MODELS:
        model(name)
    total = sum(p.stat().st_size for p in OUT.iterdir())
    print(f'{total / 1e6:.1f} MB in {OUT}')
