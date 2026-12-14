"""
Blender Procedural GLB Asset Generator for Authentic Indian Road Vehicles
Generates sleek beveled, non-box PBR 3D GLB assets (car silhouettes, rounded bus,
curved auto-rickshaw canopy, tractor + loaded agricultural trolley, flatbed/lorry truck,
and motorcycle) into admin/public/models/.

Usage:
  /opt/homebrew/bin/blender --background --python scripts/generate_vehicle_glbs.py
"""

import math
import os
import bpy
import bmesh

OUT_DIR = "/Users/geekybones/Desktop/Personal Project/Train Simpulator/admin/public/models"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, metallic=0.1, roughness=0.45, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m


def add_beveled_part(name, sx, sy, sz, loc, mat, bevel=0.06, rot=(0, 0, 0), taper_top=1.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)
    obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if taper_top != 1.0:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        max_z = max(v.co.z for v in bm.verts)
        for v in bm.verts:
            if v.co.z > max_z - 0.05:
                v.co.x *= taper_top
                v.co.y *= taper_top
        bm.to_mesh(obj.data)
        bm.free()
    if bevel > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel
        bev.segments = 2
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def add_wheel(name, radius, width, loc, tire_mat, rim_mat):
    # Blender Z-up -> Three.js Y-up; X is width across axle
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=radius, depth=width, location=loc)
    tire = bpy.context.active_object
    tire.name = name
    tire.rotation_euler = (0, math.pi / 2, 0)
    tire.data.materials.append(tire_mat)
    for p in tire.data.polygons:
        p.use_smooth = True

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=radius * 0.56, depth=width + 0.025, location=loc)
    rim = bpy.context.active_object
    rim.name = name + "_Rim"
    rim.rotation_euler = (0, math.pi / 2, 0)
    rim.data.materials.append(rim_mat)
    for p in rim.data.polygons:
        p.use_smooth = True


def add_cyl(name, rad_top, rad_bot, depth, loc, mat, rot=(0, 0, 0), segs=16):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=rad_bot, radius2=rad_top, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
    )
    print(f"Exported {filename} ({os.path.getsize(path)//1024} KB)")


# Note: Three.js front (+Z) corresponds to Blender -Y when export_yup=True!
# Let's build vehicles oriented along Blender +Y/+Z -> we rotate root -pi/2 or keep symmetric & face +Y so Three.js +Z gets +Y?
# Actually in glTF export_yup=True: Blender (X, Y, Z) -> glTF (X, Z, -Y). So facing +Z in Three.js means facing -Y in Blender!
# Keeping track of orientation: front = -Y, back = +Y, right = +X, up = +Z!


def build_hatchback():
    clear_scene()
    paint = make_mat("CarPaint", (0.88, 0.90, 0.93, 1), metallic=0.42, roughness=0.28)
    glass = make_mat("CarGlass", (0.07, 0.11, 0.16, 1), metallic=0.65, roughness=0.08)
    interior = make_mat("Interior", (0.14, 0.14, 0.16, 1), metallic=0.05, roughness=0.85)
    trim = make_mat("BlackTrim", (0.08, 0.08, 0.09, 1), metallic=0.1, roughness=0.75)
    tire = make_mat("Tire", (0.04, 0.04, 0.04, 1), metallic=0.02, roughness=0.9)
    rim = make_mat("Alloy", (0.78, 0.80, 0.84, 1), metallic=0.85, roughness=0.22)
    hl = make_mat("Headlight", (1.0, 0.97, 0.85, 1), roughness=0.15, emission=(1.0, 0.96, 0.78, 1), emission_strength=0.4)
    tl = make_mat("Taillight", (0.88, 0.08, 0.08, 1), roughness=0.2, emission=(0.9, 0.1, 0.1, 1), emission_strength=0.45)

    add_beveled_part("BodyLower", 1.72, 3.88, 0.62, (0, 0, 0.56), paint, bevel=0.12, taper_top=0.95)
    add_beveled_part("BumperFront", 1.68, 0.28, 0.34, (0, -1.86, 0.42), trim, bevel=0.06)
    add_beveled_part("Grille", 0.92, 0.1, 0.2, (0, -1.94, 0.54), trim, bevel=0.02)
    add_beveled_part("Hood", 1.56, 1.02, 0.16, (0, -1.26, 0.88), paint, bevel=0.07, rot=(-0.14, 0, 0), taper_top=0.92)
    add_beveled_part("CabinShell", 1.44, 2.02, 0.58, (0, 0.24, 1.12), paint, bevel=0.14, taper_top=0.84)
    add_beveled_part("InteriorSeats", 1.24, 1.55, 0.38, (0, 0.22, 0.96), interior, bevel=0.05)
    add_beveled_part("GlassBand", 1.46, 1.84, 0.36, (0, 0.26, 1.13), glass, bevel=0.05, taper_top=0.86)
    add_beveled_part("Windshield", 1.32, 0.08, 0.52, (0, -0.78, 1.08), glass, bevel=0.02, rot=(-0.72, 0, 0))
    for sx in (-0.86, 0.86):
        add_beveled_part("Mirror", 0.16, 0.1, 0.11, (sx, -0.58, 0.98), trim, bevel=0.02)
        add_beveled_part("HL", 0.26, 0.12, 0.14, (sx * 0.72, -1.92, 0.64), hl, bevel=0.03)
        add_beveled_part("TL", 0.24, 0.1, 0.16, (sx * 0.72, 1.92, 0.68), tl, bevel=0.03)
    for ay in (-1.22, 1.22):
        for ax in (-0.79, 0.79):
            add_wheel("Wheel", 0.31, 0.21, (ax, ay, 0.31), tire, rim)
    export_glb("IR_Veh_Hatchback.glb")


