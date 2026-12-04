// Gráfica de líneas en canvas: una línea por versión del mundo.

import type { Branch } from '../sim/engine';
import { PARAMS, type VariableSpec } from '../sim/isla01';

export function drawChart(canvas: HTMLCanvasElement, branches: Branch[], activeId: string, v: VariableSpec, horizon: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  if (W === 0 || H === 0) return;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const padL = 52;
  const padR = 20;
  const padT = 8;
  const padB = 20;
  const maxT = Math.max(horizon, ...branches.map((b) => b.state.t));
  const x = (t: number) => padL + (t / maxT) * (W - padL - padR);
  // Rango vertical: el del indicador, ampliado si los datos se salen
  let lo = v.min;
  let hi = v.max;
  for (const b of branches)
    for (const h of b.history) {
      const val = h.state[v.key] as number;
      if (val < lo) lo = val;
      if (val > hi) hi = val;
    }
  const y = (val: number) => padT + (1 - (val - lo) / (hi - lo)) * (H - padT - padB);

  // Rejilla
  ctx.font = '700 11px Nunito, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(200,220,228,0.7)';
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const val = lo + ((hi - lo) * i) / 4;
    const yy = y(val);
    ctx.beginPath();
    ctx.moveTo(padL, yy);
    ctx.lineTo(W - padR, yy);
    ctx.stroke();
    ctx.fillText(v.format(val), padL - 6, yy);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const stepYears = maxT > 30 ? 10 : 5;
  for (let t = 0; t <= maxT + 1e-6; t += stepYears) {
    ctx.fillText(String(PARAMS.anioInicial + t), x(t), H - 4);
  }

  // Líneas (la activa al final, encima)
  const ordered = [...branches].sort((a, b) => (a.id === activeId ? 1 : 0) - (b.id === activeId ? 1 : 0));
  for (const b of ordered) {
    const active = b.id === activeId;
    ctx.strokeStyle = b.color;
    ctx.globalAlpha = active ? 1 : 0.7;
    ctx.lineWidth = active ? 3 : 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    b.history.forEach((h, i) => {
      const px = x(h.t);
      const py = y(h.state[v.key] as number);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    // Punto actual
    const last = b.history[b.history.length - 1];
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(x(last.t), y(last.state[v.key] as number), active ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Punto de bifurcación
    if (b.desde > 0) {
      const fork = b.history.find((h) => h.t >= b.desde - 1e-6);
      if (fork) {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x(fork.t), y(fork.state[v.key] as number), 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}
