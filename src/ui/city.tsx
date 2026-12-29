/** Balade en ville : bandeau, risques de l'action en cours, boutons du lieu où se trouve l'équipe. */
import type { ComponentChildren } from 'preact';
import { businessUpgradeCost, shopIncome } from '../core/economy';
import { content, inRect, isActive, placeAt, streetAt, wayAt } from '../core/query';
import { checkCommand } from '../core/sim';
import { backupCount, crowdMen, floorOf, sheetOf, streetFoes } from '../core/world';
import { type ContainerKind, type GameState, type MissionState, type Place, type ShopId, type SiteId, type StreetEventId, type StreetId } from '../core/types';
import { ACTIONS, BUSINESS, CITY, DISTRICTS, MISSIONS, SHOPS, STREETS, TRAFFIC, VEHICLES } from '../data';
import { ride, vanLoot } from './cars';
import { awayLine, manLine } from './hideout';
import { Icon, Portrait } from './icons';
import { businessAt, shopAt } from './income';
import { isAlerted } from './blame';
import { hero, isDirectView } from './direct';
import { orderTip } from './guide';
import { togglePause } from './input';
import { keyLabel, keyNames } from './keyboard';
import { openPauseMenu } from './menu';
import { ORDERS, recenter, selected, send, team } from './orders';
import { Amounts, Bar, Button, Plaque, confirmModal, whyNot } from './parts';
import { currentDistrict } from './map';
import { EVENT_ICONS, alarmDrive, businessIn, canTake, crew, inTower, isAlarmed, eventOf, isBeginner, keyOf, leash, leftBehind, nearby, siteSpot, strolling, type Alarmed } from './places';
import { store, useMission } from './store';
import { closedNote } from './text-v4';
import { siteKind, siteName, ACTION_GAINS, MISSION_NAMES, clock, dec, floorTitle, int, foesText, itemData, kmh, pct, squadText, unlockHint } from './text';

// --- Bandeau --------------------------------------------------------------------------

/** Butin ramassé. En ville, il n'est acquis qu'à la planque. */
export function Bag({ m, children }: { m: MissionState; children?: ComponentChildren }) {
  const carried = m.loot.money >= 1 || m.loot.materials >= 1 || m.loot.items.length > 0;
  if (m.sortie && !carried) return null;
  return (
    <>
      <p class="sac"><Icon id="stock" /> {m.sortie ? 'Butin porté' : 'Butin'}
        <b class="chiffre sale">{int(m.loot.money)} $</b>
        {m.loot.materials >= 1 && <span class="chiffre"><Icon id="materiaux" />{int(m.loot.materials)}</span>}
        {m.loot.items.map((i) => <i key={i.id} class={`pastille r-${i.rarity}`} title={i.rarity} />)}
        {children}
      </p>
      {m.sortie && <p class="a-ramener">À ramener à la planque ou à un relais{m.stage === 'action' && ', perdu si toute l\'équipe tombe'}</p>}
    </>
  );
}
/** Vue, pause et menu, en haut à droite. */
export function HudButtons() {
  const label = `Recentrer sur l'équipe (${keyNames.KeyL})`;
  return (
    <>
      {!isDirectView(store.api.getState()!) && <button type="button" class="rond" aria-label={label} title={label} onClick={() => { store.sound('clic'); recenter(); }}><Icon id="recentrer" /></button>}
      <button type="button" class="rond" aria-label={`Pause (${keyLabel('pause')})`} onClick={togglePause}><Icon id="pause" /></button>
      <button type="button" class="rond" aria-label="Menu (Échap)" onClick={openPauseMenu}><Icon id="menu" /></button>
    </>
  );
}
/** Où est l'équipe : sa rue à prendre s'il y en a une, et le nom à écrire. */
function here(s: GameState): { street: StreetId | null; name: string } {
  const { map } = store.api, lead = hero() ?? s.mission?.units.find((u) => u.faction === 'equipe' && isActive(u)), street = lead ? streetAt(map, lead.pos) : s.mission!.streetId;
  const floor = lead ? floorOf(lead.pos) : null;
  if (floor !== null) return { street, name: floorTitle(map, sheetOf(s, map)?.tower, floor) };
  // La voie où il marche, la même que sous la petite carte. La couleur ne vaut que pour la rue nommée.
  const name = (lead && wayAt(map, lead.pos, 45)?.name) || (street !== null ? STREETS[street].name : placeAt(map, lead!.pos));
  return { street: street !== null && STREETS[street].name === name ? street : null, name };
}
export function Stroll() {
  const m = useMission((x, s) => [here(s).name, currentDistrict(s), orderTip(s), s.streets[x.streetId].owner, x.stage, isAlerted(s), Math.floor(x.loot.money), Math.floor(x.loot.materials), x.loot.items.length].join('|'));
  // Sans alerte connue, on ne dit pas « pas repéré » : le joueur n'en sait rien.
  const alert = isAlerted(store.api.getState()!), tip = orderTip(store.api.getState()!), zone = currentDistrict(store.api.getState()!), { name, street } = here(store.api.getState()!);
  return (
    <div class="bloc">
      <header class="mission-tete">
        <Plaque tone={street !== null && store.api.getState()!.streets[street].owner === 'joueur' ? 'equipe' : 'gang'} small>{name}</Plaque>
        <HudButtons />
      </header>
      <p class={`etape seule ${alert ? 'action' : 'approche'}`}>{zone === null ? 'Hors de la ville' : DISTRICTS[zone].name}{alert && '. En alerte'}</p>
      {tip && <p class="premiers-pas">{!hero() && isBeginner(store.api.getState()!) && 'Clic droit : marcher. Molette : voir plus loin. '}{tip}.</p>}
      <Bag m={m} />
    </div>
  );
}

