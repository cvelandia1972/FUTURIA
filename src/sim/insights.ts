// Mensajes de "¿por qué pasó esto?": detectan cuándo una variable cruza un
// umbral y explican la causa con lenguaje sencillo. Más adelante la IA
// podrá redactar explicaciones más ricas usando estas mismas señales.

import { PARAMS } from './isla01';
import type { LogEntry } from './engine';
import type { Policies, WorldState } from './types';

type Rule = {
  /** true cuando la condición se cumple en el estado. */
  when: (s: WorldState, p: Policies) => boolean;
  texto: (s: WorldState, p: Policies) => string;
};

const RULES: Rule[] = [
  {
    when: (s) => s.demanda - s.desal > s.recarga * 1.05 && s.acuifero < 45,
    texto: (s) => {
      const neto = s.demanda - s.desal - s.recarga;
      const anios = neto > 0 ? Math.max(0, s.acuifero / neto) : Infinity;
      return `El acuífero está bajando: la isla usa ${(s.demanda - s.desal).toFixed(1)} hm³ al año y la lluvia solo repone ${s.recarga.toFixed(1)}. A este ritmo queda agua para unos ${Math.round(anios)} años.`;
    },
  },
  {
    when: (s) => s.coberturaAgua < 0.9,
    texto: () => 'Falta agua: el acuífero ya no alcanza y hay barrios con racionamiento. La gente empieza a irse de la isla.',
  },
  {
    when: (s) => s.bosque < PARAMS.bosqueMax * 0.4,
    texto: () => 'Queda menos de la mitad del bosque original. Sin árboles, la lluvia se escurre al mar en vez de recargar el agua subterránea.',
  },
  {
    when: (s) => s.contaminacion > 60,
    texto: (s) =>
      `El aire está muy contaminado (${Math.round(s.contaminacion)}/100). Con solo ${Math.round(s.renovable)} % de energía limpia instalada, cada turista y cada habitante suman humo.`,
  },
  {
    when: (s) => s.presupuesto < 0,
    texto: () => 'El gobierno se quedó sin dinero: los servicios empeoran y el bienestar baja. Puedes subir impuestos o recortar gastos.',
  },
  {
    when: (s) => s.empleo < 0.75,
    texto: () => 'Hay mucho desempleo. Sin turismo ni otras fuentes de trabajo, las familias jóvenes se van a buscar empleo afuera.',
  },
  {
    when: (s) => s.desal > 3,
    texto: (s) => `Las plantas desalinizadoras ya producen ${s.desal.toFixed(1)} hm³ al año: menos presión sobre el acuífero, pero cuestan ${(s.desal * PARAMS.desalCosto).toFixed(1)} M al año.`,
  },
  {
    when: (s) => s.bienestar > 0.8,
    texto: () => 'La isla vive un buen momento: hay agua, trabajo y aire limpio. Llegan nuevas familias.',
  },
];

/** Devuelve los mensajes de las reglas que empezaron a cumplirse en este paso. */
export function detectConsequences(prev: WorldState, next: WorldState, p: Policies): LogEntry[] {
  const out: LogEntry[] = [];
  for (const r of RULES) {
    if (!r.when(prev, p) && r.when(next, p)) {
      out.push({ t: next.t, tipo: 'consecuencia', texto: r.texto(next, p) });
    }
  }
  return out;
}
