/** Balade en ville : bandeau, risques de l'action en cours, boutons du lieu où se trouve l'équipe. */
import type { ComponentChildren } from 'preact';
import { businessOutput, businessUpgradeCost } from '../core/economy';
import { content, inRect, isActive } from '../core/query';
import { checkCommand } from '../core/sim';
import { type ContainerKind, type GameState, type MissionState, type Place, type StreetId } from '../core/types';
import { BUSINESS, MISSIONS, STREETS } from '../data';
import { manLine } from './hideout';
import { Icon, Portrait } from './icons';
import { keyNames, togglePause } from './input';
import { openPauseMenu } from './menu';
import { recenter, selected, send, team } from './orders';
import { Amounts, Button, Plaque, confirmModal, whyNot } from './parts';
import { businessIn, canTake, crew, leash, leftBehind, nearby, strolling } from './places';
import { store, useMission } from './store';
import { clock, int, squadText, unlockHint } from './text';

// --- Bandeau --------------------------------------------------------------------------

/** Butin ramassé. En ville, il n'est acquis qu'à la planque. */
export function Bag({ m, children }: { m: MissionState; children?: ComponentChildren }) {
  const carried = m.loot.money >= 1 || m.loot.materials >= 1 || m.loot.items.length > 0;
  if (m.sortie && !carried) return null;
  return (
    <>
      <p class="sac"><Icon id="stock" /> {m.sortie ? 'Butin porté' : 'Butin'}
        <b class="chiffre">{int(m.loot.money)} $</b>
        {m.loot.materials >= 1 && <span class="chiffre"><Icon id="materiaux" />{int(m.loot.materials)}</span>}
        {m.loot.items.map((i) => <i key={i.id} class={`pastille r-${i.rarity}`} title={i.rarity} />)}
        {children}
      </p>
      {m.sortie && <p class="a-ramener">À ramener à la planque{m.stage === 'action' && ', perdu si toute l\'équipe tombe'}</p>}
    </>
  );
}
/** Vue, pause et menu, en haut à droite. */
export function HudButtons() {
  const label = `Recentrer sur l'équipe (${keyNames.KeyL})`;
  return (
    <>
      <button type="button" class="rond" aria-label={label} title={label} onClick={() => { store.sound('clic'); recenter(); }}><Icon id="recentrer" /></button>
      <button type="button" class="rond" aria-label="Pause (Espace)" onClick={togglePause}><Icon id="pause" /></button>
      <button type="button" class="rond" aria-label="Menu (Échap)" onClick={openPauseMenu}><Icon id="menu" /></button>
    </>
  );
}
export function Stroll() {
  const m = useMission((x, s) => [x.streetId, s.heist.done === 0, s.streets[x.streetId].owner, x.stage, Math.floor(x.loot.money), Math.floor(x.loot.materials), x.loot.items.length].join('|'));
  const alert = m.stage === 'action';
  return (
    <div class="bloc">
      <header class="mission-tete">
        <Plaque tone={store.api.getState()!.streets[m.streetId].owner === 'joueur' ? 'equipe' : 'gang'} small>{STREETS[m.streetId].name}</Plaque>
        <HudButtons />
      </header>
      <p class={`etape seule ${m.stage}`}>{alert ? 'En alerte' : 'Pas repérés'}</p>
      {!alert && store.api.getState()!.heist.done === 0 && <p class="premiers-pas">Clic droit : marcher. Molette : voir plus loin. La flèche mène à l'épicerie, ton premier coup.</p>}
      <Bag m={m} />
    </div>
  );
}

/** Ce qui ferait abandonner l'action en cours, en ville. */
export function risk(m: MissionState): { text: string; urgent: boolean } | null {
  if (!m.sortie || m.kind === 'sortie') return null;
  if (m.kind === 'braquage') {
    return m.objectives.some((o) => o.id === 'ouvrir_caisse' && o.done) ? null : { text: 'S\'éloigner sans la caisse abandonne le coup', urgent: false };
  }
  const left = leash(m) ?? Infinity;
  const loss = m.kind === 'prise' ? 'la prise est abandonnée' : 'la rue est perdue';
  if (left < MISSIONS.sortie.actionRange / 4) return { text: `Reviens : dans ${Math.max(0, Math.round(left))} m, ${loss}`, urgent: true };
  return { text: `Si tout le monde s'éloigne, ${loss}`, urgent: false };
}

// --- Boutons du lieu ---------------------------------------------------------------------

/** Rentre tout de suite, sauf s'il y a quelque chose à perdre. */
function goHome(m: MissionState): void {
  const lost = leftBehind(m);
  const acting = m.sortie!.actionStartedAt !== null;
  const leave = () => store.dispatch({ type: 'extract' });
  if (!lost.length && !acting) { leave(); return; }
  const many = lost.length > 1;
  confirmModal({
    title: lost.length ? (many ? 'Rentrer sans eux ?' : 'Rentrer sans lui ?') : 'Abandonner l\'action ?',
    text: [
      lost.length ? `${lost.map((u) => u.name).join(', ')} ${many ? 'sont à terre dehors : ils mourront.' : 'est à terre dehors : il mourra.'}` : '',
      !acting ? '' : m.kind === 'defense' ? 'La rue sera perdue.' : m.kind === 'prise' ? 'La prise de la rue sera abandonnée.' : 'Le braquage sera abandonné. Tu gardes le butin porté.',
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
              say: { equipe_invalide: `Déjà ${MISSIONS.squadMax} hommes dehors`, homme_indisponible: `Blessé, encore ${clock((x.injury?.healsAt ?? s.time.now) - s.time.now)}` },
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

function Home({ s, m }: { s: GameState; m: MissionState }) {
  const standing = team(m).filter(isActive);
  const chosen = selected();
  const names = chosen.length === 1 ? chosen[0]!.name.split(' ')[0] : `${chosen.length} hommes`;
  const home = { type: 'send_home', unitIds: chosen.map((u) => u.id) } as const;
  const some = chosen.length > 0 && chosen.length < standing.length && chosen.every((u) => inRect(u.pos, m.exitZone));
  const lost = leftBehind(m).length;
  return (
    <Spot name="Planque" tone="equipe" note={some ? 'Un homme renvoyé ne ressort pas de cette balade' : ''}>
      <Button kind="plein" icon="planque" shortcut="Entrée" onClick={() => goHome(m)} class={lost ? 'grave' : ''}
        why={whyNot(s, { type: 'extract' }, { say: { equipe_hors_zone: 'Tous les hommes debout doivent être là', personne_dans_la_zone: 'Personne devant la planque' } })}>
        {lost ? `Rentrer, ${lost} homme${lost > 1 ? 's' : ''} à terre perdu${lost > 1 ? 's' : ''}` : 'Rentrer'}
      </Button>
      {waiting(s).length > 0 && <Button onClick={openCall}>Appeler un homme</Button>}
      {some && <Button command={home} why={whyNot(s, home)}>Renvoyer {names}</Button>}
    </Spot>
  );
}
function Shop({ s, m }: { s: GameState; m: MissionState }) {
  const wait = s.heist.availableAt - s.time.now;
  const box = (kind: ContainerKind) => m.containers.find((c) => c.kind === kind && !c.opened);
  const register = box('caisse_enregistreuse'), safe = box('coffre_fort');
  const search = (id: number) => send(crew(), { type: 'ramasser', containerId: id });
  const calm = strolling(m);
  if (!register && !safe) {
    return <Spot name="Épicerie" note={wait > 0 ? <>L'épicier se méfie encore <b class="chiffre">{clock(wait)}</b></> : 'Rien à prendre pour l\'instant'} />;
  }
  return (
    <Spot name="Épicerie" note={calm && wait <= 0 ? 'Fouiller lance le braquage' : ''}>
      {register && <Button kind="plein" icon="argent" shortcut="Entrée" onClick={() => search(register.id)}>Vider la caisse</Button>}
      {safe && <Button kind={register ? 'simple' : 'plein'} icon="coffre" shortcut={register ? undefined : 'Entrée'} onClick={() => search(safe.id)}>Percer le coffre</Button>}
    </Spot>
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
        <Button command={upgrade} why={whyNot(s, upgrade, { cost })}>Améliorer {cost && <Amounts value={cost} have={s.resources} />}</Button>
      </Spot>
    );
  }
  const offers = content(store.api.map).businesses.filter((x) => s.businesses[x].level === 0);
  return (
    <Spot name="Local vide" tone="equipe" note={offers.length ? 'Un seul business par rue' : 'Tes business sont déjà tous installés'}>
      {offers.map((x, i) => {
        const cost = businessUpgradeCost(s, x);
        const command = { type: 'build_business', businessId: x, streetId: id } as const;
        return (
          <Button key={x} kind={i ? 'simple' : 'plein'} shortcut={i ? undefined : 'Entrée'} command={command} why={whyNot(s, command, { cost, unlock: x })}
            label={`Ouvrir : ${BUSINESS.types[x].name}, ${int(businessOutput(x, 1).money)} $ par minute`}>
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
  return (
    <Spot name={street.name} tone="gang" note={<>Entre dans la zone pour prendre la rue<br />En face : {squadText(street.gang)}</>}>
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

const placeKey = (p: Place | null) => p && `${p.kind}${p.streetId}`;
/** Un seul panneau, au-dessus des ordres. Entrée déclenche son premier bouton. */
export function OnSite() {
  const m = useMission((x, s) => {
    const { main, threat } = nearby(s);
    if (!main && !threat) return '';
    const r = s.resources;
    return [placeKey(main), placeKey(threat), store.rev, x.stage, x.kind, store.api.view.selectedUnitIds.join(), checkCommand(s, { type: 'extract' }),
      Math.floor(r.money), Math.floor(r.materials), Math.floor(r.influence), Math.floor(s.time.now), leftBehind(x).length,
      selected().map((u) => inRect(u.pos, x.exitZone)).join()].join('|');
  });
  const s = store.api.getState()!;
  const { main, threat } = nearby(s);
  if (!main && !threat) return null;
  return (
    <div class="sur-place" key={placeKey(main) ?? 'menace'} role="group" aria-label="Sur place">
      {main?.kind === 'planque' && <Home s={s} m={m} />}
      {main?.kind === 'epicerie' && <Shop s={s} m={m} />}
      {main?.kind === 'local' && <Local s={s} id={main.streetId} />}
      {main?.kind === 'rue' && <Turf s={s} id={main.streetId} />}
      {threat && <Threat s={s} id={threat.streetId} first={!main} />}
    </div>
  );
}
