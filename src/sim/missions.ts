// Misiones de aprendizaje: "El agua como un tanque".
//
// Objetivo general (10 a 14 años): entender que un tanque cambia según la
// diferencia entre lo que entra y lo que sale, y usarlo para calcular,
// predecir y decidir. Cada misión sigue el ciclo predice → experimenta →
// observa → explica. Es lógica pura: la interfaz solo muestra los pasos.

import type { EventId, Policies, WorldState } from './types';

/** Flujos del tanque (hm³ por año). */
export interface TankFlows {
  lluvia: number; // lluvia que se filtra (depende del bosque)
  planta: number; // agua del mar que produce la planta (solo la que se usa)
  casas: number;
  turistas: number;
  campos: number;
  entra: number;
  sale: number;
  cambio: number; // entra − sale
  nivel: number; // hm³ en el tanque
  capacidad: number;
  /** Años hasta vaciarse al ritmo actual (Infinity si no baja). */
  aniosRestantes: number;
}

export function tankFlows(s: WorldState, p: Policies, consumoHabitante: number, consumoTurista: number, consumoAgricola: number, capacidad: number): TankFlows {
  const casas = s.poblacion * consumoHabitante * (1 - 0.3 * (p.agua / 100));
  const turistas = s.turistas * consumoTurista;
  const campos = consumoAgricola;
  const sale = casas + turistas + campos;
  const planta = Math.min(s.desal, sale);
  const lluvia = s.recarga;
  const entra = lluvia + planta;
  const cambio = entra - sale;
  return {
    lluvia,
    planta,
    casas,
    turistas,
    campos,
    entra,
    sale,
    cambio,
    nivel: s.acuifero,
    capacidad,
    aniosRestantes: cambio < -0.05 ? s.acuifero / -cambio : Infinity,
  };
}

/** Lo que un paso puede consultar para saber si se cumplió. */
export interface MissionCtx {
  s: WorldState;
  p: Policies;
  f: TankFlows;
  /** Estado y flujos cuando empezó el paso. */
  s0: WorldState;
  f0: TankFlows;
  /** Meses seguidos con el tanque sin bajar (lo lleva la interfaz). */
  mesesEquilibrio: number;
  eventos: EventId[];
}

export type Step =
  | {
      tipo: 'pregunta';
      texto: string;
      opciones: string[];
      /** Índice correcto según el mundo; null = no hay correcta (es una predicción o una elección). */
      correcta: (c: MissionCtx) => number | null;
      bien: string;
      mal: (c: MissionCtx) => string;
    }
  | {
      tipo: 'numero';
      texto: string;
      pista: string;
      unidad: string;
      respuesta: (c: MissionCtx) => number;
      tolerancia: number;
      explicacion: (c: MissionCtx) => string;
    }
  | {
      tipo: 'accion';
      texto: string;
      cumplida: (c: MissionCtx) => boolean;
      progreso?: (c: MissionCtx) => string;
    }
  | {
      tipo: 'resultado';
      texto: (c: MissionCtx) => string;
    }
  | {
      tipo: 'aprendiste';
      texto: string;
    }
  | {
      tipo: 'reflexion';
      texto: string;
    };

export interface Mission {
  id: string;
  titulo: string;
  objetivo: string;
  pasos: Step[];
}

const f1 = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmt = f1;

