// Vida visible del pueblo: plaza, muelle, aserradero, faroles, carros,
// botes de pesca y las personas. También arma el mapa de lugares que usa
// la simulación de habitantes (src/sim/life.ts).

import * as THREE from 'three';
import type { Life, LifeMap, Person, Vec } from '../sim/life';
import { rng } from './noise';
import { shadowed, std } from './props';
import { BLOCK, FARM, HALF, PLAZA_R, STREET_OFFSET, TOWN, heightAt, isTown } from './terrain';

const dummy = new THREE.Object3D();
const tmp = new THREE.Color();

/** Busca la orilla saliendo desde (x, z) en la dirección dada. */
function coastFrom(x: number, z: number, dx: number, dz: number): Vec {
  const l = Math.hypot(dx, dz);
  dx /= l;
  dz /= l;
  for (let i = 0; i < 80; i++) {
    if (heightAt(x, z) < 0.25) return { x, z };
    x += dx;
    z += dz;
  }
  return { x, z };
}

/* ------------------------------------------------------------------ Plaza */

export class Plaza {
  group = new THREE.Group();
  school: Vec;
  cityHall: Vec;
  market: Vec[] = [];
  benches: Vec[] = [];
  private flag: THREE.Mesh;

  constructor() {
    const cx = TOWN.x;
    const cz = TOWN.y;
    const y = heightAt(cx, cz);
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(PLAZA_R, PLAZA_R, 0.2, 40), std('#e9e0cf', { roughness: 0.9 }));
    stone.position.set(cx, y - 0.02, cz);
    this.group.add(stone);
    // Fuente
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.45, 20), std('#c9c1b2'));
    basin.position.set(cx, y + 0.2, cz);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.05, 20), std('#5cc8d6', { roughness: 0.1 }));
    water.position.set(cx, y + 0.42, cz);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1, 8), std('#c9c1b2'));
    spout.position.set(cx, y + 0.7, cz);
    this.group.add(basin, water, spout);
    // Alcaldía (norte de la plaza)
    const hall = new THREE.Group();
    const hb = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 2.4), std('#f6f1e6'));
    hb.position.y = 1.3;
    const hr = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.35, 2.7), std('#b5523a'));
    hr.position.y = 2.75;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 1), std('#f6f1e6'));
    tower.position.y = 3.6;
    const dome = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.9, 4), std('#b5523a'));
    dome.position.y = 4.7;
    dome.rotation.y = Math.PI / 4;
    for (let k = 0; k < 4; k++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), std('#ffffff'));
      col.position.set(-1.5 + k, 1.1, 1.35);
      hall.add(col);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), std('#dddddd'));
    pole.position.set(0, 5.4, 0);
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), std('#2fd3c0', { side: THREE.DoubleSide }));
    this.flag.position.set(0.47, 6.1, 0);
    hall.add(hb, hr, tower, dome, pole, this.flag);
    hall.position.set(cx, y, cz - PLAZA_R - 0.2);
    this.cityHall = { x: cx, z: cz - PLAZA_R + 1.6 };
    this.group.add(hall);
    // Escuela (oeste)
    const school = new THREE.Group();
    const sb = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 4), std('#ffd166'));
    sb.position.y = 0.9;
    const sr = new THREE.Mesh(new THREE.CylinderGeometry(0, 1.9, 0.9, 4), std('#3f7fa8', { flatShading: true }));
    sr.rotation.y = Math.PI / 4;
    sr.scale.set(1, 1, 1.5);
    sr.position.y = 2.25;
    const bell = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.6), std('#ffffff'));
    bell.position.y = 3;
    school.add(sb, sr, bell);
    school.position.set(cx - PLAZA_R - 0.6, y, cz);
    this.school = { x: cx - PLAZA_R + 1.4, z: cz };
    this.group.add(school);
    // Mercado: toldos de colores al este y sur
    const awn = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#8e7dd1'];
    for (let k = 0; k < 5; k++) {
      const a = -0.6 + k * 0.42;
      const mx = cx + Math.cos(a) * (PLAZA_R - 1.2);
      const mz = cz + Math.sin(a) * (PLAZA_R - 1.2);
      const stall = new THREE.Group();
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.7), std('#a0764b'));
      table.position.y = 0.3;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.95), std(awn[k]));
      roof.position.y = 1.35;
      roof.rotation.x = 0.15;
      for (const sx of [-0.55, 0.55]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 4), std('#ffffff'));
        p.position.set(sx, 0.67, -0.3);
        stall.add(p);
      }
      stall.add(table, roof);
      stall.position.set(mx, y, mz);
      stall.lookAt(cx, y, cz);
      this.group.add(stall);
      this.market.push({ x: cx + Math.cos(a) * (PLAZA_R - 2.3), z: cz + Math.sin(a) * (PLAZA_R - 2.3) });
    }
    // Bancas y palmas alrededor
    for (let k = 0; k < 6; k++) {
      const a = 2.2 + k * 0.5;
      const bx = cx + Math.cos(a) * (PLAZA_R - 0.8);
      const bz = cz + Math.sin(a) * (PLAZA_R - 0.8);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1, 0.35, 0.35), std('#8a5a3b'));
      bench.position.set(bx, y + 0.18, bz);
      bench.lookAt(cx, y + 0.18, cz);
      this.group.add(bench);
      this.benches.push({ x: cx + Math.cos(a) * (PLAZA_R - 1.6), z: cz + Math.sin(a) * (PLAZA_R - 1.6) });
    }
    shadowed(this.group);
  }

  animate(time: number) {
    this.flag.rotation.y = Math.sin(time * 3) * 0.25;
  }
}

