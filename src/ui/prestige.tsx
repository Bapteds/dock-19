/** Changer de ville : ce qu'il faut, ce qu'on garde, ce qu'on perd, et les 15 améliorations qui restent pour toujours. */
import { useState } from 'preact/hooks';
import { canLeave, hardness, leavePoints, leaveRule } from '../core/economy';
import { itemById } from '../core/query';
import { UPGRADE_IDS, type EntityId, type GameState, type RejectReason } from '../core/types';
import { PRESTIGE } from '../data';
import { Icon, Portrait } from './icons';
import { Bar, Button, ItemName, bonusLine, whyNot } from './parts';
import { store, useGame } from './store';
import { int, many, pct } from './text';

const SAY: Partial<Record<RejectReason, string>> = {
  conditions_non_remplies: 'Il te manque encore quelque chose', personnage_indisponible: 'Pas tant que tu es à l\'hôpital, au tribunal ou en prison', homme_indisponible: 'Attends le retour de tes hommes',
};
export function Prestige({ s }: { s: GameState }) {
  const { legacy } = s, rule = leaveRule(s);
  const owned = Object.values(s.estate.list).filter((p) => p.tenure === 'achete').length, reason = canLeave(s);
  const left = UPGRADE_IDS.filter((id) => !legacy.upgrades.includes(id)).sort((a, b) => PRESTIGE.upgrades[a].cost - PRESTIGE.upgrades[b].cost);
  const need = (name: string, value: number, max: number) => (
    <div><p class="ligne"><span class={value >= max ? '' : 'doux'}>{value >= max && <Icon id="valide" />}{name}</span><b class="chiffre">{Math.min(value, max)}/{max}</b></p><Bar value={value} max={max} label={name} /></div>
  );
  return (
    <>
      <div class="compte-total">
        <div><b class="chiffre">{int(legacy.points)}</b><small>{legacy.points >= 2 ? 'points' : 'point'} à dépenser</small></div>
        <div><b class="chiffre">{legacy.prestiges + 1}<sup>{legacy.prestiges ? 'e' : 're'}</sup></b><small>ville{hardness(s) > 0 ? `, plus dure de ${pct(hardness(s))}` : ''}</small></div>
      </div>
      <h3>Changer de ville</h3>
      <p class="doux">Tout recommencer ailleurs, avec un nom qu'on respecte déjà. La prochaine ville sera plus dure de {pct(Math.min(PRESTIGE.hardness.max, (legacy.prestiges + 1) * PRESTIGE.hardness.perPrestige))}.</p>
      {rule ? <div class="conditions une-ligne">{need('Quartiers à toi', s.stats[rule.stat], rule.target)}{need('Biens achetés', owned, rule.properties)}</div>
        : <p class="mieux">Tu avais déjà gagné le droit de partir, avant que la ville grandisse. Il te reste.</p>}
      <p class="ligne"><span class="doux">En partant maintenant</span><b class="chiffre">+{many(leavePoints(s), 'point')}</b></p>
      <Button kind={reason ? 'simple' : 'plein'} icon="valise" why={reason ? SAY[reason] : null} onClick={openLeave}>Préparer le départ</Button>
      <h3>Améliorations <small class="doux chiffre">{legacy.upgrades.length}/{UPGRADE_IDS.length}</small></h3>
      <ul class="liste-sobre ameliorations">
        {left.map((id) => {
          const u = PRESTIGE.upgrades[id], command = { type: 'buy_upgrade', upgradeId: id } as const, why = whyNot(s, command);
          return <li key={id}><span class="grandit"><b>{u.name}</b><small>{u.description}</small></span><Button command={command} why={why} label={`${u.name}, ${many(u.cost, 'point')}${why ? `. ${why}` : ''}`} class={why ? 'cher' : ''}>{many(u.cost, 'pt')}</Button></li>;
        })}
        {legacy.upgrades.map((id) => <li key={id} class="acquise"><Icon id="valide" /><span class="grandit"><b>{PRESTIGE.upgrades[id].name}</b><small>{PRESTIGE.upgrades[id].description}</small></span></li>)}
      </ul>
    </>
  );
}

function openLeave(): void {
  store.openModal({ title: 'Quitter la ville', wide: true, body: () => <Leave /> });
}
function Leave() {
  const s = useGame((x) => `${store.rev}|${x.men.length}`);
  const [menIds, setMen] = useState<EntityId[]>([]);
  const [itemId, setItem] = useState<EntityId | null>(null);
  const { men, items } = PRESTIGE.keep, all = Object.values(s.items).sort((a, b) => b.bonuses.length - a.bonuses.length).slice(0, 24);
  const command = { type: 'leave_city', manIds: menIds, itemId } as const, item = itemById(s, itemId);
  const pick = (id: EntityId) => { store.sound('clic'); setMen(menIds.includes(id) ? menIds.filter((x) => x !== id) : [...menIds, id].slice(-men)); };
  return (
    <>
      <div class="garde-perd">
        <section><h3 class="mieux">Tu gardes</h3><ul><li>{many(leavePoints(s), 'point')} de réputation en plus</li><li>Tes améliorations</li><li>{men} hommes, sans leur équipement</li><li>{items} objet</li></ul></section>
        <section><h3 class="moins">Tu perds</h3><ul><li>Tout l'argent, le sale et le propre</li><li>Les rues, les business, les biens</li><li>Les autres hommes et le stock</li><li>La planque et les voitures</li></ul></section>
      </div>
      <h3>Qui part avec toi <small class="doux chiffre">{menIds.length}/{men}</small></h3>
      <div class="hommes-choix">{s.men.map((m) => (
        <button type="button" key={m.id} aria-pressed={menIds.includes(m.id)} title={m.name} onClick={() => pick(m.id)}><Portrait id={m.id} scar={m.traits.includes('balafre')} /><small>{m.name.split(' ')[0]}</small></button>
      ))}{!s.men.length && <p class="doux">Tu pars seul.</p>}</div>
      <h3>L'objet que tu emportes</h3>
      <div class="puces objets-choix">{all.map((i) => (
        <Button key={i.id} pressed={itemId === i.id} class={`r-${i.rarity}`} onClick={() => setItem(itemId === i.id ? null : i.id)} label={bonusLine(i)}><Icon id={i.base} /> <ItemName item={i} /></Button>
      ))}{!all.length && <p class="doux">Ton stock est vide.</p>}</div>
      <div class="actions">
        <Button autoFocus onClick={() => store.closeModal()}>Rester</Button>
        <Button kind="plein" why={whyNot(s, command, { say: SAY })} onClick={() => confirm(menIds, itemId, s.men.filter((m) => menIds.includes(m.id)).map((m) => m.name).join(' et ') || 'personne', item ? 'et un objet' : 'et rien d\'autre')}>Quitter la ville</Button>
      </div>
    </>
  );
}
/** Deuxième confirmation : cette fois, on ne revient plus. */
function confirm(manIds: EntityId[], itemId: EntityId | null, who: string, what: string): void {
  store.openModal({
    title: 'Vraiment partir ?',
    body: () => (
      <>
        <p>Tu pars avec {who}, {what}. Cette ville et tout ce que tu y as construit disparaissent. On ne revient pas en arrière.</p>
        <div class="actions">
          <Button autoFocus onClick={() => store.closeModal()}>Attendre encore</Button>
          <Button class="grave" onClick={() => { store.closeModal(true); store.dispatch({ type: 'leave_city', manIds, itemId }); }}>Partir pour de bon</Button>
        </div>
      </>
    ),
  });
}
