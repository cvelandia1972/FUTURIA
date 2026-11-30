// Punto de entrada: une simulación (src/sim), escena 3D (src/render) e interfaz (src/ui).

import './ui/styles.css';
import { IslandScene } from './render/scene';
import { Universe } from './sim/engine';
import { PARAMS } from './sim/isla01';
import { toVisualState } from './sim/visuals';
import { HORIZON, Hud } from './ui/hud';

const universe = new Universe();
const scene = new IslandScene(document.getElementById('stage')!);
const hud = new Hud(universe);

const MS_PER_YEAR = 8000; // a velocidad ×1
let playing = false;
let speed = 1;
let acc = 0;
let last = performance.now();
const ended = new Set<string>();

const playBtn = document.getElementById('play') as HTMLButtonElement;
function setPlaying(p: boolean) {
  playing = p;
  playBtn.textContent = p ? '❚❚ Pausa' : '▶ Jugar';
}
playBtn.addEventListener('click', () => setPlaying(!playing));
document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) =>
  b.addEventListener('click', () => {
    speed = Number(b.dataset.speed);
    document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
  }),
);
document.getElementById('start')!.addEventListener('click', () => {
  document.getElementById('intro')!.classList.add('hidden');
  setPlaying(true);
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
    e.preventDefault();
    setPlaying(!playing);
  }
});

hud.onChange = () => scene.setVisual(toVisualState(universe.active.state));
hud.onBranchSwitch = () => {
  scene.setVisual(toVisualState(universe.active.state));
  hud.syncPolicies(universe.active.policies);
};

hud.syncPolicies(universe.active.policies);
scene.snap(toVisualState(universe.active.state));
hud.render();

function loop(now: number) {
  const dt = now - last;
  last = now;
  const b = universe.active;
  if (playing && b.state.t < HORIZON - 1e-6) {
    acc += dt * speed;
    const msPerTick = MS_PER_YEAR / 12;
    let ticks = 0;
    while (acc >= msPerTick && ticks < 8) {
      acc -= msPerTick;
      ticks++;
      const msgs = universe.tick();
      if (msgs.length) hud.toast(msgs[msgs.length - 1].texto, 6000);
      if (universe.active.state.t >= HORIZON - 1e-6) break;
    }
    if (ticks) {
      scene.setVisual(toVisualState(universe.active.state));
      hud.render();
    }
  } else {
    acc = 0;
  }
  if (b.state.t >= HORIZON - 1e-6 && !ended.has(b.id)) {
    ended.add(b.id);
    setPlaying(false);
    const s = b.state;
    const ok = s.coberturaAgua > 0.95 && s.bienestar > 0.75;
    hud.toast(
      ok
        ? `¡Reto cumplido en ${b.nombre}! ${PARAMS.anioInicial + HORIZON}: agua ${Math.round(s.coberturaAgua * 100)} %, bienestar ${Math.round(s.bienestar * 100)} %.`
        : `${b.nombre} llegó a ${PARAMS.anioInicial + HORIZON} con agua ${Math.round(s.coberturaAgua * 100)} % y bienestar ${Math.round(s.bienestar * 100)} %. Crea otra versión y prueba otro camino.`,
      9000,
    );
  }
  scene.frame();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Para pruebas automáticas y depuración
Object.assign(window, { futuria: { universe, scene, hud } });