/** Ce qui ferait abandonner l'action en cours, en ville. */
export function risk(m: MissionState): { text: string; urgent: boolean } | null {
  if (!m.sortie || m.kind === 'sortie') return null;
  // À terre, il ne reviendra nulle part.
  const me = hero();
  if (me ? !isActive(me) : !team(m).some(isActive)) return null;
  if (m.kind === 'braquage') {
    return m.objectives.some((o) => o.id === 'ouvrir_caisse' && o.done) ? null : { text: 'S\'éloigner sans la caisse abandonne le coup', urgent: false };
  }
  if (m.kind === 'livraison') return { text: 'Camionnette détruite ou en retard : pas de paie', urgent: false };
  // Le fourgon roule, le butin d'un site est déjà pris : s'éloigner n'est plus une faute.
  if (m.kind === 'fourgon' || (m.kind !== 'prise' && m.kind !== 'defense' && m.objectives.every((o) => o.done || o.optional || o.id === 'sortir'))) return null;
  // Dans un immeuble, c'est la porte qui compte, pas les mètres.
  if (inTower(m)) return { text: 'Si tu ressors, le coup est abandonné', urgent: false };
  const left = leash(m) ?? Infinity;
  const loss = m.kind === 'prise' ? 'la prise est abandonnée' : m.kind === 'defense' ? 'la rue est perdue' : m.kind === 'racket' ? 'la discussion s\'arrête' : 'le coup est abandonné';
  const reach = m.kind === 'racket' ? ACTIONS.racket.range : MISSIONS.sortie.actionRange;
  if (left < reach / 4) return { text: `Reviens : dans ${Math.max(1, Math.ceil(left))} m, ${loss}`, urgent: true };
  return { text: `Si tout le monde s'éloigne, ${loss}`, urgent: false };
}

// --- Boutons du lieu ---------------------------------------------------------------------