def build_suv():
    clear_scene()
    paint = make_mat("SuvPaint", (0.12, 0.20, 0.36, 1), metallic=0.45, roughness=0.30)
    glass = make_mat("Glass", (0.06, 0.09, 0.13, 1), metallic=0.7, roughness=0.08)
    trim = make_mat("Cladding", (0.09, 0.09, 0.1, 1), roughness=0.8)
    tire = make_mat("Tire", (0.04, 0.04, 0.04, 1), roughness=0.9)
    rim = make_mat("Alloy", (0.82, 0.84, 0.88, 1), metallic=0.88, roughness=0.2)
    hl = make_mat("Headlight", (1.0, 0.98, 0.88, 1), emission=(1, 0.96, 0.8, 1), emission_strength=0.4)
    tl = make_mat("Taillight", (0.9, 0.08, 0.08, 1), emission=(0.9, 0.1, 0.1, 1), emission_strength=0.4)

    add_beveled_part("BodyLower", 1.88, 4.46, 0.74, (0, 0, 0.68), paint, bevel=0.14, taper_top=0.96)
    add_beveled_part("Skirt", 1.92, 4.52, 0.22, (0, 0, 0.42), trim, bevel=0.05)
    add_beveled_part("Hood", 1.72, 1.18, 0.2, (0, -1.48, 1.06), paint, bevel=0.08, rot=(-0.08, 0, 0), taper_top=0.93)
    add_beveled_part("Cabin", 1.66, 2.66, 0.68, (0, 0.46, 1.36), paint, bevel=0.14, taper_top=0.88)
    add_beveled_part("GlassSide", 1.69, 2.42, 0.44, (0, 0.48, 1.38), glass, bevel=0.05, taper_top=0.9)
    add_beveled_part("Windshield", 1.54, 0.09, 0.62, (0, -0.84, 1.32), glass, bevel=0.02, rot=(-0.56, 0, 0))
    add_beveled_part("RoofRack", 1.32, 2.1, 0.07, (0, 0.48, 1.74), trim, bevel=0.02)
    for sx in (-0.96, 0.96):
        add_beveled_part("Mirror", 0.18, 0.12, 0.12, (sx, -0.66, 1.15), trim, bevel=0.02)
        add_beveled_part("HL", 0.3, 0.12, 0.16, (sx * 0.72, -2.22, 0.82), hl, bevel=0.03)
        add_beveled_part("TL", 0.26, 0.1, 0.24, (sx * 0.75, 2.22, 0.86), tl, bevel=0.03)
    for ay in (-1.42, 1.42):
        for ax in (-0.88, 0.88):
            add_wheel("Wheel", 0.37, 0.24, (ax, ay, 0.37), tire, rim)
    export_glb("IR_Veh_SUV.glb")


