// Piezas del escenario que reaccionan a la simulación. Cada clase recibe
// valores de 0 a 1 (canales del estado visual) y decide qué mostrar.
// Las geometrías son provisionales: el kit final lo hará el modelador.

import * as THREE from 'three';
import { fbm, lerp, rng } from './noise';
import {
  FARM,
  HALF,
  LAKE,
  LAKE_BOTTOM,
  LAKE_FULL,
  LAKE_R,
  TOWN,
  TOWN_R,
  PLAZA_R,
  heightAt,
  isFarm,
  isLake,
  isTown,
  slopeAt,
} from './terrain';

const dummy = new THREE.Object3D();
const WIN_DAY = new THREE.Color('#24394a');
const WIN_LIT = new THREE.Color('#ffc45e');
const WIN_DARK = new THREE.Color('#141c24');
const tmpColor = new THREE.Color();

export function std(color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...extra });
}

export function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return o;
}

/* ------------------------------------------------------------------ Bosque */

interface TreeSpot {
  x: number;
  z: number;
  y: number;
  s: number;
  rot: number;
  kind: 0 | 1 | 2;
  color: THREE.Color;
}

export class Forest {
  group = new THREE.Group();
  private spots: TreeSpot[] = [];
  private foliage: THREE.InstancedMesh[] = [];
  private trunks: THREE.InstancedMesh;
  private stumps: THREE.InstancedMesh;
  private foliageMats: THREE.MeshStandardMaterial[] = [];
  private maxSeen = 0;
  private shown = -1;

  constructor() {
    const r = rng(42);
    // Posiciones candidatas ordenadas: las primeras en desaparecer son las
    // más cercanas al pueblo (así se ve cómo avanza la tala).
    for (let x = -HALF + 2; x < HALF - 2; x += 1.55) {
      for (let z = -HALF + 2; z < HALF - 2; z += 1.55) {
        const px = x + (r() - 0.5) * 1.3;
        const pz = z + (r() - 0.5) * 1.3;
        const y = heightAt(px, pz);
        if (y < 1.6 || y > 15) continue;
        if (isTown(px, pz, 2) || isLake(px, pz, 1) || isFarm(px, pz, 2)) continue;
        if (slopeAt(px, pz) > 1.6) continue;
        const dens = fbm(px * 0.06, pz * 0.06, 3, 5);
        if (dens < 0.36 && r() > 0.15) continue;
        const kind = (y > 8 ? (r() < 0.75 ? 0 : 1) : r() < 0.2 ? 2 : r() < 0.55 ? 1 : 0) as 0 | 1 | 2;
        const greens = ['#2f7d3a', '#3b8f3f', '#4f9e3a', '#2b6e3f', '#5aa845'];
        const color = new THREE.Color(kind === 2 ? '#5aa845' : greens[Math.floor(r() * 4)]).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.08);
        this.spots.push({ x: px, z: pz, y, s: 0.75 + r() * 0.6, rot: r() * Math.PI * 2, kind, color });
      }
    }
    const dist = (s: TreeSpot) => Math.hypot(s.x - TOWN.x, s.z - TOWN.y) + fbm(s.x * 0.15, s.z * 0.15, 2, 9) * 18;
    this.spots.sort((a, b) => dist(b) - dist(a)); // lejanos primero: se conservan más

