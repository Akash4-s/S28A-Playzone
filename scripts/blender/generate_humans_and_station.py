import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../admin/public/models"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_image(name, arr, colorspace='sRGB'):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def height_to_normal_map(name, h_map, strength=2.0):
    dy, dx = np.gradient(h_map)
    dx *= strength
    dy *= strength
    nz = np.ones_like(dx)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + nz * nz)
    arr = np.ones((*h_map.shape, 4), dtype=np.float32)
    arr[:, :, 0] = np.clip((-dx * inv) * 0.5 + 0.5, 0.0, 1.0)
    arr[:, :, 1] = np.clip((-dy * inv) * 0.5 + 0.5, 0.0, 1.0)
    arr[:, :, 2] = np.clip((nz * inv) * 0.5 + 0.5, 0.0, 1.0)
    return make_image(name, arr, colorspace='Non-Color')


def make_fabric_maps(name, rgb, weave=0.018, stripe=False, kurta_placket=False, suit_lapel=False, seed=10):
    rng = np.random.default_rng(seed)
    w, h = 512, 512
    arr = np.ones((h, w, 4), dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = rgb[ch]

    wx = np.sin(np.linspace(0, 220 * math.pi, w))[None, :]
    wy = np.sin(np.linspace(0, 220 * math.pi, h))[:, None]
    grain = (wx * wy) * weave * 0.4 + rng.normal(0.0, weave * 0.28, (h, w))
    # Organic vertical cloth fold heightfield + diagonal tension creases
    xs = np.linspace(0, 1, w)[None, :]
    ys = np.linspace(0, 1, h)[:, None]
    folds = np.sin(xs * 14 * math.pi + np.sin(ys * 4 * math.pi) * 0.8) * 0.25 + np.sin(ys * 18 * math.pi) * 0.08
    v_shade = np.linspace(-0.04, 0.03, h)[:, None]
    for ch in range(3):
        arr[:, :, ch] = np.clip(arr[:, :, ch] + grain + folds * 0.045 + v_shade, 0.02, 0.96)

    if stripe:
        # Intricate traditional shawl/stole diamond geometric border (Screenshot 3!)
        for sx in range(0, w, 32):
            arr[:, sx:sx + 6, :3] = np.clip(arr[:, sx:sx + 6, :3] * 0.58 + 0.08, 0.0, 1.0)
        diam = (np.abs(((xs * 16) % 1.0) - 0.5) + np.abs(((ys * 16) % 1.0) - 0.5)) < 0.32
        for ch, val in enumerate([0.36, 0.24, 0.14]):
            arr[:, :, ch] = np.where(diam, val, arr[:, :, ch])

    if kurta_placket:
        arr[int(0.64 * h):int(0.97 * h), int(0.488 * w):int(0.512 * w), :3] *= 0.72
        for by in [0.72, 0.80, 0.88]:
            arr[int(by * h) - 3:int(by * h) + 3, int(0.496 * w) - 3:int(0.496 * w) + 3, :3] = [0.85, 0.82, 0.76]

    if suit_lapel:
        v_mask = (ys > 0.72) & (np.abs(xs - 0.5) < (ys - 0.70) * 0.22)
        for ch, val in enumerate([0.92, 0.93, 0.95]):
            arr[:, :, ch] = np.where(v_mask, val, arr[:, :, ch])
        arr[int(0.67 * h):int(0.70 * h), int(0.56 * w):int(0.61 * w), :3] = [0.84, 0.86, 0.90]

    height = folds * 0.7 + (wx * wy) * 0.25
    return make_image(f"{name}_Col", arr, 'sRGB'), height_to_normal_map(f"{name}_Norm", height, strength=2.2)


def make_face_maps(name, skin_rgb, hair_rgb, beard=False):
    rng = np.random.default_rng(77)
    w, h = 512, 512
    arr = np.ones((h, w, 4), dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = skin_rgb[ch]

    skin_noise = rng.normal(0.0, 0.010, (h, w))
    for ch in range(3):
        arr[:, :, ch] = np.clip(arr[:, :, ch] + skin_noise, 0.02, 0.97)

    ys = np.linspace(0, 1, h)[:, None]
    xs = np.linspace(0, 1, w)[None, :]
    height = skin_noise * 0.4

    # Warm cheeks & natural under-eye / nose-wing soft shading
    cheek_l = np.exp(-(((xs - 0.41) / 0.045) ** 2 + ((ys - 0.47) / 0.045) ** 2)) * 0.04
    cheek_r = np.exp(-(((xs - 0.59) / 0.045) ** 2 + ((ys - 0.47) / 0.045) ** 2)) * 0.04
    arr[:, :, 0] = np.clip(arr[:, :, 0] + cheek_l + cheek_r, 0, 1)

    # Hairline & sideburns
    hairline_v = 0.73 - 0.04 * np.cos((xs - 0.5) * math.pi * 2.5)
    hair_mask = (ys > hairline_v) | (xs < 0.31) | (xs > 0.69)
    sideburn = ((xs > 0.29) & (xs < 0.355) & (ys > 0.38) & (ys <= 0.74)) | ((xs > 0.645) & (xs < 0.71) & (ys > 0.38) & (ys <= 0.74))
    hair_tex = rng.normal(0.0, 0.02, (h, w))
    for ch in range(3):
        arr[:, :, ch] = np.where(hair_mask | sideburn, hair_rgb[ch] + hair_tex, arr[:, :, ch])

    # Subtle eye socket shadow around 3D eyeball openings (3D eyes sit in sockets!)
    for ex in [0.445, 0.555]:
        sock = np.exp(-(((xs - ex) / 0.028) ** 2 + ((ys - 0.535) / 0.018) ** 2))
        for ch in range(3):
            arr[:, :, ch] *= (1.0 - sock * 0.28)
        dx = xs - ex
        brow = (((dx) / 0.030) ** 2 + ((ys - (0.585 - 0.5 * dx * dx * 12)) / 0.007) ** 2) < 1.0
        for ch in range(3):
            arr[:, :, ch] = np.where(brow, hair_rgb[ch], arr[:, :, ch])

    # Soft sculpted lips
    mouth_y = 0.375 + 0.7 * (xs - 0.50) ** 2
    lip = (((xs - 0.50) / 0.028) ** 2 + ((ys - mouth_y) / 0.009) ** 2) < 1.0
    for ch, val in enumerate([skin_rgb[0] * 0.66 + 0.10, skin_rgb[1] * 0.46, skin_rgb[2] * 0.44]):
        arr[:, :, ch] = np.where(lip, val, arr[:, :, ch])

    stache_y = 0.402 - 2.2 * (xs - 0.50) ** 2
    mustache = (((xs - 0.50) / 0.044) ** 2 + ((ys - stache_y) / 0.008) ** 2) < 1.0
    if beard:
        beard_zone = (ys < 0.39) & (ys > 0.14) & (np.abs(xs - 0.50) < (0.14 - (0.38 - ys) * 0.24)) & ~lip
        for ch in range(3):
            arr[:, :, ch] = np.where(mustache | beard_zone, hair_rgb[ch] + hair_tex, arr[:, :, ch])
        height = np.where(mustache | beard_zone, height + 0.25 + hair_tex * 3.0, height)
    else:
        for ch in range(3):
            arr[:, :, ch] = np.where(mustache, hair_rgb[ch] + hair_tex, arr[:, :, ch])

    arr = np.clip(arr, 0.02, 0.98)
    return make_image(f"{name}_Col", arr, 'sRGB'), height_to_normal_map(f"{name}_Norm", height, strength=1.8)


def make_mat(name, color=(0.7, 0.7, 0.7, 1.0), roughness=0.75, metallic=0.05, tex=None, norm_tex=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if tex is not None:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = tex
        tn.extension = 'EXTEND'
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    if norm_tex is not None:
        nn = nt.nodes.new("ShaderNodeTexImage")
        nn.image = norm_tex
        nn.extension = 'EXTEND'
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.75
        nt.links.new(nn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def subsurf_mesh(name, bm, loc, mat, levels=1, rot=(0, 0, 0), parent=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = smooth
    bpy.context.collection.objects.link(obj)
    if levels > 0:
        mod = obj.modifiers.new("Subsurf", 'SUBSURF')
        mod.levels = levels
        mod.render_levels = levels
    if parent:
        obj.parent = parent
    return obj


def apply_cylindrical_front_uv(obj, z_min, z_max):
    mesh = obj.data
    uv_layer = mesh.uv_layers.new(name="UVMap") if not mesh.uv_layers else mesh.uv_layers.active
    span_z = max(0.05, z_max - z_min)
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            ang = math.atan2(v.x, v.y)
            u = 0.5 + ang / (2.0 * math.pi)
            vz = (v.z - z_min) / span_z
            uv_layer.data[loop_idx].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, vz)))


def make_curved_limb(name, r_top, r_bot, length, loc, mat, parent, drift_x=0.0, drift_y=0.0, top_cap_r=None, bot_cap_r=None, tuck_top_x=0.0):
    """Organic limb that can curve smoothly outward/forward for relaxed posture."""
    bm = bmesh.new()
    segs = 14
    rings = 7
    verts_rings = []
    for ri in range(rings):
        t = ri / (rings - 1)
        z = -t * length
        swell = 1.0 + 0.09 * math.sin(t * math.pi)
        rad = (r_top * (1.0 - t) + r_bot * t) * swell
        ox = tuck_top_x * (1.0 - min(1.0, t * 2.5)) + drift_x * t
        oy = drift_y * t
        ring = []
        for si in range(segs):
            ang = (si / segs) * math.pi * 2
            ring.append(bm.verts.new((math.cos(ang) * rad + ox, math.sin(ang) * rad + oy, z)))
        verts_rings.append(ring)
    for ri in range(rings - 1):
        for si in range(segs):
            ns = (si + 1) % segs
            bm.faces.new([verts_rings[ri][si], verts_rings[ri][ns], verts_rings[ri + 1][ns], verts_rings[ri + 1][si]])
    bm.faces.new(verts_rings[0][::-1])
    bm.faces.new(verts_rings[-1])

    if top_cap_r:
        res = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=top_cap_r)
        bmesh.ops.translate(bm, vec=(tuck_top_x, 0, -0.01), verts=res["verts"])
    if bot_cap_r:
        res = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=bot_cap_r)
        bmesh.ops.translate(bm, vec=(drift_x, drift_y, -length), verts=res["verts"])

    obj = subsurf_mesh(name, bm, loc, mat, levels=1, parent=parent)
    apply_cylindrical_front_uv(obj, -length - 0.05, 0.05)
    return obj


