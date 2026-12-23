/** Grande carte (Tab ou M) : la ville, l'équipe, la légende. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { DISTRICTS } from '../../data';
import { hero } from '../direct';
import { glyph } from '../glyphs';
import { Icon, type IconId } from '../icons';
import { toggleMap } from '../input';
import { News, news } from '../news';
import { Team, inTrouble } from '../remote';
import { Reputation } from '../reputation';
import { managementKey, store, useGame, useLocal } from '../store';
import { v3Open } from '../text';
import { C } from './base';
import { SERVICE_ICONS, type Shape } from './blips';
import { MapCanvas } from './canvas';
import { mark } from './draw';

const LEGEND: { shape: Shape; color: string; name: string; icon?: IconId; hollow?: boolean }[] = [
  { shape: 'rond', color: C.equipe, name: 'Tes hommes' }, { shape: 'auto', color: C.equipe, name: 'Ta voiture' },
  { shape: 'triangle', color: C.gang, name: 'Ennemi vu' }, { shape: 'carre', color: C.police, name: 'Police vue' },
  { shape: 'losange', color: C.coup, name: 'Gros coup' }, { shape: 'alerte', color: C.accent, name: 'Événement' },
  { shape: 'icone', icon: 'planque', color: C.equipe, name: 'Planque, relais' }, { shape: 'icone', icon: 'argent', color: '#a3abb8', name: 'Commerçant' },
  { shape: 'icone', icon: 'main', color: C.accent, name: 'Receleur' }, { shape: 'icone', icon: SERVICE_ICONS.boutique, color: C.accent, name: 'Boutique' },
  { shape: 'icone', icon: SERVICE_ICONS.hopital, color: C.accent, name: 'Hôpital' }, { shape: 'icone', icon: SERVICE_ICONS.avocat, color: C.accent, name: 'Avocat' },
  { shape: 'icone', icon: SERVICE_ICONS.concessionnaire, color: C.accent, name: 'Concessionnaire' }, { shape: 'rond', color: C.accent, name: 'Bien à vendre', hollow: true },
];
/** La ville d'avant la V3 n'a ni services ni biens. */
const V2_LEGEND = 8;
function Symbol({ item }: { item: (typeof LEGEND)[number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let left = 20;
    const paint = () => {
      const c = ref.current;
      const g = c?.getContext('2d');
      if (!c || !g) return;
      g.clearRect(0, 0, 44, 44);
      mark(g, { ...item, pos: { x: 0, z: 0 }, label: '', heading: Math.PI }, 22, 22, 1.9);
      // L'icône se décode après coup.
      if (item.icon && !glyph(item.icon, item.color) && left-- > 0) setTimeout(paint, 60);
    };
    paint();
  }, []);
  return <canvas ref={ref} width="44" height="44" aria-hidden="true" />;
}
export function BigMap() {
  const { mapOpen } = useLocal((l) => l.mapOpen);
  return mapOpen ? <BigMapBody /> : null;
}
function BigMapBody() {
  const s = useGame((x) => `${managementKey(x)}${news(x).length}`);
  const [hover, setHover] = useState('');
  const { mapTab } = useLocal((l) => l.mapTab);
  const bad = inTrouble(s).length, open = v3Open(store.api.map);
  const tab = open ? mapTab : 'ville';
  const { map } = store.api;
  const mission = s.phase === 'mission';
  return (
    <div class="grande-carte" onPointerDown={(e) => { if (e.target === e.currentTarget) toggleMap(); }}>
      <section aria-label="Carte de la ville">
        <div class="grande-carte-vue" style={{ aspectRatio: `${map.width} / ${map.depth}` }}>
          <MapCanvas big onHover={setHover} />
          <p class="grande-carte-aide">{hover ? <b>{hover}</b> : tab === 'equipe' ? 'Clic : choisir la cible de ton équipe' : hero(s) ? 'Clic droit : y aller tout seul. Bouge pour reprendre la main' : mission ? <>Clic : y amener la vue. Clic droit : y envoyer l'équipe</> : 'Clic : y amener la vue'}</p>
        </div>
        <aside>
          <header>{open ? <nav class="carte-onglets" aria-label="Carte et équipe">
            {(['ville', 'equipe'] as const).map((id) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => { store.sound('clic'); store.set({ mapTab: id }); }}>{id === 'ville' ? 'La ville' : 'L\'équipe'}{id === 'equipe' && bad > 0 && <b class="moins"> !</b>}</button>)}
          </nav> : <h2>La ville</h2>}<button type="button" class="rond" aria-label="Fermer la carte" onClick={toggleMap}><Icon id="fermer" /></button></header>
          <div class="carte-corps" key={tab}>{tab === 'equipe' ? <Team /> : <>
          {map.districts.map((d) => {
            const held = d.streetIds.filter((id) => s.streets[id].owner === 'joueur').length;
            const { controlled, reputation } = s.districts[d.id];
            return (
              <div class="quartier-ligne" key={d.id}>
                <h3>{DISTRICTS[d.id].name}<span class={held ? 'mieux' : 'doux'}>{controlled ? 'Contrôlé' : `${held} rue${held > 1 ? 's' : ''} sur ${d.streetIds.length}`}</span></h3>
                <Reputation value={reputation} />
              </div>
            );
          })}
          <News />
          <ul class="legende">{LEGEND.slice(0, open ? undefined : V2_LEGEND).map((l) => <li key={l.name}><Symbol item={l} />{l.name}</li>)}</ul>
          </>}</div>
        </aside>
      </section>
    </div>
  );
}
