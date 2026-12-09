// Escena 3D del diorama isométrico. Recibe un VisualState (valores 0 a 1)
// y lo traduce a objetos, luz, color y clima. No conoce las ecuaciones.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Life, LifeMap } from '../sim/life';
import type { VisualState } from '../sim/visuals';
import { lerp } from './noise';
import { Boats, DesalPlants, Farms, Forest, Hotels, Lake, Sky, Town, WaterTank, WindFarm } from './props';
import { HALF, SIZE, Terrain, heightAt } from './terrain';
import { FishingBoats, Harbor, PeopleView, Plaza, Sawmill, StreetLamps, Traffic, buildLifeMap } from './town-life';

/** Lo que la vida del pueblo le pide a la escena en cada cuadro. */
export interface LifeFrame {
  /** Segundos de juego que avanzaron (0 en pausa). */
  simDt: number;
  cars: number;
  fishers: number;
  tala: number;
}

const CHANNELS = ['arboles', 'nivelLago', 'sequedad', 'bruma', 'casas', 'hoteles', 'barcos', 'plantasAgua', 'molinos', 'abandono'] as const;

export class IslandScene {
  /** Zoom desde el que se dibujan los árboles detallados (arranca en 1,6). */
  static readonly ZOOM_DETALLE_ARBOLES = 2.4;
  /** Zoom desde el que se dibujan las casas detalladas. */
  static readonly ZOOM_DETALLE_CASAS = 1.3;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  controls: OrbitControls;
  private terrain = new Terrain();
  private forest = new Forest();
  private town = new Town();
  private hotels = new Hotels();
  private boats = new Boats();
  private desal = new DesalPlants();
  private wind = new WindFarm();
  private farms = new Farms();
  private lake = new Lake();
  private tank = new WaterTank();
  private sky = new Sky();
  private plaza = new Plaza();
  private harbor = new Harbor();
  private sawmill = new Sawmill();
  private lamps = new StreetLamps();
  private traffic = new Traffic();
  private fishing = new FishingBoats(this.harbor);
  private people: PeopleView | null = null;
  private life: Life | null = null;
  private moon: THREE.DirectionalLight;
  private raycaster = new THREE.Raycaster();
  followIndex = -1;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private water: THREE.Mesh;
  private waterBase: Float32Array;
  private fog = new THREE.Fog('#bfe6f2', 150, 420);
  private target: VisualState | null = null;
  private cur: Record<string, number> = {};
  private storm = 0;
  private drought = 0;
  private timer = new THREE.Timer();
  private frustum = 112;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
    this.camera.position.set(150, 125, 150);
    this.camera.lookAt(0, 0, 0);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minPolarAngle = 0.55;
    this.controls.maxPolarAngle = 1.15;
    this.controls.minZoom = 0.8;
    this.controls.maxZoom = 4;
    this.controls.screenSpacePanning = true;
    this.controls.zoomToCursor = true;
    // Arranca cerca del pueblo para ver la vida; con la rueda se ve toda la isla
    this.controls.target.set(11, 0, 13);
    this.camera.position.add(new THREE.Vector3(11, 0, 13));
    this.camera.zoom = 1.6;
    this.camera.updateProjectionMatrix();

