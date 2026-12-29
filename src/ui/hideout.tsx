/** Gestion entre deux missions : ressources, conseils, ville, planque, jalons. */
import type { ComponentChildren } from 'preact';
import { businessIncome, businessUpgradeCost, garageRoom, isManAvailable, launderSources, manStats, maxMen, roomUpgradeCost, shopIncome, vehiclePrices } from '../core/economy';
import { isNamed } from '../core/crime';
import { buildingAt, isPlaceKnown } from '../core/nav';
import { V4_OPEN, content, itemById, openRelays, rectCenter, nearestStreet } from '../core/query';
import { checkCommand } from '../core/sim';
import {
  type BusinessId, type Command, type DistrictId, type GameState, type SiteId, type StoredVehicle, type Man, type MissionKind, type RoomId, type ShopId, type StreetId,
} from '../core/types';
import { garagePlaces } from '../core/property';
import { backupCount, bribeCost, isTargeted, lotOf, streetDifficulty, streetFoes } from '../core/world';
import { ACTIONS, BUSINESS, DISTRICTS, GANGS, HIDEOUT, MILESTONES, MISSIONS, PLAYER, SHOPS, STREETS, TRAFFIC, VEHICLES } from '../data';
import { Affairs, affairAlerts, openAffairs } from './affairs';
import { openCases } from './cases';
import { Heat } from './combat';
import { CarExtras, Estate, propertyName, startsFrom } from './estate';
import { awayLeft, awayText, openSentence } from './hospital';
import { Icon, Place, Portrait, type IconId } from './icons';
import { businessAt, shopAt, streetHeld } from './income';
import { toggleMap, togglePanel, togglePause } from './input';
import { keyLabel } from './keyboard';
import { MiniMap } from './map';
import { News } from './news';
import { Reputation } from './reputation';
import { openPauseMenu } from './menu';
import { Money, moneyAlert } from './money';
import { Amounts, Bar, Button, Plaque, Purses, RESOURCES, confirmModal, whyNot } from './parts';
import { Loadout, Men, Stock } from './people';
import { advice, canTake, isBeginner, nearby, siteSpot } from './places';
import { inTrouble } from './remote';
import { Prestige } from './prestige';
import { jailed, openPrison } from './prison';
import { DayLine } from './weather';
import { caseTitle, closedNote } from './text-v4';
import { managementKey, panels, store, useGame, useLocal, type PanelId } from './store';
import { siteKind, siteName, openUnlocks, ACTION_GAINS, DIFFICULTY_MAX, MISSION_NAMES, REMOTE_NAMES, clock, dec, difficultyName, foesText, inner, int, missionTitle, money, pct, squadSize, squadText, theStreet, unlockHint, unlockName, v3Open, wallet } from './text';

const TABS: Record<PanelId, { name: string; icon: IconId }> = {
  ville: { name: 'Ville', icon: 'ville' }, planque: { name: 'Planque', icon: 'planque' }, hommes: { name: 'Hommes', icon: 'hommes' },
  stock: { name: 'Stock', icon: 'stock' }, biens: { name: 'Biens', icon: 'cadenas' }, argent: { name: 'Argent', icon: 'argent' }, jalons: { name: 'Jalons', icon: 'jalons' }, affaires: { name: 'Affaires', icon: 'affaires' },
};
const heistStreet = (): StreetId => store.api.map.heist.streetId;

export function Hideout() {
  const { panel } = useLocal((l) => l.panel);
  return (
    <>
      <div class="voile" aria-hidden="true" />
      <Resources />
      <Todo />
      <section class="hud-droite"><DayLine /><Police /></section>
      <nav class="onglets" aria-label="Gestion">
        {panels().map((id, i) => <Tab key={id} id={id} index={i} />)}
        <MapTab />
      </nav>
      <GoOut />
      {!panel && <><section class="coin" aria-label="En ville"><News /></section><MiniMap /></>}
      {panel && (
        <aside class="panneau" key={panel} aria-label={TABS[panel].name}>
          {panel === 'ville' && <City />}
          {panel === 'planque' && <Rooms />}
          {panel === 'hommes' && <Men />}
          {panel === 'stock' && <Stock />}
          {panel === 'biens' && <Estate />}
          {panel === 'argent' && <Money />}
          {panel === 'jalons' && <Milestones />}
          {panel === 'affaires' && V4_OPEN && <Affairs />}
        </aside>
      )}
    </>
  );
}

export function PanelHead({ title, children, back }: { title: ComponentChildren; children?: ComponentChildren; back?: () => void }) {
  return (
    <header class="panneau-tete">
      {back && <button type="button" class="rond" aria-label="Retour" onClick={() => { store.sound('ferme'); back(); }}><Icon id="retour" /></button>}
      <h2>{title}</h2>
      {children}
      <button type="button" class="rond" aria-label="Fermer le panneau" onClick={() => { store.sound('ferme'); store.set({ panel: null, prep: null }); }}><Icon id="fermer" /></button>
    </header>
  );
}

/** Seulement ce qui existe sur la carte. */
const streetIds = () => store.api.map.streetIds;
const shown = () => content(store.api.map);

function badge(s: GameState, id: PanelId): number {
  if (id === 'jalons') return shown().milestones.filter((m) => s.milestones[m].status === 'atteint').length;
  if (id === 'ville') return streetIds().filter((x) => s.streets[x].attack?.warned).length;
  if (id === 'affaires') return affairAlerts(s);
  if (id === 'argent') return moneyAlert(s);
  if (id === 'biens') return Object.values(s.estate.list).filter((p) => p.tenant?.complaintUntil || (p.candidate && !p.tenant) || (V4_OPEN && p.squat && p.squat.occupants > 0 && !p.squat.kept)).length;
  return 0;
}
/** La carte et les équipes dehors, au même rang que le reste. */
function MapTab() {
  const s = useGame((x) => inTrouble(x).length);
  const n = inTrouble(s).length;
  return <button type="button" class="onglet" title={`Carte et équipe (${keyLabel('carte')})`} onClick={toggleMap}><Icon id="carte" /><span>Carte</span>{n > 0 && <b class="puce chiffre">{n}<span class="sr"> à voir</span></b>}</button>;
}
function Tab({ id, index }: { id: PanelId; index: number }) {
  const s = useGame((x) => badge(x, id));
  const { panel } = useLocal((l) => l.panel === id);
  const n = badge(s, id);
  return (
    <button type="button" class="onglet" title={`Touche ${index + 1}`} aria-pressed={panel === id} onClick={() => togglePanel(id)}>
      <Icon id={TABS[id].icon} /><span>{TABS[id].name}</span><kbd>{index + 1}</kbd>
      {n > 0 && <b class="puce chiffre">{n}<span class="sr"> à voir</span></b>}
    </button>
  );
}