/* ------------------------------------------------------------------ Muelle y aserradero */

export class Harbor {
  group = new THREE.Group();
  dock: Vec; // donde esperan los pescadores
  tip: Vec; // punta del muelle
  dir: Vec;

  constructor() {
    const dx = 0.15;
    const dz = 1;
    const start = coastFrom(TOWN.x - 4, TOWN.y + 6, dx, dz);
    this.dir = { x: dx / Math.hypot(dx, dz), z: dz / Math.hypot(dx, dz) };
    const len = 9;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, len), std('#9c7a54'));
    pier.position.set(start.x + this.dir.x * (len / 2 - 1), 0.45, start.z + this.dir.z * (len / 2 - 1));
    pier.rotation.y = Math.atan2(this.dir.x, this.dir.z);
    this.group.add(pier);
    for (let k = 0; k < 5; k++) {
      for (const side of [-0.7, 0.7]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 6), std('#6b4a2f'));
        const along = -1 + k * 2;
        post.position.set(start.x + this.dir.x * along + this.dir.z * side, -0.2, start.z + this.dir.z * along - this.dir.x * side);
        this.group.add(post);
      }
    }
    this.dock = { x: start.x - this.dir.x * 1.5, z: start.z - this.dir.z * 1.5 };
    this.tip = { x: start.x + this.dir.x * (len - 1.5), z: start.z + this.dir.z * (len - 1.5) };
    shadowed(this.group);
  }
}

export class Sawmill {
  group = new THREE.Group();
  spot: Vec;
  private logs: THREE.Group;

  constructor() {
    // Junto al bosque, entre el pueblo y el cerro
    let best = { x: -10, z: 4 };
    for (let k = 0; k < 40; k++) {
      const x = -6 - k * 0.6;
      const z = 8 - k * 0.2;
      const y = heightAt(x, z);
      if (y > 2 && y < 8) {
        best = { x, z };
        break;
      }
    }
    const y = heightAt(best.x, best.z);
    const shed = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 2.4), std('#a68a64'));
    floor.position.y = 0.1;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 2.6), std('#7a4b33'));
    roof.position.y = 1.9;
    roof.rotation.z = 0.12;
    shed.add(floor, roof);
    for (const [px, pz] of [[-1.6, -1.1], [1.6, -1.1], [-1.6, 1.1], [1.6, 1.1]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.18), std('#6b4a2f'));
      post.position.set(px, 0.95, pz);
      shed.add(post);
    }
    this.logs = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.2, 7), std('#8a5a3b'));
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.25 + Math.floor(i / 3) * 0.4, -0.5 + (i % 3) * 0.45);
      this.logs.add(log);
    }
    this.logs.position.set(2.8, 0, 0);
    shed.add(this.logs);
    shed.position.set(best.x, y, best.z);
    this.group.add(shed);
    this.spot = { x: best.x + 1, z: best.z + 1.8 };
    shadowed(this.group);
  }

  /** Más madera apilada cuanto más se tala. */
  setWork(level: number) {
    this.logs.children.forEach((l, i) => (l.visible = i < Math.round(level * 6)));
  }
}

