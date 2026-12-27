/** Biens immobiliers, locataires et voitures : panneau de la planque, et fiche devant la porte. */
import type { ComponentChildren } from 'preact';
import { launderLimit } from '../core/economy';
import { V4_OPEN, placeOf } from '../core/query';
import { evictionPenalty, extraBeds, garagePlaces, hideoutsOf, isFrozen, propertyPrices, repaintPrice, tenantAllies } from '../core/property';
import { PROPERTY_KINDS, type Cost, type GameState, type PropertyCommand, type PropertyDef, type PropertyState, type PropertyUse, type StoredVehicle, type Tenant } from '../core/types';
import { CAR_TINTS, ESTATE, STREETS, VEHICLES } from '../data';
import { PanelHead } from './hideout';
import { Icon } from './icons';
import { Bar, Button, Price, confirmModal, whyNot } from './parts';
import { Agency, Rent, Services, Squat } from './tenancy';
import { managementKey, store, useGame, useLocal } from './store';
import { ROLES } from './text-v4';
import { clock, money, pct, unlockHint } from './text';

export const cash = (value: number): Cost => ({ money: value, materials: 0, influence: 0, parts: 0 });
const defOf = (id: string): PropertyDef | undefined => store.api.map.properties.find((p) => p.id === id);
export const propertyName = (id: string): string => (id === 'planque' ? 'La planque' : defOf(id)?.name ?? 'Un bien');
const say = { hors_de_portee: 'Va devant la porte pour décider', bien_occupe: 'Le locataire doit d\'abord partir', garage_plein: 'Une voiture n\'aurait plus de place : libère le garage' } as const;

const USE_NOTES: Record<PropertyUse, (def: PropertyDef) => string> = {
  planque: () => 'Tu peux y rentrer et en repartir',
  atelier: () => `Réparations et peinture à ${pct(ESTATE.uses.atelier.repairMult)} du prix`,
  garage: (d) => { const n = ESTATE.kinds[d.kind].cars; return `${n} voiture${n > 1 ? 's' : ''}`; },
  logement: (d) => { const n = ESTATE.kinds[d.kind].beds; return `${n} homme${n > 1 ? 's' : ''} de plus, et des hommes plus loyaux`; },
  location: () => 'Un loyer par jour, et du blanchiment',
};

// --- Panneau -------------------------------------------------------------------------------