export const MISSIONS: Mission[] = [
  {
    id: 'leer',
    titulo: 'Leer el tanque',
    objetivo: 'Entender que el tanque cambia según lo que entra menos lo que sale.',
    pasos: [
      {
        tipo: 'pregunta',
        texto: 'Mira el tanque de agua de la isla. Hoy, ¿entra más agua de la que sale, o sale más de la que entra?',
        opciones: ['Entra más de la que sale', 'Sale más de la que entra', 'Entra lo mismo que sale'],
        correcta: (c) => (c.f.cambio > 0.3 ? 0 : c.f.cambio < -0.3 ? 1 : 2),
        bien: '¡Exacto! Las flechas de salida son más gruesas que las de entrada.',
        mal: (c) => `Revisa las flechas: entran ${f1(c.f.entra)} hm³ y salen ${f1(c.f.sale)} hm³ cada año.`,
      },
      {
        tipo: 'numero',
        texto: '¿Cuánto cambia el tanque en un año?',
        pista: 'Resta: lo que entra − lo que sale. Si sale más, el resultado es negativo.',
        unidad: 'hm³ por año',
        respuesta: (c) => c.f.cambio,
        tolerancia: 0.6,
        explicacion: (c) => `${f1(c.f.entra)} − ${f1(c.f.sale)} = ${f1(c.f.cambio)} hm³ por año.`,
      },
      {
        tipo: 'numero',
        texto: 'Si todo sigue igual, ¿en cuántos años se vacía el tanque?',
        pista: 'Divide el agua que hay en el tanque entre lo que pierde cada año.',
        unidad: 'años',
        respuesta: (c) => (Number.isFinite(c.f.aniosRestantes) ? c.f.aniosRestantes : 99),
        tolerancia: 1,
        explicacion: (c) => `${f1(c.f.nivel)} ÷ ${f1(-c.f.cambio)} ≈ ${Math.round(c.f.aniosRestantes)} años.`,
      },
      {
        tipo: 'accion',
        texto: 'Pulsa Jugar y deja pasar 2 años sin cambiar nada. ¿El tanque baja como calculaste?',
        cumplida: (c) => c.s.t >= c.s0.t + 2,
        progreso: (c) => `Han pasado ${f1(c.s.t - c.s0.t)} de 2 años. El tanque pasó de ${f1(c.s0.acuifero)} a ${f1(c.s.acuifero)} hm³.`,
      },
      {
        tipo: 'resultado',
        texto: (c) =>
          `En 2 años el tanque bajó ${f1(c.s0.acuifero - c.s.acuifero)} hm³. Con tu cálculo esperabas unos ${f1(-c.f0.cambio * 2)} hm³. Si no es igual es porque la isla cambió un poco: llegó gente nueva y se taló bosque.`,
      },
      {
        tipo: 'aprendiste',
        texto: 'Un tanque cambia según la diferencia entre lo que entra y lo que sale. Si sale más de lo que entra, baja casi lo mismo cada año, y con una división puedes calcular cuándo se acaba.',
      },
    ],
  },
  {
    id: 'esponja',
    titulo: 'El bosque, una esponja',
    objetivo: 'Descubrir que el bosque aumenta el agua que entra al tanque.',
    pasos: [
      {
        tipo: 'pregunta',
        texto: 'Predice: si dejas de talar el bosque, ¿qué pasará con la lluvia que entra al tanque?',
        opciones: ['Aumentará', 'Disminuirá', 'No cambiará'],
        correcta: () => null,
        bien: 'Anotado. Ahora compruébalo.',
        mal: () => 'Anotado. Ahora compruébalo.',
      },
      {
        tipo: 'accion',
        texto: 'Pon la tala del bosque en 0 y deja pasar 4 años.',
        cumplida: (c) => c.p.tala === 0 && c.s.t >= c.s0.t + 4,
        progreso: (c) => (c.p.tala !== 0 ? 'Primero baja la tala a 0 en Condiciones.' : `Van ${f1(c.s.t - c.s0.t)} de 4 años. Lluvia que entra: ${f1(c.f.lluvia)} hm³ por año.`),
      },
      {
        tipo: 'resultado',
        texto: (c) =>
          `La lluvia que entra al tanque pasó de ${f1(c.f0.lluvia)} a ${f1(c.f.lluvia)} hm³ por año. El bosque pasó de ${Math.round(c.s0.bosque)} a ${Math.round(c.s.bosque)} hectáreas.`,
      },
      {
        tipo: 'aprendiste',
        texto: 'El bosque funciona como una esponja: sus raíces y hojas frenan la lluvia y la dejan filtrar hacia el tanque. Sin árboles, el agua corre al mar. Por eso cuidar el bosque es aumentar una entrada.',
      },
    ],
  },
  {
    id: 'equilibrio',
    titulo: 'Equilibrar el tanque',
    objetivo: 'Usar entradas y salidas para que el tanque deje de bajar.',
    pasos: [
      {
        tipo: 'pregunta',
        texto: '¿Qué puedes hacer para que el tanque deje de bajar? Elige la idea que vas a probar.',
        opciones: ['Que entre más agua (bosque, planta de agua)', 'Que salga menos agua (menos turistas)', 'Las dos cosas'],
        correcta: () => null,
        bien: 'Buena idea. Mira las condiciones de la izquierda y pruébala.',
        mal: () => 'Buena idea. Mira las condiciones de la izquierda y pruébala.',
      },
      {
        tipo: 'accion',
        texto: 'Logra que lo que entra sea igual o mayor que lo que sale durante un año completo.',
        cumplida: (c) => c.mesesEquilibrio >= 12,
        progreso: (c) =>
          c.f.cambio >= 0
            ? `¡El tanque no baja! Llevas ${c.mesesEquilibrio} de 12 meses en equilibrio.`
            : `Todavía sale más de lo que entra: faltan ${f1(-c.f.cambio)} hm³ por año. Recuerda que la planta tarda unos 3 años en construirse.`,
      },
      {
        tipo: 'aprendiste',
        texto: 'Cuando entra lo mismo que sale, el nivel no cambia: eso es el equilibrio. Funciona igual en un tanque, en una alcancía o en la población de un país.',
      },
    ],
  },
  {
    id: 'sequia',
    titulo: 'La sequía',
    objetivo: 'Ver cómo un cambio en una entrada afecta al tanque.',
    pasos: [
      {
        tipo: 'pregunta',
        texto: 'En una sequía llueve mucho menos. Predice: ¿qué le pasará a la lluvia que entra al tanque?',
        opciones: ['Baja a la mitad', 'Baja a un tercio', 'No cambia'],
        correcta: () => 1,
        bien: '¡Bien! En la sequía entra solo un tercio de la lluvia.',
        mal: () => 'En la sequía de la isla entra solo un tercio de la lluvia normal. Ahora lo verás.',
      },
      {
        tipo: 'accion',
        texto: 'Provoca una sequía (panel de la derecha) y mira el tanque.',
        cumplida: (c) => c.eventos.includes('sequia'),
      },
      {
        tipo: 'numero',
        texto: 'Lee el tanque: ¿cuánta lluvia entra ahora por año?',
        pista: 'Es el número de la flecha azul de lluvia.',
        unidad: 'hm³ por año',
        respuesta: (c) => c.f.lluvia,
        tolerancia: 0.6,
        explicacion: (c) => `Entran ${f1(c.f.lluvia)} hm³ por año, antes entraban ${f1(c.f0.lluvia)}.`,
      },
      {
        tipo: 'aprendiste',
        texto: 'Cuando una entrada baja, el tanque baja más rápido. Por eso conviene tener el tanque alto y varias entradas (bosque y planta) antes de que llegue una sequía.',
      },
    ],
  },
  {
    id: 'reto',
    titulo: 'Reto final',
    objetivo: 'Usar todo lo aprendido para que el agua dure.',
    pasos: [
      {
        tipo: 'accion',
        texto: 'Llega a 2046 con agua para todos y al menos 20 hm³ en el tanque. Puedes crear versiones del mundo para probar caminos.',
        cumplida: (c) => c.s.t >= 20 - 1e-6 && c.s.coberturaAgua > 0.95 && c.s.acuifero >= 20,
        progreso: (c) =>
          `Año ${2026 + Math.floor(c.s.t)}. Tanque: ${f1(c.s.acuifero)} hm³. ${c.f.cambio >= 0 ? 'No está bajando.' : `Baja ${f1(-c.f.cambio)} hm³ por año.`}`,
      },
      {
        tipo: 'reflexion',
        texto: 'Escribe en una o dos frases: ¿qué decisión fue la más importante para cuidar el agua, y por qué?',
      },
      {
        tipo: 'aprendiste',
        texto: 'Usaste el modelo del tanque para tomar decisiones: medir lo que entra y lo que sale, predecir y comprobar. Ese mismo razonamiento sirve para el dinero, la energía o la basura.',
      },
    ],
  },
];