/** Rentre tout de suite, sauf s'il y a quelque chose à perdre. */
export function goHome(m: MissionState): void {
  const lost = leftBehind(m);
  const acting = m.sortie!.actionStartedAt !== null;
  const leave = () => store.dispatch({ type: 'extract' });
  if (!lost.length && !acting) { leave(); return; }
  const many = lost.length > 1;
  confirmModal({
    title: lost.length ? (many ? 'Rentrer sans eux ?' : 'Rentrer sans lui ?') : 'Abandonner l\'action ?',
    text: [
      lost.length ? `${lost.map((u) => u.name).join(', ')} ${many ? 'sont à terre dehors : ils mourront.' : 'est à terre dehors : il mourra.'}` : '',
      !acting ? '' : m.kind === 'defense' ? 'La rue sera perdue.' : m.kind === 'prise' ? 'La prise de la rue sera abandonnée.' : `${MISSION_NAMES[m.kind]} : action abandonnée. Tu gardes le butin porté.`,
    ].filter(Boolean).join(' '),
    yes: lost.length ? `Abandonner ${lost.length} homme${many ? 's' : ''}` : 'Rentrer', no: 'Rester', onYes: leave,
  });
}
const waiting = (s: GameState) => s.men.filter((x) => !s.mission!.units.some((u) => u.manId === x.id));
function openCall(): void {
  store.openModal({
    title: 'Appeler un homme',
    body: () => {
      const s = store.api.getState()!;
      return (
        <div class="equipe-choix">
          {waiting(s).map((x, i) => {
            const why = whyNot(s, { type: 'call_men', manIds: [x.id] }, {
              say: { equipe_invalide: `Déjà ${MISSIONS.squadMax} hommes dehors`, homme_indisponible: awayLine(s, x) },
            });
            return (
              <button type="button" key={x.id} autofocus={i === 0} aria-disabled={why ? 'true' : undefined} onClick={() => {
                if (why) { store.sound('refus'); return; }
                store.dispatch({ type: 'call_men', manIds: [x.id] });
                store.closeModal();
              }}>
                <Portrait id={x.id} scar={x.traits.includes('balafre')} />
                <span><b>{x.name}</b><small class="doux">{why ?? manLine(s, x)}</small></span>
              </button>
            );
          })}
        </div>
      );
    },
  });
}

