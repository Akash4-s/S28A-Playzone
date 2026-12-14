"""Usage: blender -b --python build_trains.py -- <lib_root> <coach|vande|wap7|all> [preview]
Builds Indian Railways rolling stock procedurally and exports FBX/GLB/BLEND + preview PNG."""
import sys, os, math, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import irlib as L
importlib.reload(L)
from irlib import *

argv = sys.argv[sys.argv.index("--") + 1:]
ROOT = argv[0]
WHAT = argv[1]
PREVIEW = len(argv) > 2 and argv[2] == "preview"


def materials(liv):
    M = dict(
        steel=mat("Steel", "#3b3e43", metal=0.7, rough=0.45), tread=mat("WheelTread", "#4b4b4d", metal=0.85, rough=0.38),
        disc=mat("BrakeDisc", "#5a5d61", metal=0.8, rough=0.4), bogie=mat("BogieFrame", "#26282b", metal=0.3, rough=0.6),
        spring=mat("Spring", "#c29b1e", metal=0.4, rough=0.45), rubber=mat("Rubber", "#141414", rough=0.9),
        motor=mat("TractionMotor", "#2e3237", metal=0.4, rough=0.55), insul=mat("Insulator", "#a3542c", rough=0.25, coat=0.5),
        pant=mat("PantographMetal", "#8e9298", metal=0.8, rough=0.35), carbon=mat("Carbon", "#0e0e0e", rough=0.8),
        glass=mat("Glass", "#05090d", metal=0.0, rough=0.08, coat=0.0), trim=mat("Trim", "#1a1b1d", rough=0.6),
        roof=mat("RoofGrey", "#b4b8bd", metal=0.3, rough=0.5), under=mat("Underframe", "#222427", metal=0.3, rough=0.7),
        white=mat("DecalWhite", "#f2f2f0", rough=0.4), steps=mat("Steps", "#38393c", metal=0.5, rough=0.5),
        lamp=mat("Headlight", "#fff6d8", emit="#fff2c8"), red=mat("BufferBeamRed", "#a3161b", rough=0.5),
        buffer=mat("BufferSteel", "#8b8e93", metal=0.9, rough=0.3), amber=mat("MarkerAmber", "#ff9a1f", emit="#ff8a00"),
    )
    M.update(liv)
    return M


LIV_SHATABDI = lambda: dict(
    c0=mat("Skirt", "#2c2f33", metal=0.3, rough=0.55),
    c1=mat("ShatabdiBlue", "#1d4b9b", rough=0.28, coat=0.6),
    c2=mat("ShatabdiCream", "#ebe3cb", rough=0.3, coat=0.6),
    c3=mat("ShatabdiCream2", "#ebe3cb", rough=0.3, coat=0.6))
LIV_VB = lambda: dict(
    c0=mat("Skirt", "#2c2f33", metal=0.3, rough=0.55),
    c1=mat("VBBlue", "#183d8c", rough=0.22, coat=0.8),
    c2=mat("VBWhite", "#f3f5f7", rough=0.22, coat=0.8),
    c3=mat("VBWhite2", "#f3f5f7", rough=0.22, coat=0.8))

COACH = dict(L=23.54, w=3.24, zb=0.95, zs=3.05, zt=4.03, bands=[1.05, 1.75, 2.85],
             windows=[(y, 1.32, 1.0, 2.25) for y in [-8.8 + 2.2 * i for i in range(9)]],
             doors=[-10.0, 10.0], gang=True, pan=False)
VB = dict(L=23.0, w=3.2, zb=0.95, zs=3.0, zt=4.0, bands=[1.05, 1.7, 2.7],
          windows=[(y, 1.25, 0.95, 2.2) for y in [-8.4 + 1.9 * i for i in range(10)] if abs(y) > 0.1 or True],
          doors=[-9.6, 9.6], gang=True, pan=False)


