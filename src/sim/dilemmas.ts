// Dilemas: un habitante le pide algo a quien juega. Cada opción cambia
// condiciones o el estado del mundo, y el ánimo de la gente. Son datos:
// más adelante la IA podrá proponer dilemas nuevos con esta misma forma.

import type { Policies, WorldState } from './types';

export interface DilemmaOption {
  label: string;
  /** Lo que se verá, en una línea, antes de decidir. */
  pista: string;
  apply: (s: WorldState, p: Policies) => { s: WorldState; p: Policies };
  /** Ánimo extra (o menos) para la gente durante unos días. */
  animo: number;
  /** Lo que se cuenta en la bitácora. */
  resultado: string;
}

export interface Dilemma {
  id: string;
  quien: string; // nombre de un personaje destacado
  pregunta: string;
  cuando: (s: WorldState, p: Policies) => boolean;
  opciones: [DilemmaOption, DilemmaOption];
}

const same = (s: WorldState, p: Policies) => ({ s, p });

export const DILEMMAS: Dilemma[] = [
  {
    id: 'cruceros',
    quien: 'Rosa',
    pregunta: 'Los cruceros espantan a los peces y ensucian el puerto. ¿Limitamos la llegada de turistas?',
    cuando: (s) => s.turistas > 18,
    opciones: [
      {
        label: 'Sí, menos cruceros',
        pista: 'Promoción turística baja a 30. Más peces, menos dinero.',
        apply: (s, p) => ({ s: { ...s, contaminacion: Math.max(0, s.contaminacion - 4) }, p: { ...p, turismo: Math.min(p.turismo, 30) } }),
        animo: 0.05,
        resultado: 'Limitaste los cruceros. Los pescadores celebran; los hoteles, no tanto.',
      },
      {
        label: 'No, el turismo da trabajo',
        pista: 'Todo sigue igual. Los pescadores se molestan.',
        apply: same,
        animo: -0.04,
        resultado: 'Mantuviste los cruceros. Rosa dice que el puerto ya no es lo que era.',
      },
    ],
  },
  {
    id: 'maderera',
    quien: 'Iván',
    pregunta: 'Una empresa maderera ofrece $10 M por talar el cerro norte. ¿Aceptamos?',
    cuando: (s) => s.bosque > 1200,
    opciones: [
      {
        label: 'Aceptar el dinero',
        pista: 'Presupuesto +$10 M, pero se pierden 350 ha de bosque.',
        apply: (s, p) => ({ s: { ...s, presupuesto: s.presupuesto + 10, bosque: Math.max(0, s.bosque - 350) }, p }),
        animo: 0.02,
        resultado: 'Vendiste el cerro norte: +$10 M y 350 ha menos de bosque.',
      },
      {
        label: 'Proteger el cerro',
        pista: 'El bosque se queda. No entra ese dinero.',
        apply: same,
        animo: 0.03,
        resultado: 'Protegiste el cerro norte. El bosque sigue guardando el agua.',
      },
    ],
  },
  {
    id: 'siembra',
    quien: 'Tomás',
    pregunta: '¡Los niños de la escuela queremos sembrar árboles este sábado! ¿Nos ayudas con las semillas?',
    cuando: () => true,
    opciones: [
      {
        label: 'Sí, ¡a sembrar!',
        pista: 'Cuesta $1 M. Se siembran 120 ha y la gente se anima.',
        apply: (s, p) => ({ s: { ...s, presupuesto: s.presupuesto - 1, bosque: s.bosque + 120 }, p }),
        animo: 0.1,
        resultado: 'Los niños sembraron 120 ha de árboles. ¡La isla entera ayudó!',
      },
      {
        label: 'Ahora no hay plata',
        pista: 'No cuesta nada, pero los niños se desaniman.',
        apply: same,
        animo: -0.03,
        resultado: 'No hubo siembra. Tomás guardó las semillas para otro año.',
      },
    ],
  },
  {
    id: 'piscinas',
    quien: 'Mateo',
    pregunta: 'Los hoteles piden más agua para llenar sus piscinas. Dicen que si no, los turistas se van.',
    cuando: (s) => s.turistas > 15,
    opciones: [
      {
        label: 'Darles el agua',
        pista: 'Turistas contentos, pero el acuífero pierde 4 hm³.',
        apply: (s, p) => ({ s: { ...s, acuifero: Math.max(0, s.acuifero - 4), turistas: s.turistas + 3 }, p }),
        animo: 0.01,
        resultado: 'Los hoteles llenaron sus piscinas. El acuífero bajó 4 hm³.',
      },
      {
        label: 'El agua es para la gente',
        pista: 'El acuífero se cuida. Llegan menos turistas.',
        apply: (s, p) => ({ s: { ...s, turistas: Math.max(0, s.turistas - 3) }, p }),
        animo: 0.04,
        resultado: 'Priorizaste el agua de las casas. Algunos turistas cancelaron.',
      },
    ],
  },
  {
    id: 'festival',
    quien: 'Marta',
    pregunta: '¿Organizamos el Festival del Mar? Atrae turistas y alegra a todos, pero cuesta.',
    cuando: (s) => s.presupuesto > 2,
    opciones: [
      {
        label: '¡Hagamos el festival!',
        pista: 'Cuesta $3 M. Más turistas y mucho ánimo por unos días.',
        apply: (s, p) => ({ s: { ...s, presupuesto: s.presupuesto - 3, turistas: s.turistas + 4 }, p }),
        animo: 0.15,
        resultado: '¡El Festival del Mar fue un éxito! Música, comida y turistas.',
      },
      {
        label: 'Mejor ahorrar',
        pista: 'El presupuesto se cuida. No hay fiesta este año.',
        apply: same,
        animo: -0.02,
        resultado: 'No hubo festival. El dinero se quedó en la alcaldía.',
      },
    ],
  },
  {
    id: 'planta',
    quien: 'Valentina',
    pregunta: 'El acuífero está bajando. Si empezamos hoy la planta desalinizadora, en 3 años tendremos agua del mar.',
    cuando: (s, p) => s.acuifero < 40 && p.agua < 40,
    opciones: [
      {
        label: 'Empezar la planta',
        pista: 'Inversión en agua sube a 50. Cuesta cada año.',
        apply: (s, p) => ({ s, p: { ...p, agua: Math.max(p.agua, 50) } }),
        animo: 0.05,
        resultado: 'Empezó la construcción de la planta desalinizadora.',
      },
      {
        label: 'Todavía no',
        pista: 'No se gasta ahora. El acuífero sigue bajando.',
        apply: same,
        animo: -0.02,
        resultado: 'La planta quedó para después. Valentina está preocupada.',
      },
    ],
  },
  {
    id: 'impuestos',
    quien: 'Marta',
    pregunta: 'No alcanza el presupuesto para los servicios. ¿Subimos los impuestos?',
    cuando: (s, p) => s.presupuesto < 3 && p.impuestos < 30,
    opciones: [
      {
        label: 'Subir impuestos',
        pista: 'Impuestos +5 puntos. Hay plata, pero a nadie le gusta.',
        apply: (s, p) => ({ s, p: { ...p, impuestos: Math.min(40, p.impuestos + 5) } }),
        animo: -0.05,
        resultado: 'Subiste los impuestos 5 puntos para pagar los servicios.',
      },
      {
        label: 'Recortar energía limpia',
        pista: 'Energía limpia −20. Se ahorra, pero sube el humo.',
        apply: (s, p) => ({ s, p: { ...p, energia: Math.max(0, p.energia - 20) } }),
        animo: -0.02,
        resultado: 'Recortaste la energía limpia para ahorrar.',
      },
    ],
  },
  {
    id: 'pescadores-sin-trabajo',
    quien: 'Samuel',
    pregunta: 'Muchos vecinos están sin trabajo. ¿Abrimos un programa de empleo para limpiar playas y cuidar el bosque?',
    cuando: (s) => s.empleo < 0.8,
    opciones: [
      {
        label: 'Sí, contratar vecinos',
        pista: 'Cuesta $2 M. Baja la contaminación y la gente se anima.',
        apply: (s, p) => ({ s: { ...s, presupuesto: s.presupuesto - 2, contaminacion: Math.max(0, s.contaminacion - 6), bosque: s.bosque + 40 }, p }),
        animo: 0.08,
        resultado: 'Abriste un programa de empleo verde: playas más limpias y vecinos con trabajo.',
      },
      {
        label: 'No hay presupuesto',
        pista: 'Nada cambia. El desempleo sigue.',
        apply: same,
        animo: -0.05,
        resultado: 'No hubo programa de empleo. Algunas familias piensan en irse.',
      },
    ],
  },
];

/** Elige el próximo dilema que aplica y que no se ha hecho. */
export function nextDilemma(s: WorldState, p: Policies, done: Set<string>): Dilemma | null {
  // Primero los urgentes (los que dependen de una crisis), luego los demás
  const urgent = ['planta', 'impuestos', 'pescadores-sin-trabajo'];
  const ordered = [...DILEMMAS].sort((a, b) => Number(urgent.includes(b.id)) - Number(urgent.includes(a.id)));
  return ordered.find((d) => !done.has(d.id) && d.cuando(s, p)) ?? null;
}
