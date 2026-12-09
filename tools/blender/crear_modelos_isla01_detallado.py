"""
FUTURIA · Isla 01 · Modelos DETALLADOS de prioridad 1
=====================================================

Segunda versión del generador de modelos de la Isla 01. Crea las mismas 9 piezas
(con los mismos nombres de archivo, estados y materiales, así que el juego las
carga sin cambios) pero con mucho más detalle, y además una versión LIGERA (LOD1)
de cada una para cuando hay cientos en pantalla o la cámara está lejos.

La idea pedagógica que guía el detalle
--------------------------------------
La lección de la Isla 01 es "El agua como un tanque": entradas, salidas y nivel.
Por eso el detalle no se reparte parejo: se gasta donde ayuda a leer esa idea.

  * Un mismo idioma de color en TODAS las piezas:
      - TURQUESA (#2fd3c0) = agua que ENTRA al tanque (lluvia, desalinizadora).
      - NARANJA  (#ff8c42) = agua que SALE del tanque hacia un uso
                             (casas, hotel y piscina, riego del campo).
      - Flechas sobre los tubos que muestran hacia dónde va el agua.
  * El tanque tiene una regla de nivel con zonas rojo / amarillo / verde y marcas
    cada 10 %, entradas a la izquierda y salidas a la derecha (repartidas en tres
    ramales: casas, hotel y campo, las tres salidas del modelo matemático).
  * Cada estado "malo" (seco, abandonado, sin agua) se distingue por la FORMA, no
    solo por el color: piscina vacía y agrietada, techo hundido, plantas caídas.
    Así lo ve también quien no distingue bien los colores.

Cómo correrlo (Blender 4.2 o más nuevo, incluido 5.x)
------------------------------------------------------
Windows: doble clic en correr_detallado_en_windows.bat (misma carpeta que este .py).

Desde Blender: Archivo > Nuevo > General; pestaña Scripting > Texto > Abrir >
este archivo > Run Script (▶). Los archivos quedan en "isla01_modelos_detallados"
junto al script.

Terminal:
  blender --background --python crear_modelos_isla01_detallado.py
  blender --background --python crear_modelos_isla01_detallado.py -- --salida /ruta

Qué produce
-----------
  isla01_modelos_detallados/
    paleta.png               Paleta compartida (los colores de antes + los nuevos)
    glb/<pieza>.glb          Versión detallada (LOD0) para el juego
    glb/lod1/<pieza>.glb     Versión ligera (LOD1): mismos estados y nombres
    blend/<pieza>.blend      Fuente editable de la versión detallada
    reporte.txt              Triángulos por pieza y por copia visible, LOD0 y LOD1

Reglas que se mantienen de la ficha
-----------------------------------
- 1 unidad = 1 metro. Frente hacia -Y en Blender (+Z en glTF). Z arriba = Y arriba.
- Origen en la base, centrado. Estados como vacíos estado_<nombre>.
- Materiales "paleta", "emisivo", "agua" y "vidrio". El tanque trae "nivel_agua"
  con la propiedad altura_max. Sombreado facetado, sin mapas de normales.
"""

import math
import os
import sys

import bpy  # bpy primero: así también funciona con el módulo bpy de pip
import bmesh
from mathutils import Matrix, Vector


# ---------------------------------------------------------------------------
# Paleta: los 38 colores de la versión anterior en el mismo lugar, y después
# los nuevos. Así un .blend viejo sigue mostrando bien sus colores.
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
    # --- nuevos en la versión detallada ---
    ("entrada", "2fd3c0"), ("salida", "ff8c42"),
    ("nivel_rojo", "e63946"), ("nivel_amarillo", "f9c74f"), ("nivel_verde", "5cc25a"),
    ("teja_oscura", "a44f33"), ("teja_azul_oscura", "2f6488"), ("tinaco", "2b2f33"),
    ("marco", "ece6da"), ("grieta", "4a3b30"), ("salmuera", "9aa5ab"),
    ("tubo_mar", "1d5f78"), ("hoja_clara", "7cc95a"), ("pino", "2f7a45"),
    ("pino_claro", "3f9455"), ("barro", "8a6a48"), ("cono_obra", "ff7b29"),
    ("flor", "e86f9a"), ("vidrio_azul", "9fd3e6"), ("concreto_oscuro", "a9a398"),
    ("palma", "4fa34a"), ("tronco_palma", "a77b4f"), ("negro", "26292b"),
    ("cemento_fresco", "8f8a80"),
]

CELDA = 16
GRID = 16
UV = {}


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
# Materiales (iguales a la versión anterior: el juego los busca por nombre)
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
    tex.interpolation = "Closest"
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
    # Un poco más profunda que antes (#58c7c2) e igual al lago del juego (#3fa7c4),
    # para que el nivel del tanque se distinga bien a través del vidrio.
    b.inputs["Base Color"].default_value = (*hex_a_rgb("3fa7c4"), 1)
    b.inputs["Roughness"].default_value = 0.1
    mats["agua"] = m

    m = _material_nuevo("vidrio")
    b = _bsdf(m)
    b.inputs["Base Color"].default_value = (*hex_a_rgb("dff3f5"), 1)
    b.inputs["Roughness"].default_value = 0.05
    b.inputs["Alpha"].default_value = 0.18   # más transparente: que se vea el nivel del agua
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

def _rot(rot):
    if not rot:
        return Matrix.Identity(4)
    return (Matrix.Rotation(math.radians(rot[2]), 4, "Z")
            @ Matrix.Rotation(math.radians(rot[1]), 4, "Y")
            @ Matrix.Rotation(math.radians(rot[0]), 4, "X"))


def _ejes(x, z, pos):
    """Matriz con eje X local = x y eje Z local = z (se ortogonaliza)."""
    x = Vector(x).normalized()
    z = Vector(z)
    z = (z - x * z.dot(x)).normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(pos)
    return m