def make_car(name, cfg, M, liv_text, nose_sign=0, nose_len=4.2, parent=None, roof_ac=False, pantograph_y=None):
    root = empty(name, parent)
    Lc, w, zb, zs, zt = cfg['L'], cfg['w'], cfg['zb'], cfg['zs'], cfg['zt']
    b = cfg['bands']
    prof = profile_dome(w, zb, zs, zt, b)
    rings = [(-Lc / 2, prof), (Lc / 2, prof)]
    nose_info = []
    if nose_sign:
        ys = []
        nn = 18
        for i in range(1, nn + 1):
            t = i / nn
            tt = min(t, 0.955)
            sx = (1 - tt ** 1.7) ** 0.6
            zb2 = zb + 0.75 * tt ** 2.0
            zt2 = zt - 1.7 * tt ** 1.5
            pts = [(x * sx, zb2 + (z - zb) / (zt - zb) * (zt2 - zb2)) for x, z in prof]
            y = Lc / 2 + nose_len * (1 - math.cos(t * math.pi / 2)) ** 0.0 * t if False else Lc / 2 + nose_len * tt
            rings.append((y, pts))
            nose_info.append((tt, y, pts))
        # mirror sign: if nose at rear flip y
        if nose_sign < 0:
            rings = [(-y, p) for y, p in rings][::-1]
    base_y = Lc / 2

    def fm(c, n):
        z = c.z
        if z < b[0]: return 0
        if z < b[1]: return 1
        if z < b[2]: return 2
        if z < zs: return 3
        return 4
    mats_ = [M['c0'], M['c1'], M['c2'], M['c3'], M['roof'], M['glass'], M['trim']]
    def band_of(p0, p1):
        zm = (p0[1] + p1[1]) / 2
        if zm < b[0]: return 0
        if zm < b[1]: return 1
        if zm < b[2]: return 2
        if zm < zs: return 3
        return 4

    def qm(i, j):
        a_, b_ = prof[j % len(prof)], prof[(j + 1) % len(prof)]
        sidx = i - 1
        if nose_sign > 0 and 3 <= sidx <= 15:
            ok = lambda p_: p_[1] >= zs - 0.001 and abs(p_[0]) <= 1.3
            if ok(a_) and ok(b_):
                return 5
        return band_of(a_, b_)
    body = loft(name + "_Body", rings, mats_, fm, root, quad_mat=qm, cap_mat=(2 if nose_sign > 0 else None))
    # ---- recessed windows (boolean) + glass panes
    cutters, glasses = [], []
    for s in (-1, 1):
        for (y, ww, hh, zc) in cfg['windows']:
            for cy in [y]:
                cb = box("c", (0.26, ww, hh), (s * w / 2, cy, zc), M['trim'])
                cutters.append(cb)
                glasses.append((s, cy, ww, hh, zc))
        for dy in cfg['doors']:
            cutters.append(box("c", (0.2, 1.04, 1.95), (s * w / 2, dy, 2.08), M['trim']))
    for c in cutters:
        for p in c.data.polygons:
            p.material_index = 0
        c.data.materials.clear(); c.data.materials.append(M['trim'])
    # boolean uses material index of cutter -> map to trim slot (6) by assigning slot count
    for c in cutters:
        c.data.materials.clear()
        for _ in range(7):
            c.data.materials.append(M['trim'])
        for p in c.data.polygons:
            p.material_index = 6
    cut(body, cutters)
    edge_split(body, 38)
    for (s, cy, ww, hh, zc) in glasses:
        box(f"{name}_Window", (0.02, ww - 0.02, hh - 0.02), (s * (w / 2 - 0.125 + 0.012), cy, zc), M['glass'], root)
    # ---- doors (separate objects for animation)
    for s in (-1, 1):
        for i, dy in enumerate(cfg['doors']):
            tag = f"{name}_Door_{'R' if s > 0 else 'L'}{i + 1}"
            d = box(tag, (0.06, 0.96, 1.9), (s * (w / 2 - 0.085), dy, 2.06), M['c2'] if cfg is COACH else M['c2'], root, 0.01)
            box(tag + "_Glass", (0.02, 0.5, 0.7), (s * (w / 2 - 0.047), dy, 2.55), M['glass'], root)
            for hy in (-0.38, 0.38):
                bar(tag + "_Handrail", (s * (w / 2 + 0.07), dy + hy, 1.2), (s * (w / 2 + 0.07), dy + hy, 2.9), 0.022, M['pant'], root, seg=8)
            for k, zz in enumerate((0.72, 0.38)):
                box(f"{tag}_Step{k}", (0.42, 0.95, 0.04), (s * (w / 2 - 0.1), dy, zz), M['steps'], root, 0.005)
    # ---- livery text
    for s in (-1, 1):
        text_on(f"{name}_Text", liv_text, 0.34, (s * (w / 2 + 0.003), 0, 1.4), s, M['white'], root)
    # ---- gangways, buffers, underframe
    ends = []
    if cfg.get('gang'):
        for e in (-1, 1):
            if nose_sign and e == nose_sign:
                continue
            ends.append(e)
    for e in ends:
        y = e * (Lc / 2)
        box(f"{name}_GangwayFrame", (2.55, 0.1, 2.75), (0, y + e * 0.05, 2.1), M['under'], root, 0.02)
        box(f"{name}_GangwayBellows", (2.0, 0.42, 2.5), (0, y + e * 0.3, 2.1), M['rubber'], root, 0.04)
    for e in (-1, 1):
        y = e * Lc / 2
        box(f"{name}_BufferBeam", (2.6, 0.14, 0.36), (0, y + e * 0.07, 1.0), M['under'], root, 0.02)
        if nose_sign and e == nose_sign:
            continue
        for sx in (-0.95, 0.95):
            cyl(f"{name}_BufferRod", 0.075, 0.4, (sx, y + e * 0.3, 1.0), 'Y', M['steel'], root, seg=14)
            cyl(f"{name}_BufferHead", 0.17, 0.05, (sx, y + e * 0.5, 1.0), 'Y', M['buffer'], root, seg=28)
        cyl(f"{name}_Coupler", 0.13, 0.6, (0, y + e * 0.3, 0.95), 'Y', M['steel'], root, seg=14)
    for yy, ln in ((0, 4.6), (-5.6, 2.6), (5.6, 2.6)):
        box(f"{name}_UnderTank", (1.4, ln, 0.42), (0, yy, 0.74), M['under'], root, 0.03)
    box(f"{name}_UnderBeam", (0.3, Lc - 1.0, 0.18), (0, 0, 0.84), M['under'], root, 0.01)
    # ---- roof gear
    if roof_ac:
        for yy in (-5.0, 5.0):
            box(f"{name}_RoofAC", (1.5, 3.2, 0.3), (0, yy, zt + 0.1), M['roof'], root, 0.06)
        for yy in (-9.2, 0.0, 9.2):
            cyl(f"{name}_RoofVent", 0.22, 0.14, (0, yy, zt + 0.02), 'Z', M['roof'], root, seg=20)
    if pantograph_y is not None:
        pantograph(f"{name}_Pantograph", (0, pantograph_y, zt - 0.1), root, M)
    # ---- bogies
    for i, e in enumerate((-1, 1)):
        coach_bogie(f"{name}_Bogie{i + 1}", (0, e * 7.45, 0), root, M)
    # ---- nose details
    if nose_sign:
        # headlights: pick ring near t~0.55
        ring = min(nose_info, key=lambda r: abs(r[0] - 0.5))
        tt, ry, pts = ring
        for s in (-1, 1):
            cand = [p for p in pts if p[0] * s > 0.3]
            px, pz = min(cand, key=lambda p: abs(p[1] - 1.55))
            cyl(f"{name}_Headlight", 0.14, 0.05, (px * 0.985, nose_sign * ry, pz), 'Y', M['lamp'], root, seg=24)
        ring2 = min(nose_info, key=lambda r: abs(r[0] - 0.92))
        _, ry2, pts2 = ring2
        zmin = min(p[1] for p in pts2)
        box(f"{name}_CouplerCover", (0.9, 0.5, 0.35), (0, nose_sign * (ry2 + 0.1), zmin + 0.15), M['trim'], root, 0.04)
    return root