function Home({ s, m, relay }: { s: GameState; m: MissionState; relay: boolean }) {
  const standing = team(m).filter(isActive);
  const chosen = selected();
  const names = chosen.length === 1 ? chosen[0]!.name.split(' ')[0] : `${chosen.length} hommes`;
  const home = { type: 'send_home', unitIds: chosen.map((u) => u.id) } as const;
  const some = chosen.length > 0 && chosen.length < standing.length && !chosen.includes(hero()!) && chosen.every((u) => inRect(u.pos, m.exitZone));
  const lost = leftBehind(m).length;
  return (
    <Spot name={relay ? ACTIONS.relais.name : 'Planque'} tone="equipe" note={some ? 'Un homme renvoyé ne ressort pas de cette balade' : ''}>
      <Button kind="plein" icon="planque" shortcut="Entrée" onClick={() => goHome(m)} class={lost ? 'grave' : ''}
        why={whyNot(s, { type: 'extract' }, { say: { equipe_hors_zone: 'Tous les hommes debout doivent être là', personne_dans_la_zone: `Personne devant ${relay ? 'le relais' : 'la planque'}` } })}>
        {lost ? `Rentrer, ${lost} homme${lost > 1 ? 's' : ''} à terre perdu${lost > 1 ? 's' : ''}` : 'Rentrer'}
      </Button>
      {waiting(s).length > 0 && <Button onClick={openCall}>Appeler un homme</Button>}
      <Delivery s={s} m={m} />
      {some && <Button command={home} why={whyNot(s, home)}>Renvoyer {names}</Button>}
    </Spot>
  );
}
function Shop({ s, m }: { s: GameState; m: MissionState }) {
  const wait = s.heist.availableAt - s.time.now;
  const box = (kind: ContainerKind) => m.containers.find((c) => c.kind === kind && !c.opened);
  const register = box('caisse_enregistreuse'), safe = box('coffre_fort');
  const search = (id: number) => send(crew(), { type: 'ramasser', containerId: id });
  const calm = strolling(m), shut = closedNote(s, store.api.map.heist.buildingId);
  if (shut && calm) return <Spot name="Épicerie" note={shut} />;
  const racket = calm && s.unlocks.includes('racket') && <Racket s={s} m={m} id="epicerie" />;
  if (racket && !register && !safe) return racket;
  if (!register && !safe) {
    return <Spot name="Épicerie" note={wait > 0 ? <>L'épicier se méfie encore <b class="chiffre">{clock(wait)}</b></> : 'Rien à prendre pour l\'instant'} />;
  }
  return (
    <><Spot name="Épicerie" note={calm && wait <= 0 ? 'Fouiller lance le braquage' : ''}>
      {register && <Button kind="plein" icon="argent" shortcut="Entrée" onClick={() => search(register.id)}>Vider la caisse</Button>}
      {safe && <Button kind={register ? 'simple' : 'plein'} icon="coffre" shortcut={register ? undefined : 'Entrée'} onClick={() => search(safe.id)}>Percer le coffre</Button>}
    </Spot>{racket}</>
  );
}
function Local({ s, id }: { s: GameState; id: StreetId }) {
  const b = businessIn(s, id);
  if (b) {
    const { level, stored } = s.businesses[b];
    const ready = { money: Math.floor(stored.money), materials: Math.floor(stored.materials), influence: Math.floor(stored.influence), parts: 0 };
    const cost = businessUpgradeCost(s, b);
    const collect = { type: 'collect', businessId: b } as const;
    const upgrade = { type: 'upgrade_business', businessId: b } as const;
    return (
      <Spot name={BUSINESS.types[b].name} tone="equipe" note={`Niveau ${level} sur ${BUSINESS.maxLevel}`}>
        <Button kind="plein" shortcut="Entrée" command={collect} why={whyNot(s, collect, { say: { inutile: 'Rien à récolter' } })}>
          Récolter {Object.values(ready).some((v) => v > 0) && <Amounts value={ready} />}
        </Button>
        <Button command={upgrade} why={whyNot(s, upgrade, { cost, clean: true })}>Améliorer {cost && <Amounts value={cost} have={s.resources} />}</Button>
      </Spot>
    );
  }
  const free = content(store.api.map).businesses.filter((x) => s.businesses[x].level === 0);
  // Dehors, seulement ce qu'on peut ouvrir : la liste complète est à la planque.
  const offers = free.filter((x) => s.unlocks.includes(x));
  return (
    <Spot name="Local vide" tone="equipe" note={offers.length ? 'Un seul business par rue' : free.length ? 'Rien à ouvrir pour l\'instant : les jalons débloquent les business' : 'Tes business sont déjà tous installés'}>
      {offers.map((x, i) => {
        const cost = businessUpgradeCost(s, x);
        const command = { type: 'build_business', businessId: x, streetId: id } as const;
        return (
          <Button key={x} kind={i ? 'simple' : 'plein'} shortcut={i ? undefined : 'Entrée'} command={command} why={whyNot(s, command, { cost, clean: true, unlock: x })}
            label={`Ouvrir : ${BUSINESS.types[x].name}, ${int(businessAt(s, x, 1).money)} $ par minute`}>
            {BUSINESS.types[x].name} {cost && <Amounts value={cost} have={s.resources} />}
          </Button>
        );
      })}
    </Spot>
  );
}
function Turf({ s, id }: { s: GameState; id: StreetId }) {
  const street = STREETS[id];
  if (!canTake(s, id)) return <Spot name={street.name} tone="gang" note={unlockHint(s.unlocks.includes(id) ? 'prise_rue' : id)} />;
  const { captureZone } = store.api.map.streets[id];
  const to = { x: captureZone.cx + captureZone.w / 2, z: captureZone.cz + captureZone.d / 2 };
  const more = crowdMen(s, id), later = backupCount(s, id);
  return (
    <Spot name={street.name} tone="gang" note={<>Entre dans la zone pour prendre la rue<br />En face : {foesText(streetFoes(s, id, 'ici'))}{more > 0 && `, dont ${more} parce que vous êtes nombreux`}{later > 0 && <><br />Puis {later} en renfort s'ils appellent</>}</>}>
      <Button kind="plein" icon="jalons" shortcut="Entrée" onClick={() => send(crew(), { type: 'aller', to, run: false })}>Prendre la rue</Button>
    </Spot>
  );
}
function Threat({ s, id, first }: { s: GameState; id: StreetId; first: boolean }) {
  const { attack } = s.streets[id];
  if (!attack) return null;
  const command = { type: 'defend_now', streetId: id } as const;
  return (
    <Spot name={STREETS[id].name} tone="gang" note={<>Assaut dans <b class="chiffre compte-court">{clock(attack.at - s.time.now)}</b></>}>
      <Button kind={first ? 'plein' : 'simple'} icon="couvrir" shortcut={first ? 'Entrée' : undefined} command={command} why={whyNot(s, command)}>Défendre maintenant</Button>
    </Spot>
  );
}
function Spot({ name, tone = '', note, children }: { name: string; tone?: string; note?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="lieu-ligne">
      <Plaque small tone={tone}>{name}</Plaque>
      {note && <small>{note}</small>}
      {children && <div class="lieu-boutons">{children}</div>}
    </div>
  );
}

/** Menacer rapporte plus, tout de suite ; protéger coûte de l'influence et demande une bonne réputation. */
function Racket({ s, m, id }: { s: GameState; m: MissionState; id: ShopId }) {
  const { status, deal, until, callUntil } = s.shops[id];
  const { name } = SHOPS[id];
  const { reputation } = s.districts[store.api.map.streets[store.api.map.shops.find((x) => x.id === id)!.streetId].districtId];
  if (m.kind === 'racket' && m.sortie?.shopId === id) return <Spot name={name} note="Il réfléchit. Reste devant lui." />;
  if (status === 'protege') {
    if (callUntil !== null) return <Spot name={name} tone="gang" note={<>Il appelle à l'aide : chasse les hommes devant chez lui <b class="chiffre compte-court">{clock(callUntil - s.time.now)}</b></>} />;
    return <Spot name={name} tone="equipe" note={`Il paie ${dec(shopIncome(s, id))} $ par minute${deal === 'protection' ? ', et compte sur toi' : ''}. S'il appelle à l'aide, viens : sinon il arrête de payer`} />;
  }
  if (status === 'refuse' && until > s.time.now) return <Spot name={name} note={<>Il a dit non. Réessaie dans <b class="chiffre">{clock(until - s.time.now)}</b></>} />;
  const shut = closedNote(s, store.api.map.shops.find((x) => x.id === id)!.buildingId);
  if (shut) return <Spot name={name} note={shut} />;
  if (!s.unlocks.includes('racket')) return <Spot name={name} note={unlockHint('racket')} />;
  const threat = { type: 'racket', shopId: id, deal: 'menace' } as const;
  const shield = { type: 'racket', shopId: id, deal: 'protection' } as const;
  const chance = Math.min(1, Math.max(0, ACTIONS.racket.threatSuccess + ACTIONS.racket.threatPerReputation * reputation));
  const first = id !== 'epicerie';
  const cost = { money: 0, materials: 0, influence: ACTIONS.racket.protectionInfluence, parts: 0 };
  return (
    <Spot name={name} note={<>Menace : {dec(shopAt(s, id, 'menace'))} $ par minute, réputation en baisse<br />Protection : {dec(shopAt(s, id, 'protection'))} $ par minute, réputation en hausse<br />Dans les deux cas, il t'appellera à l'aide</>}>
      <Button kind={first ? 'plein' : 'simple'} icon="batte" shortcut={first ? 'Entrée' : undefined} command={threat} why={whyNot(s, threat)}>Menacer <small>{pct(chance)}</small></Button>
      <Button icon="couvrir" command={shield} why={whyNot(s, shield, { cost, say: { verrouille: 'Le quartier ne te fait pas assez confiance' } })}>Protéger <Amounts value={cost} have={s.resources} /></Button>
    </Spot>
  );
}
/** Ce qui déclenche la sonnerie. */
const BELL_AT: Record<Alarmed, string> = { bijouterie: 'Au premier bris', train_fret: 'Si un garde te voit', coffre_banque: 'La salle ouverte', vente_encheres: 'Si un garde te voit' };
function Site({ s, m, id }: { s: GameState; m: MissionState; id: SiteId }) {
  const kind = siteKind(id);
  if (m.kind === kind) return null;
  const wait = s.sites[id].availableAt - s.time.now;
  if (!s.unlocks.includes(id)) return <Spot name={siteName(id)} note={unlockHint(id)} />;
  if (wait > 0) return <Spot name={siteName(id)} note={<>Trop surveillé encore <b class="chiffre">{clock(wait)}</b></>} />;
  const site = store.api.map.sites.find((x) => x.id === id)!;
  const to = siteSpot(site), alarm = isAlarmed(kind) ? ACTIONS[kind].alarmDelay : 0;
  return (
    <Spot name={siteName(id)} tone="gang" note={<>{site.outdoor ? 'Sur place' : 'Dedans'} : {squadText(ACTIONS[kind].guards)}{site.hours && <>, de {site.hours[0] % 24} h à {site.hours[1] % 24} h</>}<br />{ACTION_GAINS[kind]}{isAlarmed(kind) && <><br />{BELL_AT[kind]}, l'alarme sonne {alarm} secondes<br />La police arrive vers {alarm + alarmDrive(kind)} secondes</>}</>}>
      {/* Un quai n'a pas de porte ; un immeuble a la sienne, que la touche Agir ouvre. */}
      {!site.outdoor && !site.towerId && <Button kind="plein" icon="coffre" shortcut="Entrée" why={strolling(m) ? null : 'Une action à la fois'} onClick={() => send(crew().filter((u) => u.vehicleId === null), { type: 'aller', to, run: false })}>Entrer</Button>}
    </Spot>
  );
}
const EVENT_HELP: Record<StreetEventId, string> = {
  reglement: 'Deux bandes se tirent dessus. Finis les survivants et ramasse', recrue: 'Chasse ceux qui l\'attaquent : il rejoindra tes recrues, sans frais',
  voiture_luxe: 'Personne au volant. La serrure prend du temps', vendeur: 'Une arme, en liquide, sans question', indic: 'Il sait où dort une caisse',
  agression: 'Aide la victime : le quartier s\'en souviendra', descente: 'La police vide la rue. Reste à distance ou profites-en',
};
function Happening({ s, place }: { s: GameState; place: Place }) {
  const e = eventOf(s, place);
  if (!e) return null;
  const answer = { type: 'answer_event', eventId: e.id } as const;
  const paid = e.memo.paye === true;
  const item = e.kind === 'vendeur' && e.item;
  return (
    <Spot name={CITY.events.types[e.kind].name} note={<>{item ? <><b class={`r-${item.rarity} objet-prix`}>{itemData(item.base).name}</b>. </> : null}{paid ? 'C\'est réglé' : EVENT_HELP[e.kind]} <b class="chiffre">{clock(e.endsAt - s.time.now)}</b></>}>
      {e.cost && !paid && <Button kind="plein" icon={EVENT_ICONS[e.kind]} shortcut="Entrée" command={answer} why={whyNot(s, answer, { cost: e.cost, say: { inutile: 'Plus rien à vendre' } })}>{e.kind === 'indic' ? 'Payer' : 'Acheter'} <Amounts value={e.cost} have={s.resources} /></Button>}
      {e.kind === 'voiture_luxe' && e.vehicleId !== null && !ride() && <Button kind="plein" icon="monter" shortcut="Entrée" onClick={() => send(crew(), { type: 'monter', vehicle: e.vehicleId! })}>Prendre la voiture</Button>}
    </Spot>
  );
}
/** Proposée devant la planque ou un relais, seulement quand une camionnette attend. */
function Delivery({ s, m }: { s: GameState; m: MissionState }) {
  if (m.kind !== 'sortie' || !nearby(s).all.some((p) => p.kind === 'livraison')) return null;
  const command = { type: 'start_delivery' } as const;
  return (
    <Button icon="stock" command={command} why={whyNot(s, command)} label={`Livraison : ${ACTION_GAINS.livraison}, en ${clock(ACTIONS.livraison.timeLimit)} au plus`}>
      Livraison <Amounts value={{ money: 0, materials: 0, influence: 0, parts: 0 }} dirty={ACTIONS.livraison.pay} sign="+" />
    </Button>
  );
}

// --- En voiture ---------------------------------------------------------------------------

/** Tableau de bord, sans les places avec `bare` : carrosserie, places, et si la police reconnaît la voiture. */
export function Dashboard({ bare = false }: { bare?: boolean }) {
  const m = useMission(() => {
    const r = ride();
    if (!r) return '';
    const { vehicle: v } = r;
    return [v.id, Math.ceil(v.hp), v.burnLeft === null ? '' : Math.ceil(v.burnLeft), v.seats.join(), r.driver?.id, v.wanted, v.disguised, v.stolen, kmh(v), v.goal !== null, vanLoot(v), store.rev].join('|');
  });
  const r = ride();
  if (!r) return null;
  const { vehicle: v, crew: men } = r;
  const data = VEHICLES[v.model];
  const known = v.wanted && !v.disguised;
  const low = v.hp <= data.hp * TRAFFIC.damage.smokeAt;
  return (
    <div class={`voiture ${v.burnLeft !== null ? 'brule' : ''}`} role="group" aria-label={`En voiture : ${data.name}`}>
      <div class="voiture-nom"><b>{data.name}</b><small class={known ? 'connue' : 'doux'}>{known ? <><Icon id="gyrophare" /> Reconnue par la police</> : v.disguised ? 'Maquillée' : v.stolen ? 'Volée, pas signalée' : 'En règle'}</small>{vanLoot(v) && <small title="Butin à bord : ramène-la à la planque"><Icon id="stock" /> Butin : {vanLoot(v)}, à ramener</small>}</div>
      <div class="voiture-etat">
        {v.burnLeft !== null ? <b class="moins">Elle brûle, descends ! <span class="chiffre">{Math.ceil(v.burnLeft)} s</span></b>
          : <><span class="homme-ligne"><small class="doux">Carrosserie</small><b class={`chiffre ${low ? 'moins' : ''}`}>{Math.ceil(v.hp)}<small>/{data.hp}</small></b></span><Bar value={v.hp} max={data.hp} tone={low ? 'danger' : 'vie'} label="Carrosserie" /></>}
      </div>
      {!bare && <ol class="sieges" aria-label={`Places : ${v.seats.filter((x) => x !== null).length} sur ${v.seats.length}`}>
        {v.seats.map((id, i) => {
          const u = men.find((x) => x.id === id);
          return <li key={i} class={u ? 'pris' : ''} title={u ? `${u.name}${i ? '' : ', au volant'}` : i ? 'Place libre' : 'Volant libre'}>{i === 0 && <Icon id="volant" />}{u && team(m).indexOf(u) + 1}</li>;
        })}
      </ol>}
      <b class="chiffre vitesse">{kmh(v)}<small>km/h</small></b>
      {v.burnLeft !== null && <Button kind="plein" icon="descendre" shortcut={bare ? keyLabel('agir') : ORDERS.find((o) => o.id === 'monter')!.key} onClick={() => send(men, { type: 'descendre' })}>Descendre</Button>}
    </div>
  );
}

const placeKey = (p: Place | null) => p && keyOf(p);
/** Un seul panneau, au-dessus des ordres. Entrée déclenche son premier bouton. */
export function OnSite() {
  const m = useMission((x, s) => {
    const { main, threat } = nearby(s);
    if (!main && !threat) return '';
    const r = s.resources;
    return [placeKey(main), placeKey(threat), store.rev, x.stage, x.kind, store.api.view.selectedUnitIds.join(), checkCommand(s, { type: 'extract' }), main?.kind === 'commerce' ? JSON.stringify(s.shops[main.ref as ShopId]) : '', ride()?.vehicle.id,
      Math.floor(r.money), Math.floor(r.materials), Math.floor(r.influence), Math.floor(s.time.now), leftBehind(x).length,
      selected().map((u) => inRect(u.pos, x.exitZone)).join()].join('|');
  });
  const s = store.api.getState()!;
  const { main, threat } = nearby(s);
  if (!main && !threat) return null;
  return (
    <div class="sur-place" key={placeKey(main) ?? 'menace'} role="group" aria-label="Sur place">
      {main?.kind === 'planque' && <Home s={s} m={m} relay={false} />}
      {main?.kind === 'relais' && <Home s={s} m={m} relay />}
      {main?.kind === 'commerce' && <Racket s={s} m={m} id={main.ref as ShopId} />}
      {main?.kind === 'site' && <Site s={s} m={m} id={main.ref as SiteId} />}
      {main?.kind === 'evenement' && <Happening s={s} place={main} />}
      {main?.kind === 'livraison' && <Spot name="Livraison" note="Arrête la camionnette ici" />}
      {main?.kind === 'epicerie' && <Shop s={s} m={m} />}
      {main?.kind === 'local' && <Local s={s} id={main.streetId} />}
      {main?.kind === 'rue' && <Turf s={s} id={main.streetId} />}
      {threat && <Threat s={s} id={threat.streetId} first={!main} />}
    </div>
  );
}
