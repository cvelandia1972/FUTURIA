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

const cache = new Map<ModelName, THREE.Object3D>();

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

/** Carga todos los modelos. Se llama una vez antes de armar la escena. */
export async function loadModels(): Promise<void> {
  const loader = new GLTFLoader();
  await Promise.all(
    (Object.keys(URLS) as ModelName[]).map(async (name) => {
      const gltf = await loader.loadAsync(URLS[name]);
      const root = gltf.scene;
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) prepareMaterial(m);
      });
      root.updateMatrixWorld(true);
      cache.set(name, root);
    }),
  );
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
export class Kit {
  group = new THREE.Group();
  private base: THREE.InstancedMesh[] = [];
  private byState = new Map<string, THREE.InstancedMesh[]>();
  private windows = new Map<string, THREE.InstancedMesh[]>();
  private n = 0;
  private counts = new Map<string, number>();

  constructor(name: ModelName, capacity: number, opts: { windowsByInstance?: boolean } = {}) {
    source(name).traverse((o) => {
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

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