/* ------------------------------------------------------------------ Faroles */

export class StreetLamps {
  group = new THREE.Group();
  private bulbs: THREE.InstancedMesh;
  private glow: THREE.Points;
  private glowMat: THREE.PointsMaterial;

  constructor() {
    const spots: THREE.Vector3[] = [];
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        if ((i + j) % 2 !== 0) continue;
        const x = TOWN.x + i * BLOCK + STREET_OFFSET + 0.55;
        const z = TOWN.y + j * BLOCK + STREET_OFFSET + 0.55;
        if (!isTown(x, z, -2)) continue;
        spots.push(new THREE.Vector3(x, heightAt(x, z), z));
      }
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const x = TOWN.x + Math.cos(a) * (PLAZA_R + 0.3);
      const z = TOWN.y + Math.sin(a) * (PLAZA_R + 0.3);
      spots.push(new THREE.Vector3(x, heightAt(x, z), z));
    }
    const pole = new THREE.CylinderGeometry(0.05, 0.07, 2, 5);
    pole.translate(0, 1, 0);
    const poles = new THREE.InstancedMesh(pole, std('#3b4048'), spots.length);
    const bulbGeo = new THREE.SphereGeometry(0.16, 8, 6);
    this.bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), spots.length);
    const pos = new Float32Array(spots.length * 3);
    spots.forEach((s, i) => {
      dummy.position.copy(s);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.y += 2.05;
      dummy.updateMatrix();
      this.bulbs.setMatrixAt(i, dummy.matrix);
      pos.set([s.x, s.y + 2.05, s.z], i * 3);
    });
    poles.castShadow = true;
    this.group.add(poles, this.bulbs);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.glowMat = new THREE.PointsMaterial({
      size: 34,
      map: glowTexture(),
      color: '#ffcf80',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: false,
      opacity: 0,
    });
    this.glow = new THREE.Points(geo, this.glowMat);
    this.group.add(this.glow);
  }

  setNight(night: number, zoom = 1) {
    this.glowMat.size = 30 * zoom;
    (this.bulbs.material as THREE.MeshBasicMaterial).color.set('#d9d4c8').lerp(tmp.set('#fff2c4'), night);
    this.glowMat.opacity = night * 0.9;
    this.glow.visible = night > 0.02;
  }
}

let glowTex: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/* ------------------------------------------------------------------ Carros */

interface Car {
  g: THREE.Group;
  lights: THREE.Mesh;
  x: number;
  z: number;
  dx: number;
  dz: number;
  speed: number;
  on: boolean;
}

export class Traffic {
  group = new THREE.Group();
  private cars: Car[] = [];
  private r = rng(77);
  private lightMat = new THREE.MeshBasicMaterial({ color: '#fff6d0' });