# =============================================================================== WAP-7
def make_wap7(M):
    root = empty("WAP7_Locomotive")
    HL = 10.28
    half_rings = [(HL, 2.70, 2.30), (HL - 0.06, 2.86, 2.38), (8.6, 3.02, 2.62), (8.55, 3.06, 2.68),
                  (7.35, 3.10, 3.95), (7.30, 3.10, 3.98)]
    bands = [1.35, 2.15, 2.4]

    def pf(w, zt):
        return profile_flat(w, 1.15, zt, bands, corner=0.3, top_xs=(1.15, 0.6))
    # ensure same point count: compute with the same params
    def fixed(w, zt):
        half = w / 2
        right = [(half, 1.15)] + [(half, min(z, zt - 0.32 - 0.02 * (2 - i))) for i, z in enumerate(bands)] + [(half, zt - 0.3)]
        for k in range(1, 6):
            a = k * math.pi / 2 / 5
            right.append((half - 0.3 + 0.3 * math.cos(a), zt - 0.3 + 0.3 * math.sin(a)))
        right += [(1.15 * (half - 0.3) / 1.25 if False else 0.9, zt), (0.45, zt), (0.0, zt)]
        left = [(-x, z) for x, z in reversed(right[:-1])]
        return right + left
    front = [(y, fixed(w, zt)) for (y, w, zt) in half_rings]
    rings = [(-y, p) for y, p in reversed(front)] + [(0, front[-1][1])] + front[::-1][::-1]
    rings = [(-y, p) for y, p in reversed(front)] + front
    # rings order: -HL ... -7.30 , then front list is HL ... 7.30 (descending) -> need ascending
    rings = [(-y, p) for y, p in front] + [(y, p) for y, p in reversed(front)]
    rings.sort(key=lambda r: r[0])

    def fm(c, n):
        z = c.z
        if abs(c.y) > 7.0 and 0.3 < n.z < 0.95 and abs(c.x) < 1.25 and z > 2.65:
            return 5
        if z < bands[0]: return 0
        if z < bands[1]: return 1
        if z < bands[2]: return 2
        if abs(c.y) < 7.2 and n.z > 0.7 and z > 3.7: return 4
        return 3
    blue = mat("WAP7Blue", "#1a4fa0", rough=0.3, coat=0.5)
    wh = mat("WAP7White", "#eceff1", rough=0.3, coat=0.5)
    mats_ = [M['c0'], blue, wh, blue, M['roof'], M['glass'], M['trim']]
    body = loft("WAP7_Body", rings, mats_, fm, root)
    cutters = []
    for s in (-1, 1):
        for yy in (6.7, -6.7):
            cutters.append(box("c", (0.26, 0.95, 0.85), (s * 1.55, yy, 3.0), M['trim']))
        for yy in (-3.75, -1.25, 1.25, 3.75):
            cutters.append(box("c", (0.2, 2.2, 1.0), (s * 1.55, yy, 3.0 - 0.0), M['trim']))
    for c in cutters:
        c.data.materials.clear()
        for _ in range(7):
            c.data.materials.append(M['trim'])
        for p in c.data.polygons:
            p.material_index = 6
    cut(body, cutters)
    edge_split(body, 38)
    for s in (-1, 1):
        for yy in (6.7, -6.7):
            box("WAP7_CabWindow", (0.02, 0.93, 0.83), (s * (1.55 - 0.125 + 0.012), yy, 3.0), M['glass'], root)
        for yy in (-3.75, -1.25, 1.25, 3.75):
            for k in range(8):
                box("WAP7_Louvre", (0.03, 2.0, 0.045), (s * (1.55 - 0.1 + 0.01), yy, 2.58 + k * 0.1), M['under'], root)
        text_on("WAP7_Text", "WAP-7", 0.42, (s * 1.553, 0, 1.72), s, M['white'], root)
        text_on("WAP7_Number", "30211", 0.26, (s * 1.553, -7.6, 1.72), s, M['white'], root)
        for yy in (-2.5, 2.5):
            bar("WAP7_Handrail", (s * 1.6, yy, 1.5), (s * 1.6, yy, 2.1), 0.02, M['pant'], root, seg=8)
    # roof equipment
    box("WAP7_RoofHVBox", (1.0, 1.8, 0.4), (0, 0, 4.17), M['roof'], root, 0.05)
    for yy in (-1.3, 1.3):
        for k in range(5):
            cyl("WAP7_HVInsulator", 0.12 - 0.01 * (k % 2), 0.05, (0, yy, 4.0 + 0.08 * k), 'Z', M['insul'], root, seg=18)
    for yy in (-6.0, 6.0):
        box("WAP7_RoofHatch", (1.4, 1.0, 0.1), (0, yy, 4.02), M['roof'], root, 0.03)
    for i, yy in enumerate((-3.4, 3.4)):
        pantograph(f"WAP7_Pantograph{i + 1}", (0, yy, 3.9), root, M, up=False)
    for i, yy in enumerate((-5.5, 5.5)):
        loco_bogie(f"WAP7_Bogie{i + 1}", (0, yy, 0), root, M)
    box("WAP7_Underframe", (2.4, 15.0, 0.45), (0, 0, 0.95), M['under'], root, 0.02)
    for e in (-1, 1):
        y = e * HL
        box("WAP7_BufferBeam", (2.95, 0.22, 0.52), (0, y + e * 0.1, 1.17), M['red'], root, 0.02)
        for sx in (-0.99, 0.99):
            cyl("WAP7_BufferRod", 0.09, 0.5, (sx, y + e * 0.42, 1.1), 'Y', M['steel'], root, seg=16)
            cyl("WAP7_BufferHead", 0.2, 0.06, (sx, y + e * 0.69, 1.1), 'Y', M['buffer'], root, seg=32)
        cyl("WAP7_Coupler", 0.15, 0.7, (0, y + e * 0.45, 1.05), 'Y', M['steel'], root, seg=16)
        cyl("WAP7_Headlight", 0.19, 0.06, (0, y + e * 0.02, 2.05), 'Y', M['lamp'], root, seg=32)
        for sx in (-0.85, 0.85):
            cyl("WAP7_MarkerLight", 0.06, 0.05, (sx, y + e * 0.02, 1.95), 'Y', M['amber'], root, seg=16)
        for s in (-1, 1):
            bar("WAP7_Wiper", (s * 0.35 + 0.1, e * 7.8, 3.22), (s * 0.35 + 0.7, e * 7.9, 3.55), 0.012, M['trim'], root, seg=6)
        for s in (-1, 1):
            bar("WAP7_FrontHandrail", (s * 1.2, e * 9.3, 1.5), (s * 1.2, e * 9.3, 2.2), 0.02, M['pant'], root, seg=8)
    return root


