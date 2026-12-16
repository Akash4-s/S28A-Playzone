#!/usr/bin/env python3
"""Derive a normalising transform for each aircraft GLB (right/up/back axes, nose sign, real length/span, centre).
Output: frontend/public/assets/aircraft/<mfr>/<id>/orientation.json — a column-major 3x3 'basis' + metrics, consumed by aircraftLoader.ts.
Heuristics: height = smallest extent; span axis = the horizontal axis with mirror symmetry; tail = end with the tallest feature (fin)."""
import json, struct, glob, os, math, sys
ROOT = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'public', 'assets', 'aircraft')

def qmat(q):
    x, y, z, w = q
    return [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]

def load(path):
    d = open(path, 'rb').read(); l = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20+l]); b = d[28+l:]
    n = j['nodes'][0]; R = qmat(n.get('rotation', [0, 0, 0, 1])); S = n.get('scale', [1, 1, 1]); T = n.get('translation', [0, 0, 0])
    pts = []
    for m in j['meshes']:
        for p in m['primitives']:
            a = j['accessors'][p['attributes']['POSITION']]; bv = j['bufferViews'][a['bufferView']]
            st = bv.get('byteStride', 12); o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
            for i in range(a['count']):
                v = struct.unpack_from('<3f', b, o + i * st); v = [v[k] * S[k] for k in range(3)]
                pts.append([sum(R[r][c] * v[c] for c in range(3)) + T[r] for r in range(3)])
    return pts

def analyse(pts):
    mn = [min(p[i] for p in pts) for i in range(3)]; mx = [max(p[i] for p in pts) for i in range(3)]
    size = [mx[i] - mn[i] for i in range(3)]; ctr = [(mn[i] + mx[i]) / 2 for i in range(3)]
    h = min(range(3), key=lambda i: size[i]); hor = [i for i in range(3) if i != h]
    def asym(a):  # reflect across centre of axis a, compare occupancy on a coarse grid
        o = [i for i in hor if i != a][0]; g = 40; cells = set(); 
        for p in pts: cells.add((int((p[a]-mn[a])/size[a]*(g-1)), int((p[o]-mn[o])/size[o]*(g-1))))
        return sum(1 for (u, v) in cells if (g-1-u, v) not in cells) / len(cells)
    span = min(hor, key=asym); length = [i for i in hor if i != span][0]
    # tail = end of length axis with the taller feature along the height axis
    def ext(end):
        sel = [p for p in pts if (p[length]-mn[length] < 0.12*size[length] if end == 0 else p[length]-mn[length] > 0.88*size[length])]
        up = max(p[h] for p in sel) - ctr[h]; dn = ctr[h] - min(p[h] for p in sel); return up, dn
    e0, e1 = ext(0), ext(1)
    c0, c1 = max(e0), max(e1)
    tail_end = 0 if c0 > c1 else 1; best = e0 if tail_end == 0 else e1
    up_sign = 1 if best[0] >= best[1] else -1
    back_sign = -1 if tail_end == 0 else 1
    def vec(ax, s): v = [0.0, 0.0, 0.0]; v[ax] = float(s); return v
    up = vec(h, up_sign); back = vec(length, back_sign)
    right = [up[1]*back[2]-up[2]*back[1], up[2]*back[0]-up[0]*back[2], up[0]*back[1]-up[1]*back[0]]
    return dict(basis=[right, up, back], lengthM=size[length], spanM=size[span], heightM=size[h], centre=ctr, minUp=(mn[h] if up_sign > 0 else -mx[h]) - (ctr[h]*up_sign), tailEnd=tail_end)

for f in sorted(glob.glob(os.path.join(ROOT, '*', '*', 'model', '*.glb'))):
    r = analyse(load(f)); out = os.path.join(os.path.dirname(os.path.dirname(f)), 'orientation.json')
    json.dump(r, open(out, 'w'), indent=1); print(os.path.basename(f), {k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items() if k in ('lengthM', 'spanM', 'heightM', 'tailEnd')}, r['basis'])
