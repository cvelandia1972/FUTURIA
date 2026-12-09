// Piezas del escenario que reaccionan a la simulación. Cada clase recibe
// valores de 0 a 1 (canales del estado visual) y decide qué mostrar.
// Las piezas que enseñan el agua (árboles, casas, hotel, planta, campos y
// tanque) son los modelos glTF del equipo de arte (src/render/models.ts);
// el resto sigue siendo geometría provisional hecha por código.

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
  TANK,
  slopeAt,
  isTank,
} from './terrain';
import { Kit, cloneModel, findMaterial, setModelState } from './models';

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
// Modelos: arbol_bosque_a (frondoso), arbol_bosque_b (pino) y tocon.
// Lo que enseña: cuántos árboles quedan (entrada de lluvia al tanque),
// cuántos se secan cuando falta agua y dónde se taló (tocones).

interface TreeSpot {
  x: number;
  z: number;
  y: number;
  s: number;
  rot: number;
  kind: 0 | 1;
  /** 0..1: los árboles con hash bajo son los primeros en secarse. */
  h: number;
}

export class Forest {
  group = new THREE.Group();
  private spots: TreeSpot[] = [];
  private kits: Kit[];
  private stumps: Kit;
  private maxSeen = 0;
  private key = -1;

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
        if (isTown(px, pz, 2) || isLake(px, pz, 1) || isFarm(px, pz, 2) || isTank(px, pz, 1)) continue;
        if (slopeAt(px, pz) > 1.6) continue;
        const dens = fbm(px * 0.06, pz * 0.06, 3, 5);
        if (dens < 0.36 && r() > 0.15) continue;
        const kind = (y > 8 ? (r() < 0.75 ? 0 : 1) : r() < 0.45 ? 0 : 1) as 0 | 1;
        this.spots.push({ x: px, z: pz, y, s: 0.85 + r() * 0.55, rot: r() * Math.PI * 2, kind, h: r() });
      }
    }
    const dist = (s: TreeSpot) => Math.hypot(s.x - TOWN.x, s.z - TOWN.y) + fbm(s.x * 0.15, s.z * 0.15, 2, 9) * 18;
    this.spots.sort((a, b) => dist(b) - dist(a)); // lejanos primero: se conservan más

    const n = this.spots.length;
    this.kits = [new Kit('arbol_bosque_b', n), new Kit('arbol_bosque_a', n)];
    this.stumps = new Kit('tocon', n);
    for (const k of [...this.kits, this.stumps]) this.group.add(k.group);
  }

  /** Árboles y tocones detallados solo de cerca: de lejos no se distinguen y son miles. */
  setDetail(on: boolean) {
    for (const k of [...this.kits, this.stumps]) k.setDetail(on);
  }

  /** density 0..1 (bosque/bosque máximo); dry 0..1 (fracción de árboles secos) */
  update(density: number, dry: number) {
    const n = this.spots.length;
    const show = Math.round(density * n);
    this.maxSeen = Math.max(this.maxSeen, show);
    const dryShare = Math.min(1, Math.max(0, dry * 1.1 - 0.05));
    const key = show * 100 + Math.round(dryShare * 40);
    if (key === this.key) return;
    this.key = key;
    for (const k of [...this.kits, this.stumps]) k.reset();
    for (let i = 0; i < Math.max(show, this.maxSeen); i++) {
      const s = this.spots[i];
      dummy.position.set(s.x, s.y - 0.08, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.setScalar(s.s);
      dummy.updateMatrix();
      if (i < show) this.kits[s.kind].add(s.h < dryShare ? 'seco' : 'sano', dummy.matrix);
      else this.stumps.add('', dummy.matrix);
    }
    for (const k of [...this.kits, this.stumps]) k.commit();
  }
}

/* ------------------------------------------------------------------ Pueblo */
// Modelos: casa_a (pequeña) y casa_b (dos pisos), con estados habitada y
// abandonada. Lo que enseña: cuánta gente consume agua y qué pasa cuando
// la isla pierde habitantes o empleo.

interface Lot {
  x: number;
  z: number;
  y: number;
  scale: number;
  rot: number;
  tall: boolean;
  hash: number;
  lit: number;
  /** Índice de sus ventanas en el estado habitada (-1 si no se ve o está abandonada). */
  win: number;
}

export class Town {
  group = new THREE.Group();
  private lots: Lot[] = [];
  private small: Kit;
  private tall: Kit;
  private shown = -1;
  private abandonKey = -1;

