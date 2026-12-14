import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../admin/public/models"))
os.makedirs(OUT_DIR, exist_ok=True)
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_image(name, arr, colorspace='sRGB'):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def height_to_normal_map(name, h_map, strength=2.2):
    """Build true tangent-space RGB Normal Map from a 2D float heightfield."""
    h, w = h_map.shape
    dy, dx = np.gradient(h_map)
    dx *= strength
    dy *= strength
    nz = np.ones_like(dx)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + nz * nz)
    arr = np.ones((h, w, 4), dtype=np.float32)
    arr[:, :, 0] = np.clip((-dx * inv) * 0.5 + 0.5, 0.0, 1.0)
    arr[:, :, 1] = np.clip((-dy * inv) * 0.5 + 0.5, 0.0, 1.0)
    arr[:, :, 2] = np.clip((nz * inv) * 0.5 + 0.5, 0.0, 1.0)
    return make_image(name, arr, colorspace='Non-Color')


def draw_rect(arr, x0, y0, x1, y1, rgb):
    h, w, _ = arr.shape
    ix0, ix1 = max(0, int(x0 * w)), min(w, int(x1 * w))
    iy0, iy1 = max(0, int(y0 * h)), min(h, int(y1 * h))
    arr[iy0:iy1, ix0:ix1, :3] = rgb