  constructor() {
    const cols = ['#e63946', '#f1faee', '#457b9d', '#ffb703', '#2a9d8f', '#ef476f', '#ffffff', '#3d405b', '#06d6a0', '#f77f00'];
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const bus = i % 6 === 5;
      const body = new THREE.Mesh(new THREE.BoxGeometry(bus ? 0.9 : 0.75, 0.45, bus ? 2.6 : 1.4), std(bus ? '#ffb703' : cols[i % cols.length], { roughness: 0.4 }));
      body.position.y = 0.32;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(bus ? 0.85 : 0.65, 0.35, bus ? 2.2 : 0.75), std('#cfe6f2', { roughness: 0.2, metalness: 0.3 }));
      cab.position.set(0, 0.7, bus ? 0 : -0.1);
      const lights = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.05), this.lightMat);
      lights.position.set(0, 0.35, bus ? 1.32 : 0.72);
      g.add(body, cab, lights);
      shadowed(g);
      g.visible = false;
      this.group.add(g);
      const car: Car = { g, lights, x: 0, z: 0, dx: 1, dz: 0, speed: 3 + this.r() * 2, on: false };
      this.place(car);
      this.cars.push(car);
    }
  }

  private line(k: number) {
    return k * BLOCK + STREET_OFFSET;
  }

  private place(c: Car) {
    const r = this.r;
    const k = Math.floor(r() * 7) - 3;
    const m = Math.floor(r() * 7) - 3;
    c.x = TOWN.x + this.line(k);
    c.z = TOWN.y + this.line(m);
    if (r() < 0.5) {
      c.dx = r() < 0.5 ? 1 : -1;
      c.dz = 0;
    } else {
      c.dx = 0;
      c.dz = r() < 0.5 ? 1 : -1;
    }
  }

  /** count: cuántos carros circulan (0..12). simDt: segundos de juego. */
  update(count: number, simDt: number, night: number) {
    this.lightMat.color.set('#c9c2a8').lerp(tmp.set('#fff6c8'), night);
    this.cars.forEach((c, i) => {
      c.on = i < count;
      c.g.visible = c.on;
      if (!c.on || simDt === 0) return;
      const step = c.speed * simDt;
      const before = c.dx !== 0 ? c.x : c.z;
      c.x += c.dx * step;
      c.z += c.dz * step;
      const after = c.dx !== 0 ? c.x : c.z;
      const origin = c.dx !== 0 ? TOWN.x : TOWN.y;
      // ¿Cruzó una esquina? A veces gira.
      const kb = Math.floor((before - origin - STREET_OFFSET) / BLOCK);
      const ka = Math.floor((after - origin - STREET_OFFSET) / BLOCK);
      if (kb !== ka) {
        const corner = origin + this.line(Math.max(kb, ka));
        if (this.r() < 0.35) {
          if (c.dx !== 0) {
            c.x = corner;
            c.dz = this.r() < 0.5 ? 1 : -1;
            c.dx = 0;
          } else {
            c.z = corner;
            c.dx = this.r() < 0.5 ? 1 : -1;
            c.dz = 0;
          }
        }
      }
      // Fuera del pueblo: da la vuelta
      if (!isTown(c.x, c.z, -1.5) || Math.hypot(c.x - TOWN.x, c.z - TOWN.y) < PLAZA_R + 0.5) {
        c.dx = -c.dx;
        c.dz = -c.dz;
        c.x += c.dx * step * 2;
        c.z += c.dz * step * 2;
      }
      // Carril derecho
      const lane = 0.32;
      const lx = c.x + (c.dz !== 0 ? -c.dz * lane : 0);
      const lz = c.z + (c.dx !== 0 ? c.dx * lane : 0);
      c.g.position.set(lx, heightAt(lx, lz) - 0.05, lz);
      c.g.rotation.y = Math.atan2(c.dx, c.dz);
    });
  }
}

/* ------------------------------------------------------------------ Botes de pesca */

export class FishingBoats {
  group = new THREE.Group();
  private boats: { g: THREE.Group; a: number; r: number; home: Vec; t: number }[] = [];

