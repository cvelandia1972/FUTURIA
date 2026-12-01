// Vida en la isla: habitantes con rutina diaria, oficio, necesidades y
// pensamientos. Es lógica pura (sin Three.js): recibe un mapa de lugares
// y el estado del mundo, y decide dónde está cada persona y qué piensa.
//
// La vida cotidiana NO cambia las ecuaciones del mundo: las refleja.
// Cuántos trabajan, cuántos viven aquí y cómo se sienten sale del modelo.

import { rng } from './random';
import type { EventId, Policies, WorldState } from './types';

export type Job = 'hotel' | 'pesca' | 'campo' | 'bosque' | 'planta' | 'escuela' | 'gobierno' | 'comercio' | 'ninguno';
export type Activity = 'dormir' | 'despertar' | 'ir' | 'trabajar' | 'pasear' | 'volver' | 'refugio';
export type WorkJob = Exclude<Job, 'ninguno'>;

export interface Vec {
  x: number;
  z: number;
}

/** Lugares de la isla. Los pone la capa de render, que conoce el terreno. */
export interface LifeMap {
  homes: Vec[];
  work: Record<WorkJob, Vec[]>;
  plaza: Vec[];
  beach: Vec[];
}

export interface Person {
  id: number;
  nombre: string;
  edad: number;
  featured: boolean;
  rol: string; // descripción corta: "pescadora", "profesora"...
  emoji: string;
  color: string;
  home: number;
  pref: WorkJob; // oficio al que se dedica cuando hay trabajo
  rank: number; // 0..1: quién pierde el trabajo primero (los de rank alto)
  job: Job;
  energia: number;
  animo: number;
  activity: Activity;
  pos: Vec;
  target: Vec | null;
  dest: string; // texto del destino, para la ficha
  thought: string | null;
  thoughtTtl: number; // horas
  active: boolean; // vive hoy en la isla (depende de la población)
  offset: number; // horas de diferencia en su rutina
  phase: number;
  nextThought: number;
}

export interface LifeMessage {
  person: Person;
  texto: string;
}

const FEATURED: Array<Pick<Person, 'nombre' | 'edad' | 'rol' | 'emoji' | 'color' | 'pref'>> = [
  { nombre: 'Rosa', edad: 41, rol: 'pescadora', emoji: '🎣', color: '#e76f51', pref: 'pesca' },
  { nombre: 'Lucía', edad: 34, rol: 'profesora', emoji: '📚', color: '#8e7dd1', pref: 'escuela' },
  { nombre: 'Marta', edad: 52, rol: 'alcaldesa', emoji: '🏛️', color: '#2a6f97', pref: 'gobierno' },
  { nombre: 'Mateo', edad: 27, rol: 'guía turístico', emoji: '🏝️', color: '#f4a261', pref: 'hotel' },
  { nombre: 'Samuel', edad: 58, rol: 'agricultor', emoji: '🌽', color: '#9c6644', pref: 'campo' },
  { nombre: 'Iván', edad: 36, rol: 'leñador', emoji: '🪓', color: '#588157', pref: 'bosque' },
  { nombre: 'Valentina', edad: 30, rol: 'ingeniera de agua', emoji: '💧', color: '#00a6c8', pref: 'planta' },
  { nombre: 'Tomás', edad: 12, rol: 'estudiante', emoji: '🧒', color: '#ffb703', pref: 'escuela' },
];

const NOMBRES = ['Ana', 'Luis', 'Camila', 'Andrés', 'Sofía', 'Jorge', 'Daniela', 'Felipe', 'Paula', 'Diego', 'Laura', 'Juan', 'Mariana', 'Carlos', 'Isabel', 'Pedro', 'Gabriela', 'Nicolás', 'Elena', 'Simón', 'Natalia', 'Óscar', 'Juliana', 'Héctor', 'Sara', 'Manuel', 'Carolina', 'Esteban', 'Lina', 'Ramiro'];
const ROPA = ['#e63946', '#457b9d', '#2a9d8f', '#f4a261', '#e9c46a', '#264653', '#b5838d', '#6d597a', '#ffffff', '#90be6d', '#f28482', '#84a59d'];