class Pieza:
    """Junta las partes por (grupo, material) en una sola malla cada una.

    grupo = None   -> parte común a todos los estados
    grupo = "seco" -> va dentro del vacío estado_seco
    lod = 0 detallado, lod = 1 ligero. En las funciones de cada pieza,
    `if p.fino:` encierra el detalle que solo va en la versión detallada.
    """

    def __init__(self, nombre, mats, lod=0):
        self.nombre = nombre
        self.mats = mats
        self.lod = lod
        self.fino = lod == 0
        self.bms = {}
        self.orden = []
        self.extra = []

    def _bm(self, grupo, mat):
        if grupo is not None and grupo not in self.orden:
            self.orden.append(grupo)
        clave = (grupo, mat)
        if clave not in self.bms:
            self.bms[clave] = bmesh.new()
        return self.bms[clave]

    def _hacer(self, grupo, mat, color, crear):
        """Corre crear(bm), y pinta (UV en el cuadro del color) las caras nuevas."""
        bm = self._bm(grupo, mat)
        antes = set(bm.faces)
        crear(bm)
        uv = bm.loops.layers.uv.verify()
        u, v = UV[color] if color else (0.5, 0.5)
        for f in bm.faces:
            if f in antes:
                continue
            f.smooth = False
            for lp in f.loops:
                lp[uv].uv = (u, v)

    # -- primitivas ----------------------------------------------------------
    # Cada primitiva se apoya sobre z0 (su base), salvo que se diga otra cosa.

    def caja(self, color, centro, tam, z0=0.0, rot=None, grupo=None, mat="paleta", bisel=0.0):
        """Caja ancho × fondo × alto con la base en z0. bisel = chaflán en metros
        (solo en la versión detallada)."""
        x, y = centro
        w, d, h = tam
        m = Matrix.Translation((x, y, z0 + h / 2)) @ _rot(rot) @ Matrix.Diagonal((w, d, h, 1.0))
        self.caja_m(color, m, grupo, mat, bisel=bisel, minimo=min(w, d, h))

    def caja_m(self, color, matriz, grupo=None, mat="paleta", bisel=0.0, minimo=1.0):
        """Caja unitaria transformada por una matriz completa."""
        def crear(bm):
            r = bmesh.ops.create_cube(bm, size=1.0, matrix=matriz)
            if bisel > 0 and self.fino:
                vs = r["verts"]
                es = list({e for v in vs for e in v.link_edges})
                bmesh.ops.bevel(bm, geom=list(vs) + es, offset=min(bisel, minimo * 0.3),
                                offset_type="OFFSET", segments=1, profile=0.5,
                                affect="EDGES", clamp_overlap=True)
        self._hacer(grupo, mat, color, crear)

    def cilindro(self, color, centro, radio, alto, z0=0.0, lados=8, radio_arriba=None,
                 rot=None, grupo=None, mat="paleta", esc=(1, 1, 1)):
        x, y = centro
        m = (Matrix.Translation((x, y, z0 + alto / 2 * esc[2])) @ _rot(rot)
             @ Matrix.Diagonal((*esc, 1.0)))

        def crear(bm):
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=lados,
                                  radius1=radio,
                                  radius2=radio if radio_arriba is None else radio_arriba,
                                  depth=alto, matrix=m)
        self._hacer(grupo, mat, color, crear)

    def tubo(self, color, a, b, radio, lados=8, grupo=None, mat="paleta", radio_b=None):
        """Cilindro de un punto 3D a otro."""
        a, b = Vector(a), Vector(b)
        d = b - a
        q = d.to_track_quat("Z", "Y")
        m = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()

        def crear(bm):
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=lados,
                                  radius1=radio, radius2=radio if radio_b is None else radio_b,
                                  depth=d.length, matrix=m)
        self._hacer(grupo, mat, color, crear)

    def tuberia(self, color, puntos, radio, lados=8, grupo=None, codos=True):
        """Tubo que pasa por varios puntos, con una esfera en cada codo."""
        for a, b in zip(puntos, puntos[1:]):
            self.tubo(color, a, b, radio, lados, grupo)
        if codos and self.fino:
            for c in puntos[1:-1]:
                self.bola(color, (c[0], c[1]), radio * 1.15, c[2], grupo=grupo, sub=1)

    def bola(self, color, centro, radio, z, esc=(1, 1, 1), grupo=None, mat="paleta", sub=2, rot=None):
        """Icosfera: sub=1 son 20 triángulos, sub=2 son 80."""
        x, y = centro
        m = Matrix.Translation((x, y, z)) @ _rot(rot) @ Matrix.Diagonal((*esc, 1.0))

        def crear(bm):
            bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=radio, matrix=m)
        self._hacer(grupo, mat, color, crear)

    def toro(self, color, centro3, R, r, n1=16, n2=6, rot=None, grupo=None, mat="paleta"):
        """Anillo (dona). Por defecto acostado en el plano XY."""
        m = Matrix.Translation(Vector(centro3)) @ _rot(rot)

        def crear(bm):
            filas = []
            for i in range(n1):
                a = 2 * math.pi * i / n1
                fila = []
                for j in range(n2):
                    b = 2 * math.pi * j / n2
                    p = Vector(((R + r * math.cos(b)) * math.cos(a),
                                (R + r * math.cos(b)) * math.sin(a),
                                r * math.sin(b)))
                    fila.append(bm.verts.new(m @ p))
                filas.append(fila)
            for i in range(n1):
                for j in range(n2):
                    a, b = filas[i], filas[(i + 1) % n1]
                    bm.faces.new((a[j], b[j], b[(j + 1) % n2], a[(j + 1) % n2]))
        self._hacer(grupo, mat, color, crear)

    def extruir(self, color, perfil, grosor, matriz, grupo=None, mat="paleta"):
        """Polígono 2D (en XY local, sentido antihorario) extruido en Z local."""
        def crear(bm):
            abajo = [bm.verts.new(matriz @ Vector((x, y, -grosor / 2))) for x, y in perfil]
            arriba = [bm.verts.new(matriz @ Vector((x, y, grosor / 2))) for x, y in perfil]
            bm.faces.new(arriba)
            bm.faces.new(list(reversed(abajo)))
            n = len(perfil)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((abajo[i], abajo[j], arriba[j], arriba[i]))
        self._hacer(grupo, mat, color, crear)

    def flecha(self, color, pos, direccion, normal=(0, 0, 1), largo=0.45, ancho=0.3,
               grosor=0.05, grupo=None):
        """Flecha plana que señala hacia dónde va el agua. Se apoya en `pos`
        (su cara de abajo) y mira hacia `normal`."""
        L, a = largo, ancho
        s, hl = a * 0.22, L * 0.45
        perfil = [(-L / 2, -s), (L / 2 - hl, -s), (L / 2 - hl, -a / 2), (L / 2, 0),
                  (L / 2 - hl, a / 2), (L / 2 - hl, s), (-L / 2, s)]
        n = Vector(normal).normalized()
        m = _ejes(direccion, normal, Vector(pos) + n * grosor / 2)
        self.extruir(color, perfil, grosor, m, grupo)

    def techo_dos_aguas(self, teja, muro, centro, ancho, fondo, alto, z0, alero=0.15,
                        grosor=0.08, grupo=None, lineas=3, roto=False):
        """Techo a dos aguas con la cumbrera a lo largo de X (las aguas miran al
        frente y atrás). Incluye los muros triangulares (hastiales) en color `muro`.
        roto=True deja un hueco en el agua de adelante (casa abandonada)."""
        x, y = centro
        # hastial: triángulo en el plano YZ extruido a lo ancho (X)
        m = Matrix(((0, 0, 1, x), (1, 0, 0, y), (0, 1, 0, z0), (0, 0, 0, 1)))
        self.extruir(muro, [(-fondo / 2, 0), (fondo / 2, 0), (0, alto)], ancho, m, grupo)
        th = math.atan2(alto, fondo / 2)
        largo = math.hypot(fondo / 2, alto)
        for lado in (-1, 1):  # -1 = agua de adelante (-Y)
            u = Vector((0, -lado * math.cos(th), math.sin(th)))   # sube por el agua
            nrm = Vector((0, lado * math.sin(th), math.cos(th)))  # hacia afuera
            alero_pt = Vector((x, y + lado * fondo / 2, z0))
            cumbre = Vector((x, y, z0 + alto))
            ini = alero_pt - u * alero
            ang = th if lado < 0 else math.pi - th
            rotm = Matrix.Rotation(ang, 4, "X")
            if roto and lado < 0:
                # dos pedazos con un hueco en medio
                for (t0, t1, x0, x1) in ((0.0, 1.0, -ancho / 2 - alero, -ancho * 0.05),
                                         (0.55, 1.0, -ancho * 0.05, ancho / 2 + alero),
                                         (0.0, 0.18, -ancho * 0.05, ancho / 2 + alero)):
                    a_ = ini + (cumbre - ini) * t0
                    b_ = ini + (cumbre - ini) * t1
                    c = (a_ + b_) / 2 + nrm * grosor / 2
                    c.x = x + (x0 + x1) / 2
                    mm = Matrix.Translation(c) @ rotm @ Matrix.Diagonal(
                        (x1 - x0, (b_ - a_).length, grosor, 1.0))
                    self.caja_m(teja, mm, grupo)
                continue
            c = (ini + cumbre) / 2 + nrm * grosor / 2
            mm = Matrix.Translation(c) @ rotm @ Matrix.Diagonal(
                (ancho + 2 * alero, largo + alero, grosor, 1.0))
            self.caja_m(teja, mm, grupo, bisel=0.015, minimo=grosor)
            if self.fino and lineas:
                for k in range(1, lineas + 1):
                    t = k / (lineas + 1)
                    pc = ini + (cumbre - ini) * t + nrm * (grosor + 0.012)
                    mm = Matrix.Translation(pc) @ rotm @ Matrix.Diagonal(
                        (ancho + 2 * alero, 0.035, 0.025, 1.0))
                    self.caja_m("teja_oscura" if teja == "techo_terracota" else
                                "teja_azul_oscura" if teja == "techo_azul" else teja, mm, grupo)
        # caballete (cumbrera)
        self.caja(teja, (x, y), (ancho + 2 * alero + 0.02, 0.12, 0.08), z0=z0 + alto - 0.02,
                  grupo=grupo)

    def en_cara(self, cara, plano, u, z, ancho, alto, sale, color, grupo=None, mat="paleta",
                hondo=None, bisel=0.0):
        """Caja pegada a una fachada. cara: frente(-Y), atras(+Y), derecha(+X),
        izquierda(-X). plano = coordenada de la fachada; u = posición a lo largo
        de ella; sale = cuánto sobresale el centro de la caja."""
        hondo = hondo if hondo is not None else sale * 2
        if cara == "frente":
            self.caja(color, (u, plano - sale), (ancho, hondo, alto), z0=z, grupo=grupo, mat=mat, bisel=bisel)
        elif cara == "atras":
            self.caja(color, (u, plano + sale), (ancho, hondo, alto), z0=z, grupo=grupo, mat=mat, bisel=bisel)
        elif cara == "derecha":
            self.caja(color, (plano + sale, u), (hondo, ancho, alto), z0=z, grupo=grupo, mat=mat, bisel=bisel)
        else:
            self.caja(color, (plano - sale, u), (hondo, ancho, alto), z0=z, grupo=grupo, mat=mat, bisel=bisel)

    def ventana(self, cara, plano, u, z, ancho, alto, grupo, vidrio_mat="emisivo",
                vidrio_color=None, postigos=None, tablas=False, jardinera=False):
        """Ventana con marco, alféizar y cruz. tablas=True: ventana tapiada."""
        if tablas:
            self.en_cara(cara, plano, u, z, ancho, alto, 0.02, "vidrio_oscuro", grupo)
            for k, inc in enumerate((14, -10, 4)):
                zz = z + alto * (0.2 + 0.3 * k)
                if cara in ("frente", "atras"):
                    s = -1 if cara == "frente" else 1
                    self.caja("tablas", (u, plano + s * 0.05), (ancho + 0.12, 0.04, 0.09),
                              z0=zz, rot=(0, inc, 0), grupo=grupo)
                else:
                    s = 1 if cara == "derecha" else -1
                    self.caja("tablas", (plano + s * 0.05, u), (0.04, ancho + 0.12, 0.09),
                              z0=zz, rot=(inc, 0, 0), grupo=grupo)
            return
        if self.fino:
            self.en_cara(cara, plano, u, z - 0.04, ancho + 0.1, alto + 0.08, 0.015, "marco", grupo)
            self.en_cara(cara, plano, u, z - 0.08, ancho + 0.16, 0.05, 0.04, "marco", grupo)
        self.en_cara(cara, plano, u, z, ancho, alto, 0.025 if self.fino else 0.015, vidrio_color,
                     grupo, mat=vidrio_mat)
        if self.fino:
            self.en_cara(cara, plano, u, z, 0.035, alto, 0.04, "marco", grupo)
            self.en_cara(cara, plano, u, z + alto / 2 - 0.017, ancho, 0.035, 0.04, "marco", grupo)
            if postigos:
                for s in (-1, 1):
                    self.en_cara(cara, plano, u + s * (ancho / 2 + 0.09), z - 0.02, 0.14,
                                 alto + 0.04, 0.025, postigos, grupo)
            if jardinera:
                self.en_cara(cara, plano, u, z - 0.2, ancho, 0.12, 0.08, "madera", grupo)
                for k in range(3):
                    du = (k - 1) * ancho * 0.3
                    if cara in ("frente", "atras"):
                        s = -1 if cara == "frente" else 1
                        self.bola("flor" if k != 1 else "hoja_clara", (u + du, plano + s * 0.09),
                                  0.07, z - 0.05, grupo=grupo, sub=1)
                    else:
                        s = 1 if cara == "derecha" else -1
                        self.bola("flor" if k != 1 else "hoja_clara", (plano + s * 0.09, u + du),
                                  0.07, z - 0.05, grupo=grupo, sub=1)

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
        self.tri_base = 0
        self.tri_estado = {g: 0 for g in self.orden}
        for (grupo, mat), bm in self.bms.items():
            nombre_malla = f"{self.nombre}_{grupo or 'base'}_{mat}"
            me = bpy.data.meshes.new(nombre_malla)
            bm.normal_update()
            bm.to_mesh(me)
            bm.free()
            me.materials.append(self.mats[mat])
            tri = sum(len(poly.vertices) - 2 for poly in me.polygons)
            if grupo:
                self.tri_estado[grupo] += tri
            else:
                self.tri_base += tri
            ob = bpy.data.objects.new(nombre_malla, me)
            ob.parent = estados[grupo] if grupo else raiz
            coleccion.objects.link(ob)
        for ob in self.extra:
            if ob.type == "MESH":
                self.tri_base += sum(len(poly.vertices) - 2 for poly in ob.data.polygons)
            if ob.parent is None:
                ob.parent = raiz
        for g, vac in list(estados.items())[1:]:
            for hijo in [vac, *vac.children_recursive]:
                hijo.hide_set(True)
                hijo.hide_render = True
        return raiz

    def tri_por_copia(self):
        """Lo que cuesta UNA copia en pantalla: lo común + el estado más pesado."""
        return self.tri_base + max(self.tri_estado.values(), default=0)