# ================================================================================ run
def finish(root, outdir, base, blendname, cam, target, preview_png):
    os.makedirs(outdir, exist_ok=True)
    stage()
    if PREVIEW:
        render(os.path.join(outdir, preview_png), cam, target)
    files = export_all(root, outdir, base)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "08_Blender_Source", blendname))
    return files


def dims(root):
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3); tris = 0
    dg = bpy.context.evaluated_depsgraph_get()

    def walk(o):
        nonlocal mn, mx, tris
        if o.type == 'MESH':
            for v in o.bound_box:
                w = o.matrix_world @ Vector(v)
                mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
        for c in o.children:
            walk(c)
    walk(root)
    return tuple(round(x, 2) for x in (mx - mn)), tris


if WHAT in ("coach", "all"):
    reset()
    M = materials(LIV_SHATABDI())
    r = make_car("LHB_Shatabdi_ChairCar", COACH, M, "SHATABDI EXPRESS", roof_ac=True)
    print("COACH dims/tris", dims(r))
    finish(r, os.path.join(ROOT, "01_Trains/Passenger_Coaches/LHB_Shatabdi_ChairCar"), "LHB_Shatabdi_ChairCar",
           "LHB_Shatabdi_ChairCar.blend", (24, -27, 4.2), (0, 0, 2.0), "preview.png")