def make_loco_pbr_maps(prefix, body_rgb, stripe_rgb, w=2048, h=512, seed=42):
    rng = np.random.default_rng(seed)
    col = np.ones((h, w, 4), dtype=np.float32)
    rough = np.ones((h, w, 4), dtype=np.float32) * 0.44
    height = np.zeros((h, w), dtype=np.float32)

    for ch in range(3):
        col[:, :, ch] = body_rgb[ch]

    # Subtle steel skin & horizontal/vertical grime streaks (stronger at top roof edge & bottom skirt!)
    micro = rng.normal(0.0, 0.015, (h, w))
    vert_streaks = rng.normal(0.0, 0.014, (1, w)) * (np.linspace(1.0, 0.2, h)[:, None])
    # Soot darkening near roof crest (top 18%) & dust along bottom 22%
    ys = np.linspace(0, 1, h)[:, None]
    soot_top = np.clip((ys - 0.80) / 0.20, 0, 1) * 0.16
    dust_bot = np.clip((0.20 - ys) / 0.20, 0, 1) * 0.14
    for ch in range(3):
        col[:, :, ch] = np.clip(col[:, :, ch] + micro - vert_streaks - soot_top - dust_bot * (0.4 if ch == 2 else 0.25), 0.03, 0.96)

    # Signature bold stripe band across waist + thin pinstripe
    draw_rect(col, 0.0, 0.22, 1.0, 0.39, stripe_rgb)
    draw_rect(col, 0.0, 0.405, 1.0, 0.415, stripe_rgb)
    draw_rect(col, 0.0, 0.0, 1.0, 0.08, (0.12, 0.13, 0.16))

    # Recessed panel seam lines & rivet rows in both Color & Height/Normal map
    for px in range(w // 14, w, w // 14):
        col[:, max(0, px - 1):min(w, px + 1), :3] *= 0.72
        height[:, max(0, px - 1):min(w, px + 1)] = -0.6
        for ry in range(16, h - 16, 24):
            height[ry:ry + 2, max(0, px - 4):min(w, px - 2)] = 0.4

    # Roughness: glossier painted band (0.34), dustier bottom & weathered soot top (0.78)
    rough[:, :, :3] = np.clip(0.36 + soot_top * 2.2 + dust_bot * 2.5 + np.abs(micro) * 3.0, 0.22, 0.90)[:, :, None]
    height += micro * 0.8

    return (
        make_image(f"{prefix}_Col", col, 'sRGB'),
        make_image(f"{prefix}_Rough", rough, 'Non-Color'),
        height_to_normal_map(f"{prefix}_Norm", height, strength=2.6),
    )


def make_lhb_pbr_maps(prefix, w=2048, h=512, seed=77):
    rng = np.random.default_rng(seed)
    col = np.ones((h, w, 4), dtype=np.float32)
    rough = np.ones((h, w, 4), dtype=np.float32) * 0.32
    height = np.zeros((h, w), dtype=np.float32)

    silver = (0.81, 0.83, 0.85)
    crimson = (0.76, 0.07, 0.08)
    for ch in range(3):
        col[:, :, ch] = silver[ch]

    draw_rect(col, 0.0, 0.30, 1.0, 0.74, crimson)
    xs = np.linspace(0, 1, w)[None, :]
    ys = np.linspace(0, 1, h)[:, None]
    mask_l = (xs < 0.13) & (ys > (0.74 - (0.13 - xs) * 4.5))
    mask_r = (xs > 0.87) & (ys > (0.74 - (xs - 0.87) * 4.5))
    for ch in range(3):
        col[:, :, ch] = np.where(mask_l | mask_r, silver[ch], col[:, :, ch])

    # Horizontal stainless corrugation micro-ribs along lower skirt & brushed steel sheen
    ribs = np.where(ys < 0.25, np.sin(ys * 180 * math.pi) * 0.35, 0.0)
    micro = rng.normal(0.0, 0.008, (h, w))
    dirt_bot = np.clip((0.18 - ys) / 0.18, 0, 1) * 0.12
    for ch in range(3):
        col[:, :, ch] = np.clip(col[:, :, ch] + micro - dirt_bot + ribs * 0.02, 0.03, 0.96)

    for px in range(w // 16, w, w // 16):
        col[:, max(0, px - 1):min(w, px + 1), :3] *= 0.82
        height[:, max(0, px - 1):min(w, px + 1)] = -0.5

    draw_rect(col, 0.004, 0.05, 0.013, 0.92, (0.94, 0.80, 0.12))
    draw_rect(col, 0.987, 0.05, 0.996, 0.92, (0.94, 0.80, 0.12))

    # Red Indian Railways circular emblem ring in silver belly center
    cx, cy = 0.50, 0.19
    dist = np.sqrt(((xs - cx) * 4.0) ** 2 + (ys - cy) ** 2)
    ring = (dist > 0.030) & (dist < 0.044)
    for ch, val in enumerate(crimson):
        col[:, :, ch] = np.where(ring, val, col[:, :, ch])

    rough[:, :, :3] = np.clip(0.28 + dirt_bot * 3.0 + np.abs(micro) * 2.5, 0.18, 0.85)[:, :, None]
    height += ribs + micro * 0.5
    return (
        make_image(f"{prefix}_Col", col, 'sRGB'),
        make_image(f"{prefix}_Rough", rough, 'Non-Color'),
        height_to_normal_map(f"{prefix}_Norm", height, strength=2.2),
    )


def make_pbr_mat(name, base_color=(0.8, 0.8, 0.8, 1.0), metallic=0.2, roughness=0.45,
                 tex=None, rough_tex=None, norm_tex=None, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if tex is not None:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = tex
        tn.extension = 'EXTEND'
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    if rough_tex is not None:
        rn = nt.nodes.new("ShaderNodeTexImage")
        rn.image = rough_tex
        rn.extension = 'EXTEND'
        nt.links.new(rn.outputs["Color"], bsdf.inputs["Roughness"])
    if norm_tex is not None:
        nn = nt.nodes.new("ShaderNodeTexImage")
        nn.image = norm_tex
        nn.extension = 'EXTEND'
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.85
        nt.links.new(nn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = 3.8
    return mat


def apply_planar_body_uv(obj, length_y, z_min, z_max):
    mesh = obj.data
    uv_layer = mesh.uv_layers.new(name="UVMap") if not mesh.uv_layers else mesh.uv_layers.active
    span_z = max(0.1, z_max - z_min)
    half_y = max(0.1, length_y / 2.0)
    for poly in mesh.polygons:
        n = poly.normal
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            vz = (v.z + obj.location.z - z_min) / span_z
            if abs(n.x) >= abs(n.y):
                u = (v.y + obj.location.y + half_y) / length_y
            else:
                u = 0.42 + ((v.x + 1.55) / 3.10) * 0.16
            uv_layer.data[loop_idx].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, vz)))


def add_decal_text(name, text_str, size, loc, rot, mat, parent, font_obj=None):
    """Crisp flat vector-mesh Indian Railways typography decal flush on steel body."""
    curve = bpy.data.curves.new(name=f"{name}_Curve", type='FONT')
    curve.body = text_str
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.extrude = 0.004
    curve.resolution_u = 3
    if font_obj is not None:
        curve.font = font_obj
    obj = bpy.data.objects.new(name, curve)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    mesh_obj = bpy.context.active_object
    mesh_obj.data.materials.append(mat)
    mesh_obj.parent = parent
    return mesh_obj


def add_box(name, size, loc, mat, bevel=0.0, rot=(0, 0, 0), parent=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = smooth
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cyl(name, radius, depth, loc, mat, rot=(0, 0, 0), segs=20, parent=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_hose(name, p0, p1, p2, radius, mat, parent):
    curve_data = bpy.data.curves.new(name, type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 3
    spline = curve_data.splines.new('BEZIER')
    spline.bezier_points.add(2)
    for i, pt in enumerate([p0, p1, p2]):
        bp = spline.bezier_points[i]
        bp.co = Vector(pt)
        bp.handle_left_type = 'AUTO'
        bp.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, curve_data)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def add_open_bogie(prefix, by, axle_offs, dark_steel, bright_steel, rust_steel, root):
    bogie_len = (axle_offs[-1] - axle_offs[0]) + 1.3
    for sx in [-1.12, 1.12]:
        add_box(f"{prefix}_SideBeam_{by}_{sx}", (0.16, bogie_len, 0.28), (sx, by, 0.72), dark_steel, bevel=0.025, parent=root)
        add_box(f"{prefix}_LowerBar_{by}_{sx}", (0.14, bogie_len - 0.5, 0.12), (sx, by, 0.44), dark_steel, bevel=0.02, parent=root)
        # Yaw damper diagonal strut
        add_cyl(f"{prefix}_Damper_{by}_{sx}", 0.032, 0.75, (sx + math.copysign(0.08, sx), by, 0.84), rust_steel, rot=(1.2, 0, 0), segs=8, parent=root)
    add_box(f"{prefix}_Bolster_{by}", (2.3, 0.55, 0.34), (0, by, 0.80), dark_steel, bevel=0.03, parent=root)
    for ay in axle_offs:
        add_cyl(f"{prefix}_Axle_{by}_{ay}", 0.085, 2.05, (0, by + ay, 0.46), dark_steel, rot=(0, math.pi / 2, 0), segs=14, parent=root)
        for wx in [-0.94, 0.94]:
            add_cyl(f"{prefix}_Wheel_{by}_{ay}_{wx}", 0.46, 0.14, (wx, by + ay, 0.46), bright_steel, rot=(0, math.pi / 2, 0), segs=24, parent=root)
            add_cyl(f"{prefix}_WheelHub_{by}_{ay}_{wx}", 0.32, 0.17, (wx, by + ay, 0.46), dark_steel, rot=(0, math.pi / 2, 0), segs=18, parent=root)
            ax_x = wx + math.copysign(0.20, wx)
            add_box(f"{prefix}_AxleBox_{by}_{ay}_{wx}", (0.24, 0.30, 0.24), (ax_x, by + ay, 0.48), rust_steel, bevel=0.02, parent=root)
            # Helical coil rings look (stacked torus-style discs)
            for sy_off in [-0.18, 0.18]:
                for sz_ring in [0.58, 0.62, 0.66, 0.70]:
                    add_cyl(f"{prefix}_Coil_{by}_{ay}_{wx}_{sy_off}_{sz_ring}", 0.062, 0.022, (ax_x, by + ay + sy_off, sz_ring), rust_steel, segs=10, parent=root)


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def build_locomotive(filename, body_rgb, stripe_rgb, loco_code="WAP-7", loco_num="30353", shed="GZB", loco_len=20.4, axles_per_bogie=3, seed=42):
    clear_scene()
    root = bpy.data.objects.new("LocomotiveRoot", None)
    bpy.context.collection.objects.link(root)

    font_bold = bpy.data.fonts.load(FONT_BOLD) if os.path.exists(FONT_BOLD) else None

    c_tex, r_tex, n_tex = make_loco_pbr_maps(filename, body_rgb, stripe_rgb, seed=seed)
    body_mat = make_pbr_mat("LocoBody", metallic=0.22, roughness=0.42, tex=c_tex, rough_tex=r_tex, norm_tex=n_tex)
    roof_mat = make_pbr_mat("LocoRoof", (0.48, 0.50, 0.54, 1.0), metallic=0.38, roughness=0.58)
    dark_steel = make_pbr_mat("DarkSteel", (0.09, 0.11, 0.14, 1.0), metallic=0.68, roughness=0.48)
    rust_steel = make_pbr_mat("RustSteel", (0.28, 0.17, 0.12, 1.0), metallic=0.52, roughness=0.68)
    bright_steel = make_pbr_mat("BrightSteel", (0.68, 0.71, 0.76, 1.0), metallic=0.88, roughness=0.24)
    glass_mat = make_pbr_mat("CabGlass", (0.04, 0.08, 0.12, 1.0), metallic=0.76, roughness=0.07)
    red_mat = make_pbr_mat("SignalRed", (0.76, 0.08, 0.08, 1.0), metallic=0.2, roughness=0.45)
    panto_yellow = make_pbr_mat("PantoYellow", (0.90, 0.68, 0.08, 1.0), metallic=0.45, roughness=0.35)
    headlamp_mat = make_pbr_mat("Headlamp", (1.0, 0.96, 0.82, 1.0), metallic=0.1, roughness=0.1, emission=(1.0, 0.95, 0.78, 1.0))
    amber_mat = make_pbr_mat("Flasher", (1.0, 0.55, 0.05, 1.0), metallic=0.1, roughness=0.2, emission=(1.0, 0.45, 0.0, 1.0))
    insulator_mat = make_pbr_mat("Insulator", (0.55, 0.22, 0.1, 1.0), metallic=0.05, roughness=0.35)
    decal_dark = make_pbr_mat("DecalDark", (0.07, 0.08, 0.10, 1.0), metallic=0.1, roughness=0.5)
    decal_white = make_pbr_mat("DecalWhite", (0.95, 0.96, 0.97, 1.0), metallic=0.1, roughness=0.45)

    half_y = loco_len / 2.0

    # Seamless Sculpted Locomotive Hull
    bm_hull = bmesh.new()
    y_nose = half_y
    y_brow = half_y - 0.36
    y_cab_back = half_y - 2.05
    sections = [
        (-y_nose,     1.42, 1.44, 1.25, 2.55, 2.58, 1.44),
        (-y_brow,     1.54, 1.54, 1.25, 2.55, 3.92, 1.34),
        (-y_cab_back, 1.54, 1.54, 1.25, 2.55, 4.08, 1.36),
        ( y_cab_back, 1.54, 1.54, 1.25, 2.55, 4.08, 1.36),
        ( y_brow,     1.54, 1.54, 1.25, 2.55, 3.92, 1.34),
        ( y_nose,     1.42, 1.44, 1.25, 2.55, 2.58, 1.44),
    ]
    rings = []
    for sy, hw_bot, hw_mid, z_bot, z_waist, z_top, hw_top in sections:
        ring = [
            bm_hull.verts.new((-hw_bot, sy, z_bot)),
            bm_hull.verts.new(( hw_bot, sy, z_bot)),
            bm_hull.verts.new(( hw_mid, sy, z_waist)),
            bm_hull.verts.new(( hw_top, sy, z_top)),
            bm_hull.verts.new((-hw_top, sy, z_top)),
            bm_hull.verts.new((-hw_mid, sy, z_waist)),
        ]
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(6):
            nk = (k + 1) % 6
            bm_hull.faces.new([rings[i][k], rings[i][nk], rings[i + 1][nk], rings[i + 1][k]])
    bm_hull.faces.new(rings[0][::-1])
    bm_hull.faces.new(rings[-1])
    bmesh.ops.bevel(bm_hull, geom=list(bm_hull.edges), offset=0.04, segments=2, affect='EDGES', clamp_overlap=True)

    hull_mesh = bpy.data.meshes.new("LocoHullMesh")
    bm_hull.to_mesh(hull_mesh)
    bm_hull.free()
    hull_obj = bpy.data.objects.new("LocoHull", hull_mesh)
    hull_obj.data.materials.append(body_mat)
    for p in hull_obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(hull_obj)
    hull_obj.parent = root
    apply_planar_body_uv(hull_obj, loco_len, 1.25, 4.08)

    # Crisp Vector Indian Railways Typography on BOTH Sides!
    side_text_mat = decal_white if body_rgb[0] < 0.3 else decal_dark
    stripe_text_mat = decal_dark if stripe_rgb[0] > 0.7 and stripe_rgb[1] > 0.5 else decal_white
    for sx, rz in [(-1.552, -math.pi / 2), (1.552, math.pi / 2)]:
        add_decal_text(f"SideIR_{sx}", "INDIAN RAILWAYS", 0.32, (sx, -0.5, 3.54), (math.pi / 2, 0, rz), side_text_mat, root, font_bold)
        add_decal_text(f"SideCode_{sx}", f"{loco_code}   {loco_num}   {shed}", 0.24, (sx, 4.2, 2.08), (math.pi / 2, 0, rz), stripe_text_mat, root, font_bold)

    # Roof equipment spine, dynamic brake grids & recessed side louvers
    add_box("RoofSpine", (2.45, loco_len - 4.4, 0.22), (0, 0, 4.14), roof_mat, bevel=0.05, parent=root)
    for side_x in [-1.54, 1.54]:
        for ly in [-5.4, -3.6, -1.8, 0.0, 1.8, 3.6, 5.4]:
            if abs(ly) < (half_y - 2.5):
                add_box(f"LouverFrame_{side_x}_{ly}", (0.04, 1.15, 1.02), (side_x, ly, 3.12), dark_steel, bevel=0.01, parent=root)
                for sl_z in [-0.34, -0.17, 0.0, 0.17, 0.34]:
                    add_box(f"LouverSlit_{side_x}_{ly}_{sl_z}", (0.055, 1.02, 0.045), (side_x, ly, 3.12 + sl_z), roof_mat, parent=root)
        for dir_y in [1, -1]:
            add_box(f"CabDoor_{side_x}_{dir_y}", (0.04, 0.72, 1.95), (side_x, dir_y * (half_y - 2.2), 2.38), dark_steel, parent=root)
            add_box(f"CabSideWin_{side_x}_{dir_y}", (0.045, 0.62, 0.65), (side_x, dir_y * (half_y - 1.15), 3.12), glass_mat, parent=root)
            # Rear-view side mirror near cab window (Screenshot 1!)
            add_box(f"Mirror_{side_x}_{dir_y}", (0.14, 0.08, 0.26), (side_x + math.copysign(0.10, side_x), dir_y * (half_y - 0.65), 3.12), dark_steel, bevel=0.01, parent=root)

    # Twin Cab Front Ends (Windshields + Stone Guards + Flasher Beacon + Number Stencils + Buffers + Cattle Guard + Hoses)
    for dir_y in [1, -1]:
        face_y = dir_y * (half_y - 0.18)
        tilt = dir_y * 0.26
        nose_rz = math.pi if dir_y == 1 else 0.0
        for wx in [-0.68, 0.68]:
            add_box(f"WinFrame_{dir_y}_{wx}", (1.06, 0.08, 0.74), (wx, face_y, 3.22), dark_steel, bevel=0.02, rot=(tilt, 0, 0), parent=root)
            add_box(f"WinGlass_{dir_y}_{wx}", (0.96, 0.10, 0.64), (wx, face_y + dir_y * 0.01, 3.22), glass_mat, rot=(tilt, 0, 0), parent=root)
            for gx in [-0.36, -0.18, 0.0, 0.18, 0.36]:
                add_box(f"Grille_{dir_y}_{wx}_{gx}", (0.015, 0.016, 0.66), (wx + gx, face_y + dir_y * 0.07, 3.22), dark_steel, rot=(tilt, 0, 0), parent=root)
            add_box(f"Wiper_{dir_y}_{wx}", (0.022, 0.02, 0.52), (wx + 0.08, face_y + dir_y * 0.06, 3.20), dark_steel, rot=(tilt, 0.35, 0), parent=root)

        add_box(f"TopPod_{dir_y}", (0.64, 0.42, 0.30), (0, dir_y * (y_brow + 0.06), 3.98), dark_steel, bevel=0.04, parent=root)
        add_cyl(f"TopLamp_{dir_y}", 0.10, 0.12, (0, dir_y * (y_brow + 0.24), 3.98), headlamp_mat, rot=(math.pi / 2, 0, 0), parent=root)
        add_cyl(f"Flasher_{dir_y}", 0.065, 0.14, (0, dir_y * (y_brow + 0.02), 4.18), amber_mat, parent=root)
        for hx in [-0.52, 0.52]:
            add_cyl(f"Horn_{dir_y}_{hx}", 0.075, 0.36, (hx, dir_y * (y_brow + 0.10), 3.98), dark_steel, rot=(math.pi / 2, 0, 0), parent=root)

        nose_y = dir_y * (y_nose + 0.02)
        add_box(f"CenterPod_{dir_y}", (0.56, 0.14, 0.24), (0, nose_y, 2.38), dark_steel, bevel=0.02, parent=root)
        for mx in [-0.13, 0.13]:
            add_cyl(f"CenterBulb_{dir_y}_{mx}", 0.075, 0.06, (mx, nose_y + dir_y * 0.06, 2.38), headlamp_mat, rot=(math.pi / 2, 0, 0), parent=root)
        for lx in [-1.02, 1.02]:
            add_box(f"HeadBox_{dir_y}_{lx}", (0.28, 0.14, 0.42), (lx, nose_y, 2.42), dark_steel, bevel=0.02, parent=root)
            add_cyl(f"HeadBulb_{dir_y}_{lx}", 0.095, 0.06, (lx, nose_y + dir_y * 0.06, 2.48), headlamp_mat, rot=(math.pi / 2, 0, 0), parent=root)

        # Crisp nose numerals & shed stencil ("WAP-7  GZB  30353") right across nose red stripe
        add_decal_text(
            f"NoseNum_{dir_y}", f"{loco_code}   {shed}   {loco_num}", 0.15,
            (0, nose_y - dir_y * 0.01, 2.02), (math.pi / 2, 0, nose_rz), decal_white, root, font_bold,
        )
        for gx in [-1.36, 1.36]:
            add_cyl(f"NoseGrab_{dir_y}_{gx}", 0.018, 0.92, (gx, dir_y * (half_y - 0.10), 2.15), bright_steel, segs=8, parent=root)

        beam_y = dir_y * (half_y + 0.06)
        add_box(f"BufferBeam_{dir_y}", (3.02, 0.28, 0.40), (0, beam_y, 1.14), dark_steel, bevel=0.03, parent=root)
        add_box(f"Coupler_{dir_y}", (0.34, 0.52, 0.34), (0, beam_y + dir_y * 0.22, 1.05), dark_steel, bevel=0.03, parent=root)
        for bx in [-0.95, 0.95]:
            add_cyl(f"BufShank_{dir_y}_{bx}", 0.125, 0.34, (bx, beam_y + dir_y * 0.19, 1.12), dark_steel, rot=(math.pi / 2, 0, 0), parent=root)
            add_cyl(f"BufDisc_{dir_y}_{bx}", 0.23, 0.08, (bx, beam_y + dir_y * 0.37, 1.12), rust_steel, rot=(math.pi / 2, 0, 0), parent=root)

        for gx in [-1.02, -0.76, -0.50, -0.25, 0.0, 0.25, 0.50, 0.76, 1.02]:
            add_box(f"CGV_{dir_y}_{gx}", (0.04, 0.05, 0.68), (gx, beam_y + dir_y * 0.04, 0.56), dark_steel, parent=root)
        for gz in [0.34, 0.58, 0.82]:
            add_box(f"CGH_{dir_y}_{gz}", (2.35, 0.05, 0.04), (0, beam_y + dir_y * 0.04, gz), dark_steel, parent=root)

        for hx in [-0.55, -0.35, 0.35, 0.55]:
            add_hose(
                f"Hose_{dir_y}_{hx}",
                (hx, beam_y + dir_y * 0.08, 1.04),
                (hx * 0.85, beam_y + dir_y * 0.28, 0.62),
                (hx * 0.55, beam_y + dir_y * 0.12, 0.46),
                0.026, dark_steel, root,
            )

    add_box("Underframe", (2.98, loco_len - 0.5, 0.36), (0, 0, 1.18), dark_steel, bevel=0.03, parent=root)
    add_cyl("MainTank", 0.35, 4.4, (0, 0, 0.72), dark_steel, rot=(math.pi / 2, 0, 0), parent=root)
    for sx in [-1.12, 1.12]:
        add_cyl(f"AirRes_{sx}", 0.21, 2.2, (sx, 0, 0.82), dark_steel, rot=(math.pi / 2, 0, 0), parent=root)

    bogie_y_off = half_y - 4.4
    axle_offs = [-1.5, 0.0, 1.5] if axles_per_bogie == 3 else [-1.25, 1.25]
    for by in [-bogie_y_off, bogie_y_off]:
        add_open_bogie("Loco", by, axle_offs, dark_steel, bright_steel, rust_steel, root)

    add_cyl("HVBus", 0.025, 10.8, (0, 0, 4.38), red_mat, rot=(math.pi / 2, 0, 0), parent=root)
    for iy in [-5.2, -2.6, 0.0, 2.6, 5.2]:
        add_cyl(f"Ins_{iy}", 0.08, 0.24, (0, iy, 4.26), insulator_mat, parent=root)
    for py in [-4.8, 4.8]:
        add_box(f"PantoBase_{py}", (1.35, 1.65, 0.12), (0, py, 4.28), red_mat, bevel=0.02, parent=root)
        if py < 0:
            add_cyl(f"PanLow_{py}", 0.032, 1.15, (0, py + 0.32, 4.65), panto_yellow, rot=(-0.58, 0, 0), segs=10, parent=root)
            for ux in [-0.36, 0.36]:
                add_cyl(f"PanUp_{py}_{ux}", 0.025, 1.18, (ux * 0.5, py + 0.28, 5.14), panto_yellow, rot=(0.56, ux * 0.28, 0), segs=10, parent=root)
            add_box(f"PanHead_{py}", (1.72, 0.28, 0.05), (0, py, 5.44), bright_steel, bevel=0.015, parent=root)
            for hx in [-0.90, 0.90]:
                add_box(f"PanHorn_{py}_{hx}", (0.18, 0.14, 0.04), (hx, py, 5.40), bright_steel, rot=(0, math.copysign(0.38, hx), 0), parent=root)
        else:
            add_box(f"PanFold_{py}", (1.45, 1.25, 0.10), (0, py, 4.38), panto_yellow, bevel=0.02, parent=root)

    export_glb(filename)


def build_lhb_coach(filename="IR_LHB_Coach.glb"):
    clear_scene()
    root = bpy.data.objects.new("LHBCoachRoot", None)
    bpy.context.collection.objects.link(root)

    font_bold = bpy.data.fonts.load(FONT_BOLD) if os.path.exists(FONT_BOLD) else None

    c_tex, r_tex, n_tex = make_lhb_pbr_maps("LHB", seed=77)
    body_mat = make_pbr_mat("LHBBody", metallic=0.26, roughness=0.34, tex=c_tex, rough_tex=r_tex, norm_tex=n_tex)
    red_mat = make_pbr_mat("LHBRed", (0.78, 0.07, 0.08, 1.0), metallic=0.18, roughness=0.38)
    dark_steel = make_pbr_mat("DarkSteel", (0.09, 0.11, 0.14, 1.0), metallic=0.65, roughness=0.50)
    rust_steel = make_pbr_mat("RustSteel", (0.28, 0.18, 0.13, 1.0), metallic=0.52, roughness=0.68)
    bright_steel = make_pbr_mat("BrightSteel", (0.68, 0.71, 0.76, 1.0), metallic=0.86, roughness=0.25)
    glass_mat = make_pbr_mat("CoachGlass", (0.04, 0.09, 0.14, 1.0), metallic=0.80, roughness=0.06)
    frame_mat = make_pbr_mat("WinFrame", (0.22, 0.24, 0.28, 1.0), metallic=0.62, roughness=0.34)
    yellow_mat = make_pbr_mat("DestBoard", (0.94, 0.80, 0.12, 1.0), metallic=0.05, roughness=0.42)
    decal_dark = make_pbr_mat("DecalDark", (0.08, 0.09, 0.11, 1.0), metallic=0.1, roughness=0.5)
    decal_white = make_pbr_mat("DecalWhite", (0.95, 0.96, 0.97, 1.0), metallic=0.1, roughness=0.45)

    coach_len = 23.2
    bm = bmesh.new()
    half_y = coach_len / 2.0
    prof = [
        (-1.46, 1.12), (-1.52, 1.32), (-1.52, 3.48), (-1.36, 3.74),
        (-0.80, 3.92), ( 0.00, 3.98), ( 0.80, 3.92), ( 1.36, 3.74),
        ( 1.52, 3.48), ( 1.52, 1.32), ( 1.46, 1.12),
    ]
    rings = [[bm.verts.new((px, sy, pz)) for px, pz in prof] for sy in [-half_y, -half_y + 0.25, 0.0, half_y - 0.25, half_y]]
    for i in range(len(rings) - 1):
        for k in range(len(prof)):
            nk = (k + 1) % len(prof)
            bm.faces.new([rings[i][k], rings[i][nk], rings[i + 1][nk], rings[i + 1][k]])
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.025, segments=2, affect='EDGES', clamp_overlap=True)

    shell_mesh = bpy.data.meshes.new("LHB_ShellMesh")
    bm.to_mesh(shell_mesh)
    bm.free()
    shell_obj = bpy.data.objects.new("CoachShell", shell_mesh)
    shell_obj.data.materials.append(body_mat)
    for p in shell_obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(shell_obj)
    shell_obj.parent = root
    apply_planar_body_uv(shell_obj, coach_len, 1.12, 3.98)

    for ay in [-8.6, 8.6]:
        add_box(f"RoofAC_{ay}", (1.65, 2.0, 0.08), (0, ay, 3.96), dark_steel, bevel=0.015, parent=root)

    for side_x in [-1.525, 1.525]:
        rz = -math.pi / 2 if side_x < 0 else math.pi / 2
        tx_off = math.copysign(0.01, side_x)
        # Authentic LHB Coach Lettering & Numbering (Screenshot 2!)
        add_decal_text(f"LHBNum_{side_x}", "17958/C", 0.16, (side_x + tx_off, -6.5, 3.16), (math.pi / 2, 0, rz), decal_dark, root, font_bold)
        add_decal_text(f"LHBClass_{side_x}", "AC THREE TIER", 0.16, (side_x + tx_off, 5.2, 3.16), (math.pi / 2, 0, rz), decal_dark, root, font_bold)
        add_decal_text(f"LHBZone_{side_x}", "NWR", 0.15, (side_x + tx_off, -10.8, 2.35), (math.pi / 2, 0, rz), decal_dark, root, font_bold)
        add_decal_text(f"LHBTrain_{side_x}", "12951   NDLS-MMCT", 0.10, (side_x + math.copysign(0.012, side_x), -1.6, 3.22), (math.pi / 2, 0, rz), decal_dark, root, font_bold)

        for wy in [-7.6, -5.9, -4.2, -2.5, -0.8, 0.9, 2.6, 4.3, 6.0, 7.7]:
            add_box(f"WinRim_{side_x}_{wy}", (0.025, 1.24, 0.86), (side_x, wy, 2.58), frame_mat, bevel=0.008, parent=root)
            add_box(f"Win_{side_x}_{wy}", (0.032, 1.14, 0.76), (side_x, wy, 2.58), glass_mat, parent=root)
        for dy in [-1.6, 1.0]:
            add_box(f"Board_{side_x}_{dy}", (0.015, 1.45, 0.16), (side_x, dy, 3.22), yellow_mat, parent=root)
        for door_y in [-9.65, 9.65]:
            add_box(f"Door_{side_x}_{door_y}", (0.03, 0.94, 2.02), (side_x, door_y, 2.18), red_mat, bevel=0.015, parent=root)
            add_box(f"DoorWin_{side_x}_{door_y}", (0.04, 0.38, 0.68), (side_x, door_y, 2.62), glass_mat, parent=root)
            add_box(f"DoorHandle_{side_x}_{door_y}", (0.05, 0.04, 0.24), (side_x, door_y - 0.35, 2.05), bright_steel, parent=root)
            for step_i in range(4):
                add_box(f"Step_{side_x}_{door_y}_{step_i}", (0.22, 0.86, 0.035), (side_x - math.copysign(0.06, side_x), door_y, 0.56 + step_i * 0.17), bright_steel, parent=root)

    add_box("BatteryBox", (2.25, 5.8, 0.58), (0, 0, 0.84), dark_steel, bevel=0.03, parent=root)
    for ry in [-3.8, 3.8]:
        add_cyl(f"UnderCyl_{ry}", 0.21, 1.5, (0.65, ry, 0.90), dark_steel, rot=(0, math.pi / 2, 0), parent=root)
    for end_y in [-11.72, 11.72]:
        add_box(f"Vestibule_{end_y}", (1.12, 0.42, 2.22), (0, end_y, 2.24), dark_steel, bevel=0.04, parent=root)
        add_box(f"EndCoupler_{end_y}", (0.28, 0.42, 0.26), (0, end_y + math.copysign(0.26, end_y), 1.02), dark_steel, parent=root)

    for by in [-7.6, 7.6]:
        add_open_bogie("Fiat", by, [-1.15, 1.15], dark_steel, bright_steel, rust_steel, root)

    export_glb(filename)


if __name__ == "__main__":
    build_locomotive("IR_WAP7.glb", body_rgb=(0.89, 0.90, 0.92), stripe_rgb=(0.76, 0.09, 0.09), loco_code="WAP-7", loco_num="30353", shed="GZB", loco_len=20.4, axles_per_bogie=3, seed=11)
    build_locomotive("IR_WAP5.glb", body_rgb=(0.90, 0.91, 0.93), stripe_rgb=(0.14, 0.30, 0.66), loco_code="WAP-5", loco_num="30042", shed="BRC", loco_len=18.2, axles_per_bogie=2, seed=22)
    build_locomotive("IR_WAG9.glb", body_rgb=(0.12, 0.37, 0.17), stripe_rgb=(0.92, 0.74, 0.08), loco_code="WAG-9", loco_num="31412", shed="KYN", loco_len=20.4, axles_per_bogie=3, seed=33)
    build_lhb_coach("IR_LHB_Coach.glb")