def build_human(filename, cloth_rgb, pant_rgb, skin_rgb, scarf=False, kurta=True, turban=False,
                beard=True, badge=False, tie=False, rolled_sleeves=False, sandals=False,
                cap_rgb=(0.45, 0.43, 0.38), seed=10):
    clear_scene()
    root = bpy.data.objects.new("HumanRoot", None)
    bpy.context.collection.objects.link(root)

    cloth_col, cloth_norm = make_fabric_maps(f"{filename}_Cloth", cloth_rgb, weave=0.016, kurta_placket=kurta, suit_lapel=tie, seed=seed)
    sleeve_col, sleeve_norm = make_fabric_maps(f"{filename}_Sleeve", cloth_rgb, weave=0.016, seed=seed + 5)
    pant_col, pant_norm = make_fabric_maps(f"{filename}_Pant", pant_rgb, weave=0.015, seed=seed + 1)
    scarf_col, scarf_norm = make_fabric_maps(f"{filename}_Scarf", (0.80, 0.64, 0.34), weave=0.02, stripe=True, seed=seed + 2)
    face_col, face_norm = make_face_maps(f"{filename}_Face", skin_rgb, (0.05, 0.045, 0.04), beard=beard)

    cloth_mat = make_mat("ClothMat", roughness=0.86, tex=cloth_col, norm_tex=cloth_norm)
    sleeve_mat = make_mat("SleeveMat", roughness=0.86, tex=sleeve_col, norm_tex=sleeve_norm)
    pant_mat = make_mat("PantMat", roughness=0.88, tex=pant_col, norm_tex=pant_norm)
    scarf_mat = make_mat("ScarfMat", roughness=0.84, tex=scarf_col, norm_tex=scarf_norm)
    skin_mat = make_mat("SkinMat", (*skin_rgb, 1.0), roughness=0.72)
    face_mat = make_mat("FaceMat", roughness=0.70, tex=face_col, norm_tex=face_norm)
    hair_mat = make_mat("HairMat", (0.055, 0.05, 0.045, 1.0), roughness=0.92, norm_tex=face_norm)
    shoe_mat = make_mat("ShoeMat", (0.09, 0.09, 0.11, 1.0), roughness=0.58)
    cap_mat = make_mat("CapMat", (*cap_rgb, 1.0) if not turban else (0.72, 0.08, 0.08, 1.0), roughness=0.86, norm_tex=sleeve_norm)
    brass_mat = make_mat("BrassBadge", (0.85, 0.68, 0.18, 1.0), roughness=0.35, metallic=0.78)
    sclera_mat = make_mat("EyeSclera", (0.78, 0.76, 0.73, 1.0), roughness=0.18)
    iris_mat = make_mat("EyeIris", (0.09, 0.055, 0.035, 1.0), roughness=0.08)

    torso_grp = bpy.data.objects.new("Torso", None)
    torso_grp.location = (0, 0, 0.86)
    bpy.context.collection.objects.link(torso_grp)
    torso_grp.parent = root

    bm_t = bmesh.new()
    segs = 22
    profile = [
        (0.192, 0.146, -0.25 if kurta else -0.04),
        (0.182, 0.138, -0.02),
        (0.162, 0.118,  0.14),
        (0.192, 0.134,  0.34),
        (0.214, 0.128,  0.46),
        (0.155, 0.105,  0.53),
        (0.064, 0.064,  0.58),
    ]
    rings = []
    for rx, ry, pz in profile:
        ring = []
        for si in range(segs):
            a = (si / segs) * math.pi * 2
            ring.append(bm_t.verts.new((math.cos(a) * rx, math.sin(a) * ry, pz)))
        rings.append(ring)
    for ri in range(len(rings) - 1):
        for si in range(segs):
            ns = (si + 1) % segs
            bm_t.faces.new([rings[ri][si], rings[ri][ns], rings[ri + 1][ns], rings[ri + 1][si]])
    bm_t.faces.new(rings[0][::-1])
    bm_t.faces.new(rings[-1])
    torso_obj = subsurf_mesh("TorsoMesh", bm_t, (0, 0, 0), cloth_mat, levels=1, parent=torso_grp)
    apply_cylindrical_front_uv(torso_obj, -0.25 if kurta else -0.04, 0.58)

    if scarf:
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.098, minor_radius=0.030, major_segments=22, minor_segments=10, location=(0, 0.01, 0.54)
        )
        collar_obj = bpy.context.active_object
        collar_obj.name = "ScarfCollar"
        collar_obj.scale = (1.0, 0.94, 0.88)
        collar_obj.data.materials.append(scarf_mat)
        for p in collar_obj.data.polygons:
            p.use_smooth = True
        collar_obj.parent = torso_grp
        apply_cylindrical_front_uv(collar_obj, -0.05, 0.05)

        bm_st = bmesh.new()
        bmesh.ops.create_cube(bm_st, size=1.0)
        bmesh.ops.scale(bm_st, vec=(0.086, 0.024, 0.36), verts=bm_st.verts)
        bmesh.ops.bevel(bm_st, geom=list(bm_st.edges), offset=0.008, segments=2, affect='EDGES', clamp_overlap=True)
        st_obj = subsurf_mesh("ScarfTail", bm_st, (0.062, 0.130, 0.36), scarf_mat, levels=1, rot=(-0.06, 0.04, 0), parent=torso_grp)
        apply_cylindrical_front_uv(st_obj, -0.18, 0.18)

    if tie:
        bm_tie = bmesh.new()
        bmesh.ops.create_cube(bm_tie, size=1.0)
        bmesh.ops.scale(bm_tie, vec=(0.042, 0.012, 0.31), verts=bm_tie.verts)
        bmesh.ops.bevel(bm_tie, geom=list(bm_tie.edges), offset=0.004, segments=2, affect='EDGES', clamp_overlap=True)
        subsurf_mesh("Tie", bm_tie, (0, 0.126, 0.38), make_mat("TieMat", (0.28, 0.03, 0.05, 1.0), 0.55), levels=0, rot=(0.05, 0, 0), parent=torso_grp)

    # Head Group with Sculpted Brow, Cheekbones, Recessed Eye Sockets & 3D Glossy Eyes
    head_grp = bpy.data.objects.new("Head", None)
    head_grp.location = (0, 0, 1.42)
    bpy.context.collection.objects.link(head_grp)
    head_grp.parent = root

    make_curved_limb("Neck", 0.046, 0.056, 0.11, (0, 0, 0.075), skin_mat, head_grp)

    bm_h = bmesh.new()
    bmesh.ops.create_uvsphere(bm_h, u_segments=28, v_segments=20, radius=0.104)
    for v in bm_h.verts:
        v.co.x *= 0.88
        v.co.y *= 0.98
        v.co.z *= 1.06
        if v.co.z < -0.02:
            t_j = min(1.0, (-0.02 - v.co.z) / 0.09)
            v.co.x *= (1.0 - 0.24 * t_j)
            if v.co.y > 0:
                v.co.y += 0.010 * (1.0 - t_j)
        # Subtle eye socket depression so 3D eyes sit naturally beneath brow ridge!
        if v.co.y > 0.04:
            for ex in [-0.032, 0.032]:
                d_eye = math.hypot(v.co.x - ex, v.co.z - 0.014)
                if d_eye < 0.026:
                    v.co.y -= 0.012 * (1.0 - d_eye / 0.026)
    skull_obj = subsurf_mesh("Skull", bm_h, (0, 0, 0.165), face_mat, levels=1, parent=head_grp)
    sm = skull_obj.data
    uv_l = sm.uv_layers.new(name="UVMap")
    for poly in sm.polygons:
        for li in poly.loop_indices:
            co = sm.vertices[sm.loops[li].vertex_index].co
            ang = math.atan2(co.x, co.y)
            u = 0.5 + ang / (2.0 * math.pi)
            v_uv = 0.5 + math.asin(max(-1.0, min(1.0, co.z / 0.114))) / math.pi
            uv_l.data[li].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, v_uv)))

    # Natural Almond Eyes (Larger Iris + Skin Upper/Lower Eyelids so eyes look calm & realistic, never bug-eyed!)
    for ex in [-0.031, 0.031]:
        bm_ey = bmesh.new()
        bmesh.ops.create_uvsphere(bm_ey, u_segments=10, v_segments=8, radius=0.0115)
        bmesh.ops.scale(bm_ey, vec=(1.05, 0.75, 0.85), verts=bm_ey.verts)
        subsurf_mesh(f"Eye_{ex}", bm_ey, (ex, 0.089, 0.178), sclera_mat, levels=0, parent=head_grp)
        bm_ir = bmesh.new()
        bmesh.ops.create_uvsphere(bm_ir, u_segments=10, v_segments=8, radius=0.0078)
        bmesh.ops.scale(bm_ir, vec=(1.0, 0.65, 1.0), verts=bm_ir.verts)
        subsurf_mesh(f"Iris_{ex}", bm_ir, (ex, 0.095, 0.177), iris_mat, levels=0, parent=head_grp)
        # Upper eyelid hood covering top 40% of eye
        bm_lid = bmesh.new()
        bmesh.ops.create_uvsphere(bm_lid, u_segments=10, v_segments=8, radius=0.0128)
        for v in list(bm_lid.verts):
            if v.co.z < 0.001:
                v.co.z = 0.001
        bmesh.ops.scale(bm_lid, vec=(1.12, 0.85, 0.92), verts=bm_lid.verts)
        subsurf_mesh(f"UpperLid_{ex}", bm_lid, (ex, 0.089, 0.180), skin_mat, levels=0, parent=head_grp)

    # Natural Nose Bridge + Nostrils
    bm_n = bmesh.new()
    bmesh.ops.create_cube(bm_n, size=1.0)
    bmesh.ops.scale(bm_n, vec=(0.022, 0.028, 0.044), verts=bm_n.verts)
    for v in bm_n.verts:
        if v.co.z > 0:
            v.co.x *= 0.55
            v.co.y *= 0.45
    bmesh.ops.bevel(bm_n, geom=list(bm_n.edges), offset=0.004, segments=2, affect='EDGES', clamp_overlap=True)
    subsurf_mesh("Nose", bm_n, (0, 0.096, 0.164), skin_mat, levels=1, rot=(-0.18, 0, 0), parent=head_grp)

    for ex in [-0.088, 0.088]:
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=8, v_segments=6, radius=0.019)
        bmesh.ops.scale(bm_e, vec=(0.45, 0.72, 1.25), verts=bm_e.verts)
        subsurf_mesh(f"Ear_{ex}", bm_e, (ex, -0.005, 0.162), skin_mat, levels=1, parent=head_grp)

    if beard:
        # Tightly-hugged sculpted jawline beard (follows chin contour cleanly without bulging!)
        bm_b = bmesh.new()
        bmesh.ops.create_uvsphere(bm_b, u_segments=16, v_segments=12, radius=0.086)
        for v in list(bm_b.verts):
            if v.co.z > 0.0 or v.co.y < -0.015:
                v.co.z = min(v.co.z, 0.0)
                v.co.y = max(v.co.y, -0.015)
        bmesh.ops.scale(bm_b, vec=(0.80, 0.92, 0.72), verts=bm_b.verts)
        b_obj = subsurf_mesh("BeardVol", bm_b, (0, 0.022, 0.104), hair_mat, levels=1, parent=head_grp)
        apply_cylindrical_front_uv(b_obj, -0.08, 0.02)

    if turban:
        bm_td = bmesh.new()
        bmesh.ops.create_uvsphere(bm_td, u_segments=18, v_segments=10, radius=0.102)
        for v in list(bm_td.verts):
            if v.co.z < -0.005:
                v.co.z = -0.005
        bmesh.ops.scale(bm_td, vec=(0.90, 1.02, 0.85), verts=bm_td.verts)
        subsurf_mesh("PagdiDome", bm_td, (0, -0.006, 0.212), cap_mat, levels=1, rot=(-0.12, 0, 0), parent=head_grp)

        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.095, minor_radius=0.024, major_segments=22, minor_segments=10, location=(0, -0.006, 0.222)
        )
        t_ring = bpy.context.active_object
        t_ring.name = "Headwear"
        t_ring.scale = (0.93, 1.04, 1.15)
        t_ring.rotation_euler = (-0.14, 0, 0)
        t_ring.data.materials.append(cap_mat)
        for p in t_ring.data.polygons:
            p.use_smooth = True
        t_ring.parent = head_grp
    elif kurta:
        bm_c = bmesh.new()
        bmesh.ops.create_uvsphere(bm_c, u_segments=18, v_segments=10, radius=0.100)
        for v in list(bm_c.verts):
            if v.co.z < -0.005:
                v.co.z = -0.005
        bmesh.ops.scale(bm_c, vec=(0.90, 1.00, 0.78), verts=bm_c.verts)
        subsurf_mesh("Headwear", bm_c, (0, -0.008, 0.210), cap_mat, levels=1, rot=(-0.10, 0, 0), parent=head_grp)
    else:
        bm_c = bmesh.new()
        bmesh.ops.create_uvsphere(bm_c, u_segments=18, v_segments=10, radius=0.098)
        for v in list(bm_c.verts):
            if v.co.z < -0.01:
                v.co.z = -0.01
        bmesh.ops.scale(bm_c, vec=(0.89, 0.99, 0.80), verts=bm_c.verts)
        subsurf_mesh("Headwear", bm_c, (0, -0.012, 0.205), hair_mat, levels=1, rot=(-0.14, 0, 0), parent=head_grp)

    # Relaxed Slightly-Bent Arms (smooth shoulder sockets + natural elbow forward flex + rolled sleeve cuffs!)
    for side_name, ax, tuck, sign_x in [("ArmL", -0.184, 0.025, -1.0), ("ArmR", 0.184, -0.025, 1.0)]:
        ag = bpy.data.objects.new(side_name, None)
        ag.location = (ax, 0, 1.29)
        bpy.context.collection.objects.link(ag)
        ag.parent = root
        dx_up = sign_x * 0.025
        up_len = 0.30 if rolled_sleeves else 0.26
        make_curved_limb(
            f"{side_name}_Upper", 0.050, 0.043, up_len, (0, 0, 0), sleeve_mat, ag,
            drift_x=dx_up, drift_y=0.012, top_cap_r=0.048, bot_cap_r=0.044, tuck_top_x=tuck,
        )
        if rolled_sleeves:
            # Rolled cuff ring cleanly bridging sleeve to exposed forearm
            bpy.ops.mesh.primitive_torus_add(
                major_radius=0.042, minor_radius=0.012, major_segments=16, minor_segments=8,
                location=(dx_up, 0.012, -up_len + 0.015),
            )
            cuff = bpy.context.active_object
            cuff.name = f"{side_name}_Cuff"
            cuff.data.materials.append(sleeve_mat)
            cuff.parent = ag
        if badge and side_name == "ArmL":
            bm_bg = bmesh.new()
            bmesh.ops.create_cone(bm_bg, cap_ends=True, segments=12, radius1=0.025, radius2=0.025, depth=0.012)
            subsurf_mesh("CoolieBilla", bm_bg, (-0.052, 0, -0.11), brass_mat, levels=0, rot=(0, math.pi / 2, 0), parent=ag)
        fore_len = 0.22 if rolled_sleeves else 0.25
        make_curved_limb(
            f"{side_name}_Fore", 0.039, 0.028, fore_len, (dx_up, 0.012, -up_len + 0.01), skin_mat, ag,
            drift_x=sign_x * 0.008, drift_y=0.038, top_cap_r=0.037, bot_cap_r=0.027,
        )
        # Sculpted Hand (palm + subtle thumb)
        bm_hd = bmesh.new()
        bmesh.ops.create_uvsphere(bm_hd, u_segments=10, v_segments=8, radius=0.034)
        bmesh.ops.scale(bm_hd, vec=(0.55, 0.92, 1.38), verts=bm_hd.verts)
        subsurf_mesh(f"{side_name}_Hand", bm_hd, (dx_up + sign_x * 0.008, 0.052, -up_len - fore_len - 0.01), skin_mat, levels=1, parent=ag)

    # Smooth Legs + Sandals / Shoes
    for side_name, lx in [("LegL", -0.090), ("LegR", 0.090)]:
        lg = bpy.data.objects.new(side_name, None)
        lg.location = (lx, 0, 0.86)
        bpy.context.collection.objects.link(lg)
        lg.parent = root
        make_curved_limb(f"{side_name}_Thigh", 0.078, 0.060, 0.42, (0, 0, 0), pant_mat, lg, top_cap_r=0.076, bot_cap_r=0.059)
        make_curved_limb(f"{side_name}_Shin", 0.058, 0.043, 0.40, (0, 0, -0.41), pant_mat, lg, top_cap_r=0.057, bot_cap_r=0.043)
        if sandals:
            # Bare foot/toes + dark chappal sole & Y-strap (Screenshot 3!)
            bm_f = bmesh.new()
            bmesh.ops.create_cube(bm_f, size=1.0)
            bmesh.ops.scale(bm_f, vec=(0.086, 0.21, 0.036), verts=bm_f.verts)
            bmesh.ops.bevel(bm_f, geom=list(bm_f.edges), offset=0.010, segments=2, affect='EDGES', clamp_overlap=True)
            subsurf_mesh(f"{side_name}_FootSkin", bm_f, (0, 0.040, -0.822), skin_mat, levels=0, parent=lg)
            bm_s = bmesh.new()
            bmesh.ops.create_cube(bm_s, size=1.0)
            bmesh.ops.scale(bm_s, vec=(0.092, 0.225, 0.018), verts=bm_s.verts)
            bmesh.ops.bevel(bm_s, geom=list(bm_s.edges), offset=0.005, segments=2, affect='EDGES', clamp_overlap=True)
            subsurf_mesh(f"{side_name}_Foot", bm_s, (0, 0.042, -0.844), shoe_mat, levels=0, parent=lg)
        else:
            bm_ft = bmesh.new()
            bmesh.ops.create_cube(bm_ft, size=1.0)
            bmesh.ops.scale(bm_ft, vec=(0.088, 0.22, 0.052), verts=bm_ft.verts)
            bmesh.ops.bevel(bm_ft, geom=list(bm_ft.edges), offset=0.014, segments=2, affect='EDGES', clamp_overlap=True)
            subsurf_mesh(f"{side_name}_Foot", bm_ft, (0, 0.040, -0.83), shoe_mat, levels=0, parent=lg)

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(filepath=out_path, export_format='GLB', export_yup=True, export_apply=True, export_materials='EXPORT')
    print(f"Exported {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def build_station_props():
    clear_scene()
    root = bpy.data.objects.new("BenchRoot", None)
    bpy.context.collection.objects.link(root)
    conc_col, conc_norm = make_fabric_maps("BenchConcrete", (0.87, 0.88, 0.89), weave=0.025, seed=91)
    conc_mat = make_mat("BenchConcreteMat", roughness=0.84, tex=conc_col, norm_tex=conc_norm)
    slat_mat = make_mat("BenchRedSlatMat", (0.76, 0.16, 0.13, 1.0), roughness=0.42, metallic=0.14)

    for lx in [-0.74, 0.74]:
        bm = bmesh.new()
        pts = [
            (0.24, 0.0), (0.24, 0.39), (-0.18, 0.39), (-0.30, 0.94),
            (-0.38, 0.94), (-0.28, 0.35), (-0.28, 0.0)
        ]
        front_v = [bm.verts.new((-0.055, py, pz)) for py, pz in pts]
        back_v = [bm.verts.new((0.055, py, pz)) for py, pz in pts]
        n = len(pts)
        bm.faces.new(front_v)
        bm.faces.new(back_v[::-1])
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new([front_v[i], back_v[i], back_v[ni], front_v[ni]])
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.010, segments=2, affect='EDGES', clamp_overlap=True)
        subsurf_mesh(f"ConcreteFrame_{lx}", bm, (lx, 0, 0), conc_mat, levels=0, parent=root, smooth=False)

    for sy, sz, rx in [
        (0.16, 0.42, 0.0), (0.04, 0.42, 0.0), (-0.08, 0.42, 0.0),
        (-0.18, 0.56, 0.22), (-0.22, 0.72, 0.22), (-0.26, 0.88, 0.22),
    ]:
        bm_s = bmesh.new()
        bmesh.ops.create_cube(bm_s, size=1.0)
        bmesh.ops.scale(bm_s, vec=(1.82, 0.095, 0.036), verts=bm_s.verts)
        bmesh.ops.bevel(bm_s, geom=list(bm_s.edges), offset=0.008, segments=2, affect='EDGES', clamp_overlap=True)
        subsurf_mesh(f"Slat_{sy}_{sz}", bm_s, (0, sy, sz), slat_mat, levels=0, rot=(rx, 0, 0), parent=root, smooth=False)

    out_bench = os.path.join(OUT_DIR, "IR_Station_Bench.glb")
    bpy.ops.export_scene.gltf(filepath=out_bench, export_format='GLB', export_yup=True, export_apply=True)
    print(f"Exported {out_bench} ({os.path.getsize(out_bench) // 1024} KB)")

    clear_scene()
    d_root = bpy.data.objects.new("DustbinRoot", None)
    bpy.context.collection.objects.link(d_root)
    teal_col, teal_norm = make_fabric_maps("DustbinTeal", (0.14, 0.56, 0.52), weave=0.03, seed=55)
    teal_mat = make_mat("TealBinMat", roughness=0.58, metallic=0.14, tex=teal_col, norm_tex=teal_norm)
    dark_mat = make_mat("BinRimMat", (0.08, 0.1, 0.12, 1.0), roughness=0.6)

    bm_b = bmesh.new()
    bmesh.ops.create_cone(bm_b, cap_ends=True, segments=20, radius1=0.20, radius2=0.23, depth=0.62)
    subsurf_mesh("BinBody", bm_b, (0, 0, 0.31), teal_mat, levels=0, parent=d_root)
    bm_d = bmesh.new()
    bmesh.ops.create_uvsphere(bm_d, u_segments=20, v_segments=10, radius=0.235)
    for v in list(bm_d.verts):
        if v.co.z < 0:
            v.co.z = 0
    subsurf_mesh("BinDome", bm_d, (0, 0, 0.62), teal_mat, levels=1, parent=d_root)
    bm_r = bmesh.new()
    bmesh.ops.create_cone(bm_r, cap_ends=True, segments=20, radius1=0.242, radius2=0.242, depth=0.04)
    subsurf_mesh("BinRim", bm_r, (0, 0, 0.62), dark_mat, levels=0, parent=d_root)

    out_bin = os.path.join(OUT_DIR, "IR_Station_Dustbin.glb")
    bpy.ops.export_scene.gltf(filepath=out_bin, export_format='GLB', export_yup=True, export_apply=True)
    print(f"Exported {out_bin} ({os.path.getsize(out_bin) // 1024} KB)")


