/**
 * Étiquettes posées sur la ville : noms, répliques, butin, objectifs.
 * Hors de Preact : positions mises à jour à chaque image par `transform`, contenu 10 fois par seconde.
 */
import type { Frame } from '../app/api';
import { cellCenter, inRect, rectCenter } from '../core/query';
import type { Unit, Vec2 } from '../core/types';
import { store } from './store';
import { clock } from './text';

interface Tag { el: HTMLElement; html: string; seen: number }
interface Floating { el: HTMLElement; unitId: number | null; pos: Vec2; until: number; born: number }

export function createOverlay(root: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'etiquettes';
  layer.setAttribute('aria-hidden', 'true');
  root.append(layer);
  const tags = new Map<string, Tag>();
  let floating: Floating[] = [];
  let pass = 0;
  let lastText = 0;

  function place(el: HTMLElement, pos: Vec2, height: number, shift = 0): void {
    const p = store.api.renderer.project(pos, height);
    el.style.visibility = p ? 'visible' : 'hidden';
    if (p) el.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - shift).toFixed(1)}px) translate(-50%, -100%)`;
  }
  /** `html` ne contient que des nombres et des textes fixes. */
  function tag(key: string, cls: string, pos: Vec2, height: number, html: () => string, refresh: boolean): void {
    let t = tags.get(key);
    if (!t) {
      t = { el: document.createElement('div'), html: '', seen: 0 };
      layer.append(t.el);
      tags.set(key, t);
      refresh = true;
    }
    t.seen = pass;
    if (refresh) {
      const next = html();
      if (next !== t.html) t.el.innerHTML = t.html = next;
      if (t.el.className !== cls) t.el.className = cls;
    }
    place(t.el, pos, height);
  }
  const at = (u: Unit, alpha: number): Vec2 => ({
    x: u.prevPos.x + (u.pos.x - u.prevPos.x) * alpha, z: u.prevPos.z + (u.pos.z - u.prevPos.z) * alpha,
  });
  const life = (u: Unit) => `<i style="transform:scaleX(${Math.max(0, u.hp / u.stats.maxHp).toFixed(2)})"></i>`;

  return {
    say(text: string, unitId: number | null, pos: Vec2, tone = ''): void {
      const el = document.createElement('div');
      el.className = `replique ${tone}`;
      el.textContent = text;
      layer.append(el);
      const now = performance.now();
      if (unitId !== null) {
        for (const f of floating.filter((x) => x.unitId === unitId)) f.until = 0;
      }
      floating.push({ el, unitId, pos: { ...pos }, until: now + 1900, born: now });
    },
    clear(): void {
      layer.replaceChildren();
      tags.clear();
      floating = [];
    },
    frame(frame: Frame): void {
      const { mission } = frame.state;
      if (!mission || frame.state.phase !== 'mission') {
        if (tags.size || floating.length) this.clear();
        return;
      }
      pass++;
      const now = performance.now();
      const refresh = now - lastText > 100;
      if (refresh) lastText = now;
      let index = 0;
      for (const u of mission.units) {
        const mine = u.faction === 'equipe';
        if (mine) index++;
        const n = index;
        if (u.life === 'parti' || u.life === 'mort' || !u.visible) continue;
        if (mine) {
          const on = frame.view.selectedUnitIds.includes(u.id);
          if (u.life === 'a_terre') {
            tag(`u${u.id}`, `tag-homme terre ${u.stabilized ? 'stable' : ''}`, at(u, frame.alpha), 1,
              () => (u.stabilized || u.downTimeLeft === null ? `<b>${n}</b> stabilisé` : `<b>${n}</b> ${clock(u.downTimeLeft)}`), refresh);
          } else tag(`u${u.id}`, `tag-homme ${on ? 'choisi' : ''}`, at(u, frame.alpha), 2.05, () => `<b>${n}</b><span>${life(u)}</span>`, refresh);
        } else if (u.life === 'actif' && u.faction !== 'civil' && (u.hp < u.stats.maxHp || frame.view.hoveredUnitId === u.id)) {
          tag(`u${u.id}`, `tag-ennemi ${u.faction}`, at(u, frame.alpha), 2.05, () => `<span>${life(u)}</span>`, refresh);
        }
      }
      for (const c of mission.containers) {
        if (c.opened) continue;
        const busy = c.progress > 0;
        tag(`c${c.id}`, `tag-butin ${busy ? 'ouvre' : ''}`, cellCenter(c.cell), c.kind === 'corps' ? 0.5 : 1.3,
          () => (busy ? `<span><i style="transform:scaleX(${c.progress.toFixed(2)})"></i></span>` : '<em></em>'), refresh);
      }
      if (mission.captureZone && mission.kind === 'prise') tag('zone', 'tag-lieu', rectCenter(mission.captureZone), 0.2, () => 'Zone à tenir', refresh);
      const home = mission.units.some((u) => u.faction === 'equipe' && u.life === 'actif' && inRect(u.pos, mission.exitZone));
      if (!home && (mission.stage === 'fuite' || mission.kind === 'braquage')) {
        tag('sortie', `tag-lieu ${mission.stage === 'fuite' ? 'presse' : ''}`, rectCenter(mission.exitZone), 0.2, () => 'Sortie', refresh);
      }
      for (const [key, t] of tags) {
        if (t.seen !== pass) { t.el.remove(); tags.delete(key); }
      }
      floating = floating.filter((f) => {
        if (now > f.until) { f.el.remove(); return false; }
        const unit = f.unitId === null ? null : mission.units.find((u) => u.id === f.unitId);
        place(f.el, unit ? at(unit, frame.alpha) : f.pos, 2.4, unit ? 14 : 14 + (now - f.born) / 70);
        return true;
      });
    },
    dispose(): void { layer.remove(); },
  };
}
export type Overlay = ReturnType<typeof createOverlay>;
