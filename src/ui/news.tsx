/** Alertes de ville : ce qui se passe et qu'on peut saisir ou ignorer. Propriétaire : dev-ui. */
import { rectCenter } from '../core/query';
import type { GameState, Vec2 } from '../core/types';
import { CITY, GANGS, SHOPS, STREETS } from '../data';
import { Icon, type IconId } from './icons';
import { sendThere } from './map';
import { EVENT_ICONS } from './places';
import { store, useGame } from './store';
import { clock } from './text';

interface NewsLine { key: string; icon: IconId; tone: string; title: string; detail: string; until: number; pos: Vec2 }
/** Ce qui se passe en ville et qu'on peut saisir ou ignorer. Du plus pressé au moins pressé. */
export function news(s: GameState): NewsLine[] {
  const { map } = store.api;
  const out: NewsLine[] = [];
  for (const shop of map.shops) {
    const { callUntil } = s.shops[shop.id];
    if (callUntil !== null && callUntil > s.time.now) out.push({ key: shop.id, icon: 'alerte', tone: 'gang', title: `${SHOPS[shop.id].name} appelle`, detail: STREETS[shop.streetId].name, until: callUntil, pos: shop.door });
  }
  for (const e of s.city.events) {
    if (e.memo.fini !== true) out.push({ key: `e${e.id}`, icon: EVENT_ICONS[e.kind], tone: 'accent', title: CITY.events.types[e.kind].name, detail: STREETS[e.streetId].name, until: e.endsAt, pos: e.pos });
  }
  const { clash } = s.city;
  if (clash) out.push({ key: 'guerre', icon: 'tirer', tone: 'gang', title: `${GANGS[clash.attacker].name} attaquent`.replace(/^La Famille attaquent/, 'La Famille attaque'), detail: STREETS[clash.streetId].name, until: clash.endsAt, pos: rectCenter(map.streets[clash.streetId].captureZone) });
  return out.sort((a, b) => a.until - b.until);
}
const MAX_NEWS = 3;
/** `few` : personnage en ville, seulement le plus pressé. */
export function News({ few = false }: { few?: boolean }) {
  const s = useGame((x) => `${x.police.heat >= 1}${x.mission?.kind}${news(x).map((n) => n.key + Math.ceil(n.until - x.time.now)).join()}`);
  // En action ou recherché, la colonne est déjà pleine : la plus pressée seulement.
  const busy = s.phase === 'mission' && (s.mission?.kind !== 'sortie' || s.police.heat >= 1);
  const list = news(s).slice(0, busy || few ? 1 : MAX_NEWS);
  if (!list.length) return null;
  return (
    <ul class="nouvelles" aria-label="En ville">
      {list.map((n) => (
        <li key={n.key}>
          <button type="button" class={n.tone} title="Clic : voir. Clic droit : y aller" onClick={() => { store.sound('clic'); store.api.renderer.focusOn(n.pos); }}
            onContextMenu={(e) => sendThere(n.pos, e.shiftKey)}>
            <Icon id={n.icon} /><span><b>{n.title}</b><small>{n.detail}</small></span><b class="chiffre">{clock(n.until - s.time.now)}</b>
          </button>
        </li>
      ))}
    </ul>
  );
}