const readyMen = (s: GameState): Man[] => s.men.filter((m) => isManAvailable(s, m.id));
export const openStroll = (vehicleId: number | null = null): void => {
  const streetId = store.api.map.hideout.streetId;
  openPrep('sortie', streetId);
  store.set({ prep: { kind: 'sortie', streetId, vehicleId, player: true }, squad: [] });
};
/** L'action la plus visible de la planque. Jamais pendant une préparation : Entrée y lance autre chose, ou rien. */
function GoOut() {
  const s = useGame((x) => `${x.player.status.kind}${Math.ceil(awayLeft(x) ?? -1)}${jailed(x) !== null}`);
  const { prep } = useLocal((l) => l.prep !== null);
  if (prep) return null;
  const away = awayText(s);
  return (
    <button type="button" class={`sortir ${away ? 'attend' : ''}`} onClick={() => (s.player.status.kind === 'arrete' ? openSentence() : jailed(s) ? openPrison() : openStroll())}>
      <b>{jailed(s) ? 'La prison' : 'Sortir en ville'}<kbd>Entrée</kbd></b>{away && <small>{away}</small>}
    </button>
  );
}

function Resources() {
  const s = useGame((x) => `${Math.floor(x.resources.money)}|${Math.floor(x.resources.materials)}|${Math.floor(x.resources.influence)}|${x.resources.parts}|${Math.floor(x.finance.dirty)}`);
  const more = RESOURCES.filter((r) => r.id !== 'money' && s.resources[r.id] >= 1);
  return (
    <section class="ressources" aria-label="Ressources">
      <Purses dirty={s.finance.dirty} clean={s.resources.money} />
      {more.map((r) => (
        <span key={r.id} class={r.id} title={r.id === 'parts' ? 'Pièces, pour relancer un bonus' : r.name}>
          <Icon id={r.icon} /><b class="chiffre">{int(s.resources[r.id])}</b><span class="sr">{r.name}</span>
        </span>
      ))}
      <button type="button" class="rond" aria-label={`Pause (${keyLabel('pause')})`} onClick={togglePause}><Icon id="pause" /></button>
      <button type="button" class="rond" aria-label="Menu (Échap)" onClick={openPauseMenu}><Icon id="menu" /></button>
    </section>
  );
}

function Police() {
  const s = useGame((x) => `${Math.floor(x.police.heat)}|${Math.floor(x.resources.money)}|${store.rev}`);
  const price = bribeCost(s);
  const open = s.unlocks.includes('pot_de_vin');
  return (
    <>
      <Heat />
      {open && (
        <Button command={{ type: 'pay_bribe' }} why={whyNot(s, { type: 'pay_bribe' }, { cost: { money: price, materials: 0, influence: 0, parts: 0 }, say: { inutile: 'Personne ne te cherche' } })}>
          Pot-de-vin <b class="chiffre">{money(price)}</b>
        </Button>
      )}
    </>
  );
}

// --- Conseils -------------------------------------------------------------------------

