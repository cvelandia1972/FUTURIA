// La aplicación: une simulación (src/sim), escena 3D (src/render) e interfaz (src/ui).
// Se carga desde main.ts cuando los modelos 3D ya están listos.

import { IslandScene } from './render/scene';
import { nextDilemma, type Dilemma } from './sim/dilemmas';
import { Universe } from './sim/engine';
import { PARAMS } from './sim/isla01';
import { Life } from './sim/life';
import { toVisualState } from './sim/visuals';
import { HORIZON, Hud } from './ui/hud';
import { LifeUI } from './ui/life-ui';

const universe = new Universe();
const scene = new IslandScene(document.getElementById('stage')!);
const hud = new Hud(universe);
const life = new Life(scene.lifeMap());
scene.attachLife(life);
const lifeUI = new LifeUI(life, scene);

// Etiqueta del tanque de agua: muestra en la isla el número que se estudia.
const tankTag = document.createElement('div');
tankTag.className = 'tank-tag';
document.body.appendChild(tankTag);
let tankText = '';
function renderTankTag() {
  const top = scene.tankTop;
  const p = scene.toScreen(top.x, top.y, top.z);
  if (!p) {
    tankTag.hidden = true;
    return;
  }
  tankTag.hidden = false;
  tankTag.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
  const a = universe.active.state.acuifero;
  const text = `💧 Tanque: ${a.toLocaleString('es-CO', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} de ${PARAMS.acuiferoMax} hm³`;
  if (text !== tankText) {
    tankText = text;
    tankTag.textContent = text;
    tankTag.classList.toggle('low', a / PARAMS.acuiferoMax < 0.25);
  }
}

// Ritmo: a velocidad ×1 un año dura 30 s y un día en la isla dura 60 s.
const MS_PER_YEAR = 30000;
const MS_PER_DAY = 60000;
const DILEMMA_EVERY = 1.6; // años entre dilemas
let playing = false;
let speed = 1;
let acc = 0;
let last = performance.now();
let nextDilemmaAt = 0.35;
let pendingDilemma = false;
const ended = new Set<string>();

const playBtn = document.getElementById('play') as HTMLButtonElement;
function setPlaying(p: boolean) {
  playing = p;
  playBtn.textContent = p ? '❚❚ Pausa' : '▶ Jugar';
}
playBtn.addEventListener('click', () => {
  if (!pendingDilemma) setPlaying(!playing);
});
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
  if (e.code === 'Space' && !(e.target instanceof HTMLInputElement) && !pendingDilemma) {
    e.preventDefault();
    setPlaying(!playing);
  }
});

hud.onChange = () => scene.setVisual(toVisualState(universe.active.state));
hud.onBranchSwitch = () => {
  scene.setVisual(toVisualState(universe.active.state));
  hud.syncPolicies(universe.active.policies);
};

lifeUI.onDilemmaAnswer = (d: Dilemma, option: 0 | 1) => {
  universe.resolveDilemma(d, option);
  const o = d.opciones[option];
  life.addMood(o.animo, 36);
  const who = life.people.find((p) => p.nombre === d.quien)!;
  lifeUI.popup(who, o.resultado, performance.now(), true);
  hud.syncPolicies(universe.active.policies);
  hud.onChange();
  hud.render();
  pendingDilemma = false;
  nextDilemmaAt = universe.active.state.t + DILEMMA_EVERY;
  setPlaying(true);
};

function maybeDilemma() {
  const b = universe.active;
  if (pendingDilemma || b.state.t < nextDilemmaAt) return;
  const d = nextDilemma(b.state, b.policies, new Set(b.dilemas));
  nextDilemmaAt = b.state.t + (d ? DILEMMA_EVERY : 0.5);
  if (!d) return;
  pendingDilemma = true;
  setPlaying(false);
  lifeUI.showDilemma(d);
}

hud.syncPolicies(universe.active.policies);
scene.snap(toVisualState(universe.active.state));
life.update(0.01, universe.active.state, universe.active.policies);
hud.render();

const hourEl = document.getElementById('hour')!;
function renderHour() {
  const h = Math.floor(life.hour);
  const m = Math.floor((life.hour - h) * 60 / 10) * 10;
  const icon = life.hour >= 6 && life.hour < 18.5 ? '☀️' : '🌙';
  hourEl.textContent = `${icon} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function loop(now: number) {
  const dt = Math.min(100, now - last);
  last = now;
  const b = universe.active;
  let simDt = 0;
  if (playing && b.state.t < HORIZON - 1e-6) {
    simDt = (dt / 1000) * speed;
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
      maybeDilemma();
    }
    // La vida avanza con el reloj del día
    life.update(((dt * speed) / MS_PER_DAY) * 24, universe.active.state, universe.active.policies);
    for (const m of life.messages) lifeUI.popup(m.person, m.texto, now);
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

  // Carros y botes según la economía, la hora y quién trabaja en la pesca
  const s = universe.active.state;
  const night = life.night;
  const lateNight = life.hour > 0 && life.hour < 5;
  const cars = Math.round(Math.min(1, s.economia / 55) * 12 * (lateNight ? 0.15 : night > 0.5 ? 0.5 : 1) * (s.eventos.some((e) => e.id === 'huracan') ? 0.2 : 1));
  const fishers = life.people.filter((p) => p.active && p.job === 'pesca').length;
  scene.frame({ simDt, cars, fishers: Math.min(5, Math.ceil(fishers / 2)), tala: universe.active.policies.tala });
  lifeUI.frame(now);
  renderTankTag();
  renderHour();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Para pruebas automáticas y depuración
Object.assign(window, { futuria: { universe, scene, hud, life, lifeUI } });
