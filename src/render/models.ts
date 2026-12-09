// Modelos 3D del equipo de arte (glTF binario). Cada archivo sigue la ficha
// "Isla 01 · Modelos 3D para el diseñador": origen en la base, Y arriba,
// estados como grupos `estado_<nombre>` y materiales `paleta`, `emisivo`,
// `agua` y `vidrio`. Aquí se cargan una vez y se reparten de dos maneras:
//  - `cloneModel` para piezas que hay pocas (hotel, planta, campos, tanque);
//  - `Kit` para piezas que se repiten cientos de veces (árboles, casas),
//    que se dibujan con InstancedMesh, un grupo de instancias por estado.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import arbolA from '../assets/modelos/arbol_bosque_a.glb?url';
import arbolB from '../assets/modelos/arbol_bosque_b.glb?url';
import campo from '../assets/modelos/campo_cultivo.glb?url';
import casaA from '../assets/modelos/casa_a.glb?url';
import casaB from '../assets/modelos/casa_b.glb?url';
import hotel from '../assets/modelos/hotel.glb?url';
import planta from '../assets/modelos/planta_desal.glb?url';
import tanque from '../assets/modelos/tanque_isla.glb?url';
import tocon from '../assets/modelos/tocon.glb?url';
// Versiones ligeras (LOD1) de las piezas que se repiten cientos o miles de veces.
import arbolA1 from '../assets/modelos/lod1/arbol_bosque_a.glb?url';
import arbolB1 from '../assets/modelos/lod1/arbol_bosque_b.glb?url';
import casaA1 from '../assets/modelos/lod1/casa_a.glb?url';
import casaB1 from '../assets/modelos/lod1/casa_b.glb?url';
import tocon1 from '../assets/modelos/lod1/tocon.glb?url';

const URLS = {
  arbol_bosque_a: arbolA,
  arbol_bosque_b: arbolB,
  campo_cultivo: campo,
  casa_a: casaA,
  casa_b: casaB,
  hotel,
  planta_desal: planta,
  tanque_isla: tanque,
  tocon,
} as const;

export type ModelName = keyof typeof URLS;

const URLS_LOD1: Partial<Record<ModelName, string>> = {
  arbol_bosque_a: arbolA1,
  arbol_bosque_b: arbolB1,
  casa_a: casaA1,
  casa_b: casaB1,
  tocon: tocon1,
};

const cache = new Map<ModelName, THREE.Object3D>();
const cacheLod1 = new Map<ModelName, THREE.Object3D>();

function prepareMaterial(m: THREE.Material) {
  const std = m as THREE.MeshStandardMaterial;
  if (std.map) {
    // La paleta son cuadros de color plano: sin mezclar cuadros vecinos.
    std.map.magFilter = THREE.NearestFilter;
    std.map.minFilter = THREE.NearestFilter;
    std.map.generateMipmaps = false;
    std.map.needsUpdate = true;
  }
  if (m.name === 'vidrio') {
    m.transparent = true;
    m.opacity = Math.min(m.opacity, 0.32);
    m.depthWrite = false;
  }
  if (m.name === 'agua') {
    std.roughness = 0.12;
    std.metalness = 0.05;
  }
}

/**
 * Bytes del .glb. En la vista previa de un solo archivo los modelos van dentro
 * del HTML como `data:` y el visor de artifacts no deja hacer fetch() de esas
 * direcciones, así que se decodifican aquí mismo.
 */
