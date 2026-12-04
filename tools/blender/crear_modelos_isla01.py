"""
FUTURIA · Isla 01 · Modelos base de prioridad 1
================================================

Crea las 9 piezas de prioridad 1 de la ficha "Isla 01 · Modelos 3D para el
diseñador" y las exporta como .glb listos para el juego, más un .blend editable
por pieza para que el diseñador les dé el acabado artístico.

Son MALLAS BASE: tienen la escala, el origen, los nombres, los estados, la
paleta y los materiales correctos, pero la forma es sencilla a propósito. El
diseñador parte de ellas (abre el .blend, mejora la forma y exporta de nuevo)
sin cambiar los nombres de archivo, de grupos ni de materiales.

Cómo correrlo (Blender 4.2 o más nuevo, incluido 5.x)
------------------------------------------------------
Opción A, desde Blender:
  1. Abrir Blender > pestaña "Scripting" > Abrir > este archivo.
  2. Pulsar "Run Script" (▶).
  3. Los archivos quedan en una carpeta "isla01_modelos" junto a este script
     (o en la carpeta personal si el script no se ha guardado en disco).

Opción B, desde la terminal (sin abrir la ventana de Blender):
  blender --background --python crear_modelos_isla01.py
  blender --background --python crear_modelos_isla01.py -- --salida /ruta/a/carpeta

Qué produce
-----------
  isla01_modelos/
    paleta.png                 Paleta compartida (256 × 256 px, cuadros de 16 px)
    glb/<pieza>.glb            Para el juego (glTF 2.0 binario, Y arriba)
    blend/<pieza>.blend        Fuente editable de cada pieza
    reporte.txt                Triángulos por pieza y si cumplen el presupuesto

Reglas de la ficha que el script respeta
----------------------------------------
- 1 unidad = 1 metro (escala de maqueta). El frente mira a -Y en Blender,
  que el exportador convierte en +Z en glTF. Z arriba en Blender = Y arriba en glTF.
- Origen en la base, centrado. Transformaciones aplicadas.
- Cada estado es un vacío (empty) llamado estado_<nombre> con sus mallas dentro.
  El juego muestra uno y oculta los demás. En Blender solo el primero queda visible.
- Materiales: "paleta" (color desde paleta.png), "emisivo" (ventanas y luces que
  se encienden de noche), "agua" (superficies de agua) y "vidrio" (solo el tanque).
- Sombreado facetado, sin mapas de normales.
"""

import math
import os
import sys

import bpy  # bpy primero: así también funciona con el módulo bpy de pip
import bmesh
from mathutils import Matrix, Vector


# ---------------------------------------------------------------------------
# Paleta (los mismos colores de docs/estilo.md, más algunos de apoyo)
# ---------------------------------------------------------------------------

PALETA = [
    ("agua_clara", "58c7c2"), ("agua_profunda", "1d6f86"),
    ("pasto", "6dbb4f"), ("pasto_seco", "c9b26a"),
    ("bosque", "3f8a3c"), ("bosque_oscuro", "2f6b2e"),
    ("arena", "ead9a6"), ("roca", "8d8a83"),
    ("fachada_crema", "f4e9d8"), ("fachada_durazno", "f7d6b0"),
    ("fachada_menta", "bfe3e0"), ("fachada_rosa", "f2c6c2"),
    ("fachada_amarilla", "fff4c9"), ("fachada_sucia", "b9ad98"),
    ("techo_terracota", "c4613f"), ("techo_azul", "3f7fa8"), ("techo_ocre", "d1813e"),
    ("techo_roto", "7a5a48"),
    ("madera", "8b5a2b"), ("madera_clara", "b08355"), ("tablas", "a07850"),
    ("tronco", "6b4a2f"), ("hoja_seca", "c2a04a"), ("hoja_muerta", "9c7b4a"),
    ("tierra", "7a5838"), ("tierra_seca", "b39b74"),
    ("cultivo", "5fae3f"), ("cultivo_seco", "d4b55a"), ("espiga", "e9c46a"),
    ("metal", "b7c3c9"), ("metal_oscuro", "5d6b73"),
    ("blanco", "f7f7f2"), ("concreto", "cfcac0"),
    ("andamio", "ffb703"), ("toldo_rojo", "e63946"), ("toldo_amarillo", "f9c74f"),
    ("vidrio_oscuro", "3b4a55"), ("puerta", "6e4b3a"),
]

CELDA = 16  # px por cuadro
GRID = 16   # 16 × 16 cuadros = 256 colores posibles
UV = {}     # nombre -> (u, v) del centro de su cuadro