    const n = this.spots.length;
    // 0 pino, 1 árbol redondo, 2 palma
    const pine = new THREE.ConeGeometry(1.0, 2.8, 7);
    pine.translate(0, 2.2, 0);
    const round = new THREE.IcosahedronGeometry(1.15, 0);
    round.translate(0, 1.9, 0);
    const palm = new THREE.ConeGeometry(1.4, 0.6, 6);
    palm.translate(0, 2.9, 0);
    [pine, round, palm].forEach((g) => {
      const mat = std('#ffffff', { flatShading: true, roughness: 0.9 });
      this.foliageMats.push(mat);
      const im = new THREE.InstancedMesh(g, mat, n);
      im.castShadow = true;
      im.receiveShadow = true;
      im.count = 0;
      this.foliage.push(im);
      this.group.add(im);
      im.setColorAt(0, tmpColor.set('#ffffff'));
    });
    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 1.6, 5);
    trunk.translate(0, 0.8, 0);
    this.trunks = new THREE.InstancedMesh(trunk, std('#6b4a2f'), n);
    this.trunks.castShadow = true;
    this.group.add(this.trunks);
    const stump = new THREE.CylinderGeometry(0.22, 0.28, 0.35, 5);
    stump.translate(0, 0.17, 0);
    this.stumps = new THREE.InstancedMesh(stump, std('#8a6a45'), n);
    this.stumps.count = 0;
    this.group.add(this.stumps);
  }

  /** density 0..1 (bosque/bosque máximo); dry 0..1 */
  update(density: number, dry: number) {
    const n = this.spots.length;
    const show = Math.round(density * n);
    this.maxSeen = Math.max(this.maxSeen, show);
    const t = new THREE.Color('#ffffff').lerp(new THREE.Color('#c8b070'), dry * 0.7);
    for (const m of this.foliageMats) m.color.copy(t);
    if (show === this.shown) return;
    this.shown = show;
    const counts = [0, 0, 0];
    let trunks = 0;
    let stumps = 0;
    for (let i = 0; i < n; i++) {
      const s = this.spots[i];
      if (i < show) {
        const im = this.foliage[s.kind];
        dummy.position.set(s.x, s.y - 0.1, s.z);
        dummy.rotation.set(0, s.rot, 0);
        dummy.scale.setScalar(s.s);
        dummy.updateMatrix();
        im.setMatrixAt(counts[s.kind], dummy.matrix);
        im.setColorAt(counts[s.kind], s.color);
        counts[s.kind]++;
        if (s.kind === 2) dummy.scale.set(s.s * 0.8, s.s * 1.8, s.s * 0.8);
        dummy.updateMatrix();
        this.trunks.setMatrixAt(trunks++, dummy.matrix);
      } else if (i < this.maxSeen) {
        dummy.position.set(s.x, s.y - 0.05, s.z);
        dummy.rotation.set(0, s.rot, 0);
        dummy.scale.setScalar(s.s);
        dummy.updateMatrix();
        this.stumps.setMatrixAt(stumps++, dummy.matrix);
      }
    }
    this.foliage.forEach((im, k) => {
      im.count = counts[k];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
    this.trunks.count = trunks;
    this.trunks.instanceMatrix.needsUpdate = true;
    this.stumps.count = stumps;
    this.stumps.instanceMatrix.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ Pueblo */

interface Lot {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  h: number;
  rot: number;
  body: THREE.Color;
  roof: THREE.Color;
  hash: number;
  lit: number;
}

export class Town {
  group = new THREE.Group();
  private lots: Lot[] = [];
  private bodies: THREE.InstancedMesh;
  private roofs: THREE.InstancedMesh;
  private windows: THREE.InstancedMesh;
  private shown = -1;
  private abandonKey = -1;

  constructor() {
    const r = rng(7);
    const step = 4.4;
    const bodyCols = ['#f4e9d8', '#f7d6b0', '#bfe3e0', '#f2c6c2', '#fff4c9', '#d7e8c4', '#e9dff2'];
    const roofCols = ['#c4613f', '#b5523a', '#3f7fa8', '#d1813e', '#9a4a3a'];
    for (let gx = -6; gx <= 6; gx++) {
      for (let gz = -6; gz <= 6; gz++) {
        for (let k = 0; k < 2; k++) {
          const x = TOWN.x + gx * step + (k === 0 ? -0.95 : 0.95) + 0.35;
          const z = TOWN.y + gz * step + 0.35 + (r() - 0.5) * 0.3;
          const y = heightAt(x, z);
          if (!isTown(x, z, 1) || y < 0.6) continue;
          if (Math.hypot(x - TOWN.x, z - TOWN.y) < PLAZA_R + 1.6) continue; // plaza
          const tall = Math.hypot(x - TOWN.x, z - TOWN.y) < 7 ? 1.6 : 1;
          this.lots.push({
            x,
            z,
            y,
            w: 1.5 + r() * 0.3,
            d: 2.6 + r() * 0.6,
            h: (1.2 + r() * 1.3) * tall,
            rot: (r() < 0.5 ? 0 : Math.PI / 2) * 0 + (r() - 0.5) * 0.06,
            body: new THREE.Color(bodyCols[Math.floor(r() * bodyCols.length)]),
            roof: new THREE.Color(roofCols[Math.floor(r() * roofCols.length)]),
            hash: r(),
            lit: r(),
          });
        }
      }
    }
    this.lots.sort((a, b) => Math.hypot(a.x - TOWN.x, a.z - TOWN.y) - Math.hypot(b.x - TOWN.x, b.z - TOWN.y));
    const n = this.lots.length;
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const roof = new THREE.CylinderGeometry(0, 0.75, 0.7, 4, 1);
    roof.rotateY(Math.PI / 4);
    roof.scale(1.38, 1, 1.38);
    roof.translate(0, 0.35, 0);
    const win = new THREE.BoxGeometry(1.03, 0.32, 1.03);
    this.bodies = new THREE.InstancedMesh(box, std('#ffffff', { roughness: 0.85 }), n);
    this.roofs = new THREE.InstancedMesh(roof, std('#ffffff', { flatShading: true }), n);
    this.windows = new THREE.InstancedMesh(win, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), n);
    for (const m of [this.bodies, this.roofs, this.windows]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.count = 0;
      this.group.add(m);
    }
    this.lots.forEach((l, i) => {
      this.bodies.setColorAt(i, l.body);
      this.roofs.setColorAt(i, l.roof);
      this.windows.setColorAt(i, WIN_DAY);
    });
  }

  /** Puertas de las casas, de la más cercana a la plaza a la más lejana. */
  get doors(): { x: number; z: number }[] {
    return this.lots.map((l) => ({ x: l.x, z: l.z + l.d / 2 + 0.5 }));
  }

  private nightKey = -1;
  private abandonNow = 0;
  /** Enciende ventanas de noche. hour sirve para apagar algunas de madrugada. */
  setNight(night: number, hour: number) {
    const late = hour > 0.5 && hour < 5 ? 0.55 : hour >= 22 || hour <= 0.5 ? 0.2 : 0;
    const key = Math.round(night * 20) * 100 + Math.round(late * 10) * 10 + Math.round(this.abandonNow * 9);
    if (key === this.nightKey) return;
    this.nightKey = key;
    for (let i = 0; i < this.lots.length; i++) {
      const l = this.lots[i];
      const abandoned = l.hash < this.abandonNow * 0.45;
      const on = !abandoned && l.lit > late && l.lit > 0.08;
      tmpColor.copy(WIN_DAY).lerp(on ? WIN_LIT : WIN_DARK, night);
      this.windows.setColorAt(i, tmpColor);
    }
    if (this.windows.instanceColor) this.windows.instanceColor.needsUpdate = true;
  }

  get capacity() {
    return this.lots.length;
  }

  /** houses 0..1 (fracción de lotes ocupados), abandon 0..1 */
  update(houses: number, abandon: number) {
    const show = Math.min(this.lots.length, Math.round(houses * this.lots.length * 1.35));
    const ak = Math.round(abandon * 20);
    if (show === this.shown && ak === this.abandonKey) return;
    this.shown = show;
    this.abandonKey = ak;
    this.abandonNow = abandon;
    this.nightKey = -1;
    const gray = new THREE.Color('#8f8b84');
    const grayRoof = new THREE.Color('#5d5955');
    for (let i = 0; i < show; i++) {
      const l = this.lots[i];
      const abandoned = l.hash < abandon * 0.45;
      dummy.position.set(l.x, l.y - 0.2, l.z);
      dummy.rotation.set(0, l.rot, 0);
      dummy.scale.set(l.w, l.h + 0.2, l.d);
      dummy.updateMatrix();
      this.bodies.setMatrixAt(i, dummy.matrix);
      this.bodies.setColorAt(i, abandoned ? gray : l.body);
      dummy.position.set(l.x, l.y + l.h, l.z);
      dummy.scale.set(l.w, abandoned ? 0.25 : 1, l.d);
      dummy.updateMatrix();
      this.roofs.setMatrixAt(i, dummy.matrix);
      this.roofs.setColorAt(i, abandoned ? grayRoof : l.roof);
      dummy.position.set(l.x, l.y + l.h * 0.55, l.z);
      dummy.scale.set(l.w, l.h > 1.8 ? 1.4 : 1, l.d);
      dummy.updateMatrix();
      this.windows.setMatrixAt(i, dummy.matrix);
    }
    for (const m of [this.bodies, this.roofs, this.windows]) {
      m.count = show;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/* ------------------------------------------------------------------ Hoteles de playa */

export class Hotels {
  group = new THREE.Group();
  items: THREE.Object3D[] = [];
  private glass: THREE.MeshStandardMaterial | null = null;
  private targets: number[] = [];

  constructor() {
    // Busca puntos de playa recorriendo la costa sur y este
    const spots: { x: number; z: number; y: number; a: number }[] = [];
    for (let a = -0.2; a < 1.9; a += 0.035) {
      for (let rad = 58; rad > 20; rad -= 0.5) {
        const x = Math.cos(a) * rad;
        const z = Math.sin(a) * rad;
        const y = heightAt(x, z);
        if (y > 0.9) {
          const x2 = Math.cos(a) * (rad - 3.5);
          const z2 = Math.sin(a) * (rad - 3.5);
          const y2 = heightAt(x2, z2);
          if (y2 > 0.8 && y2 < 4 && !isTown(x2, z2, -4) && !isFarm(x2, z2, 3)) spots.push({ x: x2, z: z2, y: y2, a });
          break;
        }
      }
    }
    // Espaciar
    const chosen: typeof spots = [];
    for (const s of spots) if (chosen.every((c) => Math.hypot(c.x - s.x, c.z - s.z) > 6)) chosen.push(s);
    const r = rng(3);
    const glass = std('#3d7ea6', { roughness: 0.2, metalness: 0.3 });
    this.glass = glass;
    chosen.slice(0, 14).forEach((s, i) => {
      const g = new THREE.Group();
      const floors = 3 + Math.floor(r() * 5);
      const w = 3.2;
      const d = 2.4;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, floors * 0.9, d), std(i % 2 ? '#fbf7ef' : '#f3efe6'));
      body.position.y = (floors * 0.9) / 2;
      g.add(body);
      for (let f = 0; f < floors; f++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.3, d + 0.06), glass);
        band.position.y = 0.55 + f * 0.9;
        g.add(band);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.4, d * 0.6), std('#e7dfd0'));
      top.position.y = floors * 0.9 + 0.2;
      g.add(top);
      // Piscina y sombrillas
      const pool = new THREE.Mesh(new THREE.BoxGeometry(2, 0.12, 1.2), std('#58d1e0', { roughness: 0.1 }));
      pool.position.set(0, 0.06, d / 2 + 1.1);
      g.add(pool);
      for (let k = 0; k < 2; k++) {
        const umb = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.3, 8), std(k ? '#f05d5e' : '#f9c74f'));
        umb.position.set(-1.6 + k * 3.2, 1.1, d / 2 + 1.1);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 4), std('#ffffff'));
        pole.position.set(-1.6 + k * 3.2, 0.5, d / 2 + 1.1);
        g.add(umb, pole);
      }
      g.position.set(s.x, s.y - 0.1, s.z);
      g.lookAt(0, s.y, 0);
      g.rotateY(Math.PI);
      g.scale.setScalar(0.001);
      shadowed(g);
      this.items.push(g);
      this.targets.push(0);
      this.group.add(g);
    });
  }

  setNight(night: number) {
    if (!this.glass) return;
    this.glass.emissive.set('#ffcf7a');
    this.glass.emissiveIntensity = night * 1.1;
  }

  update(level: number) {
    const show = Math.round(level * this.items.length * 1.2);
    this.items.forEach((_, i) => (this.targets[i] = i < show ? 1 : 0));
  }

  animate(dt: number) {
    this.items.forEach((g, i) => {
      const s = lerp(g.scale.x, this.targets[i] || 0.001, Math.min(1, dt * 3));
      g.scale.setScalar(Math.max(0.001, s));
      g.visible = s > 0.01;
    });
  }
}

