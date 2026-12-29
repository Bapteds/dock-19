/** La carte du téléphone : le fond, les repères et l'itinéraire des deux autres cartes, qu'on glisse et qu'on touche. */
import { useEffect, useRef } from 'preact/hooks';
import { fromMap, headingOnMap, toMap } from '../../core/nav';
import { clamp, distance } from '../../core/query';
import { getMap } from '../../core/world';
import type { GameState, MapView, Vec2 } from '../../core/types';
import { Icon } from '../icons';
import { goThere, goToSubject } from '../map/act';
import { parkedCar, targetOf, type Blip } from '../map/blips';
import { Field, brush, districtNames, exitSigns, ground, lasting, route, searchZone, tripOf, wayNames } from '../map/draw';
import { onFrame, placeOf, shownBlips, whereIAm } from '../map/loop';
import { arrow, label, mark } from '../map/marks';
import { meters } from '../map';
import { store } from '../store';
import { bringOf } from './bring';
import { Head, Key } from './pages';

/** Douze images par seconde suffisent : elle ne tourne pas. */
const EVERY = 80, SPANS = [70, 130, 240, 420, 850, 1700];
/** Repris d'une ouverture à l'autre. */
let level = 1;
/** Coût du dernier dessin, en millisecondes, pour les mesures. */
export const planCost = { last: 0 };

/** La vue ne sort pas de la ville : au bord, le vide ne prend pas la moitié de l'écran. Ville plus petite que la vue : centrée. */
function inCity(p: Vec2, w: number, h: number, scale: number): Vec2 {
  const map = getMap(), hold = (v: number, half: number, from: number, size: number) => (half * 2 >= size ? from + size / 2 : clamp(v, from + half, from + size - half));
  return { x: hold(p.x, w / scale / 2, map.x0, map.width), z: hold(p.z, h / scale / 2, map.z0, map.depth) };
}

