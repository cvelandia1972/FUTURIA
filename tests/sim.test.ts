import { describe, expect, it } from 'vitest';
import { Universe } from '../src/sim/engine';
import { WORLD } from '../src/sim/isla01';
import { toVisualState } from '../src/sim/visuals';

function run(u: Universe, years: number) {
  for (let i = 0; i < years * 12; i++) u.tick();
}

describe('Isla 01', () => {
  it('sin cambios, el acuífero se agota en unos años (tensión inicial del juego)', () => {
    const u = new Universe();
    run(u, 10);
    expect(u.active.state.acuifero).toBeLessThan(10);
    expect(u.active.state.coberturaAgua).toBeLessThan(0.95);
  });

  it('invertir en agua y bajar la tala evita la crisis', () => {
    const u = new Universe();
    u.setPolicy('agua', 70);
    u.setPolicy('tala', 0.5);
    u.setPolicy('impuestos', 24);
    run(u, 10);
    expect(u.active.state.coberturaAgua).toBeGreaterThan(0.97);
  });

  it('las versiones del mundo divergen sin afectarse entre sí', () => {
    const u = new Universe();
    run(u, 3);
    const a = u.active;
    const b = u.fork()!;
    u.setPolicy('tala', 10);
    run(u, 5);
    u.activeId = a.id;
    run(u, 5);
    expect(b.state.bosque).toBeLessThan(a.state.bosque);
    expect(a.history.length).toBe(b.history.length);
  });

  it('el huracán derriba árboles al instante', () => {
    const u = new Universe();
    const antes = u.active.state.bosque;
    u.trigger('huracan');
    expect(u.active.state.bosque).toBeLessThan(antes);
  });

  it('el estado visual siempre está entre 0 y 1', () => {
    const u = new Universe();
    u.setPolicy('tala', 10);
    u.trigger('sequia');
    run(u, 15);
    const v = toVisualState(u.active.state);
    for (const link of WORLD.visuals) {
      expect(v[link.canal]).toBeGreaterThanOrEqual(0);
      expect(v[link.canal]).toBeLessThanOrEqual(1);
    }
  });
});