  constructor() {
    const r = rng(7);
    const step = 4.4;
    for (let gx = -6; gx <= 6; gx++) {
      for (let gz = -6; gz <= 6; gz++) {
        for (let k = 0; k < 2; k++) {
          const x = TOWN.x + gx * step + (k === 0 ? -0.95 : 0.95) + 0.35;
          const z = TOWN.y + gz * step + 0.35 + (r() - 0.5) * 0.3;
          const y = heightAt(x, z);
          if (!isTown(x, z, 1) || y < 0.6) continue;
          if (Math.hypot(x - TOWN.x, z - TOWN.y) < PLAZA_R + 1.6) continue; // plaza
          const near = Math.hypot(x - TOWN.x, z - TOWN.y) < 9;
          const tall = near ? r() < 0.8 : r() < 0.3;
          this.lots.push({
            x,
            z,
            y,
            scale: (tall ? 0.68 : 0.76) + r() * 0.1,
            rot: (r() < 0.12 ? Math.PI : 0) + (r() - 0.5) * 0.06,
            tall,
            hash: r(),
            lit: r(),
            win: -1,
          });
        }
      }
    }
    this.lots.sort((a, b) => Math.hypot(a.x - TOWN.x, a.z - TOWN.y) - Math.hypot(b.x - TOWN.x, b.z - TOWN.y));
    const n = this.lots.length;
    this.small = new Kit('casa_a', n, { windowsByInstance: true });
    this.tall = new Kit('casa_b', n, { windowsByInstance: true });
    this.group.add(this.small.group, this.tall.group);
  }

  /** Puertas de las casas, de la más cercana a la plaza a la más lejana. */
  get doors(): { x: number; z: number }[] {
    return this.lots.map((l) => ({ x: l.x, z: l.z + 1.4 }));
  }

  private nightKey = -1;
  private abandonNow = 0;
  /** Enciende ventanas de noche. hour sirve para apagar algunas de madrugada. */
  setNight(night: number, hour: number) {
    const late = hour > 0.5 && hour < 5 ? 0.55 : hour >= 22 || hour <= 0.5 ? 0.2 : 0;
    const key = Math.round(night * 20) * 100 + Math.round(late * 10) * 10 + Math.round(this.abandonNow * 9);
    if (key === this.nightKey) return;
    this.nightKey = key;
    for (const l of this.lots) {
      if (l.win < 0) continue;
      const on = l.lit > late && l.lit > 0.08;
      tmpColor.copy(WIN_DAY).lerp(on ? WIN_LIT : WIN_DARK, night);
      (l.tall ? this.tall : this.small).setWindowColor('habitada', l.win, tmpColor);
    }
    this.small.commitWindows();
    this.tall.commitWindows();
  }

  get capacity() {
    return this.lots.length;
  }

  setDetail(on: boolean) {
    this.small.setDetail(on);
    this.tall.setDetail(on);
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
    this.small.reset();
    this.tall.reset();
    this.lots.forEach((l, i) => {
      l.win = -1;
      if (i >= show) return;
      const abandoned = l.hash < abandon * 0.45;
      dummy.position.set(l.x, l.y - 0.12, l.z);
      dummy.rotation.set(0, l.rot, 0);
      dummy.scale.setScalar(l.scale);
      dummy.updateMatrix();
      const idx = (l.tall ? this.tall : this.small).add(abandoned ? 'abandonada' : 'habitada', dummy.matrix);
      if (!abandoned) l.win = idx;
    });
    this.small.commit();
    this.tall.commit();
  }
}

/* ------------------------------------------------------------------ Hoteles de playa */
// Modelo: hotel, con estados obra, abierto y sin_agua. Lo que enseña: los
// turistas son una salida grande del tanque; si falta agua, la piscina se vacía.