/* ------------------------------------------------------------------ Barcos */

export class Boats {
  group = new THREE.Group();
  private boats: { g: THREE.Group; r: number; a: number; speed: number; on: number; target: number }[] = [];
  storm = 0;

  constructor() {
    const r = rng(11);
    for (let i = 0; i < 18; i++) {
      const g = new THREE.Group();
      const big = i % 6 === 5;
      const L = big ? 7 : 2 + r() * 1.2;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(L, big ? 1 : 0.5, big ? 1.8 : 0.9), std(big ? '#f6f6f6' : ['#e63946', '#f1faee', '#457b9d', '#ffb703'][i % 4]));
      hull.position.y = big ? 0.3 : 0.15;
      g.add(hull);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(L * 0.45, big ? 1.4 : 0.5, big ? 1.4 : 0.6), std('#ffffff'));
      cab.position.set(-L * 0.1, big ? 1.4 : 0.6, 0);
      g.add(cab);
      if (!big && i % 3 === 0) {
        const sail = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.4, 3), std('#fdfdfd'));
        sail.position.set(0.2, 1.6, 0);
        sail.scale.z = 0.15;
        g.add(sail);
      }
      shadowed(g);
      g.visible = false;
      this.group.add(g);
      this.boats.push({ g, r: 55 + r() * 4, a: r() * Math.PI * 2, speed: (0.015 + r() * 0.03) * (r() < 0.5 ? 1 : -1), on: 0, target: 0 });
    }
  }

  update(level: number) {
    const show = Math.round(level * this.boats.length * 1.1);
    this.boats.forEach((b, i) => (b.target = i < show ? 1 : 0));
  }

  animate(dt: number, time: number) {
    for (const b of this.boats) {
      b.on = lerp(b.on, b.target, Math.min(1, dt * 1.5));
      b.g.visible = b.on > 0.02;
      if (!b.g.visible) continue;
      b.a += b.speed * dt * (1 + this.storm);
      // Rumbo elíptico alrededor de la isla, sin salirse del diorama
      const x = Math.cos(b.a) * Math.min(b.r, HALF - 3);
      const z = Math.sin(b.a) * Math.min(b.r, HALF - 3);
      b.g.position.set(x, -0.1 + Math.sin(time * 2 + b.a * 10) * (0.08 + this.storm * 0.3), z);
      b.g.rotation.set(Math.sin(time * 1.7 + b.a) * (0.04 + this.storm * 0.2), -b.a + (b.speed > 0 ? -Math.PI / 2 : Math.PI / 2), 0);
      b.g.scale.setScalar(Math.max(0.01, b.on));
    }
  }
}