  constructor(private harbor: Harbor) {
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 2), std(['#2a9d8f', '#e76f51', '#264653', '#e9c46a', '#457b9d'][i]));
      hull.position.y = 0.1;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), std('#ffffff'));
      cab.position.set(0, 0.5, -0.3);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), std('#6b4a2f'));
      mast.position.set(0, 0.9, 0.4);
      g.add(hull, cab, mast);
      shadowed(g);
      const side = i % 2 === 0 ? 1.3 : -1.3;
      const along = 2 + Math.floor(i / 2) * 2.2;
      const home = {
        x: harbor.tip.x - harbor.dir.x * (9 - along) + harbor.dir.z * side,
        z: harbor.tip.z - harbor.dir.z * (9 - along) - harbor.dir.x * side,
      };
      this.boats.push({ g, a: (i / 5) * Math.PI * 2, r: 6 + i * 1.5, home, t: 0 });
      this.group.add(g);
    }
  }

  /** atSea: cuántos botes salen (0..5); hour del día; simDt en segundos. */
  update(working: number, hour: number, simDt: number, time: number) {
    const fishingHours = hour > 6 && hour < 16;
    this.boats.forEach((b, i) => {
      const out = fishingHours && i < working;
      b.t = Math.min(1, Math.max(0, b.t + (out ? 1 : -1) * simDt * 0.25));
      const fx = this.harbor.tip.x + this.harbor.dir.x * (10 + b.r) + Math.cos(b.a + time * 0.05) * b.r;
      const fz = this.harbor.tip.z + this.harbor.dir.z * (10 + b.r) + Math.sin(b.a + time * 0.05) * b.r * 0.6;
      const x = THREE.MathUtils.lerp(b.home.x, Math.max(-HALF + 3, Math.min(HALF - 3, fx)), b.t);
      const z = THREE.MathUtils.lerp(b.home.z, Math.max(-HALF + 3, Math.min(HALF - 3, fz)), b.t);
      const prev = b.g.position.clone();
      b.g.position.set(x, Math.sin(time * 2 + i) * 0.06, z);
      const d = b.g.position.clone().sub(prev);
      if (d.lengthSq() > 1e-6) b.g.rotation.y = Math.atan2(d.x, d.z);
    });
  }
}

/* ------------------------------------------------------------------ Personas */

export class PeopleView {
  group = new THREE.Group();
  bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private pins: THREE.InstancedMesh;
  private hit: THREE.InstancedMesh;
  private selectedRing: THREE.Mesh;
  /** Persona visible en cada índice (los índices coinciden con life.people). */
  visible: boolean[] = [];
  selected = -1;
  private heading: number[] = [];