def hex_a_rgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def crear_paleta(carpeta):
    ruta = os.path.join(carpeta, "paleta.png")
    lado = CELDA * GRID
    img = bpy.data.images.get("paleta")
    if img is None or tuple(img.size) != (lado, lado):
        img = bpy.data.images.new("paleta", lado, lado, alpha=False)
    px = [1.0] * (lado * lado * 4)
    for i, (nombre, hx) in enumerate(PALETA):
        col, fila = i % GRID, i // GRID
        r, g, b = hex_a_rgb(hx)
        for y in range(fila * CELDA, (fila + 1) * CELDA):
            for x in range(col * CELDA, (col + 1) * CELDA):
                k = (y * lado + x) * 4
                px[k:k + 4] = (r, g, b, 1.0)
        UV[nombre] = ((col + 0.5) / GRID, (fila + 0.5) / GRID)
    img.pixels.foreach_set(px)
    img.filepath_raw = ruta
    img.file_format = "PNG"
    img.save()
    return img


# ---------------------------------------------------------------------------
# Materiales
# ---------------------------------------------------------------------------

def _bsdf(mat):
    mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def _entrada(bsdf, *nombres):
    for n in nombres:
        if n in bsdf.inputs:
            return bsdf.inputs[n]
    return None


def _material_nuevo(nombre):
    """Crea un material con nombre exacto sin borrar nada: si ya existe uno
    (por ejemplo de una corrida anterior), se le cambia el nombre."""
    viejo = bpy.data.materials.get(nombre)
    if viejo is not None:
        viejo.name = nombre + "_anterior"
    return bpy.data.materials.new(nombre)


def crear_materiales(img):
    mats = {}

    m = _material_nuevo("paleta")
    b = _bsdf(m)
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"  # colores planos, sin mezclar cuadros vecinos
    m.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.85
    b.inputs["Metallic"].default_value = 0.0
    mats["paleta"] = m

    m = _material_nuevo("emisivo")
    b = _bsdf(m)
    b.inputs["Base Color"].default_value = (*hex_a_rgb("fff4c9"), 1)
    e = _entrada(b, "Emission Color", "Emission")
    if e is not None:
        e.default_value = (*hex_a_rgb("ffd98a"), 1)
    s = _entrada(b, "Emission Strength")
    if s is not None:
        s.default_value = 1.0
    mats["emisivo"] = m

    m = _material_nuevo("agua")
    b = _bsdf(m)
    b.inputs["Base Color"].default_value = (*hex_a_rgb("58c7c2"), 1)
    b.inputs["Roughness"].default_value = 0.1
    mats["agua"] = m

    m = _material_nuevo("vidrio")
    b = _bsdf(m)
    b.inputs["Base Color"].default_value = (*hex_a_rgb("dff3f5"), 1)
    b.inputs["Roughness"].default_value = 0.05
    b.inputs["Alpha"].default_value = 0.3
    for attr, valor in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
        try:
            setattr(m, attr, valor)
        except (AttributeError, TypeError):
            pass
    mats["vidrio"] = m
    return mats


# ---------------------------------------------------------------------------
# Constructor de piezas
# ---------------------------------------------------------------------------