/* ------------------------------------------------------------------ Plantas desalinizadoras */

export class DesalPlants {
  group = new THREE.Group();
  plants: THREE.Group[] = [];
  private targets = [0, 0, 0];

  constructor() {
    const spots = [
      [-36, 22],
      [-27, 33],
      [-42, 10],
    ];
    for (const [sx, sz] of spots) {
      // Busca tierra firme cerca de la costa oeste
      let x = sx;
      const z = sz;
      while (heightAt(x, z) < 1.2 && x < 0) x += 1;
      const y = heightAt(x, z);
      const g = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.BoxGeometry(7, 0.6, 5), std('#cfcac0'));
      pad.position.y = 0.1;
      g.add(pad);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, 2.2), std('#e8eef2'));
      hall.position.set(-0.8, 1.2, -0.8);
      g.add(hall);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.3, 2.25), std('#2a9d8f'));
      stripe.position.set(-0.8, 1.6, -0.8);
      g.add(stripe);
      for (let k = 0; k < 2; k++) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 14), std('#b7d3df', { metalness: 0.4, roughness: 0.35 }));
        tank.position.set(1.8, 1.2, -1.2 + k * 2.1);
        g.add(tank);
      }
            g.position.set(x + 2, y, z);
      g.scale.setScalar(0.001);
      shadowed(g);
      this.plants.push(g);
      this.group.add(g);
    }
  }

  update(level: number) {
    const n = level <= 0.02 ? 0 : Math.ceil(level * 3 - 0.15);
    this.targets = this.plants.map((_, i) => (i < n ? 1 : 0));
  }

  animate(dt: number) {
    this.plants.forEach((g, i) => {
      const s = lerp(g.scale.x, this.targets[i] || 0.001, Math.min(1, dt * 2));
      g.scale.setScalar(Math.max(0.001, s));
      g.visible = s > 0.01;
    });
  }
}