# ---------------------------------------------------------------------------
# Las 9 piezas. El frente mira a -Y. Medidas en metros de maqueta.
# ---------------------------------------------------------------------------

def tanque_isla(p):
    """EL TANQUE: la pieza central de la lección. Entradas a la izquierda (-X),
    salidas a la derecha (+X), regla de nivel al frente (-Y)."""
    fino = p.fino
    z_vid = 0.36            # donde empieza el vidrio
    alto_vid = 4.2
    z_top = z_vid + alto_vid
    R = 1.6

    # Base escalonada y escalera de acceso
    p.cilindro("concreto_oscuro", (0, 0), 2.15, 0.18, lados=16 if fino else 10)
    p.cilindro("concreto", (0, 0), 1.95, 0.18, z0=0.18, lados=16 if fino else 10)
    if fino:
        for k in range(3):  # escalones para subir a la base
            p.caja("concreto", (0.9, -1.98 - 0.2 * k), (0.7, 0.22, 0.36 - 0.12 * k), bisel=0.01)
    # Vidrio para ver el agua por dentro
    p.cilindro(None, (0, 0), R, alto_vid, z0=z_vid, lados=24 if fino else 12, mat="vidrio")
    # Aros de metal abajo y arriba
    lados_aro = 24 if fino else 12
    for z in (z_vid, z_top - 0.14):
        p.cilindro("metal_oscuro", (0, 0), R + 0.06, 0.14, z0=z, lados=lados_aro)
    if fino:  # remaches sobre los aros
        for z in (z_vid + 0.07, z_top - 0.07):
            for i in range(20):
                a = 2 * math.pi * (i + 0.5) / 20
                p.caja("metal", ((R + 0.08) * math.cos(a), (R + 0.08) * math.sin(a)),
                       (0.04, 0.04, 0.04), z0=z - 0.02, rot=(0, 0, math.degrees(a)))
    # Columnas (sin la del frente, donde va la regla)
    for ang in (-30, 30, 90, 150, 210) if fino else (30, 150):
        a = math.radians(ang)
        p.caja("metal_oscuro", ((R + 0.07) * math.cos(a), (R + 0.07) * math.sin(a)),
               (0.13, 0.13, alto_vid), z0=z_vid, rot=(0, 0, ang), bisel=0.02)
        if fino:
            p.caja("metal_oscuro", ((R + 0.1) * math.cos(a), (R + 0.1) * math.sin(a)),
                   (0.26, 0.26, 0.08), z0=0.36, rot=(0, 0, ang))

    # REGLA DE NIVEL al frente: zonas rojo (0-25 %), amarillo (25-50 %), verde (50-100 %)
    yr = -(R + 0.1)
    util = alto_vid - 0.06
    p.caja("blanco", (0, yr + 0.02), (0.42, 0.06, alto_vid + 0.1), z0=z_vid - 0.05, bisel=0.015)
    for (c, f0, f1) in (("nivel_rojo", 0, 0.25), ("nivel_amarillo", 0.25, 0.5), ("nivel_verde", 0.5, 1.0)):
        p.caja(c, (-0.08, yr - 0.02), (0.16, 0.04, util * (f1 - f0)), z0=z_vid + util * f0)
    pasos = range(1, 11) if fino else (5, 10)
    for k in pasos:
        z = z_vid + util * k / 10
        largo = 0.3 if k % 5 == 0 else (0.22 if k in (2.5,) else 0.14)
        if k in (5, 10):
            largo = 0.34
        p.caja("negro", (0.17 - largo / 2 + 0.02, yr - 0.03), (largo, 0.03, 0.035), z0=z - 0.018)
    if fino:  # marcas del 25 % y 75 % (entre las de 10 %)
        for f in (0.25, 0.75):
            p.caja("negro", (0.06, yr - 0.03), (0.26, 0.03, 0.03), z0=z_vid + util * f - 0.015)

    # Tapa cónica, borde, escotilla, respiradero y gota del logo
    lt = 24 if fino else 12
    p.cilindro("techo_azul", (0, 0), R + 0.18, 0.1, z0=z_top, lados=lt)
    p.cilindro("techo_azul", (0, 0), R + 0.12, 0.65, z0=z_top + 0.1, lados=lt, radio_arriba=0.3)
    p.cilindro("metal", (0, 0), 0.22, 0.32, z0=z_top + 0.72, lados=8)
    p.cilindro("techo_azul", (0, 0), 0.32, 0.14, z0=z_top + 1.02, lados=8, radio_arriba=0.05)
    if fino:
        p.caja("metal_oscuro", (0.55, 0.5), (0.45, 0.45, 0.08), z0=z_top + 0.42, rot=(14, -14, 45))
        # barandas en la tapa
        for i in range(12):
            a = 2 * math.pi * i / 12
            p.caja("metal", ((R + 0.08) * math.cos(a), (R + 0.08) * math.sin(a)),
                   (0.04, 0.04, 0.4), z0=z_top + 0.1)
        p.toro("metal", (0, 0, z_top + 0.5), R + 0.08, 0.025, n1=24, n2=4)

    # Escalera atrás a la derecha
    a = math.radians(55)
    ca, sa = math.cos(a), math.sin(a)
    t = Vector((-sa, ca, 0))
    base_e = Vector(((R + 0.22) * ca, (R + 0.22) * sa, 0))
    for s in (-1, 1):
        c = base_e + t * 0.22 * s
        p.caja("metal_oscuro", (c.x, c.y), (0.05, 0.05, z_top + 0.5 - 0.36), z0=0.36,
               rot=(0, 0, 55))
    for k in range(int((z_top - 0.2) / (0.32 if fino else 0.9))):
        z = 0.6 + k * (0.32 if fino else 0.9)
        p.caja("metal", (base_e.x, base_e.y), (0.04, 0.44, 0.04), z0=z, rot=(0, 0, 55))

    # ---- ENTRADAS (turquesa, lado izquierdo) ----
    # 1) Lluvia: embudo que recoge el agua y la lleva arriba del tanque
    xe, ye = -2.75, 0.55
    p.caja("metal_oscuro", (xe, ye), (0.1, 0.1, 4.25), z0=0, bisel=0.015)
    if fino:
        for dx, dy in ((0.3, 0), (-0.3, 0), (0, 0.3)):
            p.tubo("metal_oscuro", (xe + dx, ye + dy, 0), (xe, ye, 1.6), 0.03, lados=4)
    p.cilindro("entrada", (xe, ye), 0.12, 0.6, z0=4.25, lados=10 if fino else 6, radio_arriba=0.62)
    if fino:
        p.toro("entrada", (xe, ye, 4.85), 0.62, 0.04, n1=16, n2=4)
    z_ll = 4.1
    p.tuberia("entrada", [(xe, ye, 4.3), (xe, ye, z_ll), (-R + 0.05, ye, z_ll)], 0.11,
              lados=10 if fino else 6)
    for xx in ((-2.35, -1.95) if fino else (-2.15,)):
        p.flecha("entrada", (xx, ye, z_ll + 0.11), (1, 0, 0), largo=0.36, ancho=0.3)
    if fino:  # tres gotas de lluvia sobre el embudo
        for k, (dx, dy, dz) in enumerate(((-0.12, 0.05, 5.3), (0.15, -0.1, 5.55), (0.0, 0.18, 5.8))):
            p.bola("entrada", (xe + dx, ye + dy), 0.07, dz, esc=(1, 1, 1.6), sub=1)
    # 2) Desalinizadora: llega por el suelo desde la izquierda y sube al tanque
    yd = -0.55
    z_d = 3.1
    pts = [(-3.05, yd, 0.32), (-2.15, yd, 0.32), (-2.15, yd, z_d), (-R + 0.05, yd, z_d)]
    p.tuberia("entrada", pts, 0.13, lados=10 if fino else 6)
    if fino:
        p.cilindro("metal_oscuro", (-3.0, yd), 0.19, 0.08, z0=0.32 - 0.0, lados=10, rot=(0, 90, 0))
        p.cilindro("metal_oscuro", (-2.15, yd), 0.2, 0.25, z0=0, lados=8)   # apoyo
        p.cilindro("metal_oscuro", (-R - 0.05, yd), 0.19, 0.08, z0=z_d - 0.04, lados=10,
                   rot=(0, 90, 0))
    p.flecha("entrada", (-2.65, yd, 0.45), (1, 0, 0), largo=0.42, ancho=0.32)
    p.flecha("entrada", (-2.15, yd - 0.13, 1.7), (0, 0, 1), normal=(0, -1, 0), largo=0.5, ancho=0.32)
    if fino:
        p.flecha("entrada", (-1.88, yd, z_d + 0.13), (1, 0, 0), largo=0.34, ancho=0.28)

    # ---- SALIDAS (naranja, lado derecho) ----
    z_s = 0.75
    p.tubo("salida", (R - 0.05, 0, z_s), (2.35, 0, z_s), 0.15, lados=10 if fino else 6)
    if fino:
        p.cilindro("metal_oscuro", (R + 0.06, 0), 0.21, 0.08, z0=z_s - 0.04, lados=10, rot=(0, 90, 0))
    # Llave de paso (volante rojo): lo que el estudiante "abre" o "cierra"
    p.cilindro("metal_oscuro", (2.0, 0), 0.06, 0.32, z0=z_s, lados=6)
    p.toro("toldo_rojo", (2.0, 0, z_s + 0.34), 0.2, 0.035, n1=12 if fino else 8, n2=4)
    if fino:
        for k in range(2):
            p.caja("toldo_rojo", (2.0, 0), (0.38, 0.03, 0.03), z0=z_s + 0.325, rot=(0, 0, 45 + 90 * k))
    # Repartidor: tres ramales (casas, hotel, campo)
    p.tubo("salida", (2.35, -0.85, z_s), (2.35, 0.85, z_s), 0.14, lados=10 if fino else 6)
    for yy, marca in ((-0.85, "fachada_durazno"), (0.0, "toldo_amarillo"), (0.85, "cultivo")):
        p.tubo("salida", (2.35, yy, z_s), (3.0, yy, z_s), 0.11, lados=8 if fino else 6)
        p.flecha("salida", (2.68, yy, z_s + 0.11), (1, 0, 0), largo=0.3, ancho=0.24)
        # tapa de color que dice a qué uso va: casas, hotel, campo
        p.cilindro(marca, (3.02, yy), 0.15, 0.08, z0=z_s - 0.04, lados=8, rot=(0, 90, 0))
        if fino:
            p.cilindro("metal_oscuro", (2.7, yy), 0.05, z_s - 0.1, lados=6)
    p.flecha("salida", (1.78, 0, z_s + 0.15), (1, 0, 0), largo=0.3, ancho=0.26)

    # Agua interior: 1 m de alto con origen en su base; el juego la estira en Z.
    me = bpy.data.meshes.new("nivel_agua")
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=24 if fino else 12,
                          radius1=R - 0.06, radius2=R - 0.06, depth=1.0,
                          matrix=Matrix.Translation((0, 0, 0.5)))
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(me)
    bm.free()
    me.materials.append(p.mats["agua"])
    ob = bpy.data.objects.new("nivel_agua", me)
    ob.location = (0, 0, z_vid + 0.02)
    ob["altura_max"] = round(alto_vid - 0.06, 2)
    ob.scale = (1, 1, 0.6 * (alto_vid - 0.06))   # se exporta al 60 % como ejemplo
    p.extra.append(ob)