class Pieza:
    """Junta las partes por (grupo, material) en una sola malla cada una.

    grupo = None  -> parte común a todos los estados (cuelga de la raíz)
    grupo = "seco" -> va dentro del vacío estado_seco
    """

    def __init__(self, nombre, mats):
        self.nombre = nombre
        self.mats = mats
        self.bms = {}          # (grupo, material) -> bmesh
        self.orden = []        # grupos en el orden en que aparecen
        self.extra = []        # objetos sueltos ya creados (ej. nivel_agua)

    def _bm(self, grupo, mat):
        if grupo is not None and grupo not in self.orden:
            self.orden.append(grupo)
        clave = (grupo, mat)
        if clave not in self.bms:
            self.bms[clave] = bmesh.new()
        return self.bms[clave]

    @staticmethod
    def _matriz(pos, rot, esc):
        m = Matrix.Translation(Vector(pos))
        if rot:
            m = m @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") \
                  @ Matrix.Rotation(math.radians(rot[1]), 4, "Y") \
                  @ Matrix.Rotation(math.radians(rot[0]), 4, "X")
        return m @ Matrix.Diagonal((*esc, 1.0))

    def _pintar(self, bm, verts, color):
        uv = bm.loops.layers.uv.verify()
        u, v = UV[color] if color else (0.5, 0.5)
        caras = {f for vt in verts for f in vt.link_faces}
        for f in caras:
            f.smooth = False
            for lp in f.loops:
                lp[uv].uv = (u, v)

    # Cada primitiva se apoya sobre z0 (su base), salvo que se diga otra cosa.

    def caja(self, color, centro, tam, z0=0.0, rot=None, grupo=None, mat="paleta"):
        """Caja de ancho × fondo × alto = tam, con la base en z0."""
        x, y = centro
        w, d, h = tam
        bm = self._bm(grupo, mat)
        r = bmesh.ops.create_cube(bm, size=1.0,
                                  matrix=self._matriz((x, y, z0 + h / 2), rot, (w, d, h)))
        self._pintar(bm, r["verts"], color)

    def cilindro(self, color, centro, radio, alto, z0=0.0, lados=8, radio_arriba=None,
                 rot=None, grupo=None, mat="paleta", esc=(1, 1, 1)):
        x, y = centro
        bm = self._bm(grupo, mat)
        r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=lados,
                                  radius1=radio,
                                  radius2=radio if radio_arriba is None else radio_arriba,
                                  depth=alto,
                                  matrix=self._matriz((x, y, z0 + alto / 2 * esc[2]), rot, esc))
        self._pintar(bm, r["verts"], color)

    def piramide(self, color, centro, ancho, fondo, alto, z0=0.0, grupo=None, mat="paleta", rot=None):
        """Techo de 4 aguas que cubre ancho × fondo."""
        x, y = centro
        bm = self._bm(grupo, mat)
        rad = math.sqrt(2) / 2
        r = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                                  radius1=rad, radius2=0.0, depth=1.0,
                                  matrix=self._matriz((x, y, z0 + alto / 2), rot, (1, 1, 1))
                                  @ Matrix.Diagonal((ancho, fondo, alto, 1.0))
                                  @ Matrix.Rotation(math.radians(45), 4, "Z"))
        self._pintar(bm, r["verts"], color)

    def bola(self, color, centro, radio, z, esc=(1, 1, 1), grupo=None, mat="paleta"):
        """Icosfera low-poly (80 triángulos) con centro a la altura z."""
        x, y = centro
        bm = self._bm(grupo, mat)
        r = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radio,
                                       matrix=self._matriz((x, y, z), None, esc))
        self._pintar(bm, r["verts"], color)

    # -- construir objetos -------------------------------------------------

    def construir(self, coleccion):
        raiz = bpy.data.objects.new(self.nombre, None)
        raiz.empty_display_type = "PLAIN_AXES"
        coleccion.objects.link(raiz)

        estados = {}
        for g in self.orden:
            vac = bpy.data.objects.new(f"estado_{g}", None)
            vac.empty_display_type = "CUBE"
            vac.empty_display_size = 0.2
            vac.parent = raiz
            coleccion.objects.link(vac)
            estados[g] = vac

        for (grupo, mat), bm in self.bms.items():
            nombre_malla = f"{self.nombre}_{grupo or 'base'}_{mat}"
            me = bpy.data.meshes.new(nombre_malla)
            bm.normal_update()
            bm.to_mesh(me)
            bm.free()
            me.materials.append(self.mats[mat])
            ob = bpy.data.objects.new(nombre_malla, me)
            ob.parent = estados[grupo] if grupo else raiz
            coleccion.objects.link(ob)

        for ob in self.extra:
            if ob.parent is None:
                ob.parent = raiz

        # En Blender solo se ve el primer estado; el .glb los lleva todos.
        for g, vac in list(estados.items())[1:]:
            for hijo in [vac, *vac.children_recursive]:
                hijo.hide_set(True)
                hijo.hide_render = True
        return raiz


# ---------------------------------------------------------------------------
# Las 9 piezas de prioridad 1
# ---------------------------------------------------------------------------
# Recordatorio: el frente mira a -Y. Medidas en metros de maqueta.