/* ------------------------------------------------------------------ Energía limpia */

export class WindFarm {
  group = new THREE.Group();
  private turbines: { g: THREE.Group; rotor: THREE.Object3D; target: number }[] = [];
  private panels: THREE.InstancedMesh;
  private panelSpots: THREE.Matrix4[] = [];

  constructor() {
    const r = rng(5);
    // Molinos en las colinas altas
    const cands: [number, number][] = [];
    for (let i = 0; i < 400 && cands.length < 10; i++) {
      const x = (r() - 0.5) * 80;
      const z = (r() - 0.5) * 80;
      const y = heightAt(x, z);
      if (y > 6 && y < 13 && slopeAt(x, z) < 0.9 && !isLake(x, z, 4) && cands.every(([cx, cz]) => Math.hypot(cx - x, cz - z) > 8)) cands.push([x, z]);
    }
    const white = std('#f4f4f4', { roughness: 0.5 });
    for (const [x, z] of cands) {
      const g = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 7, 8), white);
      tower.position.y = 3.5;
      g.add(tower);
      const rotor = new THREE.Group();
      rotor.position.set(0, 7, 0.35);
      for (let k = 0; k < 3; k++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.06), white);
        blade.position.y = 1.6;
        const holder = new THREE.Group();
        holder.rotation.z = (k * Math.PI * 2) / 3;
        holder.add(blade);
        rotor.add(holder);
      }
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), white);
      rotor.add(hub);
      g.add(rotor);
      g.position.set(x, heightAt(x, z) - 0.2, z);
      g.rotation.y = -Math.PI / 4;
      g.scale.setScalar(0.001);
      shadowed(g);
      this.turbines.push({ g, rotor, target: 0 });
      this.group.add(g);
    }
    // Granja solar junto al pueblo
    const panel = new THREE.BoxGeometry(1.6, 0.08, 1);
    this.panels = new THREE.InstancedMesh(panel, std('#27476e', { roughness: 0.25, metalness: 0.5 }), 60);
    this.panels.castShadow = true;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 10; j++) {
        const x = TOWN.x - 6 + j * 1.9;
        const z = TOWN.y - TOWN_R - 9 + i * 1.6;
        const y = heightAt(x, z);
        if (y < 0.8 || isTown(x, z, -1)) continue;
        dummy.position.set(x, y + 0.5, z);
        dummy.rotation.set(-0.5, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        this.panelSpots.push(dummy.matrix.clone());
      }
    }
    this.panelSpots.forEach((m, i) => this.panels.setMatrixAt(i, m));
    this.panels.count = 0;
    this.group.add(this.panels);
  }

  update(level: number) {
    const n = Math.round(level * this.turbines.length);
    this.turbines.forEach((t, i) => (t.target = i < n ? 1 : 0));
    this.panels.count = Math.round(Math.min(1, level * 1.5) * this.panelSpots.length);
  }

  animate(dt: number, wind: number) {
    for (const t of this.turbines) {
      const s = lerp(t.g.scale.x, t.target || 0.001, Math.min(1, dt * 2));
      t.g.scale.setScalar(Math.max(0.001, s));
      t.g.visible = s > 0.01;
      t.rotor.rotation.z += dt * (1.2 + wind * 4);
    }
  }
}

