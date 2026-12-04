// Relieve de la Isla 01: función de altura, malla con colores por vértice
// y puntos de interés (pueblo, lago, playa). Todo procedural por ahora; el
// artista y el modelador podrán reemplazar piezas por modelos glTF.

import * as THREE from 'three';
import { fbm, lerp, smoothstep } from './noise';

export const SIZE = 124; // lado del diorama
export const HALF = SIZE / 2;
export const SEA_FLOOR = -6;

export const TOWN = new THREE.Vector2(16, 20);
export const TOWN_R = 19;
export const LAKE = new THREE.Vector2(-3, -5);
export const LAKE_R = 7;
export const LAKE_BOTTOM = 2.6;
export const LAKE_FULL = 4.6;
export const FARM = new THREE.Vector2(-14, 20);
/** Cuadras del pueblo: las calles pasan por TOWN + k * BLOCK + STREET_OFFSET. */
export const BLOCK = 4.4;
export const STREET_OFFSET = 2.55;
export const PLAZA_R = 5.2;

function islandRadius(angle: number): number {
  return 47 + 6 * (fbm(Math.cos(angle) * 1.5 + 3, Math.sin(angle) * 1.5 + 3, 3, 7) - 0.5) * 2;
}

/** Altura del terreno en (x, z). El nivel del mar es y = 0. */
export function heightAt(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const ang = Math.atan2(z, x);
  const R = islandRadius(ang);
  const t = 1 - d / R; // >0 dentro de la isla
  const island = smoothstep(-0.15, 0.55, t);
  const hills = fbm(x * 0.045 + 10, z * 0.045 + 10, 5, 3);
  // Montaña al noroeste
  const peak = Math.exp(-((x + 20) ** 2 + (z + 20) ** 2) / 300) * 12;
  let h = lerp(SEA_FLOOR, 2.2 + hills * 7 + peak, island);

  // Planicie del pueblo, cerca de la costa sur-este
  const dt = Math.hypot(x - TOWN.x, z - TOWN.y);
  const flat = 1 - smoothstep(TOWN_R * 0.75, TOWN_R * 1.25, dt);
  if (h > 0) h = lerp(h, 1.4 + hills * 0.8, flat);

  // Campos de cultivo: suaves
  const df = Math.hypot(x - FARM.x, z - FARM.y);
  const farmFlat = 1 - smoothstep(7, 12, df);
  if (h > 0) h = lerp(h, 2.6 + hills * 0.6, farmFlat);

  // Cuenca del lago (embalse que refleja el acuífero)
  const dl = Math.hypot(x - LAKE.x, z - LAKE.y);
  // Pradera plana alrededor del lago y una cubeta poco profunda
  const meadow = 1 - smoothstep(LAKE_R * 1.3, LAKE_R * 2.6, dl);
  h = lerp(h, LAKE_FULL + 0.5 + hills * 0.6, meadow);
  const inLake = 1 - smoothstep(LAKE_R * 0.6, LAKE_R * 1.15, dl);
  h = lerp(h, LAKE_BOTTOM - 0.5, inLake);

  return h;
}

export function isTown(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x - TOWN.x, z - TOWN.y) < TOWN_R + margin;
}
export function isLake(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x - LAKE.x, z - LAKE.y) < LAKE_R * 1.45 + margin;
}
export function isFarm(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x - FARM.x, z - FARM.y) < 9 + margin;
}