def tanque_isla(p):
    """El nivel del tanque. 4 × 6 × 4 m. Una sola pieza + objeto nivel_agua."""
    p.cilindro("concreto", (0, 0), 1.95, 0.3, lados=12)
    alto_vidrio = 4.4
    # Paredes de vidrio para ver el agua por dentro
    p.cilindro(None, (0, 0), 1.6, alto_vidrio, z0=0.3, lados=16, mat="vidrio")
    # Anillos y columnas de metal
    for z in (0.3, 0.3 + alto_vidrio - 0.12):
        p.cilindro("metal_oscuro", (0, 0), 1.66, 0.12, z0=z, lados=16)
    for i in range(4):
        a = math.radians(45 + 90 * i)
        p.caja("metal_oscuro", (1.66 * math.cos(a), 1.66 * math.sin(a)), (0.14, 0.14, alto_vidrio), z0=0.3)
    # Regla de nivel en el frente: marcas al 25, 50, 75 y 100 %
    for k in range(1, 5):
        z = 0.35 + (alto_vidrio - 0.1) * k / 4
        ancho = 0.5 if k % 2 == 0 else 0.3
        p.caja("blanco", (0, -1.68), (ancho, 0.06, 0.06), z0=z - 0.03)
    # Tapa y respiradero
    p.cilindro("techo_azul", (0, 0), 1.8, 0.7, z0=0.3 + alto_vidrio, lados=16, radio_arriba=0.25)
    p.cilindro("metal", (0, 0), 0.18, 0.45, z0=0.3 + alto_vidrio + 0.6, lados=6)
    # Tubos de entrada (lado izquierdo, lluvia y planta) y salida (derecha, pueblo)
    p.cilindro("metal", (-1.85, 0), 0.14, 0.5, z0=3.6, lados=6, rot=(0, 90, 0))
    p.cilindro("metal", (1.85, 0), 0.14, 0.5, z0=0.6, lados=6, rot=(0, 90, 0))

    # Agua interior: 1 m de alto con origen en su base, el juego la estira (escala Z).
    me = bpy.data.meshes.new("nivel_agua")
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16,
                          radius1=1.54, radius2=1.54, depth=1.0,
                          matrix=Matrix.Translation((0, 0, 0.5)))
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(me)
    bm.free()
    me.materials.append(p.mats["agua"])
    ob = bpy.data.objects.new("nivel_agua", me)
    ob.location = (0, 0, 0.32)
    ob["altura_max"] = round(alto_vidrio - 0.04, 2)  # escala Z que equivale a tanque lleno
    ob.scale = (1, 1, 0.6 * (alto_vidrio - 0.04))      # se exporta al 60 % como ejemplo
    p.extra.append(ob)


def arbol_bosque_a(p):
    """Árbol frondoso. 1,8 × 3 × 1,8 m. Estados: sano, seco."""
    p.cilindro("tronco", (0, 0), 0.15, 1.3, lados=6, radio_arriba=0.11)
    # sano: copa amplia en dos bolas
    p.bola("bosque", (0, 0), 0.85, 2.0, esc=(1, 1, 0.9), grupo="sano")
    p.bola("bosque_oscuro", (0.25, 0.2), 0.55, 2.55, grupo="sano")
    # seco: copa pequeña, amarilla y rala
    p.bola("hoja_seca", (0.05, 0), 0.62, 1.85, esc=(1, 1, 0.75), grupo="seco")


def arbol_bosque_b(p):
    """Pino. 1,4 × 3,5 × 1,4 m. Estados: sano, seco."""
    p.cilindro("tronco", (0, 0), 0.12, 0.7, lados=5)
    for (r, h, z) in ((0.7, 1.3, 0.55), (0.55, 1.1, 1.35), (0.38, 0.95, 2.1)):
        p.cilindro("bosque", (0, 0), r, h, z0=z, lados=7, radio_arriba=0.0, grupo="sano")
    for (r, h, z) in ((0.5, 1.0, 0.6), (0.32, 0.85, 1.35)):
        p.cilindro("hoja_muerta", (0, 0), r, h, z0=z, lados=6, radio_arriba=0.0, grupo="seco",
                   rot=(4, -3, 0))


def tocon(p):
    """Tocón. 0,6 × 0,4 × 0,6 m. Un solo estado."""
    p.cilindro("tronco", (0, 0), 0.28, 0.32, lados=7, radio_arriba=0.24)
    p.cilindro("madera_clara", (0, 0), 0.235, 0.03, z0=0.32, lados=7)
    p.caja("tronco", (0.24, 0.05), (0.22, 0.1, 0.1), rot=(0, -20, 15))
    p.caja("tronco", (-0.18, -0.17), (0.18, 0.1, 0.09), rot=(0, 15, -40))