interface Tip { id: string; text: string; detail: string; go: () => void; key?: string }
export const openPrep = (kind: MissionKind, streetId: StreetId): void => {
  const state = store.api.getState()!;
  store.sound('ouvre');
  store.api.renderer.focusOn(rectCenter(kind === 'sortie' ? store.api.map.hideout.entrance : kind === 'braquage' ? store.api.map.heist.interior : store.api.map.streets[streetId].captureZone));
  store.set({
    panel: 'ville', prep: { kind, streetId },
    squad: state.men.filter((m) => isManAvailable(state, m.id)).slice(0, MISSIONS.squadMax).map((m) => m.id),
  });
};
function tips(s: GameState): Tip[] {
  const out: Tip[] = [], next = advice(s);
  const show = (panel: PanelId) => () => { store.sound('ouvre'); store.set({ panel, prep: null }); };
  const ready = s.men.filter((m) => isManAvailable(s, m.id)).map((m) => m.id);
  for (const id of shown().milestones) {
    if (s.milestones[id].status === 'atteint') out.push({ id, text: 'Toucher ta récompense', detail: MILESTONES[id].name, go: show('jalons') });
  }
  if (!checkCommand(s, { type: 'collect', businessId: null })) {
    const total = shown().businesses.reduce((n, id) => n + s.businesses[id].stored.money, 0);
    out.push({ id: 'recolte', text: 'Récolter les business', detail: `${money(total)} en attente`, key: 'R', go: () => { store.sound('valide'); store.dispatch({ type: 'collect', businessId: null }); } });
  }
  const recruit = s.recruits.find((r) => !checkCommand(s, { type: 'recruit', manId: r.man.id }));
  if (recruit) out.push({ id: 'recrue', text: 'Recruter un homme', detail: s.recruits.some((r) => !r.cost.money) ? 'L\'un d\'eux ne demande rien' : `Dès ${money(Math.min(...s.recruits.map((r) => r.cost.money)))}`, go: show('hommes') });
  const lot = streetIds().find((x) => shown().businesses.some((b) => !checkCommand(s, { type: 'build_business', businessId: b, streetId: x })));
  if (lot) out.push({ id: 'local', text: 'Ouvrir un business', detail: STREETS[lot].name, go: show('ville') });
  if (!s.men.length) { if (!recruit) out.push({ id: 'seul', text: 'Refaire une équipe', detail: 'Gagne d\'abord de quoi recruter', go: show('hommes') }); }
  else if (!ready.length) {
    // Envoyés depuis la carte, ils ne sont pas blessés : ils travaillent.
    const hurt = s.men.every((m) => m.injury);
    out.push({ id: 'repos', text: hurt ? 'Attendre un rétablissement' : 'Attendre tes hommes', detail: hurt ? 'Toute l\'équipe est blessée' : 'Aucun n\'est libre pour l\'instant', go: show('hommes') });
  }
  else {
    // Un seul coup conseillé à la fois : ceux-ci attendent que les premiers pas soient faits.
    const heist = { type: 'start_mission', kind: 'braquage', streetId: heistStreet(), manIds: ready } as const;
    if (next === null && !checkCommand(s, heist)) out.push({ id: 'braquage', text: 'Braquer l\'épicerie de nuit', detail: 'De l\'argent vite gagné', go: () => openPrep('braquage', heistStreet()) });
    const street = streetIds().find((x) => !checkCommand(s, { type: 'start_mission', kind: 'prise', streetId: x, manIds: ready }));
    if (next === null && street) out.push({ id: 'rue', text: `Prendre ${theStreet(STREETS[street].name)}`, detail: `${money(streetHeld(s, street).money)} par minute`, go: () => openPrep('prise', street) });
  }
  if (next === 'epicerie') out.unshift({ id: 'braquage', text: 'Braquer l\'épicerie', detail: 'Ton premier coup : une flèche t\'y mène', go: () => openStroll() });
  if (next === 'rue') out.unshift({ id: 'rue', text: `Prendre ${theStreet(STREETS.rue_acacias.name)}`, detail: `${money(streetHeld(s, 'rue_acacias').money)} par minute, une flèche t'y mène`, go: () => openStroll() });
  const waiting = Object.entries(s.estate.list).find(([, p]) => p.tenant?.complaintUntil || (p.candidate && !p.tenant && p.use === 'location'));
  if (waiting) out.unshift({ id: 'bien', text: waiting[1].tenant ? 'Répondre à ton locataire' : 'Louer ton bien', detail: propertyName(waiting[0]), go: () => { show('biens')(); store.set({ propertyId: waiting[0] }); } });
  // Les premiers pas de la V3 : voler, vendre, blanchir.
  if (v3Open(store.api.map)) {
    if (next === 'maison') out.unshift({ id: 'vol', text: 'Cambrioler une maison', detail: 'Observe-la d\'abord, entre quand elle est vide', go: () => openStroll() });
    else if (next === 'vente') {
      const { map } = store.api, count = s.finance.goods.length + s.player.bag.length;
      const known = map.services.some((x) => { const at = x.kind === 'receleur' ? buildingAt(map, x.pos, 3) : null; return at !== null && isPlaceKnown(s, at); });
      out.unshift({ id: 'vente', text: 'Vendre ce que tu as volé', detail: `${count} objet${count > 1 ? 's' : ''}. ${known ? 'Les receleurs sont sur la carte' : 'Trouve un receleur : explore, ou paie pour les lieux cachés'}`, go: toggleMap });
    }
  }
  if (s.unlocks.includes('blanchiment') && s.finance.dirty >= 100 && !Object.keys(s.finance.launder).length && launderSources(s).length) out.unshift({ id: 'blanchir', text: 'Blanchir ton argent', detail: `${money(s.finance.dirty)} d'argent sale dort ici`, go: show('argent') });
  if (s.finance.stage !== 'calme') out.unshift({ id: 'fisc', text: 'Le fisc s\'intéresse à toi', detail: 'Baisse les sommes, ou prends un avocat', go: show('argent') });
  if (V4_OPEN) {
    if (s.crime.stain) out.unshift({ id: 'laver', text: 'Laver tes vêtements', detail: 'Ils sont tachés : celui qui les remarque peut te dénoncer', go: () => { store.sound('valide'); store.dispatch({ type: 'wash_clothes' }); } });
    const offer = s.contracts.list.find((c) => c.status === 'propose'), hunted = openCases(s).find((c) => c.progress >= 50 && isNamed(c));
    if (offer) out.unshift({ id: 'contrat', text: 'Répondre à un contrat', detail: offer.title, go: () => openAffairs('contrats', { contractId: offer.id }) });
    if (hunted) out.unshift({ id: 'dossier', text: 'Étouffer une enquête', detail: `${caseTitle(hunted)}, ${Math.round(hunted.progress)} %`, go: () => openAffairs('dossiers', { caseId: hunted.id }) });
  }
  const room = shown().rooms.find((r) => !checkCommand(s, { type: 'upgrade_room', roomId: r }));
  if (room) out.push({ id: 'piece', text: s.rooms[room].level ? `Améliorer : ${HIDEOUT.rooms[room].name.toLowerCase()}` : `Construire : ${HIDEOUT.rooms[room].name.toLowerCase()}`, detail: HIDEOUT.rooms[room].description, go: show('planque') });
  // Tant qu'il n'a rien réussi, le premier coup passe devant les offres et la gestion.
  const first = isBeginner(s) ? out.findIndex((t) => t.id === 'braquage' || t.id === 'vol') : -1;
  if (first > 0) out.unshift(...out.splice(first, 1));
  const urgent = streetIds().some((x) => s.streets[x].attack?.warned);
  return out.slice(0, urgent ? 2 : 3);
}
function Todo() {
  const s = useGame((x) => tips(x).map((t) => t.id + t.detail).join('|'));
  const list = tips(s);
  if (!list.length) return null;
  return (
    <section class="conseils" aria-label="À faire">
      <h2>À faire</h2>
      {list.map((t) => (
        <button type="button" key={t.id} onClick={t.go}><b>{t.text}{t.key && <kbd>{t.key}</kbd>}</b><small>{t.detail}</small></button>
      ))}
    </section>
  );
}

// --- Ville ------------------------------------------------------------------------------

function Level({ value, max }: { value: number; max: number }) {
  return <span class="niveau" aria-label={`Niveau ${value} sur ${max}`}>{Array.from({ length: max }, (_, i) => <i key={i} class={i < value ? 'plein' : ''} />)}</span>;
}
function Difficulty({ value }: { value: number }) {
  return <span class="difficulte" title={`${difficultyName(value)} : difficulté ${value} sur ${DIFFICULTY_MAX}`}><b class="chiffre">{value}</b><span class="paliers">{Array.from({ length: DIFFICULTY_MAX }, (_, i) => <i key={i} class={i < value ? 'plein' : ''} />)}</span><span class="sr">Difficulté {value} sur {DIFFICULTY_MAX}</span></span>;
}