def _copa_frondosa(p, color, color2, grupo, fino, escala=1.0, z=2.0):
    s = escala
    p.bola(color, (0, 0), 0.72 * s, z, esc=(1, 1, 0.85), grupo=grupo, sub=2 if fino else 1)
    if fino:
        for (dx, dy, dz, r, c) in ((0.45, 0.15, 0.15, 0.45, color2), (-0.4, 0.25, 0.05, 0.42, color),
                                   (0.05, -0.42, -0.05, 0.42, color2), (0.1, 0.15, 0.55, 0.42, color)):
            p.bola(c, (dx * s, dy * s), r * s, z + dz * s, grupo=grupo, sub=1)


def arbol_bosque_a(p):
    """Árbol frondoso. Va en miles de copias: cada triángulo cuenta."""
    fino = p.fino
    p.cilindro("tronco", (0, 0), 0.2, 0.22, lados=6 if fino else 5, radio_arriba=0.13)
    p.cilindro("tronco", (0, 0), 0.13, 1.15, z0=0.22, lados=6 if fino else 5, radio_arriba=0.09)
    # sano: copa redonda y abundante
    _copa_frondosa(p, "bosque", "hoja_clara", "sano", fino)
    # seco: ramas peladas bien visibles y solo unos manojos de hojas amarillas
    ramas = ((30, 1.3, 0.55, 0.5, "hoja_seca"), (150, 1.4, 0.5, 0.55, None), (250, 1.25, 0.5, 0.45, "hoja_muerta"),
             (330, 1.45, 0.35, 0.5, None)) if fino else ((30, 1.3, 0.55, 0.5, "hoja_seca"), (210, 1.3, 0.5, 0.5, None))
    if fino:
        p.cilindro("tronco", (0, 0), 0.09, 0.45, z0=1.37, lados=5, radio_arriba=0.03, grupo="seco")
    for (gz, z, r, dz, hoja) in ramas:
        a = math.radians(gz)
        punta = (r * math.cos(a), r * math.sin(a), z + dz)
        p.tubo("tronco", (0, 0, z), punta, 0.04, lados=4, grupo="seco", radio_b=0.015)
        if hoja:
            p.bola(hoja, (punta[0], punta[1]), 0.2, punta[2], esc=(1, 1, 0.8), grupo="seco", sub=1)


def arbol_bosque_b(p):
    """Pino. Va en miles de copias."""
    fino = p.fino
    p.cilindro("tronco", (0, 0), 0.14, 0.75, lados=6 if fino else 5, radio_arriba=0.1)
    pisos = ((0.78, 1.0, 0.45, "pino"), (0.64, 0.95, 1.05, "pino_claro"),
             (0.5, 0.9, 1.6, "pino"), (0.34, 0.85, 2.15, "pino_claro")) if fino else \
            ((0.75, 1.3, 0.5, "pino"), (0.5, 1.2, 1.3, "pino"), (0.32, 1.0, 2.0, "pino"))
    for i, (r, h, z, c) in enumerate(pisos):
        p.cilindro(c, (0, 0), r, h, z0=z, lados=8 if fino else 6, radio_arriba=0.0,
                   rot=(0, 0, 22 * i), grupo="sano")
    # seco: pisos caídos de color café, punta pelada
    for i, (r, h, z) in enumerate(((0.55, 0.8, 0.55), (0.4, 0.7, 1.2)) if fino else ((0.5, 1.2, 0.6),)):
        p.cilindro("hoja_muerta", (0, 0), r, h, z0=z, lados=6, radio_arriba=0.0,
                   rot=(5, -4, 30 * i), grupo="seco")
    p.cilindro("tronco", (0, 0), 0.06, 0.8, z0=1.8 if fino else 1.7, lados=4, radio_arriba=0.02, grupo="seco")
    if fino:  # ramitas peladas que cuelgan hacia abajo
        for gz, z in ((20, 1.95), (140, 2.15), (250, 2.0)):
            a = math.radians(gz)
            p.caja("tronco", (0.13 * math.cos(a), 0.13 * math.sin(a)), (0.035, 0.035, 0.3), z0=z - 0.25,
                   rot=(-125, 0, gz - 90), grupo="seco")


def tocon(p):
    """Tocón del árbol talado."""
    fino = p.fino
    p.cilindro("tronco", (0, 0), 0.3, 0.32, lados=8 if fino else 6, radio_arriba=0.25)
    p.cilindro("madera_clara", (0, 0), 0.24, 0.03, z0=0.32, lados=8 if fino else 6)
    if fino:
        p.cilindro("madera", (0, 0), 0.14, 0.035, z0=0.32, lados=8)
        p.cilindro("tronco", (0, 0), 0.05, 0.04, z0=0.32, lados=6)
        for gz in (10, 100, 200, 290):
            p.caja("tronco", (0.2 * math.cos(math.radians(gz)), 0.2 * math.sin(math.radians(gz))),
                   (0.3, 0.11, 0.12), rot=(0, 18, gz))
        for (x, y, r) in ((0.45, -0.2, 30), (0.35, 0.3, -20), (-0.4, -0.25, 70)):
            p.caja("madera_clara", (x, y), (0.1, 0.06, 0.03), rot=(0, 0, r))
    else:
        p.caja("tronco", (0.24, 0.05), (0.22, 0.1, 0.1), rot=(0, -20, 15))


def _obra_grua(p, g, x, y, alto, brazo, giro=0):
    """Grúa torre sencilla."""
    fino = p.fino
    p.caja("concreto_oscuro", (x, y), (0.6, 0.6, 0.15), grupo=g)
    p.caja("andamio", (x, y), (0.26, 0.26, alto), z0=0.15, grupo=g, bisel=0.02)
    if fino:
        n = int(alto / 0.45)
        for k in range(n):
            z = 0.25 + k * 0.45
            for (cara_rot) in (0, 90):
                p.caja("metal_oscuro", (x, y), (0.03, 0.3, 0.5), z0=z, rot=(35, 0, cara_rot), grupo=g)
    a = math.radians(giro)
    d = Vector((math.cos(a), math.sin(a), 0))
    zt = alto + 0.15
    c = Vector((x, y, 0)) + d * (brazo / 2 - 0.4)
    p.caja("andamio", (c.x, c.y), (brazo, 0.2, 0.2), z0=zt, rot=(0, 0, giro), grupo=g)
    cw = Vector((x, y, 0)) - d * 0.6
    p.caja("concreto_oscuro", (cw.x, cw.y), (0.4, 0.4, 0.35), z0=zt - 0.15, rot=(0, 0, giro), grupo=g)
    p.caja("metal_oscuro", (x, y), (0.35, 0.35, 0.35), z0=zt + 0.2, grupo=g)
    pt = Vector((x, y, 0)) + d * (brazo - 1.0)
    p.tubo("negro", (pt.x, pt.y, zt), (pt.x, pt.y, zt - 1.4), 0.015, lados=3, grupo=g)
    p.caja("metal_oscuro", (pt.x, pt.y), (0.14, 0.14, 0.18), z0=zt - 1.55, grupo=g)


def _conos(p, g, puntos):
    for (x, y) in puntos:
        p.cilindro("cono_obra", (x, y), 0.1, 0.3, lados=6, radio_arriba=0.015, grupo=g)
        if p.fino:
            p.caja("cono_obra", (x, y), (0.22, 0.22, 0.03), grupo=g)
            p.cilindro("blanco", (x, y), 0.065, 0.05, z0=0.15, lados=6, radio_arriba=0.055, grupo=g)