async function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar ${url}: ${res.status}`);
  return res.arrayBuffer();
}

/** Carga todos los modelos. Se llama una vez antes de armar la escena. */
export async function loadModels(): Promise<void> {
  const loader = new GLTFLoader();
  const load = async (url: string) => {
    const root = (await loader.parseAsync(await bytes(url), '')).scene;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) prepareMaterial(m);
    });
    root.updateMatrixWorld(true);
    return root;
  };
  await Promise.all([
    ...(Object.keys(URLS) as ModelName[]).map(async (name) => cache.set(name, await load(URLS[name]))),
    ...(Object.keys(URLS_LOD1) as ModelName[]).map(async (name) => cacheLod1.set(name, await load(URLS_LOD1[name]!))),
  ]);
}

function source(name: ModelName): THREE.Object3D {
  const root = cache.get(name);
  if (!root) throw new Error(`Modelo no cargado: ${name}`);
  return root;
}

/** Copia de un modelo (comparte geometría y materiales con el original). */
export function cloneModel(name: ModelName): THREE.Object3D {
  return source(name).clone(true);
}

/** Muestra solo el estado pedido (los grupos `estado_<nombre>`). */
export function setModelState(obj: THREE.Object3D, state: string) {
  obj.traverse((o) => {
    if (o.name.startsWith('estado_')) o.visible = o.name === `estado_${state}`;
  });
}

/** Material con ese nombre dentro de un modelo (por ejemplo `emisivo`). */
export function findMaterial(obj: THREE.Object3D, name: string): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!found && mesh.isMesh && (mesh.material as THREE.Material).name === name) found = mesh.material as THREE.MeshStandardMaterial;
  });
  return found;
}

function stateOf(o: THREE.Object3D): string | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (p.name.startsWith('estado_')) return p.name.slice('estado_'.length);
  }
  return null;
}

/**
 * Muchas copias de un mismo modelo con InstancedMesh. Las partes comunes
 * (fuera de los estados) se dibujan para todas las copias; las de cada estado,
 * solo para las copias que están en ese estado.
 *
 * Con `windowsByInstance`, el material `emisivo` se cambia por uno de color
 * por copia, para encender o apagar las ventanas de cada casa por separado.
 */
class KitPart {
  group = new THREE.Group();
  private base: THREE.InstancedMesh[] = [];
  private byState = new Map<string, THREE.InstancedMesh[]>();
  private windows = new Map<string, THREE.InstancedMesh[]>();
  private n = 0;
  private counts = new Map<string, number>();

  constructor(root: THREE.Object3D, capacity: number, opts: { windowsByInstance?: boolean } = {}) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const st = stateOf(mesh);
      const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      let mat = mesh.material as THREE.Material;
      const isWindow = !!opts.windowsByInstance && mat.name === 'emisivo';
      if (isWindow) mat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
      const im = new THREE.InstancedMesh(geo, mat, capacity);
      im.castShadow = !isWindow;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      if (isWindow) im.setColorAt(0, new THREE.Color('#ffffff'));
      this.group.add(im);
      if (st === null) this.base.push(im);
      else {
        push(this.byState, st, im);
        if (isWindow) push(this.windows, st, im);
      }
    });
  }

  reset() {
    this.n = 0;
    this.counts.clear();
  }

  /** Agrega una copia en ese estado. Devuelve su índice dentro del estado. */
  add(state: string, matrix: THREE.Matrix4): number {
    for (const im of this.base) im.setMatrixAt(this.n, matrix);
    this.n++;
    const k = this.counts.get(state) ?? 0;
    for (const im of this.byState.get(state) ?? []) im.setMatrixAt(k, matrix);
    this.counts.set(state, k + 1);
    return k;
  }

  /** Color de las ventanas de una copia (solo con `windowsByInstance`). */
  setWindowColor(state: string, index: number, color: THREE.Color) {
    for (const im of this.windows.get(state) ?? []) im.setColorAt(index, color);
  }

  commitWindows() {
    for (const list of this.windows.values()) for (const im of list) if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }

  commit() {
    for (const im of this.base) {
      im.count = this.n;
      im.instanceMatrix.needsUpdate = true;
    }
    for (const [st, list] of this.byState) {
      for (const im of list) {
        im.count = this.counts.get(st) ?? 0;
        im.instanceMatrix.needsUpdate = true;
      }
    }
    this.commitWindows();
  }
}

/**
 * Muchas copias de un mismo modelo, con dos niveles de detalle: el detallado
 * (LOD0) y el ligero (LOD1), si existe. Las dos versiones reciben las mismas
 * copias; `setDetail` decide cuál se dibuja (según el zoom de la cámara).
 */
export class Kit {
  group = new THREE.Group();
  private parts: KitPart[];
  private detail: KitPart;
  private light: KitPart | null;

  constructor(name: ModelName, capacity: number, opts: { windowsByInstance?: boolean } = {}) {
    this.detail = new KitPart(source(name), capacity, opts);
    const l1 = cacheLod1.get(name);
    this.light = l1 ? new KitPart(l1, capacity, opts) : null;
    this.parts = this.light ? [this.detail, this.light] : [this.detail];
    for (const p of this.parts) this.group.add(p.group);
    this.setDetail(true);
  }

  /** true: versión detallada; false: versión ligera (si la pieza la tiene). */
  setDetail(on: boolean) {
    this.detail.group.visible = on || !this.light;
    if (this.light) this.light.group.visible = !on;
  }

  reset() {
    for (const p of this.parts) p.reset();
  }

  add(state: string, matrix: THREE.Matrix4): number {
    let k = 0;
    for (const p of this.parts) k = p.add(state, matrix);
    return k;
  }

  setWindowColor(state: string, index: number, color: THREE.Color) {
    for (const p of this.parts) p.setWindowColor(state, index, color);
  }

  commitWindows() {
    for (const p of this.parts) p.commitWindows();
  }

  commit() {
    for (const p of this.parts) p.commit();
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