export const JOB_LABEL: Record<Job, string> = {
  hotel: 'el hotel',
  pesca: 'la pesca',
  campo: 'el campo',
  bosque: 'el aserradero',
  planta: 'la planta de agua',
  escuela: 'la escuela',
  gobierno: 'la alcaldía',
  comercio: 'una tienda',
  ninguno: 'sin trabajo',
};

export const ACTIVITY_LABEL: Record<Activity, string> = {
  dormir: 'Durmiendo',
  despertar: 'Desayunando en casa',
  ir: 'Va hacia',
  trabajar: 'Trabajando en',
  pasear: 'Paseando por',
  volver: 'Vuelve a casa',
  refugio: 'Refugiado en casa',
};

export const CROWD = 64;
const WALK = 7; // unidades por hora de juego

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export class Life {
  people: Person[] = [];
  hour = 7; // hora del día, 0 a 24
  day = 0;
  private r = rng(2026);
  private boost = 0; // ánimo extra temporal (festivales, decisiones)
  private boostHours = 0;
  private lastAssignDay = -1;
  messages: LifeMessage[] = [];

  constructor(private map: LifeMap) {
    const r = this.r;
    const total = FEATURED.length + CROWD;
    const jobs: WorkJob[] = ['hotel', 'pesca', 'campo', 'bosque', 'comercio', 'hotel', 'comercio', 'pesca', 'campo', 'planta', 'escuela'];
    for (let i = 0; i < total; i++) {
      const f = FEATURED[i];
      const home = Math.floor((i / total) * Math.min(map.homes.length, 120)) % map.homes.length;
      const p: Person = {
        id: i,
        nombre: f ? f.nombre : NOMBRES[Math.floor(r() * NOMBRES.length)],
        edad: f ? f.edad : 16 + Math.floor(r() * 60),
        featured: !!f,
        rol: f ? f.rol : '',
        emoji: f ? f.emoji : '',
        color: f ? f.color : ROPA[Math.floor(r() * ROPA.length)],
        home,
        pref: f ? f.pref : jobs[Math.floor(r() * jobs.length)],
        rank: f ? 0.15 + r() * 0.2 : r(),
        job: 'ninguno',
        energia: 0.7 + r() * 0.3,
        animo: 0.7,
        activity: 'despertar',
        pos: { ...map.homes[home] },
        target: null,
        dest: '',
        thought: null,
        thoughtTtl: 0,
        active: true,
        offset: (r() - 0.5) * 2.4,
        phase: r() * 10,
        nextThought: 2 + r() * 20,
      };
      if (!p.featured) p.rol = '';
      this.people.push(p);
    }
  }

  get isNight() {
    return this.hour < 6 || this.hour >= 19;
  }

  /** 0 de día, 1 de noche, con amanecer y atardecer suaves. */
  get night(): number {
    const h = this.hour;
    if (h >= 7 && h <= 17.5) return 0;
    if (h > 17.5 && h < 20) return (h - 17.5) / 2.5;
    if (h >= 5 && h < 7) return 1 - (h - 5) / 2;
    return 1;
  }

  addMood(value: number, hours: number) {
    this.boost = value;
    this.boostHours = hours;
  }

  /** Avanza la vida dtH horas de juego. */
  update(dtH: number, s: WorldState, p: Policies) {
    this.messages = [];
    this.hour += dtH;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day++;
    }
    this.boostHours = Math.max(0, this.boostHours - dtH);
    if (this.boostHours === 0) this.boost = 0;

    const ev = new Set<EventId>(s.eventos.map((e) => e.id));
    // Cuántos viven en la isla, en proporción a la población
    const activeCrowd = Math.round(clamp(s.poblacion / 14000, 0.25, 1.3) * CROWD * 0.78);
    let crowdIdx = 0;
    for (const person of this.people) {
      if (!person.featured) person.active = crowdIdx++ < activeCrowd;
    }

    // Reparte el trabajo una vez al día, a las 5 de la mañana
    if (this.day !== this.lastAssignDay && this.hour >= 5) {
      this.lastAssignDay = this.day;
      this.assignJobs(s, p);
    }

    for (const person of this.people) {
      if (!person.active) continue;
      this.updateNeeds(person, dtH, s, ev);
      this.updateRoutine(person, s, ev);
      this.move(person, dtH);
      this.think(person, dtH, s, p, ev);
    }
  }

  private capacity(job: WorkJob, s: WorldState, p: Policies): number {
    switch (job) {
      case 'hotel':
        return clamp(s.turistas / 38);
      case 'pesca':
        return clamp(1.05 - s.contaminacion / 110 - (s.eventos.some((e) => e.id === 'huracan') ? 0.6 : 0));
      case 'campo':
        return clamp(s.coberturaAgua * s.coberturaAgua - (s.eventos.some((e) => e.id === 'sequia') ? 0.35 : 0));
      case 'bosque':
        return clamp(p.tala / 5) * clamp(s.bosque / 1200);
      case 'planta':
        return clamp(s.desal / 6);
      case 'comercio':
        return clamp(s.empleo * 1.1 - 0.15);
      case 'escuela':
      case 'gobierno':
        return s.presupuesto > -5 ? 1 : 0.6;
    }
  }

  private assignJobs(s: WorldState, p: Policies) {
    for (const person of this.people) {
      const before = person.job;
      const cap = this.capacity(person.pref, s, p);
      const kid = person.edad < 16;
      // La capacidad del oficio sube o baja el empleo general del modelo
      const fixed = person.pref === 'escuela' || person.pref === 'gobierno';
      const share = fixed ? cap : clamp(s.empleo + (cap - 0.7) * 0.9);
      person.job = kid || person.rank < share ? person.pref : 'ninguno';
      if (person.featured && person.active && before !== person.job && this.day > 0) {
        const texto =
          person.job === 'ninguno'
            ? `Me quedé sin trabajo en ${JOB_LABEL[before]} 😞`
            : before === 'ninguno'
              ? `¡Conseguí trabajo en ${JOB_LABEL[person.job]}! 🎉`
              : '';
        if (texto) this.say(person, texto, 10);
      }
    }
  }

  private updateNeeds(person: Person, dtH: number, s: WorldState, ev: Set<EventId>) {
    if (person.activity === 'dormir') person.energia = clamp(person.energia + 0.11 * dtH);
    else person.energia = clamp(person.energia - (person.activity === 'trabajar' ? 0.06 : 0.04) * dtH);
    const trabajo = person.job !== 'ninguno' ? 1 : person.edad < 16 ? 0.8 : 0.25;
    let target =
      0.15 +
      0.35 * s.coberturaAgua * s.coberturaAgua +
      0.2 * trabajo +
      0.15 * (1 - s.contaminacion / 100) +
      0.15 * (s.presupuesto > 0 ? 1 : 0.4) +
      0.15 * (person.energia - 0.5) +
      this.boost;
    if (ev.has('huracan')) target -= 0.25;
    if (ev.has('sequia')) target -= 0.1;
    if (ev.has('auge') && (person.pref === 'hotel' || person.pref === 'comercio')) target += 0.1;
    person.animo = clamp(person.animo + (clamp(target) - person.animo) * Math.min(1, 0.15 * dtH));
  }

  private pick(list: Vec[], seed: number): Vec {
    return list[Math.abs(Math.floor(seed)) % list.length];
  }

  private go(person: Person, to: Vec, dest: string, spread = 1.6) {
    // Pequeña variación para que no se apilen todos en el mismo punto
    const j = (person.id * 9301 + 49297) % 233280;
    const dx = ((j % 100) / 100 - 0.5) * spread;
    const dz = ((Math.floor(j / 100) % 100) / 100 - 0.5) * spread;
    const t = { x: to.x + dx, z: to.z + dz };
    if (!person.target || Math.hypot(person.target.x - t.x, person.target.z - t.z) > spread * 1.5) person.target = t;
    person.dest = dest;
  }

  private updateRoutine(person: Person, s: WorldState, ev: Set<EventId>) {
    const h = (this.hour - person.offset + 24) % 24;
    const home = this.map.homes[person.home];
    if (ev.has('huracan')) {
      person.activity = 'refugio';
      this.go(person, home, 'su casa', 0.4);
      return;
    }
    const kid = person.edad < 16;
    const tired = person.energia < 0.12;
    if (h >= 22 || h < 6 || (tired && h > 19)) {
      person.activity = 'dormir';
      this.go(person, home, 'su casa', 0.4);
    } else if (h < 7.5) {
      person.activity = 'despertar';
      this.go(person, home, 'su casa', 0.4);
    } else if (h < (kid ? 14 : 17) && person.job !== 'ninguno') {
      const spots = this.map.work[person.job as WorkJob];
      const spot = this.pick(spots, person.id * 7 + (person.job === 'comercio' ? person.home : 0));
      const near = person.target && Math.hypot(person.pos.x - spot.x, person.pos.z - spot.z) < 2.5;
      person.activity = near ? 'trabajar' : 'ir';
      this.go(person, spot, JOB_LABEL[person.job], person.job === 'campo' || person.job === 'bosque' ? 5 : 2);
    } else if (h < 21) {
      person.activity = 'pasear';
      const goBeach = !ev.has('sequia') || person.id % 3 === 0;
      const beachTime = (person.id + this.day) % 3 !== 0 && goBeach && s.contaminacion < 75;
      if (beachTime) this.go(person, this.pick(this.map.beach, person.id * 3 + this.day), 'la playa', 3);
      else this.go(person, this.pick(this.map.plaza, person.id + this.day), 'la plaza', 4);
    } else {
      person.activity = 'volver';
      this.go(person, home, 'su casa', 0.4);
    }
  }

  private move(person: Person, dtH: number) {
    if (!person.target) return;
    const dx = person.target.x - person.pos.x;
    const dz = person.target.z - person.pos.z;
    const d = Math.hypot(dx, dz);
    const step = WALK * dtH * (0.6 + person.energia * 0.6);
    if (d <= step) {
      person.pos.x = person.target.x;
      person.pos.z = person.target.z;
      return;
    }
    // Si está muy lejos (cambio de universo, por ejemplo) no lo hacemos esperar
    if (d > 70) {
      person.pos.x = person.target.x;
      person.pos.z = person.target.z;
      return;
    }
    person.pos.x += (dx / d) * step;
    person.pos.z += (dz / d) * step;
  }

  /** Velocidad 0..1 para animar el caminar. */
  isWalking(person: Person): boolean {
    return !!person.target && Math.hypot(person.target.x - person.pos.x, person.target.z - person.pos.z) > 0.05;
  }

  private say(person: Person, texto: string, hours = 6) {
    person.thought = texto;
    person.thoughtTtl = hours;
    if (person.featured) this.messages.push({ person, texto });
  }

  private think(person: Person, dtH: number, s: WorldState, p: Policies, ev: Set<EventId>) {
    if (person.thoughtTtl > 0) {
      person.thoughtTtl -= dtH;
      if (person.thoughtTtl <= 0) person.thought = null;
    }
    person.nextThought -= dtH;
    if (person.nextThought > 0) return;
    person.nextThought = person.featured ? 10 + this.r() * 14 : 18 + this.r() * 30;
    if (person.activity === 'dormir') {
      person.thought = 'Zzz…';
      person.thoughtTtl = 3;
      return;
    }
    const t = thoughtFor(person, s, p, ev, this.r);
    if (t) this.say(person, t, person.featured ? 5 : 4);
  }
}