def planta_desal(p):
    """Planta desalinizadora: la entrada de agua que se construye con plata.
    El mar queda atrás (+Y); el agua dulce sale al pueblo por el frente (-Y)."""
    fino = p.fino
    p.caja("concreto", (0, 0), (7, 5, 0.3), bisel=0.04)
    if fino:  # bordillo pintado y bolardos
        for x in (-3.3, -1.1, 1.1, 3.3):
            p.cilindro("andamio", (x, -2.35), 0.07, 0.35, z0=0.3, lados=6)

    g = "operando"
    # Edificio principal
    bx, by = -1.4, 0.7
    p.caja("fachada_menta", (bx, by), (3.6, 2.2, 1.7), z0=0.3, grupo=g, bisel=0.04)
    p.caja("techo_azul", (bx, by), (3.7, 2.3, 0.14), z0=2.0, grupo=g, bisel=0.02)
    p.caja("blanco", (bx, by), (3.76, 2.36, 0.1), z0=2.14, grupo=g)
    if fino:
        p.caja("metal", (bx - 0.8, by + 0.3), (0.6, 0.5, 0.35), z0=2.24, grupo=g, bisel=0.02)
        p.cilindro("metal_oscuro", (bx - 0.8, by + 0.3), 0.2, 0.04, z0=2.59, lados=10, grupo=g)
        p.caja("metal", (bx + 0.6, by + 0.5), (0.45, 0.45, 0.3), z0=2.24, grupo=g, bisel=0.02)
        p.tubo("metal_oscuro", (bx + 1.4, by - 0.6, 2.24), (bx + 1.4, by - 0.6, 3.1), 0.02, lados=4, grupo=g)
    fy = by - 1.1
    p.en_cara("frente", fy, bx + 0.9, 0.3, 0.75, 1.05, 0.02, "puerta", g)
    if fino:
        p.en_cara("frente", fy, bx + 0.9, 1.4, 1.0, 0.06, 0.25, "techo_azul", g)
        p.en_cara("frente", fy, bx - 0.3, 1.5, 1.2, 0.28, 0.03, "blanco", g)       # letrero
        p.en_cara("frente", fy, bx - 0.68, 1.56, 0.16, 0.16, 0.045, "entrada", g)  # gota del logo
    for u in (bx - 1.3, bx - 0.5) if fino else (bx - 0.9,):
        p.ventana("frente", fy, u, 0.85, 0.55, 0.45, g)
    p.ventana("derecha", bx + 1.8, by, 0.85, 1.0, 0.45, g)

    # Bastidor de membranas (donde se quita la sal): cilindros acostados
    rx0, rx1 = 0.75, 3.0
    for x in (rx0, rx1):
        for y in (-0.45, 0.35):
            p.caja("metal_oscuro", (x, y), (0.08, 0.08, 1.25), z0=0.3, grupo=g)
    filas = ((0.55, -0.25), (0.55, 0.15), (0.95, -0.25), (0.95, 0.15), (1.35, -0.25), (1.35, 0.15)) \
        if fino else ((0.6, -0.05), (1.2, -0.05))
    for (z, y) in filas:
        p.tubo("blanco", (rx0 + 0.05, y, z), (rx1 - 0.05, y, z), 0.15 if fino else 0.3,
               lados=10 if fino else 6, grupo=g)
        if fino:
            for x in (rx0 + 0.1, rx1 - 0.1):
                p.tubo("techo_azul", (x - 0.04, y, z), (x + 0.04, y, z), 0.17, lados=10, grupo=g)
    p.caja("metal_oscuro", ((rx0 + rx1) / 2, -0.05), (rx1 - rx0 + 0.1, 0.9, 0.06), z0=1.55, grupo=g)

    # Tanques de agua de mar (atrás)
    for x in (1.3, 2.6):
        p.cilindro("metal", (x, 1.6), 0.6, 1.9, z0=0.3, lados=16 if fino else 8, grupo=g)
        p.cilindro("techo_azul", (x, 1.6), 0.62, 0.3, z0=2.2, lados=16 if fino else 8, radio_arriba=0.15, grupo=g)
        if fino:
            for z in (0.8, 1.6):
                p.cilindro("metal_oscuro", (x, 1.6), 0.63, 0.06, z0=z, lados=16, grupo=g)
            p.caja("tubo_mar", (x, 1.6 - 0.62), (0.5, 0.03, 0.5), z0=1.0, grupo=g)
    # Tanque de agua dulce (adelante, con franja turquesa = agua que va al tanque de la isla)
    tx, ty = 2.2, -1.5
    p.cilindro("blanco", (tx, ty), 0.55, 1.3, z0=0.3, lados=16 if fino else 8, grupo=g)
    p.cilindro("entrada", (tx, ty), 0.565, 0.25, z0=0.9, lados=16 if fino else 8, grupo=g)
    p.cilindro("blanco", (tx, ty), 0.57, 0.18, z0=1.6, lados=16 if fino else 8, radio_arriba=0.2, grupo=g)

    # Toma de agua de mar: entra por atrás (azul oscuro)
    p.tuberia("tubo_mar", [(-2.7, 2.5, 0.55), (-2.7, by + 1.1, 0.55)], 0.16, lados=8, grupo=g)
    p.flecha("tubo_mar", (-2.7, 2.15, 0.71), (0, -1, 0), largo=0.45, ancho=0.32, grupo=g)
    p.tuberia("tubo_mar", [(1.3, 1.0, 0.7), (1.3, 0.5, 0.7)], 0.1, grupo=g)
    p.tuberia("tubo_mar", [(bx + 1.8, by + 0.4, 0.7), (rx0, by + 0.4, 0.7), (rx0, 0.35, 0.7)], 0.1, grupo=g)
    # Agua dulce: de las membranas al tanque blanco y de ahí AL PUEBLO (turquesa = entrada)
    p.tuberia("entrada", [(rx1 - 0.6, -0.45, 0.55), (rx1 - 0.6, ty + 0.5, 0.55)], 0.1, grupo=g)
    p.tuberia("entrada", [(tx - 0.55, ty, 0.5), (1.0, ty, 0.5), (1.0, -2.5, 0.5)], 0.16,
              lados=10 if fino else 6, grupo=g)
    p.flecha("entrada", (1.0, -2.05, 0.66), (0, -1, 0), largo=0.42, ancho=0.32, grupo=g)
    p.flecha("entrada", (1.45, ty, 0.66), (-1, 0, 0), largo=0.36, ancho=0.3, grupo=g)
    if fino:
        # Salmuera (agua con la sal que sobra) vuelve al mar: gris
        p.tuberia("salmuera", [(3.2, 0.35, 0.45), (3.2, 2.5, 0.45)], 0.08, grupo=g)
        p.flecha("salmuera", (3.2, 1.7, 0.53), (0, 1, 0), largo=0.3, ancho=0.22, grupo=g)

    # ---- obra: cimientos, muros a medias, andamios, grúa y materiales ----
    g = "obra"
    p.caja("cemento_fresco", (bx, by), (3.6, 2.2, 0.08), z0=0.3, grupo=g)
    p.caja("concreto", (bx - 0.9, by + 1.0), (1.8, 0.2, 0.9), z0=0.3, grupo=g, bisel=0.02)
    p.caja("concreto", (bx - 1.7, by), (0.2, 2.2, 0.6), z0=0.3, grupo=g, bisel=0.02)
    if fino:
        for k in range(8):  # varillas que asoman
            p.caja("metal_oscuro", (bx - 1.7 + 0.45 * k, by - 1.05), (0.03, 0.03, 0.9), z0=0.3, grupo=g)
    for x in (bx - 1.9, bx, bx + 1.9):
        for y in (by - 1.3, by + 1.3):
            p.caja("andamio", (x, y), (0.07, 0.07, 1.9), z0=0.3, grupo=g)
    for z in (1.0, 1.8):
        for y in (by - 1.3, by + 1.3):
            p.caja("andamio", (bx, y), (3.9, 0.07, 0.07), z0=z, grupo=g)
        if fino:
            p.caja("tablas", (bx, by - 1.3), (3.8, 0.35, 0.04), z0=z + 0.07, grupo=g)
    for x in (1.3, 2.6):  # bases redondas de los tanques
        p.cilindro("concreto_oscuro", (x, 1.6), 0.65, 0.12, z0=0.3, lados=16 if fino else 8, grupo=g)
        if fino:
            p.toro("metal_oscuro", (x, 1.6, 0.48), 0.5, 0.03, n1=16, n2=4, grupo=g)
    _obra_grua(p, g, 2.9, -0.4, 3.6, 3.6, giro=170)
    for k in range(3 if fino else 1):  # tubos apilados
        p.tubo("tubo_mar", (0.4, -1.6 + k * 0.28, 0.42), (2.2, -1.6 + k * 0.28, 0.42), 0.12, grupo=g)
    if fino:
        p.tubo("tubo_mar", (0.4, -1.46, 0.64), (2.2, -1.46, 0.64), 0.12, grupo=g)
        # mezcladora de cemento
        p.caja("toldo_rojo", (-2.6, -1.7), (0.5, 0.35, 0.3), z0=0.3, grupo=g)
        p.cilindro("toldo_amarillo", (-2.6, -1.7), 0.26, 0.5, z0=0.5, lados=10, radio_arriba=0.15,
                   rot=(0, 35, 0), grupo=g)
        p.cilindro("arena", (-0.7, -1.7), 0.6, 0.45, z0=0.3, lados=8, radio_arriba=0.05, grupo=g)
        for k in range(4):
            p.caja("blanco", (0.3 + (k % 2) * 0.35, -2.1 + (k // 2) * 0.0), (0.3, 0.2, 0.12),
                   z0=0.3 + (k // 2) * 0.12, grupo=g)
    _conos(p, g, ((-3.2, -2.3), (-1.0, -2.3), (3.2, -2.3)) if fino else ((-1.0, -2.3),))


def _maleza(p, g, x, y, color="pasto_seco", alto=0.3):
    """Mata de hierba: tres hojas delgadas abiertas en abanico."""
    for k, gz in enumerate((0, 120, 240) if p.fino else (0,)):
        p.caja(color if k != 1 else "hoja_muerta", (x, y), (0.035, 0.035, alto), rot=(25, 0, gz), grupo=g)


def _casa(p, g, w, d, pisos, fachada, techo, abandonada, balcon=False):
    """Casa genérica de 1 o 2 pisos con techo a dos aguas y tinaco."""
    fino = p.fino
    alto_piso = 1.05
    h = pisos * alto_piso + 0.15
    fy = -d / 2
    p.caja("concreto_oscuro" if not abandonada else "tierra_seca", (0, 0), (w + 0.12, d + 0.12, 0.15),
           grupo=g, bisel=0.02)
    p.caja(fachada, (0, 0), (w, d, h - 0.15), z0=0.15, grupo=g, bisel=0.03)
    if fino and pisos > 1:  # franja entre pisos
        p.caja("marco" if not abandonada else "fachada_sucia", (0, 0), (w + 0.04, d + 0.04, 0.08),
               z0=0.15 + alto_piso, grupo=g)
    p.techo_dos_aguas(techo, fachada, (0, 0), w, d, 0.75, h, alero=0.2, grupo=g,
                      lineas=3 if not abandonada else 1, roto=abandonada)
    # puerta con escalón
    pu = -w * 0.22
    if abandonada:
        p.en_cara("frente", fy, pu, 0.15, 0.46, 0.85, 0.02, "vidrio_oscuro", g)
        p.caja("tablas", (pu, fy - 0.05), (0.5, 0.05, 0.1), z0=0.35, rot=(0, 12, 0), grupo=g)
        p.caja("tablas", (pu, fy - 0.05), (0.5, 0.05, 0.1), z0=0.65, rot=(0, -10, 0), grupo=g)
    else:
        p.en_cara("frente", fy, pu, 0.15, 0.46, 0.85, 0.025, "puerta", g)
        if fino:
            p.en_cara("frente", fy, pu, 0.15, 0.56, 0.92, 0.012, "marco", g)
            p.bola("metal", (pu + 0.15, fy - 0.06), 0.03, 0.6, grupo=g, sub=1)
            p.en_cara("frente", fy, pu, 1.05, 0.7, 0.05, 0.18, techo, g)   # alerito
    if fino:
        p.caja("concreto", (pu, fy - 0.17), (0.6, 0.28, 0.12), grupo=g)
    # ventanas
    filas = [0.55 + k * alto_piso for k in range(pisos)]
    for k, z in enumerate(filas):
        for u in ((w * 0.2,) if k == 0 else (-w * 0.22, w * 0.22)):
            if abandonada:
                p.ventana("frente", fy, u, z, 0.42, 0.38, g, tablas=True)
            else:
                p.ventana("frente", fy, u, z, 0.42, 0.38, g, postigos="techo_azul" if techo == "techo_terracota"
                          else "techo_terracota", jardinera=(k == 0))
        for u in (-d * 0.2, d * 0.2) if fino else (0,):
            if abandonada:
                p.ventana("derecha", w / 2, u, z, 0.38, 0.38, g, tablas=(u <= 0),
                          vidrio_mat="paleta", vidrio_color="vidrio_oscuro")
            else:
                p.ventana("derecha", w / 2, u, z, 0.38, 0.38, g)
    if balcon and not abandonada:
        zb = 0.15 + alto_piso
        p.caja("blanco", (w * 0.0, fy - 0.3), (1.1, 0.6, 0.08), z0=zb, grupo=g, bisel=0.015)
        if fino:
            for k in range(7):
                p.caja("blanco", (-0.5 + k * (1.0 / 6), fy - 0.57), (0.03, 0.03, 0.38), z0=zb + 0.08, grupo=g)
            p.caja("blanco", (0, fy - 0.57), (1.1, 0.05, 0.04), z0=zb + 0.46, grupo=g)
            p.ventana("frente", fy, 0, zb + 0.15, 0.36, 0.6, g)
    elif balcon and abandonada:
        p.caja("tablas", (0.1, fy - 0.3), (1.0, 0.6, 0.07), z0=0.15 + alto_piso - 0.2, rot=(0, 14, 0), grupo=g)
    # Tinaco (tanque de la casa) sobre el techo: cada casa guarda y gasta agua
    tx, ty = w * 0.28, d * 0.18
    if not abandonada:
        p.caja("metal_oscuro", (tx, ty), (0.48, 0.48, 0.12), z0=h + 0.38, grupo=g)
        p.cilindro("tinaco", (tx, ty), 0.22, 0.45, z0=h + 0.5, lados=10 if fino else 6, grupo=g)
        p.cilindro("tinaco", (tx, ty), 0.22, 0.08, z0=h + 0.95, lados=10 if fino else 6,
                   radio_arriba=0.1, grupo=g)
        if fino:  # tubo naranja: el agua que la casa usa sale del tanque de la isla
            p.tuberia("salida", [(w / 2 + 0.05, -d * 0.35, 0.15), (w / 2 + 0.05, -d * 0.35, 0.5)],
                      0.035, lados=6, grupo=g)
            p.cilindro("metal", (w / 2 + 0.1, -d * 0.35), 0.06, 0.04, z0=0.5, lados=6, grupo=g)
    else:  # tinaco volcado en el suelo
        p.cilindro("tinaco", (w / 2 + 0.35, d * 0.2), 0.22, 0.45, z0=0.0, lados=10 if fino else 6,
                   rot=(90, 0, 25), grupo=g)
    if fino and abandonada:
        # grietas, maleza seca y escombros
        p.en_cara("frente", fy, w * 0.3, 0.9, 0.03, 0.5, 0.012, "grieta", g)
        p.en_cara("derecha", w / 2, -0.1, 0.3, 0.03, 0.6, 0.012, "grieta", g)
        for (x, y) in ((-w / 2 - 0.2, -d / 2 - 0.25), (w / 2 + 0.25, -d / 2 - 0.3), (0.3, -d / 2 - 0.45)):
            _maleza(p, g, x, y)
        p.caja("techo_roto", (-0.6, -d / 2 - 0.5), (0.4, 0.25, 0.06), rot=(0, 0, 25), grupo=g)
        p.caja("tablas", (0.6, -d / 2 - 0.55), (0.6, 0.08, 0.05), rot=(0, 0, -15), grupo=g)
    elif fino:
        # matera y buzón
        p.cilindro("techo_terracota", (w / 2 - 0.15, fy - 0.25), 0.11, 0.18, lados=8, radio_arriba=0.13, grupo=g)
        p.bola("hoja_clara", (w / 2 - 0.15, fy - 0.25), 0.13, 0.28, grupo=g, sub=1)


def casa_a(p):
    """Casa pequeña. 2,2 × 2,2 × 2,2 m. Estados: habitada, abandonada."""
    _casa(p, "habitada", 1.8, 1.7, 1, "fachada_crema", "techo_terracota", False)
    _casa(p, "abandonada", 1.8, 1.7, 1, "fachada_sucia", "techo_roto", True)


def casa_b(p):
    """Casa de dos pisos. 2,6 × 3,2 × 2,4 m. Estados: habitada, abandonada."""
    _casa(p, "habitada", 2.2, 1.9, 2, "fachada_durazno", "techo_azul", False, balcon=True)
    _casa(p, "abandonada", 2.2, 1.9, 2, "fachada_sucia", "techo_roto", True, balcon=True)


def _palmera(p, g, x, y, alto=2.2, inclina=8):
    fino = p.fino
    pts = [(x, y, 0)]
    for k in range(1, 4 if fino else 2):
        t = k / (3 if fino else 1)
        pts.append((x + math.sin(math.radians(inclina)) * alto * t * t, y, alto * t))
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        p.tubo("tronco_palma", a, b, 0.09 - 0.015 * i, lados=6, grupo=g)
    top = pts[-1]
    for k in range(6 if fino else 4):
        gz = k * (360 / (6 if fino else 4))
        p.caja("palma", (top[0] + 0.35 * math.cos(math.radians(gz)), top[1] + 0.35 * math.sin(math.radians(gz))),
               (0.8, 0.22, 0.03), z0=top[2] - 0.12, rot=(0, 22, gz), grupo=g)
    if fino:
        p.bola("tronco", (top[0], top[1]), 0.09, top[2] - 0.05, grupo=g, sub=1)


def hotel(p):
    """Hotel de playa: el gran consumidor de agua. Estados: obra, abierto, sin_agua.
    La piscina se llena por un tubo NARANJA: es una salida del tanque de la isla."""
    fino = p.fino
    w, d, pisos = 3.2, 1.8, 4
    yb = 0.6
    alto_p = 0.9
    h = pisos * alto_p
    fy = yb - d / 2

    def terraza(g, seca=False):
        p.caja("arena" if seca else "concreto", (0, -0.9), (w + 0.2, 1.3, 0.08), grupo=g)
        # piscina hundida: borde + fondo + (agua)
        px, py, pw, pd = -0.35, -0.95, 1.9, 0.85
        borde = "concreto" if not seca else "concreto_oscuro"
        for (cx, cy, sw, sd) in ((px, py - pd / 2 - 0.06, pw + 0.24, 0.12), (px, py + pd / 2 + 0.06, pw + 0.24, 0.12),
                                 (px - pw / 2 - 0.06, py, 0.12, pd), (px + pw / 2 + 0.06, py, 0.12, pd)):
            p.caja(borde, (cx, cy), (sw, sd, 0.2), grupo=g, bisel=0.015)
        p.caja("vidrio_azul" if not seca else "tierra_seca", (px, py), (pw, pd, 0.04), z0=0.02, grupo=g)
        return px, py, pw, pd

    def cuerpo(g, fachada, luces):
        p.caja(fachada, (0, yb), (w, d, h), grupo=g, bisel=0.04)
        p.caja("blanco", (0, yb), (w + 0.14, d + 0.14, 0.16), z0=h, grupo=g, bisel=0.02)
        if fino:
            for k in range(1, pisos):
                p.caja("blanco", (0, yb), (w + 0.06, d + 0.06, 0.07), z0=k * alto_p - 0.035, grupo=g)
        # vestíbulo de vidrio y toldo
        p.en_cara("frente", fy, 0, 0.0, 1.4, 0.75, 0.02, None if luces else "vidrio_oscuro", g,
                  mat="emisivo" if luces else "paleta")
        if fino:
            for u in (-0.7, -0.23, 0.23, 0.7):
                p.en_cara("frente", fy, u, 0.0, 0.05, 0.75, 0.035, "marco", g)
        p.en_cara("frente", fy, 0, 0.78, 1.7, 0.06, 0.35, "toldo_rojo" if luces else "fachada_sucia", g)
        # pisos con balcones
        for k in range(1, pisos):
            z = k * alto_p + 0.2
            for u in (-w * 0.3, 0, w * 0.3):
                p.en_cara("frente", fy, u, z, 0.75, 0.48, 0.02, None if luces else "vidrio_oscuro", g,
                          mat="emisivo" if luces else "paleta")
            if fino:
                p.caja("blanco", (0, fy - 0.22), (w - 0.1, 0.42, 0.06), z0=z - 0.2, grupo=g)
                p.caja("vidrio_azul", (0, fy - 0.42), (w - 0.1, 0.03, 0.3), z0=z - 0.14, grupo=g)
                for u in (-w * 0.15, w * 0.15):
                    p.caja("blanco", (u, fy - 0.22), (0.04, 0.44, 0.34), z0=z - 0.14, grupo=g)
            for v in (yb - 0.45, yb + 0.45) if fino else (yb,):
                p.en_cara("derecha", w / 2, v, z, 0.55, 0.45, 0.02, None if luces else "vidrio_oscuro", g,
                          mat="emisivo" if luces else "paleta")
        # azotea: tanques de agua, máquinas y letrero
        p.caja(fachada, (0.7, yb + 0.25), (1.1, 0.8, 0.5), z0=h + 0.16, grupo=g, bisel=0.02)
        for x in (-1.0, -0.4):
            p.cilindro("tinaco" if luces else "metal_oscuro", (x, yb + 0.4), 0.22, 0.5, z0=h + 0.16,
                       lados=10 if fino else 6, grupo=g)
        if fino:
            p.caja("metal", (-0.7, yb - 0.45), (0.5, 0.35, 0.25), z0=h + 0.16, grupo=g, bisel=0.02)
            for x in (-0.9, 0.9):
                p.caja("metal_oscuro", (x, fy + 0.05), (0.05, 0.05, 0.5), z0=h + 0.16, grupo=g)
            p.caja("toldo_rojo" if luces else "fachada_sucia", (0, fy + 0.05), (2.0, 0.08, 0.38),
                   z0=h + 0.6, grupo=g, mat="paleta", bisel=0.015)
            for k in range(5):
                p.caja("blanco" if luces else "negro", (-0.7 + k * 0.35, fy - 0.0), (0.2, 0.03, 0.22),
                       z0=h + 0.68, grupo=g, mat="emisivo" if luces else "paleta")

    # ---- abierto ----
    g = "abierto"
    cuerpo(g, "fachada_amarilla", True)
    px, py, pw, pd = terraza(g)
    p.caja(None, (px, py), (pw, pd, 0.06), z0=0.1, grupo=g, mat="agua")
    # Tubo naranja que llena la piscina: salida del tanque de la isla
    p.tuberia("salida", [(-w / 2 - 0.15, py + 0.2, 0.12), (px - pw / 2 - 0.06, py + 0.2, 0.12)], 0.06,
              lados=8, grupo=g)
    p.flecha("salida", (-w / 2 - 0.02, py + 0.2, 0.18), (1, 0, 0), largo=0.28, ancho=0.22, grupo=g)
    if fino:
        p.tuberia("metal", [(px + pw / 2 - 0.2, py - pd / 2 + 0.02, 0.1), (px + pw / 2 - 0.2, py - pd / 2 - 0.08, 0.45)],
                  0.02, lados=4, grupo=g)
        for (x, y, c) in ((1.05, -0.55, "toldo_rojo"), (1.25, -1.25, "toldo_amarillo")):
            p.cilindro("blanco", (x, y), 0.025, 0.9, z0=0.08, lados=4, grupo=g)
            p.cilindro(c, (x, y), 0.42, 0.2, z0=0.9, lados=8, radio_arriba=0.0, grupo=g)
            p.caja("blanco", (x - 0.35, y + 0.05), (0.25, 0.6, 0.06), z0=0.18, grupo=g)
            p.caja("blanco", (x - 0.35, y + 0.3), (0.25, 0.18, 0.06), z0=0.24, rot=(35, 0, 0), grupo=g)
            for sx in (-0.1, 0.1):
                p.caja("metal", (x - 0.35 + sx, y + 0.05), (0.03, 0.55, 0.1), z0=0.08, grupo=g)
        _palmera(p, g, -1.65, -1.45, alto=2.0, inclina=10)
    else:
        p.cilindro("toldo_rojo", (1.1, -0.9), 0.4, 0.9, z0=0.08, lados=6, radio_arriba=0.0, grupo=g)

    # ---- sin_agua: piscina vacía y agrietada, sombrillas cerradas, letrero apagado ----
    g = "sin_agua"
    cuerpo(g, "fachada_amarilla", False)
    px, py, pw, pd = terraza(g, seca=True)
    p.tuberia("salida", [(-w / 2 - 0.15, py + 0.2, 0.12), (px - pw / 2 - 0.06, py + 0.2, 0.12)], 0.06,
              lados=8, grupo=g)
    for (x, y, c) in ((1.05, -0.55, "toldo_rojo"), (1.25, -1.25, "toldo_amarillo")):
        p.cilindro(c, (x, y), 0.07, 1.0, z0=0.08, lados=6, radio_arriba=0.02, grupo=g)
    if fino:
        for (x, y, r, lg) in ((-0.8, -1.05, 30, 0.7), (-0.1, -0.85, -40, 0.6), (0.3, -1.15, 70, 0.4)):
            p.caja("grieta", (x, y), (lg, 0.025, 0.012), z0=0.06, rot=(0, 0, r), grupo=g)
        for (x, y) in ((-0.9, -0.8), (0.2, -1.2), (-0.4, -1.0)):
            p.caja("hoja_muerta", (x, y), (0.12, 0.08, 0.02), z0=0.06, rot=(0, 0, x * 90), grupo=g)
        # tumbonas apiladas y cinta de "cerrado" en la puerta
        for k in range(3):
            p.caja("blanco", (1.2, -0.2), (0.25, 0.6, 0.05), z0=0.08 + k * 0.07, rot=(0, 0, 90), grupo=g)
        for (u, z, r) in ((0, 0.3, 12), (0, 0.45, -12)):
            p.caja("toldo_rojo", (u, fy - 0.08), (1.5, 0.03, 0.06), z0=z, rot=(0, r, 0), grupo=g)
        _palmera(p, g, -1.65, -1.45, alto=1.8, inclina=25)

    # ---- obra ----
    g = "obra"
    p.caja("cemento_fresco", (0, yb), (w, d, 0.1), grupo=g)
    for k in range(1, 3):
        p.caja("concreto", (0, yb), (w + 0.1, d + 0.1, 0.12), z0=k * alto_p, grupo=g)
    for x in (-w / 2, 0, w / 2):
        for y in (yb - d / 2, yb + d / 2):
            p.caja("concreto", (x, y), (0.16, 0.16, 2 * alto_p + 0.8), grupo=g, bisel=0.015)
            if fino:
                for sx in (-0.04, 0.04):
                    p.caja("metal_oscuro", (x + sx, y), (0.025, 0.025, 0.45), z0=2 * alto_p + 0.8, grupo=g)
    p.caja("concreto", (-0.6, yb + d / 2 - 0.05), (1.8, 0.12, alto_p), z0=0.1, grupo=g)
    for x in (-w / 2 - 0.25, w / 2 + 0.25):
        p.caja("andamio", (x, fy - 0.25), (0.07, 0.07, 3.0), grupo=g)
    for z in (0.95, 1.85, 2.75):
        p.caja("andamio", (0, fy - 0.25), (w + 0.6, 0.07, 0.07), z0=z, grupo=g)
        if fino:
            p.caja("tablas", (0, fy - 0.25), (w + 0.5, 0.3, 0.04), z0=z + 0.07, grupo=g)
    p.caja("tierra", (-0.35, -0.95), (2.1, 1.0, 0.04), grupo=g)
    if fino:
        p.cilindro("tierra", (0.9, -1.1), 0.4, 0.35, lados=8, radio_arriba=0.05, grupo=g)
        for k in range(4):
            p.caja("blanco", (1.2 + (k % 2) * 0.32, -0.4), (0.28, 0.2, 0.12), z0=(k // 2) * 0.12, grupo=g)
        _obra_grua(p, g, -1.4, 1.25, 4.2, 3.2, giro=-20)
    _conos(p, g, ((-1.5, -1.4), (1.5, -1.4)) if fino else ((1.5, -1.4),))


def campo_cultivo(p):
    """Campo de cultivo: la salida de agua más grande del modelo (riego).
    Estados: verde, seco, abandonado. La tubería naranja de riego es común."""
    fino = p.fino
    # Cerca común con portón al frente
    n = 6 if fino else 5
    for i in range(n):
        t = -1.95 + i * 3.9 / (n - 1)
        for (x, y) in ((t, 1.95), (-1.95, t), (1.95, t)) + (((t, -1.95),) if abs(t) > 0.5 else ()):
            p.caja("madera", (x, y), (0.1, 0.1, 0.55), bisel=0.015)
            if fino:
                p.cilindro("madera", (x, y), 0.06, 0.06, z0=0.55, lados=4, radio_arriba=0.0, rot=(0, 0, 45))
    for z in ((0.22, 0.42) if fino else (0.35,)):
        p.caja("madera_clara", (0, 1.95), (3.9, 0.05, 0.07), z0=z)
        p.caja("madera_clara", (-1.95, 0), (0.05, 3.9, 0.07), z0=z)
        p.caja("madera_clara", (1.95, 0), (0.05, 3.9, 0.07), z0=z)
        for s in (-1, 1):
            p.caja("madera_clara", (s * 1.25, -1.95), (1.4, 0.05, 0.07), z0=z)
    # Tubería de riego (NARANJA = salida del tanque) por el lado izquierdo, con aspersores
    p.tuberia("salida", [(-2.3, -1.6, 0.12), (-1.75, -1.6, 0.12), (-1.75, 1.6, 0.12)], 0.07,
              lados=8 if fino else 6)
    p.flecha("salida", (-2.05, -1.6, 0.19), (1, 0, 0), largo=0.3, ancho=0.24)
    p.flecha("salida", (-1.75, -0.4, 0.19), (0, 1, 0), largo=0.34, ancho=0.24)
    for y in (-1.0, 0.2, 1.3) if fino else (0.2,):
        p.cilindro("metal", (-1.75, y), 0.025, 0.45, z0=0.12, lados=4)
        p.cilindro("salida", (-1.75, y), 0.06, 0.06, z0=0.57, lados=6)

    filas = [-1.35, -0.68, 0.0, 0.68, 1.35]
    plantas = [-1.2, -0.6, 0.0, 0.6, 1.2] if fino else [-1.0, 0.0, 1.0]

    g = "verde"
    p.caja("tierra", (0, 0), (3.8, 3.8, 0.1), grupo=g)
    for y in filas:
        p.caja("barro", (0.15, y), (3.3, 0.32, 0.08), z0=0.1, grupo=g, bisel=0.02)
        if fino:  # canal de riego con agua entre surcos
            p.caja(None, (0.15, y + 0.34), (3.3, 0.06, 0.02), z0=0.1, grupo=g, mat="agua")
        for x in plantas:
            x2 = x + 0.15
            p.cilindro("cultivo", (x2, y), 0.05, 0.55, z0=0.18, lados=4, radio_arriba=0.02, grupo=g)
            for k, gz in enumerate((30, 150, 270) if fino else ()):
                p.caja("hoja_clara" if k % 2 else "cultivo", (x2, y), (0.36, 0.08, 0.02), z0=0.32 + k * 0.08,
                       rot=(0, -28, gz), grupo=g)
            if fino:
                p.caja("espiga", (x2 + 0.03, y), (0.07, 0.07, 0.18), z0=0.55, grupo=g)

    g = "seco"
    p.caja("tierra_seca", (0, 0), (3.8, 3.8, 0.1), grupo=g)
    if fino:  # suelo agrietado
        for k, (x, y, r, lg) in enumerate(((-0.8, -0.9, 20, 1.2), (0.6, 0.3, -35, 1.4), (1.0, -1.2, 70, 0.8),
                                           (-0.5, 1.1, -10, 1.1), (0.0, -0.2, 85, 0.9), (-1.2, 0.2, 50, 0.7))):
            p.caja("grieta", (x, y), (lg, 0.03, 0.012), z0=0.1, rot=(0, 0, r), grupo=g)
    for j, y in enumerate(filas):
        p.caja("tierra_seca", (0.15, y), (3.3, 0.3, 0.06), z0=0.1, grupo=g)
        for i, x in enumerate(plantas):
            inclina = 50 if (i + j) % 2 else -45
            p.cilindro("cultivo_seco", (x + 0.15, y), 0.045, 0.42, z0=0.13, lados=4, radio_arriba=0.01,
                       rot=(inclina, 0, 20 * i), grupo=g)
            if fino:
                p.caja("hoja_muerta", (x + 0.15, y + 0.12), (0.28, 0.07, 0.015), z0=0.16, rot=(0, 0, 40 * j), grupo=g)

    g = "abandonado"
    p.caja("tierra_seca", (0, 0), (3.8, 3.8, 0.1), grupo=g)
    hierbas = ((-1.2, -1.1), (0.4, -0.6), (1.3, 0.9), (-0.5, 1.2), (0.9, -1.4), (-1.4, 0.4), (0.1, 0.5),
               (1.4, -0.3), (-0.9, -0.2)) if fino else ((-1.2, -1.1), (0.4, -0.6), (1.3, 0.9))
    for k, (x, y) in enumerate(hierbas):
        _maleza(p, g, x, y, "pasto_seco" if k % 2 else "hoja_seca", alto=0.4)
    p.bola("roca", (1.2, -0.2), 0.22, 0.14, esc=(1.2, 1, 0.6), grupo=g, sub=1)
    p.bola("roca", (-0.9, -0.6), 0.16, 0.12, esc=(1, 1.2, 0.6), grupo=g, sub=1)
    # tabla de la cerca caída
    p.caja("madera_clara", (1.6, 1.0), (0.06, 1.2, 0.07), z0=0.1, rot=(0, 0, 18), grupo=g)
    if fino:  # espantapájaros inclinado
        p.caja("madera", (0.2, 0.9), (0.06, 0.06, 1.2), z0=0.1, rot=(0, 12, 0), grupo=g)
        p.caja("madera", (0.3, 0.9), (0.7, 0.05, 0.05), z0=0.9, rot=(0, 12, 0), grupo=g)
        p.caja("techo_roto", (0.31, 0.9), (0.3, 0.16, 0.35), z0=0.75, rot=(0, 12, 0), grupo=g)
        p.bola("espiga", (0.36, 0.9), 0.12, 1.25, grupo=g, sub=1)
        p.cilindro("hoja_seca", (0.37, 0.9), 0.2, 0.15, z0=1.33, lados=8, radio_arriba=0.05, grupo=g)


# (archivo, función, máximo LOD0 por copia, máximo LOD1 por copia)
# El presupuesto es por COPIA VISIBLE (lo común + un estado), que es lo que
# dibuja Three.js. Árboles y casas van en cientos o miles de copias.
PIEZAS = [
    ("tanque_isla", tanque_isla, 5000, 1500),
    ("arbol_bosque_a", arbol_bosque_a, 250, 90),
    ("arbol_bosque_b", arbol_bosque_b, 250, 90),
    ("tocon", tocon, 200, 60),
    ("planta_desal", planta_desal, 4000, 1000),
    ("casa_a", casa_a, 1000, 300),
    ("casa_b", casa_b, 1500, 450),
    ("hotel", hotel, 4000, 1000),
    ("campo_cultivo", campo_cultivo, 3500, 800),
]


# ---------------------------------------------------------------------------
# Escena, exportación y reporte
# ---------------------------------------------------------------------------

def log(texto):
    print("[futuria] " + texto.encode("ascii", "replace").decode("ascii"), flush=True)


def limpiar_escena():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def exportar(ruta_glb):
    kw = dict(filepath=ruta_glb, export_format="GLB", use_selection=False,
              export_yup=True, export_apply=True, export_extras=True,
              export_texcoords=True, export_normals=True, export_materials="EXPORT",
              export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=ruta_glb, export_format="GLB",
                                  export_yup=True, export_extras=True)


def guardar_blend(ruta):
    try:
        bpy.ops.wm.save_as_mainfile(filepath=ruta, copy=True)
    except Exception:
        bpy.data.libraries.write(ruta, {bpy.context.scene}, fake_user=True)


def _carpeta_del_script():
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
    return os.path.join(base, "isla01_modelos_detallados")


def construir_pieza(nombre, funcion, mats, lod):
    limpiar_escena()
    p = Pieza(nombre, mats, lod)
    funcion(p)
    col = bpy.context.scene.collection
    for ob in p.extra:
        col.objects.link(ob)
    raiz = p.construir(col)
    return p, raiz


def main():
    import traceback

    log(f"Blender {bpy.app.version_string} | modo {'sin ventana' if bpy.app.background else 'con ventana'}")
    salida = carpeta_salida()
    for sub in ("glb", os.path.join("glb", "lod1"), "blend"):
        os.makedirs(os.path.join(salida, sub), exist_ok=True)
    log(f"Carpeta de salida: {salida}")

    limpiar_escena()
    img = crear_paleta(salida)
    mats = crear_materiales(img)
    log("Paleta y materiales listos")

    lineas = ["FUTURIA · Isla 01 · Modelos detallados (LOD0) y ligeros (LOD1)", "",
              "Triángulos por COPIA VISIBLE = lo común + el estado más pesado (lo que dibuja el juego).",
              "", f"{'pieza':<16}{'LOD0':>8}{'máx':>7}{'LOD1':>8}{'máx':>7}{'archivo LOD0':>14}  estados",
              "-" * 86]
    fallas = []
    for n, (nombre, construir, max0, max1) in enumerate(PIEZAS, start=1):
        try:
            log(f"({n}/{len(PIEZAS)}) {nombre}: detallado...")
            p0, _ = construir_pieza(nombre, construir, mats, 0)
            exportar(os.path.join(salida, "glb", f"{nombre}.glb"))
            guardar_blend(os.path.join(salida, "blend", f"{nombre}.blend"))
            total0 = p0.tri_base + sum(p0.tri_estado.values())
            c0 = p0.tri_por_copia()

            log(f"({n}/{len(PIEZAS)}) {nombre}: ligero (LOD1)...")
            p1, _ = construir_pieza(nombre, construir, mats, 1)
            exportar(os.path.join(salida, "glb", "lod1", f"{nombre}.glb"))
            c1 = p1.tri_por_copia()

            ok = "ok" if c0 <= max0 and c1 <= max1 else "SE PASA"
            kb = os.path.getsize(os.path.join(salida, "glb", f"{nombre}.glb")) / 1024
            estados = ", ".join(p0.orden) or "(uno solo)"
            lineas.append(f"{nombre:<16}{c0:>8}{max0:>7}{c1:>8}{max1:>7}{kb:>11.0f} KB  {estados}  [{ok}]"
                          f"  (todos los estados: {total0})")
            log(f"({n}/{len(PIEZAS)}) {nombre}: listo, {c0} / {c1} triangulos por copia ({ok})")
        except Exception as e:
            fallas.append(nombre)
            lineas.append(f"{nombre:<16}ERROR  {e}")
            log(f"({n}/{len(PIEZAS)}) {nombre}: ERROR {e}")
            traceback.print_exc()

    lineas += ["", "Idioma de color: TURQUESA = agua que entra al tanque; NARANJA = agua que sale hacia un uso;",
               "flechas = hacia dónde va el agua. Regla del tanque: rojo 0-25 %, amarillo 25-50 %, verde 50-100 %.",
               "", f"Archivos en: {salida}"]
    if fallas:
        lineas.append("Piezas con error: " + ", ".join(fallas))
    with open(os.path.join(salida, "reporte.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lineas) + "\n")
    log(f"Terminado: {len(PIEZAS) - len(fallas)} de {len(PIEZAS)} piezas. Reporte en reporte.txt")


if __name__ == "__main__":
    main()