function City() {
  const s = useGame(managementKey);
  const { prep, district } = useLocal((l) => (l.prep ? `${l.prep.kind}${l.prep.streetId}` : l.district));
  if (prep) return <Prep />;
  const { districts, sites, shops } = store.api.map;
  const def = districts.find((d) => d.id === district) ?? districts[0]!;
  // Un quartier sans rue à prendre, sans coup et sans commerce n'a rien à montrer ici.
  const listed = districts.filter((d) => d === def || d.streetIds.length || [...sites, ...shops].some((x) => STREETS[x.streetId]?.district === d.id));
  const wait = s.heist.availableAt - s.time.now;
  return (
    <>
      <PanelHead title="La ville">
        <Button icon="argent" shortcut="R" command={{ type: 'collect', businessId: null }} why={whyNot(s, { type: 'collect', businessId: null }, { say: { inutile: 'Rien à récolter' } })}>Tout récolter</Button>
      </PanelHead>
      {listed.length > 1 && (
        <nav class="quartiers" aria-label="Quartiers">
          {listed.map((d) => {
            const mine = d.streetIds.filter((x) => s.streets[x].owner === 'joueur').length;
            const alert = d.streetIds.some((x) => s.streets[x].attack?.warned);
            return (
              <button type="button" key={d.id} aria-pressed={d.id === def.id} onClick={() => { store.sound('clic'); store.set({ district: d.id }); }}>
                <b>{DISTRICTS[d.id].name}</b><small>{alert ? <span class="attaque">Attaque annoncée</span> : `${mine} rue${mine > 1 ? 's' : ''} sur ${d.streetIds.length}`}</small>
              </button>
            );
          })}
        </nav>
      )}
      <div class="defile" key={def.id}>
        <District s={s} id={def.id} />
        {def.id === 'banlieue' && <article class="carte rang">
          <header><Plaque>Sortir en ville</Plaque>
            <Button kind="plein" onClick={() => openStroll()} why={readyMen(s).length || !awayText(s) ? null : 'Personne ne peut sortir'}>Choisir l'équipe</Button></header>
          <p class="doux">Va où tu veux, agis sur place, dans l'ordre que tu veux.</p>
        </article>}
        {STREETS[heistStreet()].district === def.id && <article class="carte rang">
          <Place id="epicerie" />
          <header><Plaque>Épicerie de nuit</Plaque><Difficulty value={1} /></header>
          <div class="cote"><p class="doux">La caisse suffit. Le coffre donne toujours un objet.</p>
            <Button onClick={() => openPrep('braquage', heistStreet())} why={wait > 0 ? `L'épicier se méfie encore ${clock(wait)}` : closedNote(s, store.api.map.heist.buildingId)}>Préparer le braquage</Button></div>
        </article>}
        {[...def.streetIds].sort((a, b) => streetDifficulty(s, a) - streetDifficulty(s, b)).map((id) => <Street key={id} s={s} id={id} />)}
        {store.api.map.sites.filter((x) => STREETS[x.streetId].district === def.id).map((x) => <SiteCard key={x.id} s={s} id={x.id} />)}
        <Rackets s={s} id={def.id} />
      </div>
    </>
  );
}
function District({ s, id }: { s: GameState; id: DistrictId }) {
  const { reputation, controlled, bossBeaten } = s.districts[id];
  // Une guerre a pu donner une rue à un autre gang : on nomme tous ceux qui en tiennent une.
  const { streetIds: own, bossStreet } = store.api.map.districts.find((d) => d.id === id)!;
  const gangs = [...new Set(own.filter((x) => s.streets[x].owner === 'gang').map((x) => s.streets[x].gang))];
  if (!own.length) return <article class="quartier"><Reputation value={reputation} /><p class="doux">Aucun gang ne tient ce quartier.</p></article>;
  const rival = (gangs.length ? gangs : [s.streets[own[0]!].gang]).map((g) => inner(GANGS[g].name)).join(' et ');
  const data = DISTRICTS[id];
  return (
    <article class="quartier">
      <Reputation value={reputation} />
      <p class="doux">{controlled ? <><b class="mieux">Quartier contrôlé.</b> Revenus +{pct(data.controlledIncomeMult - 1)}, attaques plus rares.</>
        : <>En face : {rival}{bossBeaten ? ', sans chef' : ''}. {bossBeaten ? 'Reprends une de ses rues' : `Prends ${theStreet(STREETS[bossStreet ?? own[0]!].name)}, celle du chef,`} pour contrôler le quartier : revenus +{pct(data.controlledIncomeMult - 1)}.</>}</p>
    </article>
  );
}
/** Un coup signature se lance sur place : ici, on apprend qu'il existe et quand il est prêt. */
function SiteCard({ s, id }: { s: GameState; id: SiteId }) {
  const open = s.unlocks.includes(id);
  const wait = s.sites[id].availableAt - s.time.now;
  const site = store.api.map.sites.find((x) => x.id === id)!;
  return (
    <article class="carte rang">
      <header>
        <button type="button" class="plaque-lien" title="Voir sur la carte" onClick={() => store.api.renderer.focusOn(siteSpot(site))}><Plaque>{siteName(id)}</Plaque></button>
        <span class={open && wait <= 0 ? 'mieux' : 'doux'}>{!open ? <Icon id="cadenas" /> : wait > 0 ? <>Dans <b class="chiffre">{clock(wait)}</b></> : 'Prêt'}</span>
      </header>
      <p class="doux">{open ? `${ACTION_GAINS[siteKind(id)]}. Va sur place${site.hours ? `, de ${site.hours[0] % 24} h à ${site.hours[1] % 24} h` : ' pour le lancer'}.` : unlockHint(id)}</p>
    </article>
  );
}
function Rackets({ s, id }: { s: GameState; id: DistrictId }) {
  const shops = store.api.map.shops.filter((x) => STREETS[x.streetId].district === id);
  if (!shops.length) return null;
  const open = s.unlocks.includes('racket');
  return (
    <article class="carte rang">
      <header><h3>Commerçants</h3><small class="doux">{open ? 'Menacé ou protégé, il peut appeler à l\'aide : ignoré, il ne paie plus' : unlockHint('racket')}</small></header>
      <ul class="rackets">
        {shops.map((x) => {
          const { name } = SHOPS[x.id];
          return (
            <li key={x.id}>
              <button type="button" title="Voir sur la carte" onClick={() => { store.sound('clic'); store.api.renderer.focusOn(x.door); }}><b>{name}</b><small class="doux">{STREETS[x.streetId].name}</small></button>
              <ShopState s={s} id={x.id} />
            </li>
          );
        })}
      </ul>
    </article>
  );
}
/** Ce qu'un commerçant rapporte, ou rapporterait. */
function ShopState({ s, id }: { s: GameState; id: ShopId }) {
  const { status, deal, until, callUntil } = s.shops[id];
  return callUntil !== null ? <span class="appelle">Il appelle <b class="chiffre">{clock(callUntil - s.time.now)}</b></span>
    : status === 'protege' ? <span class="mieux">{deal === 'protection' ? 'Protégé' : 'Menacé'}, <b class="chiffre">{dec(shopIncome(s, id))} $</b>/min</span>
    : status === 'refuse' && until > s.time.now ? <span class="doux">Refuse encore <b class="chiffre">{clock(until - s.time.now)}</b></span>
    : <span class="doux">{dec(shopAt(s, id, 'menace'))} $/min à prendre</span>;
}
/** Rue tenue sans local à business. Son revenu est juste au-dessus : restent ses commerces et son relais. */
function Yields({ s, id }: { s: GameState; id: StreetId }) {
  const { map } = store.api, shops = map.shops.filter((x) => x.streetId === id), relay = map.relays.some((x) => x.streetId === id);
  if (!shops.length && !relay) return null;
  return (
    <div class="local apports">
      {shops.map((x) => <p class="ligne" key={x.id}><span class="doux">{SHOPS[x.id].name}</span><ShopState s={s} id={x.id} /></p>)}
      {relay && <p class="ligne"><span class="doux">Relais</span><span>Tu peux y rentrer et en repartir</span></p>}
    </div>
  );
}
function Street({ s, id }: { s: GameState; id: StreetId }) {
  const street = s.streets[id];
  const data = STREETS[id];
  const mine = street.owner === 'joueur';
  const installed = shown().businesses.find((b) => s.businesses[b].streetId === id && s.businesses[b].level > 0);
  const attack = street.attack?.warned ? street.attack.at - s.time.now : null;
  const later = shown().businesses.filter((b) => s.businesses[b].level === 0 && !s.unlocks.includes(b));
  return (
    <article class={`carte rang ${attack !== null ? 'menacee' : ''}`}>
      <Place id={id} />
      <header>
        <button type="button" class="plaque-lien" title="Voir sur la carte" onClick={() => store.api.renderer.focusOn(rectCenter(store.api.map.streets[id].captureZone))}>
          <Plaque tone={mine ? 'equipe' : 'gang'}>{data.name}</Plaque>
        </button>
        {mine ? <span class="tenue">À nous</span> : <Difficulty value={streetDifficulty(s, id)} />}
      </header>
      <div class="cote">
        <p><span class="doux">Par minute</span> <Amounts value={streetHeld(s, id)} digits={1} /></p>
        {!mine && (
          <Button onClick={() => openPrep('prise', id)} why={canTake(s, id) ? null : unlockHint(s.unlocks.includes(id) ? 'prise_rue' : id)}>
            Préparer l'attaque
          </Button>
        )}
      </div>
      {attack !== null && <Button kind="plein" icon="alerte" onClick={() => openPrep('defense', id)}>Défendre, assaut dans <b class="chiffre">{clock(attack)}</b></Button>}
      {installed && <Business s={s} id={installed} stopped={!mine} />}
      {mine && !installed && !lotOf(id) && <Yields s={s} id={id} />}
      {mine && !installed && lotOf(id) && (
        <div class="local">
          <h3>Local vide</h3>
          {shown().businesses.filter((b) => s.businesses[b].level === 0 && s.unlocks.includes(b)).map((b) => {
            const cost = businessUpgradeCost(s, b);
            const command = { type: 'build_business', businessId: b, streetId: id } as const;
            return (
              <div key={b} class="offre">
                <Place id={b} class="vignette" />
                <span><b>{BUSINESS.types[b].name}</b><small class="doux">{BUSINESS.types[b].description}</small></span>
                <span class="par-minute"><Amounts value={businessAt(s, b, 1)} digits={1} /> <small>/min</small></span>
                <Button command={command} why={whyNot(s, command, { cost, clean: true, unlock: b })}>Ouvrir {cost && <Amounts value={cost} have={s.resources} />}</Button>
              </div>
            );
          })}
          {later.length > 0 && <p class="doux">Plus tard : {later.map((b) => <span key={b} title={unlockHint(b)}>{BUSINESS.types[b].name}</span>).flatMap((x, i) => (i ? [', ', x] : [x]))}</p>}
          {shown().businesses.every((b) => s.businesses[b].level > 0) && <p class="doux">Tous tes business sont déjà installés.</p>}
        </div>
      )}
    </article>
  );
}
function Business({ s, id, stopped }: { s: GameState; id: BusinessId; stopped: boolean }) {
  const b = s.businesses[id];
  const data = BUSINESS.types[id];
  const output = businessIncome(s, id);
  const cost = businessUpgradeCost(s, id);
  const main = output.money >= output.materials ? 'money' : 'materials';
  const cap = output[main] * data.storageMinutes;
  const collect = { type: 'collect', businessId: id } as const;
  const upgrade = { type: 'upgrade_business', businessId: id } as const;
  return (
    <div class="local">
      <Place id={id} />
      <h3>{data.name} <Level value={b.level} max={BUSINESS.maxLevel} /></h3>
      {stopped ? <p class="moins">À l'arrêt tant que la rue est au gang.</p> : (
        <p class="ligne"><span class="doux">Par minute</span><Amounts value={output} digits={1} />
          {cost && <span class="suite">→ <Amounts value={businessAt(s, id, b.level + 1)} digits={1} /></span>}
        </p>
      )}
      <Bar value={b.stored[main]} max={cap} tone={b.stored[main] >= cap * 0.98 ? 'plein' : ''} label="Stock à récolter" />
      <p class="ligne"><span class="doux">{b.stored[main] >= cap * 0.98 ? 'Coffre plein, la production est perdue' : 'En attente'}</span><Amounts value={b.stored} /></p>
      <div class="duo">
        <Button command={collect} why={whyNot(s, collect, { say: { inutile: 'Rien à récolter' } })}>Récolter</Button>
        <Button command={upgrade} why={whyNot(s, upgrade, { cost, clean: true })}>Améliorer {cost && <Amounts value={cost} have={s.resources} />}</Button>
      </div>
    </div>
  );
}