/* ------------------------------------------------------------------ Campos de cultivo */

export class Farms {
  group = new THREE.Group();
  private mats: THREE.MeshStandardMaterial[] = [];
  private base: THREE.Color[] = [];

  constructor() {
    const cols = ['#8fc24b', '#b8d15a', '#6fa83f', '#d6c25a', '#9ccf5f', '#78b24a'];
    let k = 0;
    for (let i = -2; i <= 1; i++) {
      for (let j = -2; j <= 1; j++) {
        const x = FARM.x + i * 4.2 + 2.1;
        const z = FARM.y + j * 4.2 + 2.1;
        if (Math.hypot(x - FARM.x, z - FARM.y) > 8.5) continue;
        const color = new THREE.Color(cols[k % cols.length]);
        const mat = std(cols[k % cols.length], { roughness: 1 });
        this.mats.push(mat);
        this.base.push(color);
        const field = new THREE.Group();
        for (let row = 0; row < 6; row++) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.25, 0.42), mat);
          strip.position.set(0, 0, -1.6 + row * 0.65);
          field.add(strip);
        }
        field.position.set(x, heightAt(x, z) + 0.05, z);
        field.rotation.y = (k % 2) * (Math.PI / 2);
        shadowed(field);
        this.group.add(field);
        k++;
      }
    }
  }

  update(dry: number) {
    const brown = new THREE.Color('#b99a5b');
    this.mats.forEach((m, i) => m.color.copy(this.base[i]).lerp(brown, Math.min(1, dry * 1.1)));
  }
}

