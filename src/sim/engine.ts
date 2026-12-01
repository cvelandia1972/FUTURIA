// Motor de universos: guarda varias versiones (ramas) del mismo mundo,
// cada una con sus políticas e historia. "Crear versión" copia el presente
// de una rama para probar otras decisiones desde ese punto.

import { INITIAL_POLICIES, INITIAL_STATE, step, triggerEvent } from './isla01';
import type { Dilemma } from './dilemmas';
import { detectConsequences } from './insights';
import type { EventId, Policies, Snapshot, WorldState } from './types';

export interface Branch {
  id: string;
  nombre: string;
  color: string;
  state: WorldState;
  policies: Policies;
  history: Snapshot[];
  /** Momento (años) en que nació de otra rama. */
  desde: number;
  log: LogEntry[];
  /** Dilemas ya respondidos en esta versión del mundo. */
  dilemas: string[];
}

export interface LogEntry {
  t: number;
  texto: string;
  tipo: 'decision' | 'evento' | 'consecuencia';
}

const COLORS = ['#2fb3a5', '#f2a541', '#c06bd6', '#5b8def'];
const NAMES = ['A', 'B', 'C', 'D'];
export const MAX_BRANCHES = 4;
export const DT = 1 / 12; // un mes

export class Universe {
  branches: Branch[] = [];
  activeId: string;

  constructor() {
    const b = this.makeBranch(structuredClone(INITIAL_STATE), { ...INITIAL_POLICIES }, 0, []);
    // Calcula derivadas iniciales sin avanzar el tiempo
    b.state = { ...step(b.state, b.policies, 1e-6), t: 0 };
    b.history = [{ t: 0, state: b.state }];
    this.activeId = b.id;
  }

  get active(): Branch {
    return this.branches.find((b) => b.id === this.activeId)!;
  }

  private makeBranch(state: WorldState, policies: Policies, desde: number, history: Snapshot[]): Branch {
    const i = this.branches.length;
    const b: Branch = {
      id: `u${i}`,
      nombre: `Universo ${NAMES[i]}`,
      color: COLORS[i],
      state,
      policies,
      history: history.map((h) => ({ t: h.t, state: h.state })),
      desde,
      log: [],
      dilemas: [],
    };
    this.branches.push(b);
    return b;
  }

  canFork(): boolean {
    return this.branches.length < MAX_BRANCHES;
  }

  /** Crea una nueva versión del mundo a partir del presente de la rama activa. */
  fork(): Branch | null {
    if (!this.canFork()) return null;
    const src = this.active;
    const b = this.makeBranch(structuredClone(src.state), { ...src.policies }, src.state.t, src.history);
    b.dilemas = [...src.dilemas];
    b.log.push({ t: src.state.t, tipo: 'decision', texto: `Nace ${b.nombre} como copia de ${src.nombre}.` });
    this.activeId = b.id;
    return b;
  }

  setPolicy<K extends keyof Policies>(key: K, value: Policies[K]) {
    this.active.policies[key] = value;
  }

  trigger(id: EventId) {
    const b = this.active;
    b.state = triggerEvent(b.state, id);
  }

  /** Aplica la opción elegida de un dilema en la versión activa. */
  resolveDilemma(d: Dilemma, option: 0 | 1) {
    const b = this.active;
    const o = d.opciones[option];
    const r = o.apply(b.state, b.policies);
    b.state = r.s;
    b.policies = r.p;
    b.dilemas.push(d.id);
    b.log.push({ t: b.state.t, tipo: 'decision', texto: `${d.quien}: ${o.resultado}` });
  }

  /** Avanza un mes la rama activa. Devuelve los mensajes de consecuencias nuevos. */
  tick(): LogEntry[] {
    const b = this.active;
    const prev = b.state;
    b.state = step(prev, b.policies, DT);
    b.history.push({ t: b.state.t, state: b.state });
    const nuevos = detectConsequences(prev, b.state, b.policies);
    b.log.push(...nuevos);
    return nuevos;
  }
}
