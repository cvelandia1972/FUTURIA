// Isla 01: especificación del mundo (datos) y su modelo (ecuaciones).
//
// La especificación sigue el "lenguaje intermedio de mundos" de la propuesta:
// world, variables, actions (políticas), events, visuals. Más adelante el
// World Compiler (IA) producirá especificaciones como esta; por eso todo lo
// que no es ecuación está en datos.
//
// IMPORTANTE: los parámetros son ilustrativos y deben ser revisados por el
// modelador/economista antes de usarse en aula.

import type { EventId, Policies, PolicyKey, WorldState } from './types';

export const PARAMS = {
  anioInicial: 2026,
  bosqueMax: 3000, // ha
  acuiferoMax: 80, // hm³
  lluviaBase: 22, // hm³/año de recarga con bosque completo
  consumoHabitante: 0.0011, // hm³/año por habitante
  consumoTurista: 0.35, // hm³/año por cada mil turistas
  consumoAgricola: 3, // hm³/año
  desalMaxPorInversion: 12, // hm³/año con inversión 100
  desalRetraso: 3, // años en construir plantas
  desalCosto: 0.45, // millones por hm³/año de capacidad
  crecimientoBosque: 0.04, // por año
  emisionHabitante: 0.5, // por cada mil habitantes
  emisionTurista: 0.25, // por cada mil turistas
  limpiezaNatural: 0.25, // fracción de contaminación que se disipa por año
  costoEnergiaLimpia: 4, // millones/año con 100 %
  costoServicios: 0.5, // millones/año por cada mil habitantes
} as const;

export const INITIAL_STATE: WorldState = {
  t: 0,
  poblacion: 12000,
  bosque: 2100,
  acuifero: 55,
  desal: 0,
  contaminacion: 35,
  presupuesto: 20,
  turistas: 25,
  renovable: 20,
  recarga: 0,
  demanda: 0,
  coberturaAgua: 1,
  empleo: 0.9,
  bienestar: 0.7,
  economia: 0,
  eventos: [],
};

export const INITIAL_POLICIES: Policies = {
  tala: 3,
  turismo: 60,
  agua: 0,
  energia: 20,
  impuestos: 20,
};

export interface PolicySpec {
  key: PolicyKey;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  help: string;
}

export interface VariableSpec {
  key: keyof WorldState;
  label: string;
  unit: string;
  /** Rango para normalizar barras e indicadores. */
  min: number;
  max: number;
  /** true si más es mejor (para colorear tendencias). */
  goodUp: boolean;
  format: (v: number) => string;
  help: string;
}

export interface EventSpec {
  id: EventId;
  label: string;
  icon: string;
  duracion: number; // años
  help: string;
}

/** Puente entre números e imagen: qué variable mueve qué efecto en pantalla. */
export interface VisualLink {
  canal: VisualChannel;
  variable: keyof WorldState;
  min: number;
  max: number;
  /** true invierte el mapeo (más variable = menos efecto). */
  invertido?: boolean;
  descripcion: string;
}

export type VisualChannel =
  | 'arboles'
  | 'nivelLago'
  | 'sequedad'
  | 'bruma'
  | 'casas'
  | 'hoteles'
  | 'barcos'
  | 'plantasAgua'
  | 'molinos'
  | 'abandono';

const pct = (v: number) => `${Math.round(v * 100)} %`;
const int = (v: number) => Math.round(v).toLocaleString('es-CO');