def planta_desal(p):
    """Planta desalinizadora. 7 × 3 × 5 m. Estados: obra, operando.

    El agua de mar entra por atrás (+Y, hacia el mar) y sale al pueblo por el frente.
    """
    p.caja("concreto", (0, 0), (7, 5, 0.3))
    # operando
    g = "operando"
    p.caja("fachada_menta", (-1.2, 0.6), (4, 2.2, 1.6), z0=0.3, grupo=g)
    p.caja("techo_azul", (-1.2, 0.6), (4.08, 2.28, 0.3), z0=1.3, grupo=g)
    p.caja("blanco", (-1.2, 0.6), (4.1, 2.3, 0.12), z0=1.9, grupo=g)
    p.caja("puerta", (-1.2, -0.52), (0.7, 0.06, 0.9), z0=0.3, grupo=g)
    for i in range(3):
        p.caja(None, (-2.6 + i * 0.9 + (0.9 if i else 0), -0.52), (0.5, 0.05, 0.3), z0=0.85,
               grupo=g, mat="emisivo")
    for i, x in enumerate((1.7, 2.7)):
        p.cilindro("metal", (x, 1.2), 0.65, 1.9, z0=0.3, lados=12, grupo=g)
        p.cilindro("techo_azul", (x, 1.2), 0.67, 0.25, z0=2.2, lados=12, radio_arriba=0.2, grupo=g)
    p.cilindro("metal", (2.2, -1.2), 0.5, 1.2, z0=0.3, lados=12, grupo=g)
    # Tubos: del mar (atrás) a la sala, y de la sala al frente (pueblo)
    p.caja("metal_oscuro", (-1.2, 2.2), (0.25, 1.2, 0.25), z0=0.5, grupo=g)
    p.caja("metal_oscuro", (0.8, 1.2), (1.6, 0.22, 0.22), z0=0.8, grupo=g)
    p.caja("metal_oscuro", (2.2, -2.1), (0.22, 1.2, 0.22), z0=0.4, grupo=g)
    p.caja(None, (2.2, -2.1), (0.12, 1.21, 0.06), z0=0.62, grupo=g, mat="agua")
    p.caja("metal_oscuro", (-0.4, 1.95), (0.25, 0.25, 1.4), z0=0.3, grupo=g)
    # obra: media sala gris, andamios amarillos y grúa
    g = "obra"
    p.caja("concreto", (-1.2, 0.6), (4, 2.2, 0.8), z0=0.3, grupo=g)
    for x in (-3.2, -1.2, 0.8):
        for y in (-0.6, 1.8):
            p.caja("andamio", (x, y), (0.08, 0.08, 1.8), z0=0.3, grupo=g)
    for z in (1.0, 1.8):
        p.caja("andamio", (-1.2, -0.6), (4.08, 0.08, 0.08), z0=z, grupo=g)
        p.caja("andamio", (-1.2, 1.8), (4.08, 0.08, 0.08), z0=z, grupo=g)
    for x in (1.7, 2.7):
        p.cilindro("metal_oscuro", (x, 1.2), 0.65, 0.15, z0=0.3, lados=12, grupo=g)
    p.caja("andamio", (2.6, -1.4), (0.25, 0.25, 2.6), z0=0.3, grupo=g)
    p.caja("andamio", (1.9, -1.4), (2.6, 0.18, 0.18), z0=2.75, grupo=g)
    p.caja("metal_oscuro", (3.05, -1.4), (0.35, 0.35, 0.3), z0=2.55, grupo=g)
    p.caja("madera_clara", (1.0, -1.6), (0.9, 0.6, 0.25), z0=0.3, grupo=g)


def _ventanas_casa(p, ancho, fondo, pisos, grupo, mat, color):
    for piso in range(pisos):
        z = 0.65 + piso * 0.95
        for x in (-ancho * 0.28, ancho * 0.28):
            if piso == 0 and abs(x) < 0.4:
                continue
            p.caja(color, (x, -fondo / 2 - 0.02), (0.38, 0.05, 0.36), z0=z, grupo=grupo, mat=mat)
        p.caja(color, (ancho / 2 + 0.02, 0), (0.05, 0.38, 0.36), z0=z, grupo=grupo, mat=mat)


def casa_a(p):
    """Casa pequeña. 2,2 × 2,2 × 2,2 m. Estados: habitada, abandonada."""
    w, d, h = 1.8, 1.8, 1.4
    g = "habitada"
    p.caja("fachada_crema", (0, 0), (w, d, h), grupo=g)
    p.piramide("techo_terracota", (0, 0), w + 0.3, d + 0.3, 0.8, z0=h, grupo=g)
    p.caja("puerta", (-0.4, -d / 2 - 0.02), (0.4, 0.05, 0.75), grupo=g)
    p.caja("techo_terracota", (0.45, 0.35), (0.22, 0.22, 0.55), z0=h + 0.35, grupo=g)
    p.caja(None, (0.35, -d / 2 - 0.02), (0.38, 0.05, 0.36), z0=0.65, grupo=g, mat="emisivo")
    p.caja(None, (w / 2 + 0.02, 0), (0.05, 0.38, 0.36), z0=0.65, grupo=g, mat="emisivo")
    g = "abandonada"
    p.caja("fachada_sucia", (0, 0), (w, d, h), grupo=g)
    # techo hundido: dos placas inclinadas con un hueco
    p.caja("techo_roto", (-0.35, 0.1), (1.2, 1.7, 0.12), z0=h + 0.15, rot=(0, 22, 0), grupo=g)
    p.caja("techo_roto", (0.55, -0.3), (0.7, 1.1, 0.1), z0=h - 0.05, rot=(10, -30, 0), grupo=g)
    p.caja("tablas", (-0.4, -d / 2 - 0.03), (0.46, 0.05, 0.8), grupo=g)
    p.caja("tablas", (0.35, -d / 2 - 0.03), (0.46, 0.06, 0.1), z0=0.78, rot=(0, 18, 0), grupo=g)
    p.caja("tablas", (0.35, -d / 2 - 0.03), (0.46, 0.06, 0.1), z0=0.78, rot=(0, -18, 0), grupo=g)
    p.caja("tablas", (w / 2 + 0.03, 0), (0.06, 0.46, 0.1), z0=0.78, rot=(18, 0, 0), grupo=g)
    p.caja("tierra_seca", (0.7, -1.0), (0.35, 0.3, 0.12), grupo=g)