/** Elige un pensamiento según lo que vive la persona y lo que pasa en la isla. */
export function thoughtFor(person: Person, s: WorldState, p: Policies, ev: Set<EventId>, r: () => number): string | null {
  const c: Array<[number, string]> = [];
  const add = (w: number, t: string) => c.push([w, t]);

  if (ev.has('sequia')) add(6, person.pref === 'campo' ? 'Con esta sequía se me secan las matas de maíz 🥵' : '¡Qué calor! El lago casi no tiene agua 🥵');
  if (ev.has('auge')) add(6, person.pref === 'hotel' ? '¡Los hoteles están llenos, hay trabajo para todos! ✈️' : '¡Nunca había visto tantos turistas! ✈️');
  if (s.coberturaAgua < 0.9) {
    add(8, 'Hoy no salió agua de la llave 😟');
    add(5, 'Hicimos fila dos horas por un balde de agua 🪣');
    if (person.edad < 16) add(6, 'Hoy no hubo clase porque la escuela no tiene agua');
  }
  if (s.acuifero < 15 && s.coberturaAgua >= 0.9) add(5, 'Dicen que el pozo está casi seco… ¿qué haremos? 😟');
  if (s.contaminacion > 55) add(5, 'El aire huele a humo 😷');
  if (person.job === 'ninguno' && person.edad >= 16) {
    add(7, 'Sigo buscando trabajo… 😔');
    if (s.bienestar < 0.6) add(5, 'Mi primo se fue de la isla a buscar trabajo. Lo estoy pensando…');
  }
  if (person.pref === 'bosque' && p.tala >= 5) add(6, 'Hoy talamos otra parte del cerro 🪓');
  if (person.pref === 'bosque' && s.bosque < 1200) add(6, 'Si seguimos así, el próximo año no quedarán árboles que cortar');
  if (person.pref === 'pesca' && s.turistas > 30) add(5, 'Los cruceros espantan a los peces 🐟');
  if (person.pref === 'pesca' && s.contaminacion > 45) add(5, 'El agua del puerto está turbia, hoy pesqué poco');
  if (person.pref === 'planta' && s.desal > 1) add(6, '¡La planta ya produce agua para medio pueblo! 💧');
  if (person.pref === 'planta' && s.desal <= 1) add(5, 'Ojalá construyan la planta de agua. Sé cómo hacerla funcionar');
  if (person.pref === 'gobierno' && s.presupuesto < 0) add(8, 'El presupuesto está en rojo. No sé de dónde sacar plata 😰');
  if (person.pref === 'gobierno' && s.presupuesto > 30) add(4, 'Este año nos sobra presupuesto. ¿En qué lo invertimos?');
  if (person.pref === 'escuela' && person.edad >= 16 && s.presupuesto < 0) add(6, 'La escuela no tiene ni para tiza…');
  if (person.edad < 16) add(3, 'En clase aprendimos que el bosque guarda el agua de la lluvia 🌳');
  if (s.renovable > 55) add(3, 'Los molinos hacen que el aire se sienta más limpio 🌬️');
  if (person.energia < 0.2) add(6, 'Ya no me queda energía, necesito dormir 😴');
  if (person.animo > 0.78) {
    add(4, '¡Qué buen día en la isla! ☀️');
    if (person.activity === 'pasear') add(4, 'Nada como el mar al atardecer 🌅');
  }
  if (person.animo < 0.4) add(4, 'Las cosas en la isla no van bien… 😞');
  if (c.length === 0) add(1, person.activity === 'trabajar' ? 'Un día más de trabajo 💪' : 'Qué tranquila está la isla hoy');

  const total = c.reduce((a, [w]) => a + w, 0);
  let x = r() * total;
  for (const [w, t] of c) {
    x -= w;
    if (x <= 0) return t;
  }
  return c[0][1];
}
