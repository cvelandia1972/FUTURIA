"""
Renderiza fichas de vista previa de los .glb (una imagen por pieza y estado).
Uso interno para revisar el resultado de crear_modelos_isla01_detallado.py:

  blender --background --python render_vista_previa.py -- --glb carpeta/glb --salida carpeta/fichas [--lod1]

Cámara ortográfica isométrica como la del juego (se ven el frente y el lado derecho).
"""

import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
GLB = argv[argv.index("--glb") + 1]
SALIDA = argv[argv.index("--salida") + 1]
LADO = int(argv[argv.index("--lado") + 1]) if "--lado" in argv else 640
SOLO = argv[argv.index("--solo") + 1].split(",") if "--solo" in argv else None
os.makedirs(SALIDA, exist_ok=True)


def escena_base():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 48
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.resolution_x = LADO
    sc.render.resolution_y = LADO
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("cielo")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.85, 0.93, 0.95, 1)
    bg.inputs[1].default_value = 0.9
    sc.world = w
    sol = bpy.data.lights.new("sol", "SUN")
    sol.energy = 3.2
    sol.angle = math.radians(8)
    o = bpy.data.objects.new("sol", sol)
    o.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    sc.collection.objects.link(o)
    # suelo que recibe sombra (atrapa-sombras)
    bpy.ops.mesh.primitive_plane_add(size=60)
    suelo = bpy.context.active_object
    suelo.is_shadow_catcher = True
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    return sc, co


def encuadrar(co, objs, frente=False):
    pts = []
    for o in objs:
        if o.type == "MESH" and o.visible_get():
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centro = (lo + hi) / 2
    # frente (-Y) y lado derecho (+X); el tanque se ve de frente, como en el juego
    d = Vector((0, -1.25, 0.95)).normalized() if frente else Vector((1, -1, 0.95)).normalized()
    co.location = centro + d * 40
    co.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    # tamaño en pantalla: proyectar las esquinas al plano de la cámara
    inv = co.matrix_world.inverted()
    bpy.context.view_layer.update()
    inv = co.matrix_world.inverted()
    xs, ys = [], []
    for p in pts:
        q = inv @ p
        xs.append(q.x)
        ys.append(q.y)
    co.data.ortho_scale = max(max(xs) - min(xs), max(ys) - min(ys)) * 1.12
    co.data.shift_x = ((max(xs) + min(xs)) / 2) / co.data.ortho_scale
    co.data.shift_y = ((max(ys) + min(ys)) / 2) / co.data.ortho_scale


def estados_de(objs):
    return sorted({o.name.split(".")[0][len("estado_"):] for o in objs if o.name.startswith("estado_")})


def poner_estado(objs, estado):
    for o in objs:
        if o.name.startswith("estado_"):
            visible = o.name.split(".")[0] == f"estado_{estado}"
            for h in [o, *o.children_recursive]:
                h.hide_render = not visible
                h.hide_set(not visible)


for archivo in sorted(os.listdir(GLB)):
    if not archivo.endswith(".glb"):
        continue
    nombre = archivo[:-4]
    if SOLO and nombre not in SOLO:
        continue
    sc, co = escena_base()
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, archivo))
    objs = [o for o in sc.objects if o.name not in ("sol", "cam", "Plane")]
    for m in bpy.data.materials:   # paleta sin mezclar colores vecinos
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE":
                    n.interpolation = "Closest"
    estados = estados_de(objs) or [None]
    for est in estados:
        if est:
            poner_estado(objs, est)
        encuadrar(co, objs, frente=nombre.startswith("tanque"))
        sc.render.filepath = os.path.join(SALIDA, f"{nombre}{'__' + est if est else ''}.png")
        bpy.ops.render.render(write_still=True)
        print("[render]", sc.render.filepath, flush=True)