export function Estate() {
  const s = useGame(managementKey);
  const { propertyId } = useLocal((l) => l.propertyId);
  const def = propertyId ? defOf(propertyId) : undefined;
  if (def) {
    return (
      <>
        <PanelHead title={def.name} back={() => store.set({ propertyId: null })} />
        <div class="defile"><Property s={s} def={def} /></div>
      </>
    );
  }
  const all = [...store.api.map.properties].sort((a, b) => PROPERTY_KINDS.indexOf(a.kind) - PROPERTY_KINDS.indexOf(b.kind));
  const mine = all.filter((p) => s.estate.list[p.id]!.tenure !== 'aucune'), rest = all.filter((p) => s.estate.list[p.id]!.tenure === 'aucune');
  const open = s.unlocks.includes('immobilier'), beds = extraBeds(s);
  return (
    <>
      <PanelHead title="Biens" />
      <div class="defile">
        {mine.length > 0 ? <>
          <ul class="liste-sobre">{mine.map((p) => <Line key={p.id} s={s} def={p} />)}</ul>
          {beds > 0 && <p class="pied-note">{beds} lit{beds > 1 ? 's' : ''} de plus pour l'équipe.</p>}
          {V4_OPEN && mine.length > 0 && <Agency s={s} />}
        </> : <p class="doux">{open ? 'Rien à toi pour l\'instant. Un bien loué rapporte chaque jour et blanchit de l\'argent.' : `Ici, tu achèteras de quoi louer, loger et blanchir. ${unlockHint('immobilier')}.`}</p>}
        <h3>À vendre</h3>
        <p class="pied-note">On achète d'ici ou devant la porte, en argent propre. Clique pour voir où.</p>
        <ul class="liste-sobre">{rest.map((p) => <Line key={p.id} s={s} def={p} />)}</ul>
      </div>
    </>
  );
}
function Line({ s, def }: { s: GameState; def: PropertyDef }) {
  const p = s.estate.list[def.id]!, prices = propertyPrices(s, def.id)!, free = p.tenure === 'aucune';
  const closed = free && !s.unlocks.includes(def.kind === 'villa' ? 'villas' : 'immobilier');
  return (
    <li>
      <button type="button" class="ligne-clic" onClick={() => { store.sound('ouvre'); store.api.renderer.focusOn(def.door); store.set({ propertyId: def.id }); }}>
        <span class="grandit"><b>{def.name}</b><small>{free ? placeOf(store.api.map, def) : <Status s={s} def={def} p={p} />}</small></span>
        {closed && <Icon id="cadenas" />}
        {free ? <b class="chiffre">{money(prices.buy)}</b> : p.tenant && <b class="chiffre propre">+{money(prices.rent)}<small> par jour</small></b>}
      </button>
    </li>
  );
}
function Status({ s, def, p }: { s: GameState; def: PropertyDef; p: PropertyState }) {
  if (isFrozen(s, def.id)) return <span class="moins">Gelé par le fisc</span>;
  if (V4_OPEN && p.squat && p.squat.occupants > 0 && !p.squat.kept) return <span class="moins">Quelqu'un vit déjà là</span>;
  if (p.tenure === 'squat') return <>Squat, risque d'expulsion <b class={p.eviction > 60 ? 'moins' : ''}>{Math.round(p.eviction)} %</b></>;
  if (V4_OPEN && p.tenant && p.tenant.owed > 0 && !p.tenant.complaintUntil) return <span class="moins">{p.tenant.name} te doit {money(p.tenant.owed)}</span>;
  if (p.tenant?.complaintUntil) return <span class="moins">{p.tenant.name} se plaint</span>;
  const role = V4_OPEN ? p.tenant?.role : null;
  if (role && p.tenant && tenantAllies(s, role).includes(def.id)) return <>{p.tenant.name}, <span class="mieux">{ROLES[role][0].toLowerCase()}</span></>;
  if (p.use === 'location') return <>{p.tenant ? `Loué à ${p.tenant.name}` : p.candidate ? 'Un candidat attend ta réponse' : 'Cherche un locataire'}</>;
  return <>{p.use ? ESTATE.uses[p.use].name : 'Vide'}</>;
}

// --- Fiche ---------------------------------------------------------------------------------

export function openProperty(id: string): void {
  const def = defOf(id);
  if (def) store.openModal({ title: def.name, body: () => <PropertyModal def={def} /> });
}
function PropertyModal({ def }: { def: PropertyDef }) {
  const s = useGame(managementKey);
  return <div class="pile-fiche"><Property s={s} def={def} /></div>;
}
function Act({ s, command, cost, clean, children, kind, confirm }: {
  s: GameState; command: PropertyCommand; cost?: number; clean?: boolean; children: ComponentChildren; kind?: 'plein'; confirm?: { title: string; text: string; yes: string };
}) {
  const why = whyNot(s, command, { cost: cost === undefined ? null : cash(cost), clean, say });
  return <Button kind={kind} command={confirm ? undefined : command} why={why} onClick={confirm && (() => confirmModal({ ...confirm, onYes: () => store.dispatch(command) }))}>{children}</Button>;
}
function Property({ s, def }: { s: GameState; def: PropertyDef }) {
  const id = def.id, p = s.estate.list[id]!, prices = propertyPrices(s, id)!, kind = ESTATE.kinds[def.kind];
  const frozen = isFrozen(s, id);
  if (p.tenure !== 'achete') {
    const squat = p.tenure === 'squat', unlock = def.kind === 'villa' && s.unlocks.includes('immobilier') ? 'villas' as const : 'immobilier' as const;
    const buy = { type: 'buy_property', propertyId: id } as const, take = { type: 'squat_property', propertyId: id } as const;
    return (
      <>
        <p class="doux">{kind.name}, {placeOf(store.api.map, def)}.</p>
        {squat && <>
          <p class="ligne"><span class="doux">Risque d'expulsion</span><b class="chiffre">{Math.round(p.eviction)} %</b></p>
          <Bar value={p.eviction} max={100} tone="danger" label="Risque d'expulsion" />
          <p class="pied-note">Il monte chaque jour, et à chaque sortie qui part d'ici. À 100 %, tu es dehors.</p>
          {V4_OPEN && <Squat s={s} id={id} p={p} />}
        </>}
        <dl class="valeurs">
          <div><dt>Prix</dt><dd><Price value={prices.buy} clean /></dd></div>
          <div><dt>Loyer</dt><dd>{money(prices.rent)} par jour</dd></div>
          <div><dt>Peut servir de</dt><dd>{kind.uses.map((u) => ESTATE.uses[u].name.toLowerCase()).join(', ')}</dd></div>
        </dl>
        <Button kind="plein" command={buy} why={whyNot(s, buy, { cost: cash(prices.buy), clean: true, unlock, say })}>Acheter</Button>
        {kind.uses.includes('planque') && !squat && <>
          <Button command={take} why={whyNot(s, take, { unlock, say: { hors_de_portee: 'Va devant la porte', deja_fait: 'Tu occupes déjà un squat' } })}>L'occuper sans payer</Button>
          <p class="pied-note">Un squat sert de planque, mais on finit par t'en chasser.</p>
        </>}
        {squat && <Act s={s} command={{ type: 'leave_squat', propertyId: id }} confirm={{ title: 'Quitter le squat ?', text: 'Tu ne pourras plus en partir ni y rentrer.', yes: 'Quitter' }}>Quitter les lieux</Act>}
      </>
    );
  }
  const limit = launderLimit(s, id);
  return (
    <>
      {frozen && <p class="moins">Le fisc a gelé ce bien : il ne rapporte plus rien. Fais baisser le soupçon.</p>}
      <h3>Usage</h3>
      <div class="puces">{kind.uses.map((use) => (
        <Button key={use} pressed={p.use === use} command={p.use === use ? undefined : { type: 'set_property_use', propertyId: id, use }}
          why={p.use === use ? null : whyNot(s, { type: 'set_property_use', propertyId: id, use }, { say })}>{ESTATE.uses[use].name}</Button>
      ))}</div>
      {p.use && <p class="pied-note">{USE_NOTES[p.use](def)}{limit > 0 ? ` : jusqu'à ${money(limit)} par jour` : ''}.</p>}
      {p.use === 'location' && <Tenancy s={s} id={id} p={p} rent={prices.rent} complaint={prices.complaint} />}
      <h3>État</h3>
      <p class="ligne"><span class="doux">Rénovations</span><b class="chiffre">{p.level}/{ESTATE.renovation.max}</b></p>
      {p.level < ESTATE.renovation.max && <Act s={s} command={{ type: 'renovate_property', propertyId: id }} cost={prices.renovate} clean>Rénover <Price value={prices.renovate} clean /></Act>}
      {p.level < ESTATE.renovation.max && <p class="pied-note">Loyer +{pct(ESTATE.renovation.rentPerLevel)}, valeur +{pct(ESTATE.renovation.valueShare)}.</p>}
      <Act s={s} command={{ type: 'sell_property', propertyId: id }} confirm={{ title: `Vendre : ${def.name} ?`, text: `Tu en tires ${money(prices.sell)} d'argent propre. Tu l'avais payé ${money(p.paid)}, travaux compris.`, yes: 'Vendre' }}>Vendre <b class="chiffre propre">+{money(prices.sell)}</b></Act>
    </>
  );
}
function Person({ t }: { t: Tenant }) {
  const kind = ESTATE.tenants[t.kind];
  const notes = { tranquille: 'Paie un peu moins, ne pose pas de questions', exigeant: 'Paie plus, se plaint souvent', curieux: 'Remarque ce qui se passe',
    fauche: 'Paie bien, quand il paie', bavard: 'Parle à tout le monde, et entend tout', debrouillard: 'Paie peu, parfois en matériaux' } as const;
  return <span class="grandit"><b>{t.name}</b> <small>{kind.name}. {notes[t.kind]}</small></span>;
}
function Tenancy({ s, id, p, rent, complaint }: { s: GameState; id: string; p: PropertyState; rent: number; complaint: number }) {
  if (!p.tenant) {
    if (!p.candidate) return <>{V4_OPEN && <Rent s={s} id={id} p={p} rent={rent} />}<p class="doux">Personne ne s'est encore présenté. Reviens voir dans la journée.</p></>;
    return (
      <div class="tenant">
        <Person t={p.candidate} />
        <p class="ligne"><span class="doux">Loyer proposé</span><b class="chiffre propre">{money(rent * ESTATE.tenants[p.candidate.kind].rentMult)} par jour</b></p>
        <Act s={s} kind="plein" command={{ type: 'accept_tenant', propertyId: id }}>Lui louer</Act>
        <p class="pied-note">Il n'attendra pas : un autre se présentera ensuite.</p>
      </div>
    );
  }
  const t = p.tenant, penalty = evictionPenalty(s, id), left = t.complaintUntil === null ? null : t.complaintUntil - s.time.now;
  return (
    <div class="tenant">
      <Person t={t} />
      {V4_OPEN ? <Rent s={s} id={id} p={p} rent={rent} /> : <p class="ligne"><span class="doux">Loyer</span><b class="chiffre propre">{money(rent)} par jour</b></p>}
      <p class="ligne"><span class="doux">Humeur</span><b class="chiffre">{Math.round(t.mood)}</b></p>
      <Bar value={t.mood} max={100} tone={t.mood < ESTATE.tenant.leaveAt + 15 ? 'danger' : 'vie'} label="Humeur" />
      {t.noticed >= 25 && <><p class="ligne"><span class="doux">Ce qu'il a remarqué</span><b class="chiffre">{Math.round(t.noticed)} %</b></p>
        <p class="pied-note">À 100 %, il parle, et le fisc se penche sur toi.</p></>}
      {left !== null && <>
        <p class="moins">Il demande des travaux. Encore <b class="chiffre">{clock(left)}</b> pour répondre.</p>
        <Act s={s} kind="plein" command={{ type: 'answer_tenant', propertyId: id }} cost={complaint} clean>Payer les travaux <Price value={complaint} clean /></Act>
      </>}
      {V4_OPEN && <Services s={s} id={id} t={t} />}
      <Act s={s} command={{ type: 'evict_tenant', propertyId: id }} confirm={{ title: `Faire partir ${t.name} ?`, text: `Le loyer et le blanchiment s'arrêtent jusqu'au prochain locataire.${penalty ? ` Il est en règle : ta réputation dans le quartier baisse de ${-penalty}.` : ''}`, yes: 'Le faire partir' }}>Le faire partir</Act>
    </div>
  );
}

// --- D'où il part ----------------------------------------------------------------------------

/** Biens qui servent de planque : il choisit d'où sortir. */
export const startsFrom = (s: GameState): PropertyDef[] => hideoutsOf(s).flatMap((id) => defOf(id) ?? []);

// --- Voitures ----------------------------------------------------------------------------------

const TINT_NAMES = ['Couleur d\'origine', 'Gris', 'Bleu nuit', 'Bordeaux', 'Noir', 'Vert sombre', 'Sable', 'Prune'];
export function Swatch({ tint }: { tint: number }) {
  const i = tint % CAR_TINTS.length;
  return <i class="teinte" title={TINT_NAMES[i]} style={{ background: i ? CAR_TINTS[i] : 'linear-gradient(135deg, #b9b3a4 50%, #55524b 50%)' }} />;
}
/** Peinture et rangement d'une voiture gardée. Rien de plus tant qu'il n'y a qu'un garage. */
export function CarExtras({ s, v }: { s: GameState; v: StoredVehicle }) {
  const price = repaintPrice(s), places = garagePlaces(s).filter((p) => p.total > 0);
  const first = { type: 'repaint_car', vehicleId: v.id, tint: (v.tint + 1) % ESTATE.cars.tints } as const;
  const why = whyNot(s, first, { cost: cash(price), say: { hors_de_portee: `Elle est garée ici : ${propertyName(v.place)}` } });
  return (
    <>
      <p class="ligne"><span class="doux">Peinture, la police ne la reconnaît plus</span><Price value={price} /></p>
      <div class="teintes" role="group" aria-label="Couleur">
        {Array.from({ length: ESTATE.cars.tints }, (_, tint) => (
          <button type="button" key={tint} aria-pressed={v.tint === tint} aria-disabled={why ? 'true' : undefined} aria-label={TINT_NAMES[tint] ?? `Teinte ${tint + 1}`} title={why ?? TINT_NAMES[tint]}
            onClick={() => { if (v.tint === tint) return; if (why) { store.sound('refus'); store.toast(why, 'mauvais'); return; } store.sound('valide'); store.dispatch({ type: 'repaint_car', vehicleId: v.id, tint }); }}><Swatch tint={tint} /></button>
        ))}
      </div>
      {places.length > 1 && (
        <div class="puces" role="group" aria-label="Garage">
          {places.map((p) => {
            const command = { type: 'move_car', vehicleId: v.id, place: p.place } as const, here = v.place === p.place;
            return <Button key={p.place} pressed={here} command={here ? undefined : command} why={here ? null : whyNot(s, command, { say: { hors_de_portee: 'Va la chercher sur place' } })}>{propertyName(p.place)} <small>{p.used}/{p.total}</small></Button>;
          })}
        </div>
      )}
    </>
  );
}
/** Concessionnaire : neuves, donc inconnues de la police. */
export function Dealer({ s }: { s: GameState }) {
  const places = garagePlaces(s).filter((p) => p.total > 0), free = places.find((p) => p.used < p.total) ?? places[0];
  if (!s.unlocks.includes('concessionnaire')) return <p class="doux">Il ne te connaît pas encore. {unlockHint('concessionnaire')}.</p>;
  if (!s.estate.forSale.length) return <p class="doux">Plus rien en vitrine. De nouvelles voitures arrivent dans {clock(s.estate.saleChangesAt - s.time.now)}.</p>;
  return (
    <>
      <p class="pied-note">Neuves et à ton nom : la police ne les cherche pas. {free ? `Livrée ici : ${propertyName(free.place)}, ${free.used}/${free.total} places prises.` : 'Il te faut d\'abord un garage.'}</p>
      <ul class="liste-sobre">
        {s.estate.forSale.map((o, index) => {
          const command = { type: 'buy_car', index, place: free?.place ?? 'planque' } as const, data = VEHICLES[o.model];
          return (
            <li key={`${index}${o.model}${o.tint}`}>
              <Swatch tint={o.tint} />
              <span class="grandit"><b>{data.name}</b><small>{data.seats} places, solidité {data.hp}</small></span>
              <Button command={command} why={whyNot(s, command, { cost: cash(o.price), clean: true, unlock: 'concessionnaire', say: { verrouille: 'Il te faut un garage' } })}><Price value={o.price} clean /></Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