def build_auto_rickshaw():
    clear_scene()
    green = make_mat("BajajGreen", (0.06, 0.42, 0.16, 1), metallic=0.22, roughness=0.38)
    yellow = make_mat("AutoYellow", (0.94, 0.74, 0.05, 1), metallic=0.1, roughness=0.45)
    canvas = make_mat("CanopyCanvas", (0.14, 0.14, 0.15, 1), roughness=0.88)
    glass = make_mat("Glass", (0.12, 0.18, 0.24, 1), metallic=0.5, roughness=0.1)
    chrome = make_mat("Chrome", (0.76, 0.78, 0.82, 1), metallic=0.85, roughness=0.25)
    tire = make_mat("Tire", (0.05, 0.05, 0.05, 1), roughness=0.92)
    hl = make_mat("Headlight", (1.0, 0.96, 0.82, 1), emission=(1, 0.94, 0.75, 1), emission_strength=0.45)

    add_beveled_part("TubRear", 1.32, 1.88, 0.56, (0, 0.22, 0.52), green, bevel=0.09)
    add_beveled_part("NoseCowl", 0.94, 0.68, 0.66, (0, -0.82, 0.62), green, bevel=0.12, rot=(-0.18, 0, 0), taper_top=0.78)
    add_beveled_part("FenderFront", 0.32, 0.52, 0.18, (0, -1.04, 0.44), green, bevel=0.05)
    add_beveled_part("CanopyRoof", 1.34, 1.82, 0.24, (0, 0.24, 1.54), yellow, bevel=0.10, taper_top=0.90)
    add_beveled_part("CanopyCurtain", 1.28, 0.65, 0.52, (0, 0.82, 1.22), canvas, bevel=0.05)
    add_beveled_part("WindshieldFrame", 1.12, 0.08, 0.52, (0, -0.76, 1.18), glass, bevel=0.02, rot=(-0.22, 0, 0))
    for sx in (-0.56, 0.56):
        add_cyl("PillarF", 0.025, 0.025, 0.82, (sx, -0.64, 1.15), chrome)
        add_cyl("PillarR", 0.025, 0.025, 0.82, (sx, 0.98, 1.15), chrome)
    add_cyl("Headlight", 0.11, 0.11, 0.10, (0, -1.14, 0.72), hl, rot=(math.pi / 2, 0, 0))
    add_wheel("FrontWheel", 0.26, 0.14, (0, -0.96, 0.26), tire, chrome)
    add_wheel("RearWheelL", 0.26, 0.15, (-0.58, 0.78, 0.26), tire, chrome)
    add_wheel("RearWheelR", 0.26, 0.15, (0.58, 0.78, 0.26), tire, chrome)
    export_glb("IR_Veh_Auto.glb")


def build_bus():
    clear_scene()
    red = make_mat("RoadwaysRed", (0.68, 0.09, 0.09, 1), metallic=0.2, roughness=0.40)
    cream = make_mat("RoadwaysCream", (0.95, 0.91, 0.80, 1), metallic=0.1, roughness=0.45)
    gold = make_mat("StripeYellow", (0.94, 0.72, 0.08, 1), roughness=0.4)
    glass = make_mat("BusGlass", (0.06, 0.10, 0.14, 1), metallic=0.68, roughness=0.09)
    trim = make_mat("Chassis", (0.10, 0.11, 0.13, 1), roughness=0.8)
    tire = make_mat("Tire", (0.04, 0.04, 0.04, 1), roughness=0.9)
    rim = make_mat("SteelRim", (0.72, 0.74, 0.78, 1), metallic=0.75, roughness=0.35)
    hl = make_mat("Headlight", (1.0, 0.96, 0.85, 1), emission=(1, 0.95, 0.8, 1), emission_strength=0.45)

    add_beveled_part("Chassis", 2.46, 9.65, 0.42, (0, 0, 0.56), trim, bevel=0.06)
    add_beveled_part("BodyLower", 2.50, 9.60, 1.18, (0, 0, 1.32), red, bevel=0.10)
    add_beveled_part("BeltStripe", 2.52, 9.62, 0.24, (0, 0, 1.72), gold, bevel=0.03)
    add_beveled_part("BodyUpper", 2.48, 9.52, 1.06, (0, 0, 2.38), cream, bevel=0.14, taper_top=0.95)
    add_beveled_part("WindowRibbon", 2.51, 8.55, 0.76, (0, 0.12, 2.30), glass, bevel=0.04)
    add_beveled_part("FrontWindshield", 2.28, 0.12, 0.92, (0, -4.76, 2.24), glass, bevel=0.03, rot=(-0.08, 0, 0))
    add_beveled_part("RoofRack", 2.08, 5.2, 0.16, (0, 1.1, 2.98), rim, bevel=0.02)
    for sx in (-0.95, 0.95):
        add_beveled_part("HL", 0.34, 0.12, 0.20, (sx, -4.82, 0.92), hl, bevel=0.03)
    for ay in (-3.05, 2.85):
        for ax in (-1.12, 1.12):
            add_wheel("BusWheel", 0.48, 0.28, (ax, ay, 0.48), tire, rim)
    export_glb("IR_Veh_Bus.glb")


