/** Gestion entre deux missions : ressources, conseils, ville, planque, jalons. */
import type { ComponentChildren } from 'preact';
import { businessOutput, businessUpgradeCost, isManAvailable, manStats, maxMen, roomUpgradeCost } from '../core/economy';
import { content, itemById, rectCenter } from '../core/query';
import { checkCommand } from '../core/sim';
import {
  type BusinessId, type GameState, type Man, type MissionKind, type RoomId, type StreetId,
} from '../core/types';
import { bribeCost } from '../core/world';
import { BUSINESS, HIDEOUT, MILESTONES, MISSIONS, STREETS, type SquadData } from '../data';
import { Heat } from './combat';
import { Icon, Place, Portrait, type IconId } from './icons';
import { togglePanel, togglePause } from './input';
import { openPauseMenu } from './menu';
import { Amounts, Bar, Button, Plaque, RESOURCES, whyNot } from './parts';
import { Men, Stock } from './people';
import { canTake, nearby } from './places';
import { PANEL_ORDER, managementKey, store, useGame, useLocal, type PanelId } from './store';
import { MISSION_NAMES, clock, dec, int, missionTitle, money, pct, squadSize, squadText, unlockHint, unlockName } from './text';

const TABS: Record<PanelId, { name: string; icon: IconId }> = {
  ville: { name: 'Ville', icon: 'ville' }, planque: { name: 'Planque', icon: 'planque' }, hommes: { name: 'Hommes', icon: 'hommes' },
  stock: { name: 'Stock', icon: 'stock' }, jalons: { name: 'Jalons', icon: 'jalons' },
};
const heistStreet = (): StreetId => store.api.map.heist.streetId;

