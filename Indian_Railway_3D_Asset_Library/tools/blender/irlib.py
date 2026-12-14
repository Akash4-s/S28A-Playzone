"""Shared Blender (bpy) helpers for the Indian Railway asset library.
Conventions: metres, Z up, train length along Y (front = +Y), rail head at z=0, gauge 1.676 m."""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

GAUGE = 1.676
WHEEL_X = 0.80  # wheel-centre offset from track centre line


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


MATS = {}


def mat(name, hexcol, metal=0.0, rough=0.5, emit=None, glass=False, coat=0.0, spec=0.5):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb(hexcol), 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    for k, v in (("Coat Weight", coat), ("Coat Roughness", 0.08)):
        if coat and k in b.inputs:
            b.inputs[k].default_value = v
    if emit:
        b.inputs["Emission Color"].default_value = (*srgb(emit), 1)
        b.inputs["Emission Strength"].default_value = 6.0
    MATS[name] = m
    return m


def _link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    return _link(o, parent)


def from_bm(name, bm, mats, parent=None, smooth=True, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.location = loc
    return _link(o, parent)


def edge_split(o, deg=35):
    m = o.modifiers.new("ES", 'EDGE_SPLIT')
    m.split_angle = math.radians(deg)
    return o


def bevel(o, w=0.01, seg=2):
    m = o.modifiers.new("Bevel", 'BEVEL')
    m.width = w
    m.segments = seg
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(40)
    return o


def box(name, size, loc, material, parent=None, bev=0.0, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
    o = from_bm(name, bm, [material], parent, smooth=False, loc=loc)
    o.rotation_euler = rot
    if bev:
        bevel(o, bev)
    return o


def cyl(name, r, depth, loc, axis, material, parent=None, seg=28, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    rot = {'Z': Matrix.Identity(3), 'X': Matrix.Rotation(math.pi / 2, 3, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 3, 'X')}[axis]
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    return from_bm(name, bm, [material], parent, smooth=True, loc=loc)


def bar(name, p1, p2, r, material, parent=None, seg=10):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    q = d.to_track_quat('Z', 'Y')
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=q.to_matrix())
    return from_bm(name, bm, [material], parent, smooth=True, loc=(p1 + p2) / 2)


def loft(name, rings, mats, face_mat=None, parent=None, caps=True, quad_mat=None, cap_mat=None):
    """rings: [(y, [(x,z),...]), ...] same point count each. face_mat(center, normal)->slot index."""
    bm = bmesh.new()
    tags = bm.faces.layers.int.new('qm')
    vs = [[bm.verts.new((x, y, z)) for (x, z) in pts] for y, pts in rings]
    n = len(vs[0])
    for i in range(len(vs) - 1):
        for j in range(n):
            f = bm.faces.new((vs[i][j], vs[i][(j + 1) % n], vs[i + 1][(j + 1) % n], vs[i + 1][j]))
            f[tags] = (quad_mat(i, j) if quad_mat else -1)
    if caps:
        f0 = bm.faces.new(vs[0][::-1]); f0[tags] = -1
        f1 = bm.faces.new(vs[-1]); f1[tags] = -1 if cap_mat is None else cap_mat
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if face_mat:
        for f in bm.faces:
            f.material_index = face_mat(f.calc_center_median(), f.normal)
            if f[tags] >= 0:
                f.material_index = f[tags]
    return from_bm(name, bm, mats, parent, smooth=True)


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = o.data
    o.modifiers.clear()
    o.data = me
    bpy.data.meshes.remove(old)
    for p in me.polygons:
        p.use_smooth = True


def cut(body, cutters):
    """Boolean-subtract list of cutter objects from body, then delete cutters."""
    for c in cutters:
        m = body.modifiers.new("cut", 'BOOLEAN')
        m.operation = 'DIFFERENCE'
        m.object = c
        m.solver = 'EXACT'
    apply_mods(body)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)


def profile_dome(w, zb, zs, zt, bands, n=10):
    half = w / 2
    right = [(half, zb)] + [(half, z) for z in bands if zb < z < zs] + [(half, zs)]
    right += [(half * math.cos(k * math.pi / 2 / n), zs + (zt - zs) * math.sin(k * math.pi / 2 / n)) for k in range(1, n + 1)]
    left = [(-x, z) for x, z in reversed(right[:-1])]
    return right + left


def profile_flat(w, zb, zt, bands, corner=0.35, top_xs=(1.1, 0.55)):
    half = w / 2
    right = [(half, zb)] + [(half, z) for z in bands if zb < z < zt - corner] + [(half, zt - corner)]
    for k in range(1, 6):
        a = k * math.pi / 2 / 5
        right.append((half - corner + corner * math.cos(a), zt - corner + corner * math.sin(a)))
    right += [(x, zt) for x in top_xs if x < half - corner] + [(0.0, zt)]
    left = [(-x, z) for x, z in reversed(right[:-1])]
    return right + left


# ---------------------------------------------------------------- running gear
def wheelset(name, r, loc, parent, steel, tread):
    root = empty(name, parent, loc)
    cyl(name + "_Axle", 0.09, 2.15, (0, 0, 0), 'X', steel, root, seg=16)
    for s, n in ((1, "R"), (-1, "L")):
        cyl(f"{name}_Wheel_{n}", r, 0.135, (s * WHEEL_X, 0, 0), 'X', tread, root, seg=48)
        cyl(f"{name}_Flange_{n}", r + 0.03, 0.03, (s * (WHEEL_X - 0.078), 0, 0), 'X', tread, root, seg=48)
        cyl(f"{name}_Hub_{n}", r * 0.3, 0.2, (s * (WHEEL_X + 0.02), 0, 0), 'X', steel, root, seg=20)
        cyl(f"{name}_AxleBox_{n}", 0.14, 0.2, (s * (WHEEL_X + 0.17), 0, 0), 'X', steel, root, seg=20)
    return root


def coach_bogie(name, loc, parent, M):
    root = empty(name, parent, loc)
    r = 0.4575
    for i, y in enumerate((-1.28, 1.28)):
        wheelset(f"{name}_Wheelset{i + 1}", r, (0, y, r), root, M['steel'], M['tread'])
        for s in (-1, 1):
            cyl(f"{name}_BrakeDisc{i}{s}", 0.32, 0.028, (s * 0.38, y, r), 'X', M['disc'], root, seg=36)
            cyl(f"{name}_PrimSpring{i}{s}", 0.085, 0.3, (s * 0.97, y, r + 0.3), 'Z', M['spring'], root, seg=14)
    for s in (-1, 1):
        box(f"{name}_SideBeam{s}", (0.14, 3.2, 0.2), (s * 0.97, 0, 0.88), M['bogie'], root, 0.02)
        cyl(f"{name}_AirSpring{s}", 0.26, 0.28, (s * 0.88, 0, 1.0), 'Z', M['rubber'], root, seg=24)
    for y in (-0.62, 0.62):
        box(f"{name}_CrossBeam{y}", (1.9, 0.2, 0.24), (0, y, 0.84), M['bogie'], root, 0.02)
    box(f"{name}_Bolster", (1.2, 0.4, 0.14), (0, 0, 1.12), M['bogie'], root, 0.02)
    return root


def loco_bogie(name, loc, parent, M):
    root = empty(name, parent, loc)
    r = 0.546
    for i, y in enumerate((-1.85, 0.0, 1.85)):
        wheelset(f"{name}_Wheelset{i + 1}", r, (0, y, r), root, M['steel'], M['tread'])
        cyl(f"{name}_TractionMotor{i + 1}", 0.29, 0.78, (0, y + (0.46 if y <= 0 else -0.46) * 0.8, r + 0.02), 'X', M['motor'], root, seg=28)
        cyl(f"{name}_Gearcase{i + 1}", 0.2, 0.1, (0.0, y, r), 'X', M['steel'], root, seg=20)
        for s in (-1, 1):
            cyl(f"{name}_PrimSpring{i}{s}", 0.09, 0.34, (s * 0.98, y, r + 0.36), 'Z', M['spring'], root, seg=14)
    for s in (-1, 1):
        box(f"{name}_SideFrame{s}", (0.16, 5.0, 0.28), (s * 0.98, 0, 1.0), M['bogie'], root, 0.02)
        cyl(f"{name}_SecSpring{s}", 0.17, 0.3, (s * 0.9, 0.0, 1.2), 'Z', M['spring'], root, seg=14)
    for y in (-2.45, -0.92, 0.92, 2.45):
        box(f"{name}_CrossBeam{y}", (1.95, 0.22, 0.26), (0, y, 0.98), M['bogie'], root, 0.02)
    cyl(f"{name}_BrakeCyl", 0.12, 0.45, (0.0, 0.92, 0.7), 'X', M['bogie'], root, seg=16)
    return root


def pantograph(name, loc, parent, M, up=False):
    root = empty(name, parent, loc)
    for sx in (-0.55, 0.55):
        for sy in (-0.45, 0.45):
            cyl(f"{name}_Insulator{sx}{sy}", 0.07, 0.36, (sx, sy, 0.18), 'Z', M['insul'], root, seg=14)
            for k in range(1, 4):
                cyl(f"{name}_InsDisk{sx}{sy}{k}", 0.11, 0.02, (sx, sy, 0.05 + 0.09 * k), 'Z', M['insul'], root, seg=14)
    box(f"{name}_BaseFrame", (1.5, 1.2, 0.07), (0, 0, 0.39), M['pant'], root, 0.01)
    a, b = 1.75, 1.75
    t1 = math.radians(28 if up else 7)
    t2 = math.pi - t1
    base = Vector((0, -0.3, 0.45))
    knee = base + Vector((0, a * math.cos(t1), a * math.sin(t1)))
    head = knee + Vector((0, b * math.cos(t2), b * math.sin(t2)))
    for s in (-0.28, 0.28):
        bar(f"{name}_LowerArm{s}", base + Vector((s, 0, 0)), knee + Vector((s, 0, 0)), 0.035, M['pant'], root)
        bar(f"{name}_UpperArm{s}", knee + Vector((s, 0, 0)), head + Vector((s, 0, 0)), 0.03, M['pant'], root)
    bar(f"{name}_KneeShaft", knee + Vector((-0.3, 0, 0)), knee + Vector((0.3, 0, 0)), 0.04, M['pant'], root)
    box(f"{name}_PanHead", (1.9, 0.07, 0.05), head + Vector((0, 0, 0.04)), M['pant'], root, 0.005)
    for s in (-0.12, 0.12):
        box(f"{name}_Carbon{s}", (1.7, 0.05, 0.035), head + Vector((0, s, 0.085)), M['carbon'], root)
    for s in (-1, 1):
        bar(f"{name}_Horn{s}", head + Vector((s * 0.93, 0, 0.04)), head + Vector((s * 1.05, 0, 0.17)), 0.018, M['pant'], root, seg=8)
    return root


def text_on(name, txt, size, loc, side, material, parent, extrude=0.004):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = txt
    cu.size = size
    cu.extrude = extrude
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    o = bpy.data.objects.new(name, cu)
    o.rotation_euler = (math.pi / 2, 0, side * math.pi / 2)
    o.location = loc
    _link(o, parent)
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
        bpy.ops.object.convert(target='MESH')
    o.data.materials.append(material)
    return o


# --------------------------------------------------------------------- export / preview
def export_all(root, outdir, base):
    os.makedirs(outdir, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')

    def sel(o):
        o.select_set(True)
        for c in o.children:
            sel(c)
    sel(root)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.fbx(filepath=os.path.join(outdir, base + ".fbx"), use_selection=True,
                             axis_forward='-Z', axis_up='Y', apply_scale_options='FBX_SCALE_ALL',
                             object_types={'MESH', 'EMPTY'}, path_mode='COPY', embed_textures=False)
    bpy.ops.export_scene.gltf(filepath=os.path.join(outdir, base + ".glb"), export_format='GLB',
                              use_selection=True, export_yup=True)
    return [base + ".fbx", base + ".glb"]


def stage(root_extent=30, track_len=70):
    """Preview ground + rails + sleepers + sky (not exported)."""
    gr = mat("PV_ground", "#6b655c", rough=0.95)
    bal = mat("PV_ballast", "#7b7770", rough=1.0)
    rail = mat("PV_rail", "#8a8d92", metal=0.8, rough=0.35)
    slp = mat("PV_sleeper", "#9a958c", rough=0.9)
    box("PV_Ground", (80, track_len * 2, 0.1), (0, 0, -0.5), gr)
    box("PV_Ballast", (3.8, track_len * 2, 0.28), (0, 0, -0.22), bal, rot=(0, 0, 0))
    for s in (-1, 1):
        box(f"PV_Rail{s}", (0.07, track_len * 2, 0.17), (s * GAUGE / 2, 0, -0.085), rail)
    for i in range(-int(track_len / 0.65), int(track_len / 0.65)):
        box(f"PV_Sleeper{i}", (2.6, 0.26, 0.2), (0, i * 0.65, -0.18), slp)
    w = bpy.data.worlds.new("W")
    w.use_nodes = True
    n = w.node_tree.nodes
    n["Background"].inputs["Color"].default_value = (0.42, 0.58, 0.85, 1)
    n["Background"].inputs["Strength"].default_value = 0.9
    bpy.context.scene.world = w
    sun = bpy.data.lights.new("Sun", 'SUN')
    sun.energy = 3.0
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(50), 0, math.radians(35))
    bpy.context.scene.collection.objects.link(so)


def render(path, cam_loc, target, lens=40, w=1400, h=620, samples=48):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("Cam")
    cam.lens = lens
    co = bpy.data.objects.new("Cam", cam)
    co.location = cam_loc
    co.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.filepath = path
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.exposure = -0.5
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(co)
