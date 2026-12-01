// Interfaz de la vida en la isla: nombres y pensamientos sobre las cabezas,
// ficha de cada habitante, mensajes emergentes y dilemas.

import type { IslandScene } from '../render/scene';
import type { Dilemma } from '../sim/dilemmas';
import { ACTIVITY_LABEL, JOB_LABEL, type Life, type Person } from '../sim/life';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class LifeUI {
  selected = -1;
  following = false;
  private tags = new Map<number, HTMLElement>();
  private bubbles = new Map<number, HTMLElement>();
  private lastPopup = -1e9;
  private lastText = new Map<number, string | null>();
  private since = new Map<number, number>();
  onDilemmaAnswer: (d: Dilemma, option: 0 | 1) => void = () => {};

  constructor(
    private life: Life,
    private scene: IslandScene,
  ) {
    const layer = $('labels');
    for (const p of life.people) {
      if (!p.featured) continue;
      const tag = document.createElement('button');
      tag.className = 'tag';
      tag.style.setProperty('--c', p.color);
      tag.innerHTML = `<span>${p.emoji}</span>${esc(p.nombre)}`;
      tag.addEventListener('click', () => this.select(p.id, true));
      layer.appendChild(tag);
      this.tags.set(p.id, tag);
    }
    // Clic sobre la escena: elegir a una persona (sin confundir con arrastrar)
    const canvas = scene.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
        if (down && this.following) this.setFollow(false);
        down = null;
        return;
      }
      down = null;
      const i = scene.pickPerson(e.clientX, e.clientY);
      if (i >= 0) this.select(i, false);
      else if (this.selected >= 0 && !this.following) this.select(-1, false);
    });
    $('pcClose').addEventListener('click', () => this.select(-1, false));
    $('pcFollow').addEventListener('click', () => this.setFollow(!this.following));
    // Lista rápida de personajes
    const cast = $('cast');
    for (const p of life.people.filter((x) => x.featured)) {
      const b = document.createElement('button');
      b.className = 'cast-chip';
      b.title = `${p.nombre}, ${p.rol}`;
      b.style.setProperty('--c', p.color);
      b.textContent = p.emoji;
      b.addEventListener('click', () => this.select(p.id, true));
      cast.appendChild(b);
    }
  }

  select(i: number, follow: boolean) {
    this.selected = i;
    this.scene.select(i);
    $('personCard').hidden = i < 0;
    this.setFollow(i >= 0 && follow);
    this.renderCard();
  }

  private setFollow(on: boolean) {
    this.following = on && this.selected >= 0;
    this.scene.follow(this.following ? this.selected : -1);
    $('pcFollow').textContent = this.following ? 'Dejar de seguir' : '🎥 Seguir';
  }

  renderCard() {
    if (this.selected < 0) return;
    const p = this.life.people[this.selected];
    const where = p.activity === 'ir' || p.activity === 'trabajar' || p.activity === 'pasear' ? ` ${p.dest}` : '';
    const role = p.featured ? p.rol : p.edad < 16 ? 'estudiante' : p.job === 'ninguno' ? 'busca trabajo' : `trabaja en ${JOB_LABEL[p.job]}`;
    $('pcAvatar').textContent = p.featured ? p.emoji : p.edad < 16 ? '🧒' : '🙂';
    $('pcAvatar').style.background = p.color;
    $('pcName').textContent = `${p.nombre}, ${p.edad} años`;
    $('pcRole').textContent = role.charAt(0).toUpperCase() + role.slice(1);
    $('pcDoing').textContent = `${ACTIVITY_LABEL[p.activity]}${where}`;
    $('pcJob').textContent = p.edad < 16 ? 'Va a la escuela' : p.job === 'ninguno' ? `Sin trabajo (antes en ${JOB_LABEL[p.pref]})` : `Trabajo: ${JOB_LABEL[p.job]}`;
    bar($('pcEnergy'), p.energia);
    bar($('pcMood'), p.animo);
    $('pcMoodFace').textContent = p.animo > 0.7 ? '😄' : p.animo > 0.5 ? '🙂' : p.animo > 0.35 ? '😐' : '😟';
    $('pcThought').textContent = p.thought ? `“${p.thought}”` : 'Ahora no está pensando en nada en especial.';
  }

  /** Mensaje emergente de un personaje. Clic: ir a verlo. */
  popup(p: Person, texto: string, now: number, force = false) {
    if (!force && now - this.lastPopup < 7000) return;
    this.lastPopup = now;
    const box = $('popups');
    const el = document.createElement('button');
    el.className = 'popup';
    el.style.setProperty('--c', p.color);
    el.innerHTML = `<span class="av">${p.emoji || '🙂'}</span><span><b>${esc(p.nombre)}</b> <small>${esc(p.rol)}</small><span class="tx">${esc(texto)}</span></span>`;
    el.addEventListener('click', () => {
      this.select(p.id, true);
      el.remove();
    });
    box.prepend(el);
    while (box.children.length > 3) box.lastElementChild!.remove();
    window.setTimeout(() => el.classList.add('out'), 7500);
    window.setTimeout(() => el.remove(), 8000);
  }

  showDilemma(d: Dilemma) {
    const p = this.life.people.find((x) => x.nombre === d.quien)!;
    $('dlAvatar').textContent = p.emoji;
    $('dlAvatar').style.background = p.color;
    $('dlWho').textContent = `${p.nombre}, ${p.rol}`;
    $('dlQ').textContent = d.pregunta;
    const opts = $('dlOpts');
    opts.innerHTML = '';
    d.opciones.forEach((o, i) => {
      const b = document.createElement('button');
      b.className = `btn ${i === 0 ? 'primary' : ''}`;
      b.innerHTML = `${esc(o.label)}<small>${esc(o.pista)}</small>`;
      b.addEventListener('click', () => {
        $('dilemma').hidden = true;
        this.onDilemmaAnswer(d, i as 0 | 1);
      });
      opts.appendChild(b);
    });
    $('dilemma').hidden = false;
  }

  /** Coloca nombres y globos de pensamiento sobre las cabezas. */
  frame(now: number) {
    const shownCrowd: number[] = [];
    for (const p of this.life.people) {
      const visible = this.scene.isPersonVisible(p.id);
      const y = this.scene.groundAt(p.pos.x, p.pos.z);
      const head = visible ? this.scene.toScreen(p.pos.x, y + (p.featured ? 2.6 : 1.6), p.pos.z) : null;
      const tag = this.tags.get(p.id);
      if (tag) {
        tag.hidden = !head || (this.scene.camera.zoom < 1.5 && p.id !== this.selected);
        if (head) tag.style.transform = `translate(${head.x}px, ${head.y}px) translate(-50%, -100%)`;
      }
      // Globos: el seleccionado siempre; los demás solo unos segundos
      // después de tener un pensamiento nuevo, y máximo 3 a la vez.
      if (p.thought !== this.lastText.get(p.id)) {
        this.lastText.set(p.id, p.thought);
        if (p.thought && p.thought !== 'Zzz…') this.since.set(p.id, now);
      }
      const fresh = now - (this.since.get(p.id) ?? -1e9) < (p.featured ? 5000 : 3500);
      let want = !!head && !!p.thought && p.activity !== 'dormir' && (p.id === this.selected || fresh);
      if (want && p.id !== this.selected) {
        if (shownCrowd.length >= 3) want = false;
        else shownCrowd.push(p.id);
      }
      let b = this.bubbles.get(p.id);
      if (want && head) {
        if (!b) {
          b = document.createElement('div');
          b.className = 'bubble';
          $('labels').appendChild(b);
          this.bubbles.set(p.id, b);
        }
        if (b.dataset.t !== p.thought) {
          b.dataset.t = p.thought!;
          b.textContent = p.thought!;
          b.classList.remove('pop');
          void b.offsetWidth;
          b.classList.add('pop');
        }
        const off = p.featured ? 26 : 4;
        b.style.transform = `translate(${head.x}px, ${head.y - off}px) translate(-50%, -100%)`;
      } else if (b) {
        b.remove();
        this.bubbles.delete(p.id);
      }
    }
    if (this.selected >= 0 && Math.floor(now / 250) !== Math.floor((now - 16) / 250)) this.renderCard();
  }
}

function bar(el: HTMLElement, v: number) {
  const i = el.querySelector('i') as HTMLElement;
  i.style.width = `${Math.round(v * 100)}%`;
  i.style.background = v > 0.6 ? 'var(--good)' : v > 0.35 ? 'var(--warn)' : 'var(--bad)';
}