def build_truck():
    clear_scene()
    saffron = make_mat("TataCab", (0.82, 0.40, 0.06, 1), metallic=0.25, roughness=0.40)
    tarpaulin = make_mat("Tarp", (0.14, 0.24, 0.44, 1), roughness=0.85)
    chassis = make_mat("Chassis", (0.12, 0.14, 0.16, 1), roughness=0.78)
    wood = make_mat("TimberBed", (0.45, 0.26, 0.12, 1), roughness=0.82)
    glass = make_mat("CabGlass", (0.07, 0.11, 0.15, 1), metallic=0.65, roughness=0.1)
    tire = make_mat("Tire", (0.04, 0.04, 0.04, 1), roughness=0.92)
    rim = make_mat("Rim", (0.72, 0.74, 0.78, 1), metallic=0.7, roughness=0.35)
    hl = make_mat("Headlight", (1.0, 0.96, 0.85, 1), emission=(1, 0.95, 0.8, 1), emission_strength=0.45)

    add_beveled_part("Chassis", 2.28, 8.20, 0.42, (0, 0.35, 0.76), chassis, bevel=0.05)
    add_beveled_part("EngineHood", 2.18, 1.15, 0.85, (0, -3.45, 1.24), saffron, bevel=0.10, rot=(-0.08, 0, 0), taper_top=0.92)
    add_beveled_part("Cabin", 2.34, 1.65, 1.56, (0, -2.25, 1.78), saffron, bevel=0.12, taper_top=0.94)
    add_beveled_part("CabRoofCrown", 2.36, 1.72, 0.34, (0, -2.25, 2.66), saffron, bevel=0.08)
    add_beveled_part("CabWindshield", 2.06, 0.10, 0.68, (0, -3.08, 2.02), glass, bevel=0.02, rot=(-0.15, 0, 0))
    add_beveled_part("CargoBedBase", 2.42, 5.45, 1.15, (0, 1.45, 1.54), wood, bevel=0.06)
    add_beveled_part("CargoTarpTop", 2.46, 5.40, 1.28, (0, 1.45, 2.46), tarpaulin, bevel=0.22, taper_top=0.88)
    for sx in (-0.88, 0.88):
        add_beveled_part("HL", 0.30, 0.10, 0.18, (sx, -4.04, 0.98), hl, bevel=0.02)
    for ay in (-3.05, 1.35, 2.95):
        for ax in (-1.06, 1.06):
            add_wheel("TruckWheel", 0.49, 0.28, (ax, ay, 0.49), tire, rim)
    export_glb("IR_Veh_Truck.glb")


