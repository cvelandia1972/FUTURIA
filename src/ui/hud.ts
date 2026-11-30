// Interfaz (HUD) en HTML: indicadores, controles de condiciones, eventos,
// versiones del mundo, gráfica y bitácora. Habla con el Universe, nunca
// con la escena 3D directamente.

import type { Universe } from '../sim/engine';
import { MAX_BRANCHES } from '../sim/engine';
import { PARAMS, WORLD, type VariableSpec } from '../sim/isla01';
import type { Policies, PolicyKey, WorldState } from '../sim/types';
import { drawChart } from './chart';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const TOP_INDICATORS: (keyof WorldState)[] = ['poblacion', 'coberturaAgua', 'bosque', 'empleo', 'contaminacion', 'presupuesto', 'bienestar'];
const CHART_VARS: (keyof WorldState)[] = ['coberturaAgua', 'acuifero', 'bosque', 'poblacion', 'turistas', 'contaminacion', 'empleo', 'presupuesto', 'bienestar'];
export const HORIZON = 20; // años del reto

const spec = (k: keyof WorldState) => WORLD.variables.find((v) => v.key === k)! as VariableSpec;

function quality(v: VariableSpec, val: number): number {
  const x = Math.min(1, Math.max(0, (val - v.min) / (v.max - v.min)));
  return v.goodUp ? x : 1 - x;
}
function qualityColor(q: number): string {
  if (q > 0.62) return 'var(--good)';
  if (q > 0.38) return 'var(--warn)';
  return 'var(--bad)';
}

export class Hud {
  chartVar: keyof WorldState = 'coberturaAgua';
  onChange: () => void = () => {};
  onBranchSwitch: () => void = () => {};
  private sliders = new Map<PolicyKey, { input: HTMLInputElement; out: HTMLOutputElement }>();
  private toastTimer = 0;