// --- Préparation d'une mission ------------------------------------------------------------

function Prep() {
  const s = useGame(managementKey);
  const { squad, prep } = useLocal((l) => `${l.squad.join()}|${l.prep?.kind}${l.prep?.streetId}${l.prep?.vehicleId}${l.prep?.player}${l.prep?.propertyId}`);
  if (!prep) return null;
  const { kind, streetId } = prep;
  const stroll = kind === 'sortie', me = stroll && prep.player === true;
  const most = me ? PLAYER.followersMax : MISSIONS.squadMax;
  const street = STREETS[streetId];
  // Ce qui viendra vraiment : le gang qui tient la rue aujourd'hui, sans un chef déjà battu.
  const foes = kind === 'prise' ? streetFoes(s, streetId, 'prise') : kind === 'defense' ? streetFoes(s, streetId, 'vague') : null;
  const heistGuard = kind === 'braquage' && s.streets[streetId].owner === 'gang' ? MISSIONS.braquage.gang : {};
  const chosen = squad.filter((id) => s.men.some((m) => m.id === id));
  const home = store.api.map.hideout.streetId;
  const relays = stroll ? openRelays(s, store.api.map) : [];
  // La voiture part de la planque seulement, et n'est peut-être plus au garage.
  const bases = me ? startsFrom(s) : [];
  const base = bases.find((p) => p.id === prep.propertyId);
  const car = stroll && streetId === home && !base ? s.garage.find((v) => v.id === prep.vehicleId) : undefined;
  const command: Command = me ? { type: 'enter_city', streetId: base?.streetId ?? streetId, followerIds: chosen, ...(car && { vehicleId: car.id }), ...(base && { propertyId: base.id }) }
    : { type: 'start_mission', kind, streetId, manIds: chosen, ...(car && { vehicleId: car.id }) };
  const away = me ? awayText(s) : null;
  const heads = chosen.length + (me ? 1 : 0);
  const steps = {
    sortie: me ? ['Tu bouges au clavier, tu vises à la souris. En pause, tu donnes des ordres', 'L\'argent est sur toi : à l\'abri une fois rentré, perdu si tu tombes']
      : ['Épicerie : fouille la caisse, le braquage commence', 'Rue du gang : entre dans la zone pour la prendre. Chez toi : gère ton business devant le local', 'Le butin n\'est à toi qu\'une fois ramené à la planque ou à un relais'],
    braquage: ['Entrer sans bruit : personne ne sait encore', 'Vider la caisse, et le coffre si tu oses', 'Ramener tout le monde à la sortie'],
    prise: [`Prendre la zone et la tenir ${MISSIONS.prise.holdTime} secondes`, 'Éliminer tout le gang est facultatif', 'Rue prise : tout le butin restant est pour toi'],
    defense: [`Repousser ${MISSIONS.defense.waves} vagues`, 'Garder au moins un homme debout'],
    // Les actions de la V2 se lancent en ville, jamais d'ici.
    racket: [], fourgon: [], entrepot: [], bijouterie: [], livraison: [], train_fret: [], coffre_banque: [], vente_encheres: [],
  }[kind];
  const attack = s.streets[streetId].attack;
  const difficulty = kind === 'braquage' ? 1 : streetDifficulty(s, streetId);
  const crowd = foes?.count ?? squadSize(heistGuard);
  // Ceux qui viendront ensuite comptent aussi.
  const later = kind === 'prise' ? backupCount(s, streetId) : kind === 'defense' ? crowd * (MISSIONS.defense.waves - 1) : 0;
  // En ville, le garde ne prévient qu'au tout premier braquage.
  const unwarned = squadSize(heistGuard) > 0 && s.heist.done === 0 && s.heist.availableAt === 0;
  return (
    <>
      <PanelHead title={me ? 'Sortir en ville' : MISSION_NAMES[kind]} back={() => store.set({ prep: null })} />
      <div class="defile">
        {!stroll && <Place id={kind === 'braquage' ? 'epicerie' : streetId} class="grand" />}
        <div class="prep-lieu"><Plaque tone={kind === 'defense' ? 'equipe' : kind === 'prise' ? 'gang' : ''}>{missionTitle(kind, streetId)}</Plaque>
          {!stroll && <span>{difficultyName(difficulty)} <Difficulty value={difficulty} /></span>}</div>
        {stroll && (
          <div class="duo" role="group" aria-label="Qui sort">
            <Button pressed={me} onClick={() => store.set({ prep: { ...prep, player: true }, squad: [] })}>Toi</Button>
            <Button pressed={!me} onClick={() => store.set({ prep: { ...prep, player: false }, squad: readyMen(s).slice(0, MISSIONS.squadMax).map((m) => m.id) })}>Tes hommes seuls</Button>
          </div>
        )}
        {me && <Loadout s={s} />}
        <ol class={`etapes ${stroll ? 'libres' : ''}`}>{steps.map((x) => <li key={x}>{x}</li>)}</ol>
        {relays.length + bases.length > 0 && (
          <div class="depart" role="group" aria-label="Départ">
            <h3>Départ</h3>
            {[{ id: home, name: 'Planque', at: store.api.map.hideout.entrance, propertyId: undefined as string | undefined },
              ...relays.map((r) => ({ id: r.streetId, name: `Relais, ${STREETS[r.streetId].name}`, at: r.entrance, propertyId: undefined })),
              ...bases.map((p) => ({ id: p.streetId ?? nearestStreet(store.api.map, p.door), name: p.name, at: p.homeZone, propertyId: p.id })),
            ].map((x) => (
              <Button key={x.propertyId ?? x.id} pressed={base ? x.propertyId === base.id : !x.propertyId && streetId === x.id} onClick={() => {
                store.api.renderer.focusOn(rectCenter(x.at));
                store.set({ prep: { ...prep, streetId: x.id, propertyId: x.propertyId } });
              }}>{x.name}</Button>
            ))}
          </div>
        )}
        {stroll && s.garage.length > 0 && (
          <div class="depart" role="group" aria-label="Voiture">
            <h3>Voiture</h3>
            <Button pressed={!car} onClick={() => store.set({ prep: { ...prep, vehicleId: null } })}>À pied</Button>
            {s.garage.map((v) => (
              <Button key={v.id} pressed={car?.id === v.id} why={v.place !== 'planque' ? `Garée : ${propertyName(v.place)}` : streetId === home && !base ? null : 'Elle est à la planque'} onClick={() => store.set({ prep: { ...prep, vehicleId: v.id } })}>
                {VEHICLES[v.model].name} <small>{VEHICLES[v.model].seats} places</small>
              </Button>
            ))}
          </div>
        )}
        <dl class="valeurs">
          {!stroll && <div><dt>En face</dt><dd>{foes ? foesText(foes) : squadText(heistGuard) || 'L\'épicier seul'}{kind === 'defense' && ' par vague'}</dd></div>}
          {kind === 'prise' && street.reinforcementWaves > 0 && <div><dt>Renforts possibles</dt><dd>{foesText(streetFoes(s, streetId, 'renfort'))}{street.reinforcementWaves > 1 && `, ${street.reinforcementWaves} fois`}</dd></div>}
          {kind === 'prise' && <div><dt>À gagner</dt><dd><Amounts value={{ ...streetHeld(s, streetId), influence: 0 }} digits={1} /> par minute, {street.captureInfluence} influence, {street.containers} caisses</dd></div>}
          {kind === 'braquage' && <div><dt>À gagner</dt><dd>Caisse, coffre, {MISSIONS.braquage.influence} influence</dd></div>}
          {kind === 'defense' && <div><dt>Enjeu</dt><dd>La rue et son business, {MISSIONS.defense.influence} influence</dd></div>}
          {s.police.level > 0 && <div><dt>Police</dt><dd class="moins">Déjà à tes trousses, niveau {s.police.level}</dd></div>}
          {kind === 'defense' && attack && <div><dt>Assaut dans</dt><dd class="chiffre moins">{clock(attack.at - s.time.now)}</dd></div>}
        </dl>
        {kind === 'prise' && <p class="moins">Plus dur qu'en ville : ici, tout le gang t'attend dès le départ. En y allant toi-même, tu ne trouves d'abord que des guetteurs.</p>}
        {unwarned && <p class="moins">Plus dur qu'en ville : ici, le garde tire sans prévenir. En y allant toi-même, il te dit d'abord de partir.</p>}
        <h3>{me ? 'Qui vient avec toi' : 'Équipe'} <span class="chiffre">{chosen.length}/{Math.min(most, s.men.length)}</span></h3>
        <div class="equipe-choix">
          {s.men.map((m) => {
            const ok = isManAvailable(s, m.id);
            const on = chosen.includes(m.id);
            return (
              <button
                type="button" key={m.id} aria-pressed={on} aria-disabled={ok ? undefined : 'true'}
                onClick={() => {
                  if (!ok || (me && !on && chosen.length >= most)) { store.sound('refus'); if (ok) store.toast(`${most} hommes au plus avec toi`, 'mauvais'); return; }
                  store.sound('clic');
                  store.set({ squad: on ? chosen.filter((x) => x !== m.id) : [...chosen, m.id] });
                }}
              >
                <i class="case">{on && <Icon id="valide" />}</i>
                <Portrait id={m.id} scar={m.traits.includes('balafre')} />
                <span><b>{m.name}</b><small class="doux">{ok ? manLine(s, m) : awayLine(s, m)}</small></span>
                <span class="equipements">{(['arme', 'protection', 'accessoire'] as const).map((slot) => {
                  const item = itemById(s, m.equipment[slot]);
                  return item ? <i key={slot} class={`r-${item.rarity}`}><Icon id={item.base} /></i> : null;
                })}</span>
              </button>
            );
          })}
        </div>
      </div>
      <footer class="panneau-pied">
        {car && heads > VEHICLES[car.model].seats && <p class="moins">{VEHICLES[car.model].seats} places seulement : les autres suivront à pied.</p>}
        {crowd + later > chosen.length * 2 && chosen.length > 0 && <p class="moins">{chosen.length} contre {crowd}{later > 0 && `, puis ${later} en renfort`} : reste à couvert et contourne.</p>}
        <Button kind="plein" command={command} why={away ?? whyNot(s, command, {
          unlock: kind === 'prise' ? (s.unlocks.includes(streetId) ? 'prise_rue' : streetId) : undefined,
          say: { pas_encore_disponible: kind === 'braquage' ? s.heist.availableAt <= s.time.now && closedNote(s, store.api.map.heist.buildingId) || `L'épicier se méfie encore ${clock(s.heist.availableAt - s.time.now)}` : 'Aucun assaut annoncé' },
        })} shortcut={stroll ? 'Entrée' : undefined}>{stroll ? 'Sortir en ville' : kind === 'defense' ? 'Défendre la rue' : kind === 'prise' ? 'Attaquer la rue' : 'Lancer le braquage'}</Button>
      </footer>
    </>
  );
}
/** Pourquoi il ne peut pas venir. */
export function awayLine(s: GameState, m: Man): string {
  const team = s.remote.missions.find((r) => r.manIds.includes(m.id) && r.memo.fini !== true);
  return team ? `En mission : ${REMOTE_NAMES[team.kind].toLowerCase()}` : m.injury ? `Blessé, encore ${clock(m.injury.healsAt - s.time.now)}` : 'Pris ailleurs';
}
export function manLine(s: GameState, m: Man): string {
  const { skills } = manStats(s, m.id);
  const armed = itemById(s, m.equipment.arme);
  return !armed ? 'Sans arme' : armed.base === 'batte' ? `Corps à corps ${Math.round(skills.corps_a_corps)}` : `Tir ${Math.round(skills.tir)}`;
}

// --- Pièces de la planque ---------------------------------------------------------------------

function roomEffects(id: RoomId, level: number): { name: string; value: string }[] {
  if (id === 'dortoir') {
    const d = HIDEOUT.rooms.dortoir;
    return [{ name: 'Hommes au plus', value: String(d.maxMenByLevel[level]) }, { name: 'Loyauté à chaque paie', value: `+${d.loyaltyPerPaydayByLevel[level]}` }];
  }
  if (id === 'atelier') {
    const d = HIDEOUT.rooms.atelier;
    return [{ name: 'Pièces au démontage', value: `×\u00a0${dec(d.partsMultByLevel[level]!)}` }, { name: 'Prix d\'une relance', value: pct(d.rerollCostMultByLevel[level]!) }];
  }
  if (id === 'armurerie') return [{ name: 'Réserve de munitions', value: pct(HIDEOUT.rooms.armurerie.reserveMultByLevel[level]!) }];
  if (id === 'bureau') return [{ name: 'Argent des affaires', value: pct(HIDEOUT.rooms.bureau.incomeMultByLevel[level]!) }];
  return [{ name: 'Temps de guérison', value: pct(HIDEOUT.rooms.infirmerie.injuryTimeMultByLevel[level]!) }];
}
function Rooms() {
  const s = useGame(managementKey);
  const { rooms } = useLocal((l) => l.rooms);
  const hasGarage = s.unlocks.includes('garage_planque') || s.garage.length > 0;
  const parked = garagePlaces(s).find((x) => x.place === 'planque') ?? { used: 0, total: 0 };
  return (
    <>
      <PanelHead title="La planque" />
      <nav class="quartiers" aria-label="Partie de la planque">
        <button type="button" aria-pressed={rooms === 'pieces'} onClick={() => { store.sound('clic'); store.set({ rooms: 'pieces' }); }}><b>Pièces</b><small>{shown().rooms.filter((r) => s.rooms[r].level > 0).length} sur {shown().rooms.length}</small></button>
        <button type="button" aria-pressed={rooms === 'garage'} onClick={() => { store.sound('clic'); store.set({ rooms: 'garage' }); }}><b>Garage</b><small>{hasGarage ? `${parked.used} voiture${parked.used > 1 ? 's' : ''} sur ${parked.total}` : 'Fermé'}</small></button>
      </nav>
      {rooms === 'garage' ? <Garage s={s} open={hasGarage} /> : <div class="defile">
        {shown().rooms.map((id) => {
          const { level } = s.rooms[id];
          const cost = roomUpgradeCost(s, id);
          const command = { type: 'upgrade_room', roomId: id } as const;
          const now = roomEffects(id, level);
          const next = level < HIDEOUT.maxLevel ? roomEffects(id, level + 1) : null;
          return (
            <article class="carte" key={id}>
              <header><h3>{HIDEOUT.rooms[id].name}</h3><Level value={level} max={HIDEOUT.maxLevel} /></header>
              <p class="doux">{HIDEOUT.rooms[id].description}{id === 'dortoir' && ` ${s.men.length} lits occupés sur ${maxMen(s)}.`}</p>
              <dl class="valeurs">
                {now.map((x, i) => (
                  <div key={x.name}><dt>{x.name}</dt><dd>
                    {next && next[i]!.value !== x.value ? <><small class="doux">{x.value} →</small><span class="mieux">{next[i]!.value}</span></> : x.value}
                  </dd></div>
                ))}
              </dl>
              <Button command={command} why={whyNot(s, command, { cost, unlock: id === 'dortoir' ? undefined : id })}>
                {level ? 'Améliorer' : 'Construire'} {cost && <Amounts value={cost} have={wallet(s)} />}
              </Button>
            </article>
          );
        })}
      </div>}
    </>
  );
}
function Garage({ s, open }: { s: GameState; open: boolean }) {
  const free = garageRoom(s);
  return (
    <div class="defile">
      {!open && <article class="carte"><p>Une voiture volée ramenée ici reste à toi.</p><p class="doux">{unlockHint('garage_planque')}</p></article>}
      {s.garage.map((v) => <StoredCar key={v.id} s={s} v={v} />)}
      {open && free > 0 && <p class="place-vide">{free > 1 ? `${free} places libres` : 'Une place libre'}. Rentre à la planque avec une voiture : elle y restera.</p>}
    </div>
  );
}
function StoredCar({ s, v }: { s: GameState; v: StoredVehicle }) {
  const data = VEHICLES[v.model];
  const prices = vehiclePrices(s, v.id)!;
  const paint = { type: 'disguise_vehicle', vehicleId: v.id } as const;
  const repair = { type: 'repair_vehicle', vehicleId: v.id } as const;
  const sell = { type: 'sell_vehicle', vehicleId: v.id } as const;
  const price = (money: number) => ({ money, materials: 0, influence: 0, parts: 0 });
  const fix = price(prices.repair);
  const worth = prices.sell;
  // Achetée, elle se vend en argent propre ; volée, en argent sale.
  const owned = v.origin === 'achetee';
  return (
    <article class="carte">
      <header><h3>{data.name}</h3><span class={v.disguised || v.origin === 'achetee' ? 'mieux' : 'moins'}>{v.origin === 'achetee' ? 'À ton nom' : v.disguised ? 'Maquillée' : 'Reconnaissable'}</span></header>
      <p class="ligne"><span class="doux">Carrosserie</span><b class="chiffre">{Math.ceil(v.hp)}/{data.hp}</b></p>
      <Bar value={v.hp} max={data.hp} tone={v.hp <= data.hp * TRAFFIC.damage.smokeAt ? 'danger' : 'vie'} label="Carrosserie" />
      <p class="ligne"><span class="doux">Places</span><b class="chiffre">{data.seats}</b></p>
      <Button kind="plein" icon="monter" onClick={() => {
        openStroll(v.id);
      }}>Partir avec</Button>
      {v3Open(store.api.map) ? <CarExtras s={s} v={v} /> : <Button command={paint} why={v.disguised ? 'La police ne la reconnaît plus' : whyNot(s, paint, { cost: price(prices.disguise), say: { verrouille: 'Ouvre d\'abord un garage en ville', inutile: 'La police ne la reconnaît plus' } })}>Maquiller <Amounts value={price(prices.disguise)} have={wallet(s)} /></Button>}
      <div class="duo">
        <Button command={repair} why={v.hp >= data.hp ? 'En parfait état' : whyNot(s, repair, { cost: fix })}>Réparer {v.hp < data.hp && <Amounts value={fix} have={wallet(s)} />}</Button>
        <Button onClick={() => confirmModal({ title: `Vendre : ${data.name} ?`, text: `Tu en tires ${money(worth)} d'argent ${owned ? 'propre' : 'sale'}. Elle quitte le garage pour de bon.`, yes: 'Vendre', no: 'Garder', onYes: () => store.dispatch(sell) })} why={whyNot(s, sell, { say: { bien_occupe: 'Il y a un corps dans le coffre' } })}>Vendre <Amounts value={price(owned ? worth : 0)} dirty={owned ? 0 : worth} sign="+" /></Button>
      </div>
    </article>
  );
}

// --- Jalons --------------------------------------------------------------------------------------

function Milestones() {
  const s = useGame(managementKey);
  const rank = { atteint: 0, en_cours: 1, recu: 2 };
  const list = [...shown().milestones].sort((a, b) => rank[s.milestones[a].status] - rank[s.milestones[b].status]);
  const done = shown().milestones.filter((id) => s.milestones[id].status === 'recu').length;
  const { goals } = useLocal((l) => l.goals), tab = (id: typeof goals, name: string) => <button type="button" aria-pressed={goals === id} onClick={() => { store.sound('clic'); store.set({ goals: id }); }}>{name}</button>;
  const tabs = V4_OPEN && <nav class="sous-onglets" aria-label="Jalons">{tab('jalons', 'Jalons')}{tab('prestige', 'Prestige')}</nav>;
  if (V4_OPEN && goals === 'prestige') return <><PanelHead title="Prestige" /><div class="defile" key="prestige">{tabs}<Prestige s={s} /></div></>;
  return (
    <>
      <PanelHead title={<>Jalons <span class="chiffre doux">{done}/{shown().milestones.length}</span></>} />
      <div class="defile">
        {tabs}
        {list.map((id) => {
          const m = MILESTONES[id];
          const { status } = s.milestones[id];
          const value = m.stat === 'hommes_max' ? s.men.length : s.stats[m.stat];
          return (
            <article key={id} class={`carte jalon ${status}`}>
              <header><h3>{status === 'recu' && <Icon id="valide" />}{m.name}</h3>{status === 'en_cours' && <span class="chiffre">{int(Math.min(value, m.target))}/{m.target}</span>}</header>
              <p class="doux">{m.description}</p>
              {status !== 'recu' && (
                <>
                  {status === 'en_cours' && m.target > 1 && <Bar value={value} max={m.target} label={m.name} />}
                  <p class="ligne"><span class="doux">Récompense</span><Amounts value={m.reward} sign="+" /></p>
                  {openUnlocks(store.api.map, m.unlocks).length > 0 && <p class="ligne"><span class="doux">Débloque</span><b>{openUnlocks(store.api.map, m.unlocks).map(unlockName).join(', ')}</b></p>}
                </>
              )}
              {status === 'atteint' && <Button kind="plein" command={{ type: 'claim_milestone', milestoneId: id }}>Toucher la récompense</Button>}
            </article>
          );
        })}
      </div>
    </>
  );
}

// --- Alerte de contre-attaque ----------------------------------------------------------------------

export function AttackAlert() {
  // En ville, la rue où l'on se trouve a déjà son décompte et son bouton en bas.
  const read = (s: GameState) => streetIds().filter((id) => s.streets[id].attack?.warned
    && (s.phase === 'planque' || (s.phase === 'mission' && s.mission?.sortie && !(s.mission.kind === 'defense' && s.mission.streetId === id) && nearby(s).threat?.streetId !== id)));
  const s = useGame((x) => read(x).map((id) => id + Math.ceil(x.streets[id].attack!.at - x.time.now)).join() + x.phase + (x.mission?.sortie?.actionStartedAt ?? '') + x.remote.missions.length);
  const { prep } = useLocal((l) => (l.prep ? `${l.prep.kind}${l.prep.streetId}` : null));
  // Des hommes déjà envoyés la défendre : le décompte attend l'issue, il n'y a rien d'autre à lancer.
  const guarded = (id: StreetId) => isTargeted(s, { type: 'rue', streetId: id }, 'defendre');
  return (
    <>
      {read(s).filter((id) => !(prep?.kind === 'defense' && prep.streetId === id)).map((id) => (
        <div class="alerte gang" role="alert" key={id}>
          <b class="chiffre compte">{clock(s.streets[id].attack!.at - s.time.now)}</b>
          <div><b>Le gang arrive : {STREETS[id].name}</b><p>{guarded(id) ? 'Tes hommes la défendent : l\'assaut attend l\'issue.' : s.phase === 'planque' ? 'Sans défense, la rue est perdue et son business s\'arrête.'
            : s.mission?.sortie?.actionStartedAt != null ? 'L\'assaut attend la fin de l\'action en cours.' : 'Sois sur place à l\'heure, ou la rue est perdue.'}</p></div>
          {s.phase === 'planque' ? !guarded(id) && <Button kind="plein" onClick={() => openPrep('defense', id)}>Défendre</Button>
            : <Button kind="plein" onClick={() => store.api.renderer.focusOn(rectCenter(store.api.map.streets[id].captureZone))}>Voir</Button>}
        </div>
      ))}
    </>
  );
}