def casa_b(p):
    """Casa de dos pisos. 2,6 × 3,2 × 2,4 m. Estados: habitada, abandonada."""
    w, d, h = 2.2, 2.0, 2.4
    g = "habitada"
    p.caja("fachada_durazno", (0, 0), (w, d, h), grupo=g)
    p.piramide("techo_azul", (0, 0), w + 0.3, d + 0.3, 0.8, z0=h, grupo=g)
    p.caja("puerta", (0, -d / 2 - 0.02), (0.45, 0.05, 0.8), grupo=g)
    p.caja("blanco", (0, -d / 2 - 0.25), (1.0, 0.5, 0.08), z0=1.2, grupo=g)   # balcón
    p.caja("blanco", (0, -d / 2 - 0.48), (1.0, 0.05, 0.35), z0=1.28, grupo=g)
    _ventanas_casa(p, w, d, 2, g, "emisivo", None)
    g = "abandonada"
    p.caja("fachada_sucia", (0, 0), (w, d, h), grupo=g)
    p.piramide("techo_roto", (0, 0.15), w + 0.2, d - 0.2, 0.55, z0=h, grupo=g, rot=(6, 0, 0))
    p.caja("tablas", (0, -d / 2 - 0.03), (0.5, 0.05, 0.85), grupo=g)
    p.caja("tablas", (0.1, -d / 2 - 0.2), (0.9, 0.4, 0.07), z0=1.0, rot=(0, 14, 0), grupo=g)
    _ventanas_casa(p, w, d, 2, g, "paleta", "tablas")


def hotel(p):
    """Hotel de playa. 3,2 × 4,5 × 3 m. Estados: obra, abierto, sin_agua."""
    w, d, pisos = 3.2, 1.8, 4
    yb = 0.6                     # el cuerpo va atrás; la piscina al frente (-Y)
    h = pisos * 0.9

    def cuerpo(g, fachada, ventanas_mat, ventanas_color):
        p.caja(fachada, (0, yb), (w, d, h), grupo=g)
        p.caja("blanco", (0, yb), (w + 0.1, d + 0.1, 0.15), z0=h, grupo=g)
        p.caja(fachada, (0.6, yb + 0.2), (1.2, 0.9, 0.6), z0=h + 0.15, grupo=g)
        for k in range(pisos):
            z = 0.35 + k * 0.9
            p.caja(ventanas_color, (0, yb - d / 2 - 0.02), (w - 0.4, 0.05, 0.32), z0=z,
                   grupo=g, mat=ventanas_mat)
        p.caja("concreto", (0, -0.9), (w, 1.2, 0.08), grupo=g)          # terraza
        p.caja("concreto", (-0.3, -0.95), (2.0, 0.95, 0.18), grupo=g)    # borde piscina

    g = "abierto"
    cuerpo(g, "fachada_amarilla", "emisivo", None)
    p.caja(None, (-0.3, -0.95), (1.8, 0.75, 0.04), z0=0.15, grupo=g, mat="agua")
    for i, (x, col) in enumerate(((1.1, "toldo_rojo"), (1.3, "toldo_amarillo"))):
        y = -0.6 - i * 0.6
        p.cilindro("blanco", (x, y), 0.03, 0.9, z0=0.08, lados=4, grupo=g)
        p.cilindro(col, (x, y), 0.4, 0.22, z0=0.9, lados=8, radio_arriba=0.0, grupo=g)

    g = "sin_agua"
    cuerpo(g, "fachada_amarilla", "paleta", "vidrio_oscuro")
    p.caja("tierra_seca", (-0.3, -0.95), (1.8, 0.75, 0.04), z0=0.07, grupo=g)
    for i, (x, col) in enumerate(((1.1, "toldo_rojo"), (1.3, "toldo_amarillo"))):
        y = -0.6 - i * 0.6
        p.cilindro(col, (x, y), 0.07, 1.0, z0=0.08, lados=6, radio_arriba=0.02, grupo=g)

    g = "obra"
    p.caja("concreto", (0, yb), (w, d, 1.8), grupo=g)
    for x in (-w / 2, 0, w / 2):
        for y in (yb - d / 2, yb + d / 2):
            p.caja("concreto", (x, y), (0.15, 0.15, h), grupo=g)
    p.caja("concreto", (0, yb), (w + 0.1, d + 0.1, 0.12), z0=2.7, grupo=g)
    for x in (-w / 2 - 0.25, w / 2 + 0.25):
        p.caja("andamio", (x, yb - d / 2 - 0.2), (0.08, 0.08, h), grupo=g)
    for z in (1.0, 2.0, 3.0):
        p.caja("andamio", (0, yb - d / 2 - 0.2), (w + 0.6, 0.08, 0.08), z0=z, grupo=g)
    p.caja("tierra", (-0.3, -0.95), (2.0, 0.95, 0.05), grupo=g)
    p.caja("madera_clara", (1.1, -1.0), (0.6, 0.4, 0.3), grupo=g)