if WHAT in ("vande", "all"):
    reset()
    M = materials(LIV_VB())
    r = make_car("VandeBharat_DrivingCar", VB, M, "VANDE BHARAT", nose_sign=1, nose_len=4.6)
    print("VB dims/tris", dims(r))
    finish(r, os.path.join(ROOT, "01_Trains/Passenger_Coaches/VandeBharat_DrivingCar"), "VandeBharat_DrivingCar",
           "VandeBharat_DrivingCar.blend", (14, 30, 3.4), (0, 11, 2.3), "preview.png")
if WHAT in ("vtrail", "all"):
    reset()
    M = materials(LIV_VB())
    r = make_car("VandeBharat_Trailer", VB, M, "VANDE BHARAT", roof_ac=True)
    print("VBT dims/tris", dims(r))
    finish(r, os.path.join(ROOT, "01_Trains/Passenger_Coaches/VandeBharat_Trailer"), "VandeBharat_Trailer",
           "VandeBharat_Trailer.blend", (24, -27, 4.2), (0, 0, 2.0), "preview.png")
if WHAT in ("wap7", "all"):
    reset()
    M = materials(dict(c0=mat("Skirt", "#2c2f33", metal=0.3, rough=0.55)))
    r = make_wap7(M)
    print("WAP7 dims/tris", dims(r))
    finish(r, os.path.join(ROOT, "01_Trains/Locomotives/WAP7"), "WAP7_Locomotive", "WAP7_Locomotive.blend",
           (15, 24, 3.6), (0, 4, 2.4), "preview.png")