if __name__ == "__main__":
    build_human("IR_Human_Kurta.glb", cloth_rgb=(0.34, 0.41, 0.24), pant_rgb=(0.24, 0.18, 0.14), skin_rgb=(0.64, 0.44, 0.31), scarf=True, kurta=True, beard=True, rolled_sleeves=True, sandals=True, seed=10)
    build_human("IR_Human_Casual.glb", cloth_rgb=(0.14, 0.32, 0.56), pant_rgb=(0.16, 0.19, 0.25), skin_rgb=(0.58, 0.39, 0.27), scarf=False, kurta=False, beard=False, rolled_sleeves=True, sandals=False, seed=20)
    build_human("IR_Human_Coolie.glb", cloth_rgb=(0.76, 0.10, 0.10), pant_rgb=(0.90, 0.90, 0.88), skin_rgb=(0.52, 0.34, 0.23), scarf=False, kurta=False, turban=True, beard=True, badge=True, rolled_sleeves=True, sandals=True, seed=30)
    build_human("IR_Human_TTE.glb", cloth_rgb=(0.08, 0.11, 0.17), pant_rgb=(0.10, 0.12, 0.16), skin_rgb=(0.62, 0.42, 0.30), scarf=False, kurta=False, beard=False, tie=True, rolled_sleeves=False, sandals=False, seed=40)
    build_station_props()