  constructor(private life: Life) {
    const n = life.people.length;
    const body = new THREE.CapsuleGeometry(0.2, 0.45, 2, 8);
    body.translate(0, 0.45, 0);
    const head = new THREE.SphereGeometry(0.17, 10, 8);
    head.translate(0, 1.0, 0);
    const pin = new THREE.OctahedronGeometry(0.2);
    pin.scale(1, 1.5, 1);
    this.bodies = new THREE.InstancedMesh(body, std('#ffffff', { roughness: 0.7 }), n);
    this.heads = new THREE.InstancedMesh(head, std('#ffffff', { roughness: 0.6 }), n);
    this.pins = new THREE.InstancedMesh(pin, new THREE.MeshBasicMaterial({ color: '#ffffff' }), n);
    const hitGeo = new THREE.CylinderGeometry(0.6, 0.6, 1.8, 6);
    hitGeo.translate(0, 0.9, 0);
    this.hit = new THREE.InstancedMesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }), n);
    const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
    life.people.forEach((p, i) => {
      this.bodies.setColorAt(i, tmp.set(p.color));
      this.heads.setColorAt(i, tmp.set(skins[(i * 7) % skins.length]));
      this.pins.setColorAt(i, tmp.set(p.color));
      this.heading.push(0);
    });
    this.bodies.castShadow = true;
    this.heads.castShadow = true;
    this.group.add(this.bodies, this.heads, this.pins, this.hit);
    const ring = new THREE.RingGeometry(0.55, 0.75, 24);
    ring.rotateX(-Math.PI / 2);
    this.selectedRing = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#2fd3c0', transparent: true, opacity: 0.9, depthWrite: false }));
    this.selectedRing.visible = false;
    this.group.add(this.selectedRing);
  }

  /** ¿Se ve la persona? Dentro de casa (durmiendo) no se ve. */
  isShown(p: Person, homes: Vec[]): boolean {
    if (!p.active) return false;
    const home = homes[p.home];
    const atHome = Math.hypot(p.pos.x - home.x, p.pos.z - home.z) < 0.7;
    return !(atHome && (p.activity === 'dormir' || p.activity === 'despertar' || p.activity === 'refugio'));
  }

  worldPos(p: Person, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(p.pos.x, Math.max(0.15, heightAt(p.pos.x, p.pos.z)), p.pos.z);
  }

  update(homes: Vec[], time: number) {
    const people = this.life.people;
    people.forEach((p, i) => {
      const shown = this.isShown(p, homes);
      this.visible[i] = shown;
      if (!shown) {
        dummy.scale.setScalar(0.0001);
        dummy.position.set(0, -50, 0);
        dummy.updateMatrix();
        for (const m of [this.bodies, this.heads, this.pins, this.hit]) m.setMatrixAt(i, dummy.matrix);
        return;
      }
      const walking = this.life.isWalking(p);
      if (walking && p.target) this.heading[i] = Math.atan2(p.target.x - p.pos.x, p.target.z - p.pos.z);
      const y = Math.max(0.15, heightAt(p.pos.x, p.pos.z));
      const bob = walking ? Math.abs(Math.sin(time * 9 + p.phase)) * 0.09 : 0;
      const s = p.featured ? 1.3 : p.edad < 16 ? 0.8 : 1;
      dummy.position.set(p.pos.x, y + bob, p.pos.z);
      dummy.rotation.set(walking ? 0.08 : 0, this.heading[i], 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      this.bodies.setMatrixAt(i, dummy.matrix);
      this.heads.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.hit.setMatrixAt(i, dummy.matrix);
      if (p.featured) {
        dummy.position.set(p.pos.x, y + 2.05 + Math.sin(time * 2.5 + p.phase) * 0.12, p.pos.z);
        dummy.rotation.set(0, time * 1.5, 0);
        dummy.scale.setScalar(1);
      } else {
        dummy.scale.setScalar(0.0001);
      }
      dummy.updateMatrix();
      this.pins.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [this.bodies, this.heads, this.pins, this.hit]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    const sel = this.selected >= 0 ? people[this.selected] : null;
    this.selectedRing.visible = !!sel && this.visible[this.selected];
    if (sel) {
      this.selectedRing.position.set(sel.pos.x, Math.max(0.15, heightAt(sel.pos.x, sel.pos.z)) + 0.05, sel.pos.z);
      this.selectedRing.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
    }
  }

  /** Devuelve el índice de la persona bajo el rayo, o -1. */
  pick(ray: THREE.Raycaster): number {
    const hits = ray.intersectObject(this.hit, false);
    for (const h of hits) if (h.instanceId !== undefined && this.visible[h.instanceId]) return h.instanceId;
    return -1;
  }
}

/* ------------------------------------------------------------------ Mapa para la simulación */

export function buildLifeMap(opts: {
  doors: Vec[];
  hotels: Vec[];
  plants: Vec[];
  plaza: Plaza;
  harbor: Harbor;
  sawmill: Sawmill;
}): LifeMap {
  const beach: Vec[] = [];
  // Puntos de playa: frente a los hoteles y al sur del pueblo
  for (const h of opts.hotels.slice(0, 8)) {
    const c = coastFrom(h.x, h.z, h.x, h.z);
    beach.push({ x: (c.x * 3 + h.x) / 4, z: (c.z * 3 + h.z) / 4 });
  }
  for (let a = 0.35; a < 1.35; a += 0.2) {
    const c = coastFrom(TOWN.x, TOWN.y, Math.cos(a), Math.sin(a));
    beach.push({ x: c.x - Math.cos(a) * 2.2, z: c.z - Math.sin(a) * 2.2 });
  }
  const shops = opts.doors.slice(0, 30).filter((_, i) => i % 5 === 0);
  return {
    homes: opts.doors,
    work: {
      hotel: opts.hotels.slice(0, 5),
      pesca: [opts.harbor.dock, opts.harbor.tip],
      campo: [
        { x: FARM.x, z: FARM.y },
        { x: FARM.x - 3, z: FARM.y + 2 },
        { x: FARM.x + 3, z: FARM.y - 2 },
      ],
      bosque: [opts.sawmill.spot],
      planta: opts.plants,
      escuela: [opts.plaza.school],
      gobierno: [opts.plaza.cityHall],
      comercio: [...opts.plaza.market, ...shops],
    },
    plaza: [...opts.plaza.benches, ...opts.plaza.market, { x: TOWN.x + 2, z: TOWN.y + 2 }],
    beach,
  };
}