export function Hideout() {
  const { panel } = useLocal((l) => l.panel);
  return (
    <>
      <Resources />
      <Todo />
      <section class="hud-droite"><Police /></section>
      <nav class="onglets" aria-label="Gestion">
        {PANEL_ORDER.map((id, i) => <Tab key={id} id={id} index={i} />)}
      </nav>
      <GoOut />
      {panel && (
        <aside class="panneau" key={panel} aria-label={TABS[panel].name}>
          {panel === 'ville' && <City />}
          {panel === 'planque' && <Rooms />}
          {panel === 'hommes' && <Men />}
          {panel === 'stock' && <Stock />}
          {panel === 'jalons' && <Milestones />}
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
  return 0;
}
function Tab({ id, index }: { id: PanelId; index: number }) {
  const s = useGame((x) => badge(x, id));
  const { panel } = useLocal((l) => l.panel === id);
  const n = badge(s, id);
  return (
    <button type="button" class="onglet" aria-pressed={panel === id} onClick={() => togglePanel(id)}>
      <Icon id={TABS[id].icon} /><span>{TABS[id].name}</span><kbd>{index + 1}</kbd>
      {n > 0 && <b class="puce chiffre">{n}<span class="sr"> à voir</span></b>}
    </button>
  );
}

const readyMen = (s: GameState): Man[] => s.men.filter((m) => isManAvailable(s, m.id));
const openStroll = (): void => openPrep('sortie', store.api.map.hideout.streetId);
/** L'action la plus visible de la planque. */
function GoOut() {
  const s = useGame((x) => readyMen(x).length);
  const { prep } = useLocal((l) => l.prep?.kind === 'sortie');
  if (prep?.kind === 'sortie') return null;
  const n = Math.min(MISSIONS.squadMax, readyMen(s).length);
  return (
    <button type="button" class="sortir" aria-disabled={n ? undefined : 'true'} onClick={() => { if (n) openStroll(); else store.sound('refus'); }}>
      <b>Sortir en ville<kbd>Entrée</kbd></b><small>{n ? `${n} homme${n > 1 ? 's' : ''} prêt${n > 1 ? 's' : ''}` : 'Toute l\'équipe est blessée'}</small>
    </button>
  );
}

function Resources() {
  const s = useGame((x) => `${Math.floor(x.resources.money)}|${Math.floor(x.resources.materials)}|${Math.floor(x.resources.influence)}|${x.resources.parts}`);
  return (
    <section class="ressources" aria-label="Ressources">
      {RESOURCES.map((r) => (
        <span key={r.id} class={r.id} title={r.id === 'parts' ? 'Pièces, pour relancer un bonus' : r.name}>
          <Icon id={r.icon} /><b class="chiffre">{int(s.resources[r.id])}</b><small>{r.name}</small>
        </span>
      ))}
      <button type="button" class="rond" aria-label="Pause (Espace)" onClick={togglePause}><Icon id="pause" /></button>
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
  const out: Tip[] = [];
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
  if (recruit) out.push({ id: 'recrue', text: 'Recruter un homme', detail: `Dès ${money(Math.min(...s.recruits.map((r) => r.cost.money)))}`, go: show('hommes') });
  const lot = streetIds().find((x) => shown().businesses.some((b) => !checkCommand(s, { type: 'build_business', businessId: b, streetId: x })));
  if (lot) out.push({ id: 'local', text: 'Ouvrir un business', detail: STREETS[lot].name, go: show('ville') });
  if (!ready.length) out.push({ id: 'repos', text: 'Attendre un rétablissement', detail: 'Toute l\'équipe est blessée', go: show('hommes') });
  else {
    const heist = { type: 'start_mission', kind: 'braquage', streetId: heistStreet(), manIds: ready } as const;
    if (!checkCommand(s, heist)) out.push({ id: 'braquage', text: 'Braquer l\'épicerie de nuit', detail: 'De l\'argent vite gagné', go: () => openPrep('braquage', heistStreet()) });
    const street = streetIds().find((x) => !checkCommand(s, { type: 'start_mission', kind: 'prise', streetId: x, manIds: ready }));
    if (street) out.push({ id: 'rue', text: `Prendre la ${STREETS[street].name.replace(/^Rue/, 'rue')}`, detail: `${money(STREETS[street].incomePerMinute)} par minute`, go: () => openPrep('prise', street) });
  }
  const room = shown().rooms.find((r) => !checkCommand(s, { type: 'upgrade_room', roomId: r }));
  if (room) out.push({ id: 'piece', text: s.rooms[room].level ? `Améliorer : ${HIDEOUT.rooms[room].name.toLowerCase()}` : `Construire : ${HIDEOUT.rooms[room].name.toLowerCase()}`, detail: HIDEOUT.rooms[room].description, go: show('planque') });
  const urgent = streetIds().some((x) => s.streets[x].attack?.warned);
  if (urgent || !ready.length) return out.slice(0, 3);
  return [...out.slice(0, 2), { id: 'balade', text: 'Sortir en ville', detail: 'Balade libre, tu décides sur place', go: openStroll }];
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
  return <span class="difficulte" title={`Difficulté ${value} sur 3`}>{[1, 2, 3].map((i) => <i key={i} class={i <= value ? 'plein' : ''} />)}<span class="sr">Difficulté {value} sur 3</span></span>;
}

function City() {
  const s = useGame(managementKey);
  const { prep } = useLocal((l) => (l.prep ? `${l.prep.kind}${l.prep.streetId}` : null));
  if (prep) return <Prep />;
  const wait = s.heist.availableAt - s.time.now;
  return (
    <>
      <PanelHead title="La Banlieue">
        <Button icon="argent" shortcut="R" command={{ type: 'collect', businessId: null }} why={whyNot(s, { type: 'collect', businessId: null }, { say: { inutile: 'Rien à récolter' } })}>Tout récolter</Button>
      </PanelHead>
      <div class="defile">
        <article class="carte rang">
          <header><Plaque>Sortir en ville</Plaque>
            <Button kind="plein" onClick={openStroll} why={readyMen(s).length ? null : 'Toute l\'équipe est blessée'}>Choisir l'équipe</Button></header>
          <p class="doux">Va où tu veux, agis sur place, dans l'ordre que tu veux.</p>
        </article>
        <article class="carte rang">
          <Place id="epicerie" />
          <header><Plaque>Épicerie de nuit</Plaque><Difficulty value={1} /></header>
          <div class="cote"><p class="doux">La caisse suffit. Le coffre donne toujours un objet.</p>
            <Button onClick={() => openPrep('braquage', heistStreet())} why={wait > 0 ? `L'épicier se méfie encore ${clock(wait)}` : null}>Préparer le braquage</Button></div>
        </article>
        {streetIds().map((id) => <Street key={id} s={s} id={id} />)}
      </div>
    </>
  );
}
function Street({ s, id }: { s: GameState; id: StreetId }) {
  const street = s.streets[id];
  const data = STREETS[id];
  const mine = street.owner === 'joueur';
  const installed = shown().businesses.find((b) => s.businesses[b].streetId === id && s.businesses[b].level > 0);
  const attack = street.attack?.warned ? street.attack.at - s.time.now : null;
  return (
    <article class={`carte rang ${attack !== null ? 'menacee' : ''}`}>
      <Place id={id} />
      <header>
        <button type="button" class="plaque-lien" title="Voir sur la carte" onClick={() => store.api.renderer.focusOn(rectCenter(store.api.map.streets[id].captureZone))}>
          <Plaque tone={mine ? 'equipe' : 'gang'}>{data.name}</Plaque>
        </button>
        {mine ? <span class="tenue">À nous</span> : <Difficulty value={data.difficulty} />}
      </header>
      <div class="cote">
        <p><span class="doux">Par minute</span> <Amounts value={{ money: data.incomePerMinute, materials: 0, influence: data.influencePerMinute, parts: 0 }} digits={1} /></p>
        {!mine && (
          <Button onClick={() => openPrep('prise', id)} why={canTake(s, id) ? null : unlockHint(s.unlocks.includes(id) ? 'prise_rue' : id)}>
            Préparer l'attaque
          </Button>
        )}
      </div>
      {attack !== null && <Button kind="plein" icon="alerte" onClick={() => openPrep('defense', id)}>Défendre, assaut dans <b class="chiffre">{clock(attack)}</b></Button>}
      {installed && <Business s={s} id={installed} stopped={!mine} />}
      {mine && !installed && (
        <div class="local">
          <h3>Local vide</h3>
          {shown().businesses.filter((b) => s.businesses[b].level === 0).map((b) => {
            const cost = businessUpgradeCost(s, b);
            const command = { type: 'build_business', businessId: b, streetId: id } as const;
            return (
              <div key={b} class="offre">
                <Place id={b} class="vignette" />
                <span><b>{BUSINESS.types[b].name}</b><small class="doux">{BUSINESS.types[b].description}</small></span>
                <span class="par-minute"><Amounts value={businessOutput(b, 1)} digits={1} /> <small>/min</small></span>
                <Button command={command} why={whyNot(s, command, { cost, unlock: b })}>Ouvrir {cost && <Amounts value={cost} have={s.resources} />}</Button>
              </div>
            );
          })}
          {shown().businesses.every((b) => s.businesses[b].level > 0) && <p class="doux">Tous tes business sont déjà installés.</p>}
        </div>
      )}
    </article>
  );
}
function Business({ s, id, stopped }: { s: GameState; id: BusinessId; stopped: boolean }) {
  const b = s.businesses[id];
  const data = BUSINESS.types[id];
  const output = businessOutput(id, b.level);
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
          {cost && <span class="suite">→ <Amounts value={businessOutput(id, b.level + 1)} digits={1} /></span>}
        </p>
      )}
      <Bar value={b.stored[main]} max={cap} tone={b.stored[main] >= cap * 0.98 ? 'plein' : ''} label="Stock à récolter" />
      <p class="ligne"><span class="doux">{b.stored[main] >= cap * 0.98 ? 'Coffre plein, la production est perdue' : 'En attente'}</span><Amounts value={b.stored} /></p>
      <div class="duo">
        <Button command={collect} why={whyNot(s, collect, { say: { inutile: 'Rien à récolter' } })}>Récolter</Button>
        <Button command={upgrade} why={whyNot(s, upgrade, { cost })}>Améliorer {cost && <Amounts value={cost} have={s.resources} />}</Button>
      </div>
    </div>
  );
}

// --- Préparation d'une mission ------------------------------------------------------------

const scaled = (squad: SquadData, mult: number): SquadData =>
  Object.fromEntries(Object.entries(squad).map(([k, n]) => [k, Math.max(1, Math.round((n ?? 0) * mult))]));
function Prep() {
  const s = useGame(managementKey);
  const { squad, prep } = useLocal((l) => `${l.squad.join()}|${l.prep?.kind}${l.prep?.streetId}`);
  if (!prep) return null;
  const { kind, streetId } = prep;
  const stroll = kind === 'sortie';
  const street = STREETS[streetId];
  const enemies = kind === 'braquage' ? MISSIONS.braquage.gang : kind === 'prise' ? street.gang : stroll ? {} : scaled(street.reinforcement, MISSIONS.defense.waveSizeMult);
  const chosen = squad.filter((id) => s.men.some((m) => m.id === id));
  const command = { type: 'start_mission', kind, streetId, manIds: chosen } as const;
  const steps = {
    sortie: ['Épicerie : fouille la caisse, le braquage commence', 'Rue du gang : entre dans la zone pour la prendre. Chez toi : gère ton business devant le local', 'Le butin n\'est à toi qu\'une fois ramené à la planque'],
    braquage: ['Entrer sans bruit : personne ne sait encore', 'Vider la caisse, et le coffre si tu oses', 'Ramener tout le monde à la sortie'],
    prise: [`Prendre la zone et la tenir ${MISSIONS.prise.holdTime} secondes`, 'Éliminer tout le gang est facultatif', 'Rue prise : tout le butin restant est pour toi'],
    defense: [`Repousser ${MISSIONS.defense.waves} vagues`, 'Garder au moins un homme debout'],
    // Les actions de la V2 se lancent en ville, jamais d'ici.
    racket: [], fourgon: [], entrepot: [], bijouterie: [], livraison: [],
  }[kind];
  const attack = s.streets[streetId].attack;
  const difficulty = kind === 'braquage' ? 1 : street.difficulty;
  const crowd = squadSize(enemies);
  return (
    <>
      <PanelHead title={MISSION_NAMES[kind]} back={() => store.set({ prep: null })} />
      <div class="defile">
        {!stroll && <Place id={kind === 'braquage' ? 'epicerie' : streetId} class="grand" />}
        <div class="prep-lieu"><Plaque tone={kind === 'defense' ? 'equipe' : kind === 'prise' ? 'gang' : ''}>{missionTitle(kind, streetId)}</Plaque>
          {!stroll && <span>{['Facile', 'Sérieux', 'Dangereux'][Math.min(difficulty, 3) - 1]} <Difficulty value={difficulty} /></span>}</div>
        <ol class={`etapes ${stroll ? 'libres' : ''}`}>{steps.map((x) => <li key={x}>{x}</li>)}</ol>
        <dl class="valeurs">
          {!stroll && <div><dt>En face</dt><dd>{squadText(enemies)}{kind === 'defense' && ' par vague'}</dd></div>}
          {kind === 'prise' && street.reinforcementWaves > 0 && <div><dt>Renforts possibles</dt><dd>{squadText(street.reinforcement)}{street.reinforcementWaves > 1 && `, ${street.reinforcementWaves} fois`}</dd></div>}
          {kind === 'prise' && <div><dt>À gagner</dt><dd><Amounts value={{ money: street.incomePerMinute, materials: 0, influence: 0, parts: 0 }} /> par minute, {street.captureInfluence} influence, {street.containers} caisses</dd></div>}
          {kind === 'braquage' && <div><dt>À gagner</dt><dd>Caisse, coffre, {MISSIONS.braquage.influence} influence</dd></div>}
          {kind === 'defense' && <div><dt>Enjeu</dt><dd>La rue et son business, {MISSIONS.defense.influence} influence</dd></div>}
          {s.police.level > 0 && <div><dt>Police</dt><dd class="moins">Déjà à tes trousses, niveau {s.police.level}</dd></div>}
          {kind === 'defense' && attack && <div><dt>Assaut dans</dt><dd class="chiffre moins">{clock(attack.at - s.time.now)}</dd></div>}
        </dl>
        <h3>Équipe <span class="chiffre">{chosen.length}/{Math.min(MISSIONS.squadMax, s.men.length)}</span></h3>
        <div class="equipe-choix">
          {s.men.map((m) => {
            const ok = isManAvailable(s, m.id);
            const on = chosen.includes(m.id);
            return (
              <button
                type="button" key={m.id} aria-pressed={on} aria-disabled={ok ? undefined : 'true'}
                onClick={() => {
                  if (!ok) { store.sound('refus'); return; }
                  store.sound('clic');
                  store.set({ squad: on ? chosen.filter((x) => x !== m.id) : [...chosen, m.id] });
                }}
              >
                <i class="case">{on && <Icon id="valide" />}</i>
                <Portrait id={m.id} scar={m.traits.includes('balafre')} />
                <span><b>{m.name}</b><small class="doux">{ok ? manLine(s, m) : `Blessé, encore ${clock((m.injury?.healsAt ?? s.time.now) - s.time.now)}`}</small></span>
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
        {crowd > chosen.length * 2 && chosen.length > 0 && <p class="moins">{chosen.length} contre {crowd} : reste à couvert et contourne.</p>}
        <Button kind="plein" command={command} why={whyNot(s, command, {
          unlock: kind === 'prise' ? (s.unlocks.includes(streetId) ? 'prise_rue' : streetId) : undefined,
          say: { pas_encore_disponible: kind === 'braquage' ? `L'épicier se méfie encore ${clock(s.heist.availableAt - s.time.now)}` : 'Aucun assaut annoncé' },
        })} shortcut={stroll ? 'Entrée' : undefined}>{stroll ? 'Sortir en ville' : kind === 'defense' ? 'Défendre la rue' : kind === 'prise' ? 'Attaquer la rue' : 'Lancer le braquage'}</Button>
      </footer>
    </>
  );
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
  return (
    <>
      <PanelHead title="La planque" />
      <div class="defile">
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
                {level ? 'Améliorer' : 'Construire'} {cost && <Amounts value={cost} have={s.resources} />}
              </Button>
            </article>
          );
        })}
      </div>
    </>
  );
}

// --- Jalons --------------------------------------------------------------------------------------

function Milestones() {
  const s = useGame(managementKey);
  const rank = { atteint: 0, en_cours: 1, recu: 2 };
  const list = [...shown().milestones].sort((a, b) => rank[s.milestones[a].status] - rank[s.milestones[b].status]);
  const done = shown().milestones.filter((id) => s.milestones[id].status === 'recu').length;
  return (
    <>
      <PanelHead title={<>Jalons <span class="chiffre doux">{done}/{shown().milestones.length}</span></>} />
      <div class="defile">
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
                  {m.unlocks.length > 0 && <p class="ligne"><span class="doux">Débloque</span><b>{m.unlocks.map(unlockName).join(', ')}</b></p>}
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
  const s = useGame((x) => read(x).map((id) => id + Math.ceil(x.streets[id].attack!.at - x.time.now)).join() + x.phase + (x.mission?.sortie?.actionStartedAt ?? ''));
  const { prep } = useLocal((l) => (l.prep ? `${l.prep.kind}${l.prep.streetId}` : null));
  return (
    <>
      {read(s).filter((id) => !(prep?.kind === 'defense' && prep.streetId === id)).map((id) => (
        <div class="alerte gang" role="alert" key={id}>
          <b class="chiffre compte">{clock(s.streets[id].attack!.at - s.time.now)}</b>
          <div><b>Le gang arrive : {STREETS[id].name}</b><p>{s.phase === 'planque' ? 'Sans défense, la rue est perdue et son business s\'arrête.'
            : s.mission?.sortie?.actionStartedAt != null ? 'L\'assaut attend la fin de l\'action en cours.' : 'Sois sur place à l\'heure, ou la rue est perdue.'}</p></div>
          {s.phase === 'planque' ? <Button kind="plein" onClick={() => openPrep('defense', id)}>Défendre</Button>
            : <Button kind="plein" onClick={() => store.api.renderer.focusOn(rectCenter(store.api.map.streets[id].captureZone))}>Voir</Button>}
        </div>
      ))}
    </>
  );
}