export const WORLD = {
  id: 'isla-01',
  nombre: 'Isla 01',
  descripcion:
    'Una isla tropical con un pueblo, un bosque que guarda el agua de la lluvia y un acuífero bajo tierra. ¿Puedes hacer que prospere sin quedarse sin agua?',
  policies: [
    {
      key: 'tala',
      label: 'Tala del bosque',
      min: 0,
      max: 10,
      step: 0.5,
      unit: '% al año',
      help: 'La madera da dinero y empleo, pero el bosque ayuda a que la lluvia recargue el agua subterránea.',
    },
    {
      key: 'turismo',
      label: 'Promoción turística',
      min: 0,
      max: 100,
      step: 5,
      unit: '',
      help: 'Más turistas traen dinero y empleo, pero consumen agua y contaminan.',
    },
    {
      key: 'agua',
      label: 'Inversión en agua',
      min: 0,
      max: 100,
      step: 5,
      unit: '',
      help: 'Construye plantas desalinizadoras. Tardan unos 3 años en estar listas y cuestan cada año.',
    },
    {
      key: 'energia',
      label: 'Energía limpia',
      min: 0,
      max: 100,
      step: 5,
      unit: '%',
      help: 'Molinos y paneles solares reducen la contaminación, pero cuestan. Instalarlos toma unos 2 años.',
    },
    {
      key: 'impuestos',
      label: 'Impuestos',
      min: 5,
      max: 40,
      step: 1,
      unit: '%',
      help: 'Pagan los servicios y las plantas. Si son muy altos, la economía y el ánimo bajan.',
    },
  ] satisfies PolicySpec[],
  variables: [
    { key: 'poblacion', label: 'Población', unit: 'hab.', min: 0, max: 25000, goodUp: true, format: int, help: 'Crece si la gente vive bien; baja si falta agua o trabajo.' },
    { key: 'coberturaAgua', label: 'Agua', unit: '', min: 0, max: 1, goodUp: true, format: pct, help: 'Parte de la demanda de agua que la isla logra cubrir.' },
    { key: 'bosque', label: 'Bosque', unit: 'ha', min: 0, max: 3000, goodUp: true, format: int, help: 'Hectáreas de bosque. Ayuda a recargar el acuífero y atrae turistas.' },
    { key: 'empleo', label: 'Empleo', unit: '', min: 0, max: 1, goodUp: true, format: pct, help: 'Parte de las personas que quieren trabajar y tienen trabajo.' },
    { key: 'contaminacion', label: 'Contaminación', unit: '', min: 0, max: 100, goodUp: false, format: int, help: 'Índice de 0 a 100. Sube con habitantes y turistas; baja con energía limpia.' },
    { key: 'presupuesto', label: 'Presupuesto', unit: 'M', min: -20, max: 80, goodUp: true, format: (v) => `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(1)} M`, help: 'Dinero del gobierno de la isla. Si se acaba, los servicios empeoran.' },
    { key: 'bienestar', label: 'Bienestar', unit: '', min: 0, max: 1, goodUp: true, format: pct, help: 'Qué tan bien vive la gente: agua, empleo, aire limpio y servicios.' },
    { key: 'acuifero', label: 'Acuífero', unit: 'hm³', min: 0, max: 80, goodUp: true, format: (v) => `${v.toFixed(1)} hm³`, help: 'Agua dulce guardada bajo tierra. Se recarga con la lluvia.' },
    { key: 'turistas', label: 'Turistas', unit: 'mil/año', min: 0, max: 60, goodUp: true, format: (v) => `${v.toFixed(1)} mil`, help: 'Miles de visitantes por año.' },
  ] satisfies VariableSpec[],
  events: [
    { id: 'sequia', label: 'Sequía', icon: '☀️', duracion: 1.5, help: 'Llueve mucho menos durante un año y medio, y hay incendios en el bosque.' },
    { id: 'huracan', label: 'Huracán', icon: '🌀', duracion: 0.5, help: 'Derriba árboles, daña el pueblo y espanta a los turistas por unos meses.' },
    { id: 'auge', label: 'Auge turístico', icon: '✈️', duracion: 2, help: 'La isla se pone de moda: llegan muchos más turistas durante dos años.' },
  ] satisfies EventSpec[],
  visuals: [
    { canal: 'arboles', variable: 'bosque', min: 0, max: 3000, descripcion: 'Cantidad de árboles' },
    { canal: 'nivelLago', variable: 'acuifero', min: 0, max: 80, descripcion: 'Nivel del lago y del río' },
    { canal: 'sequedad', variable: 'coberturaAgua', min: 0.5, max: 1, invertido: true, descripcion: 'Pasto amarillo y campos secos' },
    { canal: 'bruma', variable: 'contaminacion', min: 10, max: 100, descripcion: 'Bruma gris sobre la isla' },
    { canal: 'casas', variable: 'poblacion', min: 0, max: 25000, descripcion: 'Casas del pueblo' },
    { canal: 'hoteles', variable: 'turistas', min: 0, max: 60, descripcion: 'Hoteles en la playa' },
    { canal: 'barcos', variable: 'turistas', min: 0, max: 60, descripcion: 'Barcos y cruceros' },
    { canal: 'molinos', variable: 'renovable', min: 0, max: 100, descripcion: 'Molinos de viento y paneles solares' },
    { canal: 'plantasAgua', variable: 'desal', min: 0, max: 12, descripcion: 'Plantas desalinizadoras' },
    { canal: 'abandono', variable: 'empleo', min: 0.6, max: 1, invertido: true, descripcion: 'Casas abandonadas' },
  ] satisfies VisualLink[],
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Avanza el mundo dt años (System Dynamics, integración de Euler).
 * Función pura: no modifica `s`, devuelve un estado nuevo.
 */
export function step(s: WorldState, p: Policies, dt: number): WorldState {
  const P = PARAMS;
  const activo = (id: EventId) => s.eventos.some((e) => e.id === id);

  // --- Factores de eventos
  const factorLluvia = activo('sequia') ? 0.35 : 1;
  const incendio = activo('sequia') ? 0.05 : 0; // fracción de bosque por año
  const factorTurismo = (activo('auge') ? 1.9 : 1) * (activo('huracan') ? 0.5 : 1);

  // --- Agua
  const recarga = P.lluviaBase * factorLluvia * (0.45 + 0.55 * (s.bosque / P.bosqueMax));
  const demanda =
    s.poblacion * P.consumoHabitante * (1 - 0.3 * (p.agua / 100)) + s.turistas * P.consumoTurista + P.consumoAgricola;
  const deficit = Math.max(0, demanda - s.desal);
  // Si el acuífero está casi vacío, solo se puede extraer lo que entra.
  const disponible = s.acuifero / dt + recarga;
  const extraccion = Math.min(deficit, s.acuifero > 1 ? disponible : recarga);
  const coberturaAgua = demanda > 0 ? clamp((s.desal + extraccion) / demanda, 0, 1) : 1;
  const desalObjetivo = (p.agua / 100) * P.desalMaxPorInversion;
  const dDesal = (desalObjetivo - s.desal) / P.desalRetraso;

  // --- Bosque (crecimiento logístico menos tala e incendios)
  const crecimiento = P.crecimientoBosque * s.bosque * (1 - s.bosque / P.bosqueMax);
  const talado = (p.tala / 100) * s.bosque;
  const dBosque = crecimiento - talado - incendio * s.bosque;

  // --- Turismo: busca un nivel según promoción y atractivo, con un año de retraso
  const atractivo =
    clamp(0.2 + 0.55 * (s.bosque / P.bosqueMax) + 0.25 * (1 - s.contaminacion / 100), 0, 1.2) *
    Math.sqrt(coberturaAgua);
  const turistasObjetivo = (8 + 45 * (p.turismo / 100)) * atractivo * factorTurismo;
  const dTuristas = turistasObjetivo - s.turistas;

  // --- Economía (millones por año)
  const madera = talado * 0.05;
  const frenoImpuestos = 1 - 0.8 * Math.max(0, p.impuestos - 15) / 100;
  const economia =
    ((s.poblacion / 1000) * 2 + s.turistas * 0.8 + madera) * frenoImpuestos * (0.6 + 0.4 * coberturaAgua);
  const ingresos = (p.impuestos / 100) * economia;
  const gastos =
    (s.poblacion / 1000) * P.costoServicios +
    s.desal * P.desalCosto +
    (s.renovable / 100) * P.costoEnergiaLimpia;
  const dPresupuesto = ingresos - gastos;

  // --- Empleo
  const puestos = (s.poblacion / 1000) * 0.2 + s.turistas * 0.09 + p.tala * 0.12 + s.desal * 0.03;
  const empleo = clamp(puestos / ((s.poblacion / 1000) * 0.45), 0, 1);

  // --- Contaminación
  const emisiones =
    ((s.poblacion / 1000) * P.emisionHabitante + s.turistas * P.emisionTurista) *
    (1 - 0.8 * (s.renovable / 100));
  const dRenovable = (p.energia - s.renovable) / 2; // 2 años en instalar
  const dContaminacion = emisiones - P.limpiezaNatural * s.contaminacion;

  // --- Bienestar y población
  const servicios = s.presupuesto > 0 ? 1 : 0.4;
  const bienestar = clamp(
    0.4 * coberturaAgua * coberturaAgua +
      0.2 * empleo +
      0.2 * (1 - s.contaminacion / 100) +
      0.2 * servicios -
      0.4 * Math.max(0, p.impuestos - 25) / 100,
    0,
    1,
  );
  // Crecen si se vive bien; emigran si falta agua.
  const dPoblacion = s.poblacion * (0.06 * (bienestar - 0.78) - 0.06 * (1 - coberturaAgua));

  // --- Daños instantáneos del huracán se aplican en triggerEvent(); aquí solo el tiempo
  const eventos = s.eventos
    .map((e) => ({ ...e, restante: e.restante - dt }))
    .filter((e) => e.restante > 0);

  return {
    t: s.t + dt,
    poblacion: Math.max(0, s.poblacion + dPoblacion * dt),
    bosque: clamp(s.bosque + dBosque * dt, 0, P.bosqueMax),
    acuifero: clamp(s.acuifero + (recarga - extraccion) * dt, 0, P.acuiferoMax),
    desal: Math.max(0, s.desal + dDesal * dt),
    contaminacion: clamp(s.contaminacion + dContaminacion * dt, 0, 100),
    presupuesto: s.presupuesto + dPresupuesto * dt,
    turistas: Math.max(0, s.turistas + dTuristas * dt),
    renovable: clamp(s.renovable + dRenovable * dt, 0, 100),
    recarga,
    demanda,
    coberturaAgua,
    empleo,
    bienestar,
    economia,
    eventos,
  };
}

/** Provoca un evento. Algunos tienen daños inmediatos. */
export function triggerEvent(s: WorldState, id: EventId): WorldState {
  const spec = WORLD.events.find((e) => e.id === id)!;
  const otros = s.eventos.filter((e) => e.id !== id);
  const next: WorldState = { ...s, eventos: [...otros, { id, restante: spec.duracion }] };
  if (id === 'huracan') {
    next.bosque = s.bosque * 0.88;
    next.presupuesto = s.presupuesto - 6;
    next.turistas = s.turistas * 0.7;
  }
  return next;
}