export function PlanPage({ s }: { s: GameState }) {
  const ref = useRef<HTMLCanvasElement>(null), at = useRef<Vec2 | null>(null), live = useRef<{ view: MapView | null; hits: { x: number; y: number; b: Blip }[] }>({ view: null, hits: [] });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null), dirty = useRef(true);
  const zoom = (by: number) => { level = clamp(level + by, 0, SPANS.length - 1); dirty.current = true; };
  useEffect(() => {
    const canvas = ref.current!;
    let w = canvas.clientWidth, h = canvas.clientHeight, last = 0;
    const watch = new ResizeObserver(() => { w = canvas.clientWidth; h = canvas.clientHeight; dirty.current = true; });
    watch.observe(canvas);
    const stop = onFrame(({ state, alpha }) => {
      const now = performance.now();
      if (!w || !h || (!dirty.current && now - last < EVERY)) return;
      last = now;
      dirty.current = false;
      const me = whereIAm(state, alpha), scale = w / SPANS[level], view: MapView = { center: inCity(at.current ?? me.pos, w, h, scale), scale, yaw: 0, width: w, height: h }, g = brush(canvas, w, h);
      ground(g, state, view, view.scale > 1.9 ? 1 : 0);
      searchZone(g, state, view, 1);
      route(g, state, view, me.pos, 1);
      const hits: typeof live.current.hits = [], far = SPANS[level]! > 420, field = new Field(), mine = toMap(view, me.pos);
      field.take(mine.x, mine.y, 14);
      const names = [...shownBlips(state)].filter((x) => (x.mini || x.pin) && (!far || x.pin));
      for (const b of names) { const p = toMap(view, placeOf(b, alpha)); field.take(p.x, p.y, 10); }
      // Les mêmes règles que la grande carte : de loin, les grands noms seulement.
      if (SPANS[level]! > 240) districtNames(g, state, view, 10, field, true, true);
      wayNames(g, state, view, 10.5, field, 260, far ? 3 : SPANS[level]! > 240 ? 2 : 0, 0.9);
      if (SPANS[level]! > 240 && SPANS[level]! < 1700) exitSigns(g, view, 9.5, field);
      for (const b of names.sort((a, b) => a.rank - b.rank)) {
        const p = toMap(view, placeOf(b, alpha));
        if (p.x < -9 || p.y < -9 || p.x > w + 9 || p.y > h + 9) continue;
        g.globalAlpha = b.alpha ?? 1;
        mark(g, b, p.x, p.y, 1, b.heading === undefined && !b.body ? 0 : headingOnMap(view, b.body?.heading ?? b.heading ?? 0), b.ratio);
        g.globalAlpha = 1;
        if (b.note) label(g, b.note, p.x, p.y + 15, 10.5, '#bff3d1');
        hits.push({ ...p, b });
      }
      if (me.there) arrow(g, mine.x, mine.y, 1, headingOnMap(view, me.heading));
      live.current = { view, hits };
      planCost.last = performance.now() - now;
    });
    return () => { watch.disconnect(); stop(); };
  }, []);
  const trip = tripOf(s, whereIAm(s, 1).pos), car = parkedCar(s), aim = s.nav.target;
  // On vient de toucher sa voiture garée : on peut aussi se la faire amener.
  const bring = car && aim?.type === 'point' && distance(aim.pos, car.pos) < 1 ? bringOf(s, car.id) : null;
  return (
    <>
      <Head title="Carte">
        <Key class="tel-rond calme signe" label="Plus près" premier onClick={() => zoom(-1)}>+</Key>
        <Key class="tel-rond calme signe" label="Plus loin" onClick={() => zoom(1)}>−</Key>
        <Key class="tel-rond calme" label="Revenir sur toi" onClick={() => { at.current = null; dirty.current = true; }}><Icon id="recentrer" /></Key>
      </Head>
      <canvas
        ref={ref} class="tel-plan" role="img" aria-label="Carte de la ville"
        onWheel={(e) => { e.stopPropagation(); zoom(Math.sign(e.deltaY)); }}
        onPointerDown={(e) => { drag.current = { x: e.offsetX, y: e.offsetY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const d = drag.current, { view } = live.current;
          if (!d || !view || (!d.moved && Math.hypot(e.offsetX - d.x, e.offsetY - d.y) < 5)) return;
          at.current = inCity({ x: view.center.x - (e.offsetX - d.x) / view.scale, z: view.center.z - (e.offsetY - d.y) / view.scale }, view.width, view.height, view.scale);
          live.current.view = { ...view, center: at.current };
          drag.current = { x: e.offsetX, y: e.offsetY, moved: true };
          dirty.current = true;
        }}
        onPointerUp={(e) => {
          const d = drag.current, { view, hits } = live.current, state = store.api.getState();
          drag.current = null;
          if (!d || d.moved || !view || !state) return;
          const pos = fromMap(view, e.offsetX, e.offsetY), hit = hits.findLast((h) => Math.hypot(h.x - e.offsetX, h.y - e.offsetY) < 12);
          if (hit?.b.subject && targetOf(state, hit.b.subject)) goToSubject(state, hit.b.subject, hit.b.pos);
          else goThere({ type: 'point', pos });
        }}
      />
      <div class="tel-pied">{s.nav.target ? <>{trip && <p class="tel-note">{trip.exit ? `Sortie ${trip.exit.name} dans ${meters(trip.exit.left)}` : `${trip.car ? 'En voiture' : 'À pied'}, ${meters(trip.left)}, ${lasting(trip.seconds)}`}</p>}{bring && (bring.why === null ? <Key onClick={() => { bring.go(); goThere(null); }}>Fais-la-moi amener</Key> : <p class="tel-note">{bring.why}</p>)}<Key onClick={() => goThere(null)}>Effacer l'itinéraire</Key></> : <p class="tel-note">Touche un endroit pour y aller.</p>}</div>
    </>
  );
}
