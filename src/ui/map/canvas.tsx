/** Le canvas d'une carte : boucle de dessin, clics et survol. */
import { useEffect, useRef } from 'preact/hooks';
import type { StreetId, Vec2 } from '../../core/types';
import { STREETS } from '../../data';
import { moveTo } from '../cars';
import { toggleMap } from '../input';
import { crew } from '../places';
import { pickTarget } from '../remote';
import { store } from '../store';
import { draw } from './draw';

export function MapCanvas({ big, onHover }: { big: boolean; onHover?: (label: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<ReturnType<typeof draw>>(null);
  useEffect(() => {
    let raf = 0, at = 0;
    const loop = (now: number) => {
      if (now - at >= 50 && ref.current) { at = now; last.current = draw(ref.current, big) ?? last.current; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const at = (e: MouseEvent): Vec2 | null => {
    const v = last.current?.view;
    return v ? { x: v.x + e.offsetX / v.k, z: v.z + e.offsetY / v.k } : null;
  };
  const look = (e: MouseEvent) => { const p = at(e); if (p) store.api.renderer.focusOn(p); };
  return (
    <canvas
      ref={ref} class="carte-dessin" role="img" aria-label={big ? 'Carte de la ville' : 'Mini-carte'}
      onPointerDown={(e) => {
        if (e.button === 2) { const p = at(e); if (p) sendThere(p, e.shiftKey); return; }
        if (e.button) return;
        store.sound('clic');
        // On prépare une équipe : la carte sert à choisir la cible, elle reste ouverte.
        if (big && store.local.mapTab === 'equipe') { const p = at(e), s = store.api.getState(); if (p && s) pickTarget(s, p); return; }
        look(e);
        if (big) toggleMap(); else e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1 && !big) look(e);
        if (!onHover) return;
        const hit = [...(last.current?.hits ?? [])].reverse().find((x) => Math.hypot(x.x - e.offsetX, x.y - e.offsetY) < 14);
        onHover(hit?.label ?? '');
      }}
      onPointerLeave={() => onHover?.('')}
    />
  );
}
/** Clic droit sur la carte : l'équipe y va, à pied ou en voiture. */
export function sendThere(p: Vec2, run: boolean): void {
  const s = store.api.getState();
  if (s?.phase !== 'mission') return;
  const units = crew();
  if (!units.length) return;
  store.sound('clic');
  moveTo(units, p, run);
  store.toast(`En route : ${STREETS[nearestStreet(p)].name}`);
}
function nearestStreet(p: Vec2): StreetId {
  const { map } = store.api;
  const gap = (id: StreetId) => { const r = map.streets[id].band; return Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d)); };
  return [...map.streetIds].sort((a, b) => gap(a) - gap(b))[0]!;
}