    this.scene.background = new THREE.Color('#bfe6f2');
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight('#dff4ff', '#6b5a3a', 1.3);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    this.sun.position.set(-60, 90, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -95;
    sc.right = 95;
    sc.top = 95;
    sc.bottom = -95;
    sc.near = 10;
    sc.far = 260;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.4;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.moon = new THREE.DirectionalLight('#9fb6ff', 0);
    this.moon.position.set(50, 90, -30);
    this.scene.add(this.moon);

    // Diorama: bloque de tierra con estratos bajo el agua
    this.scene.add(this.makeBase());
    this.scene.add(this.terrain.mesh);

    // Mar
    const wgeo = new THREE.PlaneGeometry(SIZE, SIZE, 70, 70);
    wgeo.rotateX(-Math.PI / 2);
    this.waterBase = Float32Array.from((wgeo.attributes.position as THREE.BufferAttribute).array);
    this.water = new THREE.Mesh(
      wgeo,
      new THREE.MeshPhysicalMaterial({
        color: '#2fa7b8',
        roughness: 0.12,
        metalness: 0.05,
        transparent: true,
        opacity: 0.72,
        clearcoat: 0.6,
        flatShading: true,
      }),
    );
    this.water.receiveShadow = true;
    this.scene.add(this.water);

    for (const g of [
      this.forest.group,
      this.town.group,
      this.hotels.group,
      this.boats.group,
      this.desal.group,
      this.wind.group,
      this.farms.group,
      this.tank.group,
      this.sky.group,
      this.plaza.group,
      this.harbor.group,
      this.sawmill.group,
      this.lamps.group,
      this.traffic.group,
      this.fishing.group,
    ]) {
      this.scene.add(g);
    }
    this.scene.add(this.lake.mesh);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private makeBase(): THREE.Group {
    const g = new THREE.Group();
    const depth = 14;
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    // De arriba hacia abajo: agua, arena, tierra, roca
    const bands: [number, string][] = [
      [0, '#2c8ea3'],
      [0.36, '#1e6f86'],
      [0.43, '#d8c48e'],
      [0.52, '#9c7a4f'],
      [0.7, '#7a5a3a'],
      [0.85, '#5d4733'],
      [1, '#4a3a2c'],
    ];
    for (let i = 0; i < bands.length - 1; i++) {
      ctx.fillStyle = bands[i][1];
      ctx.fillRect(0, bands[i][0] * 256, 16, (bands[i + 1][0] - bands[i][0]) * 256 + 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sideMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    const box = new THREE.BoxGeometry(SIZE, depth, SIZE);
    const mats = [sideMat, sideMat, new THREE.MeshStandardMaterial({ color: '#1e6f86' }), new THREE.MeshStandardMaterial({ color: '#3a2d22' }), sideMat, sideMat];
    const base = new THREE.Mesh(box, mats);
    base.position.y = -depth / 2 + 0.01;
    base.receiveShadow = true;
    // Se dibuja solo el exterior; el fondo marino lo pone el terreno
    (mats[2] as THREE.MeshStandardMaterial).visible = false;
    g.add(base);
    // Plinto oscuro
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 4, 2.5, SIZE + 4), new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.6 }));
    plinth.position.y = -depth - 1.25;
    plinth.receiveShadow = true;
    g.add(plinth);
    return g;
  }

  /** Lugares de la isla para la simulación de habitantes. */
  lifeMap(): LifeMap {
    return buildLifeMap({
      doors: this.town.doors,
      hotels: this.hotels.items.map((h) => ({ x: h.position.x, z: h.position.z })),
      plants: this.desal.plants.map((g) => ({ x: g.position.x - 2, z: g.position.z + 3 })),
      plaza: this.plaza,
      harbor: this.harbor,
      sawmill: this.sawmill,
    });
  }

  attachLife(life: Life) {
    this.life = life;
    this.people = new PeopleView(life);
    this.scene.add(this.people.group);
  }

  /** Persona bajo el puntero (coordenadas de pantalla), o -1. */
  pickPerson(clientX: number, clientY: number): number {
    if (!this.people) return -1;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.people.pick(this.raycaster);
  }

  select(index: number) {
    if (this.people) this.people.selected = index;
  }

  follow(index: number) {
    this.followIndex = index;
    if (index >= 0 && this.camera.zoom < 2.2) {
      this.camera.zoom = 2.2;
      this.camera.updateProjectionMatrix();
    }
  }

  isPersonVisible(index: number): boolean {
    return !!this.people?.visible[index];
  }

  /** Posición en pantalla (px) de un punto del mundo; null si está detrás. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  /** Punto de arriba del tanque de agua (para su etiqueta). */
  get tankTop(): THREE.Vector3 {
    return this.tank.top;
  }

  groundAt(x: number, z: number) {
    return Math.max(0.15, heightAt(x, z));
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const aspect = w / h;
    const f = this.frustum * (aspect < 1 ? 1.25 : 1);
    this.camera.left = (-f * aspect) / 2;
    this.camera.right = (f * aspect) / 2;
    this.camera.top = f / 2;
    this.camera.bottom = -f / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setVisual(v: VisualState) {
    this.target = v;
  }

  /** Salta sin transición (al cambiar de universo o al iniciar). */
  snap(v: VisualState) {
    this.target = v;
    for (const k of CHANNELS) this.cur[k] = v[k];
    this.apply();
  }

  private apply() {
    const c = this.cur;
    this.forest.update(c.arboles, c.sequedad);
    this.town.update(c.casas, c.abandono);
    this.hotels.update(c.hoteles, c.sequedad);
    this.boats.update(c.barcos);
    this.desal.update(c.plantasAgua);
    this.wind.update(c.molinos);
    this.farms.update(c.sequedad);
    this.lake.update(c.nivelLago);
    this.tank.update(c.nivelLago);
    this.terrain.paint(c.sequedad, c.nivelLago);
  }

  frame(lf: LifeFrame = { simDt: 0, cars: 0, fishers: 0, tala: 0 }) {
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    const time = this.timer.getElapsed();
    if (this.target) {
      const k = Math.min(1, dt * 2.5);
      for (const ch of CHANNELS) this.cur[ch] = lerp(this.cur[ch] ?? this.target[ch], this.target[ch], k);
      this.apply();
      const ev = this.target.eventos;
      this.storm = lerp(this.storm, ev.includes('huracan') ? 1 : 0, Math.min(1, dt * 1.5));
      this.drought = lerp(this.drought, ev.includes('sequia') ? 1 : 0, Math.min(1, dt * 1.5));
    }
    const haze = this.cur.bruma ?? 0;

    // Hora del día: posición del sol, colores del cielo y luces del pueblo
    const hour = this.life?.hour ?? 10;
    const night = this.life?.night ?? 0;
    const dusk = Math.max(0, 1 - Math.abs(night - 0.5) * 2) * (night > 0 && night < 1 ? 1 : 0);
    const theta = (Math.PI * (hour - 6)) / 12; // 0 al amanecer, PI al anochecer
    const elev = Math.max(0.12, Math.sin(theta));
    this.sun.position.set(-Math.cos(theta) * 90, 25 + elev * 85, 45);
    const daylight = 1 - night;

    // Cielo, niebla y luz según hora, contaminación, sequía y tormenta
    const sky = new THREE.Color('#bfe6f2')
      .lerp(new THREE.Color('#f1d9a8'), this.drought * 0.7)
      .lerp(new THREE.Color('#b9b3a6'), haze * 0.75)
      .lerp(new THREE.Color('#4d5866'), this.storm * 0.85)
      .lerp(new THREE.Color('#f0a46f'), dusk * 0.75)
      .lerp(new THREE.Color('#16264a'), night * 0.92);
    (this.scene.background as THREE.Color).copy(sky);
    this.fog.color.copy(sky);
    const fogAmt = Math.max(haze, this.storm * 0.8);
    this.fog.near = lerp(150, 95, fogAmt);
    this.fog.far = lerp(420, 230, fogAmt);
    this.sun.intensity = lerp(2.6, 0.7, this.storm) * lerp(1, 0.7, haze) * daylight;
    this.sun.color.set('#fff1d6').lerp(new THREE.Color('#ffc27a'), this.drought * 0.6).lerp(new THREE.Color('#ff9a5a'), dusk * 0.7);
    this.moon.intensity = night * 1.1;
    this.hemi.intensity = lerp(lerp(1.3, 0.9, this.storm), 0.75, night);
    this.hemi.color.set('#dff4ff').lerp(new THREE.Color('#4a5f8f'), night);
    this.town.setNight(night, hour);
    this.hotels.setNight(night);
    this.desal.setNight(night);
    this.lamps.setNight(night, this.camera.zoom);
    // Nivel de detalle según el zoom (cámara ortográfica: la distancia no cambia,
    // el zoom sí). De lejos, versiones ligeras; de cerca, las detalladas.
    this.forest.setDetail(this.camera.zoom >= IslandScene.ZOOM_DETALLE_ARBOLES);
    this.town.setDetail(this.camera.zoom >= IslandScene.ZOOM_DETALLE_CASAS);

    // Olas
    const pos = this.water.geometry.attributes.position as THREE.BufferAttribute;
    const amp = 0.12 + this.storm * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const x = this.waterBase[i * 3];
      const z = this.waterBase[i * 3 + 2];
      pos.setY(i, Math.sin(x * 0.25 + time * 1.3) * amp * 0.6 + Math.cos(z * 0.3 + time * 1.1) * amp * 0.4);
    }
    pos.needsUpdate = true;
    this.water.geometry.computeVertexNormals();
    const wm = this.water.material as THREE.MeshPhysicalMaterial;
    wm.color.set('#2fa7b8').lerp(new THREE.Color('#5f7d72'), haze * 0.6).lerp(new THREE.Color('#3b5560'), this.storm * 0.6).lerp(new THREE.Color('#123544'), night * 0.75);

    // Vida del pueblo
    this.plaza.animate(time);
    this.sawmill.setWork(Math.min(1, lf.tala / 6));
    this.traffic.update(lf.cars, lf.simDt, night);
    this.fishing.update(lf.fishers, hour, lf.simDt, time);
    if (this.people && this.life) {
      this.people.update(this.lifeHomes(), time);
      if (this.followIndex >= 0) {
        const p = this.life.people[this.followIndex];
        const goal = new THREE.Vector3(p.pos.x, 0, p.pos.z);
        const delta = goal.sub(this.controls.target).multiplyScalar(Math.min(1, dt * 3));
        this.controls.target.add(delta);
        this.camera.position.add(delta);
      }
    }

    this.hotels.animate(dt);
    this.desal.animate(dt);
    this.boats.storm = this.storm;
    this.boats.animate(dt, time);
    this.wind.animate(dt, this.storm);
    this.sky.rainAmount = this.storm;
    this.sky.animate(dt, this.storm, haze);

    this.controls.update();
    // Mantener el diorama a la vista
    const t = this.controls.target;
    t.x = Math.max(-HALF, Math.min(HALF, t.x));
    t.z = Math.max(-HALF, Math.min(HALF, t.z));
    this.renderer.render(this.scene, this.camera);
  }

  private homesCache: { x: number; z: number }[] | null = null;
  private lifeHomes() {
    if (!this.homesCache) this.homesCache = this.town.doors;
    return this.homesCache;
  }

  start() {
    const loop = () => {
      this.frame();
      requestAnimationFrame(loop);
    };
    loop();
  }
}