/* ------------------------------------------------------------------ Lago (embalse) */

export class Lake {
  mesh: THREE.Mesh;
  constructor() {
    const geo = new THREE.CircleGeometry(LAKE_R * 1.25, 48);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: '#3fa7c4', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.88 }),
    );
    this.mesh.position.set(LAKE.x, LAKE_FULL, LAKE.y);
    this.mesh.receiveShadow = true;
  }
  update(level: number) {
    const y = lerp(LAKE_BOTTOM - 0.4, LAKE_FULL, level);
    this.mesh.position.y = y;
    const s = lerp(0.35, 1, Math.sqrt(level));
    this.mesh.scale.set(s, 1, s);
    this.mesh.visible = level > 0.01;
    (this.mesh.material as THREE.MeshStandardMaterial).color.set(level < 0.25 ? '#6f9e8c' : '#3fa7c4');
  }
}

/* ------------------------------------------------------------------ Nubes y lluvia */

export class Sky {
  group = new THREE.Group();
  private clouds: THREE.Group[] = [];
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private cloudMat = std('#ffffff', { roughness: 1, flatShading: true });
  rainAmount = 0;

  constructor() {
    const r = rng(19);
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const puffs = 3 + Math.floor(r() * 4);
      for (let k = 0; k < puffs; k++) {
        const p = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 + r() * 1.6, 1), this.cloudMat);
        p.position.set((k - puffs / 2) * 2 + r(), r() * 1, (r() - 0.5) * 2);
        p.scale.y = 0.65;
        g.add(p);
      }
      g.position.set((r() - 0.5) * 120, 24 + r() * 6, (r() - 0.5) * 120);
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = true;
      });
      this.clouds.push(g);
      this.group.add(g);
    }
    const N = 1500;
    this.rainPos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (r() - 0.5) * 140;
      const z = (r() - 0.5) * 140;
      const y = r() * 30;
      this.rainPos.set([x, y, z, x - 0.3, y - 1.4, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#cfe3f2', transparent: true, opacity: 0.55 }));
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    this.group.add(this.rain);
  }

  animate(dt: number, storm: number, haze: number) {
    for (const c of this.clouds) {
      c.position.x += dt * (1.2 + storm * 8);
      if (c.position.x > 80) c.position.x = -80;
    }
    this.cloudMat.color.set('#ffffff').lerp(new THREE.Color('#6b7178'), Math.max(storm * 0.9, haze * 0.4));
    this.rain.visible = this.rainAmount > 0.05;
    if (this.rain.visible) {
      const p = this.rainPos;
      for (let i = 0; i < p.length; i += 6) {
        let y = p[i + 1] - dt * 40;
        if (y < 0) y += 30;
        p[i + 1] = y;
        p[i + 4] = y - 1.4;
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.rain.material as THREE.LineBasicMaterial).opacity = 0.55 * this.rainAmount;
    }
  }
}