export function slopeAt(x: number, z: number): number {
  const e = 0.6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

// Paleta (dirección de arte inicial; ver docs/estilo.md)
const C = {
  deep: new THREE.Color('#1d6f86'),
  shallow: new THREE.Color('#58c7c2'),
  sand: new THREE.Color('#ead9a6'),
  wetSand: new THREE.Color('#cbb67f'),
  grass: new THREE.Color('#6dbb4f'),
  grassDry: new THREE.Color('#c9b26a'),
  forestFloor: new THREE.Color('#3f8a3c'),
  forestDry: new THREE.Color('#8f8a4a'),
  rock: new THREE.Color('#8d8a83'),
  rockDark: new THREE.Color('#7d756a'),
  town: new THREE.Color('#d9cdb4'),
  street: new THREE.Color('#8e8b86'),
  plaza: new THREE.Color('#e6dccb'),
  mud: new THREE.Color('#7b6a4f'),
  mudDry: new THREE.Color('#b59d70'),
};

export class Terrain {
  mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private base: Float32Array; // datos por vértice: altura, pendiente, ruido
  private lastDry = -1;

  constructor() {
    const seg = 200;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    this.base = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      this.base[i * 3] = h;
      this.base[i * 3 + 1] = slopeAt(x, z);
      this.base[i * 3 + 2] = fbm(x * 0.2, z * 0.2, 2, 11);
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    this.geo = geo;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.paint(0, 0.5);
  }

  /** Repinta según la sequedad (0 verde, 1 seco) y el nivel del lago (0 a 1). */
  paint(dry: number, lake: number) {
    const key = Math.round(dry * 40) * 100 + Math.round(lake * 40);
    if (key === this.lastDry) return;
    this.lastDry = key;
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const col = this.geo.attributes.color as THREE.BufferAttribute;
    const c = new THREE.Color();
    const tmp = new THREE.Color();
    const lakeLevel = lerp(LAKE_BOTTOM, LAKE_FULL, lake);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.base[i * 3];
      const slope = this.base[i * 3 + 1];
      const n = this.base[i * 3 + 2];
      if (h < -1.5) c.copy(C.deep).lerp(C.shallow, smoothstep(SEA_FLOOR, -1.5, h));
      else if (h < 0.15) c.copy(C.wetSand);
      else if (h < 1.0 + n * 0.6 && !isTown(x, z)) c.copy(C.sand);
      else {
        // Pasto o suelo de bosque
        const forestish = smoothstep(0.35, 0.6, n) * smoothstep(2.5, 5, h);
        c.copy(C.grass).lerp(C.grassDry, dry * 0.85);
        tmp.copy(C.forestFloor).lerp(C.forestDry, dry * 0.7);
        c.lerp(tmp, forestish);
        if (slope > 0.9 || h > 13) c.lerp(n > 0.5 ? C.rock : C.rockDark, Math.min(1, smoothstep(0.9, 1.5, slope) * 0.85 + smoothstep(13, 16, h) * 0.8));
        if (isTown(x, z, -3)) {
          const gx = (((x - TOWN.x - STREET_OFFSET) / BLOCK) % 1 + 1.5) % 1 - 0.5;
          const gz = (((z - TOWN.y - STREET_OFFSET) / BLOCK) % 1 + 1.5) % 1 - 0.5;
          const street = Math.abs(gx) < 0.12 || Math.abs(gz) < 0.12;
          const plaza = Math.hypot(x - TOWN.x, z - TOWN.y) < PLAZA_R;
          c.copy(plaza ? C.plaza : street ? C.street : C.town);
        }
        // Orilla y fondo del lago: barro que aparece cuando el lago baja
        if (isLake(x, z)) {
          const exposed = h > lakeLevel - 0.2 && h < LAKE_FULL + 0.1;
          if (exposed || h < lakeLevel) c.copy(C.mud).lerp(C.mudDry, dry * 0.8 + (1 - lake) * 0.3);
        }
      }
      // Variación sutil
      c.offsetHSL(0, 0, (n - 0.5) * 0.06);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }
}

/**
 * Lugar del tanque de agua de la isla: terreno plano entre el lago y el
 * pueblo, a la vista de la cámara. Es la pieza que explica la lección.
 */
export const TANK = (() => {
  const dir = new THREE.Vector2(TOWN.x - LAKE.x, TOWN.y - LAKE.y).normalize();
  for (let d = LAKE_R * 1.6; d < LAKE_R * 3.2; d += 0.5) {
    const x = LAKE.x + dir.x * d;
    const z = LAKE.y + dir.y * d;
    if (!isTown(x, z, 5) && slopeAt(x, z) < 0.8 && heightAt(x, z) > 1) return new THREE.Vector2(x, z);
  }
  return new THREE.Vector2(LAKE.x + 12, LAKE.y + 6);
})();

export function isTank(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x - TANK.x, z - TANK.y) < 4.5 + margin;
}