def campo_cultivo(p):
    """Campo de cultivo. 4 × 0,6 × 4 m. Estados: verde, seco, abandonado."""
    # cerca común a todos los estados
    for i in range(5):
        t = -1.9 + i * 0.95
        for (x, y) in ((t, -1.95), (t, 1.95), (-1.95, t), (1.95, t)):
            p.caja("madera", (x, y), (0.09, 0.09, 0.5))
    for z in (0.32,):
        p.caja("madera_clara", (0, -1.95), (3.9, 0.05, 0.06), z0=z)
        p.caja("madera_clara", (0, 1.95), (3.9, 0.05, 0.06), z0=z)
        p.caja("madera_clara", (-1.95, 0), (0.05, 3.9, 0.06), z0=z)
        p.caja("madera_clara", (1.95, 0), (0.05, 3.9, 0.06), z0=z)

    filas = [-1.4, -0.7, 0.0, 0.7, 1.4]
    plantas = [-1.45, -0.87, -0.29, 0.29, 0.87, 1.45]

    g = "verde"
    p.caja("tierra", (0, 0), (3.8, 3.8, 0.1), grupo=g)
    for y in filas:
        p.caja("tierra", (0, y), (3.6, 0.3, 0.06), z0=0.1, grupo=g)          # surco
        for x in plantas:
            p.cilindro("cultivo", (x, y), 0.17, 0.5, z0=0.12, lados=4, radio_arriba=0.0, grupo=g)
        p.caja("espiga", (plantas[1], y), (0.08, 0.08, 0.14), z0=0.4, grupo=g)

    g = "seco"
    p.caja("tierra_seca", (0, 0), (3.8, 3.8, 0.1), grupo=g)
    for j, y in enumerate(filas):
        p.caja("tierra_seca", (0, y), (3.6, 0.3, 0.05), z0=0.1, grupo=g)
        for i, x in enumerate(plantas):
            inclina = 35 if (i + j) % 2 else -30
            p.cilindro("cultivo_seco", (x, y), 0.14, 0.38, z0=0.1, lados=4, radio_arriba=0.0,
                       rot=(inclina, 0, 0), grupo=g)

    g = "abandonado"
    p.caja("tierra_seca", (0, 0), (3.8, 3.8, 0.1), grupo=g)
    for k, (x, y) in enumerate(((-1.2, -1.1), (0.4, -0.6), (1.3, 0.9), (-0.5, 1.2), (0.9, -1.4),
                                (-1.4, 0.4), (0.1, 0.5))):
        p.caja("hoja_muerta", (x, y), (0.05, 0.05, 0.16), z0=0.1, rot=(0, 25 if k % 2 else -25, 0), grupo=g)
    p.caja("roca", (1.2, -0.2), (0.35, 0.3, 0.18), z0=0.1, rot=(0, 0, 20), grupo=g)
    p.caja("roca", (-0.9, -0.3), (0.25, 0.22, 0.12), z0=0.1, rot=(0, 0, -15), grupo=g)
    p.caja("pasto_seco", (-0.2, -1.3), (0.5, 0.35, 0.08), z0=0.1, grupo=g)


PIEZAS = [
    # (archivo, función, presupuesto de triángulos según la ficha)
    ("tanque_isla", tanque_isla, 5000),
    ("arbol_bosque_a", arbol_bosque_a, 300),
    ("arbol_bosque_b", arbol_bosque_b, 300),
    ("tocon", tocon, 300),
    ("planta_desal", planta_desal, 5000),
    ("casa_a", casa_a, 1500),
    ("casa_b", casa_b, 1500),
    ("hotel", hotel, 5000),
    ("campo_cultivo", campo_cultivo, 1500),
]


# ---------------------------------------------------------------------------
# Escena, exportación y reporte
# ---------------------------------------------------------------------------

def log(texto):
    """Avance en la consola (Ventana > Consola del sistema en Windows).
    Solo ASCII para que la consola de Windows no falle con tildes."""
    print("[futuria] " + texto.encode("ascii", "replace").decode("ascii"), flush=True)