def build_tractor_trolley():
    clear_scene()
    green = make_mat("SwarajGreen", (0.08, 0.46, 0.14, 1), metallic=0.30, roughness=0.38)
    red_trolley = make_mat("TrolleyRed", (0.68, 0.14, 0.10, 1), roughness=0.65)
    wheat = make_mat("HarvestStraw", (0.82, 0.68, 0.32, 1), roughness=0.95)
    trim = make_mat("EngineIron", (0.10, 0.11, 0.12, 1), metallic=0.4, roughness=0.72)
    tire = make_mat("Tire", (0.04, 0.04, 0.04, 1), roughness=0.92)
    rim = make_mat("YellowRim", (0.92, 0.72, 0.08, 1), metallic=0.2, roughness=0.45)

    # Tractor head
    add_beveled_part("Hood", 0.92, 1.75, 0.76, (0, -1.65, 1.12), green, bevel=0.10, taper_top=0.88)
    add_beveled_part("EngineBlock", 0.78, 1.5, 0.56, (0, -1.55, 0.72), trim, bevel=0.05)
    add_beveled_part("MudguardFenders", 1.56, 0.85, 0.48, (0, -0.52, 1.14), green, bevel=0.10)
    add_cyl("ExhaustStack", 0.05, 0.06, 0.95, (0.34, -1.85, 1.82), trim)
    add_wheel("FrontSmallL", 0.35, 0.16, (-0.64, -2.22, 0.35), tire, rim)
    add_wheel("FrontSmallR", 0.35, 0.16, (0.64, -2.22, 0.35), tire, rim)
    add_wheel("RearBigL", 0.72, 0.34, (-0.82, -0.52, 0.72), tire, rim)
    add_wheel("RearBigR", 0.72, 0.34, (0.82, -0.52, 0.72), tire, rim)

    # Drawbar + Agricultural Trolley loaded with harvest produce
    add_beveled_part("Drawbar", 0.18, 1.15, 0.12, (0, 0.42, 0.58), trim, bevel=0.02)
    add_beveled_part("TrolleyTub", 1.92, 3.15, 0.92, (0, 2.35, 1.14), red_trolley, bevel=0.05)
    add_beveled_part("TrolleyLoad", 1.82, 2.95, 0.46, (0, 2.35, 1.72), wheat, bevel=0.18, taper_top=0.82)
    add_wheel("TrolleyWheelL", 0.42, 0.24, (-0.98, 2.35, 0.42), tire, rim)
    add_wheel("TrolleyWheelR", 0.42, 0.24, (0.98, 2.35, 0.42), tire, rim)
    export_glb("IR_Veh_TractorTrolley.glb")


def build_motorcycle():
    clear_scene()
    tank = make_mat("RoyalTank", (0.10, 0.10, 0.12, 1), metallic=0.65, roughness=0.22)
    chrome = make_mat("Chrome", (0.82, 0.84, 0.88, 1), metallic=0.90, roughness=0.18)
    jacket = make_mat("RiderJacket", (0.12, 0.22, 0.38, 1), roughness=0.78)
    helmet = make_mat("Helmet", (0.88, 0.90, 0.92, 1), metallic=0.3, roughness=0.25)
    tire = make_mat("Tire", (0.04, 0.04, 0.04, 1), roughness=0.9)
    hl = make_mat("Headlight", (1.0, 0.98, 0.86, 1), emission=(1, 0.96, 0.82, 1), emission_strength=0.45)

    add_beveled_part("FrameEngine", 0.28, 1.22, 0.44, (0, 0, 0.56), chrome, bevel=0.06)
    add_beveled_part("FuelTank", 0.34, 0.48, 0.24, (0, -0.22, 0.84), tank, bevel=0.09, taper_top=0.85)
    add_beveled_part("Seat", 0.26, 0.58, 0.14, (0, 0.28, 0.78), tank, bevel=0.05)
    add_cyl("Fork", 0.03, 0.03, 0.65, (0, -0.52, 0.66), chrome, rot=(-0.38, 0, 0))
    add_beveled_part("Handlebar", 0.66, 0.06, 0.05, (0, -0.44, 0.98), chrome, bevel=0.02)
    add_cyl("Headlamp", 0.09, 0.09, 0.1, (0, -0.62, 0.86), hl, rot=(math.pi / 2, 0, 0))
    # Helmeted rider
    add_beveled_part("RiderTorso", 0.38, 0.28, 0.52, (0, 0.12, 1.14), jacket, bevel=0.08, rot=(-0.28, 0, 0))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.16, location=(0, 0.02, 1.48))
    h = bpy.context.active_object
    h.data.materials.append(helmet)
    add_wheel("FrontTire", 0.31, 0.09, (0, -0.64, 0.31), tire, chrome)
    add_wheel("RearTire", 0.31, 0.11, (0, 0.62, 0.31), tire, chrome)
    export_glb("IR_Veh_Bike.glb")


if __name__ == "__main__":
    build_hatchback()
    build_suv()
    build_auto_rickshaw()
    build_bus()
    build_truck()
    build_tractor_trolley()
    build_motorcycle()
    print("Generated all 7 Indian vehicle GLBs cleanly.")