  constructor(private u: Universe) {
    $('introText').textContent = WORLD.descripcion;
    this.buildIndicators();
    this.buildPolicies();
    this.buildEvents();
    this.buildChartTabs();
    $('fork').addEventListener('click', () => {
      const b = this.u.fork();
      if (b) {
        this.toast(`Creaste el ${b.nombre}. Cambia algo y mira cómo se separan los futuros.`);
        this.onBranchSwitch();
      }
      this.render();
    });
    document.querySelectorAll<HTMLButtonElement>('.mobile-tabs button').forEach((btn) =>
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab!;
        const same = document.body.dataset.tab === tab;
        document.body.dataset.tab = same ? '' : tab;
        document.querySelectorAll('.mobile-tabs button').forEach((b) => b.classList.toggle('on', !same && b === btn));
        this.render();
      }),
    );
    window.addEventListener('resize', () => this.renderChart());
  }

  private buildIndicators() {
    const root = $('indicators');
    for (const key of TOP_INDICATORS) {
      const v = spec(key);
      const el = document.createElement('button');
      el.className = 'ind';
      el.dataset.key = key;
      el.title = v.help;
      el.innerHTML = `<div class="lbl"><span>${v.label}</span><span class="trend"></span></div><div class="val"></div><div class="bar"><i></i></div>`;
      el.addEventListener('click', () => {
        this.chartVar = key;
        this.render();
      });
      root.appendChild(el);
    }
  }

  private buildPolicies() {
    const root = $('policies');
    for (const p of WORLD.policies) {
      const wrap = document.createElement('div');
      wrap.className = 'policy';
      wrap.innerHTML = `<label class="row"><span>${p.label}</span><output></output></label>
        <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" aria-label="${p.label}" />
        <p>${p.help}</p>`;
      const input = wrap.querySelector('input')!;
      const out = wrap.querySelector('output')!;
      input.addEventListener('input', () => {
        this.u.setPolicy(p.key, Number(input.value));
        out.textContent = `${input.value}${p.unit ? ' ' + p.unit : ''}`;
        this.onChange();
      });
      input.addEventListener('change', () => {
        const b = this.u.active;
        b.log.push({ t: b.state.t, tipo: 'decision', texto: `Decidiste: ${p.label.toLowerCase()} en ${input.value}${p.unit ? ' ' + p.unit : ''}.` });
        this.render();
      });
      this.sliders.set(p.key, { input, out });
      root.appendChild(wrap);
    }
  }

  private buildEvents() {
    const root = $('events');
    for (const e of WORLD.events) {
      const btn = document.createElement('button');
      btn.className = 'event';
      btn.dataset.id = e.id;
      btn.innerHTML = `<span class="ic">${e.icon}</span><span><b>${e.label}</b><small>${e.help}</small></span><span class="left-bar"></span>`;
      btn.addEventListener('click', () => {
        this.u.trigger(e.id);
        const b = this.u.active;
        b.log.push({ t: b.state.t, tipo: 'evento', texto: `${e.icon} ${e.label}: ${e.help}` });
        this.toast(`${e.icon} ${e.label} en la isla`);
        this.onChange();
        this.render();
      });
      root.appendChild(btn);
    }
  }

  private buildChartTabs() {
    const root = $('chartTabs');
    for (const key of CHART_VARS) {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.key = key;
      b.textContent = spec(key).label;
      b.addEventListener('click', () => {
        this.chartVar = key;
        this.render();
      });
      root.appendChild(b);
    }
  }

  toast(text: string, ms = 3200) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
  }

  syncPolicies(p: Policies) {
    for (const ps of WORLD.policies) {
      const s = this.sliders.get(ps.key)!;
      s.input.value = String(p[ps.key]);
      s.out.textContent = `${p[ps.key]}${ps.unit ? ' ' + ps.unit : ''}`;
    }
  }

  render() {
    const b = this.u.active;
    const s = b.state;
    const year = PARAMS.anioInicial + Math.floor(s.t + 1e-6);
    $('year').textContent = String(year);
    $('monthsFill').style.width = `${((s.t + 1e-6) % 1) * 100}%`;

    // Indicadores con tendencia (comparado con hace 12 meses)
    const past = b.history[Math.max(0, b.history.length - 13)]?.state ?? s;
    document.querySelectorAll<HTMLElement>('.ind').forEach((el) => {
      const key = el.dataset.key as keyof WorldState;
      const v = spec(key);
      const val = s[key] as number;
      el.querySelector('.val')!.textContent = v.format(val);
      const q = quality(v, val);
      const bar = el.querySelector<HTMLElement>('.bar i')!;
      bar.style.width = `${Math.max(3, Math.min(100, ((val - v.min) / (v.max - v.min)) * 100))}%`;
      bar.style.background = key === 'poblacion' ? 'var(--accent)' : qualityColor(q);
      const diff = val - (past[key] as number);
      const rel = Math.abs(diff) / (v.max - v.min);
      const tr = el.querySelector<HTMLElement>('.trend')!;
      if (rel < 0.004) {
        tr.textContent = '•';
        tr.className = 'trend flat';
      } else {
        const good = diff > 0 === v.goodUp;
        tr.textContent = diff > 0 ? '▲' : '▼';
        tr.className = `trend ${good ? 'up' : 'down'}`;
      }
      el.classList.toggle('on', key === this.chartVar);
    });

    // Eventos activos
    document.querySelectorAll<HTMLElement>('.event').forEach((el) => {
      const ev = s.eventos.find((e) => e.id === el.dataset.id);
      const specE = WORLD.events.find((e) => e.id === el.dataset.id)!;
      el.classList.toggle('active', !!ev);
      el.querySelector<HTMLElement>('.left-bar')!.style.width = ev ? `${(ev.restante / specE.duracion) * 100}%` : '0';
    });

    // Versiones del mundo
    const root = $('branches');
    root.innerHTML = '';
    for (const br of this.u.branches) {
      const btn = document.createElement('button');
      btn.className = `branch${br.id === b.id ? ' on' : ''}`;
      const y = PARAMS.anioInicial + Math.floor(br.state.t + 1e-6);
      const origin = br.desde > 0 ? `nació en ${PARAMS.anioInicial + Math.floor(br.desde + 1e-6)} · ` : '';
      btn.innerHTML = `<span class="dot" style="background:${br.color}"></span><span><b>${br.nombre}</b><div class="meta">${origin}va en ${y} · bienestar ${Math.round(br.state.bienestar * 100)} %</div></span>`;
      btn.addEventListener('click', () => {
        if (this.u.activeId === br.id) return;
        this.u.activeId = br.id;
        this.syncPolicies(br.policies);
        this.onBranchSwitch();
        this.render();
      });
      root.appendChild(btn);
    }
    const fork = $<HTMLButtonElement>('fork');
    fork.disabled = this.u.branches.length >= MAX_BRANCHES;
    fork.textContent = fork.disabled ? 'Máximo 4 versiones' : '＋ Crear versión desde hoy';

    // Pestañas de la gráfica
    document.querySelectorAll<HTMLElement>('#chartTabs .chip').forEach((el) => el.classList.toggle('on', el.dataset.key === this.chartVar));
    this.renderChart();

    // Bitácora
    const feed = $('feed');
    const items = [...b.log].reverse().slice(0, 30);
    feed.innerHTML = items.length
      ? items
          .map((l) => `<li class="${l.tipo}"><span class="when">${PARAMS.anioInicial + Math.floor(l.t + 1e-6)}</span>${l.texto}</li>`)
          .join('')
      : '<li class="empty">Aquí aparecerán las consecuencias de tus decisiones. Pulsa Jugar para que pase el tiempo.</li>';
  }

  renderChart() {
    drawChart($<HTMLCanvasElement>('chart'), this.u.branches, this.u.activeId, spec(this.chartVar), HORIZON);
  }
}