def limpiar_escena():
    """Quita los objetos y mallas de la escena de trabajo (no toca textos ni materiales)."""
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def triangulos(raiz):
    total = 0
    for ob in [raiz, *raiz.children_recursive]:
        if ob.type == "MESH":
            total += sum(len(poly.vertices) - 2 for poly in ob.data.polygons)
    return total


def exportar(ruta_glb):
    kw = dict(filepath=ruta_glb, export_format="GLB", use_selection=False,
              export_yup=True, export_apply=True, export_extras=True,
              export_texcoords=True, export_normals=True, export_materials="EXPORT",
              export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        # Versiones que no conocen algún parámetro: exportar con lo esencial.
        bpy.ops.export_scene.gltf(filepath=ruta_glb, export_format="GLB",
                                  export_yup=True, export_extras=True)


def guardar_blend(ruta):
    """Guarda una copia .blend de la pieza sin cambiar el archivo abierto."""
    try:
        bpy.ops.wm.save_as_mainfile(filepath=ruta, copy=True)
    except Exception:
        # Respaldo: escribe solo los datos de la escena (no toca la interfaz).
        bpy.data.libraries.write(ruta, {bpy.context.scene}, fake_user=True)


def _carpeta_del_script():
    """Dónde está este .py, también cuando se abre desde el editor de texto."""
    for t in bpy.data.texts:
        if t.filepath and t.name.startswith("crear_modelos_isla01"):
            return os.path.dirname(bpy.path.abspath(t.filepath))
    try:
        ruta = os.path.abspath(__file__)
        if os.path.isfile(ruta):
            return os.path.dirname(ruta)
    except NameError:
        pass
    return None


def carpeta_salida():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if "--salida" in argv:
        return os.path.abspath(argv[argv.index("--salida") + 1])
    base = _carpeta_del_script()
    if not base and bpy.data.filepath:
        base = os.path.dirname(bpy.data.filepath)
    if not base or not os.access(base, os.W_OK):
        base = os.path.expanduser("~")
    return os.path.join(base, "isla01_modelos")


def main():
    import traceback

    log(f"Blender {bpy.app.version_string} | modo {'sin ventana' if bpy.app.background else 'con ventana'}")
    if not bpy.app.background:
        log("Consejo: si Blender se cierra solo, use correr_en_windows.bat (modo sin ventana).")
    salida = carpeta_salida()
    for sub in ("glb", "blend"):
        os.makedirs(os.path.join(salida, sub), exist_ok=True)
    log(f"Carpeta de salida: {salida}")

    limpiar_escena()
    img = crear_paleta(salida)
    mats = crear_materiales(img)
    log("Paleta y materiales listos")
    col = bpy.context.scene.collection

    lineas = ["FUTURIA · Isla 01 · Modelos base de prioridad 1", "",
              f"{'pieza':<16}{'triángulos':>12}{'máximo':>10}  estados", "-" * 64]
    fallas = []
    for n, (nombre, construir, maximo) in enumerate(PIEZAS, start=1):
        log(f"({n}/{len(PIEZAS)}) {nombre}: construyendo...")
        try:
            limpiar_escena()
            p = Pieza(nombre, mats)
            construir(p)
            for ob in p.extra:
                col.objects.link(ob)
            raiz = p.construir(col)
            tri = triangulos(raiz)
            estados = ", ".join(p.orden) or "(uno solo)"
            ok = "ok" if tri <= maximo else "SE PASA"

            log(f"({n}/{len(PIEZAS)}) {nombre}: exportando .glb")
            exportar(os.path.join(salida, "glb", f"{nombre}.glb"))
            log(f"({n}/{len(PIEZAS)}) {nombre}: guardando .blend")
            guardar_blend(os.path.join(salida, "blend", f"{nombre}.blend"))

            lineas.append(f"{nombre:<16}{tri:>12}{maximo:>10}  {estados}  [{ok}]")
            log(f"({n}/{len(PIEZAS)}) {nombre}: listo, {tri} triangulos ({ok})")
        except Exception as e:  # una pieza que falla no detiene las demás
            fallas.append(nombre)
            lineas.append(f"{nombre:<16}{'ERROR':>12}{maximo:>10}  {e}")
            log(f"({n}/{len(PIEZAS)}) {nombre}: ERROR {e}")
            traceback.print_exc()

    lineas += ["", f"Archivos en: {salida}"]
    if fallas:
        lineas.append("Piezas con error: " + ", ".join(fallas))
    with open(os.path.join(salida, "reporte.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lineas) + "\n")
    log(f"Terminado: {len(PIEZAS) - len(fallas)} de {len(PIEZAS)} piezas. Reporte en reporte.txt")


if __name__ == "__main__":
    main()
