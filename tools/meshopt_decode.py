"""Minimal Python decoder for glTF EXT_meshopt_compression (ATTRIBUTES mode, v0) + filters, written from the public spec."""
import numpy as np, json, struct

def _bytes_group(data, pos, bits, out):
    if bits == 0:
        out[:] = 0; return pos
    if bits == 3:
        out[:] = np.frombuffer(data, np.uint8, 16, pos); return pos + 16
    nb = 2 if bits == 1 else 4
    per = 8 // nb; packed = 16 // per
    extra = pos + packed; sentinel = (1 << nb) - 1; k = 0
    for b in data[pos:pos + packed]:
        for s in range(per):
            v = (b >> (8 - nb * (s + 1))) & sentinel
            if v == sentinel:
                v = data[extra]; extra += 1
            out[k] = v; k += 1
    return extra

def _decode_bytes(data, pos, n):
    groups = n // 16; hs = (groups + 3) // 4
    hdr = data[pos:pos + hs]; pos += hs
    buf = np.zeros(n, np.uint8)
    for i in range(groups):
        bits = (hdr[i // 4] >> ((i % 4) * 2)) & 3
        pos = _bytes_group(data, pos, bits, buf[i * 16:(i + 1) * 16])
    return buf, pos

def decode_attributes(src, count, stride):
    data = bytes(src)
    assert data[0] == 0xA0, hex(data[0])
    last = np.frombuffer(data[-stride:], np.uint8).copy()
    out = np.zeros((count, stride), np.uint8)
    block = min((8192 // stride) & ~15, 256)
    pos = 1
    for v0 in range(0, count, block):
        bc = min(block, count - v0); aligned = (bc + 15) & ~15
        for k in range(stride):
            buf, pos = _decode_bytes(data, pos, aligned)
            d = buf[:bc].astype(np.int32)
            dz = np.where(d & 1, ~(d >> 1), d >> 1)
            vals = (np.cumsum(dz) + int(last[k])) & 255
            out[v0:v0 + bc, k] = vals
            last[k] = vals[-1]
    return out.reshape(-1)

def filter_exponential(raw):
    v = np.frombuffer(raw.tobytes(), np.int32)
    e = v >> 24; m = (v << 8) >> 8
    return np.ldexp(m.astype(np.float64), e).astype(np.float32).tobytes()

def filter_quaternion(raw):
    d = np.frombuffer(raw.tobytes(), np.int16).reshape(-1, 4).astype(np.int32)
    sf = d[:, 3] | 3; ss = (1 / np.sqrt(2)) / sf
    x, y, z = d[:, 0] * ss, d[:, 1] * ss, d[:, 2] * ss
    w = np.sqrt(np.clip(1 - x * x - y * y - z * z, 0, None))
    r = lambda f: np.where(f >= 0, (f * 32767 + 0.5).astype(np.int32), (f * 32767 - 0.5).astype(np.int32))
    qc = d[:, 3] & 3
    o = np.zeros_like(d)
    idx = np.arange(len(d))
    o[idx, (qc + 1) & 3] = r(x); o[idx, (qc + 2) & 3] = r(y); o[idx, (qc + 3) & 3] = r(z); o[idx, qc] = r(w)
    return o.astype(np.int16).tobytes()

def filter_octahedral(raw, stride):
    if stride == 4:
        d = np.frombuffer(raw.tobytes(), np.int8).reshape(-1, 4).astype(np.float64); mx = 127
    else:
        d = np.frombuffer(raw.tobytes(), np.int16).reshape(-1, 4).astype(np.float64); mx = 32767
    one = d[:, 2]
    x = d[:, 0] / one; y = d[:, 1] / one; z = 1 - np.abs(x) - np.abs(y)
    t = np.clip(-z, 0, None)
    x = x - np.where(x >= 0, t, -t); y = y - np.where(y >= 0, t, -t)
    l = np.sqrt(x * x + y * y + z * z)
    o = d.copy(); o[:, 0] = np.round(x / l * mx); o[:, 1] = np.round(y / l * mx); o[:, 2] = np.round(z / l * mx)
    return o.astype(np.int8 if stride == 4 else np.int16).tobytes()

def decompress_glb(path, out_path):
    d = open(path, 'rb').read(); jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + jl]); b = d[20 + jl + 8:]
    parts = []; off = 0
    for bv in j['bufferViews']:
        ext = (bv.get('extensions') or {}).get('EXT_meshopt_compression')
        if ext:
            src = b[ext.get('byteOffset', 0):ext.get('byteOffset', 0) + ext['byteLength']]
            assert ext.get('mode', 'ATTRIBUTES') == 'ATTRIBUTES', ext
            raw = decode_attributes(src, ext['count'], ext['byteStride'])
            f = ext.get('filter', 'NONE')
            data = filter_exponential(raw) if f == 'EXPONENTIAL' else filter_quaternion(raw) if f == 'QUATERNION' else filter_octahedral(raw, ext['byteStride']) if f == 'OCTAHEDRAL' else raw.tobytes()
            bv.pop('extensions'); 
            if 'byteStride' in bv and bv['byteStride'] != ext['byteStride']: bv.pop('byteStride')
        else:
            data = b[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        bv['buffer'] = 0; bv['byteOffset'] = off; bv['byteLength'] = len(data)
        pad = (-len(data)) % 4; parts.append(data + b'\0' * pad); off += len(data) + pad
    j['buffers'] = [{'byteLength': off}]
    j.pop('extensionsUsed', None); j.pop('extensionsRequired', None)
    js = json.dumps(j).encode(); js += b' ' * ((-len(js)) % 4); bin_ = b''.join(parts)
    with open(out_path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)
