import { describe, expect, it } from 'vitest';
import { DILEMMAS, nextDilemma } from '../src/sim/dilemmas';
import { Universe } from '../src/sim/engine';
import { Life, type LifeMap } from '../src/sim/life';

const P = (x: number, z: number) => ({ x, z });
const map: LifeMap = {
  homes: Array.from({ length: 80 }, (_, i) => P(i % 10, Math.floor(i / 10))),
  work: {
    hotel: [P(30, 0)],
    pesca: [P(0, 30)],
    campo: [P(-20, 0)],
    bosque: [P(-20, -20)],
    planta: [P(-30, 10)],
    escuela: [P(5, 5)],
    gobierno: [P(5, 6)],
    comercio: [P(6, 5)],
  },
  plaza: [P(5, 5)],
  beach: [P(20, 20)],
};

function live(life: Life, u: Universe, hours: number) {
  for (let i = 0; i < hours * 10; i++) life.update(0.1, u.active.state, u.active.policies);
}

describe('Vida en la isla', () => {
  it('de noche casi todos duermen y de día trabajan', () => {
    const u = new Universe();
    const life = new Life(map);
    live(life, u, 3); // 10:00
    const working = life.people.filter((p) => p.activity === 'trabajar' || p.activity === 'ir').length;
    expect(working).toBeGreaterThan(life.people.length * 0.4);
    live(life, u, 15); // 01:00
    const sleeping = life.people.filter((p) => p.active && p.activity === 'dormir').length;
    const active = life.people.filter((p) => p.active).length;
    expect(sleeping).toBeGreaterThan(active * 0.8);
  });

  it('sin agua, el ánimo baja y aparecen quejas', () => {
    const u = new Universe();
    const life = new Life(map);
    live(life, u, 30);
    const before = life.people.reduce((a, p) => a + p.animo, 0);
    u.active.state = { ...u.active.state, coberturaAgua: 0.5, acuifero: 0 };
    live(life, u, 72);
    const after = life.people.reduce((a, p) => a + p.animo, 0);
    expect(after).toBeLessThan(before);
    const thoughts = life.people.map((p) => p.thought ?? '').join(' ');
    expect(thoughts).toMatch(/agua|balde|llave/);
  });

  it('sin tala, los leñadores pierden el trabajo', () => {
    const u = new Universe();
    u.setPolicy('tala', 0);
    const life = new Life(map);
    live(life, u, 30);
    const lumber = life.people.filter((p) => p.pref === 'bosque' && p.edad >= 16);
    expect(lumber.filter((p) => p.job === 'bosque').length).toBeLessThan(lumber.length / 2);
  });

  it('un dilema cambia el mundo y no se repite', () => {
    const u = new Universe();
    const d = DILEMMAS.find((x) => x.id === 'maderera')!;
    const bosque = u.active.state.bosque;
    u.resolveDilemma(d, 0);
    expect(u.active.state.bosque).toBeLessThan(bosque);
    expect(u.active.state.presupuesto).toBeGreaterThan(20);
    const next = nextDilemma(u.active.state, u.active.policies, new Set(u.active.dilemas));
    expect(next?.id).not.toBe('maderera');
  });
});
