// Convierte el estado del mundo en "estado visual": valores de 0 a 1 por canal.
// El render solo conoce estos canales, nunca las ecuaciones. Esa frontera es
// la que permite cambiar de motor gráfico sin tocar la simulación.

import { WORLD, type VisualChannel } from './isla01';
import type { EventId, WorldState } from './types';

export type VisualState = Record<VisualChannel, number> & {
  /** Eventos activos, para efectos especiales (lluvia, cielo naranja...). */
  eventos: EventId[];
};

export function toVisualState(s: WorldState): VisualState {
  const v = { eventos: s.eventos.map((e) => e.id) } as VisualState;
  for (const link of WORLD.visuals) {
    const raw = s[link.variable] as number;
    let x = (raw - link.min) / (link.max - link.min);
    x = Math.min(1, Math.max(0, x));
    v[link.canal] = link.invertido ? 1 - x : x;
  }
  return v;
}