export class Hotels {
  group = new THREE.Group();
  items: THREE.Object3D[] = [];
  private models: THREE.Object3D[] = [];
  private targets: number[] = [];
  private age: number[] = [];
  private dry = 0;
  private first = true;
  private lights: THREE.MeshStandardMaterial | null = null;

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
    chosen.slice(0, 14).forEach((s) => {
      const g = new THREE.Group();
      const m = cloneModel('hotel');
      m.scale.set(1, 0.85 + r() * 0.55, 1);
      setModelState(m, 'abierto');
      g.add(m);
      this.lights ??= findMaterial(m, 'emisivo');
      // El frente del modelo (+Z, la piscina) mira al mar.
      g.position.set(s.x, s.y - 0.1, s.z);
      g.lookAt(0, s.y, 0);
      g.rotateY(Math.PI);
      g.scale.setScalar(0.001);
      g.visible = false;
      this.items.push(g);
      this.models.push(m);
      this.targets.push(0);
      this.age.push(0);
      this.group.add(g);
    });
  }

  setNight(night: number) {
    if (!this.lights) return;
    this.lights.emissiveIntensity = 0.15 + night * 1.6;
  }

  /** level 0..1 (turistas); dry 0..1 (falta de agua) */
  update(level: number, dry = 0) {
    const show = Math.round(level * this.items.length * 1.2);
    this.dry = dry;
    this.items.forEach((_, i) => {
      this.targets[i] = i < show ? 1 : 0;
      if (this.first && i < show) this.age[i] = 99; // al iniciar, los que ya existen están abiertos
    });
    this.first = false;
  }

  animate(dt: number) {
    this.items.forEach((g, i) => {
      const on = this.targets[i] > 0;
      this.age[i] = on ? this.age[i] + dt : 0;
      // Primero se ve en obra, luego abierto (o sin agua si el tanque no alcanza).
      setModelState(this.models[i], this.age[i] < 2.5 ? 'obra' : this.dry > 0.45 ? 'sin_agua' : 'abierto');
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
// Modelo: planta_desal, con estados obra y operando. Lo que enseña: una
// entrada nueva al tanque que tarda en construirse (unos 3 años).

export class DesalPlants {
  group = new THREE.Group();
  plants: THREE.Group[] = [];
  private models: THREE.Object3D[] = [];
  private targets = [0, 0, 0];
  private fill = [0, 0, 0];
  private lights: THREE.MeshStandardMaterial | null = null;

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
      const m = cloneModel('planta_desal');
      // La toma de agua de mar (atrás, -Z) mira al mar del oeste; el frente, al pueblo.
      m.rotation.y = Math.PI / 2;
      m.position.set(-2, 0, 0);
      g.add(m);
      this.lights ??= findMaterial(m, 'emisivo');
      g.position.set(x + 2, y - 0.05, z);
      g.scale.setScalar(0.001);
      g.visible = false;
      this.plants.push(g);
      this.models.push(m);
      this.group.add(g);
    }
  }

  setNight(night: number) {
    if (this.lights) this.lights.emissiveIntensity = 0.15 + night * 1.4;
  }

  /** level 0..1: capacidad instalada. Cada planta cubre un tercio. */
  update(level: number) {
    this.fill = this.plants.map((_, i) => Math.min(1, Math.max(0, level * 3 - i)));
    this.targets = this.fill.map((f) => (f > 0.04 ? 1 : 0));
    // Mientras una planta no llega a la mitad de su capacidad, se ve en obra.
    this.models.forEach((m, i) => setModelState(m, this.fill[i] < 0.5 ? 'obra' : 'operando'));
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
      if (y > 6 && y < 13 && slopeAt(x, z) < 0.9 && !isLake(x, z, 4) && !isTank(x, z, 3) && cands.every(([cx, cz]) => Math.hypot(cx - x, cz - z) > 8)) cands.push([x, z]);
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
// Modelo: campo_cultivo, con estados verde, seco y abandonado. Lo que enseña:
// los campos son una salida fija del tanque y sufren primero cuando falta agua.

export class Farms {
  group = new THREE.Group();
  private fields: { m: THREE.Object3D; h: number }[] = [];

  constructor() {
    const r = rng(23);
    let k = 0;
    for (let i = -2; i <= 1; i++) {
      for (let j = -2; j <= 1; j++) {
        const x = FARM.x + i * 4.2 + 2.1;
        const z = FARM.y + j * 4.2 + 2.1;
        if (Math.hypot(x - FARM.x, z - FARM.y) > 8.5) continue;
        const m = cloneModel('campo_cultivo');
        m.position.set(x, heightAt(x, z) - 0.02, z);
        m.rotation.y = (k % 2) * (Math.PI / 2);
        setModelState(m, 'verde');
        this.group.add(m);
        this.fields.push({ m, h: r() });
        k++;
      }
    }
  }

  /** dry 0..1: falta de agua. Primero se secan algunos campos; con mucha falta, se abandonan. */
  update(dry: number) {
    for (const f of this.fields) {
      const state = dry < 0.15 + f.h * 0.35 ? 'verde' : dry < 0.6 + f.h * 0.3 ? 'seco' : 'abandonado';
      setModelState(f.m, state);
    }
  }
}

/* ------------------------------------------------------------------ Tanque de agua de la isla */
// Modelo: tanque_isla. Es la pieza central de la lección "El agua como un
// tanque": el agua de adentro sube y baja con el acuífero de la simulación.

export class WaterTank {
  group = new THREE.Group();
  private level: THREE.Object3D | null = null;
  private maxHeight = 4.36;
  private shown = -1;
  /** Altura (en el mundo) de la parte de arriba del tanque, para su etiqueta. */
  readonly top: THREE.Vector3;
  static readonly SCALE = 1.5;

  constructor() {
    const m = cloneModel('tanque_isla');
    const y = heightAt(TANK.x, TANK.y);
    m.position.set(TANK.x, y - 0.1, TANK.y);
    // El frente (la regla de nivel) mira hacia la cámara.
    m.rotation.y = Math.PI / 4;
    m.scale.setScalar(WaterTank.SCALE);
    m.traverse((o) => {
      if (o.name === 'nivel_agua') {
        this.level = o;
        const alt = Number(o.userData.altura_max);
        if (alt > 0) this.maxHeight = alt;
      }
    });
    this.group.add(m);
    this.top = new THREE.Vector3(TANK.x, y + 6.4 * WaterTank.SCALE, TANK.y);
  }

  /** level 0..1: agua en el tanque (acuífero / capacidad). */
  update(level: number) {
    if (!this.level) return;
    const v = Math.max(0.01, Math.min(1, level));
    if (Math.abs(v - this.shown) < 0.002) return;
    this.shown = v;
    this.level.scale.y = this.maxHeight * v;
    this.level.visible = level > 0.005;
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
