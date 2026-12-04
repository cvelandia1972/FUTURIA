// Tipos del núcleo de simulación de FUTURIA.
// Este módulo NO depende de Three.js ni del navegador: es lógica pura.
// Así la misma simulación puede alimentar la web (Three.js), un servidor
// o, más adelante, un cliente en Unreal (ver docs/arquitectura.md).

/** Las "condiciones" que la persona cambia con los controles. */
export interface Policies {
  /** Tala de bosque permitida, % del bosque por año (0 a 10). */
  tala: number;
  /** Promoción turística, 0 a 100. */
  turismo: number;
  /** Inversión en agua (desalinización y reciclaje), 0 a 100. */
  agua: number;
  /** Energía limpia (solar y eólica), % de la matriz, 0 a 100. */
  energia: number;
  /** Impuestos, % de la economía (5 a 40). */
  impuestos: number;
}

export type PolicyKey = keyof Policies;

/** Evento activo con su tiempo restante, en años. */
export interface ActiveEvent {
  id: EventId;
  restante: number;
}

export type EventId = 'sequia' | 'huracan' | 'auge';

/** Estado completo del mundo en un instante. Solo números: fácil de guardar, copiar y comparar. */
export interface WorldState {
  /** Años transcurridos desde el inicio. */
  t: number;
  poblacion: number; // habitantes
  bosque: number; // hectáreas
  acuifero: number; // hm³ de agua dulce subterránea
  desal: number; // capacidad instalada de desalinización, hm³/año
  contaminacion: number; // índice 0 a 100
  presupuesto: number; // millones
  turistas: number; // miles por año
  renovable: number; // % de energía limpia ya instalada (sigue a la política con retraso)
  // Derivadas (se recalculan en cada paso, se guardan para la interfaz)
  recarga: number; // hm³/año que entra al acuífero
  demanda: number; // hm³/año que pide la isla
  coberturaAgua: number; // 0 a 1
  empleo: number; // 0 a 1
  bienestar: number; // 0 a 1
  economia: number; // millones/año
  eventos: ActiveEvent[];
}

export interface Snapshot {
  t: number;
  state: WorldState;
}
